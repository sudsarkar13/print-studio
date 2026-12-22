import { createCanvas, type SKRSContext2D } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { toLineArt, type LineArtOptions } from '../src/core/lineart';
import { OUT, setUpCanvas } from './helpers';

beforeAll(setUpCanvas);
const options: LineArtOptions = { detail: 55, thickness: 2, edges: true, cleanup: 35 };

/** A textbook cell: shaded body, coloured parts with and without outlines, labels and pointers. */
function cell(ctx: SKRSContext2D, s: number) {
  ctx.fillStyle = '#fdfdf6';
  ctx.fillRect(0, 0, 400 * s, 300 * s);
  ctx.scale(s, s);
  const body = ctx.createRadialGradient(150, 130, 10, 170, 150, 140);
  body.addColorStop(0, '#fff6c9');
  body.addColorStop(1, '#e8c65a');
  ctx.fillStyle = body;
  ctx.strokeStyle = '#6a4a12';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(170, 150, 140, 110, 0, 0, 7);
  ctx.fill();
  ctx.stroke();
  // Nucleus and organelles have no outline: only their colour separates them.
  ctx.fillStyle = '#b9a4d8';
  ctx.beginPath();
  ctx.arc(150, 140, 45, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#7c56b0';
  ctx.beginPath();
  ctx.arc(160, 132, 16, 0, 7);
  ctx.fill();
  for (const [x, y, r] of [[235, 105, 0.5], [230, 200, -0.4], [95, 215, 0.2]]) {
    ctx.fillStyle = '#e4746a';
    ctx.beginPath();
    ctx.ellipse(x, y, 24, 11, r, 0, 7);
    ctx.fill();
  }
  ctx.strokeStyle = '#222';
  ctx.fillStyle = '#111';
  ctx.lineWidth = 1.2;
  ctx.font = '500 16px "IBM Plex Sans Condensed"';
  for (const [label, x, y, tx, ty] of [['Nucleus', 325, 60, 185, 120], ['Mitochondrion', 318, 250, 245, 205]] as const) {
    ctx.beginPath();
    ctx.moveTo(x - 4, y - 5);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.fillText(label, x, y);
  }
}
function convert(draw: (ctx: SKRSContext2D) => void, w: number, h: number, o: LineArtOptions = options, printWidth = w, name = '') {
  const c = createCanvas(w, h);
  const ctx = c.getContext('2d');
  draw(ctx);
  const pixels = ctx.getImageData(0, 0, w, h);
  const before = createCanvas(w * 2, h);
  before.getContext('2d').drawImage(c, 0, 0);
  const lines = toLineArt(pixels as never, o, printWidth);
  if (OUT && name) {
    const shown = ctx.createImageData(w, h);
    lines.forEach((b, i) => shown.data.set([b ? 0 : 255, b ? 0 : 255, b ? 0 : 255, 255], i * 4));
    before.getContext('2d').putImageData(shown, w, 0);
    writeFileSync(`${OUT}/${name}.png`, before.toBuffer('image/png'));
  }
  const count = (x0: number, y0: number, x1: number, y1: number) => {
    let n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) n += lines[y * w + x];
    return n;
  };
  return { lines, count, share: lines.reduce((a, b) => a + b, 0) / (w * h) };
}

describe('line art', () => {
  it('turns a shaded cell diagram into lines: areas go white, outlines and labels stay', () => {
    const { count, share } = convert((c) => cell(c, 1), 400, 300, options, 384, 'cell');
    expect(share).toBeLessThan(0.09);
    // Inside the shaded body, the nucleus and an organelle: empty.
    for (const [x, y] of [[80, 120], [130, 165], [95, 215], [200, 225]]) expect(count(x - 4, y - 4, x + 4, y + 4), `${x},${y}`).toBe(0);
    // The drawn outline, the nucleus edge and an organelle edge: present, though two had no outline.
    expect(count(24, 140, 38, 160)).toBeGreaterThan(20);
    expect(count(100, 132, 110, 148)).toBeGreaterThan(10);
    expect(count(65, 205, 125, 228)).toBeGreaterThan(80);
    // The lettering.
    expect(count(322, 45, 380, 64)).toBeGreaterThan(80);
  });

  it('keeps only existing lines when asked', () => {
    const { count } = convert((c) => cell(c, 1), 400, 300, { ...options, edges: false }, 384, 'cell-lines');
    expect(count(100, 132, 110, 148)).toBe(0);
    expect(count(24, 140, 38, 160)).toBeGreaterThan(20);
    expect(count(322, 45, 380, 64)).toBeGreaterThan(80);
  });

  it('draws the same picture at full size, only finer, and quickly', () => {
    const small = convert((c) => cell(c, 1), 400, 300, options, 400);
    const started = performance.now();
    const large = convert((c) => cell(c, 5), 2000, 1500, options, 400, 'cell-large');
    expect(performance.now() - started).toBeLessThan(8000);
    expect(large.share / small.share).toBeGreaterThan(0.6);
    expect(large.share / small.share).toBeLessThan(1.5);
    expect(large.count(500, 660, 550, 740)).toBeGreaterThan(200);
    expect(large.count(380, 580, 420, 620)).toBe(0);
  }, 15000);

  it('makes lines thicker, and finds fainter ones with more detail', () => {
    const at = (o: Partial<LineArtOptions>) => convert((c) => cell(c, 1), 400, 300, { ...options, ...o }, 384).share;
    expect(at({ thickness: 4 })).toBeGreaterThan(at({ thickness: 2 }) * 1.3);
    const faint = (c: SKRSContext2D) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 200, 200); c.fillStyle = '#dcdcdc'; c.fillRect(20, 100, 160, 2); };
    expect(convert(faint, 200, 200, { ...options, detail: 95 }).share).toBeGreaterThan(0);
    expect(convert(faint, 200, 200, { ...options, detail: 10 }).share).toBe(0);
  });

  it('removes specks but keeps lines', () => {
    const noisy = (c: SKRSContext2D) => {
      c.fillStyle = '#fff'; c.fillRect(0, 0, 200, 200); c.fillStyle = '#000';
      for (let i = 0; i < 40; i++) c.fillRect((i * 47) % 197, 10 + ((i * 31) % 70), 2, 2);
      c.fillRect(20, 150, 160, 2);
    };
    const clean = convert(noisy, 200, 200, { ...options, edges: false, cleanup: 60 });
    expect(clean.count(0, 0, 200, 100)).toBe(0);
    expect(clean.count(0, 145, 200, 156)).toBeGreaterThan(250);
  });

  it('flips light drawings on a dark page, and leaves blank pictures blank', () => {
    const board = convert((c) => { c.fillStyle = '#143'; c.fillRect(0, 0, 200, 200); c.fillStyle = '#fff'; c.fillRect(20, 100, 160, 3); }, 200, 200, { ...options, edges: false });
    expect(board.share).toBeLessThan(0.05);
    expect(board.count(20, 98, 180, 105)).toBeGreaterThan(300);
    expect(convert(() => {}, 100, 100).share).toBe(0);
    expect(convert((c) => { c.fillStyle = '#888'; c.fillRect(0, 0, 100, 100); }, 100, 100).share).toBe(0);
  });

});
