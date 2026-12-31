import { describe, expect, it } from 'vitest';
import { Bitmap } from '../src/core/bitmap';
import { Printer } from '../src/core/printer';
import { crc8, frame } from '../src/core/protocol';
import type { Transport } from '../src/core/transport';

/** Behaves like an SC03h: decodes frames back into rows and answers status queries. */
class FakePrinter {
  rows: Uint8Array[] = [];
  ops: number[] = [];
  statusByte = 0;
  silent = false;
  dead = false;
  /** Report a full buffer after this many rows. */
  pauseAtRow = -1;
  resumeAfterMs = 60;
  openings = 0;
  link: Transport | null = null;

  open = async (): Promise<Transport> => {
    this.openings++;
    const link: Transport = {
      name: 'SC03h-TEST',
      onData: () => {},
      onClose: () => {},
      write: async (chunk) => {
        if (this.dead) throw new DOMException('gone', 'NetworkError');
        this.receive(chunk);
      },
      close: async () => link.onClose(),
    };
    return (this.link = link);
  };

  private reply(f: Uint8Array) {
    setTimeout(() => this.link?.onData(f), 1);
  }

  private receive(chunk: Uint8Array) {
    for (let at = 0; at < chunk.length; ) {
      const n = chunk[at + 4] | (chunk[at + 5] << 8);
      const payload = chunk.slice(at + 6, at + 6 + n);
      if (chunk[at] !== 0x51 || chunk[at + 6 + n] !== crc8(payload) || chunk[at + 7 + n] !== 0xff) throw new Error('bad frame');
      const op = chunk[at + 2];
      this.ops.push(op);
      if (op === 0xa2) {
        this.rows.push(payload);
        if (this.rows.length === this.pauseAtRow) {
          this.reply(frame(0xae, [0x10]));
          if (this.resumeAfterMs) setTimeout(() => this.link?.onData(frame(0xae, [0])), this.resumeAfterMs);
        }
      }
      if (op === 0xa3 && !this.silent) this.reply(frame(0xa3, [this.statusByte, 0x13, 0x28]));
      at += n + 8;
    }
  }
}

const quick = { chunkMs: 1, restMs: 1, settleMs: 5, pollMs: 5, statusTimeoutMs: 40, flowTimeoutMs: 200, writeTimeoutMs: 100, finishTimeoutMs: 100, connectTries: 3 };
const picture = (height = 60) => {
  const b = new Bitmap(384, height);
  for (let y = 0; y < height; y++) for (let x = 0; x < 384; x++) if ((x * 7 + y * 13) % 5 === 0) b.set(x, y);
  return b;
};
const job = (bitmap = picture(), copies = 1) => ({ bitmap, copies, heat: [{ row: 0, kind: 'text' as const, level: 4 }], feedMm: 12, backMm: 7 });
const connected = async () => {
  const device = new FakePrinter();
  const printer = new Printer(quick);
  expect(await printer.connect(device.open)).toBe(true);
  return { device, printer };
};

