//! Finds, downloads and installs new versions.
//!
//! `phone` holds the parts that differ on Android.
//!
//! A new version is downloaded quietly. It is installed when the person presses the button, or when
//! they close the app (on Android, leave it), and never while something is printing. The shop is backed up first.
//! Every download must carry a signature made with the private key that matches the public key in
//! tauri.conf.json, so a tampered file is refused.

use std::sync::Mutex;
use std::time::{Duration, SystemTime};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

#[cfg(mobile)]
mod phone;
#[cfg(any(mobile, test))]
mod signature;
#[cfg(mobile)]
pub use phone::{allow, install};
#[cfg(mobile)]
use phone::{Payload, fetched, find};

/// Where the list of versions lives. Set when the app is built; empty means updates are not set up.
const ADDRESS: Option<&str> = option_env!("PRINT_STUDIO_UPDATES");
const FIRST_CHECK: Duration = Duration::from_secs(8);
const CHECK_EVERY: Duration = Duration::from_secs(6 * 3600);
/// Timers stand still while a computer or phone sleeps, so the clock is looked at instead.
const LOOK_AT_CLOCK: Duration = Duration::from_secs(60);

#[derive(Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Phase {
    /// This build has no update address.
    Off,
    #[default]
    Idle,
    Checking,
    Current,
    Downloading,
    /// On Android only: there is a new version, not downloaded because that needs the person's OK.
    #[cfg_attr(desktop, allow(dead_code))]
    Available,
    /// Downloaded and checked.
    Ready,
    Installing,
    Failed,
}

#[derive(Clone, Default, Serialize)]
pub struct State {
    pub phase: Phase,
    pub current: String,
    pub version: Option<String>,
    pub notes: Option<String>,
    /// 0 to 1, or none when the size is not known.
    pub progress: Option<f64>,
    pub error: Option<String>,
    /// Whether the system lets the app update itself. Only Android has to be asked.
    pub allowed: bool,
    /// Whether new versions install without the person confirming each one. Some phones insist on that.
    pub quiet: bool,
}

#[cfg(desktop)]
type Payload = (tauri_plugin_updater::Update, Vec<u8>);
#[cfg(desktop)]
fn fetched(_: &Payload) -> bool {
    true
}

#[derive(Default)]
pub struct Updates {
    state: Mutex<State>,
    ready: Mutex<Option<Payload>>,
    running: tokio::sync::Mutex<()>,
}

impl Updates {
    pub fn state(&self) -> State {
        self.state.lock().unwrap().clone()
    }
}

fn set(app: &AppHandle, change: impl FnOnce(&mut State)) {
    let updates = app.state::<Updates>();
    let now = {
        let mut s = updates.state.lock().unwrap();
        change(&mut s);
        s.clone()
    };
    let _ = app.emit("updates", now);
}

fn address() -> Option<String> {
    // Lets the tests point a debug build at a local folder. A released app ignores it.
    #[cfg(debug_assertions)]
    if let Ok(address) = std::env::var("PRINT_STUDIO_UPDATES_TEST") {
        return Some(address);
    }
    ADDRESS.filter(|a| !a.is_empty()).map(Into::into)
}

pub fn start(app: &AppHandle) {
    let on = address().is_some();
    set(app, |s| {
        s.current = app.package_info().version.to_string();
        s.allowed = cfg!(desktop);
        s.quiet = cfg!(desktop);
        s.phase = if on { Phase::Idle } else { Phase::Off };
    });
    if !on {
        return;
    }
    #[cfg(mobile)]
    {
        let app = app.clone();
        tauri::async_runtime::spawn(async move { phone::watch(&app).await });
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(FIRST_CHECK).await;
        loop {
            check(&app, false).await;
            let last = SystemTime::now();
            while last.elapsed().is_ok_and(|since| since < CHECK_EVERY) {
                tokio::time::sleep(LOOK_AT_CLOCK).await;
            }
        }
    });
}

