import { useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Bitmap, PictureOptions, PictureStyle } from '../core/bitmap';
import { toLineArt, type LineArtOptions } from '../core/lineart';
import { DEFAULT_HEAT, DOTS_WIDE, HEAT_LEVELS, type HeatKind, type HeatStep } from '../core/protocol';
import {
  printedLines, renderHeatTest, renderLabel, renderPicture, renderQr, renderReceipt, renderTestStrip, renderText,
  type Label, type QrDocument, type Receipt, type ReceiptItem, type TextDocument,
} from '../print/documents';
import { inApp, onAndroid, saveFile, updates } from '../core/native';
import { renderArtwork, type Artwork } from '../print/artwork';
import { DIAGRAM_WIDTH, drawDiagram, type LabelMode } from '../print/diagrams';
import type { GraphicId } from '../print/graphics';
import { CURRENCIES, type Currency } from '../print/money';
import { stripsToRead, type PlateMode } from '../print/plates';
import { LayoutError, MAX_TEXT, MIN_TEXT, PAPER_MM, type Look } from '../print/sheet';
import { TextEditor } from './editor';
import { Choice, ExactSlider, ItemRow, Slider, Switch, TextArea, TextField, useStored } from './fields';
import { BorderPicker, DrawingPicker, GraphicPicker, PictureDrop, drawingOf, useLook, usePictureFile, usePlate } from './look';

export interface Settings {
  /** Dots kept clear on each side. */
  marginLeft: number;
  marginRight: number;
  feedMm: number;
  /** Off sends the printer no pull-back command at all. */
  pullBack: boolean;
  backMm: number;
  heatText: number;
  heatPicture: number;
}
export const DEFAULT_SETTINGS: Settings = { marginLeft: 20, marginRight: 20, feedMm: 12, pullBack: true, backMm: 7, heatText: DEFAULT_HEAT, heatPicture: DEFAULT_HEAT };

/** Part of a page. A computer shows them all in one column, a phone one at a time. */
export interface Section {
  name: string;
  form: ReactNode;
}
export interface Page {
  sections: Section[];
  /** Draws the page fresh each time, so what prints is always current. */
  render: () => Bitmap;
  /** Gives the whole window to the form, without the paper. */
  wide?: boolean;
  /** Which heat setting this page uses. */
  heatKind: HeatKind;
  /** Set when the page chooses its own heat, as the heat test does. */
  heatSteps?: () => HeatStep[];
  /** Changes whenever the drawing would. */
  key: unknown;
  /** What is being printed, when it differs from the tab's usual thing. */
  noun?: string;
  /** Words for the print button, when printing does something more. */
  action?: string;
  /** Runs before printing and gives the page to print, or null to stop. */
  beforePrint?: () => Promise<Bitmap | null>;
}

const currencyOptions = (Object.keys(CURRENCIES) as Currency[]).map((c) => [c, `${CURRENCIES[c].symbol} ${c}`] as const);
const newItem = (name = '', quantity = '1', price = ''): ReceiptItem => ({ id: crypto.randomUUID(), name, quantity, price });

// Every page starts empty: made-up shops and prices could end up on a real customer's receipt.
const EMPTY_RECEIPT: Receipt = {
  store: '', address: '', phone: '', taxId: '', number: '0001', date: '', customer: '',
  items: [newItem()],
  currency: 'INR', discount: '', taxName: 'Tax', taxRate: '', taxIncluded: false, payment: 'Cash',
  footer: '', qr: 'none', link: '', upiId: '',
};

const nextNumber = (n: string) =>
  n.replace(/(\d+)(?!.*\d)/, (digits) => String(Number(digits) + 1).padStart(digits.length, '0'));

