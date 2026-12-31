/**
 * Wire format of the SC03h "iPrint" printer.
 *
 * Frame: 51 78 | opcode | direction | length (uint16 LE) | payload | crc8(payload) | FF
 *
 * Values come from the iPrint app's own SC03h profile, as documented and tested on hardware by
 * https://github.com/wapenshaw/nuprint. Do not add the A6 "lattice" command that other
 * cat-printer libraries send: it is reported to crash SC03h firmware.
 */
import type { Bitmap } from './bitmap';

export const DOTS_WIDE = 384;
export const DOTS_PER_MM = 8;
export const MAX_ROWS = 4000;

const OP = { back: 0xa0, feed: 0xa1, row: 0xa2, state: 0xa3, quality: 0xa4, flow: 0xae, energy: 0xaf, speed: 0xbd, mode: 0xbe } as const;

/**
 * Heat follows the iPrint app's SC03h profile: text and lines start from 8000 in text mode,
 * pictures from 5000 in image mode, and each level moves that by 15%. The app stops at level 7.
 * Levels 8 to 10 go on to 15200 for paper that prints pale; SC03h hardware has printed well up to
 * 17500 (https://github.com/matias-saavedra-g/iPreent, JOURNAL.md), so do not go past that.
 */
export type HeatKind = 'text' | 'picture';
export const HEAT_LEVELS = 10;
export const DEFAULT_HEAT = 4;
const HEAT_BASE: Record<HeatKind, number> = { text: 8000, picture: 5000 };

export function heatEnergy(kind: HeatKind, level: number): number {
  const safe = Math.min(HEAT_LEVELS, Math.max(1, Math.round(level)));
  return Math.round(HEAT_BASE[kind] * (1 + (safe - DEFAULT_HEAT) * 0.15));
}

/** Heat from a given row onward, so one print can compare several levels. */
export interface HeatStep {
  row: number;
  kind: HeatKind;
  level: number;
}

export function crc8(bytes: ArrayLike<number>): number {
  let crc = 0;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let b = 0; b < 8; b++) crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff;
  }
  return crc;
}

export function frame(opcode: number, payload: ArrayLike<number>): Uint8Array<ArrayBuffer> {
  const n = payload.length;
  const out = new Uint8Array(n + 8);
  out.set([0x51, 0x78, opcode, 0x00, n & 0xff, n >> 8]);
  out.set(payload, 6);
  out[6 + n] = crc8(payload);
  out[7 + n] = 0xff;
  return out;
}

export const stateQuery = () => frame(OP.state, [0]);

export function setupFrames(kind: HeatKind, level: number): Uint8Array<ArrayBuffer>[] {
  const heat = heatEnergy(kind, level);
  return [
    frame(OP.quality, [0x33]),
    frame(OP.energy, [heat & 0xff, heat >> 8]),
    frame(OP.mode, [kind === 'text' ? 0x01 : 0x00]),
    frame(OP.speed, [0x0a]),
  ];
}

export function rowFrames(bitmap: Bitmap): Uint8Array<ArrayBuffer>[] {
  if (bitmap.width !== DOTS_WIDE) throw new Error(`Bitmap must be ${DOTS_WIDE} dots wide, got ${bitmap.width}`);
  const stride = DOTS_WIDE / 8;
  const frames = [];
  for (let y = 0; y < bitmap.height; y++) {
    frames.push(frame(OP.row, bitmap.data.subarray(y * stride, (y + 1) * stride)));
  }
  return frames;
}

/** Rows with the heat commands placed where each step begins. */
export function heatedRows(bitmap: Bitmap, heat: HeatStep[]): Uint8Array<ArrayBuffer>[] {
  const rows = rowFrames(bitmap);
  const frames: Uint8Array<ArrayBuffer>[] = [];
  let from = 0;
  for (const step of heat) {
    frames.push(...rows.slice(from, step.row), ...setupFrames(step.kind, step.level));
    from = step.row;
  }
  frames.push(...rows.slice(from));
  return frames;
}

