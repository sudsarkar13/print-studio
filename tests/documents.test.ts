import { createCanvas } from '@napi-rs/canvas';
import { beforeAll, describe, expect, it } from 'vitest';
import { ditherPicture, type Bitmap } from '../src/core/bitmap';
import { qrContent, receiptTotals, renderHeatTest, renderLabel, renderPicture, renderQr, renderReceipt, renderTestStrip, renderText, upiLink, type Receipt } from '../src/print/documents';
import { formatMoney, parseMoney, parseQuantity } from '../src/print/money';
import { MIN_TEXT, PRINT_FONT, fittedTextSize, type Look } from '../src/print/sheet';
import { label, plain, qr, save, scanBarcode, scanQr, setUpCanvas } from './helpers';

beforeAll(setUpCanvas);

const receipt: Receipt = {
  store: 'My Store', address: '12 Market Road\nBengaluru', phone: '', taxId: '', number: '0042', date: '2026-12-21T20:30', customer: '',
  items: [
    { id: 'a', name: 'Masala chai', quantity: '2', price: '20' },
    { id: 'b', name: 'Notebook, ruled, 200 pages, extra long name that wraps', quantity: '1', price: '1,85.50' },
    { id: 'c', name: 'Rice per kg', quantity: '1.5', price: '119.99' },
  ],
  currency: 'INR', discount: '10', taxName: 'GST', taxRate: '5', taxIncluded: false, payment: 'UPI', footer: 'Thank you', qr: 'upi', link: '', upiId: 'shop@okbank',
};

describe('money', () => {
  it('reads and writes amounts without rounding drift', () => {
    expect([parseMoney('0.1'), parseMoney('1,234.5'), parseMoney('.5'), parseMoney('12.345'), parseMoney('abc'), parseMoney('-5'), parseMoney('')]).toEqual([10, 123450, 50, null, null, null, null]);
    expect(parseQuantity('0.25')).toBe(250);
    expect(formatMoney(12345678, 'INR', true)).toBe('₹1,23,456.78');
    expect(formatMoney(-1000, 'USD')).toBe('-10.00');
  });

  it('totals a receipt, with tax added or already included', () => {
    // 40.00 + 185.50 + 179.985 rounded to 179.99 = 405.49, less 10.00 = 395.49
    expect(receiptTotals(receipt)).toEqual({ lines: [4000, 18550, 17999], subtotal: 40549, discount: 1000, tax: 1977, total: 41526 });
    expect(receiptTotals({ ...receipt, taxIncluded: true })).toMatchObject({ tax: 1883, total: 39549 });
  });

  it('refuses bad numbers instead of printing a wrong total', () => {
    expect(() => renderReceipt({ ...receipt, items: [{ id: 'x', name: 'Tea', quantity: 'two', price: '5' }] }, plain)).toThrow(/quantity and price of Tea/);
    expect(() => renderReceipt({ ...receipt, discount: '9999' }, plain)).toThrow(/larger than/);
    expect(() => renderReceipt({ ...receipt, taxRate: '500' }, plain)).toThrow(/0 to 100/);
  });
});

describe('codes scan back to what was typed', () => {
  it('UPI code on a receipt carries the exact total', () => {
    expect(scanQr(save('receipt', renderReceipt(receipt, plain)))).toBe('upi://pay?pa=shop@okbank&pn=My%20Store&am=415.26&cu=INR&tn=Receipt%200042');
  });
  it.each(['small', 'medium', 'large'] as const)('%s QR code', (size) => {
    expect(scanQr(save(`qr-${size}`, renderQr({ ...qr, size }, plain)))).toBe(qr.text);
  });
  it('Wi-Fi code escapes special characters', () => {
    const wifi = { ...qr, kind: 'wifi' as const, wifiName: 'Shop;1', wifiPassword: 'a"b:c' };
    expect(qrContent(wifi)).toBe('WIFI:T:WPA;S:Shop\\;1;P:a\\"b\\:c;;');
    expect(scanQr(renderQr(wifi, plain))).toBe(qrContent(wifi));
  });
  it('test strip', () => expect(scanQr(save('test-strip', renderTestStrip(plain)))).toMatch(/this code scans/));
  it('Code 128 and EAN-13 barcodes', () => {
    expect(scanBarcode(save('label', renderLabel(label, plain)))).toBe('RICE-1KG');
    expect(scanBarcode(renderLabel({ ...label, code: '8901030865275' }, plain))).toBe('8901030865275');
  });
  it('label QR code', () => expect(scanQr(renderLabel({ ...label, codeType: 'qr' }, plain))).toBe('RICE-1KG'));
});

