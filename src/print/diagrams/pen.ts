/**
 * Diagrams are drawn in units 360 wide, close to one unit per printed dot, so lines and lettering
 * can be sized for the paper directly. They scale up cleanly for saving at full size.
 */
export const DIAGRAM_WIDTH = 360;
export const DIAGRAM_FONT = 'IBM Plex Sans Condensed';

export interface Label {
  text: string;
  /** Left end of the first line's baseline, or its middle when `center` is set. */
  x: number;
  y: number;
  /** Where the pointer ends. Without it, the label stands on its own. */
  to?: [x: number, y: number];
  center?: boolean;
  size?: number;
}
export interface Diagram {
  id: string;
  name: string;
  subject: 'Biology' | 'Software' | 'ITI trades';
  topic: string;
  /** Extra words that find it in a search. */
  tags: string;
  height: number;
  draw(pen: Pen): void;
  labels: Label[];
}

interface Stroke {
  /** Line width; 0 draws no line. */
  w?: number;
  fill?: 'black' | 'white' | 'none';
  dash?: number[];
}
const LINE = 2.4;

export class Pen {
  constructor(readonly ctx: CanvasRenderingContext2D) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
  }
  /** An SVG path. */
  path(d: string, { w = LINE, fill = 'none', dash = [] }: Stroke = {}) {
    const p = new Path2D(d);
    if (fill !== 'none') {
      this.ctx.fillStyle = fill === 'black' ? '#000' : '#fff';
      this.ctx.fill(p);
    }
    if (w) {
      this.ctx.strokeStyle = '#000';
      this.ctx.lineWidth = w;
      this.ctx.setLineDash(dash);
      this.ctx.stroke(p);
      this.ctx.setLineDash([]);
    }
  }
  line(points: [number, number][], o?: Stroke) {
    this.path(`M${points.map((p) => p.join(',')).join(' L')}`, o);
  }
  rect(x: number, y: number, w: number, h: number, r = 0, o?: Stroke) {
    const k = Math.min(r, w / 2, h / 2);
    this.path(k
      ? `M${x + k},${y} h${w - 2 * k} a${k},${k} 0 0 1 ${k},${k} v${h - 2 * k} a${k},${k} 0 0 1 ${-k},${k} h${2 * k - w} a${k},${k} 0 0 1 ${-k},${-k} v${2 * k - h} a${k},${k} 0 0 1 ${k},${-k} Z`
      : `M${x},${y} h${w} v${h} h${-w} Z`, o);
  }
  circle(x: number, y: number, r: number, o?: Stroke) {
    this.path(`M${x - r},${y} a${r},${r} 0 1 0 ${2 * r},0 a${r},${r} 0 1 0 ${-2 * r},0 Z`, o);
  }
  ellipse(x: number, y: number, rx: number, ry: number, turn = 0, o?: Stroke) {
    this.at(x, y, turn, () => this.path(`M${-rx},0 a${rx},${ry} 0 1 0 ${2 * rx},0 a${rx},${ry} 0 1 0 ${-2 * rx},0 Z`, o));
  }
  /** Draw with the origin moved to a point and turned by some degrees. */
  at(x: number, y: number, turn: number, draw: () => void, scale = 1) {
    this.ctx.save();
    this.ctx.translate(x, y);
    this.ctx.rotate((turn * Math.PI) / 180);
    this.ctx.scale(scale, scale);
    draw();
    this.ctx.restore();
  }
  dots(points: [number, number][], r = 2) {
    for (const [x, y] of points) this.circle(x, y, r, { w: 0, fill: 'black' });
  }
  /** A line with a solid arrowhead at its end. */
  arrow(points: [number, number][], o: Stroke & { both?: boolean } = {}) {
    this.line(points, o);
    const head = ([x, y]: [number, number], [fx, fy]: [number, number]) =>
      this.at(x, y, (Math.atan2(y - fy, x - fx) * 180) / Math.PI, () => this.path('M1,0 L-10,-5.5 L-10,5.5 Z', { w: 0, fill: 'black' }));
    head(points[points.length - 1], points[points.length - 2]);
    if (o.both) head(points[0], points[1]);
  }
  /** A hollow tube along a path, open at both ends. */
  tube(d: string, width: number, wall = LINE) {
    this.ctx.lineCap = 'butt';
    this.path(d, { w: width });
    this.erase(d, width - wall * 2);
    this.ctx.lineCap = 'round';
  }
  /** Rub out along a path, to open a gap in a wall. */
  erase(d: string, width: number) {
    this.ctx.strokeStyle = '#fff';
    this.ctx.lineWidth = width;
    this.ctx.stroke(new Path2D(d));
  }
  text(text: string, x: number, y: number, { size = 18, bold = false, align = 'center' as CanvasTextAlign } = {}) {
    this.ctx.fillStyle = '#000';
    this.ctx.font = `${bold ? 700 : 500} ${size}px "${DIAGRAM_FONT}", sans-serif`;
    this.ctx.textAlign = align;
    text.split('\n').forEach((line, i) => this.ctx.fillText(line, x, y + i * size * 1.12));
  }
}

/** A column of labels at x, evenly spaced, each with its pointer target. Order them top to bottom. */
export const column = (x: number, first: number, step: number, items: [text: string, tx: number, ty: number][]): Label[] => {
  let y = first;
  return items.map(([text, tx, ty]) => {
    const label: Label = { text, x, y, to: [tx, ty] };
    y += step + (text.split('\n').length - 1) * 19;
    return label;
  });
};
