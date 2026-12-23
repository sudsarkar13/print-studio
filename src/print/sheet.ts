import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import { Bitmap, ditherPicture, thresholdPixels, type PictureOptions, type Pixels } from '../core/bitmap';
import { DOTS_PER_MM, DOTS_WIDE, MAX_ROWS } from '../core/protocol';
import { borderOf, type BorderId } from './borders';
import { graphicOf, type GraphicId } from './graphics';

export const PRINT_FONT = 'IBM Plex Sans Condensed';

type Canvas = { width: number; height: number; getContext(type: '2d', options?: object): CanvasRenderingContext2D | null };
let createCanvas = (width: number, height: number): Canvas => {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
};
export const newCanvas = (width: number, height: number) => createCanvas(width, height);
/** Tests draw with a Node canvas. */
export const useCanvasFactory = (factory: typeof createCanvas) => void (createCanvas = factory);

/** The roll is 50 mm wide. The printer reaches the middle 48 mm of it. */
export const PAPER_MM = 50;

export interface PictureSource {
  image: CanvasImageSource;
  width: number;
  height: number;
}
export type Art =
  | { type: 'graphic'; id: GraphicId; mm: number }
  | { type: 'picture'; source: PictureSource; mm: number; options: PictureOptions };

/** Everything around the content that all documents share. */
export interface Look {
  /** Dots kept clear on each side, where paper that sits off-centre can lose print. */
  marginLeft: number;
  marginRight: number;
  border: BorderId;
  art: Art | null;
  /** Multiplies every text size. */
  textScale: number;
  /** Shrink long lines to fit instead of wrapping them onto the next line. */
  oneLine: boolean;
}

/** Smallest text allowed: 1.25 mm tall. Anything smaller turns to specks on thermal paper. */
export const MIN_TEXT = 10;
export const MAX_TEXT = 200;

const setFont = (ctx: CanvasRenderingContext2D, size: number, weight: number) => {
  ctx.font = `${weight} ${size}px "${PRINT_FONT}", sans-serif`;
};
const lineStep = (size: number) => Math.round(size * 1.25);

/** Tab stops are the same distance apart at every text size, so columns line up. */
export const TAB = 10 * DOTS_PER_MM;
/** The parts of a line between its tabs, each with the place it starts. */
function tabbed(ctx: CanvasRenderingContext2D, line: string) {
  let width = 0;
  // Tabs with nothing after them take no room.
  const parts = line.replace(/\t+$/, '').split('\t').map((text, i) => {
    // A stop closer than half a digit is skipped, as browsers do in a text box.
    if (i) width = (Math.floor((width + ctx.measureText('0').width / 2) / TAB) + 1) * TAB;
    const x = width;
    width += ctx.measureText(text).width;
    return { text, x };
  });
  return { parts, width };
}
const widthOf = (ctx: CanvasRenderingContext2D, line: string) => tabbed(ctx, line).width;
function drawLine(ctx: CanvasRenderingContext2D, line: string, x: number, y: number, align: Align) {
  const { parts, width } = tabbed(ctx, line);
  const left = align === 'left' ? x : align === 'right' ? x - width : x - width / 2;
  for (const part of parts) ctx.fillText(part.text, left + part.x, y);
}

let measuring: CanvasRenderingContext2D | null = null;
/** The largest size, up to `size`, at which every line fits in `width`. */
export function fitSize(lines: string[], size: number, weight: number, width: number): number {
  const ctx = (measuring ??= createCanvas(8, 8).getContext('2d')!);
  const widest = (at: number) => {
    setFont(ctx, at, weight);
    return Math.max(0, ...lines.map((line) => widthOf(ctx, line)));
  };
  if (widest(size) <= width) return size;
  let [fits, over] = [1, size];
  while (over - fits > 1) {
    const middle = Math.floor((fits + over) / 2);
    if (widest(middle) <= width) fits = middle;
    else over = middle;
  }
  return fits;
}