describe('printing', () => {
  it('delivers exactly the previewed dots, for every copy', async () => {
    const { device, printer } = await connected();
    const b = picture();
    expect(await printer.print(job(b, 2))).toBe(true);
    expect(device.rows).toHaveLength(120);
    const received = Uint8Array.from(device.rows.slice(60).flatMap((r) => [...r]));
    expect(received).toEqual(b.data);
    expect(printer.getState()).toMatchObject({ phase: 'ready', notice: 'Printed 2 copies.', error: null });
  });

  it('pulls paper back once, before the first row, however many copies', async () => {
    const { device, printer } = await connected();
    expect(await printer.print(job(picture(), 3))).toBe(true);
    const moves = device.ops.filter((o) => o === 0xa0 || o === 0xa2);
    expect(moves.slice(0, 3)).toEqual([0xa0, 0xa0, 0xa2]);
    expect(moves.lastIndexOf(0xa0)).toBe(1);
  });

  it('sends no pull-back command when it is turned off', async () => {
    const { device, printer } = await connected();
    expect(await printer.print({ ...job(), backMm: 0 })).toBe(true);
    expect(device.rows).toHaveLength(60);
    expect(device.ops).not.toContain(0xa0);
  });

  it('waits while the printer reports a full buffer, and loses nothing', async () => {
    const { device, printer } = await connected();
    device.pauseAtRow = 9;
    expect(await printer.print(job())).toBe(true);
    expect(device.rows).toHaveLength(60);
  });

  it('gives up with an explanation if the buffer never drains', async () => {
    const { device, printer } = await connected();
    device.pauseAtRow = 9;
    device.resumeAfterMs = 0;
    expect(await printer.print(job())).toBe(false);
    expect(printer.getState().error).toMatch(/stopped partway/);
  });

  it.each([[1, /out of paper/], [2, /lid is open/], [4, /too hot/], [8, /battery is low/], [0x80, /still busy/]])('sends no rows when status is %i', async (status, message) => {
    const { device, printer } = await connected();
    device.statusByte = status;
    expect(await printer.print(job())).toBe(false);
    expect(device.rows).toHaveLength(0);
    expect(printer.getState().error).toMatch(message);
  });

  it('stops heating as soon as the printer says it is too hot', async () => {
    const { device, printer } = await connected();
    const done = printer.print(job(picture(2000)));
    setTimeout(() => device.link!.onData(frame(0xa3, [4, 0x13, 0x28])), 30);
    expect(await done).toBe(false);
    expect(device.rows.length).toBeLessThan(2000);
    expect(printer.getState().error).toMatch(/too hot.*incomplete/);
  });

  it('stops on a whole frame and still feeds the paper out', async () => {
    const { device, printer } = await connected();
    const done = printer.print(job(picture(2000)));
    setTimeout(() => printer.cancel(), 30);
    expect(await done).toBe(false);
    expect(device.rows.length).toBeLessThan(2000);
    expect(device.ops.filter((o) => o === 0xa1)).toHaveLength(2);
    expect(printer.getState().notice).toBe('Print stopped.');
    expect(await printer.print(job())).toBe(true);
  });

  it('reports a dropped link instead of claiming success, then reconnects on the next print', async () => {
    const { device, printer } = await connected();
    const done = printer.print(job(picture(2000)));
    setTimeout(() => device.link!.onClose(), 30);
    expect(await done).toBe(false);
    expect(printer.getState()).toMatchObject({ phase: 'disconnected' });
    expect(printer.getState().error).toMatch(/disconnected/);
    expect(await printer.print(job())).toBe(true);
    expect(device.openings).toBe(2);
  });

  it('prints with low battery only while charging', async () => {
    const { device, printer } = await connected();
    device.statusByte = 0x18;
    expect(await printer.print(job())).toBe(true);
  });

  it('keeps trying while the printer wakes up', async () => {
    const device = new FakePrinter();
    device.silent = true;
    const printer = new Printer(quick);
    const connecting = printer.connect(device.open);
    setTimeout(() => (device.silent = false), 60);
    expect(await connecting).toBe(true);
  });

  it('notices a printer that went to sleep, and wakes it for the next print', async () => {
    const { device, printer } = await connected();
    device.silent = true;
    await printer.refreshStatus();
    expect(printer.getState()).toMatchObject({ phase: 'disconnected', status: null });
    expect(printer.canPrint).toBe(true);
    device.silent = false;
    expect(await printer.print(job())).toBe(true);
  });

  it('refuses a second job while one is running', async () => {
    const { printer } = await connected();
    const first = printer.print(job());
    expect(await printer.print(job())).toBe(false);
    expect(await first).toBe(true);
  });

  it('does not connect to something that never answers', async () => {
    const device = new FakePrinter();
    device.silent = true;
    const printer = new Printer(quick);
    expect(await printer.connect(device.open)).toBe(false);
    expect(printer.getState()).toMatchObject({ phase: 'disconnected' });
    expect(printer.getState().error).toMatch(/not answering/);
    expect(printer.canPrint).toBe(false);
  });
});
