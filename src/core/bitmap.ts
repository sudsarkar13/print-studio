/** One bit per dot, 1 = black, leftmost dot in the lowest bit of each byte (the printer's order). */
export class Bitmap {
  readonly data: Uint8Array;
  constructor(readonly width: number, readonly height: number, data?: Uint8Array) {
    if (width % 8) throw new Error('Bitmap width must be a multiple of 8');
    this.data = data ?? new Uint8Array((width / 8) * height);
  }
  get(x: number, y: number): boolean {
    return !!((this.data[y * (this.width / 8) + (x >> 3)] >> (x & 7)) & 1);
  }
  set(x: number, y: number): void {
    this.data[y * (this.width / 8) + (x >> 3)] |= 1 << (x & 7);
  }
}

export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** Brightness 0..255 per pixel, with transparency shown on white paper. */
export function toLuminance({ width, height, data }: Pixels): Float32Array {
  const out = new Float32Array(width * height);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    const a = data[p + 3] / 255;
    out[i] = (0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2]) * a + 255 * (1 - a);
  }
  return out;
}

/** Turn a finished page into dots. Pictures are already pure black and white by this point. */
export function thresholdPixels(pixels: Pixels, cutoff = 150): Bitmap {
  const lum = toLuminance(pixels);
  const out = new Bitmap(pixels.width, pixels.height);
  for (let y = 0, i = 0; y < pixels.height; y++) {
    for (let x = 0; x < pixels.width; x++, i++) if (lum[i] < cutoff) out.set(x, y);
  }
  return out;
}

export type PictureStyle = 'smooth' | 'punchy' | 'lineart';
export interface PictureOptions {
  style: PictureStyle;
  /** -100..100 */
  brightness: number;
  /** -100..100 */
  contrast: number;
}

/** Stretch the tones so the darkest and lightest 1% become pure black and white. */
function autoLevel(lum: Float32Array): void {
  const histogram = new Uint32Array(256);
  for (const v of lum) histogram[Math.min(255, Math.max(0, Math.round(v)))]++;
  const clip = lum.length * 0.01;
  let low = 0;
  let high = 255;
  for (let n = 0; low < 255 && (n += histogram[low]) <= clip; ) low++;
  for (let n = 0; high > 0 && (n += histogram[high]) <= clip; ) high--;
  // A nearly flat picture has no real tones to stretch; stretching would only amplify noise.
  if (high - low < 16) return;
  for (let i = 0; i < lum.length; i++) lum[i] = ((lum[i] - low) * 255) / (high - low);
}

const KERNELS = {
  // [dx, dy, weight]
  smooth: [[1, 0, 7 / 16], [-1, 1, 3 / 16], [0, 1, 5 / 16], [1, 1, 1 / 16]],
  punchy: [[1, 0, 1 / 8], [2, 0, 1 / 8], [-1, 1, 1 / 8], [0, 1, 1 / 8], [1, 1, 1 / 8], [0, 2, 1 / 8]],
} as const;

/** Convert a picture to black and white dots. Returns 1 for black. */
export function ditherPicture(pixels: Pixels, options: PictureOptions): Uint8Array {
  const { width, height } = pixels;
  const lum = toLuminance(pixels);
  autoLevel(lum);
  const gain = options.contrast >= 0 ? 1 + options.contrast / 50 : 1 + options.contrast / 100;
  const shift = options.brightness * 1.28;
  for (let i = 0; i < lum.length; i++) lum[i] = Math.min(255, Math.max(0, (lum[i] - 128) * gain + 128 + shift));

  const out = new Uint8Array(width * height);
  if (options.style === 'lineart') {
    for (let i = 0; i < lum.length; i++) out[i] = lum[i] < 128 ? 1 : 0;
    return out;
  }
  const kernel = KERNELS[options.style];
  for (let y = 0; y < height; y++) {
    // Alternate direction on each row so the error does not smear into diagonal worms.
    const dir = y % 2 ? -1 : 1;
    for (let n = 0, x = dir === 1 ? 0 : width - 1; n < width; n++, x += dir) {
      const i = y * width + x;
      const black = lum[i] < 128;
      out[i] = black ? 1 : 0;
      const error = lum[i] - (black ? 0 : 255);
      for (const [dx, dy, weight] of kernel) {
        const nx = x + dx * dir;
        const ny = y + dy;
        if (nx >= 0 && nx < width && ny < height) lum[ny * width + nx] += error * weight;
      }
    }
  }
  return out;
}
