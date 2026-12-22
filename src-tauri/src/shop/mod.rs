//! Products and sales, kept in PostgreSQL inside the app.

#[cfg(desktop)]
mod store;
#[cfg(target_os = "android")]
#[path = "store_android.rs"]
mod store;

use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use serde_json::{Value, json};
use tokio::sync::OnceCell;

/// Each entry changes the tables once, in order, and is never edited after release.
const MIGRATIONS: &[&str] = &[include_str!("tables.sql"), include_str!("tables-2.sql")];
const FUNCTIONS: &str = include_str!("functions.sql");
/// What the screen may ask for. Nothing else reaches the database.
const ACTIONS: &[&str] = &[
    "products", "save_product", "change_product", "remove_products", "put_back_products", "sell", "cancel_sale", "change_sale", "remove_sales", "put_back_sales", "sales", "records",
];
const KEEP_BACKUPS: usize = 30;
const PROBLEM: &str = "The shop records could not be read. Close Print Studio and open it again. Your daily backups are safe.";

/// A database that runs one statement at a time.
pub(crate) trait Database: Sized {
    async fn open(folder: &Path) -> Result<Self, String>;
    /// Runs statements that return nothing.
    async fn run(&self, sql: &str) -> Result<(), Failure>;
    /// Runs one statement with one text value, giving back one text value.
    async fn ask(&self, sql: &str, value: String) -> Result<String, Failure>;
    async fn close(&self) -> Result<(), String>;
}

pub(crate) struct Failure {
    pub code: String,
    pub message: String,
}
impl Failure {
    /// Our own rules explain themselves. Anything else is a fault, whose details go to the log.
    fn explain(self) -> String {
        if self.code == "P0001" {
            return self.message;
        }
        eprintln!("shop: {} {}", self.code, self.message);
        PROBLEM.into()
    }
}

pub struct Shop {
    folder: PathBuf,
    store: OnceCell<store::Store>,
}

impl Shop {
    pub fn new(folder: PathBuf) -> Self {
        Self { folder, store: OnceCell::new() }
    }

    /// Opened when first needed, because starting PostgreSQL takes a few seconds.
    async fn store(&self) -> Result<&store::Store, String> {
        self.store
            .get_or_try_init(|| async {
                std::fs::create_dir_all(&self.folder).map_err(|e| format!("The shop folder could not be made: {e}"))?;
                let database = self.folder.join("database");
                // After an update the old app may still be closing its records.
                let mut tries = 0;
                let store = loop {
                    match store::Store::open(&database).await {
                        Err(_) if tries < 8 => tries += 1,
                        result => break result?,
                    }
                    tokio::time::sleep(Duration::from_secs(1)).await;
                };
                prepare(&store).await.map_err(Failure::explain)?;
                Ok(store)
            })
            .await
    }

    pub fn is_open(&self) -> bool {
        self.store.initialized()
    }

    pub async fn act(&self, action: &str, data: Value) -> Result<Value, String> {
        if !ACTIONS.contains(&action) {
            return Err(format!("The shop does not know how to do {action}."));
        }
        self.call(action, data).await
    }

    async fn call(&self, function: &str, data: Value) -> Result<Value, String> {
        let sql = format!("select shop.{function}($1::text::jsonb)::text as answer");
        let answer = self.store().await?.ask(&sql, data.to_string()).await.map_err(Failure::explain)?;
        serde_json::from_str(&answer).map_err(|_| PROBLEM.into())
    }

    /// Saves everything to a file, once a day at most unless `always`. Old files are cleared away.
    pub async fn back_up(&self, always: bool) -> Result<Option<PathBuf>, String> {
        let folder = self.folder.join("backups");
        std::fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
        let mut files = backups_in(&folder);
        let recent = files.last().and_then(|f| f.metadata().ok()?.modified().ok());
        let fresh = recent.and_then(|t| SystemTime::now().duration_since(t).ok()).is_some_and(|age| age < Duration::from_secs(20 * 3600));
        if fresh && !always {
            return Ok(None);
        }
        let data = self.call("export", json!({})).await?;
        if data["product"].as_array().is_some_and(Vec::is_empty) && data["sale"].as_array().is_some_and(Vec::is_empty) {
            return Ok(None);
        }
        // To the microsecond, so a new backup can never replace an older one.
        let stamp: String = data["savedAt"].as_str().unwrap_or("now").chars().take(26).map(|c| if matches!(c, ':' | '.') { '-' } else { c }).collect();
        let file = folder.join(format!("shop-{stamp}.json"));
        // Written beside it first, so a crash cannot leave half a backup under the real name.
        let part = file.with_extension("part");
        std::fs::write(&part, data.to_string()).and_then(|()| std::fs::rename(&part, &file)).map_err(|e| format!("The backup could not be saved: {e}"))?;
        files.push(file.clone());
        for old in files.iter().rev().skip(KEEP_BACKUPS) {
            let _ = std::fs::remove_file(old);
        }
        Ok(Some(file))
    }

    /// Replaces everything with a backup, after saving what is there now.
    pub async fn restore(&self, text: &str) -> Result<Value, String> {
        let data: Value = serde_json::from_str(text).unwrap_or_default();
        if data["app"] != "Print Studio" {
            return Err("This file is not a Print Studio backup.".into());
        }
        self.back_up(true).await?;
        self.call("import", data).await
    }

    /// Everything in one file, for the person to keep somewhere else.
    pub async fn export(&self) -> Result<String, String> {
        Ok(self.call("export", json!({})).await?.to_string())
    }

    /// Opens a copy to PostgreSQL tools on this computer and returns its address.
    #[cfg(desktop)]
    pub async fn open_copy(&self) -> Result<String, String> {
        self.store().await?.serve_copy(&self.folder.join("copy-for-viewing")).await
    }

    pub async fn close(&self) {
        if let Some(store) = self.store.get() {
            if let Err(error) = store.close().await {
                eprintln!("shop: closing: {error}");
            }
        }
    }
}

fn backups_in(folder: &Path) -> Vec<PathBuf> {
    let mut files: Vec<PathBuf> = std::fs::read_dir(folder)
        .map(|d| d.flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|x| x == "json")).collect())
        .unwrap_or_default();
    files.sort();
    files
}

async fn prepare(db: &impl Database) -> Result<(), Failure> {
    db.run("create schema if not exists shop; create table if not exists shop.version (number integer primary key, applied_at timestamptz not null default now())").await?;
    let done: usize = db.ask("select coalesce(max(number), 0)::text as answer from shop.version where $1::text is not null", String::new()).await?.parse().unwrap_or(0);
    if done > MIGRATIONS.len() {
        return Err(Failure { code: "P0001".into(), message: "These shop records were made by a newer Print Studio. Update the app to open them.".into() });
    }
    for (i, sql) in MIGRATIONS.iter().enumerate().skip(done) {
        // Several statements in one call are one transaction: a change happens whole or not at all.
        db.run(&format!("{sql}\ninsert into shop.version (number) values ({});", i + 1)).await?;
    }
    db.run(FUNCTIONS).await
}

#[cfg(all(test, desktop))]
mod tests;
