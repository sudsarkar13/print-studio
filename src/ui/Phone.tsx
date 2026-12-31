import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { holdBack } from '../core/native';
import { HEAT_LEVELS } from '../core/protocol';
import { LayoutError } from '../print/sheet';
import { Icon } from './icons';
import type { Page, Section } from './pages';
import { Battery, Paper, usePrinting, type Printing, type PrintingProps } from './printing';
import type { ShopPage } from './shop';

const DESIGNS = ['receipt', 'label', 'qr', 'picture', 'lineart', 'text'] as const;
const go = (place: string) => { location.hash = place; };

/** The three places at the bottom of every main screen. */
function BottomBar({ tab }: { tab: string }) {
  const places = [['shop', 'Shop', 'shop'], ['create', 'Create', 'create'], ['setup', 'Printer', 'printer']] as const;
  return (
    <nav className="bottom" aria-label="Main">
      {places.map(([to, name, icon]) => (
        <a key={to} href={`#${to}`} aria-current={to === tab ? 'page' : undefined}>
          <span><Icon name={to === tab ? `${icon}On` : icon} /></span>{name}
        </a>
      ))}
    </nav>
  );
}

const Bar = ({ title, back, children }: { title: string; back?: boolean; children?: ReactNode }) => (
  <header className="bar">
    {back && <button type="button" className="back" aria-label="Back" onClick={() => history.back()}><Icon name="back" /></button>}
    <h1>{title}</h1>
    {children}
  </header>
);

function Chips({ names, value, onChange }: { names: string[]; value: string; onChange: (name: string) => void }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Newer browsers return a promise here, which must not reach React as the clean-up.
    void row.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [value]);
  return (
    <div className="chips" role="group" aria-label="Part of the page" ref={row}>
      {names.map((n) => <button type="button" key={n} aria-pressed={n === value} onClick={() => onChange(n)}>{n}</button>)}
    </div>
  );
}

/** What needs saying about the printer, wherever printing starts. */
const Trouble = ({ p }: { p: Printing }) => (
  <>
    {p.problem && <p className="problem" role="alert">{p.problem}</p>}
    {p.choices.length > 0 && (
      <div className="choices" role="group" aria-label="Printers found">
        <p>Which one is your printer?</p>
        {p.choices.map((c) => <button type="button" key={c.id} onClick={() => void p.connectTo(c)}>{c.name}</button>)}
      </div>
    )}
  </>
);

const PrintButton = ({ p, page }: { p: Printing; page: Page }) => {
  const connecting = p.state.phase === 'connecting';
  // The number is set on another screen, so it must never be a surprise.
  const action = (page.action ?? `Print ${p.noun}`) + (p.copies > 1 ? `, ${p.copies} copies` : '');
  return p.printer.canPrint
    ? <button type="button" className="main" disabled={!p.bitmap || connecting} onClick={() => void p.print()}>{action}</button>
    : <button type="button" className="main" disabled={p.looking || connecting} onClick={() => void p.connect('paired')}>{p.looking ? 'Looking…' : connecting ? 'Connecting…' : 'Connect printer'}</button>;
};

/** The printer at the bottom of a page, with the paper standing out of it. */
function Dock({ p, page, preview, whole }: { p: Printing; page: Page; /** Where the whole paper is shown. Without it there is only the printer. */ preview?: string; /** Shrinks the print to show all of it, instead of its last lines. */ whole?: boolean }) {
  const PEEK = 112;
  return (
    <div className="dock">
      {preview && (p.bitmap ? (
        <a className="peek" href={`#${preview}`} aria-label="See the whole print">
          <div className="peek-paper" style={{ width: whole ? Math.min(236, Math.max(64, (PEEK * p.bitmap.width) / p.bitmap.height)) : 236 }}>
            <Paper bitmap={p.bitmap} noun={p.noun} feedMm={0} />
          </div>
          <span><Icon name="up" />See it all</span>
        </a>
      ) : p.missing && <p className="peek-missing">{p.missing}</p>)}
      <div className="printer">
        <div className="slot" />
        <Trouble p={p} />
        <div className="dock-row">
          <p role="status"><strong>{p.state.name ?? 'Printer'}</strong><span>{p.state.notice ?? p.statusText}</span>{p.size && <span>{p.size}</span>}</p>
          <PrintButton p={p} page={page} />
        </div>
      </div>
    </div>
  );
}

