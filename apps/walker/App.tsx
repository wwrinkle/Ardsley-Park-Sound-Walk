// Placeholder until the walker app is built (docs/ARCHITECTURE.md, section 5): the walk's map with the walker's position
// (GPS on native, or a pin you can tap or drag, the only source on web), the zone levels, point distances, laps and current weather at the pin, and one button that plays a Strudel pattern through
// rn-strudel and rn-web-audio-compat, as a check that the audio stack works in this app's build. The feature demos,
// tests and benchmarks live in the two libraries' example apps.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, useColorScheme } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { initStrudel, loadDefaultSamples } from 'rn-strudel';
import {
  boundsCenter,
  compassPoint,
  formatDistance,
  formatSpeed,
  formatTemperature,
  unitSystemForLocale,
  type Fix,
  type LngLat,
  type UnitSystem,
  type Weather,
} from '@sound-walk/core';
import { SoundMap } from '@sound-walk/map';
import { useWalk, type PositionSource } from '@sound-walk/walk';
import { HAS_GPS, usePosition } from './src/usePosition';
import { useWalkTiles } from './src/useWalkTiles';
import {
  DISTANCE_POINTS,
  PARK_LABELS,
  TILE_BOUNDS,
  WALK_BOUNDS,
  WALK_OVERLAY,
  WEATHER_STATION,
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
  const [source, setSource] = useState<PositionSource>(HAS_GPS ? 'gps' : 'pin');
  const { position, fix, error: positionError } = usePosition(source, pin);
  const { values, weatherError } = useWalk({
    position,
    source,
    zones: ZONES,
    points: DISTANCE_POINTS,
    weatherStation: WEATHER_STATION,
  });
  const playing = ZONES.filter((zone) => values.zones[zone.id] > 0);
  const lapPoints = DISTANCE_POINTS.filter((point) => values.laps[point.id]);
  const [units, setUnits] = useState<UnitSystem>(() => unitSystemForLocale(Intl.DateTimeFormat().resolvedOptions().locale));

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
            pin={position ?? pin}
            pinColor={playing.length > 0 ? '#7c3aed' : undefined}
            onPinChange={(p) => source === 'pin' && setPin(p)}
          />
        ) : (
          <Text style={[styles.note, { color: fg }]}>{tiles.error ?? 'Loading map…'}</Text>
        )}
      </View>
      <View style={styles.panel}>
        <Text style={[styles.title, { color: fg }]}>Sound Walk</Text>
        <Text style={[styles.note, { color: fg }]}>{describePosition(source, position, fix, positionError, units)}</Text>
        {HAS_GPS ? (
          <Pressable
            style={[styles.smallButton, { borderColor: fg }]}
            onPress={() => {
              // Simulating starts where the walker is.
              if (source === 'gps' && position) setPin(position);
              setSource(source === 'gps' ? 'pin' : 'gps');
            }}
          >
            <Text style={{ color: fg, fontSize: 13 }}>{source === 'gps' ? 'GPS' : 'Pin (simulate)'}</Text>
          </Pressable>
        ) : null}
        <Text style={[styles.note, { color: fg }]}>
          Zones:{' '}
          {playing.length > 0
            ? playing.map((zone) => `${zone.name} ${Math.round(values.zones[zone.id] * 100)}%`).join(' · ')
            : 'none'}
        </Text>
        <Text style={[styles.note, { color: fg }]}>
          Points:{' '}
          {DISTANCE_POINTS.filter((point) => values.distances[point.id] !== undefined)
            .map((point) => `${point.name} ${formatDistance(values.distances[point.id], units)}`)
            .join(' · ') || 'none'}
        </Text>
        {lapPoints.length > 0 ? (
          <Text style={[styles.note, { color: fg }]}>
            Laps:{' '}
            {lapPoints
              .map((point) => {
                const { laps: n, progress, counting } = values.laps[point.id];
                return `${point.name} ${n} + ${Math.round(progress * 100)}%${counting ? '' : ' (off the loop)'}`;
              })
              .join(' · ')}
          </Text>
        ) : null}
        <Text style={[styles.note, { color: fg }]}>
          Weather: {values.weather ? describeWeather(values.weather, units) : (weatherError ?? 'loading…')}
        </Text>
        <Pressable
          style={[styles.smallButton, { borderColor: fg }]}
          onPress={() => setUnits(units === 'metric' ? 'us' : 'metric')}
        >
          <Text style={{ color: fg, fontSize: 13 }}>{units === 'metric' ? 'Metric' : 'US'} units</Text>
        </Pressable>
        <Pressable style={[styles.button, { borderColor: fg }]} disabled={state === 'starting'} onPress={() => void toggle()}>
          <Text style={{ color: fg, fontSize: 17 }}>{state === 'playing' ? 'Stop' : state === 'starting' ? 'Starting…' : 'Play'}</Text>
        </Pressable>
        <Text style={[styles.note, { color: fg }]}>{PATTERN}</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
    </View>
  );
}

function describePosition(
  source: PositionSource,
  position: LngLat | null,
  fix: Fix | null,
  error: string | null,
  units: UnitSystem
): string {
  if (source === 'gps' && error) return `GPS: ${error}`;
  if (!position) return 'GPS: waiting for a fix…';
  const where = `${position[0].toFixed(5)}, ${position[1].toFixed(5)}`;
  if (source === 'pin') return `Pin at ${where}`;
  const accuracy = fix?.accuracyMeters == null ? '' : ` ±${formatDistance(fix.accuracyMeters, units)}`;
  return `GPS at ${where}${accuracy}`;
}

// One line for the panel: "17.7°C 92% · wind 3.6 km/h from S · light rain (KPNE) · fog", or in US units
// "63.9°F 92% · wind 2.2 mph from S · …".
function describeWeather(w: Weather, units: UnitSystem): string {
  const temperature = w.temperatureC === null ? '?' : formatTemperature(w.temperatureC, units);
  const humidity = w.humidityPercent === null ? '?' : `${w.humidityPercent.toFixed(0)}%`;
  const wind =
    w.windSpeedMs === null
      ? 'wind ?'
      : `wind ${formatSpeed(w.windSpeedMs, units)}${w.windDirectionDeg === null ? '' : ` from ${compassPoint(w.windDirectionDeg)}`}`;
  const p = w.precipitation;
  const sky = p ? `${p.intensity} ${p.type}${p.showers ? ' showers' : ''}` : 'dry';
  const source = w.precipitationSource === 'station' && w.station ? ` (${w.station.id})` : '';
  const extras = [w.fog ? 'fog' : '', w.thunder ? 'thunder' : ''].filter(Boolean);
  return [`${temperature} ${humidity}`, wind, sky + source, ...extras].join(' · ');
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  mapArea: { flex: 3, alignItems: 'stretch', justifyContent: 'center' },
  panel: { flex: 2, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  title: { fontSize: 24, fontWeight: '700' },
  note: { fontSize: 13, textAlign: 'center' },
  button: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 28, paddingVertical: 10 },
  smallButton: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 12, paddingVertical: 4 },
  error: { color: '#dc2626', fontSize: 13, textAlign: 'center' },
});
