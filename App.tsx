// DEMO / TEST HARNESS — not the real app UI (that's still explicitly
// deferred per CLAUDE.md until the web-audio compatibility layer is done).
// One button per Web Audio API exercised so far, each playing a short
// example through react-native-audio-api directly (no Strudel pattern
// parser wired up yet — that's a separate, much larger integration).
// "native" = react-native-audio-api's own node; "built here" = ours —
// webAudioShim.ts's AudioWorkletNode (over WorkletProcessingNode/
// WorkletSourceNode), compressorNode.ts's DynamicsCompressorNode, or
// feedbackDelay.ts's FeedbackDelayNode. See src/audio/README.md for the
// checklist of what's confirmed working on-device vs. what still needs
// testing — that's the actual source of truth, not this file.

import { useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { AudioContext } from 'react-native-audio-api';
import { AudioWorkletNode } from './src/audio/worklets/webAudioShim';
import { DynamicsCompressorNode } from './src/audio/worklets/compressorNode';
import { FeedbackDelayNode } from './src/audio/worklets/feedbackDelay';

type Source = 'native' | 'shim';

interface Demo {
  id: string;
  label: string;
  source: Source;
  description: string;
  durationMs: number;
  play: (context: AudioContext) => void;
}

const demos: Demo[] = [
  {
    id: 'oscillator-gain',
    label: 'Oscillator + Gain',
    source: 'native',
    description: 'Plain 440Hz tone — OscillatorNode, GainNode',
    durationMs: 1200,
    play: (context) => {
      const osc = context.createOscillator();
      osc.frequency.value = 440;

      const gain = context.createGain();
      gain.gain.value = 0.2;

      osc.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 1);
    },
  },
  {
    id: 'biquad-filter',
    label: 'Biquad Lowpass',
    source: 'native',
    description: 'Sawtooth through a swept lowpass — BiquadFilterNode',
    durationMs: 1800,
    play: (context) => {
      const osc = context.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 220;

      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 8;
      filter.frequency.setValueAtTime(200, context.currentTime);
      filter.frequency.exponentialRampToValueAtTime(4000, context.currentTime + 1.5);

      const gain = context.createGain();
      gain.gain.value = 0.2;

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 1.5);
    },
  },
  {
    id: 'delay-echo',
    label: 'Delay + Feedback',
    source: 'native',
    description: 'Short blip with echo repeats — DelayNode',
    durationMs: 2200,
    play: (context) => {
      const osc = context.createOscillator();
      osc.type = 'square';
      osc.frequency.value = 440;

      const envelope = context.createGain();
      envelope.gain.setValueAtTime(0.3, context.currentTime);
      envelope.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.15);

      const delay = context.createDelay(1);
      delay.delayTime.value = 0.22;

      const feedback = context.createGain();
      feedback.gain.value = 0.45;

      osc.connect(envelope);
      envelope.connect(context.destination);
      envelope.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(context.destination);

      osc.start();
      osc.stop(context.currentTime + 0.2);
    },
  },
  {
    id: 'stereo-panner',
    label: 'Stereo Panner',
    source: 'native',
    description: 'Tone panned hard left → right — StereoPannerNode',
    durationMs: 2200,
    play: (context) => {
      const osc = context.createOscillator();
      osc.frequency.value = 330;

      const panner = context.createStereoPanner();
      panner.pan.setValueAtTime(-1, context.currentTime);
      panner.pan.linearRampToValueAtTime(1, context.currentTime + 2);

      const gain = context.createGain();
      gain.gain.value = 0.2;

      osc.connect(panner);
      panner.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 2);
    },
  },
  {
    id: 'crush',
    label: 'Bitcrush',
    source: 'shim',
    description: "Tone through crush-processor — webAudioShim's AudioWorkletNode",
    durationMs: 1800,
    play: (context) => {
      const osc = context.createOscillator();
      osc.frequency.value = 220;

      const crush = new AudioWorkletNode(context, 'crush-processor');
      crush.parameters.get('crush')!.value = 4;

      const gain = context.createGain();
      gain.gain.value = 0.15;

      osc.connect(crush);
      crush.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 1.5);
    },
  },
  {
    id: 'ladder',
    label: 'Ladder Filter',
    source: 'shim',
    description: "Sawtooth through ladder-processor — webAudioShim's AudioWorkletNode",
    durationMs: 1800,
    play: (context) => {
      const osc = context.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 110;

      const ladder = new AudioWorkletNode(context, 'ladder-processor');
      ladder.parameters.get('frequency')!.value = 400;
      ladder.parameters.get('q')!.value = 4;
      ladder.parameters.get('drive')!.value = 1;

      const gain = context.createGain();
      gain.gain.value = 0.2;

      osc.connect(ladder);
      ladder.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 1.5);
    },
  },
  {
    id: 'coarse',
    label: 'Coarse (sample & hold)',
    source: 'shim',
    description: "Tone through coarse-processor — webAudioShim's AudioWorkletNode",
    durationMs: 1800,
    play: (context) => {
      const osc = context.createOscillator();
      osc.frequency.value = 220;

      const coarse = new AudioWorkletNode(context, 'coarse-processor');
      coarse.parameters.get('coarse')!.value = 20;

      const gain = context.createGain();
      gain.gain.value = 0.15;

      osc.connect(coarse);
      coarse.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 1.5);
    },
  },
  {
    id: 'shape',
    label: 'Shape (waveshaper)',
    source: 'shim',
    description: "Tone through shape-processor — webAudioShim's AudioWorkletNode",
    durationMs: 1800,
    play: (context) => {
      const osc = context.createOscillator();
      osc.frequency.value = 220;

      const shape = new AudioWorkletNode(context, 'shape-processor');
      shape.parameters.get('shape')!.value = 0.85;
      shape.parameters.get('postgain')!.value = 0.6;

      const gain = context.createGain();
      gain.gain.value = 0.2;

      osc.connect(shape);
      shape.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 1.5);
    },
  },
  {
    id: 'distort',
    label: 'Distort (chebyshev)',
    source: 'shim',
    description: "Tone through distort-processor — webAudioShim's AudioWorkletNode",
    durationMs: 1800,
    play: (context) => {
      const osc = context.createOscillator();
      osc.frequency.value = 165;

      const distort = new AudioWorkletNode(context, 'distort-processor', {
        processorOptions: { algorithm: 'chebyshev' },
      });
      distort.parameters.get('distort')!.value = 3;
      distort.parameters.get('postgain')!.value = 0.5;

      const gain = context.createGain();
      gain.gain.value = 0.2;

      osc.connect(distort);
      distort.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 1.5);
    },
  },
  {
    id: 'lfo',
    label: 'LFO (tremolo)',
    source: 'shim',
    description: "Tone with gain modulated by lfo-processor's output — a source-style node",
    durationMs: 2200,
    play: (context) => {
      const osc = context.createOscillator();
      osc.frequency.value = 330;

      const gain = context.createGain();
      gain.gain.value = 0.1;

      const lfo = new AudioWorkletNode(context, 'lfo-processor');
      lfo.parameters.get('frequency')!.value = 5;
      lfo.parameters.get('depth')!.value = 0.15;
      lfo.parameters.get('end')!.value = 10;
      lfo.parameters.get('shape')!.value = 1; // sine

      osc.connect(gain);
      gain.connect(context.destination);
      lfo.connect(gain.gain);

      osc.start();
      osc.stop(context.currentTime + 2);
    },
  },
  {
    id: 'envelope',
    label: 'Envelope (pluck)',
    source: 'shim',
    description: "Sustained tone shaped by envelope-processor's output — a source-style node",
    durationMs: 2200,
    play: (context) => {
      const osc = context.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 220;

      const gain = context.createGain();
      gain.gain.value = 0;

      const envelope = new AudioWorkletNode(context, 'envelope-processor');
      const envelopeT0 = context.currentTime;
      envelope.parameters.get('begin')!.value = envelopeT0 + 0.05;
      envelope.parameters.get('end')!.value = envelopeT0 + 1.5;
      envelope.parameters.get('attack')!.value = 0.01;
      envelope.parameters.get('decay')!.value = 0.15;
      envelope.parameters.get('sustain')!.value = 0.25;
      envelope.parameters.get('release')!.value = 0.3;
      envelope.parameters.get('depth')!.value = 0.35;

      osc.connect(gain);
      gain.connect(context.destination);
      envelope.connect(gain.gain);

      osc.start();
      osc.stop(context.currentTime + 2);
    },
  },
  {
    id: 'transient',
    label: 'Transient shaper',
    source: 'shim',
    description: "Clicky burst through transient-processor — construction-time config, no live params",
    durationMs: 1500,
    play: (context) => {
      const osc = context.createOscillator();
      osc.type = 'square';
      osc.frequency.value = 660;

      const clickGain = context.createGain();
      clickGain.gain.setValueAtTime(0, context.currentTime);
      // A handful of sharp clicks to give the attack/sustain follower
      // something to react to.
      for (let i = 0; i < 5; i++) {
        const t = context.currentTime + i * 0.2;
        clickGain.gain.setValueAtTime(0.8, t);
        clickGain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      }

      const transient = new AudioWorkletNode(context, 'transient-processor', {
        processorOptions: {
          attack: 0.8,
          sustain: -0.6,
          sensitivity: 0.6,
          mix: 1,
          begin: context.currentTime,
          end: context.currentTime + 1.2,
        },
      });

      const gain = context.createGain();
      gain.gain.value = 0.25;

      osc.connect(clickGain);
      clickGain.connect(transient);
      transient.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 1.2);
    },
  },
  {
    id: 'pulse-oscillator',
    label: 'Pulse Oscillator',
    source: 'shim',
    description: "pulse-oscillator's own feedback-FM tone — a source-style node, no upstream input",
    durationMs: 1800,
    play: (context) => {
      const pulse = new AudioWorkletNode(context, 'pulse-oscillator');
      pulse.parameters.get('frequency')!.value = 165;
      pulse.parameters.get('pulsewidth')!.value = 0.3;
      pulse.parameters.get('end')!.value = context.currentTime + 10;

      const gain = context.createGain();
      gain.gain.value = 0.6;

      pulse.connect(gain);
      gain.connect(context.destination);
    },
  },
  {
    id: 'supersaw',
    label: 'Supersaw Oscillator',
    source: 'shim',
    description: 'Detuned unison sawtooth stack — a source-style node with .port.postMessage reset',
    durationMs: 3000,
    play: (context) => {
      const supersaw = new AudioWorkletNode(context, 'supersaw-oscillator');
      supersaw.parameters.get('frequency')!.value = 110;
      supersaw.parameters.get('voices')!.value = 6;
      supersaw.parameters.get('freqspread')!.value = 0.3;
      // begin/end default to -1 ("undefined") — without an explicit begin,
      // the processor's `!beginDefined` guard keeps it silent forever.
      supersaw.parameters.get('begin')!.value = context.currentTime;
      supersaw.parameters.get('end')!.value = context.currentTime + 3;
      // Exercises the .port mailbox — superdough sends this before reusing
      // a pooled node for a new note.
      supersaw.port.postMessage({ type: 'initialize' });

      const gain = context.createGain();
      gain.gain.value = 0.15;

      supersaw.connect(gain);
      gain.connect(context.destination);
    },
  },
  {
    id: 'compressor',
    label: 'Dynamics Compressor',
    source: 'shim',
    description: 'Loud burst through DynamicsCompressorNode — a standard node react-native-audio-api lacks',
    durationMs: 1500,
    play: (context) => {
      const osc = context.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 220;

      const compressor = new DynamicsCompressorNode(context, {
        threshold: -24,
        knee: 6,
        ratio: 12,
        attack: 0.003,
        release: 0.1,
      });

      const gain = context.createGain();
      gain.gain.value = 0.5;

      osc.connect(compressor);
      compressor.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 1.2);
    },
  },
  {
    id: 'feedback-delay',
    label: 'Feedback Delay (subclass trick)',
    source: 'shim',
    description: 'Short blip with echoes via FeedbackDelayNode — DelayNode subclass + prototype patch',
    durationMs: 2200,
    play: (context) => {
      const osc = context.createOscillator();
      osc.type = 'square';
      osc.frequency.value = 494;

      const envelope = context.createGain();
      envelope.gain.setValueAtTime(0.3, context.currentTime);
      envelope.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.15);

      const feedbackDelay = new FeedbackDelayNode(context, 0.5, 0.2, 0.4);

      osc.connect(envelope);
      envelope.connect(context.destination); // dry
      envelope.connect(feedbackDelay); // wet, via the overridden .connect() tap
      feedbackDelay.connect(context.destination);

      osc.start();
      osc.stop(context.currentTime + 0.2);
    },
  },
];

