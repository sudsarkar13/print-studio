//! Reaches a paired printer on Linux over Bluetooth serial (RFCOMM). Once the printer is paired,
//! Linux no longer opens the low energy link that `ble.rs` needs. Printers that are not paired
//! still go through `ble.rs`.

use std::fs::File;
use std::io::{self, Read, Write};
use std::os::fd::{AsRawFd, FromRawFd};
use std::process::Command;
use std::sync::Arc;
use std::thread;
use std::time::Duration;

use tokio::sync::mpsc;
use tokio::task::spawn_blocking;

use crate::ble::{Ble, BleLink, FAR, Found, log};
use crate::printer::{Connector, Link};

const BTPROTO_RFCOMM: libc::c_int = 3;
const CHANNEL: u8 = 1;
const TRIES: u32 = 3;
const WAIT_SECONDS: libc::time_t = 10;

pub struct Radio;

impl Radio {
    /// Paired printers are taken from the system rather than scanned for: once blec has scanned a
    /// device, it hangs up any link to it that it did not open itself.
    pub async fn find(&self) -> Result<Vec<Found>, String> {
        let paired = spawn_blocking(paired_printers).await.map_err(|e| e.to_string())?;
        if paired.is_empty() { Ble.find().await } else { Ok(paired) }
    }
}

pub enum RadioLink {
    Ble(BleLink),
    Serial(Arc<File>),
}

impl Connector for Radio {
    type Link = RadioLink;

    async fn open(&self, id: &str) -> Result<(RadioLink, mpsc::UnboundedReceiver<Vec<u8>>), String> {
        let address = id.to_string();
        let serial = spawn_blocking(move || if paired_printers().iter().any(|p| p.id == address) { open_serial(&address).map(Some) } else { Ok(None) });
        let Some(file) = serial.await.map_err(|e| e.to_string())?.map_err(|e| log("opening the paired printer", &e, FAR))? else {
            let (link, replies) = Ble.open(id).await?;
            return Ok((RadioLink::Ble(link), replies));
        };
        let file = Arc::new(file);
        let (tx, rx) = mpsc::unbounded_channel();
        let incoming = file.clone();
        thread::spawn(move || {
            let mut buffer = [0; 1024];
            while let Ok(n @ 1..) = (&*incoming).read(&mut buffer) {
                if tx.send(buffer[..n].to_vec()).is_err() {
                    break;
                }
            }
        });
        Ok((RadioLink::Serial(file), rx))
    }
}

impl Link for RadioLink {
    async fn write(&self, bytes: &[u8]) -> Result<(), String> {
        match self {
            Self::Ble(link) => link.write(bytes).await,
            Self::Serial(file) => {
                let (file, bytes) = (file.clone(), bytes.to_vec());
                spawn_blocking(move || (&*file).write_all(&bytes))
                    .await
                    .map_err(|e| e.to_string())?
                    .map_err(|e| log("sending", &e, "The printer disconnected. Check the paper before printing again."))
            }
        }
    }
    async fn close(&self) {
        match self {
            Self::Ble(link) => link.close().await,
            // Also ends the thread that is reading.
            Self::Serial(file) => unsafe {
                libc::shutdown(file.as_raw_fd(), libc::SHUT_RDWR);
            },
        }
    }
}

fn paired_printers() -> Vec<Found> {
    let listed = Command::new("timeout").args(["5", "bluetoothctl", "devices", "Paired"]).output();
    listed.map(|o| parse_paired(&String::from_utf8_lossy(&o.stdout))).unwrap_or_default()
}

/// Each line reads "Device A1:75:74:7E:AF:17 SC03h-75A1".
fn parse_paired(text: &str) -> Vec<Found> {
    text.lines()
        .filter_map(|line| line.strip_prefix("Device ")?.split_once(' '))
        .filter(|(_, name)| name.starts_with("SC03"))
        .map(|(id, name)| Found { id: id.into(), name: name.into() })
        .collect()
}

fn open_serial(address: &str) -> io::Result<File> {
    let address = parse_address(address).ok_or(io::ErrorKind::InvalidInput)?;
    let mut tries = 1;
    loop {
        match connect(address) {
            // The first call often only wakes the printer.
            Err(_) if tries < TRIES => thread::sleep(Duration::from_secs(1)),
            result => return result,
        }
        tries += 1;
    }
}

/// Bluetooth sockets take the address with its last byte first.
fn parse_address(text: &str) -> Option<[u8; 6]> {
    let bytes: Option<Vec<u8>> = text.rsplit(':').map(|part| u8::from_str_radix(part, 16).ok()).collect();
    bytes?.try_into().ok()
}

#[repr(C)]
struct SerialAddress {
    family: libc::sa_family_t,
    address: [u8; 6],
    channel: u8,
}

fn connect(address: [u8; 6]) -> io::Result<File> {
    let check = |result: libc::c_int| if result < 0 { Err(io::Error::last_os_error()) } else { Ok(result) };
    let to = SerialAddress { family: libc::AF_BLUETOOTH as libc::sa_family_t, address, channel: CHANNEL };
    let wait = libc::timeval { tv_sec: WAIT_SECONDS, tv_usec: 0 };
    unsafe {
        let socket = check(libc::socket(libc::AF_BLUETOOTH, libc::SOCK_STREAM | libc::SOCK_CLOEXEC, BTPROTO_RFCOMM))?;
        let file = File::from_raw_fd(socket);
        check(libc::setsockopt(socket, libc::SOL_SOCKET, libc::SO_SNDTIMEO, (&raw const wait).cast(), size_of_val(&wait) as libc::socklen_t))?;
        check(libc::connect(socket, (&raw const to).cast(), size_of_val(&to) as libc::socklen_t))?;
        Ok(file)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_printer_among_paired_devices() {
        let found = parse_paired("Device 41:42:53:9F:07:3F Nirvana Zenith Pro\nDevice A1:75:74:7E:AF:17 SC03h-75A1\n");
        assert_eq!(found.iter().map(|f| (&*f.id, &*f.name)).collect::<Vec<_>>(), [("A1:75:74:7E:AF:17", "SC03h-75A1")]);
        assert!(parse_paired("").is_empty());
    }

    #[test]
    fn addresses_are_reversed_and_anything_else_is_refused() {
        assert_eq!(parse_address("A1:75:74:7E:AF:17"), Some([0x17, 0xaf, 0x7e, 0x74, 0x75, 0xa1]));
        assert_eq!(["", "A1:75", "A1:75:74:7E:AF:17:00", "not a printer"].map(parse_address), [None; 4]);
    }
}
