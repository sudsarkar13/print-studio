//! Oliphaunt's Rust crate covers computers. On Android the same PostgreSQL is reached through its
//! Kotlin kit, which this small plugin wraps. The screen cannot call it: only the Rust shop does.
//! `updates` holds the other thing that needs Kotlin: installing a new version.
#![cfg(target_os = "android")]

pub mod updates;

use std::sync::OnceLock;

use serde::{Deserialize, Serialize};
use tauri::plugin::{Builder, PluginHandle, TauriPlugin, mobile::PluginInvokeError};
use tauri::Wry;

static HANDLE: OnceLock<PluginHandle<Wry>> = OnceLock::new();

pub fn init() -> TauriPlugin<Wry> {
    Builder::new("shop-android")
        .setup(|_, api| {
            let _ = HANDLE.set(api.register_android_plugin("app.printstudio.shop", "ShopPlugin")?);
            Ok(())
        })
        .build()
}

pub struct Failure {
    pub code: String,
    pub message: String,
}

#[derive(Serialize)]
struct Statement<'a> {
    sql: &'a str,
    value: Option<String>,
}
#[derive(Deserialize)]
struct Answer {
    answer: Option<String>,
}

async fn call(command: &str, sql: &str, value: Option<String>) -> Result<Option<String>, Failure> {
    let handle = HANDLE.get().ok_or_else(|| Failure { code: String::new(), message: "not started".into() })?;
    match handle.run_mobile_plugin_async::<Answer>(command, Statement { sql, value }).await {
        Ok(a) => Ok(a.answer),
        Err(PluginInvokeError::InvokeRejected(e)) => Err(Failure { code: e.code.unwrap_or_default(), message: e.message.unwrap_or_default() }),
        Err(e) => Err(Failure { code: String::new(), message: e.to_string() }),
    }
}

/// Opens the database called `name` in the app's private files.
pub async fn open(name: &str) -> Result<(), Failure> {
    call("open", name, None).await.map(|_| ())
}
pub async fn run(sql: &str) -> Result<(), Failure> {
    call("run", sql, None).await.map(|_| ())
}
pub async fn ask(sql: &str, value: String) -> Result<String, Failure> {
    call("ask", sql, Some(value)).await?.ok_or_else(|| Failure { code: String::new(), message: "no answer".into() })
}
pub async fn close() -> Result<(), Failure> {
    call("close", "", None).await.map(|_| ())
}