export function useReceiptPage(settings: Settings): Page & { receipt: Receipt; look: Look; lookKey: string } {
  const look = useLook('receipt', settings);
  const [r, set] = useStored('receipt', EMPTY_RECEIPT);
  const setItem = (id: string, change: Partial<ReceiptItem>) =>
    set({ items: r.items.map((item) => (item.id === id ? { ...item, ...change } : item)) });

  return {
    receipt: r,
    look: look.value,
    lookKey: String(look.key),
    heatKind: 'text',
    render: () => {
      if (!r.items.some((item) => item.name.trim() || item.price.trim())) throw new LayoutError('Add an item to see the receipt.');
      return renderReceipt(r, look.value);
    },
    key: `${JSON.stringify(r)}${look.key}`,
    sections: [
      { name: 'Items', form: (
        <section>
          <div className="section-head">
            <h2>Items</h2>
            <button type="button" className="quiet" onClick={() => set({ number: nextNumber(r.number), items: [newItem()], customer: '', discount: '', date: '' })}>
              Start new receipt
            </button>
          </div>
          <div className="items" role="group" aria-label="Receipt items">
            <div className="item item-head" aria-hidden="true"><span>Item</span><span>Quantity</span><span>Price each</span><span /></div>
            {r.items.map((item, i) => (
              <ItemRow key={item.id} item={item} n={i + 1} onChange={(change) => setItem(item.id, change)} onRemove={() => set({ items: r.items.filter((x) => x.id !== item.id) })} />
            ))}
          </div>
          <button type="button" className="secondary" onClick={() => set({ items: [...r.items, newItem()] })}>Add item</button>
        </section>
      ) },
      { name: 'Payment', form: (
        <section>
          <h2>Payment</h2>
          <div className="grid">
            <TextField label="Discount" inputMode="decimal" value={r.discount} onChange={(discount) => set({ discount })} />
            <TextField label="Paid by" value={r.payment} onChange={(payment) => set({ payment })} />
            <TextField label="Tax name" value={r.taxName} onChange={(taxName) => set({ taxName })} />
            <TextField label="Tax rate (%)" inputMode="decimal" value={r.taxRate} onChange={(taxRate) => set({ taxRate })} />
          </div>
          <Choice label="Prices" value={r.taxIncluded ? 'in' : 'out'} options={[['out', 'Tax is added on top'], ['in', 'Tax is already included']]} onChange={(v) => set({ taxIncluded: v === 'in' })} />
          <Choice label="Currency" value={r.currency} options={currencyOptions} onChange={(currency) => set({ currency })} />
        </section>
      ) },
      { name: 'Details', form: (
        <section>
          <h2>Receipt details</h2>
          <div className="grid">
            <TextField label="Receipt number" value={r.number} onChange={(number) => set({ number })} />
            <TextField label="Date" type="datetime-local" value={r.date} onChange={(date) => set({ date })} hint="Leave empty to use the time of printing." />
            <TextField label="Customer" value={r.customer} onChange={(customer) => set({ customer })} />
          </div>
          <Choice label="QR code" value={r.qr} options={[['none', 'None'], ['link', 'Link'], ['upi', 'UPI payment']]} onChange={(qr) => set({ qr })} />
          {r.qr === 'link' && <TextField label="Link" value={r.link} onChange={(link) => set({ link })} placeholder="https://" />}
          {r.qr === 'upi' && <TextField label="UPI ID" value={r.upiId} onChange={(upiId) => set({ upiId })} placeholder="shop@bank" hint="The code asks for the exact total. Scan one yourself before using it with customers." />}
        </section>
      ) },
      { name: 'Store', form: (
        <section>
          <h2>Your store</h2>
          <div className="grid">
            <TextField label="Store name" value={r.store} onChange={(store) => set({ store })} />
            <TextField label="Phone" type="tel" value={r.phone} onChange={(phone) => set({ phone })} />
            <TextField label="Tax or registration number" value={r.taxId} onChange={(taxId) => set({ taxId })} />
          </div>
          <TextArea label="Address" value={r.address} onChange={(address) => set({ address })} />
          <TextArea label="Message at the bottom" value={r.footer} onChange={(footer) => set({ footer })} />
        </section>
      ) },
      look.textSection,
      ...look.sections,
    ],
  };
}

