/**
 * Border designs, drawn at one pixel per printed dot. Each one adapts to any size, because labels
 * and receipts have different lengths. Lines are at least 2 dots so they survive on thermal paper.
 */
import { graphicOf } from './graphics';

type Ctx = CanvasRenderingContext2D;
interface Design {
  name: string;
  /** Dots taken from each side, including the gap before the content. */
  inset: number;
  draw(ctx: Ctx, x: number, y: number, w: number, h: number): void;
}

function frame(ctx: Ctx, x: number, y: number, w: number, h: number, offset: number, thick: number) {
  const [l, t, r, b] = [x + offset, y + offset, x + w - offset, y + h - offset];
  ctx.fillRect(l, t, r - l, thick);
  ctx.fillRect(l, b - thick, r - l, thick);
  ctx.fillRect(l, t, thick, b - t);
  ctx.fillRect(r - thick, t, thick, b - t);
}

/** Visit evenly spaced points around the edge, always landing on the four corners. */
function around(x: number, y: number, w: number, h: number, inset: number, step: number, visit: (cx: number, cy: number, angle: number, i: number) => void) {
  const [l, t, iw, ih] = [x + inset, y + inset, w - inset * 2, h - inset * 2];
  const nx = Math.max(1, Math.round(iw / step));
  const ny = Math.max(1, Math.round(ih / step));
  let i = 0;
  for (let n = 0; n < nx; n++) visit(l + (iw * n) / nx, t, 0, i++);
  for (let n = 0; n < ny; n++) visit(l + iw, t + (ih * n) / ny, Math.PI / 2, i++);
  for (let n = 0; n < nx; n++) visit(l + iw - (iw * n) / nx, t + ih, Math.PI, i++);
  for (let n = 0; n < ny; n++) visit(l, t + ih - (ih * n) / ny, -Math.PI / 2, i++);
}

function disc(ctx: Ctx, cx: number, cy: number, r: number) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
}

function motif(size: number, step: number, shape: (ctx: Ctx, i: number) => void, turn = false): Design['draw'] {
  return (ctx, x, y, w, h) =>
    around(x, y, w, h, size / 2 + 1, step, (cx, cy, angle, i) => {
      ctx.save();
      ctx.translate(cx, cy);
      if (turn) ctx.rotate(angle);
      shape(ctx, i);
      ctx.restore();
    });
}

const heart = (ctx: Ctx, s: number) => {
  ctx.beginPath();
  ctx.moveTo(0, s * 0.9);
  ctx.bezierCurveTo(-s * 1.5, -s * 0.1, -s * 0.8, -s * 1.25, 0, -s * 0.4);
  ctx.bezierCurveTo(s * 0.8, -s * 1.25, s * 1.5, -s * 0.1, 0, s * 0.9);
  ctx.fill();
};
const star = (ctx: Ctx, r: number) => {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const d = i % 2 ? r * 0.42 : r;
    ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  ctx.closePath();
  ctx.fill();
};

