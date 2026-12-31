mod ble;
#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "linux")]
mod pictures;
mod printer;
mod protocol;
mod shop;
mod updates;

use std::time::Duration;

use base64::Engine;
use base64::engine::general_purpose::STANDARD as BASE64;
use serde::Deserialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager, RunEvent, State, WebviewWindowBuilder};
#[cfg(target_os = "linux")]
use tauri::{DragDropEvent, WindowEvent};

#[cfg(not(target_os = "linux"))]
use ble::Ble as Radio;
use ble::Found;
#[cfg(target_os = "linux")]
use linux::Radio;
use printer::{Job, Printer, Timing};
use protocol::HeatStep;
use shop::Shop;
use updates::Updates;

pub(crate) type Printing = Printer<Radio>;
const REFRESH_EVERY: Duration = Duration::from_secs(30);

#[tauri::command]
fn printer_state(printer: State<'_, Printing>) -> printer::State {
    printer.state()
}
#[tauri::command]
async fn printer_find(printer: State<'_, Printing>) -> Result<Vec<Found>, String> {
    printer.connector().find().await
}
#[tauri::command]
async fn printer_connect(printer: State<'_, Printing>, id: String, name: String) -> Result<(), String> {
    printer.connect(id, name).await
}
#[tauri::command]
fn printer_remember(printer: State<'_, Printing>, id: String, name: String) {
    printer.remember(id, name);
}
#[tauri::command]
async fn printer_forget(printer: State<'_, Printing>) -> Result<(), String> {
    printer.forget().await;
    Ok(())
}
#[tauri::command]
fn printer_cancel(printer: State<'_, Printing>) {
    printer.cancel();
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PrintRequest {
    /// 48 bytes per row, as base64.
    rows: String,
    copies: u8,
    heat: Vec<HeatStep>,
    feed_mm: f64,
    back_mm: f64,
}
#[tauri::command]
async fn printer_print(printer: State<'_, Printing>, job: PrintRequest) -> Result<(), String> {
    let rows = BASE64.decode(job.rows).map_err(|_| "The page could not be read.")?;
    printer.print(Job { rows, copies: job.copies, heat: job.heat, feed_mm: job.feed_mm, back_mm: job.back_mm }).await
}

#[tauri::command]
async fn shop_act(shop: State<'_, Shop>, action: String, data: Value) -> Result<Value, String> {
    let answer = shop.act(&action, data).await;
    if action == "sell" {
        // The sale is already saved; a failed backup must not look like a failed sale.
        if let Err(error) = shop.back_up(false).await {
            eprintln!("shop: backup: {error}");
        }
    }
    answer
}
#[tauri::command]
async fn shop_export(shop: State<'_, Shop>) -> Result<String, String> {
    shop.export().await
}
#[tauri::command]
async fn shop_restore(shop: State<'_, Shop>, text: String) -> Result<Value, String> {
    shop.restore(&text).await
}
#[tauri::command]
async fn shop_open_copy(shop: State<'_, Shop>) -> Result<String, String> {
    #[cfg(desktop)]
    return shop.open_copy().await;
    #[cfg(mobile)]
    {
        let _ = shop;
        Err("PostgreSQL tools run on a computer. Save a backup and open it there.".into())
    }
}

/// A picture file copied in the file manager, on Linux only.
#[tauri::command]
fn copied_picture() -> Option<Value> {
    #[cfg(target_os = "linux")]
    return pictures::copied().and_then(|picture| serde_json::to_value(picture).ok());
    #[cfg(not(target_os = "linux"))]
    None
}

#[tauri::command]
fn updates_state(updates: State<'_, Updates>) -> updates::State {
    updates.state()
}
#[tauri::command]
async fn updates_check(app: AppHandle) -> Result<(), String> {
    updates::check(&app, true).await;
    Ok(())
}
#[tauri::command]
async fn updates_install(app: AppHandle) -> Result<(), String> {
    updates::install(&app, true).await
}
/// Opens the phone's switch that lets the app update itself. Computers have no such switch.
#[tauri::command]
async fn updates_allow(app: AppHandle) -> Result<(), String> {
    #[cfg(target_os = "android")]
    return updates::allow(&app).await;
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(())
    }
}

pub(crate) async fn back_up_shop(app: &AppHandle) {
    let shop = app.state::<Shop>();
    if shop.is_open() {
        if let Err(error) = shop.back_up(false).await {
            eprintln!("shop: backup: {error}");
        }
    }
}

/// Backs the shop up and closes its database cleanly.
pub(crate) async fn settle_shop(app: &AppHandle) {
    let _ = tokio::time::timeout(Duration::from_secs(20), async {
        back_up_shop(app).await;
        app.state::<Shop>().close().await;
    })
    .await;
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();
    #[cfg(desktop)]
    {
        // Two copies would fight over the printer and the shop records.
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }));
        builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    }
    #[cfg(target_os = "android")]
    {
        builder = builder.plugin(print_studio_shop_android::init()).plugin(print_studio_shop_android::updates::init());
    }
    match tauri_plugin_blec::try_init() {
        Ok(plugin) => builder = builder.plugin(plugin),
        // Without Bluetooth the rest still works, and connecting explains what is wrong.
        Err(error) => eprintln!("bluetooth: {error}"),
    }
    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let handle = app.handle().clone();
            app.manage(Printing::new(Radio, Timing::default(), move |state| {
                let _ = handle.emit("printer", state);
            }));
            app.manage(Shop::new(app.path().app_local_data_dir()?.join("shop")));
            app.manage(Updates::default());
            updates::start(app.handle());
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                loop {
                    tokio::time::sleep(REFRESH_EVERY).await;
                    handle.state::<Printing>().refresh().await;
                }
            });
            let mut window = app.config().app.windows[0].clone();
            // Only on Linux is the page not given a dropped file, so there the app takes it.
            window.drag_drop_enabled = cfg!(target_os = "linux");
            let window = WebviewWindowBuilder::from_config(app, &window)?.enable_clipboard_access().build()?;
            #[cfg(target_os = "linux")]
            {
                let handle = app.handle().clone();
                window.on_window_event(move |event| {
                    if let WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) = event {
                        let _ = handle.emit("dropped", pictures::first(paths));
                    }
                });
            }
            #[cfg(not(target_os = "linux"))]
            let _ = window;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            printer_state, printer_find, printer_connect, printer_remember, printer_forget, printer_cancel, printer_print,
            shop_act, shop_export, shop_restore, shop_open_copy, copied_picture, updates_state, updates_check, updates_install, updates_allow
        ])
        .build(tauri::generate_context!())
        .expect("Print Studio could not start")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                tauri::async_runtime::block_on(async {
                    // Closing the app is a good moment to install a waiting update.
                    #[cfg(desktop)]
                    if updates::install(app, false).await.is_ok() {
                        return;
                    }
                    settle_shop(app).await;
                });
            }
        });
}