describe('problems are explained, not printed', () => {
  it('codes that would not scan', () => {
    expect(() => renderLabel({ ...label, code: 'THIS-CODE-IS-FAR-TOO-LONG' }, plain)).toThrow(/too long/);
    expect(() => renderLabel({ ...label, code: '8901030865279' }, plain)).toThrow(/check digit/);
    expect(() => renderLabel({ ...label, code: 'चावल' }, plain)).toThrow(/plain letters/);
    expect(() => renderQr({ ...qr, text: 'x'.repeat(400), size: 'small' }, plain)).toThrow(/too dense/);
    expect(() => renderQr({ ...qr, text: 'x'.repeat(9000) }, plain)).toThrow(/too much text/);
    expect(() => upiLink('not an id', '', null)).toThrow(/UPI ID/);
  });
  it('content that does not fit', () => {
    expect(() => renderLabel({ ...label, height: 30 }, plain)).not.toThrow();
    expect(() => renderLabel({ ...label, codeType: 'qr', height: 30 }, plain)).toThrow(/label is 30 mm/);
    expect(() => renderText({ text: 'line\n'.repeat(400), size: 28, bold: false, align: 'left', oneLine: false, sideways: false }, plain)).toThrow(/50 cm/);
  });
});

describe('layout', () => {
  it('keeps text inside the margins, even one very long word', () => {
    const b = renderText({ text: `${'W'.repeat(80)}\nshort words that need to wrap onto another line`, size: 28, bold: true, align: 'left', oneLine: false, sideways: false }, plain);
    for (let y = 0; y < b.height; y++) for (const x of [0, 10, 17, 366, 375, 383]) expect(b.get(x, y)).toBe(false);
  });
  it('has the rupee sign in the print font', () => {
    const draw = (char: string) => {
      const c = createCanvas(40, 40);
      const ctx = c.getContext('2d');
      ctx.font = `700 30px "${PRINT_FONT}"`;
      ctx.fillText(char, 2, 32);
      return Buffer.from(ctx.getImageData(0, 0, 40, 40).data).toString('base64');
    };
    expect(draw('₹')).not.toBe(draw('\uE123'));
  });
});

describe('pictures', () => {
  it('keeps the tone of a gradient', () => {
    const [width, height] = [256, 64];
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) data.set([i % 256, i % 256, i % 256, 255], i * 4);
    for (const style of ['smooth', 'punchy'] as const) {
      const dots = ditherPicture({ width, height, data }, { style, brightness: 0, contrast: 0 });
      const black = (from: number, to: number) => dots.filter((_, i) => i % width >= from && i % width < to).reduce((a, b) => a + b, 0) / ((to - from) * height);
      expect(black(0, 32)).toBeGreaterThan(0.85);
      expect(black(112, 144)).toBeGreaterThan(0.4);
      expect(black(112, 144)).toBeLessThan(0.6);
      expect(black(224, 256)).toBeLessThan(0.15);
    }
  });
  it('leaves transparent areas white, and turns sideways without mirroring', () => {
    const c = createCanvas(200, 100);
    const ctx = c.getContext('2d');
    ctx.fillRect(0, 0, 40, 40); // top-left corner
    const source = { image: c as never, width: 200, height: 100 };
    const options = { style: 'lineart' as const, brightness: 0, contrast: 0 };
    const none: Look = { ...plain, marginLeft: 0, marginRight: 0 };
    const up = renderPicture({ type: 'picture', source }, false, options, none);
    expect([up.height, up.get(10, 10), up.get(370, 10), up.get(10, 180)]).toEqual([192, true, false, false]);
    const turned = renderPicture({ type: 'picture', source }, true, options, none);
    // A clockwise quarter turn moves the top-left corner to the top-right.
    expect([turned.height, turned.get(370, 10), turned.get(10, 10), turned.get(370, 760)]).toEqual([768, true, false, false]);
  });
});

describe('pictures at the top', () => {
  it('adds a logo to a receipt without breaking its code', () => {
    const c = createCanvas(300, 150);
    c.getContext('2d').fillRect(100, 25, 100, 100);
    const art = { type: 'picture' as const, source: { image: c as never, width: 300, height: 150 }, mm: 20, options: { style: 'lineart' as const, brightness: 0, contrast: 0 } };
    const withLogo = save('receipt-logo', renderReceipt(receipt, { ...plain, border: 'double', art }));
    // 20 mm is 160 dots wide, so 80 tall, plus the 8-dot gap below.
    expect(withLogo.height).toBe(renderReceipt(receipt, { ...plain, border: 'double' }).height + 88);
    expect(scanQr(withLogo)).toMatch(/^upi:/);
  });
});

