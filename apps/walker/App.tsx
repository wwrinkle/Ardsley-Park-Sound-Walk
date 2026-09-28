// Placeholder until the walker app is built (docs/ARCHITECTURE.md, section 5). One button plays a Strudel pattern
// through rn-strudel and rn-web-audio-compat, as a check that the audio stack works in this app's build. The feature
// demos, tests and benchmarks live in the two libraries' example apps.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, useColorScheme } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { initStrudel, loadDefaultSamples } from 'rn-strudel';

const PATTERN = 'stack(s("bd sd [~ bd] sd"), note("c3 eb3 g3 bb3").s("sawtooth").cutoff(900).room(0.4))';

export default function App() {
  const dark = useColorScheme() === 'dark';
  const [state, setState] = useState<'stopped' | 'starting' | 'playing'>('stopped');
  const [error, setError] = useState<string | null>(null);

  const toggle = async () => {
    setError(null);
    try {
      const engine = await initStrudel();
      if (state === 'playing') {
        engine.scheduler.stop();
        setState('stopped');
        return;
      }
      setState('starting');
      await loadDefaultSamples();
      engine.scheduler.setPattern(await engine.evaluate(PATTERN));
      engine.scheduler.start();
      setState('playing');
    } catch (err) {
      setError(String((err as Error)?.message ?? err));
      setState('stopped');
    }
  };

  const fg = dark ? '#eee' : '#1a1a1a';
  return (
    <View style={[styles.container, { backgroundColor: dark ? '#111' : '#fff' }]}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Text style={[styles.title, { color: fg }]}>Sound Walk</Text>
      <Text style={[styles.note, { color: fg }]}>The walker app isn&apos;t built yet. This plays a test pattern.</Text>
      <Pressable style={[styles.button, { borderColor: fg }]} disabled={state === 'starting'} onPress={() => void toggle()}>
        <Text style={{ color: fg, fontSize: 17 }}>{state === 'playing' ? 'Stop' : state === 'starting' ? 'Starting…' : 'Play'}</Text>
      </Pressable>
      <Text style={[styles.note, { color: fg }]}>{PATTERN}</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  title: { fontSize: 24, fontWeight: '700' },
  note: { fontSize: 13, textAlign: 'center' },
  button: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 28, paddingVertical: 10 },
  error: { color: '#dc2626', fontSize: 13, textAlign: 'center' },
});