const TOO_LONG = 'A line is too long to read on one line at this width. Print it sideways, shorten it, or let long lines wrap.';
const TOO_MANY_TABS = 'There are too many tabs on one line. Remove some, or let long lines wrap.';

/** A problem the person can fix by changing what they typed. */
export class LayoutError extends Error {}

export type Align = 'left' | 'center' | 'right';
interface TextStyle {
  size?: number;
  weight?: 500 | 700;
  align?: Align;
  oneLine?: boolean;
}

/**
 * Draws top to bottom at one canvas pixel per printed dot, then turns the page into dots.
 * QR codes and barcodes land on whole dots, and pictures are dithered before they are placed, so
 * nothing is blurred or resampled on the way to the paper.
 */
export class Sheet {
  readonly left: number;
  readonly width: number;
  y = 0;
  private readonly ctx: CanvasRenderingContext2D;

  constructor(private readonly look: Look) {
    const inset = borderOf(look.border).inset;
    this.left = look.marginLeft + inset;
    this.width = DOTS_WIDE - look.marginLeft - look.marginRight - inset * 2;
    // Transparent, so a border drawn underneath still shows.
    this.ctx = createCanvas(DOTS_WIDE, MAX_ROWS).getContext('2d', { willReadFrequently: true })!;
    this.ctx.fillStyle = '#000';
    this.ctx.textBaseline = 'alphabetic';
  }

  private get inset() {
    return borderOf(this.look.border).inset;
  }
  private get center() {
    return this.left + this.width / 2;
  }
  /** Codes may use the blank side margins as their quiet zone, but never run into a border. */
  private get codeWidth() {
    return this.inset ? this.width : 2 * Math.min(this.center, DOTS_WIDE - this.center);
  }

  space(dots: number) {
    this.y += dots;
  }

  private font(size: number, weight: number) {
    setFont(this.ctx, size, weight);
  }

  private scaled(size: number) {
    return Math.min(MAX_TEXT, Math.max(MIN_TEXT, Math.round(size * this.look.textScale)));
  }

  /** The size that keeps each line whole, or an explanation when none is readable. */
  private shrink(text: string, size: number, weight: number, width: number) {
    const fitted = fitSize(text.split(/\r?\n/), size, weight, width);
    if (fitted < MIN_TEXT) throw new LayoutError(text.includes('\t') ? TOO_MANY_TABS : TOO_LONG);
    return fitted;
  }

  private reserve(height: number) {
    if (this.y + height + this.inset * 2 > MAX_ROWS) throw new LayoutError('This is longer than 50 cm. Split it into shorter prints.');
  }

  private wrap(text: string, width: number): string[] {
    const lines: string[] = [];
    for (const paragraph of text.split(/\r?\n/)) {
      let line = '';
      for (const token of paragraph.split(/(\s+)/)) {
        if (widthOf(this.ctx, (line + token).trimEnd()) <= width) {
          line += token;
          continue;
        }
        if (line.trim()) lines.push(line.trimEnd());
        line = '';
        // A single word wider than the paper is split wherever it has to be.
        for (const char of token.trimStart()) {
          if (line && widthOf(this.ctx, line + char) > width) {
            lines.push(line);
            line = '';
          }
          line += char;
        }
      }
      lines.push(line.trimEnd());
    }
    return lines;
  }

  private drawLines(lines: string[], left: number, width: number, size: number, align: Align) {
    const step = lineStep(size);
    this.reserve(lines.length * step);
    const x = align === 'left' ? left : align === 'right' ? left + width : left + Math.round(width / 2);
    lines.forEach((line, i) => drawLine(this.ctx, line, x, this.y + i * step + size, align));
    return lines.length * step;
  }

