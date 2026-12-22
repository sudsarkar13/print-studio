import { Bitmap, ditherPicture, type PictureOptions, type Pixels } from '../core/bitmap';
import { toLineArt, type LineArtOptions } from '../core/lineart';
import { DOTS_WIDE, MAX_ROWS } from '../core/protocol';
import { DIAGRAM_WIDTH, drawDiagram, type Diagram, type LabelMode } from './diagrams';
import { drawPlate, type PlateLabel, type PlateMode } from './plates';
import { LayoutError, Sheet, newCanvas, type Look, type PictureSource } from './sheet';

export type Artwork =
  | { kind: 'diagram'; diagram: Diagram; labels: LabelMode }
  /** An anatomy plate with its names in a key underneath. Only made upright and one strip wide. */
  | { kind: 'plate'; source: PictureSource; names: PlateLabel[]; mode: PlateMode; options: LineArtOptions | PictureOptions }
  | { kind: 'image'; source: PictureSource; options: LineArtOptions | PictureOptions };

/** Black dots in rows, 1 for black. */
export interface Dots {
  width: number;
  height: number;
  dots: Uint8Array;
}

/** Draw at exactly `width` dots, so nothing is resized afterwards. */
export function drawArtwork(art: Artwork, width: number, turned: boolean): Dots {
  if (art.kind === 'plate') return drawPlate(art.source, art.names, width, art.mode, art.options);
  const [w, h] = art.kind === 'diagram' ? [DIAGRAM_WIDTH, art.diagram.height] : [art.source.width, art.source.height];
  const scale = width / (turned ? h : w);
  const height = Math.max(1, Math.round((turned ? w : h) * scale));
  // Checked before drawing, so a very tall picture fails with a message rather than using up memory.
  if (height > MAX_ROWS) throw new LayoutError('This is longer than 50 cm. Print it smaller or turn it the other way.');
  const ctx = newCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  if (turned) {
    ctx.translate(width, 0);
    ctx.rotate(Math.PI / 2);
  }
  if (art.kind === 'diagram') drawDiagram(ctx, art.diagram, art.labels, scale);
  else {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(art.source.image, 0, 0, w * scale, h * scale);
  }
  const pixels = ctx.getImageData(0, 0, width, height) as Pixels;
  if (art.kind === 'image') {
    return { width, height, dots: 'detail' in art.options ? toLineArt(pixels, art.options) : ditherPicture(pixels, art.options) };
  }
  const dots = new Uint8Array(width * height);
  for (let i = 0; i < dots.length; i++) dots[i] = pixels.data[i * 4] < 150 ? 1 : 0;
  return { width, height, dots };
}

export interface ArtworkPage {
  title: string;
  turned: boolean;
  /** 1 fits the paper. 2 or 3 print side-by-side strips to tape together. */
  strips: number;
}

const CUT_GAP = 16;

export function renderArtwork(art: Artwork, { title, turned, strips }: ArtworkPage, look: Look): Bitmap {
  if (strips === 1) {
    const s = new Sheet(look);
    s.space(4);
    if (title) {
      s.text(title, { size: 28, weight: 700, align: 'center' });
      s.space(8);
    }
    s.stamp(drawArtwork(art, s.width, turned));
    s.space(4);
    return s.finish();
  }

  const across = DOTS_WIDE - look.marginLeft - look.marginRight;
  const whole = drawArtwork(art, across * strips, turned);
  const heading = title ? headingFor(title, look) : null;
  const top = heading ? heading.height : 0;
  const rows = top + strips * whole.height + (strips - 1) * (CUT_GAP * 2 + 2);
  if (rows > MAX_ROWS) throw new LayoutError(`Printed ${strips} strips wide, this is longer than 50 cm. Use fewer strips or turn it the other way.`);
  const page = new Bitmap(DOTS_WIDE, rows);
  if (heading) page.data.set(heading.data);
  let y = top;
  for (let strip = 0; strip < strips; strip++) {
    if (strip) {
      y += CUT_GAP;
      for (let x = 0; x < DOTS_WIDE; x++) if (x % 16 < 9) for (const dy of [0, 1]) page.set(x, y + dy);
      y += 2 + CUT_GAP;
    }
    for (let row = 0; row < whole.height; row++, y++) {
      const from = row * whole.width + strip * across;
      for (let x = 0; x < across; x++) if (whole.dots[from + x]) page.set(look.marginLeft + x, y);
    }
  }
  return page;
}

function headingFor(title: string, look: Look): Bitmap {
  const s = new Sheet({ ...look, border: 'none' });
  s.text(title, { size: 28, weight: 700, align: 'center' });
  s.space(10);
  return s.finish();
}