export function useLabelPage(settings: Settings): Page {
  const look = useLook('label', settings);
  const [l, set] = useStored<Label>('label', {
    name: '', price: '', currency: 'INR', note: '', code: '', codeType: 'barcode', height: 0,
  });
  return {
    heatKind: 'text',
    render: () => {
      if (!l.name.trim() && !l.price.trim() && !l.code.trim() && !l.note.trim()) throw new LayoutError('Enter a product to see its label.');
      return renderLabel(l, look.value);
    },
    key: `${JSON.stringify(l)}${look.key}`,
    sections: [
      { name: 'Product', form: (
        <section>
          <h2>Product</h2>
          <TextField label="Name" value={l.name} onChange={(name) => set({ name })} />
          <div className="grid">
            <TextField label="Price" inputMode="decimal" value={l.price} onChange={(price) => set({ price })} />
            <TextField label="Extra line" value={l.note} onChange={(note) => set({ note })} />
          </div>
          <Choice label="Currency" value={l.currency} options={currencyOptions} onChange={(currency) => set({ currency })} />
        </section>
      ) },
      { name: 'Code', form: (
        <section>
          <h2>Code</h2>
          <Choice label="Type" value={l.codeType} options={[['barcode', 'Barcode'], ['qr', 'QR code'], ['none', 'None']]} onChange={(codeType) => set({ codeType })} />
          {l.codeType !== 'none' && (
            <TextField label="Product code" value={l.code} onChange={(code) => set({ code })} hint={l.codeType === 'barcode' ? 'A 13-digit number prints as a retail EAN barcode. Anything else prints as Code 128.' : undefined} />
          )}
        </section>
      ) },
      { name: 'Size', form: (
        <section>
          <h2>Label size</h2>
          <Choice label="Width and height" value={l.height} options={[[0, 'Fit to content'], [30, `${PAPER_MM} × 30 mm`], [40, `${PAPER_MM} × 40 mm`], [50, `${PAPER_MM} × 50 mm`]]} onChange={(height) => set({ height })} />
          <p className="hint">For pre-cut stickers, pick their height and set the extra paper {onAndroid ? 'under Printer, Paper' : 'in Printer setup'} to match the gap between them.</p>
        </section>
      ) },
      look.textSection,
      ...look.sections,
    ],
  };
}

export function useQrPage(settings: Settings): Page {
  const look = useLook('qr', settings);
  const [q, set] = useStored<QrDocument>('qr', {
    kind: 'text', text: '', upiId: '', upiName: '', upiAmount: '', wifiName: '', wifiPassword: '', title: '', caption: '', size: 'medium',
  });
  return {
    heatKind: 'text',
    render: () => renderQr(q, look.value),
    key: `${JSON.stringify(q)}${look.key}`,
    sections: [
      { name: 'What it opens', form: (
        <section>
          <h2>What it opens</h2>
          <Choice label="Type" value={q.kind} options={[['text', 'Link or text'], ['upi', 'UPI payment'], ['wifi', 'Wi-Fi']]} onChange={(kind) => set({ kind })} />
          {q.kind === 'text' && <TextArea label="Link or text" value={q.text} onChange={(text) => set({ text })} />}
          {q.kind === 'upi' && (
            <div className="grid">
              <TextField label="UPI ID" value={q.upiId} onChange={(upiId) => set({ upiId })} placeholder="shop@bank" />
              <TextField label="Name shown to the payer" value={q.upiName} onChange={(upiName) => set({ upiName })} />
              <TextField label="Amount (₹)" inputMode="decimal" value={q.upiAmount} onChange={(upiAmount) => set({ upiAmount })} hint="Leave empty to let the payer type it." />
            </div>
          )}
          {q.kind === 'wifi' && (
            <div className="grid">
              <TextField label="Wi-Fi name" value={q.wifiName} onChange={(wifiName) => set({ wifiName })} />
              <TextField label="Wi-Fi password" value={q.wifiPassword} onChange={(wifiPassword) => set({ wifiPassword })} hint="Saved in this browser. Anyone who scans the code can read it." />
            </div>
          )}
        </section>
      ) },
      { name: 'Around the code', form: (
        <section>
          <h2>Around the code</h2>
          <div className="grid">
            <TextField label="Text above" value={q.title} onChange={(title) => set({ title })} />
            <TextField label="Text below" value={q.caption} onChange={(caption) => set({ caption })} />
          </div>
          <Choice label="Size" value={q.size} options={[['small', 'Small'], ['medium', 'Medium'], ['large', 'Full width']]} onChange={(size) => set({ size })} />
        </section>
      ) },
      look.textSection,
      ...look.sections,
    ],
  };
}

