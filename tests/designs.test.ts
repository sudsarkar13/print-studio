import { Path2D, createCanvas } from '@napi-rs/canvas';
import jsQR from 'jsqr';
import { beforeAll, describe, expect, it } from 'vitest';
import { Bitmap, thresholdPixels } from '../src/core/bitmap';
import { BORDERS, borderOf } from '../src/print/borders';
import { renderLabel, renderQr } from '../src/print/documents';
import { GRAPHICS, graphicOf } from '../src/print/graphics';
import { borders, label, photograph, plain, qr, sampled, scanBarcode, setUpCanvas } from './helpers';

beforeAll(setUpCanvas);

describe('borders', () => {
  /** The border alone on a page, as `Sheet.finish` draws it with 20-dot margins. */
  const drawn = new Map<string, Bitmap>();
  const blankPage = (border: string, height = 160) => {
    const key = `${border}@${height}`;
    if (!drawn.has(key)) drawn.set(key, drawPage(border, height));
    return drawn.get(key)!;
  };
  const drawPage = (border: string, height: number) => {
    const ctx = createCanvas(384, height).getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 384, height);
    ctx.fillStyle = ctx.strokeStyle = '#000';
    borderOf(border).draw(ctx as never, 20, 0, 344, height);
    return thresholdPixels(ctx.getImageData(0, 0, 384, height) as never);
  };

  it('has hundreds of designs with their own names, and no two that look the same', () => {
    expect(BORDERS.length).toBeGreaterThan(250);
    expect(new Set(borders).size).toBe(BORDERS.length);
    expect(new Set(BORDERS.map((b) => `${b.category}/${b.name}`)).size).toBe(BORDERS.length);
    const looks = new Map<string, string>();
    for (const b of BORDERS) {
      const picture = Buffer.from(blankPage(b.id).data).toString('base64');
      expect(looks.get(picture), `${b.id} looks like`).toBeUndefined();
      looks.set(picture, b.id);
    }
  }, 20000);

  it('keeps every design inside the margins, clear of the content, and on all four sides', () => {
    const wrong: string[] = [];
    for (const { id, inset } of BORDERS) {
      if (id === 'none') continue;
      const b = blankPage(id);
      const [w, h] = [b.width, b.height];
      let [outside, over, top, bottom, left, right] = [0, 0, 0, 0, 0, 0];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (!((b.data[y * 48 + (x >> 3)] >> (x & 7)) & 1)) continue;
        if (x < 19 || x >= w - 19) outside++;
        if (x >= 20 + inset && x < w - 20 - inset && y >= inset && y < h - inset) over++;
        if (y < inset) top++;
        if (y >= h - inset) bottom++;
        if (x < 20 + inset) left++;
        if (x >= w - 20 - inset) right++;
      }
      if (outside) wrong.push(`${id}: outside the margins`);
      if (over) wrong.push(`${id}: over the content`);
      if (Math.min(top, bottom, left, right) < 100) wrong.push(`${id}: missing on a side (${top} ${bottom} ${left} ${right})`);
    }
    expect(wrong).toEqual([]);
  }, 20000);

  it('leaves QR codes readable inside every design', () => {
    const short = { ...qr, text: 'https://a.co/1', title: '' };
    const failed = borders.filter((border) => {
      const p = photograph(renderQr(short, { ...plain, border }), 1);
      return jsQR(p.data, p.width, p.height)?.data !== short.text;
    });
    expect(failed).toEqual([]);
  }, 60000);

  it.each(sampled)('%s: barcodes still scan inside it', (border) => {
    // This scanner library trips over parallel lines beside a barcode (it rounds the quiet zone
    // wrongly; Apple's reads them), so show it only what is inside the border.
    const whole = renderLabel({ ...label, code: 'RICE1' }, { ...plain, border });
    const inside = new Bitmap(whole.width, whole.height);
    const edge = 20 + Math.max(0, borderOf(border).inset - 6);
    for (let y = 0; y < whole.height; y++) for (let x = edge; x < whole.width - edge; x++) if (whole.get(x, y)) inside.set(x, y);
    expect(scanBarcode(inside)).toBe('RICE1');
  });

  it('draws the longest print in good time', () => {
    const started = performance.now();
    for (const border of ['diamonds-bold', 'row-leaf', 'ticket']) blankPage(border, 3000);
    expect(performance.now() - started).toBeLessThan(3000);
  });

  it('fills a fixed label size exactly, and says when a border makes a barcode too wide', () => {
    expect(renderLabel({ ...label, code: 'RICE1', height: 50 }, { ...plain, border: 'line' }).height).toBe(400);
    expect(() => renderLabel({ ...label, code: 'RICE-1KG-LONG' }, { ...plain, border: 'hearts' })).toThrow(/remove the border/);
  });
});


describe('graphics', () => {
  it('prints every built-in graphic', () => {
    expect(GRAPHICS.length).toBeGreaterThan(500);
    expect(new Set(GRAPHICS.map((g) => g.id)).size).toBe(GRAPHICS.length);
    expect(new Set(GRAPHICS.map((g) => g.name)).size).toBe(GRAPHICS.length);
    for (const { id } of GRAPHICS) {
      const ctx = createCanvas(96, 96).getContext('2d');
      ctx.scale(96 / 256, 96 / 256);
      ctx.fill(new Path2D(graphicOf(id).path));
      const b = thresholdPixels(ctx.getImageData(0, 0, 96, 96) as never);
      const black = b.data.reduce((n, byte) => n + byte.toString(2).replace(/0/g, '').length, 0) / (b.width * b.height);
      expect(black, id).toBeGreaterThan(0.01);
      expect(black, id).toBeLessThan(0.9);
    }
    // Saved pages may still hold the first library's names.
    for (const [old, now] of [['store', 'storefront'], ['glass', 'wine'], ['snowflake', 'snowflake'], ['gone', 'heart']]) expect(graphicOf(old).id).toBe(now);
  });
});
