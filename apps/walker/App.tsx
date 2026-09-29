// Placeholder until the walker app is built (docs/ARCHITECTURE.md, section 5): the walk's map with a pin you can tap
// or drag, the zone levels, point distances and current weather at the pin, and one button that plays a Strudel pattern through
// rn-strudel and rn-web-audio-compat, as a check that the audio stack works in this app's build. The feature demos,
// tests and benchmarks live in the two libraries' example apps.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, useColorScheme } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { initStrudel, loadDefaultSamples } from 'rn-strudel';
import { boundsCenter, compassPoint, pointDistances, zoneLevels, type LngLat, type Weather } from '@sound-walk/core';
import { SoundMap } from '@sound-walk/map';
import { useWalkTiles } from './src/useWalkTiles';
import { useWeather } from './src/useWeather';
import {
  DISTANCE_POINTS,
  PARK_LABELS,
  TILE_BOUNDS,
  WALK_BOUNDS,
  WALK_OVERLAY,
  ZONE_GEOJSON,
  ZONES,
} from './src/walkArea';

const PATTERN = 'stack(s("bd sd [~ bd] sd"), note("c3 eb3 g3 bb3").s("sawtooth").cutoff(900).room(0.4))';

export default function App() {
  const dark = useColorScheme() === 'dark';
  const [state, setState] = useState<'stopped' | 'starting' | 'playing'>('stopped');
  const [error, setError] = useState<string | null>(null);
  const tiles = useWalkTiles();
  const [pin, setPin] = useState<LngLat>(() => boundsCenter(WALK_BOUNDS));
  const levels = zoneLevels(pin, ZONES);
  const distances = pointDistances(pin, DISTANCE_POINTS);
  const weather = useWeather(pin);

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
      <View style={styles.mapArea}>
        {tiles.url ? (
          <SoundMap
            tilesUrl={tiles.url}
            bounds={WALK_BOUNDS}
            maxBounds={TILE_BOUNDS}
            minZoom={14}
            overlay={WALK_OVERLAY}
            zones={ZONE_GEOJSON}
            parkLabels={PARK_LABELS}
            pin={pin}
            pinColor={levels.length > 0 ? '#7c3aed' : undefined}
            onPinChange={setPin}
          />
        ) : (
          <Text style={[styles.note, { color: fg }]}>{tiles.error ?? 'Loading map…'}</Text>
        )}
      </View>
      <View style={styles.panel}>
        <Text style={[styles.title, { color: fg }]}>Sound Walk</Text>
        <Text style={[styles.note, { color: fg }]}>
          Pin at {pin[0].toFixed(5)}, {pin[1].toFixed(5)}
        </Text>
        <Text style={[styles.note, { color: fg }]}>
          Zones:{' '}
          {levels.length > 0
            ? levels.map(({ zone, level }) => `${zone.name} ${Math.round(level * 100)}%`).join(' · ')
            : 'none'}
        </Text>
        <Text style={[styles.note, { color: fg }]}>
          Points: {distances.map(({ point, metres }) => `${point.name} ${Math.round(metres)} m`).join(' · ') || 'none'}
        </Text>
        <Text style={[styles.note, { color: fg }]}>
          Weather: {weather.weather ? describeWeather(weather.weather) : (weather.error ?? 'loading…')}
        </Text>
        <Pressable style={[styles.button, { borderColor: fg }]} disabled={state === 'starting'} onPress={() => void toggle()}>
          <Text style={{ color: fg, fontSize: 17 }}>{state === 'playing' ? 'Stop' : state === 'starting' ? 'Starting…' : 'Play'}</Text>
        </Pressable>
        <Text style={[styles.note, { color: fg }]}>{PATTERN}</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
    </View>
  );
}

// One line for the panel: "17.7°C 92% · wind 1.0 m/s from S · light rain (KPNE) · fog".
function describeWeather(w: Weather): string {
  const n = (v: number | null, digits: number, unit: string) => (v === null ? '?' : `${v.toFixed(digits)}${unit}`);
  const wind =
    w.windSpeedMs === null
      ? 'wind ?'
      : `wind ${n(w.windSpeedMs, 1, ' m/s')}${w.windDirectionDeg === null ? '' : ` from ${compassPoint(w.windDirectionDeg)}`}`;
  const p = w.precipitation;
  const sky = p ? `${p.intensity} ${p.type}${p.showers ? ' showers' : ''}` : 'dry';
  const source = w.precipitationSource === 'station' && w.station ? ` (${w.station.id})` : '';
  const extras = [w.fog ? 'fog' : '', w.thunder ? 'thunder' : ''].filter(Boolean);
  return [`${n(w.temperatureC, 1, '°C')} ${n(w.humidityPercent, 0, '%')}`, wind, sky + source, ...extras].join(' · ');
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  mapArea: { flex: 3, alignItems: 'stretch', justifyContent: 'center' },
  panel: { flex: 2, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  title: { fontSize: 24, fontWeight: '700' },
  note: { fontSize: 13, textAlign: 'center' },
  button: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 28, paddingVertical: 10 },
  error: { color: '#dc2626', fontSize: 13, textAlign: 'center' },
});