/** The first designs. Their ids are kept because saved pages refer to them. */
const ORIGINALS = {
  none: { name: 'None', inset: 0, draw: () => {} },
  line: { name: 'Line', inset: 14, draw: (c, x, y, w, h) => frame(c, x, y, w, h, 0, 3) },
  double: {
    name: 'Double line', inset: 20,
    draw: (c, x, y, w, h) => { frame(c, x, y, w, h, 0, 4); frame(c, x, y, w, h, 8, 2); },
  },
  rounded: {
    name: 'Rounded', inset: 18,
    draw: (c, x, y, w, h) => { c.lineWidth = 4; c.beginPath(); c.roundRect(x + 2, y + 2, w - 4, h - 4, 26); c.stroke(); },
  },
  ticket: {
    name: 'Ticket', inset: 24,
    draw: (c, x, y, w, h) => {
      for (const [o, thick, r] of [[2, 4, 20], [9, 2, 18]]) {
        const [l, t, rt, b] = [x + o, y + o, x + w - o, y + h - o];
        c.lineWidth = thick;
        c.beginPath();
        c.arc(l, t, r, Math.PI / 2, 0, true);
        c.arc(rt, t, r, Math.PI, Math.PI / 2, true);
        c.arc(rt, b, r, -Math.PI / 2, Math.PI, true);
        c.arc(l, b, r, 0, -Math.PI / 2, true);
        c.closePath();
        c.stroke();
      }
    },
  },
  dashes: {
    name: 'Cut-out', inset: 16,
    draw: (c, x, y, w, h) => around(x, y, w, h, 2, 18, (cx, cy, angle) => {
      const [dw, dh] = angle === 0 || angle === Math.PI ? [12, 4] : [4, 12];
      // Keep the corner dashes inside the frame; they overlap there and close the corner.
      const px = Math.min(x + w - dw, Math.max(x, Math.round(cx - dw / 2)));
      const py = Math.min(y + h - dh, Math.max(y, Math.round(cy - dh / 2)));
      c.fillRect(px, py, dw, dh);
    }),
  },
  zigzag: {
    name: 'Zigzag', inset: 24,
    draw: (c, x, y, w, h) => {
      c.lineWidth = 3;
      c.lineJoin = 'round';
      c.beginPath();
      around(x, y, w, h, 3, 16, (cx, cy, angle, i) => {
        if (i) c.lineTo(cx, cy);
        else c.moveTo(cx, cy);
        const half = 8;
        c.lineTo(cx + Math.cos(angle) * half - Math.sin(angle) * 9, cy + Math.sin(angle) * half + Math.cos(angle) * 9);
      });
      c.closePath();
      c.stroke();
    },
  },
  scallop: {
    name: 'Scalloped', inset: 28,
    draw: (c, x, y, w, h) => {
      const ring = (r: number, o: number) => {
        around(x, y, w, h, 12, 21, (cx, cy) => disc(c, cx, cy, r));
        c.fillRect(x + o, y + o, w - o * 2, h - o * 2);
      };
      ring(12, 9);
      c.fillStyle = '#fff';
      ring(9, 12);
      c.fillStyle = '#000';
    },
  },
  stamp: {
    name: 'Postage stamp', inset: 28,
    draw: (c, x, y, w, h) => {
      frame(c, x, y, w, h, 0, 14);
      c.fillStyle = '#fff';
      around(x, y, w, h, 0, 17, (cx, cy) => disc(c, cx, cy, 6));
      c.fillStyle = '#000';
      frame(c, x, y, w, h, 18, 2);
    },
  },
  checks: {
    name: 'Checks', inset: 24,
    draw: (c, x, y, w, h) => {
      const s = 7;
      const cell = (cx: number, cy: number) => c.fillRect(cx, cy, s, s);
      const nx = Math.floor(w / s);
      const ny = Math.floor(h / s);
      for (let i = 0; i < nx; i++) for (const row of [0, 1]) if ((i + row) % 2 === 0) { cell(x + i * s, y + row * s); cell(x + i * s, y + h - (row + 1) * s); }
      for (let j = 2; j < ny - 2; j++) for (const col of [0, 1]) if ((j + col) % 2 === 0) { cell(x + col * s, y + j * s); cell(x + w - (col + 1) * s, y + j * s); }
    },
  },
  dots: { name: 'Dots', inset: 22, draw: motif(10, 17, (c, i) => disc(c, 0, 0, i % 2 ? 3 : 5)) },
  hearts: { name: 'Hearts', inset: 32, draw: motif(20, 25, (c) => heart(c, 9)) },
  stars: { name: 'Stars', inset: 32, draw: motif(20, 25, (c, i) => star(c, i % 2 ? 6 : 11)) },
  flowers: {
    name: 'Flowers', inset: 34,
    draw: motif(22, 27, (c) => {
      for (let p = 0; p < 5; p++) disc(c, Math.sin((p * Math.PI * 2) / 5) * 6.5, -Math.cos((p * Math.PI * 2) / 5) * 6.5, 4.4);
      c.fillStyle = '#fff';
      disc(c, 0, 0, 3.2);
      c.fillStyle = '#000';
    }),
  },
  leaves: {
    name: 'Leaves', inset: 32,
    draw: motif(20, 19, (c) => {
      c.fillRect(-10, -1, 20, 2);
      for (const side of [-1, 1]) {
        c.beginPath();
        c.moveTo(-5, 0);
        c.quadraticCurveTo(-3, side * 10, 8, side * 9);
        c.quadraticCurveTo(7, side * 1, -5, 0);
        c.fill();
      }
    }, true),
  },
  film: {
    name: 'Film strip', inset: 32,
    draw: (c, x, y, w, h) => {
      c.fillRect(x, y, w, 4);
      c.fillRect(x, y + h - 4, w, 4);
      c.fillRect(x, y, 24, h);
      c.fillRect(x + w - 24, y, 24, h);
      c.fillStyle = '#fff';
      const n = Math.max(1, Math.floor((h - 8) / 24));
      const step = (h - 8) / n;
      for (let i = 0; i < n; i++) for (const at of [x + 7, x + w - 17]) {
        c.beginPath();
        c.roundRect(at, Math.round(y + 4 + i * step + (step - 13) / 2), 10, 13, 3);
        c.fill();
      }
      c.fillStyle = '#000';
    },
  },
} satisfies Record<string, Design>;

export type BorderId = string;
export interface Border extends Design {
  id: BorderId;
  category: string;
  /** Extra words that find it in a search. */
  tags: string;
}

/* ---------- Lines ---------- */

/** Nested frames, each given as [offset, thickness]. */
const rings = (list: [number, number][]): Design['draw'] => (c, x, y, w, h) => list.forEach(([o, t]) => frame(c, x, y, w, h, o, t));
const roundRings = (list: [offset: number, thick: number, radius: number][]): Design['draw'] => (c, x, y, w, h) =>
  list.forEach(([o, t, r]) => {
    c.lineWidth = t;
    c.beginPath();
    c.roundRect(x + o + t / 2, y + o + t / 2, w - o * 2 - t, h - o * 2 - t, r);
    c.stroke();
  });
