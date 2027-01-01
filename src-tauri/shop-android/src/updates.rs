//! Installing a new version on Android, which only its own installer can do.

use std::path::Path;
use std::sync::OnceLock;

use serde::{Deserialize, Serialize};
use tauri::Wry;
use tauri::plugin::{Builder, PluginHandle, TauriPlugin};

static HANDLE: OnceLock<PluginHandle<Wry>> = OnceLock::new();

pub fn init() -> TauriPlugin<Wry> {
    Builder::new("updates-android")
        .setup(|_, api| {
            let _ = HANDLE.set(api.register_android_plugin("app.printstudio.shop", "UpdatePlugin")?);
            Ok(())
        })
        .build()
}

#[derive(Clone, Copy, Default, Deserialize)]
pub struct Phone {
    /// The person has let this app install its own new versions.
    pub allowed: bool,
    /// The connection may cost money, such as mobile data.
    pub metered: bool,
    /// The app has been out of sight for a while.
    pub away: bool,
    /// The phone does not ask the person to confirm each new version.
    pub quiet: bool,
}
#[derive(Serialize)]
struct Package<'a> {
    file: &'a Path,
    ask: bool,
}
#[derive(Deserialize)]
struct Nothing {}

async fn call<T: serde::de::DeserializeOwned>(command: &str, args: impl Serialize) -> Result<T, String> {
    HANDLE.get().ok_or("not started")?.run_mobile_plugin_async(command, args).await.map_err(|e| e.to_string())
}

pub async fn look() -> Result<Phone, String> {
    call("look", ()).await
}
/// Opens the phone's settings at the switch that allows this.
pub async fn allow() -> Result<(), String> {
    call::<Nothing>("allow", ()).await.map(|_| ())
}
/// With `ask`, Android may ask the person to confirm. Without it, that counts as a failure.
pub async fn install(file: &Path, ask: bool) -> Result<(), String> {
    call::<Nothing>("install", Package { file, ask }).await.map(|_| ())
}