  text(text: string, { size = 24, weight = 500, align = 'left', oneLine = this.look.oneLine }: TextStyle = {}) {
    if (!text) return;
    let at = this.scaled(size);
    if (oneLine) at = this.shrink(text, at, weight, this.width);
    this.font(at, weight);
    const lines = oneLine ? text.split(/\r?\n/) : this.wrap(text, this.width);
    this.y += this.drawLines(lines, this.left, this.width, at, align);
  }

  /** Text on the left, which can wrap, with a value kept whole on the right. */
  pair(label: string, value: string, { size = 24, weight = 500 }: TextStyle = {}) {
    // The value is usually money, so it shrinks before it is ever split.
    const at = this.shrink(value, this.scaled(size), weight, this.width);
    this.font(at, weight);
    const valueWidth = Math.ceil(widthOf(this.ctx, value));
    const labelWidth = this.width - valueWidth - 16;
    if (labelWidth < 80) {
      this.drawPart(label, this.width, at, weight, 'left');
      this.font(at, weight);
      this.y += this.drawLines([value], this.left, this.width, at, 'right');
      return;
    }
    this.drawLines([value], this.left, this.width, at, 'right');
    const top = this.y;
    this.drawPart(label, labelWidth, at, weight, 'left');
    this.y = Math.max(this.y, top + lineStep(at));
  }

  private drawPart(text: string, width: number, size: number, weight: number, align: Align) {
    const at = this.look.oneLine ? this.shrink(text, size, weight, width) : size;
    this.font(at, weight);
    // Smaller text beside a full-size value still sits on the same baseline.
    this.y += size - at;
    this.y += this.drawLines(this.look.oneLine ? text.split(/\r?\n/) : this.wrap(text, width), this.left, width, at, align);
  }

  rule(style: 'dashed' | 'solid' = 'dashed') {
    this.space(10);
    this.reserve(2);
    if (style === 'solid') this.ctx.fillRect(this.left, this.y, this.width, 2);
    else for (let x = this.left; x < this.left + this.width; x += 10) this.ctx.fillRect(x, this.y, 5, 2);
    this.space(12);
  }

  /** Uses the largest whole number of dots per module that fits in `target`. */
  qr(content: string, target: number) {
    let modules;
    try {
      modules = QRCode.create(content, { errorCorrectionLevel: 'M' }).modules;
    } catch {
      throw new LayoutError('This is too much text for a QR code. Shorten it.');
    }
    const quiet = 4;
    const count = modules.size + quiet * 2;
    const scale = Math.floor(Math.min(target, this.codeWidth) / count);
    // Below 3 dots (0.375 mm) per module, phone cameras struggle with thermal prints.
    if (scale < 3) {
      throw new LayoutError(
        this.inset
          ? 'This QR code is too dense to scan at this size. Shorten the content, pick a larger size or remove the border.'
          : 'This QR code is too dense to scan at this size. Shorten the content or pick a larger size.',
      );
    }
    const size = scale * count;
    const x0 = Math.round(this.center - size / 2);
    this.reserve(size);
    for (let r = 0; r < modules.size; r++) {
      for (let c = 0; c < modules.size; c++) {
        if (modules.data[r * modules.size + c]) {
          this.ctx.fillRect(x0 + (c + quiet) * scale, this.y + (r + quiet) * scale, scale, scale);
        }
      }
    }
    this.y += size;
  }

  barcode(value: string, height = 80) {
    const isEan = /^\d{13}$/.test(value);
    const target: { encodings?: { data: string }[] } = {};
    try {
      JsBarcode(target, value, { format: isEan ? 'EAN13' : 'CODE128' });
    } catch {
      throw new LayoutError(
        isEan
          ? 'This 13-digit barcode has a wrong check digit. Check the last number.'
          : 'A barcode can only hold plain letters, numbers and symbols. Use a QR code for other text.',
      );
    }
    const bars = target.encodings!.map((e) => e.data).join('');
    const quiet = 10;
    const scale = Math.min(3, Math.floor(this.codeWidth / (bars.length + quiet * 2)));
    if (scale < 2) throw new LayoutError(`This is too long for a barcode on ${PAPER_MM} mm paper. Shorten it${this.inset ? ', remove the border' : ''} or use a QR code.`);
    this.reserve(height);
    const x0 = Math.round(this.center - (bars.length * scale) / 2);
    for (let i = 0; i < bars.length; i++) {
      if (bars[i] === '1') this.ctx.fillRect(x0 + i * scale, this.y, scale, height);
    }
    this.y += height + 4;
    this.text(value, { size: 22, align: 'center', oneLine: true });
  }