/** Dashes that always finish with a whole one at each corner. */
const dashed = (length: number, gap: number, thick: number, round = false): Design['draw'] => (c, x, y, w, h) => {
  c.lineWidth = thick;
  c.lineCap = round ? 'round' : 'butt';
  const i = thick / 2;
  for (const [x0, y0, x1, y1] of [[x + i, y + i, x + w - i, y + i], [x + w - i, y + i, x + w - i, y + h - i], [x + w - i, y + h - i, x + i, y + h - i], [x + i, y + h - i, x + i, y + i]]) {
    const side = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.max(1, Math.round((side - length) / (length + gap)));
    const step = (side - length) / n;
    for (let k = 0; k <= n; k++) {
      const [a, b] = [(k * step) / side, (k * step + length) / side];
      c.beginPath();
      c.moveTo(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a);
      c.lineTo(x0 + (x1 - x0) * b, y0 + (y1 - y0) * b);
      c.stroke();
    }
  }
  c.lineCap = 'butt';
};
const both = (...draws: Design['draw'][]): Design['draw'] => (c, x, y, w, h) => draws.forEach((d) => d(c, x, y, w, h));
const within = (o: number, draw: Design['draw']): Design['draw'] => (c, x, y, w, h) => draw(c, x + o, y + o, w - o * 2, h - o * 2);

const LINES: [name: string, inset: number, draw: Design['draw']][] = [
  ['Hairline', 12, rings([[0, 2]])],
  ['Medium line', 16, rings([[0, 5]])],
  ['Bold line', 20, rings([[0, 9]])],
  ['Extra bold line', 26, rings([[0, 15]])],
  ['Thin double', 16, rings([[0, 2], [6, 2]])],
  ['Wide double', 24, rings([[0, 3], [12, 3]])],
  ['Bold outside, thin inside', 24, rings([[0, 9], [13, 2]])],
  ['Thin outside, bold inside', 24, rings([[0, 2], [6, 8]])],
  ['Triple line', 24, rings([[0, 2], [6, 2], [12, 2]])],
  ['Triple, bold middle', 28, rings([[0, 2], [6, 7], [17, 2]])],
  ['Triple, bold edges', 28, rings([[0, 5], [9, 2], [15, 5]])],
  ['Four lines', 28, rings([[0, 2], [5, 2], [10, 2], [15, 2]])],
  ['Slightly rounded', 16, roundRings([[0, 4, 12]])],
  ['Very rounded', 26, roundRings([[0, 4, 46]])],
  ['Rounded bold', 24, roundRings([[0, 10, 28]])],
  ['Rounded double', 24, roundRings([[0, 4, 28], [9, 2, 20]])],
  ['Rounded triple', 28, roundRings([[0, 2, 30], [6, 5, 25], [15, 2, 18]])],
  ['Rounded, square inside', 26, both(roundRings([[0, 4, 22]]), rings([[12, 2]]))],
  ['Short dashes', 14, dashed(8, 6, 3)],
  ['Long dashes', 16, dashed(28, 10, 4)],
  ['Bold dashes', 20, dashed(18, 9, 8)],
  ['Round dots', 16, dashed(0.1, 11, 6, true)],
  ['Fine dots', 14, dashed(0.1, 7, 3, true)],
  ['Big dots', 22, dashed(0.1, 17, 11, true)],
  ['Pills', 20, dashed(16, 16, 8, true)],
  ['Line and dashes', 24, both(rings([[0, 4]]), within(10, dashed(12, 8, 3)))],
  ['Dashes and line', 24, both(dashed(12, 8, 3), rings([[9, 4]]))],
  ['Line and dots', 24, both(rings([[0, 4]]), within(10, dashed(0.1, 10, 5, true)))],
  ['Dots between lines', 28, both(rings([[0, 2], [16, 2]]), within(6, dashed(0.1, 12, 6, true)))],
  ['Dashes between lines', 26, both(rings([[0, 2], [14, 2]]), within(5, dashed(16, 8, 6)))],
  ['Drop shadow', 20, (c, x, y, w, h) => { frame(c, x, y, w - 8, h - 8, 0, 3); c.fillRect(x + 8, y + h - 8, w - 8, 8); c.fillRect(x + w - 8, y + 8, 8, h - 8); }],
];

/* ---------- Corners ---------- */

type Corner = (c: Ctx) => void;
/** Draws `corner` at each corner, turned so that +x and +y always point into the page. */
const corners = (corner: Corner, sides?: { from: number; offset: number; thick: number }): Design['draw'] => (c, x, y, w, h) => {
  for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x + w, y + h, -1, -1], [x, y + h, 1, -1]]) {
    c.save();
    c.translate(cx, cy);
    c.scale(sx, sy);
    corner(c);
    c.restore();
  }
  if (!sides) return;
  const { from, offset, thick } = sides;
  c.fillRect(x + from, y + offset, w - from * 2, thick);
  c.fillRect(x + from, y + h - offset - thick, w - from * 2, thick);
  c.fillRect(x + offset, y + from, thick, h - from * 2);
  c.fillRect(x + w - offset - thick, y + from, thick, h - from * 2);
};
const stroke = (thick: number, path: (c: Ctx) => void): Corner => (c) => {
  c.lineWidth = thick;
  c.lineJoin = 'miter';
  c.beginPath();
  path(c);
  c.stroke();
};
const cornerIcon = (id: string, size = 34) => corners((c) => {
  // Undo the mirroring so every icon stays upright.
  const m = c.getTransform();
  c.translate(size / 2, size / 2);
  c.scale(Math.sign(m.a) || 1, Math.sign(m.d) || 1);
  c.translate(-size / 2, -size / 2);
  c.scale(size / 256, size / 256);
  c.fill(new Path2D(graphicOf(id).path));
}, { from: size + 6, offset: size / 2 - 2, thick: 3 });

