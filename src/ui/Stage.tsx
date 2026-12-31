import { useEffect, useRef } from 'react';
import { NativePrinter } from '../core/native';
import { HEAT_LEVELS } from '../core/protocol';
import { canUseBluetooth } from '../core/transport';
import { Battery, Paper, usePrinting, type PrintingProps } from './printing';

/** The paper and printer beside the form, on a computer. */
export function Stage(props: PrintingProps) {
  const { page, settings, setSettings, printer } = props;
  const p = usePrinting(props);
  const { noun, state, busy, looking, copies, setCopies, choices, connect, connectTo, print, saveImage, problem, statusText, bitmap, heatKey, heatName } = p;
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (busy) scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [busy]);

  return (
    <div className="stage">
      <div className="paper-view" ref={scroller} tabIndex={0} role="region" aria-label="Print preview">
        {bitmap
          ? <div className="paper-path"><Paper bitmap={bitmap} noun={noun} feedMm={settings.feedMm} left={busy ? 1 - state.progress : 0} /></div>
          : <p className="no-paper">{p.missing}</p>}
      </div>

      <div className="printer">
        <div className="slot" />
        <div className="printer-status">
          <p role="status">
            <strong>{state.name ?? 'Printer'}</strong>
            <span>{state.notice ?? statusText}</span>
          </p>
          <p className="length">{p.size}</p>
        </div>
        {state.status && state.phase !== 'disconnected' && <Battery status={state.status} />}
        {problem && <p className="problem" role="alert">{problem}</p>}
        {choices.length > 0 && (
          <div className="choices" role="group" aria-label="Paired devices">
            <p>Which one is your printer?</p>
            {choices.map((c) => <button type="button" key={c.id} onClick={() => void connectTo(c)}>{c.name}</button>)}
          </div>
        )}
        {busy && <progress value={state.phase === 'finishing' ? 1 : state.progress} aria-label="Print progress" />}

        <div className="controls">
          {page.heatSteps ? <p className="control heat">This test prints all {HEAT_LEVELS} heat levels.</p> : (
            <label className="control heat">
              {`${heatName}: ${settings[heatKey]} of ${HEAT_LEVELS}`}
              <input type="range" min={1} max={HEAT_LEVELS} value={settings[heatKey]} disabled={busy} onChange={(e) => setSettings({ [heatKey]: Number(e.target.value) })} />
            </label>
          )}
          <label className="control">
            Copies
            <input type="number" min={1} max={20} value={copies} disabled={busy} onChange={(e) => setCopies(Math.min(20, Math.max(1, Math.round(Number(e.target.value)) || 1)))} />
          </label>
          {busy ? (
            <button type="button" className="main" disabled={state.phase === 'finishing'} onClick={() => printer.cancel()}>Stop printing</button>
          ) : printer.canPrint ? (
            <button type="button" className="main" disabled={!bitmap || state.phase === 'connecting'} onClick={() => void print()}>{page.action ?? `Print ${noun}`}</button>
          ) : (
            <button type="button" className="main" disabled={looking || state.phase === 'connecting'} onClick={() => connect('paired')}>{looking ? 'Looking for printers…' : state.phase === 'connecting' ? 'Connecting…' : 'Connect printer'}</button>
          )}
        </div>

        <div className="links">
          <button type="button" onClick={saveImage} disabled={!bitmap}>Save as image</button>
          {printer.canPrint ? (
            <button type="button" disabled={busy} onClick={p.forget}>Use a different printer</button>
          ) : (
            !(printer instanceof NativePrinter) && canUseBluetooth() && <button type="button" disabled={state.phase === 'connecting'} onClick={() => connect('bluetooth')}>Connect without pairing (Chrome only)</button>
          )}
        </div>
      </div>
    </div>
  );
}
