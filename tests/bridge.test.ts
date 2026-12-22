import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { connect } from 'node:net';
import { isAllowed, listPrinters, openLink, parsePaired } from '../server/printer-bridge';

it('lists paired printers first and leaves out system ports', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ports-'));
  for (const n of ['cu.Bluetooth-Incoming-Port', 'cu.debug-console', 'cu.wlan-debug', 'cu.Headset', 'cu.SC03h-75A1', 'tty.SC03h-75A1', 'null']) await writeFile(join(dir, n), '');
  expect(await listPrinters(dir)).toEqual(['SC03h-75A1', 'Headset']);
  await rm(dir, { recursive: true });
});

it('finds the printer among the devices paired on Linux', () => {
  const text = 'Device 41:42:53:9F:07:3F Nirvana Zenith Pro\nDevice A1:75:74:7E:AF:17 SC03h-75A1\n';
  expect([...parsePaired(text)]).toEqual([['SC03h-75A1', 'A1:75:74:7E:AF:17']]);
  expect(parsePaired('').size).toBe(0);
});

it('only lets this page use the printer', () => {
  const ask = (headers: Record<string, string>) => isAllowed({ headers });
  expect(ask({ host: 'localhost:5180' })).toBe(true);
  expect(ask({ host: 'localhost:5180', origin: 'http://localhost:5180', 'sec-fetch-site': 'same-origin' })).toBe(true);
  expect(ask({ host: 'localhost:5180', origin: 'https://evil.example' })).toBe(false);
  expect(ask({ host: 'localhost:5180', 'sec-fetch-site': 'cross-site' })).toBe(false);
  expect(ask({ host: 'evil.example:5180' })).toBe(false);
  expect(ask({})).toBe(false);
});

describe('printer link', () => {
  /** Stands in for the link app: connects, says how it went, then echoes. */
  const helper = (line: string) => async (_name: string, path: string) => {
    const c = connect(path, () => c.write(line));
    c.on('data', (d) => c.write(d));
  };

  it('passes every byte value through unchanged, including bytes sent right after "ok"', async () => {
    const { socket, early } = await openLink('p', helper('ok\nQ'));
    const every = Buffer.from(Array.from({ length: 256 }, (_, i) => i));
    let got = early;
    socket.on('data', (d: Buffer) => (got = Buffer.concat([got, d])));
    socket.resume();
    socket.write(every);
    while (got.length < 257) await new Promise((r) => setTimeout(r, 2));
    expect(got).toEqual(Buffer.concat([Buffer.from('Q'), every]));
    socket.destroy();
  });

  it('explains a printer that is off, not paired, or a helper that never starts', async () => {
    await expect(openLink('p', helper('off 4\n'))).rejects.toThrow(/not answering/);
    await expect(openLink('p', helper('unpaired\n'))).rejects.toThrow(/no longer paired/);
    await expect(openLink('p', async () => {}, 30)).rejects.toThrow(/click Allow/);
  });
});
