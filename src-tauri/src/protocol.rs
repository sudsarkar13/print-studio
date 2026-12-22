//! Wire format of the SC03h "iPrint" printer.
//!
//! Frame: `51 78 | opcode | direction | length (u16 LE) | payload | crc8(payload) | FF`
//!
//! Values come from the iPrint app's own SC03h profile, as documented and tested on hardware by
//! <https://github.com/wapenshaw/nuprint>. Do not add the A6 "lattice" command that other
//! cat-printer libraries send: it is reported to crash SC03h firmware.

use serde::{Deserialize, Serialize};

pub const ROW_BYTES: usize = 48;
pub const MAX_ROWS: usize = 4000;
const DOTS_PER_MM: f64 = 8.0;

const BACK: u8 = 0xa0;
const FEED: u8 = 0xa1;
const ROW: u8 = 0xa2;
const STATE: u8 = 0xa3;
const QUALITY: u8 = 0xa4;
const FLOW: u8 = 0xae;
const ENERGY: u8 = 0xaf;
const SPEED: u8 = 0xbd;
const MODE: u8 = 0xbe;

pub type Frame = Vec<u8>;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum HeatKind {
    Text,
    Picture,
}

/// Heat from a given row onward, so one print can compare several levels.
#[derive(Clone, Copy, Debug, Deserialize)]
pub struct HeatStep {
    pub row: usize,
    pub kind: HeatKind,
    pub level: u8,
}

/// Text and lines start from 8000 in text mode, pictures from 5000 in image mode, and each level
/// moves that by 15%. Level 10 is 15200. SC03h hardware has printed well up to 17500
/// (<https://github.com/matias-saavedra-g/iPreent>, JOURNAL.md), so do not go past that.
pub fn heat_energy(kind: HeatKind, level: u8) -> u16 {
    let base = match kind {
        HeatKind::Text => 8000,
        HeatKind::Picture => 5000,
    };
    let level = i32::from(level.clamp(1, 10));
    (base + base * (level - 4) * 15 / 100) as u16
}

pub fn crc8(bytes: &[u8]) -> u8 {
    bytes.iter().fold(0, |crc, byte| {
        (0..8).fold(crc ^ byte, |c, _| if c & 0x80 != 0 { (c << 1) ^ 0x07 } else { c << 1 })
    })
}

pub fn frame(opcode: u8, payload: &[u8]) -> Frame {
    let [low, high] = (payload.len() as u16).to_le_bytes();
    let mut out = Vec::with_capacity(payload.len() + 8);
    out.extend([0x51, 0x78, opcode, 0x00, low, high]);
    out.extend(payload);
    out.extend([crc8(payload), 0xff]);
    out
}

pub fn state_query() -> Frame {
    frame(STATE, &[0])
}

fn setup_frames(step: &HeatStep) -> [Frame; 4] {
    [
        frame(QUALITY, &[0x33]),
        frame(ENERGY, &heat_energy(step.kind, step.level).to_le_bytes()),
        frame(MODE, &[u8::from(step.kind == HeatKind::Text)]),
        frame(SPEED, &[0x0a]),
    ]
}

/// Rows with the heat commands placed where each step begins. `rows` holds 48 bytes per row with
/// the leftmost dot in the lowest bit.
pub fn heated_rows(rows: &[u8], heat: &[HeatStep]) -> Vec<Frame> {
    let mut frames = Vec::new();
    let mut steps = heat.iter().peekable();
    for (y, row) in rows.chunks_exact(ROW_BYTES).enumerate() {
        while let Some(step) = steps.next_if(|s| s.row <= y) {
            frames.extend(setup_frames(step));
        }
        frames.push(frame(ROW, row));
    }
    frames
}

fn move_frames(opcode: u8, mm: f64) -> Vec<Frame> {
    let mut steps = (mm * DOTS_PER_MM).round().clamp(0.0, 4000.0) as u32;
    if steps == 0 {
        return Vec::new();
    }
    let mut frames = vec![frame(SPEED, &[0x19])];
    while steps > 0 {
        let n = steps.min(48);
        frames.push(frame(opcode, &[n as u8, 0]));
        steps -= n;
    }
    frames
}

