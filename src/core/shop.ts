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

const act = <T,>(action: string, data: object = {}) => invoke<T>('shop_act', { action, data });
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

export const shop = {
  products: () => act<Product[]>('products'),
  saveProduct: (p: { id?: number; name: string; code: string; category: string; price: number; stock: string; stockWas?: string }) => act<Product>('save_product', p),
  removeProduct: (id: number) => act<null>('remove_product', { id }),
  sell: (sale: NewSale) => act<Sale>('sell', sale),
  cancelSale: (id: number) => act<Sale>('cancel_sale', { id }),
  sales: (from: string, to: string) => act<Report>('sales', { from, to, timeZone }),
  backup: () => invoke<string>('shop_export'),
  restore: (text: string) => invoke<{ products: number; sales: number }>('shop_restore', { text }),
  openCopy: () => invoke<string>('shop_open_copy'),
};