it('heat test covers every level in order, inside the print', () => {
  for (const kind of ['text', 'picture'] as const) {
    const { bitmap, heat } = renderHeatTest(kind, plain);
    save(`heat-${kind}`, bitmap);
    expect(heat.map((h) => h.level)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(heat[0].row).toBe(0);
    for (let i = 1; i < 10; i++) expect(heat[i].row).toBeGreaterThan(heat[i - 1].row);
    expect(heat[9].row).toBeLessThan(bitmap.height);
  }
});

describe('text size and one-line fitting', () => {
  const code = 'AB12-CD34-EF56-GH78-IJ90-KL12';
  const text = { text: code, size: 38, bold: true, align: 'center' as const, oneLine: true, sideways: false };
  /** Rows of ink separated by blank rows, which is how many lines a reader sees. */
  const bands = (b: Bitmap) => {
    let n = 0;
    for (let y = 0, inside = false; y < b.height; y++) {
      const ink = b.data.subarray(y * 48, (y + 1) * 48).some(Boolean);
      if (ink && !inside) n++;
      inside = ink;
    }
    return n;
  };
  const edges = (b: Bitmap) => {
    let [left, right] = [b.width, -1];
    for (let y = 0; y < b.height; y++) for (let x = 0; x < b.width; x++) if (b.get(x, y)) { left = Math.min(left, x); right = Math.max(right, x); }
    return [left, right];
  };

  it('keeps a 29-character code on one centred line at every size and border', () => {
    expect(bands(renderText({ ...text, oneLine: false }, plain))).toBe(2);
    for (const size of [10, 16, 22, 38, 64, 200]) {
      const b = renderText({ ...text, size }, plain);
      expect(bands(b), `size ${size}`).toBe(1);
      const [left, right] = edges(b);
      expect(left).toBeGreaterThanOrEqual(19);
      expect(right).toBeLessThanOrEqual(364);
      expect(Math.abs(left - (383 - right))).toBeLessThanOrEqual(4);
    }
    save('text-code', renderText(text, { ...plain, border: 'rounded' }));
  });

  it('uses the largest size that fits, and leaves short text alone', () => {
    const size = fittedTextSize(code, 38, 700, plain);
    expect(bands(renderText({ ...text, size, oneLine: false }, plain))).toBe(1);
    expect(bands(renderText({ ...text, size: size + 1, oneLine: false }, plain))).toBe(2);
    expect(fittedTextSize('OK', 38, 700, plain)).toBe(38);
  });

  it('prints smaller than the old smallest preset', () => {
    expect(renderText({ ...text, text: 'x', size: MIN_TEXT }, plain).height).toBeLessThan(renderText({ ...text, text: 'x', size: 22 }, plain).height);
  });

  it('refuses to shrink into specks, and prints the same line sideways', () => {
    const long = 'https://example.com/a/very/long/address/that/cannot/fit/across/fifty/millimetres';
    expect(() => renderText({ ...text, text: long }, plain)).toThrow(/sideways/);
    const b = save('text-sideways', renderText({ ...text, text: long, sideways: true }, { ...plain, border: 'line' }));
    expect(b.width).toBe(384);
    expect(b.height).toBeGreaterThan(1000);
    const [left, right] = edges(b);
    expect([left, right]).toEqual([20, 363]);
  });

  it('turns sideways text clockwise without mirroring it', () => {
    // An L has its long stroke at the start of the line and its foot at the bottom.
    const b = renderText({ ...text, text: 'L', size: 200, sideways: true }, plain);
    const rows = Array.from({ length: b.height }, (_, y) => Array.from({ length: 384 }, (_, x) => b.get(x, y)).filter(Boolean).length);
    const [top] = [rows.findIndex((n) => n > 0)];
    // Clockwise: the stroke becomes the first rows, and the foot trails down the left side.
    expect(rows[top + 5]).toBeGreaterThan(100);
    const last = rows.length - 1 - [...rows].reverse().findIndex((n) => n > 0);
    const foot = Array.from({ length: 384 }, (_, x) => x).filter((x) => b.get(x, last - 3));
    expect(Math.max(...foot)).toBeLessThan(192);
  });

  it('scales text on receipts and labels while totals stay whole', () => {
    const small = renderReceipt(receipt, { ...plain, textScale: 0.6 });
    expect(small.height).toBeLessThan(renderReceipt(receipt, plain).height);
    expect(scanQr(small)).toMatch(/^upi:/);
    const big = { ...receipt, items: [{ id: 'x', name: 'Gold', quantity: '1', price: '99,99,999.99' }], qr: 'none' as const };
    expect(() => save('receipt-big', renderReceipt(big, { ...plain, textScale: 2 }))).not.toThrow();
    const named = { ...label, name: 'Organic basmati rice extra long grain' };
    expect(renderLabel(named, { ...plain, oneLine: true }).height).toBeLessThan(renderLabel(named, plain).height);
    expect(scanBarcode(renderLabel(label, { ...plain, textScale: 2 }))).toBe('RICE-1KG');
  });
});
