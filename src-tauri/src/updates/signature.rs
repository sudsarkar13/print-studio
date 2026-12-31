//! Checks that a downloaded file was signed with the private key that matches tauri.conf.json.
//! Computers get this from the updater plugin, which does not run on Android.

use std::fs::File;
use std::io::Read;
use std::path::Path;

use base64::Engine;
use base64::engine::general_purpose::STANDARD as BASE64;
use minisign_verify::{PublicKey, Signature};

/// Both `signature` and `key` are whole minisign files as base64, the way Tauri writes them.
pub fn check(file: &Path, signature: &str, key: &str) -> Result<(), String> {
    let text = |b64: &str| BASE64.decode(b64.trim()).ok().and_then(|b| String::from_utf8(b).ok()).ok_or("unreadable signature or key");
    let key = PublicKey::decode(&text(key)?).map_err(|e| e.to_string())?;
    let signature = Signature::decode(&text(signature)?).map_err(|e| e.to_string())?;
    let mut check = key.verify_stream(&signature).map_err(|e| e.to_string())?;
    let mut file = File::open(file).map_err(|e| e.to_string())?;
    let mut part = vec![0; 1 << 16];
    loop {
        match file.read(&mut part).map_err(|e| e.to_string())? {
            0 => return check.finalize().map_err(|e| e.to_string()),
            n => check.update(&part[..n]),
        }
    }
}