/// `asked` is true when the person pressed the button. Otherwise problems stay quiet: being offline
/// is normal.
pub async fn check(app: &AppHandle, asked: bool) {
    let updates = app.state::<Updates>();
    let Ok(_running) = updates.running.try_lock() else { return };
    if matches!(updates.state().phase, Phase::Ready | Phase::Installing | Phase::Off) {
        return;
    }
    set(app, |s| {
        s.phase = Phase::Checking;
        s.error = None;
    });
    match find(app).await {
        Ok(None) => set(app, |s| s.phase = Phase::Current),
        Ok(Some(payload)) => {
            let phase = if fetched(&payload) { Phase::Ready } else { Phase::Available };
            *updates.ready.lock().unwrap() = Some(payload);
            set(app, |s| s.phase = phase);
        }
        Err(error) => {
            eprintln!("updates: {error}");
            set(app, |s| {
                s.phase = if asked { Phase::Failed } else { Phase::Idle };
                s.error = asked.then(|| "Could not check for updates. Check your internet connection and try again.".into());
            });
        }
    }
}

#[cfg(desktop)]
async fn find(app: &AppHandle) -> Result<Option<Payload>, String> {
    use tauri_plugin_updater::UpdaterExt;
    let say = |e: tauri_plugin_updater::Error| e.to_string();
    let address = address().ok_or("no address")?.parse().map_err(|e| format!("address: {e}"))?;
    let updater = app.updater_builder().endpoints(vec![address]).map_err(say)?.build().map_err(say)?;
    let Some(update) = updater.check().await.map_err(say)? else { return Ok(None) };
    set(app, |s| {
        s.phase = Phase::Downloading;
        s.version = Some(update.version.clone());
        s.notes = update.body.clone();
        s.progress = None;
    });
    let mut got = 0;
    let mut shown = 0;
    let bytes = update
        .download(
            |chunk, total| {
                got += chunk as u64;
                if let Some(total) = total.filter(|t| *t > 0) {
                    let percent = got * 100 / total;
                    if percent != shown {
                        shown = percent;
                        set(app, |s| s.progress = Some(got as f64 / total as f64));
                    }
                }
            },
            || {},
        )
        .await
        .map_err(say)?;
    Ok(Some((update, bytes)))
}

/// Installs what was downloaded. With `restart`, opens the new version afterwards.
#[cfg(desktop)]
pub async fn install(app: &AppHandle, restart: bool) -> Result<(), String> {
    if app.state::<crate::Printing>().busy() {
        return Err("Wait for the print to finish, then restart.".into());
    }
    let updates = app.state::<Updates>();
    let Some((update, bytes)) = updates.ready.lock().unwrap().take() else { return Err("There is no update to install.".into()) };
    set(app, |s| s.phase = Phase::Installing);
    crate::settle_shop(app).await;
    if let Err(error) = update.install(bytes) {
        eprintln!("updates: installing: {error}");
        set(app, |s| {
            s.phase = Phase::Failed;
            s.error = Some("The update could not be installed. Your app has not changed. Restart Print Studio and try again.".into());
        });
        return Err("The update could not be installed.".into());
    }
    if restart {
        app.restart();
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::signature::check;

    // Made with `tauri signer` and a key that is used for nothing else.
    const KEY: &str = include_str!("updates/test/key.pub");
    const SIGNATURE: &str = include_str!("updates/test/app.sig");

    #[test]
    fn only_an_untouched_signed_file_is_accepted() {
        let folder = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src/updates/test");
        let released = serde_json::from_str::<serde_json::Value>(include_str!("../tauri.conf.json")).unwrap();
        assert_eq!(check(&folder.join("app"), SIGNATURE, KEY), Ok(()));
        assert!(check(&folder.join("changed"), SIGNATURE, KEY).is_err(), "a changed file");
        assert!(check(&folder.join("app"), SIGNATURE, released["plugins"]["updater"]["pubkey"].as_str().unwrap()).is_err(), "another key");
        assert!(check(&folder.join("app"), "", KEY).is_err(), "no signature");
    }
}
