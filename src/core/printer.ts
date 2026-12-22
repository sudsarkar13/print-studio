import type { Bitmap } from './bitmap';
import { delay } from './delay';
import {
  MAX_ROWS, MessageParser, backFrames, feedFrames, heatedRows, packFrames, stateQuery,
  type HeatStep, type PrinterStatus,
} from './protocol';
import type { Transport } from './transport';

export type Phase = 'disconnected' | 'connecting' | 'ready' | 'sending' | 'finishing';

export interface PrinterState {
  phase: Phase;
  name: string | null;
  status: PrinterStatus | null;
  /** 0..1 while a job is being sent */
  progress: number;
  error: string | null;
  /** What the last job did, so the page can say so. */
  notice: string | null;
}

export interface PrintJob {
  bitmap: Bitmap;
  copies: number;
  /** The first step must start at row 0. */
  heat: HeatStep[];
  feedMm: number;
  /** Pulled back before the first row, to use the blank paper left by the last print. */
  backMm: number;
}

export interface Timing {
  chunkMs: number;
  /** Longer rest after each `restEveryBytes`, so the printer's small buffer can drain. */
  restMs: number;
  restEveryBytes: number;
  settleMs: number;
  pollMs: number;
  statusTimeoutMs: number;
  flowTimeoutMs: number;
  writeTimeoutMs: number;
  finishTimeoutMs: number;
  /** Status queries to send before deciding the printer is not there. */
  connectTries: number;
}

const DEFAULT_TIMING: Timing = {
  chunkMs: 25, restMs: 250, restEveryBytes: 4096, settleMs: 2000, pollMs: 1000,
  statusTimeoutMs: 3000, flowTimeoutMs: 20000, writeTimeoutMs: 10000, finishTimeoutMs: 60000,
  connectTries: 4,
};

const NO_ANSWER =
  'The printer is not answering. Check that its light is on and the iPrint app on your phone is closed. If they are, turn this computer\'s Bluetooth off and on, then try again.';

export function faultMessage(s: PrinterStatus): string | null {
  if (s.lidOpen) return 'The printer lid is open. Close it, then print again.';
  if (s.paperOut) return 'The printer is out of paper. Load a roll, then print again.';
  if (s.overheated) return 'The printer is too hot. Let it cool for a few minutes, then print again.';
  if (s.lowBattery && !s.charging) return 'The printer battery is low. Plug it in, then print again.';
  return null;
}

export class Printer {
  private state: PrinterState = {
    phase: 'disconnected', name: null, status: null, progress: 0, error: null, notice: null,
  };
  private listeners = new Set<() => void>();
  private transport: Transport | null = null;
  /** Reopens the last printer without asking again, for when it went to sleep. */
  private reopen: (() => Promise<Transport>) | null = null;
  private paused = false;
  private statusWaiters = new Set<(s: PrinterStatus) => void>();
  private cancelled = false;
  private readonly timing: Timing;

  constructor(timing: Partial<Timing> = {}) {
    this.timing = { ...DEFAULT_TIMING, ...timing };
  }

