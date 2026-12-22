import { BIOLOGY } from './biology';
import { MORE_BIOLOGY } from './biology-more';
import { DIAGRAM_FONT, DIAGRAM_WIDTH, Pen, type Diagram, type Label } from './pen';
import { SOFTWARE } from './software';
import { TRADES } from './trades';

export { DIAGRAM_WIDTH, type Diagram } from './pen';
export const DIAGRAMS: readonly Diagram[] = [...BIOLOGY, ...MORE_BIOLOGY, ...SOFTWARE, ...TRADES];
export const diagramOf = (id: string): Diagram => DIAGRAMS.find((d) => d.id === id) ?? DIAGRAMS[0];

/** Names shown, numbered gaps to fill in, or the bare drawing. */
export type LabelMode = 'names' | 'blank' | 'none';

const LABEL_SIZE = 18;
const LEADING = 1.12;

/** Where a label's text sits and where its pointer starts. */
export function labelLayout(pen: Pen, label: Label, mode: LabelMode, number: number) {
  const { ctx } = pen;
  const size = label.size ?? LABEL_SIZE;
  const lines = mode === 'names' ? label.text.split('\n') : [`${number}`];
  ctx.font = `500 ${size}px "${DIAGRAM_FONT}", sans-serif`;
  const width = Math.max(...lines.map((line) => ctx.measureText(line).width)) + (mode === 'blank' ? (label.center ? 34 : 62) : 0);
  const left = label.center ? label.x - width / 2 : label.x;
  const height = lines.length * size * LEADING;
  const box = { left, right: left + width, top: label.y - size * 0.76, bottom: label.y + height - size * LEADING + size * 0.24 };
  let start: [number, number] | null = null;
  if (label.to) {
    const [tx, ty] = label.to;
    // Leave from whichever side of the text faces the target.
    const middle = label.y - size * 0.32 + (height - size * LEADING) / 2;
    start =
      tx > left + width + 3 ? [left + width + 4, middle]
      : tx < left - 3 ? [left - 5, middle]
      : [Math.min(left + width - 4, Math.max(left + 4, tx)), ty > middle ? label.y + height - size * LEADING + 5 : label.y - size * 0.8 - 2];
  }
  return { size, lines, left, width, box, start };
}

function drawLabel(pen: Pen, label: Label, mode: LabelMode, number: number) {
  const { ctx } = pen;
  const { size, lines, left, width, start } = labelLayout(pen, label, mode, number);
  if (label.to && start) {
    const [tx, ty] = label.to;
    // A white edge keeps the pointer readable where it crosses the drawing.
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(...start);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    pen.line([start, [tx, ty]], { w: 1.5 });
    pen.dots([[tx, ty]], 2.6);
  }
  if (mode === 'names') {
    pen.text(label.text, label.x, label.y, { size, align: label.center ? 'center' : 'left' });
  } else {
    pen.text(lines[0], left, label.y, { size, bold: true, align: 'left' });
    pen.line([[left + ctx.measureText(lines[0]).width + 5, label.y + 3], [left + width, label.y + 3]], { w: 1.4 });
  }
}

/** Draws at the origin, `scale` pixels per unit. */
export function drawDiagram(ctx: CanvasRenderingContext2D, d: Diagram, mode: LabelMode, scale: number) {
  ctx.save();
  ctx.scale(scale, scale);
  const pen = new Pen(ctx);
  d.draw(pen);
  if (mode !== 'none') d.labels.forEach((label, i) => drawLabel(pen, label, mode, i + 1));
  ctx.restore();
}
export const diagramHeight = (d: Diagram, width: number) => Math.ceil((d.height * width) / DIAGRAM_WIDTH);
