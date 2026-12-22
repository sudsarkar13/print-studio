import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Bitmap } from '../core/bitmap';
import { NativePrinter, saveFile, type FoundPrinter } from '../core/native';
import { faultMessage, isChooserCancelled, type Printer } from '../core/printer';
import { BATTERY_BARS, HEAT_LEVELS, safeBackMm, type PrinterStatus } from '../core/protocol';
import {
  canUseBluetooth, canUsePaired, chooseBluetooth, choosePairedPort, openBluetooth, openLocal, openPaired, pairedPrinters,
} from '../core/transport';
import { LayoutError, PAPER_MM } from '../print/sheet';
import type { Page, Settings } from './pages';

const INK = [24, 28, 44];

function paint(canvas: HTMLCanvasElement, bitmap: Bitmap) {
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d')!;
  const pixels = ctx.createImageData(bitmap.width, bitmap.height);
  for (let y = 0, p = 0; y < bitmap.height; y++) {
    for (let x = 0; x < bitmap.width; x++, p += 4) {
      if (bitmap.get(x, y)) pixels.data.set([...INK, 255], p);
    }
  }
  ctx.putImageData(pixels, 0, 0);
}

function Battery({ status }: { status: PrinterStatus }) {
  const { batteryBars: bars, charging, lowBattery } = status;
  const level = bars === null ? (lowBattery ? 'low' : 'level not reported') : bars === BATTERY_BARS ? 'full' : `${bars} of ${BATTERY_BARS}`;
  return (
    <p className="battery" data-low={(lowBattery || (bars !== null && bars <= 1)) && !charging ? '' : undefined}>
      <svg viewBox="0 0 46 20" width="46" height="20" aria-hidden="true">
        <rect x="1" y="1" width="40" height="18" rx="4" fill="none" stroke="currentColor" strokeWidth="2" />
        <rect x="42" y="6" width="3" height="8" rx="1" fill="currentColor" />
        {Array.from({ length: bars ?? 0 }, (_, i) => <rect key={i} x={4 + i * 5.8} y="4" width="4.6" height="12" rx="1" fill="currentColor" />)}
      </svg>
      <span>Battery {level}{charging ? ', charging' : ''}</span>
    </p>
  );
}

const STATUS_EVERY_MS = 30000;
export const PRINTER_KEY = 'printer-name';
/** Millimetres fed out after the last print. Missing when it did not finish, so the paper's position is unknown. */
const FED_KEY = 'paper-fed';
const NOT_PAIRED = 'This computer is not paired with a printer. Switch the printer on, open your Bluetooth settings, and connect to SC03h. Then click Connect printer here.';
const NO_CHOICE = 'No printer was chosen. If no list appeared, this browser cannot show one. Click Connect printer instead, or open this page in Google Chrome.';

