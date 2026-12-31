import { useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { copiedFile, inApp, onAndroid, onDroppedFile } from '../core/native';
import { BORDERS, borderOf, type BorderId } from '../print/borders';
import plates from '../print/anatomy.data.json';
import { DIAGRAMS, DIAGRAM_WIDTH, drawDiagram, type Diagram } from '../print/diagrams';
import { GRAPHICS, graphicOf, type GraphicId } from '../print/graphics';
import type { PlateText } from '../print/plates';
import type { Look, PictureSource } from '../print/sheet';
import { Choice, ExactSlider, Field, Slider, TextField, useStored } from './fields';
import type { Section, Settings } from './pages';

/* ---------- Pictures the person adds ---------- */

/** Largest side kept while working, and the smaller one remembered between visits. */
const MAX_SIDE = 2400;
const SAVED_SIDE = 1200;

function shrink(image: CanvasImageSource, width: number, height: number, side: number): HTMLCanvasElement {
  const scale = Math.min(1, side / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** A chosen picture, kept small enough to remember between visits. */
export function usePictureFile(key: string) {
  const [source, setSource] = useState<PictureSource | null>(null);
  const [problem, setProblem] = useState('');
  // Two pictures can share a size, so count loads to know the drawing changed.
  const [version, setVersion] = useState(0);
  const show = (next: PictureSource | null) => {
    setSource(next);
    setVersion((n) => n + 1);
  };

  async function load(file: File | null | undefined) {
    if (!file) return;
    let image: ImageBitmap;
    try {
      image = await createImageBitmap(file);
    } catch {
      setProblem(`${file.name} could not be opened. Use a JPG, PNG, WebP or GIF picture.`);
      return;
    }
    const canvas = shrink(image, image.width, image.height, MAX_SIDE);
    setProblem('');
    show({ image: canvas, width: canvas.width, height: canvas.height });
    try {
      // WebP keeps transparency, which logos need, at a fraction of the size of PNG.
      localStorage.setItem(key, shrink(canvas, canvas.width, canvas.height, SAVED_SIDE).toDataURL('image/webp', 0.9));
    } catch {
      localStorage.removeItem(key);
      setProblem('This picture prints fine, but it is too large to remember after you close the page.');
    }
  }

  function clear() {
    localStorage.removeItem(key);
    setProblem('');
    show(null);
  }

  useEffect(() => {
    const saved = localStorage.getItem(key);
    if (!saved) return;
    const image = new Image();
    image.onload = () => {
      // Keep a picture chosen while the saved one was still loading.
      setSource((now) => now ?? { image, width: image.naturalWidth, height: image.naturalHeight });
      setVersion((n) => n + 1);
    };
    image.src = saved;
  }, [key]);

  return { source, problem, version, load, clear, explain: setProblem };
}
type PictureFile = ReturnType<typeof usePictureFile>;

const NOT_DROPPED = 'That could not be added. Drop a JPG, PNG, WebP or GIF picture saved on this device.';
const NOT_COPIED = 'No copied picture was found. If you copied a file, drop it here instead.';

const typing = (e: Event) => (e.target as Element).matches('textarea, input:not([type="file"], [type="radio"], [type="checkbox"], [type="range"])');
/** Linux names a dragged file only as a link, which may also be dragged into a text field. */
export const carriesFile = (e: DragEvent) => {
  const types = e.dataTransfer?.types ?? [];
  return types.includes('Files') || (types.includes('text/uri-list') && !typing(e));
};
const pictureIn = (files: FileList | undefined) => [...(files ?? [])].find((f) => f.type.startsWith('image/')) ?? files?.[0];
const canPaste = !onAndroid && !!navigator.clipboard?.read;

async function copiedPicture(): Promise<File | null> {
  // Both at once, because the clipboard may only be read straight after a click or a key.
  const [file, items] = await Promise.all([copiedFile(), navigator.clipboard.read().catch(() => [])]);
  if (file) return file;
  for (const item of items) {
    const type = item.types.find((t) => t.startsWith('image/'));
    if (type) return new File([await item.getType(type)], 'The copied picture', { type });
  }
  return null;
}

/** Takes a picture dropped anywhere on the page, or pasted, for as long as it is shown. */
export function PictureDrop({ file }: { file: PictureFile }) {
  const [over, setOver] = useState(false);

  const add = (found: File | null | undefined, missing: string) => (found ? void file.load(found) : file.explain(missing));
  const pasteCopied = async () => add(await copiedPicture().catch(() => null), NOT_COPIED);

  const onDrop = useEffectEvent((found: File | null | undefined) => {
    setOver(false);
    add(found, NOT_DROPPED);
  });
  const onPaste = useEffectEvent((e: ClipboardEvent) => {
    const types = e.clipboardData?.types ?? [];
    if (typing(e) && (types.includes('text/plain') || types.includes('text/uri-list'))) return;
    const pasted = pictureIn(e.clipboardData?.files);
    if (!pasted && inApp) void pasteCopied();
    else add(pasted, NOT_COPIED);
  });

  useEffect(() => {
    const hover = (e: DragEvent) => carriesFile(e) && setOver(true);
    const leave = (e: DragEvent) => !e.relatedTarget && setOver(false);
    const drop = (e: DragEvent) => carriesFile(e) && onDrop(pictureIn(e.dataTransfer?.files));
    const paste = (e: ClipboardEvent) => onPaste(e);
    addEventListener('dragover', hover);
    addEventListener('dragleave', leave);
    addEventListener('drop', drop);
    addEventListener('paste', paste);
    const stop = onDroppedFile((dropped) => onDrop(dropped));
    return () => {
      removeEventListener('dragover', hover);
      removeEventListener('dragleave', leave);
      removeEventListener('drop', drop);
      removeEventListener('paste', paste);
      stop();
    };
  }, []);

  return (
    <>
      <label className="drop" data-over={over || undefined}>
        <input type="file" accept="image/*" onChange={(e) => { void file.load(e.target.files?.[0]); e.target.value = ''; }} />
        <strong>{file.source ? 'Choose a different picture' : 'Choose a picture'}</strong>
        {!onAndroid && <span>or drop it here, or paste it</span>}
      </label>
      {(canPaste || file.source) && (
        <div className="actions">
          {canPaste && <button type="button" className="quiet" onClick={() => void pasteCopied()}>Paste picture</button>}
          {file.source && <button type="button" className="quiet" onClick={file.clear}>Remove picture</button>}
        </div>
      )}
      {file.problem && <p className="problem" role="alert">{file.problem}</p>}
    </>
  );
}

/* ---------- Pickers that show the real thing ---------- */

const SWATCH = { width: 184, height: 128 };

/** Drawn only once it scrolls into view, because the lists are hundreds long. */
function Swatch({ draw }: { draw: (ctx: CanvasRenderingContext2D) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => entry.isIntersecting && setSeen(true), { rootMargin: '200px' });
    watcher.observe(ref.current!);
    return () => watcher.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (!seen) return;
    const ctx = ref.current!.getContext('2d')!;
    ctx.reset();
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, SWATCH.width, SWATCH.height);
    ctx.fillStyle = ctx.strokeStyle = '#181c2c';
    draw(ctx);
    // `draw` depends only on the design, and each design has its own swatch.
  }, [seen]);
  return <canvas ref={ref} {...SWATCH} aria-hidden="true" />;
}

