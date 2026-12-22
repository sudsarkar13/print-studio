import type { Report, Sale } from '../core/shop';
import type { Bitmap } from '../core/bitmap';
import type { Receipt } from './documents';
import { formatMoney, parseMoney, type Currency } from './money';
import { Sheet, type Look } from './sheet';

/** An amount as the forms write it: 12050 becomes "120.50". */
export const plain = (minor: number) => (minor / 100).toFixed(2).replace(/\.00$/, '');
export function readPrice(text: string): number {
  const price = parseMoney(text);
  if (price === null) throw new Error('Enter a price such as 120 or 99.50.');
  return price;
}
export function readStock(text: string): string {
  const stock = text.replace(/,/g, '').trim();
  if (stock && !/^-?\d{1,9}(\.\d{1,3})?$/.test(stock)) throw new Error('Stock must be a number such as 24 or 2.5, or empty.');
  return stock;
}
export const saleNumber = (n: number) => String(n).padStart(4, '0');

/** A recorded sale as a receipt, with the store's details from the Receipt page. */
export function receiptOf(sale: Sale, store: Receipt): Receipt {
  return {
    ...store,
    number: saleNumber(sale.number),
    date: sale.soldAt,
    customer: sale.customer,
    items: sale.lines.map((l, i) => ({ id: String(i), name: l.name, quantity: l.quantity, price: plain(l.price) })),
    currency: sale.currency as Currency,
    discount: sale.discount ? plain(sale.discount) : '',
    taxName: sale.taxName,
    taxRate: sale.taxRate ? String(sale.taxRate / 100) : '',
    taxIncluded: sale.taxIncluded,
    payment: sale.payment,
    qr: sale.cancelledAt ? 'none' : store.qr,
    footer: sale.cancelledAt ? 'This sale was cancelled' : store.footer,
  };
}

export function renderSummary(title: string, r: Report, store: string, look: Look): Bitmap {
  const money = (n: number, currency: string) => formatMoney(n, currency as Currency, true);
  const s = new Sheet(look);
  s.space(8);
  s.text(store, { size: 32, weight: 700, align: 'center' });
  s.text(title, { size: 24, align: 'center' });
  s.rule();
  s.pair('Sales', String(r.count), { size: 26, weight: 700 });
  for (const t of r.totals) {
    if (t.discount) s.pair('Discounts given', money(t.discount, t.currency), { size: 22 });
    if (t.tax) s.pair('Tax collected', money(t.tax, t.currency), { size: 22 });
    s.pair('Total', money(t.total, t.currency), { size: 36, weight: 700 });
  }
  if (!r.count) s.text('No sales in this time', { size: 24, align: 'center' });
  if (r.payments.length) {
    s.rule();
    for (const p of r.payments) s.pair(`${p.name || 'Not stated'} (${p.count})`, money(p.total, p.currency), { size: 24 });
  }
  if (r.products.length) {
    s.rule();
    s.text('Sold most', { size: 24, weight: 700 });
    s.space(4);
    for (const p of r.products) s.pair(`${p.quantity} × ${p.name}`, money(p.total, p.currency), { size: 22 });
  }
  s.space(8);
  return s.finish();
}

export function spreadsheet(rows: (string | number)[][]): string {
  // A name that starts like a formula must stay text when the file is opened.
  const cell = (v: string | number) => {
    const text = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  // The mark at the start tells Excel the file is UTF-8.
  return `\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}

/** One row per item sold, for a spreadsheet. */
export function salesTable(sales: Sale[]): string {
  const head = ['Sale', 'Date', 'Time', 'Customer', 'Paid by', 'Item', 'Quantity', 'Price', 'Amount', 'Sale discount', 'Sale tax', 'Sale total', 'Currency', 'Cancelled'];
  const two = (n: number) => String(n).padStart(2, '0');
  const rows = [...sales].reverse().flatMap((s) => {
    const d = new Date(s.soldAt);
    return s.lines.map((l, i) => [
      s.number, `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, `${two(d.getHours())}:${two(d.getMinutes())}`, s.customer, s.payment, l.name, l.quantity,
      // Sale amounts only once per sale, so adding up a column gives the right answer.
      plain(l.price), plain(l.amount), ...(i ? ['', '', ''] : [plain(s.discount), plain(s.tax), plain(s.total)]), s.currency, s.cancelledAt ? 'yes' : '',
    ]);
  });
  return spreadsheet([head, ...rows]);
}
