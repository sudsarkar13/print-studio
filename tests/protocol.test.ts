import { describe, expect, it } from 'vitest';
import { Bitmap } from '../src/core/bitmap';
import { HEAT_LEVELS, MessageParser, backFrames, batteryBars, crc8, feedFrames, frame, heatEnergy, heatedRows, packFrames, pullBackMm, rowFrames, safeBackMm, setupFrames } from '../src/core/protocol';

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join(' ');
const bytes = (s: string) => Uint8Array.from(s.split(' ').map((x) => parseInt(x, 16)));

describe('SC03h frames', () => {
  it('matches published checksums and commands', () => {
    expect(crc8([...'123456789'].map((c) => c.charCodeAt(0)))).toBe(0xf4);
    expect(crc8(Array.from({ length: 48 }, (_, i) => i))).toBe(0xc0);
    expect(hex(frame(0xa1, [0x30, 0x00]))).toBe('51 78 a1 00 02 00 30 00 f9 ff');
  });

  it('uses the iPrint app heat: text 8000 in text mode, pictures 5000 in image mode, 15% per level', () => {
    const payloads = (f: Uint8Array[]) => f.map((x) => [x[2], ...x.slice(6, -2)]);
    expect(payloads(setupFrames('picture', 4))).toEqual([[0xa4, 0x33], [0xaf, 0x88, 0x13], [0xbe, 0], [0xbd, 0x0a]]);
    expect(payloads(setupFrames('text', 4))).toEqual([[0xa4, 0x33], [0xaf, 0x40, 0x1f], [0xbe, 1], [0xbd, 0x0a]]);
    expect([1, 4, 7].map((l) => heatEnergy('text', l))).toEqual([4400, 8000, 11600]);
    expect([1, 4, 7].map((l) => heatEnergy('picture', l))).toEqual([2750, 5000, 7250]);
    expect([heatEnergy('text', 99), heatEnergy('text', -5)]).toEqual([15200, 4400]);
    // The hottest setting stays below what has been tested on this model.
    expect(heatEnergy('text', HEAT_LEVELS)).toBeLessThan(17500);
  });

  it('changes heat between rows without losing any', () => {
    const ops = heatedRows(new Bitmap(384, 6), [{ row: 0, kind: 'text', level: 1 }, { row: 4, kind: 'text', level: 2 }]).map((f) => f[2]);
    expect(ops).toEqual([0xa4, 0xaf, 0xbe, 0xbd, 0xa2, 0xa2, 0xa2, 0xa2, 0xa4, 0xaf, 0xbe, 0xbd, 0xa2, 0xa2]);
  });

  it('puts the leftmost dot in the lowest bit', () => {
    const b = new Bitmap(384, 1);
    b.set(0, 0);
    b.set(383, 0);
    const row = rowFrames(b)[0];
    expect([row[2], row[6], row[6 + 47]]).toEqual([0xa2, 0x01, 0x80]);
  });

  it('feeds in steps of at most 48 and sends nothing for zero', () => {
    expect(feedFrames(0)).toEqual([]);
    expect(feedFrames(12).slice(1).map((f) => f[6])).toEqual([48, 48]);
  });

  it('pulls paper back, but never far enough to print over the last page', () => {
    expect(backFrames(7).map((f) => [f[2], f[6]])).toEqual([[0xbd, 0x19], [0xa0, 48], [0xa0, 8]]);
    expect([safeBackMm(7, 12), safeBackMm(7, 5), safeBackMm(7, 1), safeBackMm(7, 0), safeBackMm(0, 12)]).toEqual([7, 3, 0, 0, 0]);
  });

  it('does not pull back at all when that is turned off, whatever distance is set', () => {
    expect(pullBackMm({ pullBack: true, backMm: 7 }, 12)).toBe(7);
    expect(backFrames(pullBackMm({ pullBack: false, backMm: 7 }, 12))).toEqual([]);
    expect(backFrames(pullBackMm({ pullBack: true, backMm: 0 }, 12))).toEqual([]);
  });

  it('never splits a frame across writes, stays within 180 bytes, and never sends A6', () => {
    const frames = [...setupFrames('text', 7), ...rowFrames(new Bitmap(384, 50)), ...feedFrames(20)];
    const chunks = packFrames(frames);
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(180);
      expect([c[0], c[1], c.at(-1)]).toEqual([0x51, 0x78, 0xff]);
    }
    expect(chunks.reduce((n, c) => n + c.length, 0)).toBe(frames.reduce((n, f) => n + f.length, 0));
    expect(frames.some((f) => f[2] === 0xa6)).toBe(false);
  });
});

describe('replies', () => {
  // Captured from the user's own printer.
  const captured = '51 78 a3 01 03 00 00 13 28 b0 ff';

  it('reads a real status reply, whole, split and after noise', () => {
    const p = new MessageParser();
    const [m] = p.push(bytes(captured));
    expect(m).toMatchObject({ type: 'status', status: { paperOut: false, lidOpen: false, printing: false, charging: false, batteryBars: 6 } });
    expect(p.push(bytes(captured).slice(0, 5))).toEqual([]);
    expect(p.push(bytes(captured).slice(5))).toHaveLength(1);
    expect(p.push(bytes(`00 51 ${captured} ${captured}`))).toHaveLength(2);
  });

  it('reads battery bars from captured voltages, and refuses numbers that are not voltages', () => {
    // 23 is where a real printer began blinking red; 28 and 29 came from the user's printer.
    expect([0x20, 0x23, 0x24, 0x26, 0x28, 0x29, 0x2a].map(batteryBars)).toEqual([0, 1, 2, 4, 6, 6, 6]);
    // 73 and 31 are replies from other firmware.
    expect([0x73, 0x31, 0x00, undefined].map(batteryBars)).toEqual([null, null, null, null]);
  });

  it('reads charging apart from low battery', () => {
    const [m] = new MessageParser().push(frame(0xa3, [0x18, 0x13, 0x24]));
    expect(m).toMatchObject({ status: { charging: true, lowBattery: true, batteryBars: 2 } });
  });

  it('ignores a reply with a bad checksum', () => {
    expect(new MessageParser().push(bytes(captured.replace('b0', 'b1')))).toEqual([]);
  });

  it('reads pause and resume', () => {
    const p = new MessageParser();
    expect(p.push(bytes('51 78 ae 01 01 00 10 70 ff 51 78 ae 01 01 00 00 00 ff'))).toEqual([
      { type: 'flow', paused: true }, { type: 'flow', paused: false },
    ]);
  });
});