/** More cards than this make the page slow, and nobody scrolls that far. */
const MOST_SHOWN = 300;

interface Item {
  id: string;
  name: string;
  category: string;
  tags: string;
}

/**
 * A library with a category list and a search box. Search looks through every category. With
 * `onNone`, a "None" card comes first wherever the person is, so a choice can always be undone.
 */
function Library<T extends Item>({ kind, items, current, onChange, onNone, draw, swatch }: {
  kind: string; items: readonly T[]; current: T | null; onChange: (id: string) => void; onNone?: () => void; draw: (item: T, ctx: CanvasRenderingContext2D) => void;
  /** Shown instead of the drawn swatch when it gives something. */
  swatch?: (item: T) => ReactNode;
}) {
  const name = useId();
  const [category, setCategory] = useState(current?.category ?? items[0].category);
  const [query, setQuery] = useState('');
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const i of items) counts.set(i.category, (counts.get(i.category) ?? 0) + 1);
    return [...counts];
  }, [items]);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = words.length
    ? items.filter((i) => {
        const text = `${i.name} ${i.category} ${i.tags}`.toLowerCase();
        return words.every((w) => text.includes(w));
      })
    : items.filter((i) => i.category === category);
  const card = (item: T) => (
    <label key={item.id}>
      <input type="radio" name={name} checked={item.id === current?.id} onChange={() => onChange(item.id)} />
      <span>{swatch?.(item) ?? <Swatch draw={(ctx) => draw(item, ctx)} />}{item.name}</span>
    </label>
  );
  return (
    <div className="library">
      <div className="library-tools">
        <Field label="Category">
          {(id) => (
            <select id={id} value={words.length ? '' : category} onChange={(e) => { setCategory(e.target.value); setQuery(''); }}>
              {words.length > 0 && <option value="">All, searching</option>}
              {categories.map(([c, n]) => <option key={c} value={c}>{c} ({n})</option>)}
            </select>
          )}
        </Field>
        <TextField label={`Search ${items.length} ${kind}`} type="search" value={query} onChange={setQuery} />
      </div>
      <p className="hint" role="status">
        Chosen: <strong>{current?.name ?? 'None'}</strong>{words.length > 0 && `. ${shown.length} found.`}
      </p>
      <fieldset className="picker">
        <legend className="hidden">{words.length ? `${kind} matching ${query}` : category}</legend>
        <div>
          {onNone && (
            <label>
              <input type="radio" name={name} checked={!current} onChange={onNone} />
              <span><Swatch draw={(ctx) => { ctx.lineWidth = 3; ctx.strokeStyle = '#7b958e'; ctx.beginPath(); ctx.arc(92, 64, 24, 0, 7); ctx.moveTo(75, 81); ctx.lineTo(109, 47); ctx.stroke(); }} />None</span>
            </label>
          )}
          {shown.slice(0, MOST_SHOWN).map(card)}
        </div>
      </fieldset>
      {shown.length > MOST_SHOWN && <p className="hint">Showing the first {MOST_SHOWN}. Add another word to narrow the search.</p>}
      {!shown.length && <p className="hint">Nothing matches. Try one simple word, such as leaf, star or line.</p>}
    </div>
  );
}

