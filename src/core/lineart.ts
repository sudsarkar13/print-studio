import type { Pixels } from './bitmap';

export interface LineArtOptions {
  /** 1..100: how faint a line or colour change still becomes a line. */
  detail: number;
  /** 1..5: line width in printed dots. */
  thickness: number;
  /** Also draw a line where two colours meet, for shapes that have no outline of their own. */
  edges: boolean;
  /** 0..100: how large a speck may be and still be removed. */
  cleanup: number;
}

/** Sliding maximum (or minimum) along one line of `n` values. */
function slide(src: Float32Array, dst: Float32Array, from: number, step: number, n: number, r: number, sign: 1 | -1, queue: Int32Array) {
  let head = 0;
  let tail = 0;
  for (let i = 0; i < n + r; i++) {
    if (i < n) {
      const v = src[from + i * step] * sign;
      while (tail > head && src[from + queue[tail - 1] * step] * sign <= v) tail--;
      queue[tail++] = i;
    }
    const at = i - r;
    if (at < 0) continue;
    while (queue[head] < at - r) head++;
    dst[from + at * step] = src[from + queue[head] * step];
  }
}
function morph(src: Float32Array, w: number, h: number, r: number, sign: 1 | -1): Float32Array {
  const mid = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  const queue = new Int32Array(Math.max(w, h) + r + 1);
  for (let y = 0; y < h; y++) slide(src, mid, y * w, 1, w, r, sign, queue);
  for (let x = 0; x < w; x++) slide(mid, out, x, w, h, r, sign, queue);
  return out;
}

function blur(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const r = Math.max(1, Math.ceil(sigma * 2.5));
  const kernel = Float32Array.from({ length: r * 2 + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const sum = kernel.reduce((a, b) => a + b);
  const pass = (from: Float32Array, along: number, across: number, n: number, m: number) => {
    const to = new Float32Array(from.length);
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      let v = 0;
      for (let k = -r; k <= r; k++) v += from[j * across + Math.min(n - 1, Math.max(0, i + k)) * along] * kernel[k + r];
      to[j * across + i * along] = v / sum;
    }
    return to;
  };
  return pass(pass(src, 1, w, w, h), w, 1, h, w);
}

/** Redraw every black pixel with a round pen `width` pixels wide. */
function thicken(mask: Uint8Array, w: number, h: number, width: number): Uint8Array {
  const pen = Math.round(width);
  if (pen < 2) return mask;
  const [first, last] = [-Math.floor((pen - 1) / 2), Math.floor(pen / 2)];
  // An even pen has no centre pixel, so its middle sits half a pixel over.
  const middle = (first + last) / 2;
  const offsets: [number, number][] = [];
  for (let dy = first; dy <= last; dy++) for (let dx = first; dx <= last; dx++) {
    if (Math.hypot(dx - middle, dy - middle) <= pen / 2 + 0.25) offsets.push([dx, dy]);
  }
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!mask[y * w + x]) continue;
    for (const [dx, dy] of offsets) {
      const [nx, ny] = [x + dx, y + dy];
      if (nx >= 0 && nx < w && ny >= 0 && ny < h) out[ny * w + nx] = 1;
    }
  }
  return out;
}

/** Remove connected marks with fewer than `least` pixels. */
function removeSpecks(mask: Uint8Array, w: number, least: number) {
  const seen = new Uint8Array(mask.length);
  const stack: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    const group = [start];
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const p = stack.pop()!;
      const px = p % w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const q = p + dy * w + dx;
        if (px + dx < 0 || px + dx >= w || q < 0 || q >= mask.length || !mask[q] || seen[q]) continue;
        seen[q] = 1;
        group.push(q);
        stack.push(q);
      }
    }
    if (group.length < least) for (const p of group) mask[p] = 0;
  }
}