  getState = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  private update(patch: Partial<PrinterState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  /** True when Print can work without choosing a printer first. */
  get canPrint() {
    return !!this.transport || !!this.reopen;
  }

  /** Use a printer allowed on an earlier visit, without holding the link until something prints. */
  remember(open: () => Promise<Transport>, name: string | null = null) {
    if (this.canPrint) return;
    this.reopen = open;
    this.update({ name });
  }

  async connect(open: () => Promise<Transport>): Promise<boolean> {
    if (this.state.phase !== 'disconnected') return false;
    this.update({ phase: 'connecting', error: null, notice: null });
    try {
      await this.attach(open);
      this.reopen = open;
      this.update({ phase: 'ready' });
      return true;
    } catch (error) {
      await this.drop();
      this.update({ phase: 'disconnected', error: describe(error) });
      return false;
    }
  }

  async disconnect() {
    this.reopen = null;
    await this.drop();
    this.update({ phase: 'disconnected', name: null, status: null, error: null, notice: null });
  }

  /** Keeps the battery and paper display current, and notices a printer that went to sleep. */
  async refreshStatus() {
    if (this.state.phase !== 'ready') return;
    try {
      await this.queryStatus().catch(() => this.queryStatus());
    } catch {
      if (this.state.phase !== 'ready') return;
      await this.drop();
      this.update({ phase: 'disconnected', status: null });
    }
  }

  cancel() {
    this.cancelled = true;
  }

  async print(job: PrintJob): Promise<boolean> {
    if (!['ready', 'disconnected'].includes(this.state.phase)) return false;
    this.cancelled = false;
    this.update({ phase: 'sending', progress: 0, error: null, notice: null });
    try {
      if (job.bitmap.height > MAX_ROWS) throw new Error('This is longer than 50 cm. Split it into shorter prints.');
      if (!this.transport) {
        if (!this.reopen) throw new Error('Connect the printer first.');
        await this.attach(this.reopen);
      }
      const before = await this.queryStatus();
      const fault = faultMessage(before);
      if (fault) throw new Error(fault);
      if (before.printing) throw new Error('The printer is still busy with the last print. Try again in a moment.');

      const copy = [...heatedRows(job.bitmap, job.heat), ...feedFrames(job.feedMm)];
      const chunks = packFrames([...backFrames(job.backMm), ...Array.from({ length: job.copies }, () => copy).flat()]);
      const total = chunks.reduce((n, c) => n + c.length, 0);

      let sent = 0;
      let sinceRest = 0;
      for (const chunk of chunks) {
        if (this.cancelled) break;
        await this.waitWhilePaused();
        // The printer can report trouble on its own partway through. Stop heating at once.
        const trouble = this.state.status && faultMessage(this.state.status);
        if (trouble) throw new Error(`${trouble} The last print is incomplete.`);
        await this.write(chunk);
        sent += chunk.length;
        sinceRest += chunk.length;
        this.update({ progress: sent / total });
        if (sinceRest >= this.timing.restEveryBytes) {
          sinceRest = 0;
          await delay(this.timing.restMs);
        } else {
          await delay(this.timing.chunkMs);
        }
      }
      if (this.cancelled) for (const chunk of packFrames(feedFrames(job.feedMm))) await this.write(chunk);

      this.update({ phase: 'finishing' });
      await this.waitUntilIdle();
      this.update({
        phase: 'ready',
        notice: this.cancelled ? 'Print stopped.' : job.copies > 1 ? `Printed ${job.copies} copies.` : 'Printed.',
      });
      return !this.cancelled;
    } catch (error) {
      // A printer that never answered is not connected, even though its port opened.
      if (!this.state.status) await this.drop();
      this.update({ phase: this.transport ? 'ready' : 'disconnected', error: describe(error) });
      return false;
    }
  }

  private async attach(open: () => Promise<Transport>) {
    const transport = await open();
    const parser = new MessageParser();
    this.paused = false;
    this.transport = transport;
    transport.onData = (bytes) => {
      for (const message of parser.push(bytes)) {
        if (message.type === 'flow') this.paused = message.paused;
        else {
          this.update({ status: message.status });
          this.statusWaiters.forEach((resolve) => resolve(message.status));
          this.statusWaiters.clear();
        }
      }
    };
    transport.onClose = () => {
      if (this.transport !== transport) return;
      this.transport = null;
      // During a job, print() notices the missing transport and reports it.
      if (this.state.phase === 'ready') this.update({ phase: 'disconnected', status: null });
    };
    this.update({ name: transport.name });
    // Bluetooth can take several seconds to wake the printer, and queries sent before then are lost.
    for (let left = this.timing.connectTries; ; left--) {
      try {
        await this.queryStatus();
        return;
      } catch (error) {
        if (left <= 1 || !this.transport) throw error;
      }
    }
  }

  private async drop() {
    const transport = this.transport;
    this.transport = null;
    await transport?.close().catch(() => {});
  }

  private async write(chunk: Uint8Array<ArrayBuffer>) {
    if (!this.transport) throw new Error('The printer disconnected. Check the paper before printing again.');
    const writing = this.transport.write(chunk);
    writing.catch(() => {});
    const result = await Promise.race([writing.then(() => 'ok'), delay(this.timing.writeTimeoutMs).then(() => 'timeout')]);
    if (result === 'timeout') {
      await this.drop();
      throw new Error(NO_ANSWER);
    }
  }

  private async queryStatus(): Promise<PrinterStatus> {
    let waiter!: (s: PrinterStatus) => void;
    const answer = new Promise<PrinterStatus>((resolve) => (waiter = resolve));
    this.statusWaiters.add(waiter);
    try {
      await this.write(stateQuery());
      const result = await Promise.race([answer, delay(this.timing.statusTimeoutMs)]);
      if (!result) throw new Error(NO_ANSWER);
      return result;
    } finally {
      this.statusWaiters.delete(waiter);
    }
  }

  private async waitWhilePaused() {
    for (let waited = 0; this.paused; waited += 50) {
      if (!this.transport) return;
      if (waited >= this.timing.flowTimeoutMs) {
        const status = await this.queryStatus().catch(() => null);
        throw new Error((status && faultMessage(status)) ?? 'The printer stopped partway through. Check the paper, then print again.');
      }
      await delay(50);
    }
  }

  private async waitUntilIdle() {
    await delay(this.timing.settleMs);
    for (let waited = 0; waited < this.timing.finishTimeoutMs; waited += this.timing.pollMs) {
      const status = await this.queryStatus().catch(() => null);
      if (!this.transport) throw new Error('The printer disconnected before finishing. Check the paper before printing again.');
      const fault = status && faultMessage(status);
      if (fault) throw new Error(`${fault} The last print may be incomplete.`);
      if (status && !status.printing) return;
      await delay(this.timing.pollMs);
    }
    throw new Error('Everything was sent, but the printer has not confirmed it finished. Check the paper.');
  }
}

/** The person closed Chrome's chooser without picking anything. */
export const isChooserCancelled = (error: unknown) =>
  error instanceof DOMException && error.name === 'NotFoundError';

function describe(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'InvalidStateError') return 'The printer is already open in another tab. Close that tab, then connect again.';
    if (error.name === 'NetworkError') return 'Could not reach the printer. Switch it on, keep it nearby, and close the iPrint app on your phone.';
    return `Could not connect: ${error.message}`;
  }
  return error instanceof Error ? error.message : String(error);
}