export function Stage({ tab, page, noun: usual, settings, setSettings, printer }: {
  tab: string; page: Page; noun: string; settings: Settings; setSettings: (change: Partial<Settings>) => void; printer: Printer | NativePrinter;
}) {
  const noun = page.noun ?? usual;
  const state = useSyncExternalStore(printer.subscribe, printer.getState);
  const [looking, setLooking] = useState(false);
  const [copies, setCopies] = useState(1);
  const [chooserError, setChooserError] = useState('');
  const [choices, setChoices] = useState<FoundPrinter[]>([]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const drawing = useMemo<{ bitmap?: Bitmap; problem?: string }>(() => {
    try {
      return { bitmap: page.render() };
    } catch (error) {
      if (error instanceof LayoutError) return { problem: error.message };
      throw error;
    }
    // page.key and the margins are everything the drawing depends on.
  }, [page.key, settings.marginLeft, settings.marginRight, noun]);

  useLayoutEffect(() => {
    if (drawing.bitmap && canvas.current) paint(canvas.current, drawing.bitmap);
  }, [drawing]);

  useEffect(() => {
    setChooserError('');
  }, [tab]);

  const busy = state.phase === 'sending' || state.phase === 'finishing';
  useEffect(() => {
    if (busy) scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [busy]);
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [busy]);

  useEffect(() => {
    if (state.phase !== 'ready') return;
    const timer = setInterval(() => void printer.refreshStatus(), STATUS_EVERY_MS);
    return () => clearInterval(timer);
  }, [state.phase, printer]);

  const heatKey = page.heatKind === 'text' ? 'heatText' : 'heatPicture';
  const heatName = page.heatKind === 'text' ? 'Text and line heat' : 'Picture heat';

  async function connectTo(found: FoundPrinter) {
    setChoices([]);
    // The state shows why when it does not work.
    if (printer instanceof NativePrinter) await printer.connect(found).catch(() => {});
    else if (await printer.connect(() => openLocal(found.name))) localStorage.setItem(PRINTER_KEY, found.name);
  }

  async function connect(how: 'paired' | 'bluetooth') {
    setChooserError('');
    setChoices([]);
    if (printer instanceof NativePrinter) {
      setLooking(true);
      try {
        const found = await printer.find();
        if (found.length === 1) await connectTo(found[0]);
        else if (found.length) setChoices(found);
        else setChooserError('No printer was found. Switch it on, keep it nearby, and close the iPrint app on your phone.');
      } catch (error) {
        setChooserError(String(error));
      } finally {
        setLooking(false);
      }
      return;
    }
    try {
      if (how === 'bluetooth') {
        const device = await chooseBluetooth();
        await printer.connect(() => openBluetooth(device));
        return;
      }
      const names = await pairedPrinters();
      if (names?.length) {
        const likely = names.filter((n) => /^SC03/i.test(n));
        if (likely.length === 1) await connectTo({ id: likely[0], name: likely[0] });
        else setChoices(names.map((name) => ({ id: name, name })));
      } else if (names === null && canUsePaired()) {
        // Not served by our own server, so ask the browser for the paired printer instead.
        const port = await choosePairedPort();
        await printer.connect(() => openPaired(port));
      } else {
        setChooserError(NOT_PAIRED);
      }
    } catch (error) {
      // Browsers report "closed the list" and "cannot show a list" the same way, so always explain.
      setChooserError(isChooserCancelled(error) ? (how === 'paired' ? NOT_PAIRED : NO_CHOICE) : error instanceof Error ? error.message : String(error));
    }
  }

  async function print() {
    let bitmap: Bitmap | null;
    try {
      bitmap = page.beforePrint ? await page.beforePrint() : page.render();
      if (!bitmap) return; // The form says why.
    } catch {
      return; // The preview already shows why.
    }
    if (canvas.current) paint(canvas.current, bitmap);
    const heat = page.heatSteps?.() ?? [{ row: 0, kind: page.heatKind, level: settings[heatKey] }];
    setChooserError('');
    const { feedMm } = settings;
    const backMm = safeBackMm(settings.backMm, Number(localStorage.getItem(FED_KEY)));
    localStorage.removeItem(FED_KEY);
    if (await printer.print({ bitmap, copies, heat, feedMm, backMm })) localStorage.setItem(FED_KEY, String(feedMm));
  }

  function saveImage() {
    if (!drawing.bitmap) return;
    const out = document.createElement('canvas');
    out.width = drawing.bitmap.width;
    out.height = drawing.bitmap.height;
    const ctx = out.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(canvas.current!, 0, 0);
    out.toBlob((blob) => blob && void saveFile(noun.replace(/\W+/g, '-'), 'png', blob).catch((e) => setChooserError(`The picture could not be saved: ${e}`)), 'image/png');
  }

  const lengthMm = drawing.bitmap ? Math.round(drawing.bitmap.height / 8 + settings.feedMm) : 0;
  const problem = state.error ?? (chooserError || (state.status && state.phase === 'ready' ? faultMessage(state.status) : null));
  const statusText = {
    disconnected: printer.canPrint ? 'Connects when you print' : 'No printer connected',
    connecting: 'Connecting, this can take 10 seconds…',
    ready: 'Ready',
    sending: `Printing, ${Math.round(state.progress * 100)}%`,
    finishing: 'Finishing…',
  }[state.phase];

  return (
    <div className="stage">
      <div className="paper-view" ref={scroller} tabIndex={0} role="region" aria-label="Print preview">
        {drawing.bitmap ? (
          <div className="paper-path">
            <div className="paper" style={busy ? { transform: `translateY(${(1 - state.progress) * 100}%)` } : undefined}>
              <canvas ref={canvas} role="img" aria-label={`Preview of the ${noun}`} />
              <div style={{ height: settings.feedMm * 8 }} />
            </div>
          </div>
        ) : (
          <p className="no-paper">{drawing.problem}</p>
        )}
      </div>

      <div className="printer">
        <div className="slot" />
        <div className="printer-status">
          <p role="status">
            <strong>{state.name ?? 'Printer'}</strong>
            <span>{state.notice ?? statusText}</span>
          </p>
          <p className="length">{drawing.bitmap ? `${PAPER_MM} × ${lengthMm} mm` : ''}</p>
        </div>
        {state.status && state.phase !== 'disconnected' && <Battery status={state.status} />}
        {problem && <p className="problem" role="alert">{problem}</p>}
        {choices.length > 0 && (
          <div className="choices" role="group" aria-label="Paired devices">
            <p>Which one is your printer?</p>
            {choices.map((c) => <button type="button" key={c.id} onClick={() => void connectTo(c)}>{c.name}</button>)}
          </div>
        )}
        {busy && <progress value={state.phase === 'finishing' ? 1 : state.progress} aria-label="Print progress" />}

        <div className="controls">
          <label className="control heat">
            {page.heatSteps ? 'Heat: all levels' : `${heatName}: ${settings[heatKey]} of ${HEAT_LEVELS}`}
            <input type="range" min={1} max={HEAT_LEVELS} value={settings[heatKey]} disabled={busy || !!page.heatSteps} onChange={(e) => setSettings({ [heatKey]: Number(e.target.value) })} />
          </label>
          <label className="control">
            Copies
            <input type="number" min={1} max={20} value={copies} disabled={busy} onChange={(e) => setCopies(Math.min(20, Math.max(1, Math.round(Number(e.target.value)) || 1)))} />
          </label>
          {busy ? (
            <button type="button" className="main" disabled={state.phase === 'finishing'} onClick={() => printer.cancel()}>Stop printing</button>
          ) : printer.canPrint ? (
            <button type="button" className="main" disabled={!drawing.bitmap || state.phase === 'connecting'} onClick={() => void print()}>{page.action ?? `Print ${noun}`}</button>
          ) : (
            <button type="button" className="main" disabled={looking || state.phase === 'connecting'} onClick={() => connect('paired')}>{looking ? 'Looking for printers…' : state.phase === 'connecting' ? 'Connecting…' : 'Connect printer'}</button>
          )}
        </div>

        <div className="links">
          <button type="button" onClick={saveImage} disabled={!drawing.bitmap}>Save as image</button>
          {printer.canPrint ? (
            <button type="button" disabled={busy} onClick={() => { localStorage.removeItem(PRINTER_KEY); void printer.disconnect(); }}>Use a different printer</button>
          ) : (
            !(printer instanceof NativePrinter) && canUseBluetooth() && <button type="button" disabled={state.phase === 'connecting'} onClick={() => connect('bluetooth')}>Connect without pairing (Chrome only)</button>
          )}
        </div>
      </div>
    </div>
  );
}
