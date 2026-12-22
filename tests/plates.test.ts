import { createCanvas } from '@napi-rs/canvas';
import { beforeAll, describe, expect, it } from 'vitest';
import plates from '../src/print/anatomy.data.json';
import raw from '../src/print/anatomy.labels.json';
import { drawPlate, stripsToRead, type PlateLabel, type PlateText } from '../src/print/plates';
import { setUpCanvas } from './helpers';

const text = raw as unknown as Record<string, PlateText>;
const size = new Map(plates.map((p) => [p.n, p]));
const options = { style: 'punchy', brightness: 8, contrast: 22 } as const;

beforeAll(setUpCanvas);

describe('names read from the anatomy plates', () => {
  const all = Object.entries(text).flatMap(([n, t]) => t.k.map((l) => ({ n: Number(n), l })));

  it('belong to a plate and lie inside it', () => {
    for (const { n, l } of all) {
      const p = size.get(n)!;
      expect(p, `plate ${n}`).toBeTruthy();
      for (const [x, y, w, h] of l.b) {
        expect(x >= -6 && y >= -6 && x + w <= p.w + 6 && y + h <= p.h + 6, `${n}: ${l.t}`).toBe(true);
      }
    }
  });

  it('are whole names, never half of one', () => {
    const halves = all.filter(({ l }) => !/^[A-ZÆŒÜ][A-Za-zæœü' -]{2,}$/.test(l.t) || / (of|for|and|the|to|in|with)$/i.test(l.t)
      || /^(of|for|and|pollicis|digitorum|brevis|longus|flexor|extensor|foramen|nerve|artery)$/i.test(l.t));
    expect(halves.map(({ n, l }) => `${n}: ${l.t}`)).toEqual([]);
  });
});

describe('drawPlate', () => {
  const label = (t: string, x: number, y: number, s: PlateLabel['s']): PlateLabel => ({ t, b: [[x, y, 90, 12]], s, y: y + 6 });
  const picture = () => {
    const c = createCanvas(500, 300);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 500, 300);
    ctx.fillStyle = '#000';
    ctx.fillRect(150, 60, 180, 200);
    return { image: c as never, width: 500, height: 300 };
  };
  const names = [label('Frontal', 380, 80, 'r'), label('Parietal', 20, 80, 'l'), label('Mental foramen', 380, 90, 'r'), label('Vomer', 200, 20, 'in')];

  it('is exactly as wide as the paper and adds the names below', () => {
    const drawn = drawPlate(picture(), names, 384, 'names', options);
    const bare = drawPlate(picture(), [], 384, 'names', options);
    expect(drawn.width).toBe(384);
    expect(drawn.dots.length).toBe(drawn.width * drawn.height);
    expect(drawn.height).toBeGreaterThan(bare.height - 60);
    expect(drawn.dots.subarray(-384 * 24).some(Boolean)).toBe(true);
  });

  it('leaves room to write when the names are blanks', () => {
    const ink = (mode: 'names' | 'blank') => drawPlate(picture(), names, 384, mode, options).dots.reduce((a, b) => a + b, 0);
    expect(ink('blank')).not.toBe(ink('names'));
  });

  it('works as lines only', () => {
    expect(drawPlate(picture(), names, 384, 'names', { detail: 55, thickness: 2, edges: true, cleanup: 35 }).width).toBe(384);
  });
});

it('asks for more strips when the lettering is small', () => {
  expect(stripsToRead({ k: [], h: 30 }, 700, 384)).toBe(1);
  expect(stripsToRead({ k: [], h: 15 }, 600, 384)).toBe(2);
  expect(stripsToRead({ k: [], h: 9 }, 900, 384)).toBe(3);
});
