import { GlobalFonts, Path2D, createCanvas } from '@napi-rs/canvas';
import { BarcodeFormat, BinaryBitmap, DecodeHintType, HybridBinarizer, MultiFormatReader, RGBLuminanceSource } from '@zxing/library';
import jsQR from 'jsqr';
import { mkdirSync, writeFileSync } from 'node:fs';
import type { Bitmap } from '../src/core/bitmap';
import { BORDERS } from '../src/print/borders';
import type { Label, QrDocument } from '../src/print/documents';
import { PRINT_FONT, useCanvasFactory, type Look } from '../src/print/sheet';

export const OUT = process.env.PREVIEW_DIR;
export const plain: Look = { marginLeft: 20, marginRight: 20, border: 'none', art: null, textScale: 1, oneLine: false };
export const borders = BORDERS.map((b) => b.id);
/** One of each kind, for checks too slow to run on every design. */
export const sampled = [...new Map(BORDERS.map((b) => [`${b.category}${b.inset}`, b.id])).values(), 'none', 'line', 'double', 'ticket', 'stamp'];

/** Draw with a Node canvas and the real print fonts. */
export function setUpCanvas() {
  const dir = 'node_modules/@fontsource/ibm-plex-sans-condensed/files';
  for (const w of [500, 700]) for (const set of ['latin', 'latin-ext']) {
    GlobalFonts.registerFromPath(`${dir}/ibm-plex-sans-condensed-${set}-${w}-normal.woff2`, PRINT_FONT);
  }
  Object.assign(globalThis, { Path2D });
  useCanvasFactory((w, h) => createCanvas(w, h) as never);
  if (OUT) mkdirSync(OUT, { recursive: true });
}

/** The dots as a picture, enlarged and with the paper's blank edges, as a camera would see them. */
export function photograph(b: Bitmap, scale = 2, edge = 36) {
  const width = (b.width + edge * 2) * scale;
  const height = (b.height + edge * 2) * scale;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < b.height * scale; y++) for (let x = 0; x < b.width * scale; x++) {
    if (b.get(Math.floor(x / scale), Math.floor(y / scale))) data.fill(0, ((y + edge * scale) * width + x + edge * scale) * 4, ((y + edge * scale) * width + x + edge * scale) * 4 + 3);
  }
  return { data, width, height };
}
export function save(name: string, b: Bitmap) {
  if (!OUT) return b;
  const p = photograph(b, 1);
  const c = createCanvas(p.width, p.height);
  const ctx = c.getContext('2d');
  const image = ctx.createImageData(p.width, p.height);
  image.data.set(p.data);
  ctx.putImageData(image, 0, 0);
  writeFileSync(`${OUT}/${name}.png`, c.toBuffer('image/png'));
  return b;
}
export const scanQr = (b: Bitmap) => {
  const p = photograph(b);
  return jsQR(p.data, p.width, p.height)?.data;
};
export const scanBarcode = (b: Bitmap) => {
  const p = photograph(b);
  const grey = new Uint8ClampedArray(p.width * p.height).map((_, i) => p.data[i * 4]);
  const reader = new MultiFormatReader();
  const hints = new Map<DecodeHintType, unknown>([[DecodeHintType.TRY_HARDER, true], [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.CODE_128, BarcodeFormat.EAN_13]]]);
  return reader.decode(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(grey, p.width, p.height))), hints as never).getText();
};


export const label: Label = { name: 'Basmati rice', price: '120', currency: 'INR', note: '1 kg', code: 'RICE-1KG', codeType: 'barcode', height: 0 };
export const qr: QrDocument = { kind: 'text', text: 'https://example.com/नमस्ते', upiId: '', upiName: '', upiAmount: '', wifiName: '', wifiPassword: '', title: 'Scan', caption: '', size: 'medium' };