/** The whole print, with the heat and copies. Also what shows while it prints. */
function Preview({ p, page, settings, setSettings, children }: { p: Printing; page: Page; settings: PrintingProps['settings']; setSettings: PrintingProps['setSettings']; children?: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (p.busy) scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [p.busy]);
  const { state, copies } = p;
  return (
    <>
      <div className="paper-view" ref={scroller} tabIndex={0} role="region" aria-label="Print preview">
        {p.bitmap
          ? <div className="paper-path"><Paper bitmap={p.bitmap} noun={p.noun} feedMm={settings.feedMm} left={p.busy ? 1 - state.progress : 0} /></div>
          : <p className="no-paper">{p.missing}</p>}
      </div>
      <div className="printer">
        <div className="slot" />
        <div className="printer-status">
          <p role="status"><strong>{state.name ?? 'Printer'}</strong><span>{state.notice ?? p.statusText}</span></p>
          <p className="length">{p.size}</p>
        </div>
        <Trouble p={p} />
        {p.busy ? (
          <>
            <progress value={state.phase === 'finishing' ? 1 : state.progress} aria-label="Print progress" />
            <button type="button" className="main" disabled={state.phase === 'finishing'} onClick={() => p.printer.cancel()}>Stop printing</button>
          </>
        ) : (
          <>
            <div className="controls">
              {page.heatSteps ? <p className="control">This test prints all {HEAT_LEVELS} heat levels. Set yours under Heat.</p> : (
                <label className="control heat">
                  {`${p.heatName}: ${settings[p.heatKey]} of ${HEAT_LEVELS}`}
                  <input type="range" min={1} max={HEAT_LEVELS} value={settings[p.heatKey]} onChange={(e) => setSettings({ [p.heatKey]: Number(e.target.value) })} />
                </label>
              )}
              <div className="control" role="group" aria-label="Copies">
                Copies
                <div className="step">
                  <button type="button" aria-label="Fewer copies" disabled={copies <= 1} onClick={() => p.setCopies(copies - 1)}>−</button>
                  <output>{copies}</output>
                  <button type="button" aria-label="More copies" disabled={copies >= 20} onClick={() => p.setCopies(copies + 1)}>+</button>
                </div>
              </div>
            </div>
            <PrintButton p={p} page={page} />
            {children}
          </>
        )}
      </div>
    </>
  );
}

/** The printer itself: which one, how it is, and a way to change it. */
const Connection = ({ p }: { p: Printing }) => (
  <section>
    <h2>{p.state.name ?? 'Your printer'}</h2>
    <p>{p.state.notice ?? p.statusText}</p>
    {p.state.status && p.state.phase !== 'disconnected' && <Battery status={p.state.status} />}
    {p.printer.canPrint
      ? <button type="button" className="secondary" disabled={p.busy} onClick={p.forget}>Use a different printer</button>
      : <p className="hint">Switch the printer on, keep it nearby, and close the iPrint app. Then tap Connect printer. The first time, Android asks to allow Bluetooth.</p>}
  </section>
);

/** One design on the Create screen, as it would print now. */
function Design({ to, name, page }: { to: (typeof DESIGNS)[number]; name: string; page: Page }) {
  const bitmap = useMemo(() => {
    try {
      return page.render();
    } catch (error) {
      if (error instanceof LayoutError) return null;
      throw error;
    }
  }, [page.key]);
  return (
    <a className="design" href={`#${to}`}>
      <div>{bitmap ? <Paper bitmap={bitmap} noun={name} feedMm={0} /> : <Icon name={to} />}</div>
      <strong>{name}</strong>
    </a>
  );
}

