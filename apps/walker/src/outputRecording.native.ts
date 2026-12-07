// Records the walk's own mix to a WAV file on the phone, to line up with a video of the walk when editing: a screen
// recording can't, since Android stops it when the screen locks. Only in a build made with EXPO_PUBLIC_RECORDING=1.
//
// - The recording is rn-web-audio-compat's native output recorder, fed from Tone's destination (what the speaker
//   plays, so a muted walk records silence). It runs on the audio thread and writes the file from a native thread,
//   so it keeps going with the screen locked, and the file is a valid WAV at every moment: quitting or killing the
//   app keeps everything up to its last 100 ms. A new launch starts a new file.
// - In a recording build it starts by itself when the app opens, so the landing screen's Start tap falls inside the
//   file. That tap plays a clap (a sharp noise burst, to line up with a camera's audio) and sets a marker where it
//   starts: `<name>.txt` next to the WAV is an Audacity label track (seconds from the file's
//   start, then the label, which carries the wall-clock time), rewritten on every marker. In Audacity: File > Import >
//   Labels. Video editors: put a marker at the time it gives.
// - Files live in the app's documents folder, `recordings/`; the Recordings panel shares them (share sheet) or
//   deletes them.
//
// A plain service, outside React: the panel reads it with useSyncExternalStore.
import { AppState } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as Tone from 'tone';
import { createOutputRecorder, startBackgroundPlayback, type OutputRecorder } from 'rn-web-audio-compat';
import { getToneSetup } from 'rn-web-audio-compat/tone';
import { startWalkAudio } from '@ardsley-park-sound-walk/walk';
import type { OutputRecordingService, RecordingFile, RecordingState } from './outputRecordingTypes';

export type { OutputRecordingService, RecordingFile, RecordingState } from './outputRecordingTypes';

export const RECORDING_BUILD = process.env.EXPO_PUBLIC_RECORDING === '1';

const TAG = '[recording]';
const BYTES_PER_FRAME = 4; // 16-bit stereo
const WAV_HEADER_BYTES = 44;

interface Marker {
  contextTime: number;
  label: string;
}

