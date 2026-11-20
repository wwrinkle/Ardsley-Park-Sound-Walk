// The walk's one playback service, on rn-strudel. One, because the engine is one: initStrudel() returns the same
// engine to every caller.
import { bundledSamples, initStrudel, type BundledSamples } from 'rn-strudel';
import { getSuperdoughAudioController } from 'superdough';
import type { Pattern } from './behaviors';
import { createPlaybackService, type PlaybackEngine } from './playbackService';

const strudelEngine: PlaybackEngine = {
  scheduler: async () => {
    const { scheduler } = await initStrudel();
    return {
      setPattern: (pattern: Pattern) => scheduler.setPattern(pattern),
      start: () => scheduler.start(),
      stop: () => scheduler.stop(),
    };
  },
  loadSamples: (samples) => bundledSamples(samples as Record<string, BundledSamples>),
  // superdough's master gain, just before the speakers. resetGlobalEffects() (on every scheduler start) replaces it
  // with a new one at full gain, which is why the service sets the mute again after a start.
  setMuted: (muted) => {
    const gain: GainNode | null | undefined = getSuperdoughAudioController().output?.destinationGain;
    if (gain) gain.gain.value = muted ? 0 : 1;
  },
};

export const walkPlayback = createPlaybackService(strudelEngine);
