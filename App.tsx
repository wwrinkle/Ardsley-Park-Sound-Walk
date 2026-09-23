// DEMO / TEST HARNESS — not the real app UI (that's still explicitly
// deferred per CLAUDE.md until the web-audio compatibility layer is done).
// One button per Web Audio API exercised so far, each playing a short
// example through react-native-audio-api directly (no Strudel pattern
// parser wired up yet — that's a separate, much larger integration).
// "native" = react-native-audio-api's own node; "built here" = ours, via
// webAudioShim.ts's AudioWorkletNode over WorkletProcessingNode.

import { useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { AudioContext } from 'react-native-audio-api';
import { AudioWorkletNode, registerWorkletProcessor } from './src/audio/worklets/webAudioShim';

// TEMPORARY DIAGNOSTIC — isolating why ladder-processor still throws (caught
// by webAudioShim's try/catch, heard as a buzz) even after its process()
// was made fully self-contained. crush-processor (1 param, state = null)
// works; ladder-processor (3 params, state = a mutable array grown via
// .push() during the worklet's own execution) doesn't. These two test
// processors isolate which of those two differences actually matters,
// rather than guessing again. Remove once diagnosed — see CLAUDE.md.

registerWorkletProcessor<null>('test-three-params', {
  parameterDescriptors: [
    { name: 'frequency', defaultValue: 500 },
    { name: 'q', defaultValue: 1 },
    { name: 'drive', defaultValue: 0.69 },
  ],
  createState: () => null,
  process: (_state, input, output, params, framesToProcess) => {
    'worklet';
    // Trivial: scale input by drive. No state at all — isolates "3 params"
    // as a variable independent of ladder's mutable-array state.
    for (let ch = 0; ch < output.length; ch++) {
      for (let n = 0; n < framesToProcess; n++) {
        output[ch][n] = input[ch][n] * params.drive;
      }
    }
  },
});

interface GrowingStageStub {
  gain: number;
}

registerWorkletProcessor<GrowingStageStub[]>('test-growing-state', {
  parameterDescriptors: [{ name: 'crush', defaultValue: 0 }],
  createState: () => [],
  process: (stages, input, output, params, framesToProcess) => {
    'worklet';
    // Same "grow an array of plain objects via push() during the worklet's
    // own execution" pattern ladder used, but with only 1 param (like
    // crush) and trivial math — isolates "mutable growing state" as a
    // variable independent of ladder's param count.
    while (stages.length < output.length) {
      stages.push({ gain: 1 });
    }
    for (let ch = 0; ch < output.length; ch++) {
      const stage = stages[ch];
      for (let n = 0; n < framesToProcess; n++) {
        output[ch][n] = input[ch][n] * stage.gain * Math.max(1, params.crush);
      }
    }
  },
});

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
    id: 'test-three-params',
    label: '[debug] 3-param passthrough',
    source: 'shim',
    description: 'Isolates whether 3 params (vs crush\'s 1) alone triggers the throw',
    durationMs: 1500,
    play: (context) => {
      const osc = context.createOscillator();
      osc.frequency.value = 220;

      const node = new AudioWorkletNode(context, 'test-three-params');
      node.parameters.get('drive')!.value = 1;

      const gain = context.createGain();
      gain.gain.value = 0.2;

      osc.connect(node);
      node.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 1.2);
    },
  },
  {
    id: 'test-growing-state',
    label: '[debug] growing-array passthrough',
    source: 'shim',
    description: 'Isolates whether a state array grown via .push() (like ladder) alone triggers the throw',
    durationMs: 1500,
    play: (context) => {
      const osc = context.createOscillator();
      osc.frequency.value = 220;

      const node = new AudioWorkletNode(context, 'test-growing-state');

      const gain = context.createGain();
      gain.gain.value = 0.2;

      osc.connect(node);
      node.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + 1.2);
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