/** Plain styles first, then the themes. */
const ORDER = ['Lines', 'Corners', 'Patterns', 'Frames'];
const place = (category: string) => (ORDER.indexOf(category) + 1 || ORDER.length + 1);
const REAL_BORDERS = BORDERS.filter((b) => b.id !== 'none').sort((a, b) => place(a.category) - place(b.category));

export const BorderPicker = ({ value, onChange }: { value: BorderId; onChange: (id: BorderId) => void }) => {
  const current = borderOf(value);
  return (
    <Library
      kind="borders" items={REAL_BORDERS} current={current.id === 'none' ? null : current} onChange={onChange} onNone={() => onChange('none')}
      draw={(b, ctx) => b.draw(ctx, 6, 6, 172, 116)}
    />
  );
};

/** An empty id means no graphic. */
export const GraphicPicker = ({ value, onChange }: { value: GraphicId; onChange: (id: GraphicId) => void }) => (
  <Library kind="graphics" items={GRAPHICS} current={value ? graphicOf(value) : null} onChange={onChange} onNone={() => onChange('')} draw={(g, ctx) => {
    ctx.translate(44, 16);
    ctx.scale(96 / 256, 96 / 256);
    ctx.fill(new Path2D(g.path));
  }} />
);

/* ---------- Drawings: labelled diagrams and anatomy plates in one library ---------- */

export interface Plate {
  n: number;
  w: number;
  h: number;
}
export interface Drawing extends Item {
  diagram?: Diagram;
  plate?: Plate;
}
export const DRAWINGS: readonly Drawing[] = [
  ...DIAGRAMS.map((d) => ({ id: d.id, name: d.name, category: `${d.subject}: ${d.topic}`, tags: d.tags, diagram: d })),
  ...plates.map((p) => ({ id: `gray-${p.n}`, name: p.name, category: `Anatomy: ${p.category}`, tags: `${p.tags} plate ${p.n}`, plate: { n: p.n, w: p.w, h: p.h } })),
];
const drawingById = new Map(DRAWINGS.map((d) => [d.id, d]));
export const drawingOf = (id: string): Drawing => drawingById.get(id) ?? drawingById.get('heart')!;
export const plateUrl = (p: Plate) => `/anatomy/${p.n}.webp`;

/** The drawings that can be printed now: every diagram, and each plate whose file is here. */
function useAvailable(): readonly Drawing[] {
  const [here, setHere] = useState<ReadonlySet<number>>(new Set());
  useEffect(() => {
    fetch('/anatomy/index.json', { cache: 'no-store' }).then((r) => r.json()).then((list: number[]) => setHere(new Set(list))).catch(() => {});
  }, []);
  return useMemo(() => DRAWINGS.filter((d) => !d.plate || here.has(d.plate.n)), [here]);
}

export const DrawingPicker = ({ value, onChange }: { value: string; onChange: (id: string) => void }) => (
  <Library
    kind="drawings" items={useAvailable()} current={drawingOf(value)} onChange={onChange}
    draw={({ diagram }, ctx) => {
      if (!diagram) return;
      const scale = Math.min(176 / DIAGRAM_WIDTH, 120 / diagram.height);
      ctx.translate((184 - DIAGRAM_WIDTH * scale) / 2, (128 - diagram.height * scale) / 2);
      drawDiagram(ctx, diagram, 'none', scale);
    }}
    swatch={({ plate }) => plate && <img className="plate-thumb" src={plateUrl(plate)} loading="lazy" alt="" />}
  />
);