interface PictureDoc {
  type: 'picture' | 'graphic';
  graphic: GraphicId;
  style: PictureStyle;
  brightness: number;
  contrast: number;
}

export function usePicturePage(settings: Settings): Page {
  const file = usePictureFile('picture-file');
  const [turned, setTurned] = useState(false);
  const [p, set] = useStored<PictureDoc>('picture', { type: 'picture', graphic: 'heart', style: 'smooth', brightness: 10, contrast: 10 });
  const [border, setBorder] = useStored<Pick<Look, 'border'>>('picture-border', { border: 'none' });

  return {
    // A graphic is solid black, which needs the crisp text heat rather than the photo heat.
    heatKind: p.type === 'graphic' ? 'text' : 'picture',
    render: () => renderPicture(
      p.type === 'graphic' ? { type: 'graphic', id: p.graphic } : { type: 'picture', source: file.source },
      turned, p, { marginLeft: settings.marginLeft, marginRight: settings.marginRight, border: border.border, art: null, textScale: 1, oneLine: false },
    ),
    key: `${JSON.stringify(p)}${turned}${file.version}${border.border}`,
    sections: [
      { name: 'What to print', form: (
        <section>
          <h2>What to print</h2>
          <Choice label="Type" value={p.type} options={[['picture', 'My picture'], ['graphic', 'Built-in graphic']]} onChange={(type) => set({ type })} />
          {p.type === 'picture' ? <PictureDrop file={file} /> : <GraphicPicker value={p.graphic} onChange={(graphic) => set({ graphic })} />}
        </section>
      ) },
      ...(p.type === 'picture' ? [{ name: 'Style', form: (
        <section>
          <h2>How it prints</h2>
          <Choice label="Style" value={p.style} options={[['smooth', 'Smooth photo'], ['punchy', 'High-contrast photo'], ['lineart', 'Logo or drawing']]} onChange={(style) => set({ style })} />
          <Slider label="Brightness" min={-100} max={100} value={p.brightness} onChange={(brightness) => set({ brightness })} />
          <Slider label="Contrast" min={-100} max={100} value={p.contrast} onChange={(contrast) => set({ contrast })} />
          <Choice label="Direction" value={turned ? 'turned' : 'upright'} options={[['upright', 'Upright'], ['turned', 'Sideways, larger']]} onChange={(v) => setTurned(v === 'turned')} />
        </section>
      ) }] : []),
      { name: 'Border', form: (
        <section>
          <h2>Border</h2>
          <BorderPicker value={border.border} onChange={(id) => setBorder({ border: id })} />
        </section>
      ) },
    ],
  };
}

/** Hand a drawing to the person as a PNG file. */
export async function savePng(canvas: HTMLCanvasElement, name: string) {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return;
  await saveFile(name, 'png', blob);
}

type PlateStyle = 'engraving' | 'lines';
interface LineArtDoc extends LineArtOptions {
  from: 'library' | 'mine';
  /** The drawing chosen from the library. */
  item: string;
  labels: LabelMode;
  plateStyle: PlateStyle;
  /** Names in a key under the plate, or the book's own small lettering. */
  plateLabels: PlateMode | 'book';
  title: boolean;
  turned: boolean;
  strips: number;
  border: Look['border'];
}
/** The choice made on the old Diagrams page, so nobody has to find their drawing again. */
const oldDiagram = (): string => {
  try {
    return JSON.parse(localStorage.getItem('diagram') ?? '{}').id ?? 'heart';
  } catch {
    return 'heart';
  }
};
/** Pixels per unit for a saved diagram: about 2,000 wide, enough for a full page. */
const SAVE_SCALE = 5.5;
const ENGRAVING: PictureOptions = { style: 'punchy', brightness: 8, contrast: 22 };

