/**
 * Lets the page reach a printer paired with this computer, whichever browser it is open in.
 * A small helper (server/link) holds the Bluetooth link: an app on a Mac, a script on Linux.
 * This passes bytes between it and the page.
 *
 *   GET  /printer/list                  names of paired printers
 *   GET  /printer/open?name=…           event stream: "open" with an id, then "data"; closing it hangs up
 *   POST /printer/write?id=…            raw bytes for the printer
 */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer, type Socket } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { Connect, Plugin } from 'vite';

const run = promisify(execFile);

const ON_LINUX = process.platform === 'linux';
const PREFIX = 'cu.';
const NOT_PRINTERS = /^cu\.(Bluetooth-Incoming-Port|debug-console|wlan-debug|usb)/i;
const LINK_DIR = fileURLToPath(new URL('./link/', import.meta.url));
const LINK_APP = join(LINK_DIR, 'Print Studio Link.app');
/** Long enough to click Allow the first time macOS asks about Bluetooth. */
const LINK_TIMEOUT_MS = 45000;

export async function listPrinters(dir = '/dev'): Promise<string[]> {
  const names = await readdir(dir).catch(() => [] as string[]);
  return names
    .filter((n) => n.startsWith(PREFIX) && !NOT_PRINTERS.test(n))
    .map((n) => n.slice(PREFIX.length))
    // Known iPrint names first, because other paired devices can have ports too.
    .sort((a, b) => Number(/^SC03/i.test(b)) - Number(/^SC03/i.test(a)) || a.localeCompare(b));
}

/** Printers in the output of "bluetoothctl devices Paired", as name and address. */
export function parsePaired(text: string): Map<string, string> {
  return new Map([...text.matchAll(/^Device (\S+) (SC03.*)$/gim)].map(([, address, name]) => [name, address]));
}

const pairedOnLinux = () =>
  run('bluetoothctl', ['devices', 'Paired'], { timeout: 5000 }).then(({ stdout }) => parsePaired(stdout), () => new Map<string, string>());

const pairedNames = async () => (ON_LINUX ? [...(await pairedOnLinux()).keys()] : listPrinters());

/** Only this page may use the printer: not other websites, and not other machines. */
export function isAllowed(req: Pick<IncomingMessage, 'headers'>): boolean {
  const { host, origin } = req.headers;
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host ?? '')) return false;
  if (origin && origin !== `http://${host}`) return false;
  const site = req.headers['sec-fetch-site'];
  return !site || site === 'same-origin' || site === 'none';
}

/** Builds the link app the first time, and again whenever its source changes. */
let building: Promise<void> | null = null;
export function ensureLinkApp(): Promise<void> {
  building ??= (async () => {
    const built = await stat(join(LINK_APP, 'Contents/MacOS/link')).catch(() => null);
    const source = await stat(join(LINK_DIR, 'main.swift'));
    if (built && built.mtimeMs >= source.mtimeMs) return;
    await run(join(LINK_DIR, 'build.sh'), [], { timeout: 60000 }).catch(() => {
      throw new Error('The printer helper could not be built. Open Terminal, run "xcode-select --install", then try again.');
    });
  })().finally(() => (building = null));
  return building;
}

export function explain(line: string): string {
  if (line.startsWith('unpaired')) return 'This computer is no longer paired with the printer. Pair it again in your Bluetooth settings.';
  return 'The printer is not answering. Check that its light is on and the iPrint app on your phone is closed, then try again.';
}

const startLinkApp = (name: string, path: string) => run('open', ['-n', '-g', LINK_APP, '--args', name, path]).then(() => {});

async function startLinkScript(name: string, path: string) {
  const address = (await pairedOnLinux()).get(name);
  if (!address) throw new Error(explain('unpaired'));
  await run('python3', [join(LINK_DIR, 'link.py'), address, path]);
}

