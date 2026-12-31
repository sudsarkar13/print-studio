import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';

/** State that survives a reload. */
export function useStored<T extends object>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      return { ...initial, ...JSON.parse(localStorage.getItem(key) ?? '{}') };
    } catch {
      return initial;
    }
  });
  const patch = (change: Partial<T>) =>
    setValue((old) => {
      const next = { ...old, ...change };
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Storage is full or blocked: the page still works, it just will not remember.
      }
      return next;
    });
  return [value, patch] as const;
}

export function Field({ label, hint, id: given, children }: { label: string; hint?: string; id?: string; children: (id: string) => ReactNode }) {
  const own = useId();
  const id = given ?? own;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

type TextProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
};
export const TextField = ({ label, hint, onChange, id: given, ...rest }: TextProps) => (
  <Field label={label} hint={hint} id={given}>
    {(id) => <input id={id} type="text" autoComplete="off" {...rest} onChange={(e) => onChange(e.target.value)} />}
  </Field>
);

export const TextArea = ({ label, value, onChange, rows = 2 }: { label: string; value: string; onChange: (v: string) => void; rows?: number }) => (
  <Field label={label}>{(id) => <textarea id={id} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} />}</Field>
);

export function Choice<T extends string | number>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      <div className="segments">
        {options.map(([option, text]) => (
          <label key={option}>
            <input type="radio" name={name} checked={value === option} onChange={() => onChange(option)} />
            <span>{text}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface ItemFields { name: string; quantity: string; price: string }
/** One line of a receipt or sale. The words above the boxes show only on a phone, where there is no table heading. */
export const ItemRow = ({ item, n, fixed, onChange, onRemove }: { item: ItemFields; n: number; /** The name belongs to a saved product. */ fixed?: boolean; onChange: (change: Partial<ItemFields>) => void; onRemove: () => void }) => {
  const called = item.name || `Item ${n}`;
  return (
    <div className="item">
      <input type="text" aria-label={`Item ${n} name`} value={item.name} readOnly={fixed} onChange={(e) => onChange({ name: e.target.value })} />
      <input type="text" inputMode="decimal" aria-label={`${called} quantity`} value={item.quantity} onChange={(e) => onChange({ quantity: e.target.value })} />
      <input type="text" inputMode="decimal" aria-label={`${called} price each`} value={item.price} onChange={(e) => onChange({ price: e.target.value })} />
      <button type="button" className="remove" aria-label={`Remove ${called}`} onClick={onRemove}>×</button>
      <span aria-hidden="true">Quantity</span><span aria-hidden="true">Price each</span>
    </div>
  );
};

export const Switch = ({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) => (
  <label className="switch">
    {label}
    <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
  </label>
);

interface SliderProps {
  label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number; unit?: string;
}
export const Slider = ({ label, value, onChange, min, max, step = 1, unit = '' }: SliderProps) => (
  <Field label={`${label}: ${value}${unit}`}>
    {(id) => <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />}
  </Field>
);

/** A slider with a box for typing the exact number. */
export function ExactSlider({ label, value, onChange, min, max, unit = '', hint }: SliderProps & { hint?: string }) {
  // What is being typed, which may be unfinished: "1" on the way to "18" must not jump to the minimum.
  const [typing, setTyping] = useState<string | null>(null);
  const commit = () => {
    const n = Math.round(Number(typing));
    if (typing?.trim() && Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
    setTyping(null);
  };
  return (
    <Field label={label + (unit && ` (${unit})`)} hint={hint}>
      {(id) => (
        <div className="exact">
          <input type="range" aria-label={`${label} slider`} min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} />
          <input
            id={id} type="text" inputMode="numeric" value={typing ?? value}
            onChange={(e) => {
              setTyping(e.target.value);
              const n = Number(e.target.value);
              if (e.target.value.trim() && Number.isInteger(n) && n >= min && n <= max) onChange(n);
            }}
            onBlur={commit}
            onKeyDown={(e) => e.key === 'Enter' && commit()}
          />
        </div>
      )}
    </Field>
  );
}
