//! Reaches the printer over Bluetooth Low Energy, which needs no pairing and works the same on
//! macOS, Windows, Linux and Android.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Serialize;
use tauri_plugin_blec::models::{ScanFilter, WriteType};
use tauri_plugin_blec::{OnDisconnectHandler, get_handler};
use tokio::sync::mpsc;
use uuid::{Uuid, uuid};

use crate::printer::{Connector, Link};

/// The SC03h advertises AF30 but serves AE30.
const SERVICES: [Uuid; 2] = [uuid!("0000ae30-0000-1000-8000-00805f9b34fb"), uuid!("0000af30-0000-1000-8000-00805f9b34fb")];
const TO_PRINTER: Uuid = uuid!("0000ae01-0000-1000-8000-00805f9b34fb");
const FROM_PRINTER: Uuid = uuid!("0000ae02-0000-1000-8000-00805f9b34fb");

const OFF: &str = "Bluetooth is off or not allowed. Turn it on, allow Print Studio to use it, then try again.";
pub const FAR: &str = "Could not reach the printer. Switch it on, keep it nearby, and close the iPrint app on your phone.";

#[derive(Clone, Serialize)]
pub struct Found {
    pub id: String,
    pub name: String,
}

pub struct Ble;

impl Ble {
    /// Printers that are switched on nearby. Stops as soon as one has been found and the others
    /// have had a moment to appear.
    pub async fn find(&self) -> Result<Vec<Found>, String> {
        let handler = get_handler().map_err(|e| log("starting Bluetooth", &e, OFF))?;
        #[cfg(target_os = "android")]
        if !tauri_plugin_blec::check_permissions(true).await.unwrap_or(false) {
            return Err(OFF.into());
        }
        let (tx, mut rx) = mpsc::channel(8);
        handler.discover(Some(tx), 12_000, ScanFilter::None, false).await.map_err(|e| log("scanning", &e, OFF))?;
        let mut found = BTreeMap::new();
        let mut wait = Duration::from_secs(13);
        while let Ok(Some(devices)) = tokio::time::timeout(wait, rx.recv()).await {
            for d in devices {
                if d.name.starts_with("SC03") || d.services.iter().any(|s| SERVICES.contains(s)) {
                    found.insert(d.address, if d.name.is_empty() { "Thermal printer".into() } else { d.name });
                    wait = Duration::from_millis(1500);
                }
            }
        }
        let _ = handler.stop_scan().await;
        Ok(found.into_iter().map(|(id, name)| Found { id, name }).collect())
    }
}

pub fn log(what: &str, error: &dyn std::fmt::Display, say: &str) -> String {
    eprintln!("bluetooth: {what}: {error}");
    say.into()
}

pub struct BleLink {
    id: String,
    service: Uuid,
    /// Largest single write this link carries.
    size: usize,
}

impl Connector for Ble {
    type Link = BleLink;

    async fn open(&self, id: &str) -> Result<(BleLink, mpsc::UnboundedReceiver<Vec<u8>>), String> {
        let handler = get_handler().map_err(|e| log("starting Bluetooth", &e, OFF))?;
        let (tx, rx) = mpsc::unbounded_channel();
        // Dropping the only sender is what tells the job that the link is gone.
        let tx = Arc::new(Mutex::new(Some(tx)));
        let hang_up = tx.clone();
        handler
            .connect(id, OnDisconnectHandler::from_sync(move || drop(hang_up.lock().unwrap().take())), false)
            .await
            .map_err(|e| log("connecting", &e, FAR))?;
        let opened = async {
            let services = handler.discover_services(id).await.map_err(|e| log("reading services", &e, FAR))?;
            let service = services
                .iter()
                .find(|s| s.characteristics.iter().any(|c| c.uuid == TO_PRINTER) && s.characteristics.iter().any(|c| c.uuid == FROM_PRINTER))
                .ok_or("This device is not an iPrint printer.")?
                .uuid;
            handler
                .subscribe_to(id, FROM_PRINTER, Some(service), move |bytes: Vec<u8>| {
                    if let Some(tx) = tx.lock().unwrap().as_ref() {
                        let _ = tx.send(bytes);
                    }
                })
                .await
                .map_err(|e| log("listening", &e, FAR))?;
            let mtu = handler.device_mtu(id).await.unwrap_or(23);
            Ok(BleLink { id: id.into(), service, size: usize::from(mtu.saturating_sub(3)).clamp(20, 180) })
        }
        .await;
        if opened.is_err() {
            let _ = handler.disconnect_device(id).await;
        }
        opened.map(|link| (link, rx))
    }
}

impl Link for BleLink {
    async fn write(&self, bytes: &[u8]) -> Result<(), String> {
        let handler = get_handler().map_err(|e| e.to_string())?;
        for part in bytes.chunks(self.size) {
            handler
                .send_data_to(&self.id, TO_PRINTER, Some(self.service), part, WriteType::WithoutResponse)
                .await
                .map_err(|e| log("sending", &e, "The printer disconnected. Check the paper before printing again."))?;
        }
        Ok(())
    }
    async fn close(&self) {
        if let Ok(handler) = get_handler() {
            let _ = handler.disconnect_device(&self.id).await;
        }
    }
}