const CORNERS: [name: string, inset: number, draw: Design['draw']][] = [
  ['Brackets', 16, corners((c) => { c.fillRect(0, 0, 44, 4); c.fillRect(0, 0, 4, 44); })],
  ['Bold brackets', 20, corners((c) => { c.fillRect(0, 0, 36, 9); c.fillRect(0, 0, 9, 36); })],
  ['Double brackets', 24, corners((c) => { c.fillRect(0, 0, 52, 3); c.fillRect(0, 0, 3, 52); c.fillRect(9, 9, 34, 3); c.fillRect(9, 9, 3, 34); })],
  ['Rounded brackets', 18, corners(stroke(4, (c) => { c.moveTo(2, 46); c.lineTo(2, 24); c.arcTo(2, 2, 24, 2, 22); c.lineTo(46, 2); }))],
  ['Brackets on a line', 20, corners((c) => { c.fillRect(0, 0, 40, 7); c.fillRect(0, 0, 7, 40); }, { from: 40, offset: 2, thick: 2 })],
  ['Cut corners', 24, corners(stroke(4, (c) => { c.moveTo(2, 28); c.lineTo(2, 22); c.lineTo(22, 2); c.lineTo(28, 2); }), { from: 27, offset: 0, thick: 4 })],
  ['Cut corners, double', 28, corners((c) => { stroke(4, (k) => { k.moveTo(2, 30); k.lineTo(2, 22); k.lineTo(22, 2); k.lineTo(30, 2); })(c); stroke(2, (k) => { k.moveTo(10, 30); k.lineTo(10, 26); k.lineTo(26, 10); k.lineTo(30, 10); })(c); }, { from: 29, offset: 0, thick: 4 })],
  ['Stepped corners', 28, corners(stroke(4, (c) => { c.moveTo(2, 30); c.lineTo(2, 22); c.lineTo(12, 22); c.lineTo(12, 12); c.lineTo(22, 12); c.lineTo(22, 2); c.lineTo(30, 2); }), { from: 29, offset: 0, thick: 4 })],
  ['Notched corners', 26, corners(stroke(4, (c) => { c.moveTo(2, 30); c.lineTo(2, 20); c.lineTo(20, 20); c.lineTo(20, 2); c.lineTo(30, 2); }), { from: 29, offset: 0, thick: 4 })],
  ['Scooped corners', 26, corners(stroke(4, (c) => { c.moveTo(2, 30); c.lineTo(2, 24); c.arc(2, 2, 22, Math.PI / 2, 0, true); c.lineTo(30, 2); }), { from: 29, offset: 0, thick: 4 })],
  ['Overlapping corners', 28, corners(() => {}, { from: 0, offset: 12, thick: 4 })],
  ['Overlapping double', 30, both(corners(() => {}, { from: 0, offset: 8, thick: 2 }), corners(() => {}, { from: 0, offset: 14, thick: 4 }))],
  ['Square corners', 28, corners((c) => c.fillRect(0, 0, 20, 20), { from: 20, offset: 8, thick: 4 })],
  ['Open squares', 28, corners((c) => { c.lineWidth = 3; c.strokeRect(1.5, 1.5, 21, 21); }, { from: 24, offset: 10, thick: 3 })],
  ['Boxed corners', 30, corners((c) => { c.lineWidth = 3; c.strokeRect(1.5, 1.5, 23, 23); c.fillRect(8, 8, 10, 10); }, { from: 26, offset: 11, thick: 3 })],
  ['Round corners', 28, corners((c) => disc(c, 11, 11, 11), { from: 22, offset: 9, thick: 4 })],
  ['Open circles', 28, corners((c) => { c.lineWidth = 3; c.beginPath(); c.arc(12, 12, 10, 0, 7); c.stroke(); }, { from: 24, offset: 10, thick: 3 })],
  ['Target corners', 30, corners((c) => { c.lineWidth = 3; c.beginPath(); c.arc(13, 13, 11, 0, 7); c.stroke(); disc(c, 13, 13, 5); }, { from: 26, offset: 11, thick: 3 })],
  ['Solid diamonds', 30, corners((c) => { c.beginPath(); c.moveTo(13, 0); c.lineTo(26, 13); c.lineTo(13, 26); c.lineTo(0, 13); c.fill(); }, { from: 28, offset: 11, thick: 4 })],
  ['Triangle corners', 26, corners((c) => { c.beginPath(); c.moveTo(0, 0); c.lineTo(34, 0); c.lineTo(0, 34); c.fill(); }, { from: 34, offset: 0, thick: 3 })],
  ['Photo corners', 26, corners((c) => { c.beginPath(); c.moveTo(0, 0); c.lineTo(46, 0); c.lineTo(0, 46); c.fill(); })],
  ['Quarter circles', 28, corners((c) => { c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 30, 0, Math.PI / 2); c.fill(); }, { from: 30, offset: 0, thick: 3 })],
  ['Fan corners', 30, corners((c) => { c.lineWidth = 3; for (const r of [10, 18, 26, 34]) { c.beginPath(); c.arc(0, 0, r, 0, Math.PI / 2); c.stroke(); } }, { from: 34, offset: 0, thick: 3 })],
  ['Art deco', 32, corners((c) => { for (const [i, n] of [0, 8, 16].entries()) { c.fillRect(n, n, 60 - i * 16, 3); c.fillRect(n, n, 3, 60 - i * 16); } }, { from: 60, offset: 0, thick: 3 })],
  ['Looped corners', 32, corners(stroke(3, (c) => { c.moveTo(12, 40); c.lineTo(12, 12); c.arc(12, 12, 10, Math.PI / 2, 0, false); c.lineTo(40, 12); }), { from: 39, offset: 10.5, thick: 3 })],
  ['Curled corners', 34, corners(stroke(3, (c) => { c.moveTo(46, 3); c.bezierCurveTo(16, 3, 3, 16, 3, 46); c.moveTo(24, 10); c.arc(24, 18, 8, -Math.PI / 2, Math.PI * 0.9); }), { from: 45, offset: 1.5, thick: 3 })],
];
const CORNER_ICONS = ['heart', 'star', 'star-four', 'flower', 'flower-lotus', 'flower-tulip', 'leaf', 'clover', 'snowflake', 'butterfly', 'crown', 'gift', 'music-note', 'paw-print', 'atom', 'dna', 'coffee', 'sun', 'moon', 'anchor', 'sparkle', 'diamond', 'graduation-cap', 'camera'];