export function useLineArtPage(settings: Settings): Page {
  const file = usePictureFile('lineart-file');
  const [d, set] = useStored<LineArtDoc>('lineart', {
    from: 'library', item: oldDiagram(), labels: 'names', plateStyle: 'engraving', plateLabels: 'names', title: true,
    detail: 55, thickness: 2, edges: true, cleanup: 35, turned: false, strips: 1, border: 'none',
  });
  const [saving, setSaving] = useState(false);
  const drawing = d.from === 'library' ? drawingOf(d.item) : null;
  const plate = usePlate(drawing?.plate);
  const source = drawing ? plate.source : file.source;
  /** Line controls apply to anything that is converted, which a drawn diagram never is. */
  const converts = !drawing?.diagram && (!drawing || d.plateStyle === 'lines');

  /** A key fits one upright strip. Larger prints use the book's lettering, which is readable there. */
  const hasKey = !!drawing?.plate && plate.text.k.length > 0;
  const keyed = hasKey && d.strips === 1 && !d.turned;
  const paperWide = DOTS_WIDE - settings.marginLeft - settings.marginRight;
  const strips = drawing?.plate && source ? stripsToRead(plate.text, d.turned ? source.height : source.width, paperWide) : 1;
  const tooSmall = !!drawing?.plate && plate.text.h > 0 && d.strips < strips && !(keyed && d.plateLabels !== 'book');

  function artwork(): Artwork {
    if (drawing?.diagram) return { kind: 'diagram', diagram: drawing.diagram, labels: d.labels };
    if (!source) {
      throw new LayoutError(
        !drawing ? 'Choose a picture to convert, or pick a drawing from the library.'
        : plate.missing ? 'This plate has not been downloaded yet. Pick another one for now.' : 'Loading the plate…',
      );
    }
    const options = converts ? d : ENGRAVING;
    return keyed && d.plateLabels !== 'book' ? { kind: 'plate', source, names: plate.text.k, mode: d.plateLabels, options } : { kind: 'image', source, options };
  }

  /** The drawing at its own size, for documents and slides. */
  async function saveFullSize() {
    setSaving(true);
    // Let the button show that it is working before the page is busy.
    await new Promise((resolve) => setTimeout(resolve, 30));
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    if (drawing?.diagram) {
      canvas.width = Math.ceil(DIAGRAM_WIDTH * SAVE_SCALE);
      canvas.height = Math.ceil(drawing.diagram.height * SAVE_SCALE);
      // White, because the drawings use it to hide lines that pass behind others.
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      drawDiagram(ctx, drawing.diagram, d.labels, SAVE_SCALE);
    } else if (source) {
      canvas.width = source.width;
      canvas.height = source.height;
      ctx.drawImage(source.image, 0, 0);
      if (converts) {
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const lines = toLineArt(pixels, d, d.turned ? Math.round((DOTS_WIDE * source.width) / source.height) : DOTS_WIDE);
        lines.forEach((black, i) => pixels.data.set([0, 0, 0, black ? 255 : 0], i * 4));
        ctx.putImageData(pixels, 0, 0);
      }
    }
    await savePng(canvas, drawing ? `${drawing.id}${drawing.diagram && d.labels === 'blank' ? '-to-fill-in' : ''}` : 'line-art');
    setSaving(false);
  }

  return {
    // An engraving is shaded with dots, which need the gentler picture heat.
    heatKind: converts || drawing?.diagram ? 'text' : 'picture',
    render: () => renderArtwork(artwork(), { title: drawing && d.title ? drawing.name : '', turned: d.turned, strips: d.strips }, {
      marginLeft: settings.marginLeft, marginRight: settings.marginRight, border: d.border, art: null, textScale: 1, oneLine: false,
    }),
    key: `${JSON.stringify(d)}${file.version}${!!source}${plate.missing}`,
    sections: [
      { name: 'What to print', form: (
        <section>
          <h2>What to print</h2>
          <Choice label="From" value={d.from} options={[['library', 'Drawing library'], ['mine', 'My own picture']]} onChange={(from) => set({ from })} />
          {drawing
            ? <DrawingPicker value={d.item} onChange={(item) => set({ item })} />
            : (
              <>
                <p>Turns a coloured or shaded picture into black lines. It works best on diagrams and illustrations. Photos need a plain background.</p>
                <PictureDrop file={file} />
              </>
            )}
          {drawing?.plate && <p className="hint">Plate {drawing.plate.n} of Gray’s Anatomy, 1918, in the public domain. A few names have changed since then.</p>}
          {drawing?.diagram && <p className="hint">A simplified teaching drawing. Check it against your textbook before an exam.</p>}
        </section>
      ) },
      { name: 'Look', form: (
        <section>
          <h2>How it looks</h2>
          {drawing?.diagram && <Choice label="Labels" value={d.labels} options={[['names', 'Names'], ['blank', 'Blanks to fill in'], ['none', 'No labels']]} onChange={(labels) => set({ labels })} />}
          {keyed && <Choice label="Labels" value={d.plateLabels} options={[['names', 'Numbered, names below'], ['blank', 'Blanks to fill in'], ['book', 'As in the book']]} onChange={(plateLabels) => set({ plateLabels })} />}
          {keyed && d.plateLabels !== 'book' && <p className="hint">Names were read from the book by computer. Any it could not read for certain stay in small print on the drawing.</p>}
          {drawing?.plate && <Choice label="Style" value={d.plateStyle} options={[['engraving', 'Shaded, as in the book'], ['lines', 'Lines only']]} onChange={(plateStyle) => set({ plateStyle })} />}
          {converts && (
            <>
              <Choice label="Draw" value={d.edges ? 'both' : 'lines'} options={[['both', 'Outlines and colour edges'], ['lines', 'Only lines already there']]} onChange={(v) => set({ edges: v === 'both' })} />
              <Slider label="Detail" min={1} max={100} value={d.detail} onChange={(detail) => set({ detail })} />
              <Slider label="Line thickness" min={1} max={5} value={d.thickness} onChange={(thickness) => set({ thickness })} />
              <Slider label="Remove specks" min={0} max={100} value={d.cleanup} onChange={(cleanup) => set({ cleanup })} />
            </>
          )}
          {drawing && <Choice label="Title" value={d.title ? 'on' : 'off'} options={[['on', 'Show'], ['off', 'Hide']]} onChange={(v) => set({ title: v === 'on' })} />}
        </section>
      ) },
      { name: 'Size', form: (
        <section>
          <h2>Size</h2>
          <Choice label="Width" value={d.strips} options={[[1, '1 strip, 50 mm'], [2, '2 strips, large'], [3, '3 strips, poster']]} onChange={(strips) => set({ strips })} />
          {tooSmall && (
            <div className="advice">
              <p>The names on this plate print too small to read at this size.{hasKey && !keyed ? ' Upright on 1 strip, they print in large type below the drawing.' : ''}</p>
              <button type="button" className="secondary" onClick={() => set({ strips })}>Print on {strips} strips</button>
            </div>
          )}
          <p className="hint">{d.strips === 1 ? 'Small lettering is easier to read on 2 or 3 strips.' : 'Prints one strip after another. Cut along the dashed lines, trim the sides, then tape the strips together from left to right.'}</p>
          <Choice label="Direction" value={d.turned ? 'turned' : 'upright'} options={[['upright', 'Upright'], ['turned', 'Sideways']]} onChange={(v) => set({ turned: v === 'turned' })} />
        </section>
      ) },
      { name: 'Save', form: (
        <section>
          <h2>Use it in a project</h2>
          <button type="button" className="secondary" disabled={saving || (!drawing?.diagram && !source)} onClick={() => void saveFullSize()}>{saving ? 'Saving…' : 'Save full-size picture'}</button>
          <p className="hint">Saves a PNG for a document, slide or poster.</p>
        </section>
      ) },
      ...(d.strips === 1 ? [{ name: 'Border', form: (
        <section>
          <h2>Border</h2>
          <BorderPicker value={d.border} onChange={(border) => set({ border })} />
        </section>
      ) }] : []),
    ],
  };
}