pub fn feed_frames(mm: f64) -> Vec<Frame> {
    move_frames(FEED, mm)
}

/// Not in the iPrint profile. Tested on an SC03h: it moves paper back by the distance asked for.
pub fn back_frames(mm: f64) -> Vec<Frame> {
    move_frames(BACK, mm)
}

/// Group whole frames into writes. A write never splits a frame, so a job can be cancelled between
/// any two writes without leaving the printer waiting for the rest of a frame.
pub fn pack_frames(frames: impl IntoIterator<Item = Frame>) -> Vec<Vec<u8>> {
    const MAX_BYTES: usize = 180;
    let mut chunks: Vec<Vec<u8>> = Vec::new();
    for f in frames {
        match chunks.last_mut() {
            Some(last) if last.len() + f.len() <= MAX_BYTES => last.extend(f),
            _ => chunks.push(f),
        }
    }
    chunks
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub paper_out: bool,
    pub lid_open: bool,
    pub overheated: bool,
    pub low_battery: bool,
    pub charging: bool,
    pub printing: bool,
    /// 0 to 6, or none when this firmware does not report it.
    pub battery_bars: Option<u8>,
}

impl Status {
    /// What stops the printer from printing, in words for the person using it.
    pub fn fault(&self) -> Option<&'static str> {
        if self.lid_open {
            Some("The printer lid is open. Close it, then print again.")
        } else if self.paper_out {
            Some("The printer is out of paper. Load a roll, then print again.")
        } else if self.overheated {
            Some("The printer is too hot. Let it cool for a few minutes, then print again.")
        } else if self.low_battery && !self.charging {
            Some("The printer battery is low. Plug it in, then print again.")
        } else {
            None
        }
    }
}

/// The last status byte is the battery voltage in tenths of a volt (0x28 = 4.0 V). The iPrint app
/// shows 3.5 V to 4.0 V as one to six bars; the printer raises its own low-battery flag at 3.5 V.
fn battery_bars(raw: Option<&u8>) -> Option<u8> {
    // Other firmware puts unrelated numbers here. Outside a lithium cell's range it is not a voltage.
    raw.filter(|v| (0x1e..=0x2c).contains(*v)).map(|v| v.saturating_sub(0x22).min(6))
}

#[derive(Debug, PartialEq, Eq)]
pub enum Message {
    Status(Status),
    Flow { paused: bool },
}

/// Reassembles notifications, which may arrive split or joined, into checked messages.
#[derive(Default)]
pub struct Parser(Vec<u8>);

impl Parser {
    pub fn push(&mut self, bytes: &[u8]) -> Vec<Message> {
        self.0.extend(bytes);
        let b = &self.0;
        let mut at = 0;
        let mut messages = Vec::new();
        while b.len() - at >= 8 {
            let n = usize::from(u16::from_le_bytes([b[at + 4], b[at + 5]]));
            if b[at] != 0x51 || b[at + 1] != 0x78 || n > 512 {
                at += 1;
                continue;
            }
            if b.len() - at < n + 8 {
                break;
            }
            let payload = &b[at + 6..at + 6 + n];
            if b[at + 7 + n] != 0xff || b[at + 6 + n] != crc8(payload) {
                at += 1;
                continue;
            }
            messages.extend(interpret(b[at + 2], payload));
            at += n + 8;
        }
        self.0.drain(..at);
        messages
    }
}