/* ---------- Patterns ---------- */

/**
 * A repeating band. `ink(u, v, i)` says whether a dot is black: u runs 0 to 1 along each repeat, v
 * runs 0 to 1 from the outer edge inward, and i counts repeats. Sides meet on the diagonal.
 */
type Ink = (u: number, v: number, i: number) => boolean;
const band = (depth: number, repeat: number, ink: Ink): Design['draw'] => (c, x, y, w, h) => {
  const [W, H] = [Math.round(w), Math.round(h)];
  const side = (length: number) => {
    const n = Math.max(1, Math.round(length / repeat));
    return (at: number) => {
      const p = ((at + 0.5) * n) / length;
      return [p % 1, Math.floor(p)] as const;
    };
  };
  const [across, down] = [side(W), side(H)];
  const dot = (px: number, py: number, along: number, d: number, at: ReturnType<typeof side>) => {
    const [u, i] = at(along);
    return ink(u, (d + 0.5) / depth, i) ? (c.rect(x + px, y + py, 1, 1), 1) : 0;
  };
  c.beginPath();
  for (let d = 0; d < depth; d++) {
    for (let a = d; a < W - d; a++) { dot(a, d, a, d, across); dot(a, H - 1 - d, a, d, across); }
    for (let a = d + 1; a < H - d - 1; a++) { dot(d, a, a, d, down); dot(W - 1 - d, a, a, d, down); }
  }
  c.fill();
};
const near = (a: number, b: number, t: number) => Math.abs(a - b) < t;
const tri = (u: number) => 1 - Math.abs(u * 2 - 1);
/** A small picture, one string per row. */
const tile = (rows: string[]): Ink => (u, v) => rows[Math.min(rows.length - 1, Math.floor(v * rows.length))][Math.floor(u * rows[0].length)] === '#';

