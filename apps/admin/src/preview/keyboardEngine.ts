// The zone preview's keyboard, for trying out the zones' voices and samples: a MIDI keyboard (Web MIDI), or clicks on
// the pack strips, plays one of the zones' pitched voices. A plain store outside React, like previewEngine: the MIDI
// connection and the voices outlive any render.
//
// Turning it on loads every sample pack in full (the dev server's /api/sample-packs), not just the recordings that
// ship. They replace the shipped ones under the same names, so the zones on this page play from the full packs too
// until it's reloaded.
//
// A voice is any function of a zone's voices.ts whose parameters are `midi` and `time`, and optionally `holdS`
// (read from its source, so this follows the names the voices use). It takes no velocity, and its length is fixed as
// the note starts, so key releases are ignored: the hold control sets every note's length.
import { loadSamples, nearestRecording, sampleNoteMidi, type SampleFiles } from '@ardsley-park-sound-walk/walk/samples';
import { SAMPLE_FILES } from '@ardsley-park-sound-walk/walk/sample-files';
import { startWalkAudio } from '@ardsley-park-sound-walk/walk/tone-audio';
import * as Tone from 'tone';

type ZoneVoices = { dispose(): unknown } & Record<string, unknown>;
type VoicesModule = { default: (output: Tone.ToneAudioNode) => ZoneVoices };
const VOICE_MODULES = import.meta.glob<VoicesModule>('../../../../packages/walk/src/behaviors/*/voices.ts');

const PARAMS = new Set(['midi', 'holdS', 'time']);

export type Recording = { file: string; midi: number | null };
export type Pack = {
  name: string;
  // An instrument's files are named by note (c4, as3): a voice plays the nearest one, pitched. A kit's are clips.
  instrument: boolean;
  // By pitch, for an instrument.
  recordings: Recording[];
  // The files that ship in the apps (sampleFiles.ts).
  shipped: string[];
};
export type KeyboardVoice = { id: string; zone: string; name: string };

export type KeyboardState = {
  status: 'off' | 'starting' | 'on';
  error: string | null;
  packs: Pack[] | null;
  // MIDI inputs connected now.
  inputs: string[];
  voices: KeyboardVoice[];
  voice: string | null;
  holdS: number;
  lastNote: number | null;
};

let state: KeyboardState = {
  status: 'off',
  error: null,
  packs: null,
  inputs: [],
  voices: [],
  voice: null,
  holdS: 1,
  lastNote: null,
};

const listeners = new Set<() => void>();
const set = (patch: Partial<KeyboardState>) => {
  state = { ...state, ...patch };
  for (const listener of [...listeners]) listener();
};

const message = (err: unknown) => String((err as Error)?.message ?? err);
const stem = (file: string) => file.replace(/\.[^.]+$/, '');
const zoneOf = (modulePath: string) => /behaviors\/([^/]+)\/voices\.ts$/.exec(modulePath)?.[1] ?? modulePath;

// A function's parameter names, from its source.
function paramNames(fn: (...args: never[]) => unknown): string[] {
  const list = /^[^(]*\(([^)]*)\)/.exec(fn.toString())?.[1] ?? '';
  return list
    .split(',')
    .map((p) => p.replace(/[:=].*$/s, '').trim())
    .filter(Boolean);
}

// The voices in a zone's voices object that the keyboard can play, with their parameters.
function playableVoices(voices: ZoneVoices): Map<string, string[]> {
  const playable = new Map<string, string[]>();
  for (const [name, value] of Object.entries(voices)) {
    if (typeof value !== 'function' || name === 'dispose') continue;
    const params = paramNames(value as never);
    if (params.includes('midi') && params.includes('time') && params.every((p) => PARAMS.has(p)))
      playable.set(name, params);
  }
  return playable;
}

async function fetchPacks(): Promise<Pack[]> {
  const response = await fetch('/api/sample-packs');
  if (!response.ok) throw new Error(`The sample packs didn't load (${response.status})`);
  const listing = (await response.json()) as Record<string, string[]>;
  const shippedFiles = SAMPLE_FILES as Record<string, unknown>;
  return Object.entries(listing).map(([name, files]) => {
    const recordings = files.map((file) => ({ file, midi: sampleNoteMidi(stem(file)) }));
    const instrument = recordings.length > 0 && recordings.every((r) => r.midi !== null);
    if (instrument) recordings.sort((a, b) => a.midi! - b.midi!);
    const shipped = shippedFiles[name];
    return {
      name,
      instrument,
      recordings,
      shipped: shipped && typeof shipped === 'object' ? Object.keys(shipped) : [],
    };
  });
}

const fullPackFiles = (packs: readonly Pack[]): SampleFiles =>
  Object.fromEntries(
    packs.map((pack) => [
      pack.name,
      Object.fromEntries(pack.recordings.map((r) => [stem(r.file), `/api/sample-packs/${pack.name}/${r.file}`])),
    ]),
  );

// What runs while it's on.
let output: Tone.Gain | null = null;
let current: { voices: ZoneVoices; play: (midi: number, time: number) => void } | null = null;
let midi: MIDIAccess | null = null;
// Bumped by every enable and disable: an enable still starting does nothing after a newer disable.
let run = 0;

