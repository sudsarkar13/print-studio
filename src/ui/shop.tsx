import { confirm } from '@tauri-apps/plugin-dialog';
import { useEffect, useRef, useState } from 'react';
import { inApp, onAndroid, saveFile } from '../core/native';
import { isoDay, PAYMENTS, PERIODS, periodDays, shop, type Period, type Product, type Report, type Sale } from '../core/shop';
import { receiptTotals, renderLabel, renderReceipt, type Receipt } from '../print/documents';
import { formatMoney, parseMoney, parsePercent, type Currency } from '../print/money';
import { plain, readPrice, readStock, receiptOf, renderSummary, saleNumber, salesTable } from '../print/shop';
import { LayoutError, type Look } from '../print/sheet';
import { Choice, ItemRow, TextField, useStored } from './fields';
import type { Page } from './pages';
import { FIRST_QUERY, Records } from './records';

interface CartItem {
  key: string;
  productId: number | null;
  name: string;
  quantity: string;
  price: string;
}
interface Cart {
  /** Goes with this sale only, so it can never be recorded twice. */
  request: string;
  items: CartItem[];
  customer: string;
  discount: string;
  payment: string;
}
const newCart = (payment = 'Cash'): Cart => ({ request: crypto.randomUUID(), items: [], customer: '', discount: '', payment });

type Draft = { id?: number; name: string; price: string; code: string; category: string; stock: string; stockWas?: string };
const NEW_PRODUCT: Draft = { name: '', price: '', code: '', category: '', stock: '' };
const draftOf = (p: Product): Draft => ({ id: p.id, name: p.name, price: plain(p.price), code: p.code, category: p.category, stock: p.stock ?? '', stockWas: p.stock ?? '' });