const PATTERNS: [name: string, ink: Ink, shape?: number][] = [
  ['Triangles in', (u, v) => v < tri(u)],
  ['Triangles out', (u, v) => 1 - v < tri(u)],
  ['Sawtooth', (u, v) => v < u],
  ['Diamonds', (u, v) => Math.abs(u - 0.5) + Math.abs(v - 0.5) < 0.46],
  ['Open diamonds', (u, v) => near(Math.abs(u - 0.5) + Math.abs(v - 0.5), 0.36, 0.11)],
  ['Diagonal stripes', (u, v) => (u + v) % 1 < 0.5],
  ['Stripes, other way', (u, v) => (u - v + 1) % 1 < 0.5],
  ['Upright stripes', (u) => u < 0.5],
  ['Chevrons', (u, v) => (u + Math.abs(v - 0.5)) % 1 < 0.45],
  ['Waves', (u, v) => near(v, 0.5 + 0.32 * Math.sin(u * Math.PI * 2), 0.17), 1.6],
  ['Double waves', (u, v) => near(v, 0.3 + 0.17 * Math.sin(u * Math.PI * 2), 0.11) || near(v, 0.72 + 0.17 * Math.sin(u * Math.PI * 2), 0.11), 1.6],
  ['Braid', (u, v) => near(v, 0.5 + 0.34 * Math.sin(u * Math.PI * 2), 0.12) || near(v, 0.5 - 0.34 * Math.sin(u * Math.PI * 2), 0.12), 1.7],
  ['Solid waves', (u, v) => v < 0.5 + 0.35 * Math.sin(u * Math.PI * 2), 1.5],
  ['Domes in', (u, v) => Math.hypot(u - 0.5, v * 0.5) < 0.47],
  ['Domes out', (u, v) => Math.hypot(u - 0.5, (1 - v) * 0.5) < 0.47],
  ['Circles', (u, v) => Math.hypot(u - 0.5, v - 0.5) < 0.42],
  ['Rings', (u, v) => near(Math.hypot(u - 0.5, v - 0.5), 0.33, 0.1)],
  ['Bullseyes', (u, v) => { const r = Math.hypot(u - 0.5, v - 0.5); return r < 0.17 || near(r, 0.4, 0.075); }],
  ['Squares', (u, v) => u > 0.15 && u < 0.85 && v > 0.15 && v < 0.85],
  ['Open squares band', (u, v) => near(Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)), 0.33, 0.1)],
  ['Three-row checks', (u, v) => (Math.floor(u * 2) + Math.floor(v * 3)) % 2 === 0, 0.67],
  ['Crosses', (u, v) => (near(u, 0.5, 0.14) && near(v, 0.5, 0.4)) || (near(v, 0.5, 0.14) && near(u, 0.5, 0.4))],
  ['Kisses', (u, v) => (near(u, v, 0.15) || near(u, 1 - v, 0.15)) && near(u, 0.5, 0.4) && near(v, 0.5, 0.4)],
  ['Hourglasses', (u, v) => near(u, 0.5, 0.08 + Math.abs(v - 0.5) * 0.75)],
  ['Bow ties', (u, v) => near(v, 0.5, 0.08 + Math.abs(u - 0.5) * 0.8)],
  ['Bricks', (u, v) => { const row = Math.floor(v * 3); return v * 3 - row > 0.2 && (u + (row % 2) * 0.5) % 1 > 0.13; }, 1.3],
  ['Battlements', (u, v) => v > 0.55 || u < 0.5],
  ['Steps', (u, v) => v < Math.ceil(tri(u) * 4) / 4],
  ['Rope', (u, v) => near((u + 0.3 * Math.sin((v - 0.5) * Math.PI) + 1) % 1, 0.5, 0.33)],
  ['Weave', (u, v) => (u < 0.5 ? Math.floor(v * 6) % 2 === 0 : Math.floor(u * 12) % 2 === 0), 1.8],
  ['Fish scales', (u, v) => { const row = Math.floor(v * 2); const t = v * 2 - row; const p = (u + (row % 2) * 0.5) % 1; return near(Math.hypot(p - 0.5, t * 0.5), 0.42, 0.075); }, 1.1],
  ['Arrows along', (u, v) => near(v, 0.5, u < 0.55 ? 0.14 : (1 - u) * 1), 1.4],
  ['Lattice', (u, v) => near((u + v) % 1, 0.5, 0.12) || near((u - v + 1) % 1, 0.5, 0.12)],
  ['Railway', (u, v) => near(v, 0.22, 0.08) || near(v, 0.78, 0.08) || u < 0.35, 0.8],
  ['Zip', (u, v) => near(v, 0.5, 0.07) || (u < 0.45 && v < 0.5) || (u > 0.5 && u < 0.95 && v > 0.5)],
  ['Beads', (u, v) => near(v, 0.5, 0.07) || Math.hypot(u - 0.5, v - 0.5) < 0.32],
  ['Leaves in a row', (u, v) => Math.hypot(u - 0.2, v - 1) < 1 && Math.hypot(u - 0.8, v) < 1 && near(u, 0.5, 0.5) && Math.abs(u + v - 1) < 0.62],
  ['Greek key', tile(['#######.', '#.....#.', '#.###.#.', '#.#...#.', '#.#####.', '#.......', '########'])],
  ['Greek key, tight', tile(['######', '#....#', '#.##.#', '#.#..#', '#.####', '#.....'])],
  ['Pixel hearts', tile(['.##.##..', '#######.', '#######.', '.#####..', '..###...', '...#....'])],
  ['Pixel flowers', tile(['..##..', '.####.', '##..##', '##..##', '.####.', '..##..'])],
  ['Pixel trees', tile(['...#...', '..###..', '.#####.', '..###..', '.#####.', '#######', '...#...'])],
  ['Pixel invaders', tile(['..#...#..', '...###...', '..#####..', '.##.#.##.', '.#######.', '.#.#.#.#.', '...#.#...'])],
  ['Cross-stitch stars', tile(['#..#..#.', '.#.#.#..', '..###...', '#######.', '..###...', '.#.#.#..', '#..#..#.'])],
  ['Folk diamonds', tile(['...#...#', '..#.#.#.', '.#.#.#..', '#.###.#.', '.#.#.#..', '..#.#.#.', '...#...#'])],
  ['Aztec', tile(['########', '.######.', '..####..', '#..##..#', '##....##', '###..###'])],
  ['Tetris', tile(['##..####', '##..#..#', '######.#', '..##.###', '..##.#..', '#.####.#'])],
];

