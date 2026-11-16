// The zones tab: every registered zone (the behavior files, BEHAVIORS in packages/walk) with its registered points.
// Zones and points can't be added or removed here, only placed: select a zone to draw or reshape its polygon on the map,
// set its soft edge, and place and drag its points. Each point's live distance and laps are shown as the behaviors get
// them (context.points).
import { LAP_DEFAULTS, type LapSettings } from '@sound-walk/core';
import { BEHAVIORS, type PointDefinition, type WalkValues } from '@sound-walk/walk';
import { parseNumber, useDraft } from './MetadataPanel';
import type { EditMode, Selection } from './useZoneEditing';
import type { Draft, DraftZone, ZoneDraft } from './useZoneDraft';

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
const RESET_LABELS: Record<LapSettings['reset'], string> = { never: 'never', zoneExit: 'on leaving the zone' };

export function ZonesPanel({ zoneDraft, values, selection, onSelect, mode, onMode }: Props) {
  const { draft, parsed, loadErrors } = zoneDraft;
  if (!draft) return null;
  const errors = parsed?.errors ?? [];
  return (
    <div className="rows">
      {loadErrors.length > 0 ? (
        <div className="card problem">
          <span className="label">zone-data.json has problems. Saving leaves these features out:</span>
          <ul>
            {loadErrors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {errors.length > 0 ? (
        <div className="card problem">
          <span className="label">Fix these to save:</span>
          <ul>
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {draft.zones.map((zone) => (
        <ZoneCard
          key={zone.id}
          zone={zone}
          selected={selection === zone.id}
          {...{ zoneDraft, draft, values, onSelect, mode, onMode }}
        />
      ))}
    </div>
  );
}

type CardProps = Omit<Props, 'selection'> & { draft: Draft; selected: boolean };

function ZoneCard({
  zone,
  selected,
  zoneDraft,
  draft,
  values,
  onSelect,
  mode,
  onMode,
}: CardProps & { zone: DraftZone }) {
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
      <button className="zone-head" onClick={() => onSelect(selected ? null : zone.id)} disabled={mode.kind !== 'idle'}>
        <span className="label">{behavior.name}</span>
        <code className="muted small">{zone.id}</code>
        <span className="spacer" />
        {placed ? (
          <span className={`small ${level > 0 ? 'playing' : 'muted'}`}>
            {level > 0 ? `playing · level ${level.toFixed(2)}` : 'silent'}
          </span>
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
                  {mode.ring === 0
                    ? 'Drawing the outline.'
                    : mode.ring > zone.holes.length
                      ? 'Drawing a new hole, inside the outline.'
                      : `Redrawing hole ${mode.ring}.`}{' '}
                  Click the map to add corners. Click the first corner or press Enter to finish, Backspace takes the
                  last one back, Escape cancels.
                </p>
                <div className="input-line">
                  <button className="button" onClick={() => onMode({ kind: 'idle' })}>
                    Cancel
                  </button>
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
                  <button className="button" onClick={() => onMode({ kind: 'draw', ring: 0 })}>
                    {placed ? 'Redraw' : 'Draw polygon'}
                  </button>
                  {placed ? (
                    <button className="button" onClick={() => setZone({ corners: null, holes: [] })}>
                      Remove polygon
                    </button>
                  ) : null}
                </div>
              </>
            )}
          </div>
          {placed ? (
            <div className="section">
              <span className="section-title">Holes</span>
              <p className="small muted">
                Areas cut out of the zone, such as the fields inside a track: silent, and a soft edge ramps in from
                their edges too.
              </p>
              {zone.holes.map((hole, k) => (
                <div key={k} className="input-line">
                  <span className="small">
                    Hole {k + 1} · {hole.length} corners
                  </span>
                  <button
                    className="button"
                    disabled={mode.kind !== 'idle'}
                    onClick={() => onMode({ kind: 'draw', ring: k + 1 })}
                  >
                    Redraw
                  </button>
                  <button
                    className="button"
                    disabled={mode.kind !== 'idle'}
                    onClick={() => setZone({ holes: zone.holes.filter((_, j) => j !== k) })}
                  >
                    Remove
                  </button>
                </div>
              ))}
              {!drawing ? (
                <div className="input-line">
                  <button
                    className="button"
                    disabled={mode.kind !== 'idle'}
                    onClick={() => onMode({ kind: 'draw', ring: zone.holes.length + 1 })}
                  >
                    + Add hole
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
          <div className="section">
            <span className="section-title">Soft edge</span>
            <div className="input-line">
              <input {...softEdge} className="input" inputMode="decimal" />
              <span>m</span>
              <span className="small muted">
                0 is a hard edge; above 0 the level ramps up over that many meters inside.
              </span>
            </div>
          </div>
          <PointsSection registered={behavior.points ?? []} {...{ zoneDraft, draft, values, mode, onMode }} />
        </div>
      ) : null}
    </div>
  );
}

function PointsSection({
  registered,
  zoneDraft,
  draft,
  values,
  mode,
  onMode,
}: Pick<Props, 'zoneDraft' | 'values' | 'mode' | 'onMode'> & { registered: readonly PointDefinition[]; draft: Draft }) {
  return (
    <div className="section">
      <span className="section-title">Points</span>
      {registered.length === 0 ? <p className="small muted">This zone registers no points.</p> : null}
      {registered.map((point) => (
        <PointCard
          key={point.id}
          point={point}
          position={draft.points.find((p) => p.id === point.id)?.position ?? null}
          {...{ zoneDraft, values, mode, onMode }}
        />
      ))}
    </div>
  );
}

function PointCard({
  point,
  position,
  zoneDraft,
  values,
  mode,
  onMode,
}: Pick<Props, 'zoneDraft' | 'values' | 'mode' | 'onMode'> & { point: PointDefinition; position: unknown }) {
  const placing = mode.kind === 'place' && mode.point === point.id;
  const distance = values.distances[point.id];
  const laps = point.kind === 'lap' ? values.laps[point.id] : undefined;
  const settings = point.kind === 'lap' ? { ...LAP_DEFAULTS, ...point.laps } : null;
  const unplace = () =>
    zoneDraft.edit((d) => ({ ...d, points: d.points.map((p) => (p.id === point.id ? { ...p, position: null } : p)) }));
  return (
    <div className="card point">
      <div className="row-head">
        <span>
          <span className="label">{point.name}</span> <code className="muted small">{point.id}</code>{' '}
          <span className={`kind ${point.kind}`}>{point.kind === 'lap' ? 'lap point' : 'distance point'}</span>
        </span>
        {position ? (
          <span className="small muted">
            {distance !== undefined ? `${Math.round(distance)} m away` : ''}
            {laps
              ? ` · ${laps.laps} ${laps.laps === 1 ? 'lap' : 'laps'} + ${Math.round(laps.progress * 100)}%${laps.counting ? '' : ' (not counting here)'}`
              : ''}
          </span>
        ) : (
          <span className="small accent">not placed</span>
        )}
      </div>
      {settings ? (
        <p className="small muted">
          Counts laps {DIRECTION_LABELS[settings.direction].toLowerCase()} between {settings.minRadius} m and{' '}
          {settings.maxRadius === null ? 'any distance' : `${settings.maxRadius} m`}; resets{' '}
          {RESET_LABELS[settings.reset]}.
        </p>
      ) : null}
      {placing ? (
        <div className="input-line">
          <span className="small">Click the map where {point.name} goes (Escape cancels).</span>
          <button className="button" onClick={() => onMode({ kind: 'idle' })}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="input-line">
          <button
            className="button"
            disabled={mode.kind !== 'idle'}
            onClick={() => onMode({ kind: 'place', point: point.id })}
          >
            {position ? 'Move by clicking' : 'Place'}
          </button>
          {position ? (
            <>
              <button className="button" disabled={mode.kind !== 'idle'} onClick={unplace}>
                Remove from map
              </button>
              <span className="small muted">or drag its dot on the map</span>
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}
