/**
 * Chrome slows timers in background tabs to one per second, which would stall a print when the
 * person switches tab. Timers inside a worker keep running at full speed.
 */
let worker: Worker | null | undefined;
let nextId = 0;
const waiting = new Map<number, () => void>();

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  if (typeof Worker === 'undefined') return (worker = null);
  const source = 'onmessage=e=>setTimeout(()=>postMessage(e.data[0]),e.data[1])';
  worker = new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
  worker.onmessage = (e: MessageEvent<number>) => {
    waiting.get(e.data)?.();
    waiting.delete(e.data);
  };
  return worker;
}

export function delay(ms: number): Promise<void> {
  const w = getWorker();
  if (!w) return new Promise((resolve) => setTimeout(resolve, ms));
  return new Promise((resolve) => {
    const id = nextId++;
    waiting.set(id, resolve);
    w.postMessage([id, ms]);
  });
}