/** Starts the link helper and resolves once the printer has picked up. */
export async function openLink(name: string, start = ON_LINUX ? startLinkScript : startLinkApp, timeoutMs = LINK_TIMEOUT_MS): Promise<{ socket: Socket; early: Buffer }> {
  // A short path, because socket paths are limited to about 100 characters.
  const dir = await mkdtemp('/tmp/print-studio-');
  const listener = createServer();
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('The printer connection did not start. If macOS asked to let Print Studio Link use Bluetooth, click Allow, then try again.')),
        timeoutMs,
      );
      const settle = (act: () => void) => {
        clearTimeout(timer);
        act();
      };
      listener.once('error', (error) => settle(() => reject(error)));
      listener.once('connection', (socket) => {
        let head = Buffer.alloc(0);
        const onData = (part: Buffer) => {
          head = Buffer.concat([head, part]);
          const end = head.indexOf(10);
          if (end < 0) return;
          socket.off('data', onData);
          socket.pause();
          const line = head.toString('utf8', 0, end);
          settle(() => (line === 'ok' ? resolve({ socket, early: head.subarray(end + 1) }) : reject(new Error(explain(line)))));
        };
        socket.on('data', onData);
        socket.on('error', () => {});
        socket.once('close', () => settle(() => reject(new Error(explain('off')))));
      });
      listener.listen(join(dir, 's'), () => start(name, join(dir, 's')).catch((error: Error) => settle(() => reject(error))));
    });
  } finally {
    listener.close();
    await rm(dir, { recursive: true, force: true });
  }
}

const sessions = new Map<string, Socket>();
/** Ends the connection in use. One page at a time talks to the printer; the newest one wins. */
let endCurrent: (() => Promise<void>) | null = null;

async function openPort(name: string, res: ServerResponse) {
  // The name must be one we listed, so it can never point at another file.
  if (!(await pairedNames()).includes(name)) return void res.writeHead(404).end('This printer is no longer paired.');
  await endCurrent?.();
  if (!ON_LINUX) await ensureLinkApp();
  const { socket, early } = await openLink(name);
  if (res.destroyed) return void socket.destroy();

  const id = randomUUID();
  sessions.set(id, socket);
  let closed = false;
  const finish = async () => {
    if (closed) return;
    closed = true;
    if (endCurrent === finish) endCurrent = null;
    sessions.delete(id);
    res.end();
    if (socket.destroyed) return;
    // Wait for the app to hang up, or the next connection finds the printer still busy.
    const hungUp = new Promise((resolve) => socket.once('close', resolve));
    socket.end();
    await Promise.race([hungUp, new Promise((resolve) => setTimeout(resolve, 3000))]);
    socket.destroy();
  };
  endCurrent = finish;
  // Not req: a request counts as closed as soon as it has been read.
  res.on('close', () => void finish());
  socket.on('close', () => void finish());

  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
  res.write(`event: open\ndata: ${id}\n\n`);
  const forward = (bytes: Buffer) => void res.write(`data: ${bytes.toString('base64')}\n\n`);
  if (early.length) forward(early);
  socket.on('data', forward);
  socket.resume();
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > 64 * 1024) throw new Error('Too much data at once.');
    parts.push(part);
  }
  return Buffer.concat(parts);
}

const handle: Connect.NextHandleFunction = (req, res, next) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (!url.pathname.startsWith('/printer/')) return next();
  void (async () => {
    if (!isAllowed(req)) return void res.writeHead(403).end('Not allowed.');
    if (req.method === 'GET' && url.pathname === '/printer/list') {
      return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(await pairedNames()));
    }
    if (req.method === 'GET' && url.pathname === '/printer/open') return openPort(url.searchParams.get('name') ?? '', res);
    if (req.method === 'POST' && url.pathname === '/printer/write') {
      const port = sessions.get(url.searchParams.get('id') ?? '');
      if (!port) return void res.writeHead(410).end('The printer disconnected.');
      const bytes = await readBody(req);
      await new Promise<void>((resolve, reject) => port.write(bytes, (error) => (error ? reject(error) : resolve())));
      return void res.writeHead(204).end();
    }
    res.writeHead(404).end();
  })().catch((error: unknown) => {
    if (!res.headersSent) res.writeHead(502);
    res.end(error instanceof Error ? error.message : 'The printer failed.');
  });
};

export const printerBridge = (): Plugin => ({
  name: 'printer-bridge',
  configureServer: (server) => void server.middlewares.use(handle),
  configurePreviewServer: (server) => void server.middlewares.use(handle),
});