/** Which part of each page was open last. */
const lastPart = new Map<string, string>();
function Parts({ tab, sections, children }: { tab: string; sections: Section[]; children: (part: string) => ReactNode }) {
  const [, redraw] = useState(0);
  const part = sections.find((s) => s.name === lastPart.get(tab)) ?? sections[0];
  return (
    <>
      <Chips names={sections.map((s) => s.name)} value={part.name} onChange={(n) => { lastPart.set(tab, n); redraw((x) => x + 1); }} />
      <main key={`${tab} ${part.name}`}>{part.form}</main>
      {children(part.name)}
    </>
  );
}

/** Whether the keyboard is open. Then only the form and the main button fit. */
function useTyping() {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const check = () => {
      const box = document.activeElement;
      const text = box instanceof HTMLTextAreaElement || (box instanceof HTMLInputElement && !['radio', 'checkbox', 'range', 'file'].includes(box.type));
      setTyping(text && innerHeight < screen.height * 0.7);
    };
    addEventListener('resize', check);
    addEventListener('focusin', check);
    addEventListener('focusout', check);
    return () => {
      removeEventListener('resize', check);
      removeEventListener('focusin', check);
      removeEventListener('focusout', check);
    };
  }, []);
  useEffect(() => {
    if (typing) void document.activeElement?.scrollIntoView({ block: 'center' });
  }, [typing]);
  return typing;
}

type Pages = Record<(typeof DESIGNS)[number] | 'setup', Page> & { shop: ShopPage };