/** What is known about each plate's lettering. Loaded only when a plate is first chosen. */
let allText: Promise<Record<string, PlateText>> | null = null;
const NO_TEXT: PlateText = { k: [], h: 0 };
const plateText = (n: number) =>
  (allText ??= import('../print/anatomy.labels.json').then((m) => m.default as unknown as Record<string, PlateText>)).then((all) => all[n] ?? NO_TEXT);

/** Loads the chosen plate. `source` is null while it loads or when its file is not there. */
export function usePlate(plate: Plate | undefined) {
  const [loaded, setLoaded] = useState<{ n: number; source: PictureSource | null; text: PlateText } | null>(null);
  useEffect(() => {
    if (!plate) return;
    let stale = false;
    const image = new Image();
    image.onload = async () => {
      // Without its names the plate can still be printed as it is in the book.
      const text = await plateText(plate.n).catch(() => NO_TEXT);
      if (!stale) setLoaded({ n: plate.n, source: { image, width: image.naturalWidth, height: image.naturalHeight }, text });
    };
    image.onerror = () => !stale && setLoaded({ n: plate.n, source: null, text: NO_TEXT });
    image.src = plateUrl(plate);
    return () => { stale = true; };
  }, [plate?.n]);
  const mine = plate && loaded?.n === plate.n ? loaded : null;
  return { source: mine?.source ?? null, text: mine?.text ?? NO_TEXT, missing: !!mine && !mine.source, loading: !!plate && !mine };
}

/* ---------- Border and artwork shared by receipts, labels, QR codes and text ---------- */

interface Decoration {
  border: BorderId;
  art: 'none' | 'graphic' | 'picture';
  graphic: GraphicId;
  mm: number;
  photo: boolean;
  textPercent: number;
  oneLine: boolean;
}

export function useLook(page: string, settings: Settings) {
  const [d, set] = useStored<Decoration>(`${page}-look`, { border: 'none', art: 'none', graphic: 'storefront', mm: 14, photo: false, textPercent: 100, oneLine: false });
  const file = usePictureFile(`${page}-art`);

  const value: Look = {
    marginLeft: settings.marginLeft,
    marginRight: settings.marginRight,
    border: d.border,
    textScale: d.textPercent / 100,
    oneLine: d.oneLine,
    art:
      d.art === 'graphic' ? { type: 'graphic', id: d.graphic, mm: d.mm }
      : d.art === 'picture' && file.source ? { type: 'picture', source: file.source, mm: d.mm, options: { style: d.photo ? 'smooth' : 'lineart', brightness: 0, contrast: 0 } }
      : null,
  };
  const sections: Section[] = [
    { name: 'Picture', form: (
      <section>
        <h2>Picture at the top</h2>
        <Choice label="Type" value={d.art} options={[['none', 'None'], ['graphic', 'Built-in graphic'], ['picture', 'My logo or picture']]} onChange={(art) => set({ art })} />
        {d.art === 'graphic' && <GraphicPicker value={d.graphic} onChange={(graphic) => set(graphic ? { graphic } : { art: 'none' })} />}
        {d.art === 'picture' && (
          <>
            <PictureDrop file={file} />
            <Choice label="Style" value={d.photo ? 'photo' : 'logo'} options={[['logo', 'Logo or drawing'], ['photo', 'Photo']]} onChange={(v) => set({ photo: v === 'photo' })} />
          </>
        )}
        {d.art !== 'none' && <Slider label="Width" unit=" mm" min={6} max={43} value={d.mm} onChange={(mm) => set({ mm })} />}
      </section>
    ) },
    { name: 'Border', form: (
      <section>
        <h2>Border</h2>
        <BorderPicker value={d.border} onChange={(border) => set({ border })} />
      </section>
    ) },
  ];
  const textSection: Section = { name: 'Text size', form: (
    <section>
      <h2>Text size</h2>
      <ExactSlider label="Size of all text" unit="%" min={50} max={200} value={d.textPercent} onChange={(textPercent) => set({ textPercent })} />
      <Choice label="Long lines" value={d.oneLine ? 'fit' : 'wrap'} options={[['wrap', 'Continue on the next line'], ['fit', 'Shrink to fit one line']]} onChange={(v) => set({ oneLine: v === 'fit' })} />
    </section>
  ) };
  return { value, sections, textSection, key: `${JSON.stringify(d)}${file.version}` };
}
