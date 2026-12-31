import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Bitmap } from '../core/bitmap';
import { NativePrinter, saveFile, type FoundPrinter } from '../core/native';
import { faultMessage, isChooserCancelled, type Printer } from '../core/printer';
import { BATTERY_BARS, pullBackMm, type PrinterStatus } from '../core/protocol';
import { canUsePaired, chooseBluetooth, choosePairedPort, openBluetooth, openLocal, openPaired, pairedPrinters } from '../core/transport';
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

/** The page as it will come out, with the blank paper fed after it. */
export function Paper({ bitmap, noun, feedMm, left = 0 }: { bitmap: Bitmap; noun: string; feedMm: number; /** How much is still inside the printer, 0 to 1. */ left?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => paint(canvas.current!, bitmap), [bitmap]);
  return (
    <div className="paper" style={left ? { transform: `translateY(${left * 100}%)` } : undefined}>
      <canvas ref={canvas} role="img" aria-label={`Preview of the ${noun}`} />
      <div style={{ height: feedMm * 8 }} />
    </div>
  );
}

export function Battery({ status }: { status: PrinterStatus }) {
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

export interface PrintingProps {
  tab: string;
  page: Page;
  noun: string;
  settings: Settings;
  setSettings: (change: Partial<Settings>) => void;
  printer: Printer | NativePrinter;
}

/** Everything about previewing and printing a page except how it is laid out, so a phone and a computer print the same way. */
export function usePrinting({ tab, page, noun: usual, settings, printer }: Omit<PrintingProps, 'setSettings'>) {
  const noun = page.noun ?? usual;
  const state = useSyncExternalStore(printer.subscribe, printer.getState);
  const [looking, setLooking] = useState(false);
  const [copies, setCopies] = useState(1);
  const [chooserError, setChooserError] = useState('');
  const [choices, setChoices] = useState<FoundPrinter[]>([]);
  /** What was sent, when it can differ from the preview: a receipt prints the time it was printed. */
  const [sent, setSent] = useState<{ drawing: object; bitmap: Bitmap } | null>(null);

  const drawing = useMemo<{ bitmap?: Bitmap; problem?: string }>(() => {
    try {
      return { bitmap: page.render() };
    } catch (error) {
      if (error instanceof LayoutError) return { problem: error.message };
      throw error;
    }
    // page.key and the margins are everything the drawing depends on.
  }, [page.key, settings.marginLeft, settings.marginRight, noun]);

  useEffect(() => {
    setChooserError('');
  }, [tab]);

  const busy = state.phase === 'sending' || state.phase === 'finishing';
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
    setSent({ drawing, bitmap });
    const heat = page.heatSteps?.() ?? [{ row: 0, kind: page.heatKind, level: settings[heatKey] }];
    setChooserError('');
    const { feedMm } = settings;
    const backMm = pullBackMm(settings, Number(localStorage.getItem(FED_KEY)));
    localStorage.removeItem(FED_KEY);
    if (await printer.print({ bitmap, copies, heat, feedMm, backMm })) localStorage.setItem(FED_KEY, String(feedMm));
  }

  const shown = sent?.drawing === drawing ? sent.bitmap : drawing.bitmap;
  function saveImage() {
    if (!shown) return;
    const out = document.createElement('canvas');
    out.width = shown.width;
    out.height = shown.height;
    const ctx = out.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, out.width, out.height);
    const ink = document.createElement('canvas');
    paint(ink, shown!);
    ctx.drawImage(ink, 0, 0);
    out.toBlob((blob) => blob && void saveFile(noun.replace(/\W+/g, '-'), 'png', blob).catch((e) => setChooserError(`The picture could not be saved: ${e}`)), 'image/png');
  }

  const size = shown ? `${PAPER_MM} × ${Math.round(shown.height / 8 + settings.feedMm)} mm` : '';
  function forget() {
    localStorage.removeItem(PRINTER_KEY);
    void printer.disconnect();
  }
  const problem = state.error ?? (chooserError || (state.status && state.phase === 'ready' ? faultMessage(state.status) : null));
  const statusText = {
    disconnected: printer.canPrint ? 'Connects when you print' : 'No printer connected',
    connecting: 'Connecting, this can take 10 seconds…',
    ready: 'Ready',
    sending: `Printing, ${Math.round(state.progress * 100)}%`,
    finishing: 'Finishing…',
  }[state.phase];

  return {
    noun, state, busy, looking, copies, setCopies, choices, connect, connectTo, print, saveImage, forget, problem, statusText, size,
    bitmap: shown, missing: drawing.problem, heatKey, heatName, printer,
  } as const;
}
export type Printing = ReturnType<typeof usePrinting>;
