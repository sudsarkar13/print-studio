/** The shop as Rust keeps it, in PostgreSQL. Money is in whole paise or cents. */
import { invoke } from '@tauri-apps/api/core';

export interface Product {
  id: number;
  name: string;
  code: string;
  category: string;
  price: number;
  /** Null when this product's stock is not counted. */
  stock: string | null;
}
export interface SaleLine {
  name: string;
  quantity: string;
  price: number;
  amount: number;
}
export interface Sale {
  id: number;
  number: number;
  soldAt: string;
  customer: string;
  payment: string;
  currency: string;
  subtotal: number;
  discount: number;
  taxName: string;
  taxRate: number;
  taxIncluded: boolean;
  tax: number;
  total: number;
  cancelledAt: string | null;
  lines: SaleLine[];
}
export interface NewSale {
  request: string;
  items: { productId: number | null; name: string; quantity: string; price: number }[];
  customer: string;
  payment: string;
  currency: string;
  discount: number;
  taxName: string;
  taxRate: number;
  taxIncluded: boolean;
  total: number;
}
export interface Report {
  count: number;
  totals: { currency: string; total: number; tax: number; discount: number }[];
  payments: { currency: string; name: string; count: number; total: number }[];
  products: { currency: string; name: string; quantity: string; total: number }[];
  sales: Sale[];
}

export type RecordTable = 'products' | 'sales' | 'items' | 'stock';
export interface ProductRow extends Product {
  addedAt: string;
  changedAt: string;
}
export interface SoldItem {
  /** The sale's. */
  id: number;
  position: number;
  number: number;
  soldAt: string;
  name: string;
  quantity: string;
  price: number;
  total: number;
  currency: string;
  customer: string;
  payment: string;
  cancelledAt: string | null;
}
export interface StockChange {
  id: number;
  at: string;
  name: string;
  change: string;
  reason: 'sale' | 'cancelled' | 'counted';
  number: number | null;
}
export interface Records {
  rows: (ProductRow | Sale | SoldItem | StockChange)[];
  count: number;
  totals: { currency: string; total: number }[];
}

export const PAYMENTS = ['Cash', 'UPI', 'Card', 'Later'] as const;
export const PERIODS = { today: 'Today', yesterday: 'Yesterday', week: 'Last 7 days', month: 'This month', lastMonth: 'Last month', year: 'This year' } as const;
export type Period = keyof typeof PERIODS;
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** The first and last day of a period. */
export function periodDays(period: Period, now = new Date()): [string, string] {
  const [y, m, d] = [now.getFullYear(), now.getMonth(), now.getDate()];
  const day = (...date: [number, number, number]) => isoDay(new Date(...date));
  const today = day(y, m, d);
  return {
    today: [today, today],
    yesterday: [day(y, m, d - 1), day(y, m, d - 1)],
    week: [day(y, m, d - 6), today],
    month: [day(y, m, 1), today],
    lastMonth: [day(y, m - 1, 1), day(y, m, 0)],
    year: [day(y, 0, 1), today],
  }[period] as [string, string];
}

const act = <T,>(action: string, data: object = {}) => invoke<T>('shop_act', { action, data });
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

export const shop = {
  products: () => act<Product[]>('products'),
  saveProduct: (p: { id?: number; name: string; code: string; category: string; price: number; stock: string; stockWas?: string }) => act<Product>('save_product', p),
  changeProduct: (change: { id: number }) => act<ProductRow>('change_product', change),
  removeProducts: (ids: number[]) => act<null>('remove_products', { ids }),
  putBackProducts: (ids: number[]) => act<null>('put_back_products', { ids }),
  sell: (sale: NewSale) => act<Sale>('sell', sale),
  cancelSale: (id: number) => act<Sale>('cancel_sale', { id }),
  changeSale: (change: { id: number }) => act<Sale>('change_sale', change),
  removeSales: (ids: number[]) => act<null>('remove_sales', { ids }),
  putBackSales: (ids: number[]) => act<null>('put_back_sales', { ids }),
  records: (query: { table: RecordTable; [more: string]: unknown }) => act<Records>('records', { ...query, timeZone }),
  sales: (from: string, to: string) => act<Report>('sales', { from, to, timeZone }),
  backup: () => invoke<string>('shop_export'),
  restore: (text: string) => invoke<{ products: number; sales: number }>('shop_restore', { text }),
  openCopy: () => invoke<string>('shop_open_copy'),
};
