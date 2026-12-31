use std::path::{Path, PathBuf};

use oliphaunt::{AsyncOliphaunt, AsyncOliphauntServer, DatabaseStorage, Oliphaunt};
use tokio::sync::Mutex;

use super::{Database, Failure};

pub struct Store {
    db: AsyncOliphaunt,
    copy: Mutex<Option<AsyncOliphauntServer>>,
}

fn failure(error: oliphaunt::Error) -> Failure {
    let db = error.postgres_error();
    Failure {
        code: db.and_then(|e| e.sqlstate.clone()).unwrap_or_default(),
        message: db.map_or_else(|| error.to_string(), |e| e.message.to_string()),
    }
}

/// PostgreSQL where the library unpacked it. The library starts a copy of it from another folder, and
/// on Windows leaves out the files it needs (oliphaunt 0.3.3). Known once a database has been opened.
fn original_program() -> Option<PathBuf> {
    let name = format!("postgres{}", std::env::consts::EXE_SUFFIX);
    liboliphaunt_native_bindings::resources_dir_candidates()
        .into_iter()
        .map(|folder| folder.join("native-runtime/liboliphaunt-native/runtime/bin").join(&name))
        .find(|file| file.is_file())
}

impl Database for Store {
    async fn open(folder: &Path) -> Result<Self, String> {
        let db = AsyncOliphaunt::builder().storage(DatabaseStorage::Directory(folder.into())).direct().open().await.map_err(|error| {
            eprintln!("shop: opening: {error}");
            "The shop records could not be opened. If Print Studio is already open, close the other window.".to_string()
        })?;
        Ok(Self { db, copy: Mutex::new(None) })
    }
    async fn run(&self, sql: &str) -> Result<(), Failure> {
        self.db.exec(sql).await.map(|_| ()).map_err(failure)
    }
    async fn ask(&self, sql: &str, value: String) -> Result<String, Failure> {
        let result = self.db.sql(sql).bind(value).query().await.map_err(failure)?;
        let row = result.rows().first().ok_or_else(|| Failure { code: String::new(), message: "no answer".into() })?;
        row.try_get("answer").map_err(|e| Failure { code: String::new(), message: e.to_string() })
    }
    async fn close(&self) -> Result<(), String> {
        if let Some(server) = self.copy.lock().await.take() {
            let _ = server.close().await;
        }
        self.db.close().await.map_err(|e| e.to_string())
    }
}

impl Store {
    pub async fn serve_copy(&self, folder: &Path) -> Result<String, String> {
        let say = |what: &'static str| move |error: oliphaunt::Error| {
            eprintln!("shop: {what}: {error}");
            "The copy could not be opened. Close other database apps and try again.".to_string()
        };
        let mut copy = self.copy.lock().await;
        if let Some(old) = copy.take() {
            old.close().await.map_err(say("closing the old copy"))?;
        }
        if folder.exists() {
            std::fs::remove_dir_all(folder).map_err(|e| format!("The old copy could not be cleared: {e}"))?;
        }
        let archive = self.db.backup().await.map_err(say("copying"))?;
        let target = folder.to_path_buf();
        tokio::task::spawn_blocking(move || Oliphaunt::restore(&target, &archive)).await.map_err(|e| e.to_string())?.map_err(say("restoring"))?;
        let mut server = AsyncOliphauntServer::builder().storage(DatabaseStorage::Directory(folder.into()));
        if cfg!(windows) && let Some(program) = original_program() {
            server = server.server_executable(program);
        }
        let server = server.start().await.map_err(say("serving"))?;
        let address = server.connection_string().to_string();
        *copy = Some(server);
        Ok(address)
    }
}