const TEXT_PRESETS = [[16, 'Tiny'], [22, 'Small'], [28, 'Medium'], [38, 'Large'], [64, 'Huge']] as const;

export function useTextPage(settings: Settings): Page {
  const look = useLook('text', settings);
  const [t, set] = useStored<TextDocument>('text', {
    text: '', lines: [], size: 28, bold: false, align: 'left', oneLine: true, sideways: false,
  });
  const shared = printedLines(t, look.value).find((line) => !line.own);
  const fitted = t.oneLine && !t.sideways && shared ? Math.max(MIN_TEXT, shared.size) : t.size;
  const changed = t.lines.some((line) => Object.values(line).some((v) => v !== undefined));
  return {
    heatKind: 'text',
    render: () => renderText(t, look.value),
    key: `${JSON.stringify(t)}${look.key}`,
    sections: [
      { name: 'Write', form: (
        <section>
          <h2>Text</h2>
          <TextEditor doc={t} look={look.value} size={fitted} onChange={set} />
          {changed && <p className="hint">The settings below are for the rest of the text. Lines you changed above keep what you gave them.</p>}
          <Choice label="Size" value={t.size} options={TEXT_PRESETS} onChange={(size) => set({ size })} />
          <ExactSlider
            label="Exact size" min={MIN_TEXT} max={MAX_TEXT} value={t.size} onChange={(size) => set({ size })}
            hint={fitted < t.size ? `Prints at size ${fitted}, the largest that keeps your longest line whole.` : undefined}
          />
          <Choice label="Direction" value={t.sideways ? 'along' : 'across'} options={[['across', 'Across the paper'], ['along', 'Sideways, along the paper']]} onChange={(v) => set({ sideways: v === 'along' })} />
          {t.sideways
            ? <p className="hint">Best for long codes. Lines never wrap and can be up to 50 cm long.{look.value.art && ' The picture at the top is left out.'}</p>
            : <Choice label="Long lines" value={t.oneLine ? 'fit' : 'wrap'} options={[['fit', 'Shrink to fit one line'], ['wrap', 'Continue on the next line']]} onChange={(v) => set({ oneLine: v === 'fit' })} />}
          <Choice label="Weight" value={t.bold ? 'bold' : 'regular'} options={[['regular', 'Regular'], ['bold', 'Bold']]} onChange={(v) => set({ bold: v === 'bold' })} />
          <Choice label="Alignment" value={t.align} options={[['left', 'Left'], ['center', 'Centre'], ['right', 'Right']]} onChange={(align) => set({ align })} />
        </section>
      ) },
      ...look.sections,
    ],
  };
}