  /** Without a border a full-width picture uses every dot the printer has. */
  picture(source: PictureSource, options: PictureOptions, { turned = false, maxWidth = Infinity } = {}) {
    const full = this.inset ? this.width : maxWidth === Infinity ? DOTS_WIDE : this.width;
    const outWidth = Math.min(full, maxWidth);
    const x0 = full === DOTS_WIDE ? 0 : Math.round(this.center - outWidth / 2);
    const [w, h] = turned ? [source.height, source.width] : [source.width, source.height];
    const outHeight = Math.max(1, Math.round((h * outWidth) / w));
    this.reserve(outHeight);
    const ctx = createCanvas(outWidth, outHeight).getContext('2d', { willReadFrequently: true })!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (turned) {
      ctx.translate(outWidth, 0);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(source.image, 0, 0, outHeight, outWidth);
    } else {
      ctx.drawImage(source.image, 0, 0, outWidth, outHeight);
    }
    const pixels = ctx.getImageData(0, 0, outWidth, outHeight);
    const dots = ditherPicture(pixels as Pixels, options);
    dots.forEach((black, i) => {
      const v = black ? 0 : 255;
      pixels.data.set([v, v, v, 255], i * 4);
    });
    this.ctx.putImageData(pixels, x0, this.y);
    this.y += outHeight;
  }

  graphic(id: GraphicId, size: number) {
    this.reserve(size);
    this.ctx.save();
    this.ctx.translate(Math.round(this.center - size / 2), this.y);
    this.ctx.scale(size / 256, size / 256);
    this.ctx.fill(new Path2D(graphicOf(id).path));
    this.ctx.restore();
    this.y += size;
  }

  /** Finished black dots, placed as they are. */
  stamp({ width, height, dots }: { width: number; height: number; dots: Uint8Array }) {
    this.reserve(height);
    const ctx = createCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
    const pixels = ctx.createImageData(width, height);
    for (let i = 0; i < dots.length; i++) if (dots[i]) pixels.data[i * 4 + 3] = 255;
    this.ctx.putImageData(pixels, Math.round(this.center - width / 2), this.y);
    this.y += height;
  }

  /** The logo or graphic chosen for this document, if any. */
  art() {
    const { art } = this.look;
    if (!art) return;
    const size = Math.min(art.mm * DOTS_PER_MM, this.width);
    if (art.type === 'graphic') this.graphic(art.id, size);
    else this.picture(art.source, art.options, { maxWidth: size });
    this.space(8);
  }

  /** Direct access for test patterns. */
  fill(x: number, y: number, w: number, h: number) {
    this.ctx.fillRect(x, y, w, h);
  }

  /** With `fixedHeight`, the content is centred in a label of exactly that many dots. */
  finish(fixedHeight?: number): Bitmap {
    const used = Math.max(1, Math.ceil(this.y));
    const needed = used + this.inset * 2;
    if (fixedHeight && needed > fixedHeight) {
      throw new LayoutError(`This needs ${Math.ceil(needed / 8)} mm but the label is ${fixedHeight / 8} mm tall. Remove something or pick a taller label.`);
    }
    const height = fixedHeight ?? needed;
    const page = createCanvas(DOTS_WIDE, height);
    const ctx = page.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, DOTS_WIDE, height);
    ctx.fillStyle = ctx.strokeStyle = '#000';
    const { marginLeft, marginRight, border } = this.look;
    borderOf(border).draw(ctx, marginLeft, 0, DOTS_WIDE - marginLeft - marginRight, height);
    ctx.drawImage(this.ctx.canvas, 0, 0, DOTS_WIDE, used, 0, Math.floor((height - used) / 2), DOTS_WIDE, used);
    return thresholdPixels(ctx.getImageData(0, 0, DOTS_WIDE, height) as Pixels);
  }
}

