// The metadata tab (docs/ARCHITECTURE.md, section 5.1): the DOM twin of the walker's MetadataPanel
// (apps/walker/src/MetadataPanel.tsx), drawn from the same useMetadata rows (@ardsley-park-sound-walk/walk), which hold all the logic.
// Every value is an input; an edited one is tinted with a bar at its left, and offers to revert to the live value,
// which it shows. Edits last for the session only.
import { useState } from 'react';
import type { LngLat } from '@ardsley-park-sound-walk/core';
import type { ChoiceRow, MetadataRow, NumberRow, PositionRow, UnitToggle } from '@ardsley-park-sound-walk/walk';

export function MetadataPanel({ rows, note }: { rows: MetadataRow[]; note?: string | null }) {
  return (
    <div className="rows">
      {rows.map((row) => (
        <Row key={row.id} row={row} />
      ))}
      {note ? <p className="small muted">{note}</p> : null}
    </div>
  );
}

function Row({ row }: { row: MetadataRow }) {
  return (
    <div className={`card${row.edited ? ' edited' : ''}`}>
      <div className="row-head">
        <span className="label">
          {row.label}
          {row.edited ? <span className="accent"> · edited</span> : null}
        </span>
        {row.edited ? (
          <button className="button accent" disabled={!row.canRevert} onClick={row.revert}>
            ↺ Live: {row.live}
          </button>
        ) : (
          <span className="small muted">live</span>
        )}
      </div>
      {row.kind === 'number' ? <NumberInput row={row} /> : null}
      {row.kind === 'position' ? <PositionInput row={row} /> : null}
      {row.kind === 'choice' ? <ChoiceInput row={row} /> : null}
    </div>
  );
}

// A number typed as text, applied on Enter or blur. Until then the live value keeps updating underneath.
export function useDraft(value: string, apply: (text: string) => void) {
  // The draft remembers the value it was typed over: a new value from outside (reverted, a unit switch) drops it.
  const [draft, setDraft] = useState<{ text: string; over: string } | null>(null);
  const text = draft && draft.over === value ? draft.text : null;
  const commit = () => {
    if (text !== null && text !== value) apply(text);
    setDraft(null);
  };
  return {
    value: text ?? value,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDraft({ text: e.target.value, over: value }),
    onBlur: commit,
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => e.key === 'Enter' && commit(),
  };
}

export function parseNumber(text: string): number | null {
  const n = Number(text.trim().replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(n) ? n : null;
}

function NumberInput({ row }: { row: NumberRow }) {
  const text = row.value === null ? '' : row.value.toFixed(row.decimals);
  const draft = useDraft(text, (t) => {
    const n = parseNumber(t);
    if (n !== null) row.set(n);
  });
  return (
    <div className="input-line">
      <input {...draft} className="input" placeholder="—" inputMode="decimal" />
      {row.units ? <UnitButton units={row.units} /> : <span>{row.unit}</span>}
      {row.note ? <span className="muted">{row.note}</span> : null}
    </div>
  );
}

// Both units on one button, the one in use highlighted; pressing switches to the other.
function UnitButton({ units }: { units: UnitToggle }) {
  return (
    <button className="button" onClick={units.toggle}>
      {units.options.map((option, i) => (
        <span key={option} className={i === units.active ? 'unit-on' : 'muted'}>
          {i > 0 ? ' / ' : ''}
          {option}
        </span>
      ))}
    </button>
  );
}

function PositionInput({ row }: { row: PositionRow }) {
  const [lng, lat] = row.value ?? [null, null];
  const set = (next: LngLat) => row.set(next);
  const latDraft = useDraft(lat === null ? '' : lat.toFixed(5), (t) => {
    const n = parseNumber(t);
    if (n !== null && lng !== null && Math.abs(n) <= 90) set([lng, n]);
  });
  const lngDraft = useDraft(lng === null ? '' : lng.toFixed(5), (t) => {
    const n = parseNumber(t);
    if (n !== null && lat !== null && Math.abs(n) <= 180) set([n, lat]);
  });
  return (
    <div className="input-line nowrap">
      <span className="muted">lat</span>
      <input {...latDraft} className="input wide" placeholder="—" inputMode="decimal" />
      <span className="muted">lng</span>
      <input {...lngDraft} className="input wide" placeholder="—" inputMode="decimal" />
    </div>
  );
}

function ChoiceInput({ row }: { row: ChoiceRow }) {
  return (
    <div className="chips">
      {row.options.map((option) => {
        const on = option.value === row.value;
        return (
          <button key={option.value} className={`chip${on ? ' on' : ''}`} onClick={() => !on && row.set(option.value)}>
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
