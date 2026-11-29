// The walk's one playback service, on Tone.js (toneAudio.ts). One, because the app has one audio context.
import { BEHAVIORS } from '../behaviors';
import { createZoneMixer } from './mixer';
import { createPlaybackService, type PlaybackEngine } from './playbackService';
import { loadSamples, type SampleFiles } from '../samples';
import { setOutputMuted, startWalkAudio, toneMixerAudio, walkTransport } from './toneAudio';
import { createZoneDebugPlayer, type ZoneDebugPlayer } from '../debug/zoneDebugPlayer';

const mixer = createZoneMixer(toneMixerAudio, BEHAVIORS);
let debugPlayer: ZoneDebugPlayer | null = null;

const toneEngine: PlaybackEngine = {
  scheduler: async () => {
    await startWalkAudio();
    const transport = walkTransport();
    return {
      setScene: (scene) => {
        mixer.update(scene.zones, scene.values);
        if (scene.zoneDebug) {
          debugPlayer ??= createZoneDebugPlayer();
          debugPlayer.setScene(scene.zones, scene.values, scene.zoneDebug);
        }
      },
      start: () => transport.start(),
      stop: () => {
        mixer.stop();
        debugPlayer?.dispose();
        debugPlayer = null;
        transport.stop();
      },
    };
  },
  loadSamples: (samples) => loadSamples(samples as SampleFiles),
  setMuted: setOutputMuted,
};

export const walkPlayback = createPlaybackService(toneEngine);