/** Thin lines along the strongest colour changes, following weaker ones only while they connect. */
function colourEdges(channels: Float32Array[], w: number, h: number, strong: number): Uint8Array {
  const size = new Float32Array(w * h);
  const direction = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    let best = 0;
    for (const c of channels) {
      const gx = (c[i - w + 1] + 2 * c[i + 1] + c[i + w + 1] - c[i - w - 1] - 2 * c[i - 1] - c[i + w - 1]) / 4;
      const gy = (c[i + w - 1] + 2 * c[i + w] + c[i + w + 1] - c[i - w - 1] - 2 * c[i - w] - c[i - w + 1]) / 4;
      const m = Math.hypot(gx, gy);
      if (m > best) {
        best = m;
        // 0: across, 1: falling diagonal, 2: down, 3: rising diagonal
        direction[i] = Math.round(((Math.atan2(gy, gx) + Math.PI) / Math.PI) * 4) % 4;
      }
    }
    size[i] = best;
  }
  const across = [1, w + 1, w, w - 1];
  const thin = new Uint8Array(w * h);
  const stack: number[] = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const d = across[direction[i]];
    if (size[i] < strong * 0.4 || size[i] < size[i - d] || size[i] <= size[i + d]) continue;
    thin[i] = 1;
    if (size[i] >= strong) stack.push(i);
  }
  const out = new Uint8Array(w * h);
  for (const i of stack) out[i] = 1;
  while (stack.length) {
    const i = stack.pop()!;
    for (const d of [1, -1, w, -w, w + 1, w - 1, -w + 1, -w - 1]) {
      if (thin[i + d] && !out[i + d]) {
        out[i + d] = 1;
        stack.push(i + d);
      }
    }
  }
  return out;
}

/**
 * Turn a coloured or shaded picture into black lines on white. Returns 1 for black.
 *
 * Lines and lettering already in the picture are found as marks darker than what lies on both sides
 * of them, so shading and coloured areas turn white while outlines and labels stay. `edges` adds
 * outlines where areas of different colour meet. `printWidth` is how many dots wide this will be
 * printed, so a full-size drawing keeps the same proportions as the print.
 */
export function toLineArt({ width: w, height: h, data }: Pixels, options: LineArtOptions, printWidth = w): Uint8Array {
  const scale = Math.max(1, w / printWidth);
  const n = w * h;
  const channels = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  let light: Float32Array = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const a = data[p + 3] / 255;
    for (let c = 0; c < 3; c++) channels[c][i] = data[p + c] * a + 255 * (1 - a);
    light[i] = 0.2126 * channels[0][i] + 0.7152 * channels[1][i] + 0.0722 * channels[2][i];
  }
  // A picture drawn in light lines on a dark page is flipped, so its lines are the dark part.
  let dark = 0;
  for (const v of light) if (v < 90) dark++;
  if (dark > n * 0.6) light = light.map((v) => 255 - v);

  const smooth = blur(light, w, h, 0.45 * scale);
  // Filling dark marks narrower than this from both sides leaves only what surrounds them.
  const reach = Math.max(2, Math.round(4.5 * scale));
  const surroundings = morph(morph(smooth, w, h, reach, 1), w, h, reach, -1);
  const faintest = 62 - options.detail * 0.54;
  let ink: Uint8Array = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (surroundings[i] - smooth[i] > faintest) ink[i] = 1;

  const speck = 2 + (options.cleanup / 100) * 45;
  removeSpecks(ink, w, speck * scale * scale);

  if (options.edges) {
    const soft = channels.map((c) => blur(c, w, h, 1.1 * scale));
    // Blurring spreads a colour change over more pixels at larger sizes, which weakens each step.
    const edges = colourEdges(soft, w, h, (72 - options.detail * 0.62) / scale);
    // An existing outline has a colour change on both of its sides; keep the one real line.
    const taken = thicken(ink, w, h, 1 + 5.2 * scale);
    for (let i = 0; i < n; i++) if (taken[i]) edges[i] = 0;
    removeSpecks(edges, w, (4 + (options.cleanup / 100) * 26) * scale);
    const drawn = thicken(edges, w, h, options.thickness * scale);
    ink = thicken(ink, w, h, 1 + Math.max(0, options.thickness - 2) * scale);
    for (let i = 0; i < n; i++) if (drawn[i]) ink[i] = 1;
    return ink;
  }
  return thicken(ink, w, h, 1 + Math.max(0, options.thickness - 2) * scale);
}
