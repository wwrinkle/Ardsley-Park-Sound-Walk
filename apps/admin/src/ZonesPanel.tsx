// The zones tab: every registered zone (the behavior files, BEHAVIORS in packages/walk), and the global points. Zones
// can't be added or removed here, only placed: select one to draw or reshape its polygon on the map, set its soft
// edge, and add, move and set up its distance and lap points. Each point's live distance and laps are shown as its
// behavior gets them (context.points).
import { LAP_DEFAULTS, LAP_DIRECTIONS, LAP_RESETS, type LapSettings } from '@sound-walk/core';
import { BEHAVIORS, type WalkValues } from '@sound-walk/walk';
import { parseNumber, useDraft } from './MetadataPanel';
import type { EditMode, Selection } from './useZoneEditing';
import type { Draft, DraftPoint, DraftZone, ZoneDraft } from './useZoneDraft';

type Props = {
  zoneDraft: ZoneDraft;
  values: WalkValues;
  selection: Selection;
  onSelect: (selection: Selection) => void;
  mode: EditMode;
  onMode: (mode: EditMode) => void;
};

const DIRECTION_LABELS: Record<LapSettings['direction'], string> = {
  either: 'Either way',
  clockwise: 'Clockwise',
  counterclockwise: 'Counterclockwise',
};
const RESET_LABELS: Record<LapSettings['reset'], string> = { never: 'Never', zoneExit: 'On leaving the zone' };

