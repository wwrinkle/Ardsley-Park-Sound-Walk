// SPIKE SCREEN — temporary, not the real app UI (that's explicitly deferred per
// CLAUDE.md until the web-audio compatibility layer is done). This exists only to
// validate the real-time WorkletProcessingNode + Reanimated SharedValue path for
// webAudioShim.ts: play a tone through a genuine in-graph bitcrush worklet and
// modulate its amount live, including with the screen locked. Once that's confirmed
// (or the approach is abandoned in favor of pre-render + replay), this reverts to
// the default template.

import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { AudioContext, GainNode, OscillatorNode, WorkletProcessingNode } from 'react-native-audio-api';
import { makeMutable, type SharedValue } from 'react-native-reanimated';
import { createLiveCrushNode } from './src/audio/worklets/liveCrush';

const MIN_CRUSH = 1;
const MAX_CRUSH = 16;

export default function App() {
  const [isPlaying, setIsPlaying] = useState(false);
  const [crushDisplay, setCrushDisplay] = useState(8);

  const contextRef = useRef<AudioContext | null>(null);
  const oscillatorRef = useRef<OscillatorNode | null>(null);
  const crushNodeRef = useRef<WorkletProcessingNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const crushAmountRef = useRef<SharedValue<number> | null>(null);

  const play = () => {
    if (isPlaying) return;

    const context = new AudioContext();
    const crushAmount = makeMutable(crushDisplay);

    const oscillator = context.createOscillator();
    oscillator.frequency.value = 220;

    const crushNode = createLiveCrushNode(context, crushAmount);

    const gain = context.createGain();
    gain.gain.value = 0.15;

    oscillator.connect(crushNode);
    crushNode.connect(gain);
    gain.connect(context.destination);
    oscillator.start();

    contextRef.current = context;
    oscillatorRef.current = oscillator;
    crushNodeRef.current = crushNode;
    gainRef.current = gain;
    crushAmountRef.current = crushAmount;
    setIsPlaying(true);
  };

  const stop = () => {
    oscillatorRef.current?.stop();
    contextRef.current?.close();
    contextRef.current = null;
    oscillatorRef.current = null;
    crushNodeRef.current = null;
    gainRef.current = null;
    crushAmountRef.current = null;
    setIsPlaying(false);
  };

  const nudgeCrush = (delta: number) => {
    const next = Math.min(MAX_CRUSH, Math.max(MIN_CRUSH, crushDisplay + delta));
    setCrushDisplay(next);
    if (crushAmountRef.current) {
      crushAmountRef.current.value = next;
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Worklet DSP spike</Text>
      <Text style={styles.subtitle}>
        {isPlaying ? 'playing — try locking the screen' : 'stopped'}
      </Text>

      <Pressable style={styles.button} onPress={isPlaying ? stop : play}>
        <Text style={styles.buttonText}>{isPlaying ? 'Stop' : 'Play'}</Text>
      </Pressable>

      <Text style={styles.crushLabel}>crush amount: {crushDisplay}</Text>
      <View style={styles.row}>
        <Pressable style={styles.smallButton} onPress={() => nudgeCrush(-1)}>
          <Text style={styles.buttonText}>-</Text>
        </Pressable>
        <Pressable style={styles.smallButton} onPress={() => nudgeCrush(1)}>
          <Text style={styles.buttonText}>+</Text>
        </Pressable>
      </View>

      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: '600',
  },
  subtitle: {
    color: '#666',
  },
  button: {
    backgroundColor: '#222',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  smallButton: {
    backgroundColor: '#222',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 8,
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  crushLabel: {
    fontSize: 16,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
});
