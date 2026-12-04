// The zone preview's page: which zones to hear, and everything a zone can react to, as controls.
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { PrecipitationIntensity, PrecipitationType } from '@ardsley-park-sound-walk/core';
import { DEFAULT_DISTANCE_M, type PreviewControls } from '@ardsley-park-sound-walk/walk/preview-values';
import * as Tone from 'tone';
import { Keyboard } from './Keyboard';
import { levelOf, preview } from './previewEngine';

const PRECIPITATION: (PrecipitationType | 'none')[] = ['none', 'drizzle', 'rain', 'snow', 'ice-pellets', 'hail'];
const INTENSITY: PrecipitationIntensity[] = ['light', 'moderate', 'heavy'];

function Slider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (value: number) => void;
}) {
  const { label, value, min, max, step, unit, onChange } = props;
  return (
    <label className="pv-slider">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <output>
        {value}
        {unit ? ` ${unit}` : ''}
      </output>
    </label>
  );
}

// Where the transport is, while it plays. The transport is Tone's; this only reads it.
function Position({ playing }: { playing: boolean }) {
  const [position, setPosition] = useState('0:0:0');
  useEffect(() => {
    if (!playing) return;
    const read = () => setPosition(String(Tone.getTransport().position).split('.')[0]);
    read();
    const timer = setInterval(read, 100);
    return () => clearInterval(timer);
  }, [playing]);
  return <span className="pv-position">{position}</span>;
}

export function Preview() {
  const state = useSyncExternalStore(preview.subscribe, preview.getSnapshot);
  const { status, behaviors, selected, controls: c, muted, error, zoneErrors, saves } = state;
  const set = (patch: Partial<PreviewControls>) => preview.setControls(patch);
  const playing = status === 'playing';
  const heard = behaviors.filter((b) => selected.includes(b.id));
  const points = heard.flatMap((b) => b.points ?? []);

  return (
    <div className="pv">
      <header className="pv-bar">
        <button
          className="pv-play"
          disabled={status === 'starting'}
          onClick={() => (playing ? preview.stop() : void preview.play())}
        >
          {playing ? '■ Stop' : status === 'starting' ? 'Starting…' : '▶ Play'}
        </button>
        <button onClick={() => preview.setMuted(!muted)} aria-label={muted ? 'Unmute' : 'Mute'}>
          {muted ? '🔇' : '🔊'}
        </button>
        <Position playing={playing} />
        <strong className="pv-title">{heard.map((b) => b.name).join(' + ')}</strong>
        {saves > 0 ? <span className="pv-saves">{saves} saved</span> : null}
      </header>

      {error ? <p className="pv-error">{error}</p> : null}
      {Object.entries(zoneErrors).map(([id, text]) => (
        <p className="pv-error" key={id}>
          {id}: {text}
        </p>
      ))}

      <div className="pv-main">
        <nav className="pv-zones" aria-label="Zones">
          {behaviors.map((b) => (
            <div key={b.id} className={selected.includes(b.id) ? 'pv-zone on' : 'pv-zone'}>
              <input
                type="checkbox"
                checked={selected.includes(b.id)}
                onChange={() => preview.toggleLayer(b.id)}
                aria-label={`Layer ${b.name}`}
              />
              <button onClick={() => preview.solo(b.id)}>{b.name}</button>
            </div>
          ))}
        </nav>

        <section className="pv-controls">
          {heard.map((b) => (
            <div key={b.id}>
              <p className="pv-description">
                <strong>{b.name}.</strong> {b.description}
              </p>
              <Slider
                label="Level"
                value={levelOf(state, b.id)}
                min={0.01}
                max={1}
                step={0.01}
                onChange={(v) => preview.setLevel(b.id, v)}
              />
            </div>
          ))}

          {points.length > 0 ? <h2>Points</h2> : null}
          {points.map((p) => {
            const lap = c.laps[p.id] ?? { laps: 0, progress: 0 };
            return (
              <div key={p.id}>
                <Slider
                  label={`${p.name}: distance`}
                  value={c.distances[p.id] ?? DEFAULT_DISTANCE_M}
                  min={0}
                  max={300}
                  step={1}
                  unit="m"
                  onChange={(v) => preview.setDistance(p.id, v)}
                />
                <Slider
                  label={`${p.name}: direction`}
                  value={c.bearings[p.id] ?? 0}
                  min={-180}
                  max={180}
                  step={5}
                  unit="°"
                  onChange={(v) => preview.setBearing(p.id, v)}
                />
                {p.kind === 'lap' ? (
                  <>
                    <Slider
                      label={`${p.name}: laps`}
                      value={lap.laps}
                      min={0}
                      max={20}
                      step={1}
                      onChange={(laps) => preview.setLap(p.id, { ...lap, laps })}
                    />
                    <Slider
                      label={`${p.name}: progress`}
                      value={lap.progress}
                      min={0}
                      max={0.99}
                      step={0.01}
                      onChange={(progress) => preview.setLap(p.id, { ...lap, progress })}
                    />
                  </>
                ) : null}
              </div>
            );
          })}

          <h2>Walker</h2>
          <Slider
            label="Speed"
            value={c.speedMs}
            min={0}
            max={5}
            step={0.1}
            unit="m/s"
            onChange={(speedMs) => set({ speedMs })}
          />

          <h2>
            <label>
              <input type="checkbox" checked={c.hasWeather} onChange={(e) => set({ hasWeather: e.target.checked })} />{' '}
              Weather
            </label>
          </h2>
          <fieldset disabled={!c.hasWeather}>
            <Slider
              label="Temperature"
              value={c.temperatureC}
              min={-25}
              max={45}
              step={1}
              unit="°C"
              onChange={(temperatureC) => set({ temperatureC })}
            />
            <Slider
              label="Humidity"
              value={c.humidityPercent}
              min={0}
              max={100}
              step={1}
              unit="%"
              onChange={(humidityPercent) => set({ humidityPercent })}
            />
            <Slider
              label="Wind speed"
              value={c.windSpeedMs}
              min={0}
              max={25}
              step={0.5}
              unit="m/s"
              onChange={(windSpeedMs) => set({ windSpeedMs })}
            />
            <Slider
              label="Wind from"
              value={c.windDirectionDeg}
              min={0}
              max={359}
              step={1}
              unit="°"
              onChange={(windDirectionDeg) => set({ windDirectionDeg })}
            />
            <Slider
              label="Cloud cover"
              value={c.cloudCoverPercent}
              min={0}
              max={100}
              step={1}
              unit="%"
              onChange={(cloudCoverPercent) => set({ cloudCoverPercent })}
            />
            <label className="pv-slider">
              <span>Precipitation</span>
              <select
                value={c.precipitation}
                onChange={(e) => set({ precipitation: e.target.value as PreviewControls['precipitation'] })}
              >
                {PRECIPITATION.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
              <select
                value={c.intensity}
                disabled={c.precipitation === 'none'}
                onChange={(e) => set({ intensity: e.target.value as PrecipitationIntensity })}
              >
                {INTENSITY.map((i) => (
                  <option key={i}>{i}</option>
                ))}
              </select>
            </label>
            <label className="pv-check">
              <input type="checkbox" checked={c.fog} onChange={(e) => set({ fog: e.target.checked })} /> Fog
            </label>
            <label className="pv-check">
              <input type="checkbox" checked={c.thunder} onChange={(e) => set({ thunder: e.target.checked })} /> Thunder
            </label>
          </fieldset>

          <Keyboard />
        </section>
      </div>
    </div>
  );
}
