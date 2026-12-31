import { useRef, useState, type ButtonHTMLAttributes, type ChangeEvent, type KeyboardEvent } from 'react';
import { keepStyles, printedLines, type LineStyle, type TextDocument } from '../print/documents';
import { MAX_TEXT, MIN_TEXT, PRINT_FONT, TAB, type Align, type Look } from '../print/sheet';
import { onAndroid } from '../core/native';
import { Field } from './fields';

/** How much one press of Larger or Smaller changes a line. */
const STEP = 1.15;
/** From Phosphor Icons (MIT), like the graphics. The first two add a sign to its letter A. */
const ICONS = {
  smaller: 'M90.86,50.89a12,12,0,0,0-21.72,0l-64,136a12,12,0,0,0,21.71,10.22L42.44,164h75.12l15.58,33.11a12,12,0,0,0,21.72-10.22ZM53.74,140,80,84.18,106.27,140ZM172,60h64a12,12,0,0,1,0,24H172a12,12,0,0,1,0-24Z',
  larger: 'M90.86,50.89a12,12,0,0,0-21.72,0l-64,136a12,12,0,0,0,21.71,10.22L42.44,164h75.12l15.58,33.11a12,12,0,0,0,21.72-10.22ZM53.74,140,80,84.18,106.27,140ZM172,60h64a12,12,0,0,1,0,24H172a12,12,0,0,1,0-24ZM192,40a12,12,0,0,1,24,0v64a12,12,0,0,1-24,0Z',
  bold: 'M185.08,114.46A48,48,0,0,0,148,36H80A12,12,0,0,0,68,48V200a12,12,0,0,0,12,12h80a52,52,0,0,0,25.08-97.54ZM92,60h56a24,24,0,0,1,0,48H92Zm68,128H92V132h68a28,28,0,0,1,0,56Z',
  left: 'M28,64A12,12,0,0,1,40,52H216a12,12,0,0,1,0,24H40A12,12,0,0,1,28,64Zm12,52H168a12,12,0,0,0,0-24H40a12,12,0,0,0,0,24Zm176,16H40a12,12,0,0,0,0,24H216a12,12,0,0,0,0-24Zm-48,40H40a12,12,0,0,0,0,24H168a12,12,0,0,0,0-24Z',
  center: 'M28,64A12,12,0,0,1,40,52H216a12,12,0,0,1,0,24H40A12,12,0,0,1,28,64ZM64,92a12,12,0,0,0,0,24H192a12,12,0,0,0,0-24Zm152,40H40a12,12,0,0,0,0,24H216a12,12,0,0,0,0-24Zm-24,40H64a12,12,0,0,0,0,24H192a12,12,0,0,0,0-24Z',
  right: 'M28,64A12,12,0,0,1,40,52H216a12,12,0,0,1,0,24H40A12,12,0,0,1,28,64ZM216,92H88a12,12,0,0,0,0,24H216a12,12,0,0,0,0-24Zm0,40H40a12,12,0,0,0,0,24H216a12,12,0,0,0,0-24Zm0,40H88a12,12,0,0,0,0,24H216a12,12,0,0,0,0-24Z',
  tab: 'M184.49,119.51a12,12,0,0,1,0,17l-72,72a12,12,0,0,1-17-17L147,140H32a12,12,0,0,1,0-24H147L95.51,64.49a12,12,0,0,1,17-17ZM216,28a12,12,0,0,0-12,12V216a12,12,0,0,0,24,0V40A12,12,0,0,0,216,28Z',
  undo: 'M228,128a100,100,0,0,1-98.66,100H128a99.39,99.39,0,0,1-68.62-27.29,12,12,0,0,1,16.48-17.45,76,76,0,1,0-1.57-109c-.13.13-.25.25-.39.37L54.89,92H72a12,12,0,0,1,0,24H24a12,12,0,0,1-12-12V56a12,12,0,0,1,24,0V76.72L57.48,57.06A100,100,0,0,1,228,128Z',
  clear: 'M216,204H141l86.84-86.84a28,28,0,0,0,0-39.6L186.43,36.19a28,28,0,0,0-39.6,0L28.19,154.82a28,28,0,0,0,0,39.6l30.06,30.07A12,12,0,0,0,66.74,228H216a12,12,0,0,0,0-24ZM163.8,53.16a4,4,0,0,1,5.66,0l41.38,41.38a4,4,0,0,1,0,5.65L160,151l-47-47ZM71.71,204,45.16,177.45a4,4,0,0,1,0-5.65L96,121l47,47-36,36Z',
};
const ALIGNMENTS = [['left', 'Align left'], ['center', 'Centre'], ['right', 'Align right']] as const satisfies readonly (readonly [Align, string])[];

const Tool = ({ icon, name, ...rest }: { icon: keyof typeof ICONS; name: string } & ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" aria-label={name} title={name} {...rest}>
    <svg viewBox="0 0 256 256" aria-hidden="true"><path d={ICONS[icon]} /></svg>
  </button>
);

/** Typed through the browser, so Ctrl+Z still works. */
const type = (text: string) => document.execCommand('insertText', false, text);

function insertTab(box: HTMLTextAreaElement) {
  const { value, selectionStart: from, selectionEnd: to } = box;
  if (!value.slice(from, to).includes('\n')) return type('\t');
  // Several lines move in together instead of being replaced.
  const start = value.slice(0, from).lastIndexOf('\n') + 1;
  box.setSelectionRange(start, to);
  type(value.slice(start, to).replace(/^(?=.)/gm, '\t'));
  box.setSelectionRange(start, box.value.length - (value.length - to));
}