export function ZonesPanel({ zoneDraft, values, selection, onSelect, mode, onMode }: Props) {
  const { draft, parsed, loadErrors } = zoneDraft;
  if (!draft) return null;
  const errors = parsed?.errors ?? [];
  return (
    <div className="rows">
      {loadErrors.length > 0 ? (
        <div className="card problem">
          <span className="label">zone-data.json has problems. Saving leaves these features out:</span>
          <ul>{loadErrors.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      ) : null}
      {errors.length > 0 ? (
        <div className="card problem">
          <span className="label">Fix these to save:</span>
          <ul>{errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      ) : null}
      {draft.zones.map((zone) => (
        <ZoneCard
          key={zone.id}
          zone={zone}
          selected={selection?.zone === zone.id}
          {...{ zoneDraft, draft, values, onSelect, mode, onMode }}
        />
      ))}
      <GlobalPoints selected={selection !== null && selection.zone === null} {...{ zoneDraft, draft, values, onSelect, mode, onMode }} />
    </div>
  );
}

type CardProps = Omit<Props, 'selection'> & { draft: Draft; selected: boolean };

function ZoneCard({ zone, selected, zoneDraft, draft, values, onSelect, mode, onMode }: CardProps & { zone: DraftZone }) {
  const behavior = BEHAVIORS.find((b) => b.id === zone.id)!;
  const placed = zone.corners !== null && zone.corners.length >= 3;
  const level = values.zones[zone.id] ?? 0;
  const drawing = selected && mode.kind === 'draw';
  const setZone = (change: Partial<DraftZone>) =>
    zoneDraft.edit((d) => ({ ...d, zones: d.zones.map((z) => (z.id === zone.id ? { ...z, ...change } : z)) }));
  const softEdge = useDraft(String(zone.softEdge), (t) => {
    const n = parseNumber(t);
    if (n !== null && n >= 0) setZone({ softEdge: n });
  });
  return (
    <div className={`card zone${selected ? ' selected' : ''}`}>
      <button className="zone-head" onClick={() => onSelect(selected ? null : { zone: zone.id })} disabled={mode.kind !== 'idle'}>
        <span className="label">{behavior.name}</span>
        <code className="muted small">{zone.id}</code>
        <span className="spacer" />
        {placed ? (
          <span className={`small ${level > 0 ? 'playing' : 'muted'}`}>{level > 0 ? `playing · level ${level.toFixed(2)}` : 'silent'}</span>
        ) : (
          <span className="small accent">not placed</span>
        )}
      </button>
      {selected ? (
        <div className="zone-body">
          <p className="small muted">{behavior.description}</p>
          <div className="section">
            <span className="section-title">Polygon</span>
            {drawing ? (
              <>
                <p className="small">
                  Click the map to add corners. Click the first corner or press Enter to finish, Backspace takes the last
                  one back, Escape cancels.
                </p>
                <div className="input-line">
                  <button className="button" onClick={() => onMode({ kind: 'idle' })}>Cancel</button>
                </div>
              </>
            ) : (
              <>
                <p className="small muted">
                  {placed
                    ? `${zone.corners!.length} corners. Drag a corner to move it, right-click it to delete it; click or drag a midpoint to add one.`
                    : 'Not on the map yet, so it never plays. Draw its polygon to place it.'}
                </p>
                <div className="input-line">
                  <button className="button" onClick={() => onMode({ kind: 'draw' })}>
                    {placed ? 'Redraw' : 'Draw polygon'}
                  </button>
                  {placed ? (
                    <button className="button" onClick={() => setZone({ corners: null })}>Remove polygon</button>
                  ) : null}
                </div>
              </>
            )}
          </div>
          <div className="section">
            <span className="section-title">Soft edge</span>
            <div className="input-line">
              <input {...softEdge} className="input" inputMode="decimal" />
              <span>m</span>
              <span className="small muted">0 is a hard edge; above 0 the level ramps up over that many meters inside.</span>
            </div>
          </div>
          <PointsSection zone={zone.id} {...{ zoneDraft, draft, values, mode, onMode }} />
        </div>
      ) : null}
    </div>
  );
}

function GlobalPoints({ selected, zoneDraft, draft, values, onSelect, mode, onMode }: CardProps) {
  const count = draft.points.filter((p) => p.zone === null).length;
  return (
    <div className={`card zone${selected ? ' selected' : ''}`}>
      <button className="zone-head" onClick={() => onSelect(selected ? null : { zone: null })} disabled={mode.kind !== 'idle'}>
        <span className="label">Global points</span>
        <span className="spacer" />
        <span className="small muted">{count === 1 ? '1 point' : `${count} points`}</span>
      </button>
      {selected ? (
        <div className="zone-body">
          <p className="small muted">
            Points that belong to no zone. Every behavior can read their distance and laps from the walk's values, but
            none gets them as its own points.
          </p>
          <PointsSection zone={null} {...{ zoneDraft, draft, values, mode, onMode }} />
        </div>
      ) : null}
    </div>
  );
}

function PointsSection({
  zone,
  zoneDraft,
  draft,
  values,
  mode,
  onMode,
}: Pick<Props, 'zoneDraft' | 'values' | 'mode' | 'onMode'> & { zone: string | null; draft: Draft }) {
  const points = draft.points.filter((p) => p.zone === zone);
  const placing = mode.kind === 'place';
  return (
    <div className="section">
      <span className="section-title">Points</span>
      {points.length === 0 ? <p className="small muted">None yet.</p> : null}
      {points.map((point) => (
        <PointCard key={point.key} point={point} zoneDraft={zoneDraft} values={values} />
      ))}
      {placing ? (
        <div className="input-line">
          <span className="small">Click the map where the {mode.laps ? 'lap' : 'distance'} point goes (Escape cancels).</span>
          <button className="button" onClick={() => onMode({ kind: 'idle' })}>Cancel</button>
        </div>
      ) : (
        <div className="input-line">
          <button className="button" disabled={mode.kind !== 'idle'} onClick={() => onMode({ kind: 'place', laps: false })}>
            + Distance point
          </button>
          <button className="button" disabled={mode.kind !== 'idle'} onClick={() => onMode({ kind: 'place', laps: true })}>
            + Lap point
          </button>
        </div>
      )}
    </div>
  );
}

function PointCard({ point, zoneDraft, values }: { point: DraftPoint; zoneDraft: ZoneDraft; values: WalkValues }) {
  const setPoint = (change: Partial<DraftPoint>, undoable = true) => {
    const apply = (d: Draft) => ({ ...d, points: d.points.map((p) => (p.key === point.key ? { ...p, ...change } : p)) });
    if (undoable) zoneDraft.edit(apply);
    else zoneDraft.preview(apply);
  };
  const setLaps = (change: Partial<LapSettings>) => setPoint({ laps: { ...(point.laps ?? LAP_DEFAULTS), ...change } });
  const distance = values.distances[point.id];
  const laps = point.laps ? values.laps[point.id] : undefined;
  return (
    <div className="card point">
      <div className="row-head">
        <div className="chips">
          <button className={`chip${point.laps ? '' : ' on'}`} onClick={() => point.laps && setPoint({ laps: null })}>
            Distance
          </button>
          <button className={`chip${point.laps ? ' on' : ''}`} onClick={() => !point.laps && setPoint({ laps: LAP_DEFAULTS })}>
            Lap
          </button>
        </div>
        <span className="small muted">
          {distance !== undefined ? `${Math.round(distance)} m away` : ''}
          {laps ? ` · ${laps.laps} laps + ${Math.round(laps.progress * 100)}%${laps.counting ? '' : ' (not counting)'}` : ''}
        </span>
        <button className="button" onClick={() => zoneDraft.edit((d) => ({ ...d, points: d.points.filter((p) => p.key !== point.key) }))}>
          Remove
        </button>
      </div>
      {/* Typing previews; focusing the field is the undo step, so a whole word undoes at once. */}
      <label className="input-line">
        <span className="field">Name</span>
        <input
          className="input wide"
          value={point.name}
          onFocus={zoneDraft.checkpoint}
          onChange={(e) => setPoint({ name: e.target.value }, false)}
        />
      </label>
      <label className="input-line">
        <span className="field">Id</span>
        <input
          className="input wide mono"
          value={point.id}
          onFocus={zoneDraft.checkpoint}
          onChange={(e) => setPoint({ id: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') }, false)}
        />
      </label>
      {point.laps ? <LapFields laps={point.laps} inZone={point.zone !== null} onChange={setLaps} /> : null}
    </div>
  );
}

function LapFields({ laps, inZone, onChange }: { laps: LapSettings; inZone: boolean; onChange: (change: Partial<LapSettings>) => void }) {
  const min = useDraft(String(laps.minRadius), (t) => {
    const n = parseNumber(t);
    if (n !== null) onChange({ minRadius: n });
  });
  const max = useDraft(laps.maxRadius === null ? '' : String(laps.maxRadius), (t) => {
    const n = parseNumber(t);
    onChange({ maxRadius: t.trim() === '' ? null : n });
  });
  return (
    <>
      <div className="input-line">
        <span className="field">Radius</span>
        <input {...min} className="input narrow" inputMode="decimal" />
        <span>to</span>
        <input {...max} className="input narrow" inputMode="decimal" placeholder="no limit" />
        <span>m</span>
      </div>
      <div className="input-line">
        <span className="field">Direction</span>
        <div className="chips">
          {LAP_DIRECTIONS.map((d) => (
            <button key={d} className={`chip${laps.direction === d ? ' on' : ''}`} onClick={() => onChange({ direction: d })}>
              {DIRECTION_LABELS[d]}
            </button>
          ))}
        </div>
      </div>
      {inZone ? (
        <div className="input-line">
          <span className="field">Reset</span>
          <div className="chips">
            {LAP_RESETS.map((r) => (
              <button key={r} className={`chip${laps.reset === r ? ' on' : ''}`} onClick={() => onChange({ reset: r })}>
                {RESET_LABELS[r]}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}
