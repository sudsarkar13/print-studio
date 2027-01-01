//! Updates on Android. A new version is downloaded quietly on Wi-Fi and handed to Android's installer
//! once the person has been out of the app for a minute. On mobile data it waits to be asked for.
//! Some phones want the person to confirm each version; there it waits for the button.
//! Android refuses all of this until the person allows it once in the phone's settings.

use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::time::Duration;

use print_studio_shop_android::updates as android;
use tauri::{AppHandle, Manager};

use super::{Phase, Updates, address, check, set, signature};

const LOOK_EVERY: Duration = Duration::from_secs(5);

#[derive(Clone)]
pub struct Payload {
    version: String,
    link: String,
    signature: String,
    /// Downloaded and checked.
    file: Option<PathBuf>,
}

pub fn fetched(new: &Payload) -> bool {
    new.file.is_some()
}

fn folder(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_cache_dir().map_err(|e| e.to_string())?.join("updates"))
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(20))
        .read_timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| e.to_string())
}

async fn signed(app: &AppHandle, file: PathBuf, signature: String) -> Result<(), String> {
    let key = app.config().plugins.0.get("updater").and_then(|u| u["pubkey"].as_str()).unwrap_or_default().to_owned();
    tauri::async_runtime::spawn_blocking(move || signature::check(&file, &signature, &key)).await.map_err(|e| e.to_string())?
}

pub async fn find(app: &AppHandle) -> Result<Option<Payload>, String> {
    let list: serde_json::Value = client()?
        .get(address().ok_or("no address")?)
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    let version = semver::Version::parse(list["version"].as_str().unwrap_or_default().trim_start_matches('v')).map_err(|e| e.to_string())?;
    let android = &list["platforms"]["android"];
    let (Some(link), Some(signature)) = (android["url"].as_str().filter(|u| u.starts_with("https://")), android["signature"].as_str()) else {
        return Ok(None);
    };
    if version <= app.package_info().version {
        // What is left here is the version that is now running.
        let _ = fs::remove_dir_all(folder(app)?);
        return Ok(None);
    }
    let mut new = Payload { version: version.to_string(), link: link.into(), signature: signature.into(), file: None };
    set(app, |s| {
        s.version = Some(new.version.clone());
        s.notes = list["notes"].as_str().map(Into::into);
    });
    let before = folder(app)?.join(format!("{}.apk", new.version));
    if before.exists() && signed(app, before.clone(), new.signature.clone()).await.is_ok() {
        new.file = Some(before);
        return Ok(Some(new));
    }
    let phone = android::look().await?;
    if phone.allowed && !phone.metered {
        new.file = Some(download(app, &new).await?);
    }
    Ok(Some(new))
}

async fn download(app: &AppHandle, new: &Payload) -> Result<PathBuf, String> {
    set(app, |s| {
        s.phase = Phase::Downloading;
        s.progress = None;
    });
    let folder = folder(app)?;
    let _ = fs::remove_dir_all(&folder);
    fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    let part = folder.join("part");
    let mut answer = client()?.get(&new.link).send().await.and_then(reqwest::Response::error_for_status).map_err(|e| e.to_string())?;
    let total = answer.content_length().filter(|t| *t > 0);
    let mut file = fs::File::create(&part).map_err(|e| e.to_string())?;
    let (mut got, mut shown) = (0, 0);
    while let Some(chunk) = answer.chunk().await.map_err(|e| e.to_string())? {
        file.write_all(&chunk).map_err(|e| e.to_string())?;
        got += chunk.len() as u64;
        if let Some(total) = total {
            let percent = got * 100 / total;
            if percent != shown {
                shown = percent;
                set(app, |s| s.progress = Some(got as f64 / total as f64));
            }
        }
    }
    drop(file);
    if let Err(error) = signed(app, part.clone(), new.signature.clone()).await {
        let _ = fs::remove_file(&part);
        return Err(format!("the download was refused: {error}"));
    }
    let done = folder.join(format!("{}.apk", new.version));
    fs::rename(&part, &done).map_err(|e| e.to_string())?;
    Ok(done)
}

/// Fetches the new version if that is still to be done; otherwise installs it, which closes the app.
/// `asked` is true when the person pressed the button, so Android may show its own question.
pub async fn install(app: &AppHandle, asked: bool) -> Result<(), String> {
    let updates = app.state::<Updates>();
    let Ok(_running) = updates.running.try_lock() else { return Err("Wait a moment, then try again.".into()) };
    let Some(mut new) = updates.ready.lock().unwrap().clone() else { return Err("There is no update to install.".into()) };
    if !android::look().await?.allowed {
        if asked {
            allow(app).await?;
        }
        return Err("Turn on “Allow from this source” in the phone's settings, then come back.".into());
    }
    // Android may empty the cache when the phone is nearly full.
    let Some(file) = new.file.take().filter(|f| f.exists()) else {
        let got = download(app, &new).await;
        let done = got.is_ok();
        new.file = got.inspect_err(|e| eprintln!("updates: {e}")).ok();
        *updates.ready.lock().unwrap() = Some(new);
        set(app, |s| s.phase = if done { Phase::Ready } else { Phase::Available });
        return if done { Ok(()) } else { Err("The download did not finish. Check your internet connection and try again.".into()) };
    };
    if app.state::<crate::Printing>().busy() {
        return Err("Wait for the print to finish, then update.".into());
    }
    set(app, |s| s.phase = Phase::Installing);
    // The database stays open, because the person may still say no. PostgreSQL is safe when Android
    // closes the app, which it may do at any time anyway.
    crate::back_up_shop(app).await;
    let result = android::install(&file, asked).await;
    set(app, |s| s.phase = Phase::Ready);
    result.map_err(|error| {
        eprintln!("updates: installing: {error}");
        "The update could not be installed. Your app has not changed.".into()
    })
}

pub async fn allow(_app: &AppHandle) -> Result<(), String> {
    android::allow().await.map_err(|error| {
        eprintln!("updates: allowing: {error}");
        "Open the phone's settings, find Print Studio, and allow it to install apps.".into()
    })
}

/// Notices when the person allows updates, comes back to Wi-Fi, or leaves the app.
pub async fn watch(app: &AppHandle) {
    let mut quietly = true;
    loop {
        tokio::time::sleep(LOOK_EVERY).await;
        let Ok(phone) = android::look().await else { continue };
        let updates = app.state::<Updates>();
        let state = updates.state();
        if state.allowed != phone.allowed || state.quiet != phone.quiet {
            set(app, |s| {
                s.allowed = phone.allowed;
                s.quiet = phone.quiet;
            });
        }
        match state.phase {
            Phase::Available if phone.allowed && !phone.metered => check(app, false).await,
            // If Android wants to ask after all, only the button can do it, so it is tried once.
            Phase::Ready if quietly && phone.quiet && phone.away && phone.allowed && !app.state::<crate::Printing>().busy() => {
                quietly = install(app, false).await.is_ok();
            }
            _ => {}
        }
    }
}
