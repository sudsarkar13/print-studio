import { createCanvas } from '@napi-rs/canvas';
import { beforeAll, describe, expect, it } from 'vitest';
import { drawArtwork, renderArtwork } from '../src/print/artwork';
import { DIAGRAMS, DIAGRAM_WIDTH, diagramOf, drawDiagram, labelLayout } from '../src/print/diagrams';
import { borderOf } from '../src/print/borders';
import { Pen } from '../src/print/diagrams/pen';
import { plain, save, setUpCanvas } from './helpers';

beforeAll(setUpCanvas);

type Point = [number, number];
const crosses = (a: Point, b: Point, c: Point, d: Point) => {
  const side = (p: Point, q: Point, r: Point) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
};

describe('labelled diagrams', () => {
  it('have their own names and cover all three subjects', () => {
    expect(new Set(DIAGRAMS.map((d) => d.id)).size).toBe(DIAGRAMS.length);
    expect(new Set(DIAGRAMS.map((d) => d.name)).size).toBe(DIAGRAMS.length);
    for (const subject of ['Biology', 'Software', 'ITI trades']) expect(DIAGRAMS.filter((d) => d.subject === subject).length).toBeGreaterThanOrEqual(10);
  });

  it.each(['names', 'blank'] as const)('%s: every label is on the page, readable and clear of the others', (mode) => {
    const wrong: string[] = [];
    for (const d of DIAGRAMS) {
      const pen = new Pen(createCanvas(8, 8).getContext('2d') as never);
      const laid = d.labels.map((label, i) => ({ label, name: label.text.replace(/\n/g, ' ').slice(0, 24), ...labelLayout(pen, label, mode, i + 1) }));
      for (const { name, box, size } of laid) {
        if (box.left < -0.5 || box.right > DIAGRAM_WIDTH + 0.5 || box.top < 0 || box.bottom > d.height) wrong.push(`${d.id}: "${name}" runs off the page`);
        if (size < 16) wrong.push(`${d.id}: "${name}" is too small`);
      }
      laid.forEach((a, i) => laid.forEach((b, j) => {
        if (i < j && a.box.left < b.box.right && b.box.left < a.box.right && a.box.top < b.box.bottom && b.box.top < a.box.bottom) wrong.push(`${d.id}: "${a.name}" overlaps "${b.name}"`);
        if (i === j || !a.start) return;
        const { left, right, top, bottom } = b.box;
        const line: [Point, Point] = [a.start, a.label.to!];
        if (([[[left, top], [right, bottom]], [[left, bottom], [right, top]]] as [Point, Point][]).some(([p, q]) => crosses(...line, p, q))) wrong.push(`${d.id}: the pointer from "${a.name}" crosses "${b.name}"`);
        if (i < j && b.start && crosses(...line, b.start, b.label.to!)) wrong.push(`${d.id}: pointers from "${a.name}" and "${b.name}" cross`);
      }));
    }
    expect(wrong).toEqual([]);
  });

  it('stay inside their own frame', () => {
    const wrong: string[] = [];
    for (const d of DIAGRAMS) {
      const pad = 20;
      const [w, h] = [DIAGRAM_WIDTH + pad * 2, d.height + pad * 2];
      const ctx = createCanvas(w, h).getContext('2d');
      ctx.translate(pad, pad);
      drawDiagram(ctx as never, d, 'names', 1);
      const { data } = ctx.getImageData(0, 0, w, h);
      let outside = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if ((x < pad - 3 || x >= w - pad + 3 || y < pad - 1 || y >= h - pad + 1) && data[(y * w + x) * 4 + 3] > 128 && data[(y * w + x) * 4] < 128) outside++;
      }
      if (outside) wrong.push(`${d.id}: ${outside} dots outside`);
    }
    expect(wrong).toEqual([]);
  });

  const print = (d: (typeof DIAGRAMS)[number], o: { labels?: 'names' | 'blank' | 'none'; title?: string; turned?: boolean; strips?: number } = {}, look = plain) =>
    renderArtwork({ kind: 'diagram', diagram: d, labels: o.labels ?? 'names' }, { title: o.title ?? '', turned: o.turned ?? false, strips: o.strips ?? 1 }, look);

  it('print upright and sideways, with a border, on 50 mm paper', () => {
    for (const d of DIAGRAMS) for (const turned of [false, true]) {
      const b = print(d, { title: d.name, turned }, { ...plain, border: 'double' });
      const { inset } = borderOf('double');
      // Nothing spills into the gap between the drawing and the border.
      for (let y = inset; y < b.height - inset; y++) for (const x of [20 + inset - 5, 363 - inset + 5]) expect(b.get(x, y), `${d.id} ${turned}`).toBe(false);
      if (!turned) save(`diagram-${d.id}`, b);
    }
  }, 20000);

  it('leave out the names when asked', () => {
    const ink = (labels: 'names' | 'blank' | 'none') => print(DIAGRAMS[0], { labels }).data.reduce((n, byte) => n + byte.toString(2).replace(/0/g, '').length, 0);
    expect(ink('names')).toBeGreaterThan(ink('blank'));
    expect(ink('blank')).toBeGreaterThan(ink('none'));
  });

  it('print on several strips that join back into one large drawing', () => {
    for (const strips of [2, 3]) {
      const d = diagramOf('heart');
      const b = print(d, { strips });
      const whole = drawArtwork({ kind: 'diagram', diagram: d, labels: 'names' }, 344 * strips, false);
      expect(b.height).toBe(strips * whole.height + (strips - 1) * 34);
      for (let s = 0; s < strips; s++) for (let y = 0; y < whole.height; y += 3) for (let x = 0; x < 344; x++) {
        if (b.get(20 + x, s * (whole.height + 34) + y) !== !!whole.dots[y * whole.width + s * 344 + x]) throw new Error(`strip ${s} differs at ${x},${y}`);
      }
    }
    expect(() => print(diagramOf('heart'), { strips: 3, title: 'x'.repeat(9000) })).toThrow(/50 cm/);
  });
});
