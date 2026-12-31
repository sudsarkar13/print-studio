import type { Bitmap, PictureOptions } from '../core/bitmap';
import { DOTS_WIDE, HEAT_LEVELS, type HeatStep } from '../core/protocol';
import { CURRENCIES, formatMoney, parseMoney, parsePercent, parseQuantity, type Currency } from './money';
import type { GraphicId } from './graphics';
import { LayoutError, PAPER_MM, Sheet, fitAcross, fitAlong, renderAlong, type Align, type Line, type Look, type PictureSource } from './sheet';

/* ---------- Receipt ---------- */

export interface ReceiptItem {
  id: string;
  name: string;
  quantity: string;
  price: string;
}
export interface Receipt {
  store: string;
  address: string;
  phone: string;
  taxId: string;
  number: string;
  /** yyyy-mm-ddThh:mm as the date field gives it, or empty for the time of printing */
  date: string;
  customer: string;
  items: ReceiptItem[];
  currency: Currency;
  discount: string;
  taxName: string;
  taxRate: string;
  taxIncluded: boolean;
  payment: string;
  footer: string;
  qr: 'none' | 'link' | 'upi';
  link: string;
  upiId: string;
}

export interface Totals {
  lines: number[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
}

export function receiptTotals(r: Receipt): Totals {
  const lines = r.items.map((item) => {
    const price = parseMoney(item.price);
    const quantity = parseQuantity(item.quantity);
    return price === null || quantity === null ? null : Math.round((price * quantity) / 1000);
  }) as number[];
  const bad = lines.findIndex((n) => (n as number | null) === null);
  if (bad >= 0) throw new LayoutError(`Check the quantity and price of ${r.items[bad].name.trim() || 'the item without a name'}.`);
  const subtotal = lines.reduce((sum, n) => sum + n, 0);
  const discount = r.discount.trim() ? parseMoney(r.discount) : 0;
  if (discount === null) throw new LayoutError('The discount is not a valid amount.');
  if (discount > subtotal) throw new LayoutError('The discount is larger than the subtotal.');
  const rate = r.taxRate.trim() ? parsePercent(r.taxRate) : 0;
  if (rate === null) throw new LayoutError('The tax rate must be a number from 0 to 100.');
  const taxable = subtotal - discount;
  const tax = r.taxIncluded ? Math.round((taxable * rate) / (10000 + rate)) : Math.round((taxable * rate) / 10000);
  return { lines, subtotal, discount, tax, total: r.taxIncluded ? taxable : taxable + tax };
}

export function upiLink(id: string, name: string, amount: number | null, note = ''): string {
  if (!/^[\w.-]+@[\w.-]+$/.test(id.trim())) throw new LayoutError('Enter a UPI ID such as shop@bank.');
  const parts = [`pa=${id.trim()}`];
  if (name.trim()) parts.push(`pn=${encodeURIComponent(name.trim())}`);
  if (amount) parts.push(`am=${(amount / 100).toFixed(2)}`);
  parts.push('cu=INR');
  if (note.trim()) parts.push(`tn=${encodeURIComponent(note.trim())}`);
  return `upi://pay?${parts.join('&')}`;
}

/** An empty date means "now", so a receipt never carries a date left over from yesterday. */
const formatDate = (value: string) => {
  const d = value ? new Date(value) : new Date();
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export function renderReceipt(r: Receipt, look: Look): Bitmap {
  const filled = r.items.filter((item) => item.name.trim() || item.price.trim());
  const totals = receiptTotals({ ...r, items: filled });
  const money = (n: number) => formatMoney(n, r.currency);

  const s = new Sheet(look);
  s.space(8);
  s.art();
  s.text(r.store.trim(), { size: 38, weight: 700, align: 'center' });
  s.space(4);
  s.text(r.address.trim(), { size: 22, align: 'center' });
  if (r.phone.trim()) s.text(`Phone ${r.phone.trim()}`, { size: 22, align: 'center' });
  if (r.taxId.trim()) s.text(r.taxId.trim(), { size: 22, align: 'center' });
  // Without a shop above it, the line would divide nothing.
  if (look.art || [r.store, r.address, r.phone, r.taxId].some((t) => t.trim())) s.rule();
  if (r.number.trim()) s.pair('Receipt', r.number.trim(), { size: 22, weight: 700 });
  if (formatDate(r.date)) s.pair('Date', formatDate(r.date), { size: 22 });
  if (r.customer.trim()) s.pair('Customer', r.customer.trim(), { size: 22 });
  s.rule();

  filled.forEach((item, i) => {
    s.pair(item.name.trim() || 'Item', money(totals.lines[i]), { size: 26, weight: 700 });
    if (parseQuantity(item.quantity) !== 1000) {
      s.text(`${item.quantity.trim()} × ${money(parseMoney(item.price)!)}`, { size: 22 });
    }
    s.space(6);
  });
  if (!filled.length) s.text('No items yet', { size: 24, align: 'center' });
  s.rule();

  const taxLabel = `${r.taxName.trim() || 'Tax'} ${r.taxRate.trim()}%`;
  if (totals.discount || totals.tax) s.pair('Subtotal', money(totals.subtotal));
  if (totals.discount) s.pair('Discount', money(-totals.discount));
  if (totals.tax && !r.taxIncluded) s.pair(taxLabel, money(totals.tax));
  s.space(4);
  s.pair('Total', formatMoney(totals.total, r.currency, true), { size: 38, weight: 700 });
  if (totals.tax && r.taxIncluded) s.pair(`Includes ${taxLabel}`, money(totals.tax), { size: 22 });
  if (r.payment.trim()) s.pair('Paid by', r.payment.trim(), { size: 24 });

  if (r.qr === 'upi') {
    if (r.currency !== 'INR') throw new LayoutError('UPI payment codes only work in rupees. Change the currency or the QR code.');
    s.space(12);
    s.qr(upiLink(r.upiId, r.store, totals.total, r.number && `Receipt ${r.number}`), 264);
    s.text(`Scan to pay ${CURRENCIES.INR.symbol}${money(totals.total)}`, { size: 24, weight: 700, align: 'center' });
  } else if (r.qr === 'link') {
    if (!r.link.trim()) throw new LayoutError('Enter the link for the QR code, or set it to None.');
    s.space(12);
    s.qr(r.link.trim(), 240);
  }
  if (r.footer.trim()) {
    s.rule();
    s.text(r.footer.trim(), { size: 24, align: 'center' });
  }
  s.space(8);
  return s.finish();
}

/* ---------- Label ---------- */

export interface Label {
  name: string;
  price: string;
  currency: Currency;
  note: string;
  code: string;
  codeType: 'none' | 'barcode' | 'qr';
  /** Label height in mm, or 0 to fit the content. */
  height: number;
}

export function renderLabel(l: Label, look: Look): Bitmap {
  const s = new Sheet(look);
  const price = l.price.trim() ? parseMoney(l.price) : null;
  if (l.price.trim() && price === null) throw new LayoutError('The price is not a valid amount.');
  s.space(4);
  s.art();
  s.text(l.name.trim(), { size: 32, weight: 700, align: 'center' });
  if (price !== null) s.text(formatMoney(price, l.currency, true), { size: 52, weight: 700, align: 'center' });
  s.text(l.note.trim(), { size: 22, align: 'center' });
  if (l.codeType !== 'none') {
    const code = l.code.trim();
    if (!code) throw new LayoutError('Enter a product code, or set the code to None.');
    s.space(8);
    if (l.codeType === 'barcode') s.barcode(code, 56);
    else s.qr(code, 168);
  }
  s.space(4);
  return s.finish(l.height ? l.height * 8 : undefined);
}

/* ---------- QR code ---------- */

export interface QrDocument {
  kind: 'text' | 'upi' | 'wifi';
  text: string;
  upiId: string;
  upiName: string;
  upiAmount: string;
  wifiName: string;
  wifiPassword: string;
  title: string;
  caption: string;
  size: 'small' | 'medium' | 'large';
}

const wifiEscape = (value: string) => value.replace(/([\\;,:"])/g, '\\$1');

export function qrContent(q: QrDocument): string {
  if (q.kind === 'upi') {
    const amount = q.upiAmount.trim() ? parseMoney(q.upiAmount) : null;
    if (q.upiAmount.trim() && amount === null) throw new LayoutError('The amount is not valid.');
    return upiLink(q.upiId, q.upiName, amount);
  }
  if (q.kind === 'wifi') {
    if (!q.wifiName) throw new LayoutError('Enter the Wi-Fi name.');
    return q.wifiPassword
      ? `WIFI:T:WPA;S:${wifiEscape(q.wifiName)};P:${wifiEscape(q.wifiPassword)};;`
      : `WIFI:T:nopass;S:${wifiEscape(q.wifiName)};;`;
  }
  if (!q.text.trim()) throw new LayoutError('Enter a link or some text to make a QR code.');
  return q.text.trim();
}

export function renderQr(q: QrDocument, look: Look): Bitmap {
  const content = qrContent(q);
  const s = new Sheet(look);
  s.space(4);
  s.art();
  s.text(q.title.trim(), { size: 34, weight: 700, align: 'center' });
  s.qr(content, { small: 192, medium: 288, large: DOTS_WIDE }[q.size]);
  s.text(q.caption.trim(), { size: 24, align: 'center' });
  s.space(4);
  return s.finish();
}

/* ---------- Text ---------- */

/** What a line has of its own. Anything missing follows the rest of the text. */
export interface LineStyle {
  size?: number;
  bold?: boolean;
  align?: Align;
}
export interface TextDocument {
  text: string;
  /** One for each line of the text, in order. Lines past the end have nothing of their own. */
  lines: LineStyle[];
  size: number;
  bold: boolean;
  align: Align;
  /** Keep every typed line whole by shrinking the text, instead of wrapping it. */
  oneLine: boolean;
  /** Run along the paper instead of across it. */
  sideways: boolean;
}

const typedLines = (t: TextDocument): Line[] =>
  t.text.replace(/\s+$/, '').split(/\r?\n/).map((text, i) => {
    const { size, bold, align } = t.lines[i] ?? {};
    return { text, size: size ?? t.size, weight: bold ?? t.bold ? 700 : 500, align: align ?? t.align, own: size !== undefined };
  });

/** The lines at the sizes they really print at. Empty lines at the end are left out. */
export function printedLines(t: TextDocument, look: Look): Line[] {
  const lines = typedLines(t);
  if (t.sideways) return fitAlong(lines, look);
  return t.oneLine ? fitAcross(lines, look) : lines;
}

const breaks = (text: string) => text.split('\n').length - 1;

/** Moves each line's style along with it when the text is edited. `caret` is where the edit ended. */
export function keepStyles(before: string, after: string, caret: number, lines: LineStyle[]): LineStyle[] {
  if (!after) return [];
  // What stayed the same at the end, then at the start. The rest is what was replaced.
  let tail = before.endsWith(after.slice(caret)) ? after.length - caret : 0;
  let head = 0;
  const shorter = Math.min(before.length, after.length);
  while (head < shorter - tail && before[head] === after[head]) head++;
  while (tail < shorter - head && before.at(-tail - 1) === after.at(-tail - 1)) tail++;

  const first = breaks(before.slice(0, head));
  const last = breaks(before.slice(0, before.length - tail));
  const added = breaks(after.slice(head, after.length - tail));
  const style = (i: number) => lines[i] ?? {};
  // Removing everything in front of a line leaves that line as it was.
  const joined = head + tail === after.length && tail > 0 && before[before.length - tail] !== '\n' && (!head || before[head - 1] === '\n');
  return [
    ...Array.from({ length: first }, (_, i) => style(i)),
    // A new line starts out like the one it was typed in.
    ...Array.from({ length: added }, (_, i) => style(Math.min(first + i, last))),
    style(added || joined ? last : first),
    ...lines.slice(last + 1),
  ];
}

export function renderText(t: TextDocument, look: Look): Bitmap {
  if (!t.text.trim()) throw new LayoutError('Type something to print.');
  if (t.sideways) return renderAlong(typedLines(t), look);
  // This page has an exact size of its own, so the general scale does not apply.
  const s = new Sheet({ ...look, textScale: 1, oneLine: t.oneLine });
  s.space(4);
  s.art();
  // An empty line is as tall as its text would be.
  for (const line of printedLines(t, look)) s.text(line.text || ' ', line);
  s.space(8);
  return s.finish();
}

/* ---------- Picture ---------- */

export type PictureChoice = { type: 'picture'; source: PictureSource | null } | { type: 'graphic'; id: GraphicId };

export function renderPicture(choice: PictureChoice, turned: boolean, options: PictureOptions, look: Look): Bitmap {
  const s = new Sheet(look);
  if (choice.type === 'graphic') {
    if (!choice.id) throw new LayoutError('Choose a graphic to print.');
    s.graphic(choice.id, s.width);
  } else {
    if (!choice.source) throw new LayoutError('Choose a picture to print.');
    s.picture(choice.source, options, { turned });
  }
  return s.finish();
}

/* ---------- Test strip ---------- */

/** Shows clipped edges, sharpness, darkness and code scanning on one short strip. */
export function renderTestStrip(look: Look): Bitmap {
  const s = new Sheet(look);
  // Edge ruler: a tick every 8 dots (1 mm), longer every 5 mm, counted from each side.
  for (let mm = 0; mm < 24; mm++) {
    const h = mm % 5 === 0 ? 24 : 12;
    s.fill(mm * 8, 0, 2, h);
    s.fill(DOTS_WIDE - 2 - mm * 8, 0, 2, h);
  }
  s.space(36);
  s.text(`${PAPER_MM} mm test strip`, { size: 28, weight: 700, align: 'center' });
  s.space(6);
  for (const size of [18, 22, 26]) s.text(`Size ${size}: The quick brown fox 0123456789`, { size });
  s.space(10);
  const top = s.y;
  for (let level = 0; level < 8; level++) {
    const x0 = s.left + Math.floor((level * s.width) / 8);
    const x1 = s.left + Math.floor(((level + 1) * s.width) / 8);
    for (let y = 0; y < 40; y++) for (let x = x0; x < x1; x++) if (BAYER[y & 3][x & 3] < (level + 1) * 2) s.fill(x, top + y, 1, 1);
  }
  s.space(52);
  s.qr('Print Studio test: this code scans', 200);
  s.fill(s.left, s.y, s.width, 2);
  s.space(10);
  s.text('This line marks the text margins', { size: 20, align: 'center' });
  return s.finish();
}

/** The same sample at every heat level, so the best one can be picked from paper. */
export function renderHeatTest(kind: 'text' | 'picture', look: Look): { bitmap: Bitmap; heat: HeatStep[] } {
  const s = new Sheet(look);
  const heat: HeatStep[] = [];
  for (let level = 1; level <= HEAT_LEVELS; level++) {
    heat.push({ row: s.y, kind, level });
    s.space(4);
    s.text(`Heat ${level}`, { size: 26, weight: 700 });
    if (kind === 'text') {
      s.text('Small text ₹1,250.80', { size: 20 });
      s.space(4);
      for (const thick of [1, 2, 4]) {
        s.fill(s.left, s.y, s.width, thick);
        s.space(thick + 5);
      }
    } else {
      for (let y = 0; y < 40; y++) for (let x = 0; x < s.width; x++) {
        if (BAYER[y & 3][x & 3] < (x / s.width) * 16) s.fill(s.left + x, s.y + y, 1, 1);
      }
      s.space(46);
    }
    // White rows let the head settle before the next level.
    s.space(14);
  }
  return { bitmap: s.finish(), heat };
}
const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
