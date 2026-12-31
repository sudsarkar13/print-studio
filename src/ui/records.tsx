import { confirm } from '@tauri-apps/plugin-dialog';
import { useEffect, useRef, useState } from 'react';
import { onAndroid, saveFile } from '../core/native';
import {
  isoDay, PAYMENTS, PERIODS, periodDays, shop, type Period, type ProductRow, type RecordTable, type Records as Found, type Sale, type SoldItem, type StockChange,
} from '../core/shop';
import { formatMoney, type Currency } from '../print/money';
import { plain, readPrice, readStock, saleNumber, spreadsheet } from '../print/shop';
import { Choice, Field, TextField } from './fields';

const NAMES: Record<RecordTable, string> = { products: 'Products', sales: 'Sales', items: 'Items sold', stock: 'Stock changes' };
const REASONS = { sale: 'Sold', cancelled: 'Sale cancelled', counted: 'Counted' };
const PER_PAGE = 100;

export interface Query {
  table: RecordTable;
  find: string;
  sort: string;
  down: boolean;
  page: number;
  period: Period | '';
  category: string;
  stock: string;
  payment: string;
  status: string;
  reason: string;
}
const start = (table: RecordTable): Query => ({
  table, find: '', sort: { products: 'name', sales: 'number', items: 'soldAt', stock: 'at' }[table], down: table !== 'products', page: 0,
  period: '', category: '', stock: '', payment: '', status: '', reason: '',
});
export const FIRST_QUERY = start('products');

function requestOf({ page: _, period, ...q }: Query) {
  const [from, to] = period ? periodDays(period) : [];
  // An empty filter means any, which the database expects as nothing at all.
  return { ...Object.fromEntries(Object.entries(q).filter(([, v]) => v !== '')), table: q.table, from, to };
}

interface Column<R> {
  /** The field it sorts by. Left out when it cannot. */
  sort?: string;
  name: string;
  text: (row: R) => string;
  /** For the spreadsheet, when it needs something plainer than what is shown. */
  data?: (row: R) => string | number;
  number?: boolean;
  /** Turns what was typed into the change to save. */
  edit?: (typed: string, row: R) => object;
  options?: readonly string[];
  maxLength?: number;
  /** Least width in rem. */
  width?: number;
}

const two = (n: number) => String(n).padStart(2, '0');
const when = <R,>(sort: string, name: string, read: (row: R) => string): Column<R> => ({
  sort, name, width: 10.5,
  text: (r) => new Date(read(r)).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
  data: (r) => {
    const d = new Date(read(r));
    return `${isoDay(d)} ${two(d.getHours())}:${two(d.getMinutes())}`;
  },
});
const amount = <R extends { currency: string }>(sort: string, name: string, read: (row: R) => number): Column<R> => ({
  sort, name, number: true, text: (r) => formatMoney(read(r), r.currency as Currency, true), data: (r) => plain(read(r)),
});
const status = { sort: 'cancelledAt', name: 'Status', text: (r: { cancelledAt: string | null }) => (r.cancelledAt ? 'Cancelled' : 'Completed') };
const number = { sort: 'number', name: 'Sale', text: (r: { number: number | null }) => (r.number ? saleNumber(r.number) : ''), data: (r: { number: number | null }) => r.number ?? '' };

