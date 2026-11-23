// The walk's one playback service, on Tone.js (toneAudio.ts). One, because the app has one audio context.
import { BEHAVIORS } from './behaviors';
import { createZoneMixer } from './playback';
import { createPlaybackService, type PlaybackEngine } from './playbackService';
import { setOutputMuted, startWalkAudio, toneMixerAudio, walkTransport } from './toneAudio';

const mixer = createZoneMixer(toneMixerAudio, BEHAVIORS);

const toneEngine: PlaybackEngine = {
  scheduler: async () => {
    await startWalkAudio();
    const transport = walkTransport();
    return {
      setScene: ({ zones, values }) => mixer.update(zones, values),
      start: () => transport.start(),
      stop: () => {
        mixer.stop();
        transport.stop();
      },
    };
  },
  // Zones load their own samples when they're ported (Tone.Sampler); nothing to register up front yet.
  loadSamples: async () => {},
  setMuted: setOutputMuted,
};

export const walkPlayback = createPlaybackService(toneEngine);