fn interpret(opcode: u8, payload: &[u8]) -> Option<Message> {
    let first = *payload.first()?;
    match opcode {
        STATE => Some(Message::Status(Status {
            paper_out: first & 0x01 != 0,
            lid_open: first & 0x02 != 0,
            overheated: first & 0x04 != 0,
            low_battery: first & 0x08 != 0,
            charging: first & 0x10 != 0,
            printing: first & 0x80 != 0,
            battery_bars: battery_bars(payload.get(2)),
        })),
        FLOW => Some(Message::Flow { paused: first == 0x10 }),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Captured from a real SC03h.
    const CAPTURED: [u8; 11] = [0x51, 0x78, 0xa3, 0x01, 0x03, 0x00, 0x00, 0x13, 0x28, 0xb0, 0xff];

    #[test]
    fn matches_published_checksums_and_commands() {
        assert_eq!(crc8(b"123456789"), 0xf4);
        assert_eq!(crc8(&(0..48).collect::<Vec<u8>>()), 0xc0);
        assert_eq!(frame(FEED, &[0x30, 0]), [0x51, 0x78, 0xa1, 0, 2, 0, 0x30, 0, 0xf9, 0xff]);
    }

    #[test]
    fn heat_follows_the_iprint_profile_and_stays_below_what_was_tested() {
        let at = |k, levels: [u8; 3]| levels.map(|l| heat_energy(k, l));
        assert_eq!(at(HeatKind::Text, [1, 4, 7]), [4400, 8000, 11600]);
        assert_eq!(at(HeatKind::Picture, [1, 4, 7]), [2750, 5000, 7250]);
        assert_eq!([heat_energy(HeatKind::Text, 99), heat_energy(HeatKind::Text, 0)], [15200, 4400]);
    }

    #[test]
    fn heat_changes_between_rows_without_losing_any() {
        let step = |row, level| HeatStep { row, kind: HeatKind::Text, level };
        let ops: Vec<u8> = heated_rows(&[0; 48 * 6], &[step(0, 1), step(4, 2)]).iter().map(|f| f[2]).collect();
        assert_eq!(ops, [0xa4, 0xaf, 0xbe, 0xbd, 0xa2, 0xa2, 0xa2, 0xa2, 0xa4, 0xaf, 0xbe, 0xbd, 0xa2, 0xa2]);
    }

    #[test]
    fn writes_hold_whole_frames_and_never_send_a6() {
        let heat = [HeatStep { row: 0, kind: HeatKind::Text, level: 7 }];
        let frames: Vec<Frame> = heated_rows(&[0; 48 * 50], &heat).into_iter().chain(feed_frames(20.0)).collect();
        assert!(frames.iter().all(|f| f[2] != 0xa6));
        let bytes: usize = frames.iter().map(Vec::len).sum();
        let chunks = pack_frames(frames);
        assert!(chunks.iter().all(|c| c.len() <= 180 && c.starts_with(&[0x51, 0x78]) && c.ends_with(&[0xff])));
        assert_eq!(chunks.iter().map(Vec::len).sum::<usize>(), bytes);
        assert!(feed_frames(0.0).is_empty());
    }

    #[test]
    fn pulls_back_the_same_way_it_feeds() {
        let sent: Vec<(u8, u8)> = back_frames(7.0).iter().map(|f| (f[2], f[6])).collect();
        assert_eq!(sent, [(0xbd, 0x19), (0xa0, 48), (0xa0, 8)]);
        assert!(back_frames(0.0).is_empty());
    }

    #[test]
    fn reads_a_real_reply_whole_split_and_after_noise() {
        let mut p = Parser::default();
        let good = Message::Status(Status { battery_bars: Some(6), ..Status::default() });
        assert_eq!(p.push(&CAPTURED), [good]);
        assert!(p.push(&CAPTURED[..5]).is_empty());
        assert_eq!(p.push(&CAPTURED[5..]).len(), 1);
        assert_eq!(p.push(&[&[0, 0x51][..], &CAPTURED, &CAPTURED].concat()).len(), 2);
    }

    #[test]
    fn battery_comes_from_the_voltage_and_other_numbers_are_refused() {
        assert_eq!([0x20, 0x23, 0x24, 0x28, 0x2a].map(|v| battery_bars(Some(&v))), [0, 1, 2, 6, 6].map(Some));
        assert_eq!([0x73, 0x31, 0x00].map(|v| battery_bars(Some(&v))), [None; 3]);
    }
}