const productColumns: Column<ProductRow>[] = [
  { sort: 'name', name: 'Name', text: (r) => r.name, edit: (name) => ({ name }), maxLength: 120, width: 13.5 },
  { sort: 'code', name: 'Barcode or code', text: (r) => r.code, edit: (code) => ({ code }), maxLength: 60, width: 10 },
  { sort: 'category', name: 'Category', text: (r) => r.category, edit: (category) => ({ category }), maxLength: 60, width: 7.5 },
  { sort: 'price', name: 'Price', text: (r) => (r.price / 100).toFixed(2), data: (r) => plain(r.price), edit: (typed) => ({ price: readPrice(typed) }), number: true, width: 7 },
  // "stockWas" keeps a sale made since the table was read.
  { sort: 'stock', name: 'In stock', text: (r) => r.stock ?? '', edit: (typed, r) => ({ stock: readStock(typed), stockWas: r.stock ?? '' }), data: (r) => (r.stock === null ? '' : Number(r.stock)), number: true, width: 6 },
  when('addedAt', 'Added', (r) => r.addedAt),
  when('changedAt', 'Changed', (r) => r.changedAt),
];
const saleColumns: Column<Sale>[] = [
  number,
  when('soldAt', 'Date', (r) => r.soldAt),
  { sort: 'customer', name: 'Customer', text: (r) => r.customer, edit: (customer) => ({ customer }), maxLength: 120, width: 10 },
  { name: 'Items', text: (r) => r.lines.map((l) => `${l.quantity} × ${l.name}`).join(', '), width: 14 },
  amount('total', 'Total', (r) => r.total),
  { sort: 'payment', name: 'Paid by', text: (r) => r.payment, edit: (payment) => ({ payment }), options: PAYMENTS, width: 6.5 },
  status,
  amount('subtotal', 'Subtotal', (r) => r.subtotal),
  amount('discount', 'Discount', (r) => r.discount),
  amount('tax', 'Tax', (r) => r.tax),
];
const itemColumns: Column<SoldItem>[] = [
  number,
  when('soldAt', 'Date', (r) => r.soldAt),
  { sort: 'name', name: 'Item', text: (r) => r.name, width: 14 },
  { sort: 'quantity', name: 'Quantity', text: (r) => r.quantity, data: (r) => Number(r.quantity), number: true },
  amount('price', 'Price each', (r) => r.price),
  amount('total', 'Amount', (r) => r.total),
  { sort: 'customer', name: 'Customer', text: (r) => r.customer },
  { sort: 'payment', name: 'Paid by', text: (r) => r.payment },
  status,
];
const stockColumns: Column<StockChange>[] = [
  when('at', 'Date', (r) => r.at),
  { sort: 'name', name: 'Product', text: (r) => r.name, width: 14 },
  { sort: 'change', name: 'Change', text: (r) => (r.change.startsWith('-') ? r.change : `+${r.change}`), data: (r) => Number(r.change), number: true },
  { sort: 'reason', name: 'Why', text: (r) => REASONS[r.reason] },
  number,
];
/** A row on a phone: its name, what to know about it, and its figure. Opening it shows every column. */
const BRIEF: Record<RecordTable, { name: string; about: string[]; figure: string }> = {
  products: { name: 'Name', about: ['Category', 'In stock'], figure: 'Price' },
  sales: { name: 'Sale', about: ['Paid by', 'Date', 'Status'], figure: 'Total' },
  items: { name: 'Item', about: ['Sale', 'Quantity', 'Date', 'Status'], figure: 'Amount' },
  stock: { name: 'Product', about: ['Why', 'Date'], figure: 'Change' },
};
const COLUMNS: Record<RecordTable, Column<any>[]> = { products: productColumns, sales: saleColumns, items: itemColumns, stock: stockColumns };

