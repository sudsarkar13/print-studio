/** Three ways to reach the same printer. All carry the same bytes. */
export interface Transport {
  readonly name: string;
  write(chunk: Uint8Array<ArrayBuffer>): Promise<void>;
  close(): Promise<void>;
  onData: (bytes: Uint8Array) => void;
  onClose: () => void;
}

const uuid = (short: string) => `0000${short}-0000-1000-8000-00805f9b34fb`;

/* ---------- Paired printer through the local server: works in any browser on this computer ---------- */

/** Names of printers paired with this computer, or null when the page is not served by our server. */
export async function pairedPrinters(): Promise<string[] | null> {
  try {
    const response = await fetch('/printer/list');
    if (!response.ok || !response.headers.get('content-type')?.includes('json')) return null;
    return (await response.json()) as string[];
  } catch {
    return null;
  }
}

export async function openLocal(name: string): Promise<Transport> {
  const stopping = new AbortController();
  const response = await fetch(`/printer/open?name=${encodeURIComponent(name)}`, { signal: stopping.signal });
  if (!response.ok || !response.body) throw new Error(await response.text());
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();

  let closed = false;
  const transport: Transport = {
    name,
    onData: () => {},
    onClose: () => {},
    async write(chunk) {
      const result = await fetch(`/printer/write?id=${id}`, { method: 'POST', body: chunk });
      if (!result.ok) throw new Error(await result.text());
    },
    async close() {
      if (closed) return;
      closed = true;
      stopping.abort();
      transport.onClose();
    },
  };

  let id = '';
  let text = '';
  /** Reads the event stream until it has at least one whole event, then handles them all. */
  async function pump(): Promise<boolean> {
    const { value, done } = await reader.read();
    if (done) return false;
    text += value;
    const events = text.split('\n\n');
    text = events.pop()!;
    for (const event of events) {
      const data = /^data: (.*)$/m.exec(event)?.[1] ?? '';
      if (event.startsWith('event: open')) id = data;
      else transport.onData(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
    }
    return true;
  }
  while (!id) if (!(await pump())) throw new Error('The printer closed the connection.');

  void (async () => {
    try {
      while (await pump());
    } catch {
      // The link dropped; handled below.
    }
    void transport.close();
  })();
  return transport;
}

/* ---------- Paired printer through Chrome: macOS and Windows expose it as a serial port ---------- */

interface SerialPortLike extends EventTarget {
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  open(options: { baudRate: number; bufferSize?: number }): Promise<void>;
  close(): Promise<void>;
}
interface SerialLike {
  requestPort(options?: object): Promise<SerialPortLike>;
  getPorts(): Promise<SerialPortLike[]>;
}
const serial = () => (navigator as unknown as { serial?: SerialLike }).serial;

/** Bluetooth's standard Serial Port Profile id. Chrome lists paired printers under it. */
const SERIAL_PORT_PROFILE = '00001101-0000-1000-8000-00805f9b34fb';

export const canUsePaired = () => !!serial();
export const canUseBluetooth = () => 'bluetooth' in navigator;

export const choosePairedPort = () =>
  serial()!.requestPort({ allowedBluetoothServiceClassIds: [SERIAL_PORT_PROFILE] });

/** A port the person already allowed on an earlier visit. */
export async function rememberedPort(): Promise<SerialPortLike | null> {
  const ports = (await serial()?.getPorts()) ?? [];
  return ports.length === 1 ? ports[0] : null;
}

export async function openPaired(port: SerialPortLike): Promise<Transport> {
  await port.open({ baudRate: 115200, bufferSize: 4096 });
  const reader = port.readable!.getReader();
  const writer = port.writable!.getWriter();
  let closed = false;

  const transport: Transport = {
    name: 'Paired printer',
    onData: () => {},
    onClose: () => {},
    write: (chunk) => writer.write(chunk),
    close: () => shutDown(),
  };

  async function shutDown() {
    if (closed) return;
    closed = true;
    await reader.cancel().catch(() => {});
    reader.releaseLock();
    // abort() rather than close(): close() waits for unsent bytes and hangs on a dead link.
    await writer.abort().catch(() => {});
    writer.releaseLock();
    await port.close().catch(() => {});
    transport.onClose();
  }

  void (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) transport.onData(value);
      }
    } catch {
      // The link dropped; handled below.
    }
    void shutDown();
  })();
  return transport;
}

/* ---------- Bluetooth Low Energy, no pairing needed ---------- */

export function chooseBluetooth(): Promise<BluetoothDevice> {
  // The SC03h advertises AF30 but serves AE30, so filter on the name and both ids.
  return navigator.bluetooth.requestDevice({
    filters: [{ namePrefix: 'SC03' }, { services: [uuid('af30')] }, { services: [uuid('ae30')] }],
    optionalServices: [uuid('ae30'), uuid('af30'), uuid('ae00')],
  });
}

export async function openBluetooth(device: BluetoothDevice): Promise<Transport> {
  const server = await device.gatt!.connect();
  try {
    let service: BluetoothRemoteGATTService | undefined;
    for (const id of ['ae30', 'af30', 'ae00']) {
      service = await server.getPrimaryService(uuid(id)).catch(() => undefined);
      if (service) break;
    }
    if (!service) throw new Error(`${device.name ?? 'This device'} is not an iPrint printer.`);
    const out = await service.getCharacteristic(uuid('ae01'));
    const notify = await service.getCharacteristic(uuid('ae02'));

    const transport: Transport = {
      name: device.name ?? 'Printer',
      onData: () => {},
      onClose: () => {},
      write: (chunk) => out.writeValueWithoutResponse(chunk),
      close: async () => server.disconnect(),
    };
    notify.addEventListener('characteristicvaluechanged', () => {
      const v = notify.value;
      if (v) transport.onData(new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice());
    });
    device.addEventListener('gattserverdisconnected', () => transport.onClose(), { once: true });
    await notify.startNotifications();
    return transport;
  } catch (error) {
    server.disconnect();
    throw error;
  }
}