const shortDate = (day: string) => new Date(`${day}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const matches = (p: Product, text: string) => `${p.name} ${p.code} ${p.category}`.toLowerCase().includes(text.trim().toLowerCase());
const say = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** `store` is the Receipt page's own form: the shop uses its name, address, tax and currency. */
export function useShopPage(store: Receipt, look: Look, lookKey: string, open: boolean) {
  const [view, setView] = useState<'sell' | 'products' | 'sales' | 'records'>('sell');
  const [products, setProducts] = useState<Product[] | null>(null);
  const [cart, setCart] = useStored<Cart>('cart', newCart());
  const [find, setFind] = useState('');
  const [done, setDone] = useState<Sale | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [period, setPeriod] = useState<Period>('today');
  const [report, setReport] = useState<Report | null>(null);
  const [chosen, setChosen] = useState<Sale | null>(null);
  const [problem, setProblem] = useState('');
  const [note, setNote] = useState('');
  const [working, setWorking] = useState(false);
  const [address, setAddress] = useState('');
  const [query, setQuery] = useState(FIRST_QUERY);
  const restoring = useRef<HTMLInputElement>(null);
  const selling = useRef(false);
  /** On a phone, closing what was opened from Records goes back there. */
  const [fromRecords, setFromRecords] = useState(false);
  const leave = () => {
    if (fromRecords) setView('records');
    setFromRecords(false);
  };

  const money = (n: number, currency: string = store.currency) => formatMoney(n, currency as Currency, true);

  async function attempt(work: () => Promise<void>) {
    setProblem('');
    setNote('');
    setWorking(true);
    try {
      await work();
      return true;
    } catch (error) {
      setProblem(say(error));
      return false;
    } finally {
      setWorking(false);
    }
  }
  const loadProducts = async () => setProducts(await shop.products());
  const loadReport = async (p = period) => setReport(await shop.sales(...periodDays(p)));

  // Opened only when someone looks, because starting the database takes a few seconds.
  useEffect(() => {
    if (open && inApp && !products) void attempt(loadProducts);
  }, [open]);
  useEffect(() => {
    if (open && view === 'sales') void attempt(() => loadReport());
  }, [open, view, period]);

  /* ---------- Selling ---------- */

  const change = (next: Partial<Cart>) => {
    setDone(null);
    setProblem('');
    setCart(next);
  };
  const setItem = (key: string, patch: Partial<CartItem>) => change({ items: cart.items.map((i) => (i.key === key ? { ...i, ...patch } : i)) });
  function add(p: Product) {
    setFind('');
    const there = cart.items.find((i) => i.productId === p.id);
    const count = there && Number(there.quantity);
    if (there && count) setItem(there.key, { quantity: String(Number((count + 1).toFixed(3))) });
    else change({ items: [...cart.items, { key: crypto.randomUUID(), productId: p.id, name: p.name, quantity: '1', price: plain(p.price) }] });
  }
  const addItem = () => change({ items: [...cart.items, { key: crypto.randomUUID(), productId: null, name: '', quantity: '1', price: '' }] });
  const filled = cart.items.filter((i) => i.name.trim() || i.price.trim());
  const cartReceipt: Receipt = { ...store, number: '', date: '', customer: cart.customer, items: filled.map((i) => ({ id: i.key, ...i })), discount: cart.discount, payment: cart.payment };
  let total: number | null = null;
  try {
    total = receiptTotals(cartReceipt).total;
  } catch {
    // The preview explains what is wrong.
  }

  /** Records the sale. The receipt then shows its number. */
  async function finish(): Promise<Sale | null> {
    if (done) return done;
    // State updates come too late to stop a second quick press.
    if (selling.current) return null;
    selling.current = true;
    let sale: Sale | null = null;
    await attempt(async () => {
      const totals = receiptTotals(cartReceipt);
      if (filled.some((i) => !i.name.trim())) throw new Error('Give every item a name.');
      sale = await shop.sell({
        request: cart.request, customer: cart.customer, payment: cart.payment, currency: store.currency,
        items: filled.map((i) => ({ productId: i.productId, name: i.name.trim(), quantity: i.quantity.replace(/,/g, '').trim(), price: parseMoney(i.price)! })),
        discount: totals.discount, taxName: store.taxName, taxRate: store.taxRate.trim() ? parsePercent(store.taxRate)! : 0, taxIncluded: store.taxIncluded, total: totals.total,
      });
      setDone(sale);
      setCart(newCart(cart.payment));
    });
    selling.current = false;
    if (sale) {
      await loadProducts().catch(() => {});
      setNote(`Sale ${saleNumber((sale as Sale).number)} saved, ${money((sale as Sale).total)}.`);
    }
    return sale;
  }

  const found = (products ?? []).filter((p) => matches(p, find));
  const shelf = (
      <section>
        <h2>Products</h2>
        {products?.length ? (
          <>
            <TextField
              label="Find or scan" value={find} onChange={setFind} placeholder="Name or code"
              // A barcode scanner types the code, then presses Enter.
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || !find.trim()) return;
                e.preventDefault();
                const code = find.trim().toLowerCase();
                const hit = products.find((p) => p.code.toLowerCase() === code) ?? (found.length === 1 ? found[0] : null);
                if (hit) add(hit);
                else setProblem(found.length ? 'More than one product matches. Pick one below.' : `No product matches ${find.trim()}.`);
              }}
            />
            <div className="shelf">
              {found.slice(0, 60).map((p) => (
                <button type="button" key={p.id} onClick={() => add(p)}>
                  <strong>{p.name}</strong>
                  <span>{money(p.price)}</span>
                  {p.stock !== null && <span className="stock" data-low={Number(p.stock) <= 0 ? '' : undefined}>{Number(p.stock) <= 0 ? 'None left' : `${p.stock} left`}</span>}
                </button>
              ))}
            </div>
            {!found.length && <p className="hint">Nothing matches. Add it as another item below, or save it under Products.</p>}
          </>
        ) : products && (
          <div className="advice">
            <p>You have no products yet. Save the things you sell once, then each sale is a few taps.</p>
            <button type="button" className="secondary" onClick={() => { setView('products'); setDraft(NEW_PRODUCT); }}>Add your first product</button>
          </div>
        )}
      </section>
  );
  const clear = cart.items.length > 0 && <button type="button" className="quiet" onClick={() => change(newCart(cart.payment))}>Clear</button>;
  const basket = (
      <section>
        <div className="section-head">
          <h2>This sale</h2>
          {clear}
        </div>
        {cart.items.length > 0 && (
          <div className="items" role="group" aria-label="Items in this sale">
            <div className="item item-head" aria-hidden="true"><span>Item</span><span>Quantity</span><span>Price each</span><span /></div>
            {cart.items.map((item, i) => (
              <ItemRow key={item.key} item={item} n={i + 1} fixed={item.productId !== null} onChange={(patch) => setItem(item.key, patch)} onRemove={() => change({ items: cart.items.filter((x) => x.key !== item.key) })} />
            ))}
          </div>
        )}
        <button type="button" className="secondary" onClick={addItem}>Add another item</button>
      </section>
  );
  const payment = (
      <section>
        <h2>Payment</h2>
        <Choice label="Paid by" value={cart.payment} options={PAYMENTS.map((p) => [p, p] as const)} onChange={(payment) => change({ payment })} />
        <div className="grid">
          <TextField label="Discount" inputMode="decimal" value={cart.discount} onChange={(discount) => change({ discount })} />
          <TextField label="Customer" value={cart.customer} onChange={(customer) => change({ customer })} />
        </div>
        <p className="hint">Your store name, tax and currency come from the <a href="#receipt">Receipt</a> page.</p>
        {filled.length > 0 && (
          <div className="finish">
            <p><strong>{total === null ? 'Check the sale' : money(total)}</strong> to pay</p>
            <button type="button" className="secondary" disabled={working || total === null} onClick={() => void finish()}>Finish without printing</button>
          </div>
        )}
      </section>
  );

  /* ---------- Products ---------- */

  async function saveDraft() {
    if (!draft) return;
    await attempt(async () => {
      const saved = await shop.saveProduct({ ...draft, price: readPrice(draft.price), stock: readStock(draft.stock) });
      await loadProducts();
      setNote(`${saved.name} saved.`);
      // They may have closed it while it was being saved.
      setDraft((now) => now && (draft.id ? draftOf(saved) : NEW_PRODUCT));
    });
  }
  const listed = (products ?? []).filter((p) => matches(p, find));
  const editor = draft && (
        <section>
          <div className="section-head">
            <h2>{draft.id ? 'Change product' : 'New product'}</h2>
            <button type="button" className="quiet" onClick={() => setDraft(null)}>Close</button>
          </div>
          <form className="form" onSubmit={(e) => { e.preventDefault(); void saveDraft(); }}>
            <TextField label="Name" value={draft.name} onChange={(name) => setDraft({ ...draft, name })} maxLength={120} />
            <div className="grid">
              <TextField label={`Price (${store.currency})`} inputMode="decimal" value={draft.price} onChange={(price) => setDraft({ ...draft, price })} />
              <TextField label="In stock" inputMode="decimal" value={draft.stock} onChange={(stock) => setDraft({ ...draft, stock })} hint="Leave empty if you do not count it." />
              <TextField label="Barcode or code" value={draft.code} onChange={(code) => setDraft({ ...draft, code })} maxLength={60} hint="Scan it here, or leave empty." />
              <TextField label="Category" value={draft.category} onChange={(category) => setDraft({ ...draft, category })} maxLength={60} />
            </div>
            <div className="actions">
              <button type="submit" className="secondary" disabled={working}>Save product</button>
              {draft.id !== undefined && (
                <button type="button" className="quiet" disabled={working} onClick={async () => {
                  if (!(await confirm(`Remove ${draft.name} from your products? Past sales keep it.`, { title: 'Remove product', okLabel: 'Remove', kind: 'warning' }))) return;
                  await attempt(async () => {
                    await shop.removeProducts([draft.id!]);
                    await loadProducts();
                    setDraft(null);
                  });
                }}>Remove product</button>
              )}
            </div>
          </form>
        </section>
  );
  const addProduct = (
        <button type="button" className="secondary start" onClick={() => { setNote(''); setDraft(NEW_PRODUCT); }}>Add product</button>
  );
  const productList = (
      <section>
        <h2>Your products</h2>
        {(products?.length ?? 0) > 5 && <TextField label="Find" value={find} onChange={setFind} placeholder="Name, code or category" />}
        {listed.length > 0 && (
          <ul className="rows">
            {listed.map((p) => (
              <li key={p.id}>
                <button type="button" aria-current={draft?.id === p.id ? 'true' : undefined} onClick={() => { setNote(''); setProblem(''); setDraft(draftOf(p)); }}>
                  <span><strong>{p.name}</strong>{p.category && <small>{p.category}</small>}</span>
                  <span>{p.stock === null ? '' : `${p.stock} in stock`}</span>
                  <span>{money(p.price)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {products && !listed.length && <p className="hint">{products.length ? 'Nothing matches.' : 'Products you save appear here.'}</p>}
      </section>
  );

  /* ---------- Sales ---------- */

  const [from, to] = periodDays(period);
  const span = from === to ? shortDate(from) : `${shortDate(from)} to ${shortDate(to)}`;
  const figures = (
      <section>
        <Choice label="Time" value={period} options={(Object.keys(PERIODS) as Period[]).map((p) => [p, PERIODS[p]] as const)} onChange={(p) => { setChosen(null); setPeriod(p); }} />
        {report && (
          <div className="figures">
            <p><strong>{report.totals.length ? report.totals.map((t) => money(t.total, t.currency)).join(' + ') : money(0)}</strong> from {report.count === 1 ? '1 sale' : `${report.count} sales`}</p>
            {report.payments.map((p) => <p key={p.currency + p.name}>{p.name || 'Not stated'}: {money(p.total, p.currency)}</p>)}
          </div>
        )}
      </section>
  );
  const cancelSale = chosen && !chosen.cancelledAt && (
          <button type="button" className="secondary" disabled={working} onClick={async () => {
            if (!(await confirm(`Cancel sale ${saleNumber(chosen.number)} for ${money(chosen.total, chosen.currency)}? Its items go back into stock. This cannot be undone.`, { title: 'Cancel sale', okLabel: 'Cancel sale', cancelLabel: 'Keep it', kind: 'warning' }))) return;
            await attempt(async () => {
              const cancelled = await shop.cancelSale(chosen.id);
              setChosen((now) => now && cancelled);
              await Promise.all([loadReport(), loadProducts()]);
            });
          }}>Cancel sale {saleNumber(chosen.number)}</button>
        );
  const salesList = (
      <section>
        <div className="section-head">
          <h2>Sales</h2>
          {chosen && <button type="button" className="quiet" onClick={() => setChosen(null)}>Show summary</button>}
        </div>
        {report?.sales.length ? (
          <ul className="rows">
            {report.sales.map((s) => (
              <li key={s.id}>
                <button type="button" aria-current={chosen?.id === s.id ? 'true' : undefined} data-cancelled={s.cancelledAt ? '' : undefined} onClick={() => setChosen(s)}>
                  <span><strong>{saleNumber(s.number)}</strong><small>{s.lines.map((l) => l.name).join(', ')}</small></span>
                  <span>{s.cancelledAt ? 'Cancelled' : new Date(s.soldAt).toLocaleString('en-GB', from === to ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                  <span>{money(s.total, s.currency)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : report && <p className="hint">No sales in this time.</p>}
        {report && report.sales.length === 500 && <p className="hint">Showing the latest 500. The totals above count every sale.</p>}
        {cancelSale}
      </section>
  );
  const keeping = (
      <section>
        <h2>Your records</h2>
        <p>Everything is kept on this device, with a backup made each day you sell. Save a copy somewhere else now and then, such as a USB drive.</p>
        <div className="actions">
          <button type="button" className="secondary" disabled={working || !report?.sales.length} onClick={() => void attempt(async () => {
            // The list above stops at 500 sales. The file has them all.
            const all = await shop.records({ table: 'sales', from, to, sort: 'number', down: true });
            if (await saveFile(`sales-${from}-to-${to}`, 'csv', salesTable(all.rows as Sale[]))) setNote('Spreadsheet saved.');
          })}>Save as spreadsheet</button>
          <button type="button" className="secondary" disabled={working} onClick={() => void attempt(async () => {
            if (await saveFile(`print-studio-backup-${isoDay(new Date())}`, 'json', await shop.backup())) setNote('Backup saved.');
          })}>Save a backup</button>
          <button type="button" className="secondary" disabled={working} onClick={() => restoring.current?.click()}>Restore a backup</button>
          <input ref={restoring} type="file" accept=".json,application/json" hidden onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            if (!(await confirm('Replace all products and sales on this device with this backup? What is here now is saved in the backups folder first.', { title: 'Restore a backup', okLabel: 'Replace', kind: 'warning' }))) return;
            await attempt(async () => {
              const r = await shop.restore(await file.text());
              setChosen(null);
              await Promise.all([loadProducts(), loadReport()]);
              setNote(`Restored ${r.products} products and ${r.sales} sales.`);
            });
          }} />
        </div>
        {!onAndroid && (
          <>
            <button type="button" className="quiet start" disabled={working} onClick={() => void attempt(async () => setAddress(await shop.openCopy()))}>Look inside with PostgreSQL tools</button>
            {address && (
              <div className="advice">
                <p>A copy of your records is open at this address until you close Print Studio. Use it in a tool such as pgAdmin or TablePlus. Changes there never touch your real records.</p>
                <input type="text" readOnly aria-label="Database address" value={address} onFocus={(e) => e.target.select()} />
              </div>
            )}
          </>
        )}
      </section>
  );

  /* ---------- Records ---------- */

  const records = (
    <Records
      query={query} setQuery={setQuery} currency={store.currency} categories={[...new Set((products ?? []).map((p) => p.category).filter(Boolean))].sort()}
      attempt={attempt} setNote={(text) => { setProblem(''); setNote(text); }}
      onChanged={async () => {
        // What was open elsewhere may have changed, and saving it would bring the old values back.
        if (draft?.id) setDraft(null);
        setChosen(null);
        setDone(null);
        await loadProducts();
      }}
      openLabel={(p) => { setDraft(draftOf(p)); setView('products'); setFromRecords(onAndroid); }}
      openReceipt={(s) => { setChosen(s); setView('sales'); setFromRecords(onAndroid); }}
    />
  );

  /* ---------- The paper on the right ---------- */

  const selected = products?.find((p) => p.id === draft?.id);
  function render() {
    if (!products) throw new LayoutError(problem || 'Opening your shop records…');
    if (view === 'sell') {
      if (done) return renderReceipt(receiptOf(done, store), look);
      if (!filled.length) throw new LayoutError('Pick a product to start a sale.');
      return renderReceipt(cartReceipt, look);
    }
    if (view === 'products') {
      if (!draft?.name.trim()) throw new LayoutError('Pick a product to see its price label.');
      return renderLabel({ name: draft.name, price: draft.price, currency: store.currency, note: '', code: draft.code, codeType: draft.code.trim() ? 'barcode' : 'none', height: 0 }, look);
    }
    if (view === 'records') throw new LayoutError('');
    if (chosen) return renderReceipt(receiptOf(chosen, store), look);
    if (!report) throw new LayoutError('Adding up your sales…');
    return renderSummary(`${PERIODS[period]}, ${span}`, report, store.store, look);
  }

  const unfinished = view === 'sell' && !done && filled.length > 0;
  const views = <Choice label="Show" value={view} options={[['sell', 'Sell'], ['products', 'Products'], ['sales', 'Sales'], ['records', 'Records']]} onChange={(v) => { setFind(''); setProblem(''); setNote(''); setView(v); }} />;
  const message = (problem || note) && <p className={problem ? 'problem' : 'good'} role={problem ? 'alert' : 'status'}>{problem || note}</p>;
  return {
    shop: {
      view, views, message, shelf, basket, payment, clear, editor, addProduct, productList, figures, salesList, cancelSale, keeping, records, working,
      ready: !!products, addItem, started: cart.items.length > 0,
      // Three of one thing are three items, but 1.5 kg of rice is one.
      count: filled.reduce((n, i) => n + (Number.isInteger(Number(i.quantity)) ? Number(i.quantity) : 1), 0), total: total === null ? null : money(total), finish, done, newSale: () => { setDone(null); setNote(''); },
      draft, chosen, close: () => { setDraft(null); setChosen(null); leave(); },
    },
    heatKind: 'text',
    wide: view === 'records',
    render,
    noun: view === 'products' ? 'price label' : view === 'sales' && !chosen ? 'summary' : 'receipt',
    action: unfinished ? 'Finish sale and print' : undefined,
    beforePrint: unfinished
      ? async () => {
          const sale = await finish();
          return sale && renderReceipt(receiptOf(sale, store), look);
        }
      : undefined,
    key: JSON.stringify([view, cart, done, draft, selected, chosen, report, period, !!products, problem, store]) + lookKey,
    sections: [{ name: 'Shop', form: (
      <>
        {views}
        {message}
        {{
          sell: <>{shelf}{basket}{payment}</>,
          products: <>{editor || addProduct}{productList}</>,
          sales: <>{figures}{salesList}{keeping}</>,
          records,
        }[view]}
      </>
    ) }],
  } satisfies Page & { shop: object };
}
export type ShopPage = ReturnType<typeof useShopPage>;