export default function App() {
  const [playingId, setPlayingId] = useState<string | null>(null);
  const contextRef = useRef<AudioContext | null>(null);

  const run = (demo: Demo) => {
    contextRef.current?.close();

    const context = new AudioContext();
    contextRef.current = context;
    demo.play(context);

    setPlayingId(demo.id);
    setTimeout(() => {
      context.close();
      setPlayingId((current) => (current === demo.id ? null : current));
    }, demo.durationMs);
  };

  return (
    <View style={styles.container}>
      <StatusBar style="auto" />
      <FlatList
        contentContainerStyle={styles.list}
        data={demos}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={<Text style={styles.title}>Web Audio API demo</Text>}
        renderItem={({ item }) => (
          <Pressable
            style={[styles.card, playingId === item.id && styles.cardPlaying]}
            onPress={() => run(item)}
          >
            <View style={styles.cardHeader}>
              <Text style={styles.cardLabel}>{item.label}</Text>
              <Text style={[styles.badge, item.source === 'native' ? styles.badgeNative : styles.badgeShim]}>
                {item.source === 'native' ? 'native' : 'built here'}
              </Text>
            </View>
            <Text style={styles.cardDescription}>{item.description}</Text>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    paddingTop: 60,
  },
  list: {
    paddingHorizontal: 16,
    paddingBottom: 32,
    gap: 10,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 16,
  },
  card: {
    backgroundColor: '#f2f2f2',
    borderRadius: 10,
    padding: 14,
  },
  cardPlaying: {
    backgroundColor: '#dbeafe',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardLabel: {
    fontSize: 17,
    fontWeight: '600',
  },
  cardDescription: {
    marginTop: 4,
    color: '#555',
    fontSize: 13,
  },
  badge: {
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
    textTransform: 'uppercase',
  },
  badgeNative: {
    backgroundColor: '#e0e7ff',
    color: '#3730a3',
  },
  badgeShim: {
    backgroundColor: '#dcfce7',
    color: '#166534',
  },
});