function onMidiMessage(event: MIDIMessageEvent) {
  const data = event.data;
  if (!data || data.length < 3) return;
  // Note on with a velocity; a note on at velocity 0 is a note off.
  if ((data[0] & 0xf0) === 0x90 && data[2] > 0) keyboard.play(data[1]);
}

function listenToInputs() {
  if (!midi) return;
  const names: string[] = [];
  for (const input of midi.inputs.values()) {
    input.onmidimessage = onMidiMessage;
    names.push(input.name ?? input.id);
  }
  set({ inputs: names });
}

async function useVoice(id: string) {
  const [zone, name] = id.split('.');
  const load = Object.entries(VOICE_MODULES).find(([modulePath]) => zoneOf(modulePath) === zone)?.[1];
  if (!load || !output) return;
  const create = (await load()).default;
  current?.voices.dispose();
  const voices = create(output);
  const params = playableVoices(voices).get(name);
  if (!params) {
    voices.dispose();
    current = null;
    set({ voice: null, error: `${zone} has no voice "${name}" the keyboard can play` });
    return;
  }
  const fn = voices[name] as (...args: number[]) => void;
  current = {
    voices,
    play: (note, time) => fn(...params.map((p) => (p === 'midi' ? note : p === 'time' ? time : state.holdS))),
  };
  set({ voice: id });
}

// Every zone's playable voices, by making each zone's voices once.
async function findVoices(): Promise<KeyboardVoice[]> {
  const found: KeyboardVoice[] = [];
  for (const [modulePath, load] of Object.entries(VOICE_MODULES).sort()) {
    const zone = zoneOf(modulePath);
    const silent = new Tone.Gain(0);
    const probe = (await load()).default(silent);
    for (const name of playableVoices(probe).keys()) found.push({ id: `${zone}.${name}`, zone, name });
    probe.dispose();
    silent.dispose();
  }
  return found;
}

function teardown() {
  if (midi) {
    for (const input of midi.inputs.values()) input.onmidimessage = null;
    midi.onstatechange = null;
    midi = null;
  }
  current?.voices.dispose();
  current = null;
  output?.dispose();
  output = null;
}

export const keyboard = {
  getSnapshot: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  // From a click: browsers only start audio from a user gesture.
  async enable(voice: string | null = state.voice) {
    if (state.status !== 'off') return;
    const mine = ++run;
    set({ status: 'starting', error: null });
    try {
      await startWalkAudio();
      const packs = state.packs ?? (await fetchPacks());
      // The shipped set first, so that a later Play (which loads it, once) can't put it back over the full packs.
      await loadSamples(SAMPLE_FILES);
      await loadSamples(fullPackFiles(packs));
      const voices = await findVoices();
      if (mine !== run) return;
      output = new Tone.Gain(1).toDestination();
      set({ packs, voices });
      await useVoice(voice && voices.some((v) => v.id === voice) ? voice : (voices[0]?.id ?? ''));
      if (mine !== run) return;
      set({ status: 'on' });
      if (!navigator.requestMIDIAccess) {
        set({ error: 'This browser has no Web MIDI (Chrome and Chromium do). The strips below still play.' });
        return;
      }
      try {
        midi = await navigator.requestMIDIAccess();
        if (mine !== run) return;
        midi.onstatechange = listenToInputs;
        listenToInputs();
      } catch (err) {
        set({ error: `No MIDI access (${message(err)}). The strips below still play.` });
      }
    } catch (err) {
      if (mine === run) {
        teardown();
        set({ status: 'off', error: message(err) });
      }
    }
  },
  disable() {
    run++;
    teardown();
    set({ status: 'off', inputs: [], lastNote: null });
  },
  selectVoice(id: string) {
    if (state.status === 'on') void useVoice(id);
    else set({ voice: id });
  },
  setHold(holdS: number) {
    set({ holdS });
  },
  play(note: number) {
    if (state.status !== 'on' || !current) return;
    current.play(note, Tone.now());
    set({ lastNote: note });
  },
};

// The recording an instrument plays for a note, and how far it's pitched, in semitones.
export function stretchOf(pack: Pack, note: number): { recording: Recording; semitones: number } | null {
  if (!pack.instrument || pack.recordings.length === 0) return null;
  const { index } = nearestRecording(
    pack.recordings.map((r) => r.midi!),
    note,
  );
  const recording = pack.recordings[index];
  return { recording, semitones: note - recording.midi! };
}

// The pack listing loads with the page, so the strips show before the keyboard is on.
fetchPacks().then(
  (packs) => {
    if (!state.packs) set({ packs });
  },
  (err) => set({ error: message(err) }),
);

// Saving a zone's voices.ts runs this module again: let go of the old MIDI handlers and voices, and pick up where it was.
if (import.meta.hot) {
  const resume = import.meta.hot.data.resume as { voice: string | null; holdS: number } | undefined;
  if (resume) {
    state = { ...state, voice: resume.voice, holdS: resume.holdS };
    // The audio context is already running, so this needs no click.
    void keyboard.enable(resume.voice);
  }
  import.meta.hot.dispose((data) => {
    data.resume = state.status === 'off' ? undefined : { voice: state.voice, holdS: state.holdS };
    run++;
    teardown();
  });
}