function About() {
  const u = useSyncExternalStore(updates.subscribe, updates.getState);
  const [problem, setProblem] = useState('');
  const says = {
    off: 'This copy was built without automatic updates.', idle: '', checking: 'Checking…', current: 'You have the latest version.',
    downloading: `Downloading version ${u.version}…`, available: `Version ${u.version} is available.`, ready: `Version ${u.version} is ready to install.`,
    installing: 'Installing…', failed: u.error ?? '',
  }[u.phase];
  return (
    <section>
      <h2>Print Studio {u.current}</h2>
      {says && <p role="status">{says}</p>}
      {!['off', 'available', 'ready'].includes(u.phase) && (
        <button type="button" className="secondary" disabled={!['idle', 'current', 'failed'].includes(u.phase)} onClick={() => void updates.check()}>Check for updates</button>
      )}
      {u.phase !== 'off' && u.allowed && (
        <p className="hint">
          {onAndroid
            ? `New versions download by themselves on Wi-Fi. ${u.quiet ? 'They install a minute after you leave the app, never during a print.' : 'This phone asks you before each one installs, so press “Update now” when you see it.'} Print Studio closes while it updates.`
            : 'New versions download by themselves. They install when you close the app, never during a print.'}
        </p>
      )}
      {u.phase !== 'off' && !u.allowed && (
        <>
          <button type="button" className="secondary" onClick={() => updates.allow().catch((e) => setProblem(String(e)))}>Let it update itself</button>
          <p className="hint">{problem || 'Opens the phone’s settings. Turn on “Allow from this source” there, then come back.'}</p>
        </>
      )}
    </section>
  );
}