/** A cell to type in. Leaving it saves, Escape puts it back. A refused value keeps you in the cell. */
function Cell({ label, value, column, save, onUndo }: { label: string; value: string; column: Column<unknown>; save: (typed: string) => Promise<boolean>; onUndo: () => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function leave(text: string | null) {
    const saved = text === null || text.trim() === value || (await save(text));
    setRefused(!saved);
    // They may already be typing here again.
    if (saved) setTyped((now) => (now === text ? null : now));
    else input.current?.focus();
  }
  if (column.options) {
    const options = column.options.includes(value) ? column.options : [value, ...column.options];
    return <select aria-label={label} value={value} onChange={(e) => void save(e.target.value)}>{options.map((o) => <option key={o}>{o}</option>)}</select>;
  }
  return (
    <input
      ref={input} type="text" autoComplete="off" aria-label={label} aria-invalid={refused || undefined} inputMode={column.number ? 'decimal' : undefined} maxLength={column.maxLength}
      value={typed ?? value} onChange={(e) => setTyped(e.target.value)} onFocus={(e) => e.target.select()} onBlur={() => void leave(typed)}
      onMouseDown={(e) => {
        // The first click chooses the whole cell, so typing replaces it. The next one places the cursor.
        // On a phone the tap must stay the browser's own, or its keyboard may not open.
        if (onAndroid || document.activeElement === e.currentTarget) return;
        e.preventDefault();
        e.currentTarget.focus();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          if (refused) onUndo();
          setTyped(null);
          setRefused(false);
        }
        if (!['Enter', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
        e.preventDefault();
        const cell = e.currentTarget.closest('td');
        // On a phone each box stands alone, so there is no next row to move to.
        if (!cell) return e.currentTarget.blur();
        const row = cell.parentElement![e.key === 'ArrowUp' ? 'previousElementSibling' : 'nextElementSibling'] as HTMLTableRowElement | null;
        const next = row?.cells[cell.cellIndex].querySelector('input');
        if (next) next.focus();
        else if (e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );
}

const Filter = ({ label, value, options, onChange }: { label: string; value: string; options: readonly (readonly [string, string])[]; onChange: (v: string) => void }) => (
  <Field label={label}>
    {(id) => <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}</select>}
  </Field>
);

const NEW = { name: '', code: '', category: '', price: '', stock: '' };

/** Everything the shop has recorded, as tables to search, sort and correct. */
export function Records({ query, setQuery, currency, categories, attempt, setNote, onChanged, openLabel, openReceipt }: {
  query: Query;
  setQuery: (query: Query) => void;
  currency: string;
  categories: string[];
  attempt: (work: () => Promise<void>) => Promise<boolean>;
  setNote: (note: string) => void;
  onChanged: () => Promise<void>;
  openLabel: (product: ProductRow) => void;
  openReceipt: (sale: Sale) => void;
}) {
  const [found, setFound] = useState<{ table: RecordTable; result: Found } | null>(null);
  const [ticked, setPicked] = useState<number[]>([]);
  const [adding, setAdding] = useState<typeof NEW | null>(null);
  /** The row shown in full, on a phone. */
  const [opened, setOpened] = useState('');
  const latest = useRef(0);

  const { table } = query;
  const result = found?.table === table ? found.result : null;
  const rows = result?.rows ?? [];
  // Only rows on screen: products ticked before switching to sales must not count as sales.
  const picked = ticked.filter((id) => rows.some((r) => r.id === id));
  const columns = COLUMNS[table];
  const removed = query.status === 'removed';
  const canPick = table === 'products' || table === 'sales';
  const noun = (n: number) => `${n} ${table === 'products' ? 'product' : 'sale'}${n === 1 ? '' : 's'}`;

  async function load() {
    const turn = ++latest.current;
    const next = await shop.records({ ...requestOf(query), limit: PER_PAGE, offset: query.page * PER_PAGE });
    // A slower answer to an earlier search must not replace this one.
    if (turn !== latest.current) return;
    setPicked([]);
    setFound({ table, result: next });
    if (!next.rows.length && query.page) setQuery({ ...query, page: 0 });
  }
  useEffect(() => {
    const timer = setTimeout(() => void attempt(load), found ? 150 : 0);
    return () => clearTimeout(timer);
  }, [JSON.stringify(query)]);

  const filter = (change: Partial<Query>) => setQuery({ ...query, page: 0, ...change });
  const act = (work: () => Promise<unknown>, note: string) => attempt(async () => {
    await work();
    await Promise.all([load(), onChanged()]);
    setNote(note);
  });

  function saveCell(row: { id: number }, column: Column<unknown>, typed: string) {
    return attempt(async () => {
      const change = { id: row.id, ...column.edit!(typed, row) };
      const saved = await (table === 'products' ? shop.changeProduct(change) : shop.changeSale(change));
      // Changed where it stands: the table must not reorder itself while someone types.
      setFound((f) => f && { ...f, result: { ...f.result, rows: f.result.rows.map((r) => (r.id === row.id ? { ...r, ...saved } : r)) } });
      void onChanged().catch(() => {});
    });
  }
  async function remove() {
    const what = noun(picked.length);
    const effect = table === 'products' ? 'Past sales keep them.' : 'This also cancels the ones that are not cancelled yet and returns their items to stock, which cannot be undone.';
    if (!(await confirm(`Remove ${what}? ${effect} You can find what you removed under Status.`, { title: `Remove ${table}`, okLabel: 'Remove', kind: 'warning' }))) return;
    await act(() => (table === 'products' ? shop.removeProducts(picked) : shop.removeSales(picked)), `Removed ${what}.`);
  }
  const putBack = () => act(() => (table === 'products' ? shop.putBackProducts(picked) : shop.putBackSales(picked)), `Put back ${noun(picked.length)}${table === 'sales' ? ', still cancelled' : ''}.`);
  const add = () => act(async () => {
    await shop.saveProduct({ ...adding!, price: readPrice(adding!.price), stock: readStock(adding!.stock) });
    setAdding(NEW);
  }, `${adding!.name.trim()} saved.`);
  const save = () => attempt(async () => {
    const all = (await shop.records(requestOf(query))).rows;
    const money = table === 'sales' || table === 'items';
    const head = [...columns.map((c) => c.name), ...(money ? ['Currency'] : [])];
    const lines = all.map((r) => [...columns.map((c) => (c.data ?? c.text)(r)), ...(money && 'currency' in r ? [r.currency] : [])]);
    if (await saveFile(`${NAMES[table].toLowerCase().replace(' ', '-')}-${isoDay(new Date())}`, 'csv', spreadsheet([head, ...lines]))) setNote('Spreadsheet saved.');
  });

  const one = picked.length === 1 ? rows.find((r) => r.id === picked[0]) : undefined;
  const first = query.page * PER_PAGE;
  const keyOf = (row: Found['rows'][number]) => `${row.id}-${'position' in row ? row.position : ''}`;

  /** The table as a list, for a phone. */
  function list() {
    const brief = BRIEF[table];
    const read = (row: object, name: string) => {
      const text = columns.find((c) => c.name === name)!.text(row);
      return name === 'In stock' ? (text ? `${text} in stock` : 'Not counted') : name === 'Quantity' ? `${text} sold` : text;
    };
    const sorts = columns.filter((c) => c.sort).map((c) => [c.sort!, c.name] as const);
    return (
      <>
        {adding && (
          <div className="record-new">
            {(Object.keys(NEW) as (keyof typeof NEW)[]).map((key, i) => (
              <TextField key={key} label={columns[i].name} name={key} form="new-product" inputMode={columns[i].number ? 'decimal' : undefined} maxLength={columns[i].maxLength} value={adding[key]} onChange={(v) => setAdding({ ...adding, [key]: v })} />
            ))}
          </div>
        )}
        {rows.length > 0 && (
          <div className="record-tools">
            {canPick && (
              <label className="pick">
                <input type="checkbox" checked={picked.length === rows.length} onChange={(e) => setPicked(e.target.checked ? rows.map((r) => r.id) : [])} />
                Choose all
              </label>
            )}
            <Filter label="Sort by" value={query.sort} options={sorts} onChange={(sort) => filter({ sort })} />
            <button type="button" className="secondary" aria-label={query.down ? 'Largest or latest first. Turn around' : 'Smallest or earliest first. Turn around'} onClick={() => filter({ down: !query.down })}>{query.down ? '↓' : '↑'}</button>
          </div>
        )}
        <ul className="record-list" key={`${table} ${query.page}`} aria-label={NAMES[table]}>
          {rows.map((row) => {
            const key = keyOf(row);
            const name = read(row, brief.name);
            return (
              <li key={key} data-picked={picked.includes(row.id) || undefined} data-cancelled={('cancelledAt' in row && row.cancelledAt) || undefined}>
                {canPick && (
                  <label className="pick">
                    <input type="checkbox" aria-label={`Choose ${name}`} checked={picked.includes(row.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, row.id] : picked.filter((id) => id !== row.id))} />
                  </label>
                )}
                <button type="button" aria-expanded={opened === key} onClick={() => setOpened(opened === key ? '' : key)}>
                  <strong>{name}</strong>
                  <strong>{table === 'products' ? formatMoney((row as ProductRow).price, currency as Currency, true) : read(row, brief.figure)}</strong>
                  <small>{brief.about.map((n) => read(row, n)).filter(Boolean).join(', ')}</small>
                </button>
                {opened === key && (
                  <dl>
                    {columns.map((c) => (
                      <div key={c.name}>
                        <dt>{c.name}</dt>
                        <dd>{c.edit && !removed ? <Cell label={`${c.name}, ${name}`} value={c.text(row)} column={c} save={(typed) => saveCell(row, c, typed)} onUndo={() => setNote('')} /> : c.text(row) || 'None'}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </li>
            );
          })}
        </ul>
      </>
    );
  }

  return (
    <>
      <Choice label="Table" value={table} options={Object.entries(NAMES) as [RecordTable, string][]} onChange={(t) => { setAdding(null); setNote(''); setQuery(start(t)); }} />
      <div className="filters">
        <TextField
          label="Search" type="search" value={query.find} onChange={(find) => filter({ find })}
          placeholder={{ products: 'Name, code or category', sales: 'Number, customer or item', items: 'Item, customer or sale number', stock: 'Product or sale number' }[table]}
        />
        {table !== 'products' && (
          <Filter label="Time" value={query.period} options={[['', 'Any time'], ...Object.entries(PERIODS)]} onChange={(p) => filter({ period: p as Period | '' })} />
        )}
        {table === 'products' && (
          <>
            <Filter label="Category" value={query.category} options={[['', 'All'], ...[...new Set([...categories, query.category])].filter(Boolean).map((c) => [c, c] as const)]} onChange={(category) => filter({ category })} />
            <Filter label="Stock" value={query.stock} options={[['', 'Any'], ['in', 'In stock'], ['out', 'None left'], ['uncounted', 'Not counted']]} onChange={(stock) => filter({ stock })} />
            <Filter label="Status" value={query.status} options={[['', 'For sale'], ['removed', 'Removed']]} onChange={(s) => { setAdding(null); filter({ status: s }); }} />
          </>
        )}
        {(table === 'sales' || table === 'items') && (
          <>
            <Filter label="Paid by" value={query.payment} options={[['', 'Any'], ...PAYMENTS.map((p) => [p, p] as const)]} onChange={(payment) => filter({ payment })} />
            <Filter
              label="Status" value={query.status} onChange={(s) => filter({ status: s })}
              options={[['', 'All'], ['done', 'Completed'], ['cancelled', 'Cancelled'], ...(table === 'sales' ? [['removed', 'Removed'] as const] : [])]}
            />
          </>
        )}
        {table === 'stock' && <Filter label="Why" value={query.reason} options={[['', 'Any'], ...Object.entries(REASONS)]} onChange={(reason) => filter({ reason })} />}
      </div>

      <div className="actions">
        {adding ? (
          <>
            <button type="submit" form="new-product" className="secondary">Save product</button>
            <button type="button" className="quiet" onClick={() => setAdding(null)}>Close</button>
          </>
        ) : table === 'products' && !removed && (
          <button type="button" className="secondary" onClick={() => setAdding(NEW)}>Add product</button>
        )}
        <button type="button" className="secondary" disabled={!result?.count} onClick={() => void save()}>Save as spreadsheet</button>
        {picked.length > 0 && (removed
          ? <button type="button" className="secondary" onClick={() => void putBack()}>Put back {noun(picked.length)}</button>
          : <button type="button" className="secondary" onClick={() => void remove()}>Remove {noun(picked.length)}</button>)}
        {one && table === 'products' && !removed && <button type="button" className="quiet" onClick={() => openLabel(one as ProductRow)}>Open price label</button>}
        {one && table === 'sales' && <button type="button" className="quiet" onClick={() => openReceipt(one as Sale)}>Open receipt</button>}
      </div>
      <form id="new-product" hidden onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        if (await add()) (form.elements.namedItem('name') as HTMLInputElement).focus();
      }} />

      {result && onAndroid && list()}
      {result && !onAndroid && (
        <div className="records" key={`${table} ${query.page}`} role="region" aria-label={NAMES[table]} tabIndex={0}>
          <table>
            <thead>
              <tr>
                {canPick && (
                  <th scope="col" className="pick">
                    <input type="checkbox" aria-label="Choose all rows" checked={rows.length > 0 && picked.length === rows.length} onChange={(e) => setPicked(e.target.checked ? rows.map((r) => r.id) : [])} />
                  </th>
                )}
                {columns.map((c) => {
                  const sorted = c.sort === query.sort;
                  return (
                    <th key={c.name} scope="col" data-number={c.number || undefined} aria-sort={sorted ? (query.down ? 'descending' : 'ascending') : undefined} style={{ minWidth: c.width && `${c.width}rem` }}>
                      {c.sort ? <button type="button" onClick={() => filter({ sort: c.sort, down: sorted && !query.down })}>{c.name === 'Price' ? `Price (${currency})` : c.name}<span aria-hidden="true">{sorted ? (query.down ? ' ↓' : ' ↑') : ''}</span></button> : c.name}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {adding && (
                <tr>
                  <td />
                  {(Object.keys(NEW) as (keyof typeof NEW)[]).map((key, i) => (
                    <td key={key} data-number={columns[i].number || undefined}>
                      <input
                        type="text" name={key} autoComplete="off" form="new-product" autoFocus={i === 0} aria-label={`New product ${columns[i].name.toLowerCase()}`} placeholder={columns[i].name}
                        maxLength={columns[i].maxLength} value={adding[key]} onChange={(e) => setAdding({ ...adding, [key]: e.target.value })}
                      />
                    </td>
                  ))}
                  <td colSpan={2} />
                </tr>
              )}
              {rows.map((row) => (
                <tr key={keyOf(row)} data-picked={picked.includes(row.id) || undefined} data-cancelled={('cancelledAt' in row && row.cancelledAt) || undefined}>
                  {canPick && (
                    <td className="pick">
                      <input type="checkbox" aria-label={`Choose ${columns[0].text(row)}`} checked={picked.includes(row.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, row.id] : picked.filter((id) => id !== row.id))} />
                    </td>
                  )}
                  {columns.map((c) => (
                    <td key={c.name} data-number={c.number || undefined}>
                      {c.edit && !removed ? <Cell label={`${c.name}, ${columns[0].text(row)}`} value={c.text(row)} column={c} save={(typed) => saveCell(row, c, typed)} onUndo={() => setNote('')} /> : <span title={c.text(row)}>{c.text(row)}</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {result && !result.count && <p className="hint">{JSON.stringify({ ...query, sort: '', down: false }) === JSON.stringify({ ...start(table), sort: '', down: false }) ? 'Nothing recorded yet.' : 'Nothing matches.'}</p>}
      {result && result.count > 0 && (
        <div className="section-head">
          <p role="status">
            {first + 1} to {first + rows.length} of {result.count}
            {result.totals.length > 0 && <>. Total <strong>{result.totals.map((t) => formatMoney(t.total, t.currency as Currency, true)).join(' + ')}</strong>, without cancelled sales</>}
          </p>
          {result.count > PER_PAGE && (
            <div className="actions">
              <button type="button" className="secondary" disabled={!query.page} onClick={() => setQuery({ ...query, page: query.page - 1 })}>Previous</button>
              <button type="button" className="secondary" disabled={first + rows.length >= result.count} onClick={() => setQuery({ ...query, page: query.page + 1 })}>Next</button>
            </div>
          )}
        </div>
      )}
      <p className="hint">
        {removed ? 'Tick a row to put it back.' : {
          products: onAndroid ? 'Tap a product to see and change its details. A change is saved when you leave the box.' : 'Click a cell to change it. Enter saves and moves down, Escape undoes what you typed.',
          sales: 'You can change the customer and how it was paid. Amounts stay as they are on the receipt the customer has.',
          items: 'A record of what was sold. It changes only when a sale is cancelled or removed.',
          stock: 'A record of every change to your stock. It is written by itself and cannot be changed.',
        }[table]}
      </p>
    </>
  );
}
