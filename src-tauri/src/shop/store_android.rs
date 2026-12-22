use std::path::Path;

use print_studio_shop_android as android;

use super::{Database, Failure};

pub struct Store;

impl From<android::Failure> for Failure {
    fn from(f: android::Failure) -> Self {
        Self { code: f.code, message: f.message }
    }
}

impl Database for Store {
    async fn open(_: &Path) -> Result<Self, String> {
        // Kept in the app's private files, where other apps cannot read it.
        android::open("shop-database").await.map(|()| Self).map_err(|e| {
            eprintln!("shop: opening: {} {}", e.code, e.message);
            "The shop records could not be opened. Close Print Studio and open it again.".into()
        })
    }
    async fn run(&self, sql: &str) -> Result<(), Failure> {
        Ok(android::run(sql).await?)
    }
    async fn ask(&self, sql: &str, value: String) -> Result<String, Failure> {
        Ok(android::ask(sql, value).await?)
    }
    async fn close(&self) -> Result<(), String> {
        android::close().await.map_err(|e| e.message)
    }
}
