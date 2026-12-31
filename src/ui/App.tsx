import { Fragment, useEffect, useState, useSyncExternalStore } from 'react';
import { NativePrinter, inApp, onAndroid, updates } from '../core/native';
import { Printer } from '../core/printer';
import { openLocal, openPaired, pairedPrinters, rememberedPort } from '../core/transport';
import { useStored } from './fields';
import { carriesFile } from './look';
import { useLabelPage, useLineArtPage, usePicturePage, useQrPage, useReceiptPage, useSetupPage, useTextPage, DEFAULT_SETTINGS, type Settings } from './pages';
import { Phone } from './Phone';
import { useShopPage } from './shop';
import { PRINTER_KEY } from './printing';
import { Stage } from './Stage';

const TABS = {
  shop: ['Shop', 'receipt'],
  receipt: ['Receipt', 'receipt'],
  label: ['Label', 'label'],
  qr: ['QR code', 'QR code'],
  picture: ['Picture', 'picture'],
  lineart: ['Line art', 'line art'],
  text: ['Text', 'text'],
  setup: ['Printer setup', 'test strip'],
} as const;
type Tab = keyof typeof TABS;
// Diagrams used to be a page of its own.
if (location.hash === '#diagrams') location.replace('#lineart');
// Products and sales need the app's database, so a plain browser does not offer them.
const SHOWN = (Object.keys(TABS) as Tab[]).filter((t) => inApp || t !== 'shop');
/** The page, then the screen inside it, which only a phone has: "shop/sale". */
const currentPlace = (): { tab: Tab | 'create'; place: string } => {
  const [tab, place = ''] = location.hash.slice(1).split('/');
  if (onAndroid && tab === 'create') return { tab, place: '' };
  return { tab: SHOWN.find((t) => t === tab) ?? (onAndroid && !inApp ? 'create' : SHOWN[0]), place };
};

const printer = inApp ? new NativePrinter() : new Printer();

/** Says that a new version is waiting. Quiet the rest of the time. */
function UpdateBar() {
  const u = useSyncExternalStore(updates.subscribe, updates.getState);
  const [problem, setProblem] = useState('');
  const [asked, setAsked] = useState(false);
  const fetching = u.phase === 'downloading' && asked;
  if (u.phase !== 'ready' && u.phase !== 'available' && !fetching) return null;
  const go = () => {
    setProblem('');
    setAsked(true);
    updates.install().catch((e) => setProblem(String(e)));
  };
  const says = fetching ? `Downloading version ${u.version}… ${Math.round((u.progress ?? 0) * 100)}%` : `Version ${u.version} is ${u.phase}.`;
  return (
    <div className="update" role="status">
      <p>{problem || says}</p>
      {!fetching && <button type="button" className="secondary" onClick={go}>{u.phase === 'available' ? 'Get it' : onAndroid ? 'Update now' : 'Restart to update'}</button>}
    </div>
  );
}

export function App() {
  const [{ tab, place }, setPlace] = useState(currentPlace);
  const [settings, setSettings] = useStored<Settings>('settings', DEFAULT_SETTINGS);
  const [, refresh] = useState(0);

  useEffect(() => {
    const change = () => setPlace(currentPlace());
    addEventListener('hashchange', change);
    if (printer instanceof Printer) void (async () => {
      const name = localStorage.getItem(PRINTER_KEY);
      if (name && (await pairedPrinters())?.includes(name)) printer.remember(() => openLocal(name), name);
      else {
        const port = await rememberedPort();
        if (port) printer.remember(() => openPaired(port));
      }
      refresh((n) => n + 1);
    })();
    return () => removeEventListener('hashchange', change);
  }, []);

  // A file dropped outside a picture box would otherwise open in place of the app.
  useEffect(() => {
    const stay = (e: DragEvent) => carriesFile(e) && e.preventDefault();
    addEventListener('dragover', stay);
    addEventListener('drop', stay);
    return () => {
      removeEventListener('dragover', stay);
      removeEventListener('drop', stay);
    };
  }, []);

  // Every page keeps its state while another is open.
  const receipt = useReceiptPage(settings);
  const pages = {
    shop: useShopPage(receipt.receipt, receipt.look, receipt.lookKey, tab === 'shop'),
    receipt,
    label: useLabelPage(settings),
    qr: useQrPage(settings),
    picture: usePicturePage(settings),
    lineart: useLineArtPage(settings),
    text: useTextPage(settings),
    setup: useSetupPage(settings, setSettings),
  };

  if (onAndroid || tab === 'create') {
    return <Phone tab={tab} place={place} pages={pages} names={TABS} notice={<UpdateBar />} settings={settings} setSettings={setSettings} printer={printer} />;
  }
  return (
    <div className="app" data-wide={pages[tab].wide || undefined}>
      <div className="editor">
        <header>
          <UpdateBar />
          <h1>Print Studio</h1>
          <nav aria-label="What to print">
            {SHOWN.map((t) => (
              <a key={t} href={`#${t}`} aria-current={t === tab ? 'page' : undefined}>{TABS[t][0]}</a>
            ))}
          </nav>
        </header>
        <main key={tab}>{pages[tab].sections.map((s) => <Fragment key={s.name}>{s.form}</Fragment>)}</main>
      </div>
      <Stage tab={tab} page={pages[tab]} noun={TABS[tab][1]} settings={settings} setSettings={setSettings} printer={printer} />
    </div>
  );
}