interface Current {
  name: string;
  startedAt: number;
  recorder: OutputRecorder & { node: unknown };
  labels: File;
  markers: Marker[];
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0');
const fileStamp = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
const clockTime = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;

// The recorder's native side takes a path, not a file:// URI.
const pathOf = (uri: string) => decodeURIComponent(uri.replace(/^file:\/\//, ''));

function recordingsDir(): Directory {
  const dir = new Directory(Paths.document, 'recordings');
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
}

function createService(): OutputRecordingService {
  let state: RecordingState = { available: RECORDING_BUILD, current: null, files: [], error: null };
  let current: Current | null = null;
  let starting = false;
  const listeners = new Set<() => void>();

  const set = (patch: Partial<RecordingState>) => {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  };

  const listFiles = (): RecordingFile[] => {
    if (!RECORDING_BUILD) return [];
    try {
      const sampleRate = getToneSetup().context.sampleRate;
      const entries = recordingsDir().list();
      const byName = new Map(entries.map((e) => [e.name, e]));
      return entries
        .filter((e): e is File => e instanceof File && e.name.endsWith('.wav'))
        .map((wav) => {
          const name = wav.name.replace(/\.wav$/, '');
          const labels = byName.get(`${name}.txt`);
          const bytes = wav.size ?? 0;
          return {
            name,
            wavUri: wav.uri,
            labelsUri: labels ? labels.uri : null,
            bytes,
            seconds: Math.max(0, bytes - WAV_HEADER_BYTES) / BYTES_PER_FRAME / sampleRate,
          };
        })
        .sort((a, b) => b.name.localeCompare(a.name));
    } catch (err) {
      console.warn(TAG, 'listing failed', err);
      return [];
    }
  };

  const refresh = () => set({ files: listFiles(), current: current && { name: current.name, startedAt: current.startedAt } });

  // Rewrites the label track. A marker taken before the recorder's first block can't be placed yet; it is retried
  // shortly, on the audio clock (JS timers freeze with the screen locked on Android).
  const writeLabels = (rec: Current) => {
    let pending = false;
    const lines = rec.markers.map((m) => {
      const s = rec.recorder.contextTimeToFileSeconds(m.contextTime);
      if (s === null) {
        pending = true;
        return null;
      }
      const t = Math.max(0, s).toFixed(6);
      return `${t}\t${t}\t${m.label}\n`;
    });
    try {
      rec.labels.writeSync(lines.filter((l) => l !== null).join(''));
    } catch (err) {
      console.warn(TAG, 'writing the labels failed', err);
    }
    if (pending) Tone.getContext().setTimeout(() => writeLabels(rec), 0.25);
  };

  const service: OutputRecordingService = {
    getState: () => state,
    refresh,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async start() {
      if (!RECORDING_BUILD || current || starting) return;
      starting = true;
      try {
        await startWalkAudio();
        const startedAt = Date.now();
        const name = `walk-${fileStamp(new Date(startedAt))}`;
        const dir = recordingsDir();
        const wav = new File(dir, `${name}.wav`);
        const labels = new File(dir, `${name}.txt`);
        const recorder = createOutputRecorder(getToneSetup().context, pathOf(wav.uri));
        // What reaches the speaker: Tone's destination, after its volume and mute.
        Tone.getDestination().connect(recorder.node as unknown as AudioNode);
        const { context } = getToneSetup();
        current = {
          name,
          startedAt,
          recorder,
          labels,
          markers: [{ contextTime: context.currentTime, label: `Recording started ${clockTime(new Date(startedAt))}` }],
        };
        writeLabels(current);
        console.log(TAG, 'started', wav.uri);
        set({ error: null });
      } catch (err) {
        console.warn(TAG, 'start failed', err);
        set({ error: String((err as Error)?.message ?? err) });
      } finally {
        starting = false;
        refresh();
      }
    },

    stop() {
      const rec = current;
      if (!rec) return;
      current = null;
      try {
        Tone.getDestination().disconnect(rec.recorder.node as unknown as AudioNode);
      } catch {
        // already disconnected
      }
      const finished = rec.recorder.stop();
      writeLabels(rec);
      console.log(TAG, 'stopped', rec.name, {
        finished,
        seconds: rec.recorder.framesWritten / rec.recorder.sampleRate,
        filledSeconds: rec.recorder.framesFilled / rec.recorder.sampleRate,
      });
      refresh();
    },

    mark(label, contextTime) {
      const rec = current;
      if (!rec) return;
      const now = getToneSetup().context.currentTime;
      const at = contextTime ?? now;
      // The wall clock of the moment itself, for a marker set ahead.
      const wall = new Date(Date.now() + (at - now) * 1000);
      rec.markers.push({ contextTime: at, label: `${label} ${clockTime(wall)}` });
      writeLabels(rec);
      console.log(TAG, 'marker', label, rec.recorder.contextTimeToFileSeconds(at));
    },

    async share(file, which) {
      const uri = which === 'wav' ? file.wavUri : file.labelsUri;
      if (!uri) return;
      try {
        await Sharing.shareAsync(uri, {
          mimeType: which === 'wav' ? 'audio/wav' : 'text/plain',
          dialogTitle: `${file.name}.${which === 'wav' ? 'wav' : 'txt'}`,
        });
      } catch (err) {
        set({ error: String((err as Error)?.message ?? err) });
      }
    },

    remove(file) {
      if (current?.name === file.name) return; // never the file being written
      for (const uri of [file.wavUri, file.labelsUri]) {
        if (!uri) continue;
        try {
          new File(uri).delete();
        } catch (err) {
          console.warn(TAG, 'delete failed', uri, err);
        }
      }
      refresh();
    },
  };
  return service;
}

export const outputRecording = createService();

// A recording build starts recording as soon as the app is in the foreground (starting audio may ask for the
// notification permission, which needs the activity), so the Start tap lands inside the file. The Start tap also
// shows the playback notification again, in case that first request came too early to be asked.
if (RECORDING_BUILD) {
  const begin = () => {
    void outputRecording.start();
  };
  if (AppState.currentState === 'active') {
    begin();
  } else {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        sub.remove();
        begin();
      }
    });
  }
}

// A clapperboard: a loud 60 ms burst of white noise, sharp at the front, through the speaker (so a camera nearby
// hears it) and into the recording. Scheduled a little ahead, so its marker is exactly where the burst starts.
const CLAP_LEAD_S = 0.05;

function playClap(time: number): void {
  const clap = new Tone.NoiseSynth({
    noise: { type: 'white' },
    envelope: { attack: 0.0005, decay: 0.06, sustain: 0, release: 0.01 },
    volume: -3,
  }).toDestination();
  clap.triggerAttackRelease(0.06, time);
  Tone.getContext().setTimeout(() => clap.dispose(), CLAP_LEAD_S + 1);
}

// Called by the landing screen's Start button: the clap, and a marker where it starts.
export function markStartTapped(): void {
  if (!RECORDING_BUILD) return;
  const time = getToneSetup().context.currentTime + CLAP_LEAD_S;
  try {
    playClap(time);
  } catch (err) {
    console.warn(TAG, 'clap failed', err);
  }
  outputRecording.mark('Clap (Start tapped)', time);
  void startBackgroundPlayback();
}
