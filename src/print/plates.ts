import { ditherPicture, type PictureOptions, type Pixels } from '../core/bitmap';
import { toLineArt, type LineArtOptions } from '../core/lineart';
import type { Dots } from './artwork';
import { PRINT_FONT, newCanvas, type PictureSource } from './sheet';

/** One label on an anatomy plate, in the plate's own pixels. */
export interface PlateLabel {
  t: string;
  /** Left, top, width, height of each line of the original lettering. */
  b: [number, number, number, number][];
  /** r: right of the drawing with a pointer on its left. l: the reverse. in: no pointer.
   *  Capitals: the same, but the drawing is between it and the margin, so its number stays put. */
  s: 'l' | 'r' | 'L' | 'R' | 'in';
  /** Height of its pointer. */
  y: number;
}
export interface PlateText {
  /** The names for the key. */
  k: PlateLabel[];
  /** Usual height of the plate's own lettering, in its pixels. */
  h: number;
}
/** Least height, in dots, at which the plates' lettering reads easily on paper. */
const READABLE = 15;
/** How many strips wide a plate must print for its own lettering to be readable. */
export const stripsToRead = (text: PlateText, plateWidth: number, paperWidth: number) =>
  [1, 2, 3].find((n) => (text.h * paperWidth * n) / plateWidth >= READABLE) ?? 3;
export type PlateMode = 'names' | 'blank';

const NUMBER = 17;
const KEY = 20;
const GAP = 14;

/**
 * The plate with its tiny lettering replaced by numbers, and a key in large type underneath. The
 * lettering takes up much of a plate's width, so without it the drawing also prints larger.
 */
export function drawPlate(source: PictureSource, labels: PlateLabel[], width: number, mode: PlateMode, options: PictureOptions | LineArtOptions): Dots {
  const [w, h] = [source.width, source.height];
  const clean = newCanvas(w, h);
  const ctx = clean.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(source.image, 0, 0, w, h);
  for (const { b, s } of labels) for (const [x, y, bw, bh] of b) {
    // Leave the pointer: stop at the lettering on that side.
    const [l, r] = [/r/i.test(s) ? 0 : 2, /l/i.test(s) ? 0 : 2];
    ctx.fillRect(x - l, y - 1, bw + l + r, bh + 2);
  }

  const box = inked(ctx.getImageData(0, 0, w, h) as Pixels);
  // Room for the numbers that stay where their names were.
  for (const l of labels) if (l.s !== 'l' && l.s !== 'r') {
    const [x, y] = [l.s === 'R' ? l.b[0][0] + 12 : l.s === 'L' ? l.b[0][0] + l.b[0][2] - 12 : l.b[0][0] + l.b[0][2] / 2, l.y];
    const pad = (NUMBER * box.w) / width;
    const [x1, y1] = [Math.max(box.x + box.w, Math.min(w, x + pad)), Math.max(box.y + box.h, Math.min(h, y + pad))];
    box.x = Math.min(box.x, Math.max(0, x - pad));
    box.y = Math.min(box.y, Math.max(0, y - pad));
    box.w = x1 - box.x;
    box.h = y1 - box.y;
  }
  const left = labels.some((l) => l.s === 'l') ? 36 : 0;
  const right = labels.some((l) => l.s === 'r') ? 36 : 0;
  const scale = (width - left - right) / box.w;
  const height = Math.max(1, Math.round(box.h * scale));

  // Numbers in reading order: down the left side, then the right, then those inside the drawing.
  const order = { l: 0, r: 1, L: 2, R: 2, in: 2 };
  const listed = [...labels].sort((a, b) => order[a.s] - order[b.s] || a.y - b.y);
  const px = (x: number) => left + (x - box.x) * scale;
  const py = (y: number) => (y - box.y) * scale;
  const spots = listed.map((l) => {
    const from = Math.min(...l.b.map((b) => b[0]));
    const to = Math.max(...l.b.map((b) => b[0] + b[2]));
    const y = py(l.y);
    return { x: px(/r/i.test(l.s) ? from : /l/i.test(l.s) ? to : (from + to) / 2), y, at: y, side: l.s };
  });
  for (const side of ['l', 'r'] as const) spread(spots.filter((s) => s.side === side), NUMBER, height);

  // Numbers inside the drawing: step sideways when two names were close together.
  const inside = spots.filter((s) => s.side !== 'l' && s.side !== 'r');
  inside.forEach((s, i) => {
    for (let tries = 0; tries < 6 && inside.slice(0, i).some((o) => Math.abs(o.x - s.x) < 24 && Math.abs(o.y - s.y) < NUMBER - 2); tries++) s.x += s.x > width / 2 ? -26 : 26;
  });

  const key = keyBelow(listed, width, mode, height + GAP);
  const page = newCanvas(width, height + (key.height ? GAP + key.height : 0));
  const out = page.getContext('2d', { willReadFrequently: true })!;
  out.fillStyle = '#fff';
  out.fillRect(0, 0, page.width, page.height);
  out.imageSmoothingEnabled = true;
  out.imageSmoothingQuality = 'high';
  const drawn = newCanvas(width - left - right, height);
  const small = drawn.getContext('2d', { willReadFrequently: true })!;
  small.imageSmoothingEnabled = true;
  small.imageSmoothingQuality = 'high';
  small.fillStyle = '#fff';
  small.fillRect(0, 0, drawn.width, height);
  small.drawImage(clean as CanvasImageSource, box.x, box.y, box.w, box.h, 0, 0, drawn.width, height);
  const pixels = small.getImageData(0, 0, drawn.width, height);
  const dithered = 'detail' in options ? toLineArt(pixels as Pixels, options) : ditherPicture(pixels as Pixels, options);
  for (let i = 0; i < dithered.length; i++) pixels.data.set(dithered[i] ? [0, 0, 0, 255] : [255, 255, 255, 255], i * 4);
  out.putImageData(pixels, left, 0);

  out.font = `700 ${NUMBER}px "${PRINT_FONT}", sans-serif`;
  spots.forEach((s, i) => {
    const text = String(i + 1);
    const wide = out.measureText(text).width;
    const x = s.side === 'l' ? left - 14 - wide : s.side === 'r' ? width - right + 14 : Math.min(width - wide - 2, Math.max(2, s.side === 'R' ? s.x + 2 : s.side === 'L' ? s.x - wide - 2 : s.x - wide / 2));
    if (s.side === 'l' || s.side === 'r') {
      out.strokeStyle = '#000';
      out.lineWidth = 1.6;
      out.beginPath();
      out.moveTo(s.x, s.at);
      // Along at the pointer's own height, then across to the number.
      out.lineTo(s.side === 'l' ? left : width - right, s.at);
      out.lineTo(s.side === 'l' ? left - 11 : width - right + 11, s.y);
      out.stroke();
    } else {
      out.fillStyle = '#fff';
      out.fillRect(x - 2, s.y - NUMBER * 0.5 - 1, wide + 4, NUMBER + 1);
    }
    out.fillStyle = '#000';
    out.textAlign = 'left';
    out.fillText(text, x, s.y + NUMBER * 0.35);
  });
  key.draw(out);

  const finished = out.getImageData(0, 0, page.width, page.height).data;
  const dots = new Uint8Array(page.width * page.height);
  for (let i = 0; i < dots.length; i++) dots[i] = finished[i * 4] < 150 ? 1 : 0;
  return { width: page.width, height: page.height, dots };
}