/* ---------- Pictures in a row ---------- */

/** Icons evenly spaced around the edge, always upright and always with one in each corner. */
const iconRow = (ids: string[], size: number, step: number): Design['draw'] => (c, x, y, w, h) => {
  const paths = ids.map((id) => new Path2D(graphicOf(id).path));
  const put = (cx: number, cy: number, i: number) => {
    c.save();
    c.translate(Math.round(cx - size / 2), Math.round(cy - size / 2));
    c.scale(size / 256, size / 256);
    c.fill(paths[i % paths.length]);
    c.restore();
  };
  // An even count per side keeps alternating pairs from meeting twice at a corner.
  const count = (length: number) => Math.max(2, 2 * Math.round(length / step / 2));
  const [iw, ih, half] = [w - size, h - size, size / 2];
  const [nx, ny] = [count(iw), count(ih)];
  let i = 0;
  for (let n = 0; n < nx; n++) put(x + half + (iw * n) / nx, y + half, i++);
  for (let n = 0; n < ny; n++) put(x + half + iw, y + half + (ih * n) / ny, i++);
  for (let n = 0; n < nx; n++) put(x + half + iw - (iw * n) / nx, y + half + ih, i++);
  for (let n = 0; n < ny; n++) put(x + half, y + half + ih - (ih * n) / ny, i++);
};
const ROWS: Record<string, string> = {
  'Nature': 'leaf flower flower-lotus flower-tulip clover tree tree-evergreen tree-palm cactus acorn plant potted-plant grains feather drop fire mountains island',
  'Animals': 'butterfly bird cat dog rabbit fish paw-print horse cow bug-beetle shrimp bone',
  'Food and drink': 'coffee cake cherries carrot pizza ice-cream hamburger cookie bread orange-slice pepper avocado popcorn champagne wine fork-knife chef-hat egg',
  'Celebrations': 'balloon gift star confetti crown trophy medal sparkle snowflake music-note mask-happy disco-ball flag-pennant',
  'Love and faces': 'heart-straight heart-half smiley smiley-wink hand-heart peace thumbs-up hands-clapping',
  'School and science': 'atom dna flask test-tube microscope brain virus tooth eye magnet-straight planet rocket lightbulb graduation-cap book-open pencil-simple ruler calculator globe-stand compass-tool backpack scissors',
  'Weather and sky': 'sun moon moon-stars cloud cloud-rain cloud-lightning rainbow umbrella star-four shooting-star',
  'Travel': 'airplane car bus train bicycle sailboat anchor compass map-pin suitcase house lighthouse tent',
  'Shopping': 'storefront shopping-bag shopping-cart tag percent coins ticket package truck diamond',
  'Sport and games': 'soccer-ball basketball tennis-ball cricket volleyball game-controller dice-five puzzle-piece spade club',
};
const PAIRS: [name: string, category: string, ids: string[]][] = [
  ['Hearts and stars', 'Love and faces', ['heart', 'star']], ['Hearts and flowers', 'Love and faces', ['heart', 'flower']], ['Smileys and hearts', 'Love and faces', ['smiley', 'heart']],
  ['Sun and moon', 'Weather and sky', ['sun', 'moon']], ['Clouds and drops', 'Weather and sky', ['cloud', 'drop']], ['Moon and stars', 'Weather and sky', ['moon', 'star']],
  ['Leaves and flowers', 'Nature', ['leaf', 'flower']], ['Trees and leaves', 'Nature', ['tree', 'leaf']], ['Lotus and drops', 'Nature', ['flower-lotus', 'drop']], ['Pines and snow', 'Nature', ['tree-evergreen', 'snowflake']],
  ['Butterflies and flowers', 'Animals', ['butterfly', 'flower']], ['Cats and fish', 'Animals', ['cat', 'fish']], ['Dogs and bones', 'Animals', ['dog', 'bone']], ['Birds and trees', 'Animals', ['bird', 'tree']],
  ['Coffee and cookies', 'Food and drink', ['coffee', 'cookie']], ['Pizza and burgers', 'Food and drink', ['pizza', 'hamburger']], ['Fruit', 'Food and drink', ['cherries', 'orange-slice', 'avocado', 'carrot']],
  ['Balloons and gifts', 'Celebrations', ['balloon', 'gift']], ['Cakes and balloons', 'Celebrations', ['cake', 'balloon']], ['Snow and gifts', 'Celebrations', ['snowflake', 'gift']], ['Party mix', 'Celebrations', ['confetti', 'balloon', 'gift', 'cake']],
  ['Biology mix', 'School and science', ['dna', 'microscope', 'virus', 'leaf']], ['Chemistry mix', 'School and science', ['flask', 'atom', 'test-tube', 'fire']], ['Space mix', 'School and science', ['rocket', 'planet', 'star', 'moon']], ['School mix', 'School and science', ['pencil-simple', 'book-open', 'ruler', 'graduation-cap']],
  ['Planes and globes', 'Travel', ['airplane', 'globe']], ['Boats and anchors', 'Travel', ['sailboat', 'anchor']],
  ['Bags and tags', 'Shopping', ['shopping-bag', 'tag']], ['Card suits', 'Sport and games', ['spade', 'heart', 'club', 'diamond']], ['Ball games', 'Sport and games', ['soccer-ball', 'basketball', 'tennis-ball', 'volleyball']],
];