/** A text box with tools that change the lines the cursor is on. */
export function TextEditor({ doc, look, size: shared, onChange }: {
  doc: TextDocument;
  look: Look;
  /** What lines without a size of their own print at. */
  size: number;
  onChange: (change: Partial<TextDocument>) => void;
}) {
  const [[from, to], setSelection] = useState([0, 0]);
  const leaving = useRef(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const inBox = (work: (box: HTMLTextAreaElement) => void) => () => {
    if (document.activeElement !== box.current) box.current!.focus();
    work(box.current!);
  };
  /** The styles each earlier text had, for when Ctrl+Z brings it back. */
  const earlier = useRef(new Map<string, LineStyle[]>());

  const typed = doc.text.split('\n');
  const lineAt = (place: number) => doc.text.slice(0, place).split('\n').length - 1;
  const first = lineAt(from);
  // Selecting a whole line also takes its line break, which ends at the start of the next one.
  const last = Math.max(first, lineAt(to > from ? to - 1 : to));
  const picked = Array.from({ length: last - first + 1 }, (_, i) => first + i);

  const sizesIn = (d: TextDocument) => {
    const printed = printedLines(d, look);
    return (i: number) => printed[i]?.size ?? d.lines[i]?.size ?? d.size;
  };
  const size = sizesIn(doc);
  const change = (next: (line: LineStyle, i: number) => LineStyle) =>
    typed.map((_, i) => (i >= first && i <= last ? next(doc.lines[i] ?? {}, i) : doc.lines[i] ?? {}));
  const resized = (by: number) => ({
    // The rest stays at the size it prints at now, even when it was a changed line that held it there.
    size: shared,
    lines: change((line, i) => {
      // Sideways, all lines shrink together to fit, so the printed size is not the one to change.
      const now = doc.sideways ? line.size ?? doc.size : size(i);
      return { ...line, size: Math.min(MAX_TEXT, Math.max(MIN_TEXT, Math.round(now * by))) };
    }),
  });
  const restyle = (next: Partial<TextDocument>) => {
    // Ctrl+Z only brings back text, so it must not undo this change along with it.
    earlier.current.clear();
    onChange(next);
  };

  const larger = resized(STEP);
  const largerSize = sizesIn({ ...doc, ...larger });
  const bold = picked.every((i) => doc.lines[i]?.bold ?? doc.bold);
  const aligned = (align: Align) => picked.every((i) => (doc.lines[i]?.align ?? doc.align) === align);
  const sizes = [...new Set(picked.map((i) => Math.max(MIN_TEXT, size(i))))];

  function edit(e: ChangeEvent<HTMLTextAreaElement>) {
    const { value: text, selectionEnd } = e.target;
    const undone = (e.nativeEvent as InputEvent).inputType?.startsWith('history') && earlier.current.get(text);
    earlier.current.set(doc.text, doc.lines);
    onChange({ text, lines: undone || keepStyles(doc.text, text, selectionEnd, doc.lines) });
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Tab' && !leaving.current && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      insertTab(e.currentTarget);
    }
    // The Linux app's browser engine leaves these keys to the app.
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === 'z' || (key === 'y' && e.ctrlKey))) {
      e.preventDefault();
      document.execCommand(key === 'y' || e.shiftKey ? 'redo' : 'undo');
    }
    leaving.current = e.key === 'Escape';
  }

  return (
    <Field label="What to print" hint={onAndroid ? undefined : 'Tab adds space and lines up columns. To leave the box with the keyboard, press Esc, then Tab.'}>
      {(id) => (
        <>
          {/* Pressing a tool must not take the cursor out of the text. */}
          <div className="tools" role="group" aria-label="Change the selected lines" aria-describedby={`${id}-lines`} onMouseDown={(e) => e.preventDefault()}>
            <div className="segments">
              <Tool icon="smaller" name="Smaller" disabled={picked.every((i) => size(i) <= MIN_TEXT)} onClick={() => restyle(resized(1 / STEP))} />
              <Tool icon="larger" name="Larger" disabled={picked.every((i) => largerSize(i) <= size(i))} onClick={() => restyle(larger)} />
              <Tool icon="bold" name="Bold" aria-pressed={bold} onClick={() => restyle({ lines: change((line) => ({ ...line, bold: !bold === doc.bold ? undefined : !bold })) })} />
            </div>
            <div className="segments">
              {ALIGNMENTS.map(([align, name]) => (
                <Tool key={align} icon={align} name={name} aria-pressed={aligned(align)} onClick={() => restyle({ lines: change((line) => ({ ...line, align: align === doc.align ? undefined : align })) })} />
              ))}
            </div>
            <div className="segments">
              <Tool icon="clear" name="Remove size, bold and alignment" onClick={() => restyle({ lines: change(() => ({})) })} />
            </div>
            {onAndroid && (
              <div className="segments">
                <Tool icon="tab" name="Add a tab, to line up columns" onClick={inBox(insertTab)} />
                <Tool icon="undo" name="Undo typing" onClick={inBox(() => document.execCommand('undo'))} />
              </div>
            )}
          </div>
          <textarea
            ref={box} id={id} rows={9} value={doc.text} onChange={edit} onKeyDown={onKeyDown} onBlur={() => { leaving.current = false; }}
            // The print font and its tab stops, so columns of ordinary lines look the same here as on paper.
            style={{ fontFamily: `"${PRINT_FONT}", sans-serif`, fontSize: '1.125rem', fontWeight: doc.bold ? 700 : 500, tabSize: `${TAB / shared}em` }}
            onSelect={(e) => setSelection([e.currentTarget.selectionStart, e.currentTarget.selectionEnd])}
          />
          <p className="hint" id={`${id}-lines`}>
            {first === last ? `Line ${first + 1}` : `Lines ${first + 1} to ${last + 1}`}: {sizes.length === 1 ? `size ${sizes[0]}` : 'different sizes'}
          </p>
        </>
      )}
    </Field>
  );
}