/** The part of a picture that has something drawn on it. Lone specks from the scan do not count. */
function inked({ width, height, data }: Pixels) {
  const columns = new Uint16Array(width);
  const rows = new Uint16Array(height);
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) {
    if (data[i] + data[i + 1] + data[i + 2] < 480) { columns[x]++; rows[y]++; }
  }
  const ends = (counts: Uint16Array) => {
    let [a, b] = [0, counts.length - 1];
    while (a < b && counts[a] < 2) a++;
    while (b > a && counts[b] < 2) b--;
    return [Math.max(0, a - 2), Math.min(counts.length, b + 3)];
  };
  const [x0, x1] = ends(columns);
  const [y0, y1] = ends(rows);
  return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
}

/** Move numbers apart just enough that they do not touch, keeping their order. */
function spread(spots: { y: number }[], step: number, height: number) {
  spots.sort((a, b) => a.y - b.y);
  const low = NUMBER * 0.6;
  let floor = low;
  for (const s of spots) { s.y = Math.max(s.y, floor); floor = s.y + step; }
  let ceiling = Math.max(height - low, low + step * (spots.length - 1));
  for (const s of [...spots].reverse()) { s.y = Math.min(s.y, ceiling); ceiling = s.y - step; }
}

function keyBelow(labels: PlateLabel[], width: number, mode: PlateMode, top: number) {
  const measure = newCanvas(8, 8).getContext('2d')!;
  measure.font = `500 ${KEY}px "${PRINT_FONT}", sans-serif`;
  const indent = 30;
  const step = KEY + 5;
  const wrap = (l: PlateLabel, room: number) => {
    if (mode === 'blank') return [''];
    const lines: string[] = [];
    let line = '';
    for (const word of l.t.split(' ')) {
      if (line && measure.measureText(`${line} ${word}`).width > room - indent) {
        lines.push(line);
        line = word;
      } else line = line ? `${line} ${word}` : word;
    }
    return [...lines, line];
  };
  // Two columns when every name fits on one line in half the width.
  const half = Math.floor((width - 12) / 2);
  const two = labels.length > 3 && labels.every((l) => mode === 'blank' || measure.measureText(l.t).width <= half - indent);
  const room = two ? half : width;
  const rows = labels.map((l) => wrap(l, room));
  const tall = rows.map((r) => r.length * step);
  const split = two ? Math.ceil(labels.length / 2) : labels.length;
  const sum = (from: number, to: number) => tall.slice(from, to).reduce((a, b) => a + b, 0);
  return {
    height: labels.length ? Math.max(sum(0, split), sum(split, labels.length)) + 4 : 0,
    draw(ctx: CanvasRenderingContext2D) {
      ctx.textAlign = 'left';
      ctx.fillStyle = ctx.strokeStyle = '#000';
      labels.forEach((_, i) => {
        const x = i < split ? 0 : half + 12;
        const y = top + (i < split ? sum(0, i) : sum(split, i));
        ctx.font = `700 ${KEY}px "${PRINT_FONT}", sans-serif`;
        ctx.fillText(String(i + 1), x, y + KEY);
        ctx.font = `500 ${KEY}px "${PRINT_FONT}", sans-serif`;
        if (mode === 'blank') ctx.fillRect(x + indent, y + KEY + 1, room - indent - 4, 2);
        else rows[i].forEach((line, k) => ctx.fillText(line, x + indent, y + KEY + k * step));
      });
    },
  };
}