/* ---------- The whole library ---------- */

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const ORIGINAL_CATEGORY: Record<string, string> = {
  none: 'Lines', line: 'Lines', double: 'Lines', rounded: 'Lines', dashes: 'Lines', dots: 'Lines', ticket: 'Frames', stamp: 'Frames', film: 'Frames', scallop: 'Frames',
  zigzag: 'Patterns', checks: 'Patterns', hearts: 'Love and faces', stars: 'Celebrations', flowers: 'Nature', leaves: 'Nature',
};
const FRAMES: [name: string, inset: number, draw: Design['draw']][] = [
  ['Plaque', 32, both(within(6, roundRings([[0, 4, 24]])), corners((c) => disc(c, 14, 14, 4)))],
  ['Certificate', 38, both(rings([[0, 5], [24, 2]]), within(8, band(13, 13, PATTERNS[3][1])))],
  ['Railway ticket', 30, both(rings([[0, 3]]), within(6, dashed(0.1, 12, 8, true)), rings([[17, 2]]))],
  ['Notebook page', 32, (c, x, y, w, h) => { frame(c, x, y, w, h, 0, 3); c.fillRect(x + 24, y, 2, h); const n = Math.max(2, Math.floor(h / 34)); for (let i = 0; i < n; i++) disc(c, x + 12, y + ((i + 0.5) * h) / n, 5); }],
  ['Window', 34, (c, x, y, w, h) => { roundRings([[0, 4, 12]])(c, x, y, w, h); c.fillRect(x, y + 22, w, 3); for (const i of [0, 1, 2]) disc(c, x + 14 + i * 13, y + 12, 4); }],
  ['Bamboo', 28, both(rings([[0, 3], [13, 3]]), band(16, 46, (u) => u < 0.08))],
  ['Stitched patch', 28, both(roundRings([[0, 4, 18]]), within(11, dashed(11, 7, 3)))],
  ['Ribbon', 30, band(18, 40, (u, v) => near(v, 0.5, 0.5) && (v < 0.16 || v > 0.84 || near((u + v * 0.45) % 1, 0.5, 0.2)))],
  ['Lace', 32, both(band(20, 20, (u, v) => { const r = Math.hypot(u - 0.5, (1 - v) * 1); return near(r, 0.42, 0.09) || r < 0.14; }), rings([[20, 2]]))],
  ['Picture frame', 34, both(rings([[0, 4], [22, 4]]), corners(stroke(3, (c) => { c.moveTo(0, 0); c.lineTo(24, 24); })))],
  ['Gallery', 36, both(rings([[0, 12], [18, 2], [24, 2]]))],
  ['Marquee lights', 32, both(roundRings([[0, 3, 14], [20, 3, 6]]), within(6, dashed(0.1, 18, 11, true)))],
];

const library: Border[] = [
  ...Object.entries(ORIGINALS as Record<string, Design>).map(([id, d]) => ({ ...d, id, category: ORIGINAL_CATEGORY[id], tags: '' })),
  ...LINES.map(([name, inset, draw]) => ({ id: slug(name), name, category: 'Lines', tags: 'simple plain', inset, draw })),
  ...CORNERS.map(([name, inset, draw]) => ({ id: slug(name), name, category: 'Corners', tags: 'elegant', inset, draw })),
  ...CORNER_ICONS.map((id) => ({ id: `corner-${id}`, name: `${graphicOf(id).name} corners`, category: 'Corners', tags: graphicOf(id).tags, inset: 44, draw: cornerIcon(id) })),
  ...PATTERNS.flatMap(([name, ink, shape = 1]) => ([['fine', 11], ['bold', 19]] as const).map(([size, depth]) => ({
    id: `${slug(name)}-${size}`, name: `${name}, ${size}`, category: 'Patterns', tags: 'geometric repeat',
    inset: depth + 11,
    draw: band(depth, Math.round(depth * shape), ink),
  }))),
  ...FRAMES.map(([name, inset, draw]) => ({ id: slug(name), name, category: 'Frames', tags: '', inset, draw })),
  ...Object.entries(ROWS).flatMap(([category, ids]) => ids.split(' ').map((id) => ({
    id: `row-${id}`, name: graphicOf(id).name, category, tags: graphicOf(id).tags, inset: 38, draw: iconRow([id], 27, 33),
  }))),
  ...PAIRS.map(([name, category, ids]) => ({ id: slug(name), name, category, tags: ids.map((id) => graphicOf(id).name).join(' '), inset: 38, draw: iconRow(ids, 27, 33) })),
];
export const BORDERS: readonly Border[] = library;
const byId = new Map(library.map((b) => [b.id, b]));
export const borderOf = (id: BorderId): Border => byId.get(id) ?? byId.get('none')!;
