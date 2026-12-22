import { beforeAll, describe, expect, it } from 'vitest';
import { periodDays, type Report, type Sale } from '../src/core/shop';
import { receiptTotals, renderReceipt, type Receipt } from '../src/print/documents';
import { plain, readPrice, readStock, receiptOf, renderSummary, salesTable, spreadsheet } from '../src/print/shop';
import type { Look } from '../src/print/sheet';
import { setUpCanvas } from './helpers';

const look: Look = { marginLeft: 20, marginRight: 20, border: 'none', art: null, textScale: 1, oneLine: false };
const store: Receipt = {
  store: 'My Store', address: '', phone: '', taxId: '', number: '77', date: '', customer: '', items: [], currency: 'USD', discount: '9',
  taxName: 'VAT', taxRate: '20', taxIncluded: true, payment: 'Card', footer: 'Thanks', qr: 'none', link: '', upiId: '',
};
// The same sale the Rust test records: 2 x 20.00 + 1.25 x 120.50 + 5.00, less 8.50, plus 5%.
const sale: Sale = {
  id: 1, number: 12, soldAt: '2026-12-22T05:00:00+00:00', customer: 'Asha', payment: 'Cash', currency: 'INR', subtotal: 19563, discount: 850,
  taxName: 'GST', taxRate: 500, taxIncluded: false, tax: 936, total: 19649, cancelledAt: null,
  lines: [
    { name: 'Masala chai', quantity: '2', price: 2000, amount: 4000 },
    { name: 'Rice, per kg', quantity: '1.25', price: 12050, amount: 15063 },
    { name: 'Gift wrap', quantity: '1', price: 500, amount: 500 },
  ],
};

beforeAll(setUpCanvas);

describe('a recorded sale', () => {
  it('prints with the totals the database recorded, not the ones on the Receipt page', () => {
    const r = receiptOf(sale, store);
    expect(receiptTotals(r)).toEqual({ lines: [4000, 15063, 500], subtotal: 19563, discount: 850, tax: 936, total: 19649 });
    expect([r.number, r.currency, r.taxName, r.payment, r.store]).toEqual(['0012', 'INR', 'GST', 'Cash', 'My Store']);
    expect(renderReceipt(r, look).height).toBeGreaterThan(300);
  });

  it('never asks for money on a cancelled sale', () => {
    const r = receiptOf({ ...sale, cancelledAt: '2026-12-22T06:00:00Z' }, { ...store, qr: 'upi', upiId: 'shop@bank' });
    expect([r.qr, r.footer]).toEqual(['none', 'This sale was cancelled']);
  });

  it('writes amounts the forms can read back', () => {
    expect([0, 5, 2000, 12050].map(plain)).toEqual(['0', '0.05', '20', '120.50']);
  });
});

describe('the spreadsheet', () => {
  const rows = (s: Sale[]) => salesTable(s).trim().split('\r\n');

  it('has a row per item, and each sale total only once', () => {
    const table = rows([sale]);
    expect(table).toHaveLength(4);
    expect(table[1]).toContain('Masala chai,2,20,40,8.50,9.36,196.49,INR');
    expect(table[2]).toContain('"Rice, per kg",1.25,120.50,150.63,,,,INR');
  });

  it('keeps a name that looks like a formula as text', () => {
    const risky = { ...sale, customer: '=HYPERLINK("http://x")', lines: [{ name: '+1 offer', quantity: '1', price: 100, amount: 100 }] };
    expect(rows([risky])[1]).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(rows([risky])[1]).toContain("'+1 offer");
  });
});

describe('typing in the records', () => {
  it('reads prices and stock, and refuses anything else', () => {
    expect([readPrice('1,250.5'), readPrice('0')]).toEqual([125050, 0]);
    expect([readStock(' 2.5 '), readStock('-3'), readStock('')]).toEqual(['2.5', '-3', '']);
    for (const wrong of ['', 'ten', '-5', '1.234']) expect(() => readPrice(wrong)).toThrow('Enter a price');
    expect(() => readStock('a few')).toThrow('Stock must be');
  });

  it('keeps numbers below zero as numbers in a spreadsheet', () => {
    expect(spreadsheet([[-2, '-2', 'a,b']])).toBe(`\ufeff-2,'-2,"a,b"\r\n`);
  });
});

it('periods cross months and years', () => {
  const now = new Date(2027, 0, 3);
  expect(periodDays('yesterday', new Date(2027, 0, 1))).toEqual(['2026-12-31', '2026-12-31']);
  expect(periodDays('week', now)).toEqual(['2026-12-28', '2027-01-03']);
  expect(periodDays('lastMonth', now)).toEqual(['2026-12-01', '2026-12-31']);
  expect(periodDays('year', now)).toEqual(['2027-01-01', '2027-01-03']);
});

it('the summary fits any day, busy or empty', () => {
  const empty: Report = { count: 0, totals: [], payments: [], products: [], sales: [] };
  const busy: Report = {
    count: 3, totals: [{ currency: 'INR', total: 19649, tax: 936, discount: 850 }], payments: [{ currency: 'INR', name: '', count: 3, total: 19649 }],
    products: [{ currency: 'INR', name: 'A very long product name that has to wrap onto the next line', quantity: '3', total: 100 }], sales: [],
  };
  expect(renderSummary('Today', busy, 'My Store', look).height).toBeGreaterThan(renderSummary('Today', empty, 'My Store', look).height);
});