function moveFrames(opcode: number, mm: number): Uint8Array<ArrayBuffer>[] {
  let steps = Math.round(mm * DOTS_PER_MM);
  if (steps <= 0) return [];
  const frames = [frame(OP.speed, [0x19])];
  while (steps > 0) {
    const n = Math.min(steps, 48);
    frames.push(frame(opcode, [n, 0]));
    steps -= n;
  }
  return frames;
}
export const feedFrames = (mm: number) => moveFrames(OP.feed, mm);
/** Not in the iPrint profile. Tested on an SC03h: it moves paper back by the distance asked for. */
export const backFrames = (mm: number) => moveFrames(OP.back, mm);

/** Paper left between two prints when the first was not torn off. */
const MIN_GAP_MM = 2;
/** How far to pull back, given what was fed out after the last print, so prints never overlap. */
export const safeBackMm = (wantedMm: number, fedMm: number) => Math.max(0, Math.min(wantedMm, fedMm - MIN_GAP_MM));
/** The same from the settings. 0, which sends no command, when pulling back is turned off. */
export const pullBackMm = (settings: { pullBack: boolean; backMm: number }, fedMm: number) => (settings.pullBack ? safeBackMm(settings.backMm, fedMm) : 0);

/**
 * Group whole frames into writes. A write never splits a frame, so a job can be cancelled between
 * any two writes without leaving the printer waiting for the rest of a frame.
 */
export function packFrames(frames: Uint8Array<ArrayBuffer>[], maxBytes = 180): Uint8Array<ArrayBuffer>[] {
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let group: Uint8Array[] = [];
  let size = 0;
  const flush = () => {
    if (!size) return;
    const chunk = new Uint8Array(size);
    let at = 0;
    for (const f of group) {
      chunk.set(f, at);
      at += f.length;
    }
    chunks.push(chunk);
    group = [];
    size = 0;
  };
  for (const f of frames) {
    if (size + f.length > maxBytes) flush();
    group.push(f);
    size += f.length;
  }
  flush();
  return chunks;
}

export interface PrinterStatus {
  paperOut: boolean;
  lidOpen: boolean;
  overheated: boolean;
  lowBattery: boolean;
  charging: boolean;
  printing: boolean;
  /** 0..6, or null when this firmware does not report it. */
  batteryBars: number | null;
}

export const BATTERY_BARS = 6;

/**
 * The last status byte is the battery voltage in tenths of a volt (0x28 = 4.0 V). The iPrint app
 * shows 3.5 V to 4.0 V as one to six bars; the printer raises its own low-battery flag at 3.5 V.
 */
export function batteryBars(raw: number | undefined): number | null {
  // Other firmware puts unrelated numbers here. Outside a lithium cell's range it is not a voltage.
  if (raw === undefined || raw < 0x1e || raw > 0x2c) return null;
  return Math.min(BATTERY_BARS, Math.max(0, raw - 0x22));
}

export type PrinterMessage = { type: 'status'; status: PrinterStatus } | { type: 'flow'; paused: boolean };

/** Reassembles notifications, which may arrive split or joined, into checked messages. */
export class MessageParser {
  private buffer: number[] = [];

  push(bytes: Uint8Array): PrinterMessage[] {
    this.buffer.push(...bytes);
    const messages: PrinterMessage[] = [];
    while (this.buffer.length >= 8) {
      const b = this.buffer;
      if (b[0] !== 0x51 || b[1] !== 0x78) {
        b.shift();
        continue;
      }
      const n = b[4] | (b[5] << 8);
      if (n > 512) {
        b.shift();
        continue;
      }
      if (b.length < n + 8) break;
      const payload = b.slice(6, 6 + n);
      if (b[7 + n] !== 0xff || b[6 + n] !== crc8(payload)) {
        b.shift();
        continue;
      }
      const message = interpret(b[2], payload);
      b.splice(0, n + 8);
      if (message) messages.push(message);
    }
    return messages;
  }
}

function interpret(opcode: number, payload: number[]): PrinterMessage | null {
  if (opcode === OP.state && payload.length) {
    const s = payload[0];
    return {
      type: 'status',
      status: {
        paperOut: !!(s & 0x01),
        lidOpen: !!(s & 0x02),
        overheated: !!(s & 0x04),
        lowBattery: !!(s & 0x08),
        charging: !!(s & 0x10),
        printing: !!(s & 0x80),
        batteryBars: batteryBars(payload[2]),
      },
    };
  }
  if (opcode === OP.flow && payload.length) return { type: 'flow', paused: payload[0] === 0x10 };
  return null;
}