/** One typed line and how it prints. */
export interface Line {
  text: string;
  size: number;
  weight: 500 | 700;
  align: Align;
  /** Has a size of its own, instead of sharing one with the other lines. */
  own: boolean;
}

/** Shrinks lines until each fits. A line with its own size shrinks alone, and the rest stay equal. */
function fitLines(lines: Line[], width: number): Line[] {
  const sizes = lines.map((line) => fitSize([line.text], line.size, line.weight, width));
  const shared = Math.min(...sizes.filter((_, i) => !lines[i].own));
  return lines.map((line, i) => ({ ...line, size: line.own ? sizes[i] : shared }));
}

const printable = (look: Look) => DOTS_WIDE - look.marginLeft - look.marginRight - borderOf(look.border).inset * 2;

/** The lines at the size that keeps each one whole across the paper. */
export const fitAcross = (lines: Line[], look: Look) => fitLines(lines, printable(look));

/** The lines at the size that fits them all side by side when they run along the paper. */
export function fitAlong(lines: Line[], look: Look): Line[] {
  const tall = lines.reduce((sum, line) => sum + line.size * 1.25, 0);
  const room = Math.min(tall, printable(look));
  return fitLines(lines.map((line) => ({ ...line, size: Math.max(1, Math.floor((line.size * room) / tall)) })), MAX_ROWS - borderOf(look.border).inset * 2 - 32);
}

/**
 * Text that runs along the paper instead of across it, for lines too long for 50 mm. Turn the
 * print a quarter turn to read it. The paper's width limits its height, so many lines shrink.
 */
export function renderAlong(typed: Line[], look: Look): Bitmap {
  const lines = fitAlong(typed, look);
  if (lines.some((line) => line.size < MIN_TEXT)) throw new LayoutError('This is too much text to print sideways. Use fewer or shorter lines.');
  const { inset } = borderOf(look.border);
  const across = DOTS_WIDE - look.marginLeft - look.marginRight;

  const probe = createCanvas(8, 8).getContext('2d')!;
  const textWidth = Math.ceil(Math.max(...lines.map((line) => {
    setFont(probe, line.size, line.weight);
    return widthOf(probe, line.text);
  })));
  // Bitmaps are whole bytes wide.
  const length = Math.ceil((textWidth + inset * 2 + 32) / 8) * 8;
  const ctx = createCanvas(length, DOTS_WIDE).getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, length, DOTS_WIDE);
  ctx.fillStyle = ctx.strokeStyle = '#000';
  borderOf(look.border).draw(ctx, 0, look.marginRight, length, across);
  let y = look.marginRight + Math.floor((across - lines.reduce((sum, line) => sum + lineStep(line.size), 0)) / 2);
  for (const { text, size, weight, align } of lines) {
    setFont(ctx, size, weight);
    drawLine(ctx, text, align === 'left' ? inset + 16 : align === 'right' ? length - inset - 16 : length / 2, y + size, align);
    y += lineStep(size);
  }

  const flat = thresholdPixels(ctx.getImageData(0, 0, length, DOTS_WIDE) as Pixels);
  const turned = new Bitmap(DOTS_WIDE, length);
  for (let y = 0; y < DOTS_WIDE; y++) for (let fx = 0; fx < length; fx++) if (flat.get(fx, y)) turned.set(DOTS_WIDE - 1 - y, fx);
  return turned;
}