/** The same pages as on a computer, laid out for one hand and a small screen. */
export function Phone({ tab, place, pages, names, notice, ...rest }: Omit<PrintingProps, 'page' | 'noun' | 'tab'> & {
  tab: keyof Pages | 'create'; place: string; pages: Pages; names: Record<string, readonly [string, string]>; notice: ReactNode;
}) {
  const { settings, setSettings } = rest;
  const current = tab === 'create' ? 'receipt' : tab;
  const page: Page = pages[current];
  const p = usePrinting({ ...rest, tab: `${tab}/${place}`, page, noun: names[current][1] });
  const s = pages.shop.shop;
  const typing = useTyping();

  // Opening a product or a sale is a step forward, so the phone's Back button closes it.
  useEffect(() => {
    if (tab !== 'shop' || place === 'preview') return;
    if (s.view === 'products' && s.draft && place !== 'product') go('shop/product');
    else if (s.view === 'sales' && s.chosen && place !== 'receipt') go('shop/receipt');
    else if ((place === 'product' && !s.draft) || (place === 'receipt' && !s.chosen)) history.back();
  }, [s.view, !!s.draft, s.chosen?.id]);
  useEffect(() => {
    if (tab === 'shop' && !place && (s.draft || s.chosen)) s.close();
  }, [tab, place]);
  // Several copies are for the thing they were chosen for, never for the next customer.
  const shopFront = tab === 'shop' && !place;
  useEffect(() => p.setCopies(1), [tab, p.noun, shopFront]);
  // Leaving in the middle of a print would hide whether it worked.
  useEffect(() => (p.busy ? holdBack() : undefined), [p.busy]);

  const dock = (preview?: string, whole?: boolean) => <Dock p={p} page={page} preview={preview} whole={whole} />;
  const saving = <button type="button" className="quiet" disabled={!p.bitmap} onClick={p.saveImage}>Save as image</button>;
  const whole = (children?: ReactNode) => <Preview p={p} page={page} settings={settings} setSettings={setSettings}>{children}</Preview>;
  const say = s.message && <div className="say">{s.message}</div>;

  /** The tab's main screen. It stays as it was left while another is over it. */
  let main: ReactNode;
  if (tab === 'create') {
    main = <><Bar title="Create" />{notice}<main className="designs">{DESIGNS.map((d) => <Design key={d} to={d} name={names[d][0]} page={pages[d]} />)}</main><BottomBar tab={tab} /></>;
  } else if (tab === 'setup') {
    const sections = [{ name: 'Printer', form: <Connection p={p} /> }, ...page.sections];
    main = <><Bar title="Printer" />{notice}<Parts tab={tab} sections={sections}>{(part) => dock(part === 'Test' ? 'setup/preview' : undefined)}</Parts><BottomBar tab={tab} /></>;
  } else if (tab !== 'shop') {
    main = <><Bar title={names[tab][0]} back /><Parts tab={tab} sections={page.sections}>{() => dock(`${tab}/preview`, tab !== 'receipt' && tab !== 'text')}</Parts></>;
  } else {
    const unlisted = <button type="button" className="secondary" onClick={() => { s.addItem(); go('shop/sale'); }}>Add another item</button>;
    main = (
      <>
        <Bar title="Shop" />
        {notice}
        <main className="shop" key={s.view}>
          {s.views}
          {!s.ready && !s.message && s.view !== 'records' && <p role="status">{p.missing}</p>}
          {{ sell: s.ready && <>{s.shelf}{unlisted}</>, products: s.ready && <>{s.addProduct}{s.productList}</>, sales: <>{s.figures}{s.salesList}{s.keeping}</>, records: s.records }[s.view]}
        </main>
        {say}
        {s.view === 'sell' && s.started && (
          <div className="dock">
            <div className="printer">
              <div className="slot" />
              <div className="dock-row">
                <p><strong>{s.total ?? 'Check the sale'}</strong><span>{s.count === 1 ? '1 item' : `${s.count} items`}</span></p>
                <button type="button" className="main" onClick={() => go('shop/sale')}>Review sale</button>
              </div>
            </div>
          </div>
        )}
        {s.view === 'sales' && dock('shop/preview')}
        <BottomBar tab={tab} />
      </>
    );
  }

  /** The screen over it, if any, and whether it is all paper. */
  let over: ReactNode = null;
  let paper = true;
  const back = () => history.go(place === 'preview' ? -2 : -1);
  if (p.busy) over = <><Bar title="Printing" />{whole()}</>;
  else if (tab === 'shop' && s.view === 'sell' && s.done && place) {
    over = <><Bar title="Sale finished" back>{saving}</Bar>{whole(<>{s.message}<button type="button" className="second" onClick={() => { s.newSale(); back(); }}>New sale</button></>)}</>;
  } else if (place === 'preview') over = <><Bar title="Preview" back>{saving}</Bar>{whole()}{tab === 'shop' && say}</>;
  else if (tab === 'shop' && place === 'receipt' && s.chosen) over = <><Bar title="Receipt" back>{saving}</Bar>{whole(<>{s.message}{s.cancelSale}</>)}</>;
  else if (tab === 'shop' && place === 'product' && s.draft) {
    paper = false;
    over = <><Bar title={s.draft.id ? 'Change product' : 'New product'} back /><main className="titled">{s.editor}</main>{say}{s.draft.name.trim() && dock('shop/preview', true)}</>;
  } else if (tab === 'shop' && place === 'sale') {
    paper = false;
    over = (
      <>
        <Bar title="This sale" back>{s.clear}</Bar>
        <main className="sale">{s.basket}{s.payment}</main>
        {say}
        {s.count > 0 && (
          <div className="dock paying">
            <div className="printer">
              <div className="slot" />
              <Trouble p={p} />
              {p.missing && <p className="problem">{p.missing}</p>}
              <p className="to-pay">{s.total ? <><span>To pay</span> <strong>{s.total}</strong></> : 'Check the sale'}</p>
              <PrintButton p={p} page={page} />
              <div className="more">
                <button type="button" className="second" disabled={s.working || s.total === null} onClick={() => void s.finish()}>Finish without printing</button>
                <button type="button" className="second" disabled={!p.bitmap} onClick={() => go('shop/preview')}>See receipt</button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="phone" data-typing={typing || undefined}>
      <div className="layer" key={tab} hidden={!!over}>{main}</div>
      {over && <div className="layer" key={`${tab}/${place}`} data-paper={paper || undefined}>{over}</div>}
    </div>
  );
}