export function useSetupPage(settings: Settings, set: (change: Partial<Settings>) => void): Page {
  const [test, setTest] = useState<'strip' | HeatKind>('strip');
  // Before there was a switch, 0 mm was how to turn it off.
  const pullsBack = settings.pullBack && settings.backMm > 0;
  const look: Look = { marginLeft: settings.marginLeft, marginRight: settings.marginRight, border: 'none', art: null, textScale: 1, oneLine: false };
  return {
    heatKind: test === 'picture' ? 'picture' : 'text',
    render: () => (test === 'strip' ? renderTestStrip(look) : renderHeatTest(test, look).bitmap),
    heatSteps: test === 'strip' ? undefined : () => renderHeatTest(test, look).heat,
    key: test,
    sections: [
      { name: 'Test', form: (
        <section>
          <h2>Print a test</h2>
          <Choice label="Test" value={test} options={[['strip', 'Edges and sharpness'], ['text', 'Text and line heat'], ['picture', 'Picture heat']]} onChange={setTest} />
          <p className="hint">
            {test === 'strip'
              ? 'The ruler has a mark every 1 mm and a longer one every 5 mm, counted from each side of the 48 mm the printer can reach.'
              : `This prints the same sample at all ${HEAT_LEVELS} heat levels. Pick the lowest one that looks solid and sharp, then set it ${onAndroid ? 'under Heat' : 'below'}.`}
          </p>
        </section>
      ) },
      { name: 'Heat', form: (
        <section>
          <h2>Heat</h2>
          <Slider label="Text and lines" unit={` of ${HEAT_LEVELS}`} min={1} max={HEAT_LEVELS} value={settings.heatText} onChange={(heatText) => set({ heatText })} />
          <p className="hint">Used for receipts, labels, QR codes, text, borders and graphics. Raise it if thin lines look grey or broken. Lower it if small letters fill in. Levels 8 to 10 suit paper that prints pale. They use more battery.</p>
          <Slider label="Pictures" unit={` of ${HEAT_LEVELS}`} min={1} max={HEAT_LEVELS} value={settings.heatPicture} onChange={(heatPicture) => set({ heatPicture })} />
          <p className="hint">Used for photos. Lower it if dark areas lose detail.</p>
        </section>
      ) },
      { name: 'Paper', form: (
        <section>
          <h2>{PAPER_MM} mm paper</h2>
          <Slider label="Left margin" unit=" mm" min={0} max={8} step={0.5} value={settings.marginLeft / 8} onChange={(mm) => set({ marginLeft: mm * 8 })} />
          <Slider label="Right margin" unit=" mm" min={0} max={8} step={0.5} value={settings.marginRight / 8} onChange={(mm) => set({ marginRight: mm * 8 })} />
          <p className="hint">If ruler marks are missing on one side of the test strip, set that margin to at least the number missing.</p>
          <Slider label="Extra paper after printing" unit=" mm" min={0} max={20} value={settings.feedMm} onChange={(feedMm) => set({ feedMm })} />
          <p className="hint">Increase this if the last line stays inside the printer when you tear.</p>
          <Switch label="Pull paper back before printing" on={pullsBack} onChange={(pullBack) => set({ pullBack, backMm: settings.backMm || DEFAULT_SETTINGS.backMm })} />
          {pullsBack && <Slider label="Pull back by" unit=" mm" min={1} max={10} value={settings.backMm} onChange={(backMm) => set({ backMm })} />}
          <p className="hint">
            {pullsBack
              ? 'Uses the blank paper left after you tear. Lower this, or turn it off, if the paper slips out of the roller or the top of a print is missing.'
              : 'The paper only moves forward. Each print starts with the blank paper left after you tear.'}
          </p>
        </section>
      ) },
      ...(inApp ? [{ name: 'About', form: <About /> }] : []),
    ],
  };
}
