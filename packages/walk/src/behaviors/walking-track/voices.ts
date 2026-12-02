import * as Tone from 'tone';
import { createVoices, playPitchedSample, playSample } from '../../music/voices';
import { kickBuffer } from '../../noise/kick';
import { sampleClip } from '../../samples';
import type { ZoneOutput } from '../types';
import { INTERSTITIAL_PACKS, LAP_VOICE, lapClip } from './pattern';

// TODO: levels to set by ear.
const THEME_LEVEL = 0.6;
const INTERSTITIAL_LEVEL = 0.6;
const KICK_LEVEL = 0.8;
const VOICE_LEVEL = 0.8;
// The announcements' bit depth: heavily crushed.
const VOICE_BITS = 3;

// The track's instruments: whatever the lap themes play, the interstitial's bird tweet, sitar and kick, and the
// bit-crushed lap voice.
export default function createTrackVoices(output: ZoneOutput) {
  const voices = createVoices();
  const nodes: { dispose(): unknown }[] = [];
  const own = <T extends { dispose(): unknown }>(node: T): T => {
    nodes.push(node);
    return node;
  };

  const themeIn = own(new Tone.Gain(THEME_LEVEL)).connect(output);
  const interstitialIn = own(new Tone.Gain(INTERSTITIAL_LEVEL)).connect(output);
  const kickIn = own(new Tone.Gain(KICK_LEVEL)).connect(output);
  const kick = own(kickBuffer());
  const voiceIn = own(new Tone.Gain(VOICE_LEVEL));
  voiceIn.chain(own(new Tone.BitCrusher(VOICE_BITS)), output);

  return {
    theme(pack: string, midi: number, holdS: number, time: number) {
      playPitchedSample(voices, pack, midi, themeIn, time, holdS);
    },
    interstitialNote(midi: number, holdS: number, time: number) {
      for (const pack of INTERSTITIAL_PACKS) playPitchedSample(voices, pack, midi, interstitialIn, time, holdS);
    },
    kick(time: number) {
      playSample(voices, kick, 1, kickIn, time, null);
    },
    announce(lap: number, time: number) {
      const clip = sampleClip(LAP_VOICE, lapClip(lap));
      if (clip) playSample(voices, clip, 1, voiceIn, time, null);
    },
    dispose() {
      voices.dispose();
      for (const node of nodes) node.dispose();
    },
  };
}
