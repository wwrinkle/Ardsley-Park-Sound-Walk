// The zone preview's keyboard panel (keyboardEngine.ts): plays a zone's voice from a MIDI keyboard or a click, and
// shows each sample pack's recordings on a piano-wide strip, so a pack with few recordings, and how far each key is
// stretched from one, is plain to see.
import { useSyncExternalStore } from 'react';
import { keyboard, stretchOf, type Pack } from './keyboardEngine';

// A0 to C8, a piano's 88 keys.
const LOWEST = 21;
const HIGHEST = 108;
const KEYS = Array.from({ length: HIGHEST - LOWEST + 1 }, (_, i) => LOWEST + i);
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const noteName = (midi: number) => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
const isBlack = (midi: number) => NAMES[midi % 12].includes('#');

function packSummary(pack: Pack): string {
  const { recordings, shipped } = pack;
  if (!pack.instrument) return `Kit: ${recordings.length} clips (${recordings.map((r) => r.file).join(', ')})`;
  const notes = recordings.map((r) => r.midi!);
  const ships = `${shipped.length} of ${recordings.length} ship`;
  if (notes.length === 1) return `1 recording (${noteName(notes[0])}): every key is this one, pitched · ${ships}`;
  let widest = 0;
  for (let i = 1; i < notes.length; i++) widest = Math.max(widest, notes[i] - notes[i - 1]);
  return (
    `${notes.length} recordings · ${noteName(notes[0])}–${noteName(notes[notes.length - 1])} · ` +
    `widest gap ${widest} semitones · ${ships}`
  );
}

function PackStrip({ pack, lastNote, playable }: { pack: Pack; lastNote: number | null; playable: boolean }) {
  const notes = pack.recordings.map((r) => r.midi!);
  const lowest = notes[0];
  const highest = notes[notes.length - 1];
  const shipped = new Set(pack.shipped);
  return (
    <div className="kb-strip" role="group" aria-label={`${pack.name} keys`}>
      {KEYS.map((key) => {
        const stretch = stretchOf(pack, key)!;
        const distance = Math.abs(stretch.semitones);
        const recorded = distance === 0;
        const inRange = key >= lowest && key <= highest;
        const from = stretch.recording.file.replace(/\.[^.]+$/, '');
        const title = recorded
          ? `${noteName(key)}: recorded${shipped.has(from) ? ', ships' : ', not shipped'}`
          : `${noteName(key)}: ${from} pitched ${stretch.semitones > 0 ? '+' : ''}${stretch.semitones} semitones` +
            (inRange ? '' : ', outside the recorded range');
        const classes = [
          'kb-key',
          isBlack(key) ? 'black' : '',
          recorded ? 'recorded' : '',
          recorded && shipped.has(from) ? 'shipped' : '',
          inRange ? '' : 'outside',
          key === lastNote ? 'last' : '',
        ];
        return (
          <button
            key={key}
            className={classes.filter(Boolean).join(' ')}
            // Fades with the distance to the nearest recording: the further, the more the recording is stretched.
            style={recorded ? undefined : { opacity: Math.max(0.12, 0.75 - distance * 0.07) }}
            title={title}
            disabled={!playable}
            onClick={() => keyboard.play(key)}
            aria-label={title}
          />
        );
      })}
    </div>
  );
}

export function Keyboard() {
  const s = useSyncExternalStore(keyboard.subscribe, keyboard.getSnapshot);
  const on = s.status === 'on';
  const instruments = s.packs?.filter((p) => p.instrument) ?? [];
  const kits = s.packs?.filter((p) => !p.instrument) ?? [];

  return (
    <div className="kb">
      <h2>Keyboard</h2>
      <p className="pv-description">
        Plays a zone's voice from a MIDI keyboard, or from a click on a strip below. Turning it on loads every sample
        pack in full, and the zones on this page play from the full packs too until it's reloaded. No velocity; each
        note lasts the hold below, whenever the key comes up.
      </p>
      <div className="kb-row">
        {on ? (
          <button onClick={() => keyboard.disable()}>Turn off</button>
        ) : (
          <button disabled={s.status === 'starting'} onClick={() => void keyboard.enable()}>
            {s.status === 'starting' ? 'Loading the full packs…' : 'Turn on keyboard'}
          </button>
        )}
        {on ? (
          <span className="pv-description kb-inputs">
            {s.inputs.length > 0 ? `MIDI: ${s.inputs.join(', ')}` : 'No MIDI input connected (plug one in)'}
          </span>
        ) : null}
      </div>
      {s.error ? <p className="pv-error kb-error">{s.error}</p> : null}

      <label className="pv-slider">
        <span>Voice</span>
        <select
          value={s.voice ?? ''}
          disabled={s.voices.length === 0}
          onChange={(e) => keyboard.selectVoice(e.target.value)}
        >
          {s.voices.length === 0 ? <option value="">(turn the keyboard on)</option> : null}
          {s.voices.map((v) => (
            <option key={v.id} value={v.id}>
              {v.zone} · {v.name}
            </option>
          ))}
        </select>
        <output>{s.lastNote === null ? '' : noteName(s.lastNote)}</output>
      </label>
      <label className="pv-slider">
        <span>Hold</span>
        <input
          type="range"
          min={0.05}
          max={4}
          step={0.05}
          value={s.holdS}
          onChange={(e) => keyboard.setHold(Number(e.target.value))}
        />
        <output>{s.holdS} s</output>
      </label>

      <h2>Sample packs</h2>
      <p className="pv-description">
        Each strip is a piano, A0 to C8. <span className="kb-legend recorded" /> a recording,{' '}
        <span className="kb-legend recorded shipped" /> one that ships; the other keys play the nearest recording
        pitched, fading the further it's stretched, and hatched outside the recorded range. Hover a key for its
        recording.
      </p>
      {s.packs === null ? <p className="pv-description">Loading the pack list…</p> : null}
      {instruments.map((pack) => (
        <div key={pack.name} className="kb-pack">
          <div className="kb-pack-head">
            <strong>{pack.name}</strong> <span className="pv-description">{packSummary(pack)}</span>
          </div>
          <PackStrip pack={pack} lastNote={s.lastNote} playable={on} />
        </div>
      ))}
      {kits.map((pack) => (
        <div key={pack.name} className="kb-pack">
          <strong>{pack.name}</strong> <span className="pv-description">{packSummary(pack)}</span>
        </div>
      ))}
    </div>
  );
}
