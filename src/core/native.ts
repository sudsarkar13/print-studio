/** What the Rust app provides. In a plain browser `inApp` is false and none of this is used. */
import { onBackButtonPress } from '@tauri-apps/api/app';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { documentDir, join } from '@tauri-apps/api/path';
import { save } from '@tauri-apps/plugin-dialog';
import { writeFile, writeTextFile } from '@tauri-apps/plugin-fs';
import type { PrintJob, PrinterState } from './printer';

export const inApp = isTauri();

/** A value kept in Rust and mirrored here, for useSyncExternalStore. */
function mirror<T>(event: string, command: string, initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  const set = (next: T) => {
    value = next;
    listeners.forEach((l) => l());
  };
  if (inApp) {
    void (async () => {
      let heard = false;
      await listen<T>(event, (e) => {
        heard = true;
        set(e.payload);
      });
      const now = await invoke<T>(command);
      if (!heard) set(now);
    })();
  }
  return {
    getState: () => value,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export interface FoundPrinter {
  id: string;
  name: string;
}
const PRINTER_KEY = 'printer';

const toBase64 = (bytes: Uint8Array) => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};

/** The printer as the Rust app runs it. Same shape as the browser's Printer. */
export class NativePrinter {
  private readonly state = mirror<PrinterState>('printer', 'printer_state', {
    phase: 'disconnected', name: null, status: null, progress: 0, error: null, notice: null,
  });
  private chosen = false;
  getState = this.state.getState;
  subscribe = this.state.subscribe;

  constructor() {
    try {
      const last = JSON.parse(localStorage.getItem(PRINTER_KEY) ?? 'null') as FoundPrinter | null;
      if (last?.id && inApp) {
        this.chosen = true;
        void invoke('printer_remember', { ...last });
      }
    } catch {
      // An unreadable memory of the last printer only means choosing it again.
    }
  }
  get canPrint() {
    return this.chosen;
  }
  find = () => invoke<FoundPrinter[]>('printer_find');
  async connect(printer: FoundPrinter) {
    await invoke('printer_connect', { ...printer });
    this.chosen = true;
    localStorage.setItem(PRINTER_KEY, JSON.stringify(printer));
  }
  async disconnect() {
    this.chosen = false;
    localStorage.removeItem(PRINTER_KEY);
    await invoke('printer_forget');
  }
  cancel() {
    void invoke('printer_cancel');
  }
  /** The Rust side keeps the battery and paper display current by itself. */
  async refreshStatus() {}
  async print({ bitmap, copies, heat, feedMm, backMm }: PrintJob) {
    return invoke('printer_print', { job: { rows: toBase64(bitmap.data), copies, heat, feedMm, backMm } }).then(() => true, () => false);
  }
}

/* ---------- Updates ---------- */

export interface UpdateState {
  phase: 'off' | 'idle' | 'checking' | 'current' | 'downloading' | 'available' | 'ready' | 'installing' | 'failed';
  current: string;
  version: string | null;
  notes: string | null;
  progress: number | null;
  error: string | null;
  /** Whether the phone lets the app update itself. Always true on a computer. */
  allowed: boolean;
  /** Whether it may do so without asking each time. Some phones insist on asking. */
  quiet: boolean;
}
export const updates = {
  ...mirror<UpdateState>('updates', 'updates_state', { phase: 'off', current: '', version: null, notes: null, progress: null, error: null, allowed: true, quiet: true }),
  check: () => invoke('updates_check'),
  /** Installs a downloaded version, or downloads one that is only available. */
  install: () => invoke('updates_install'),
  allow: () => invoke('updates_allow'),
};
export const onAndroid = /Android/.test(navigator.userAgent);

/** Makes Android's Back button do nothing until the returned function is called. */
export function holdBack(): () => void {
  if (!inApp || !onAndroid) return () => {};
  const listening = onBackButtonPress(() => {});
  return () => void listening.then((l) => l.unregister());
}

/* ---------- Files ---------- */

/** Asks where to save, then writes. False when the person changed their mind. */
export async function saveFile(name: string, kind: string, data: Blob | string): Promise<boolean> {
  if (!inApp) {
    const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type: 'text/plain' }) : data);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${name}.${kind}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }
  const file = `${name}.${kind}`;
  // Without a folder the list opens inside the shop's database, because that is where the app is working.
  const start = onAndroid ? file : await documentDir().then((folder) => join(folder, file), () => file);
  const path = await save({ defaultPath: start, filters: [{ name: kind.toUpperCase(), extensions: [kind] }] });
  if (!path) return false;
  if (typeof data === 'string') await writeTextFile(path, data);
  else await writeFile(path, new Uint8Array(await data.arrayBuffer()));
  return true;
}

/* ---------- Pictures the page is not given on Linux ---------- */

interface GivenPicture {
  name: string;
  data: string;
}
const toFile = (given: GivenPicture | null) => given && new File([Uint8Array.from(atob(given.data), (c) => c.charCodeAt(0))], given.name);

export const copiedFile = async () => (inApp ? toFile(await invoke<GivenPicture | null>('copied_picture')) : null);

/** Tells of a drop, with null when it held no picture. */
export function onDroppedFile(take: (file: File | null) => void): () => void {
  if (!inApp) return () => {};
  const listening = listen<GivenPicture | null>('dropped', (e) => take(toFile(e.payload)));
  return () => void listening.then((stop) => stop());
}
