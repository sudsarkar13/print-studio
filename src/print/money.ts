/** Money is kept in whole paise/cents so totals never pick up rounding errors. */
export const CURRENCIES = {
  INR: { symbol: '₹', locale: 'en-IN' },
  USD: { symbol: '$', locale: 'en-US' },
  EUR: { symbol: '€', locale: 'en-IE' },
  GBP: { symbol: '£', locale: 'en-GB' },
} as const;
export type Currency = keyof typeof CURRENCIES;

function parseDecimal(text: string, places: number): number | null {
  const clean = text.replace(/,/g, '').trim();
  const match = /^(\d{0,9})(?:\.(\d*))?$/.exec(clean);
  if (!match || !(match[1] || match[2]) || (match[2]?.length ?? 0) > places) return null;
  return Number(match[1] || 0) * 10 ** places + Number((match[2] ?? '').padEnd(places, '0'));
}

export const parseMoney = (text: string) => parseDecimal(text, 2);
/** Quantity in thousandths, so 0.250 kg works. */
export const parseQuantity = (text: string) => parseDecimal(text, 3);
/** Percent in hundredths. */
export const parsePercent = (text: string) => {
  const n = parseDecimal(text, 2);
  return n !== null && n <= 10000 ? n : null;
};

export function formatMoney(minor: number, currency: Currency, withSymbol = false): string {
  const { symbol, locale } = CURRENCIES[currency];
  const number = (Math.abs(minor) / 100).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${minor < 0 ? '-' : ''}${withSymbol ? symbol : ''}${number}`;
}
