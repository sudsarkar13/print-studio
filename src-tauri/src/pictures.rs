//! Pictures dropped on the app or copied in the file manager. Linux keeps these files from the page.

use std::path::PathBuf;

use base64::Engine;
use base64::engine::general_purpose::STANDARD as BASE64;
use gtk::gdk::SELECTION_CLIPBOARD;
use gtk::glib::filename_from_uri;
use serde::Serialize;

const KINDS: [&str; 6] = ["jpg", "jpeg", "png", "webp", "gif", "bmp"];

#[derive(Clone, Serialize)]
pub struct Picture {
    name: String,
    /// The file as base64.
    data: String,
}

pub fn first(paths: &[PathBuf]) -> Option<Picture> {
    let path = paths.iter().find(|path| {
        let kind = path.extension().unwrap_or_default().to_string_lossy().to_lowercase();
        KINDS.contains(&kind.as_str())
    })?;
    let data = BASE64.encode(std::fs::read(path).ok()?);
    Some(Picture { name: path.file_name()?.to_string_lossy().into(), data })
}

pub fn copied() -> Option<Picture> {
    let uris = gtk::Clipboard::get(&SELECTION_CLIPBOARD).wait_for_uris();
    let paths: Vec<_> = uris.iter().filter_map(|uri| Some(filename_from_uri(uri).ok()?.0)).collect();
    first(&paths)
}
