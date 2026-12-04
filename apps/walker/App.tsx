// The walker (docs/ARCHITECTURE.md, section 5.1): the walk's map in one of two views. The walk plays by itself: every
// playing zone's behavior, mixed (createZoneMixer), through Tone.js and rn-web-audio-compat. Playback starts when the
// walker opens, silent until the dot is in a zone (useWalkPlayback). Browsers only start audio from a click, so on web a Start
// screen comes first, and the map loads after it.
// - Walk view: the map and the walker's dot. The dot follows GPS (solid, with its accuracy circle); dragged,
//   it turns hollow and "Back to GPS" appears. Web has no GPS, so there the dot starts in the middle of the walk.
// - Rich view: the zones, distance and lap points and lines to the active points on the map, and below it the metadata
//   panel, whose values can be edited for the session. Tapping the map moves the dot too.
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useColorScheme } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { boundsCenter, unitSystemForLocale, type UnitSystem } from '@ardsley-park-sound-walk/core';
import { SoundMap, type MapView } from '@ardsley-park-sound-walk/map';
import {
  activePointIds,
  PARK_LABELS,
  parseWalkData,
  pointLabels,
  startWalkAudio,
  TILE_BOUNDS,
  useMetadata,
  useWalk,
  useWalkPlayback,
  WALK_BOUNDS,
  WALK_OVERLAY,
  WEATHER_STATION,
  type Overrides,
  type ZoneDebug,
} from '@ardsley-park-sound-walk/walk';
import type { FeatureCollection } from 'geojson';
import zoneData from '../../walk-data/zone-data.json';
import { audioNeedsGesture } from './src/audioGate';
import { HAS_GPS, useGps } from './src/useGps';
import { LicensesModal } from './src/Licenses';
import { MetadataPanel } from './src/MetadataPanel';
import { useWalkTiles } from './src/useWalkTiles';

// The zones and distance points, bundled: the admin edits walk-data/zone-data.json, and a rebuild publishes it.
const { zones: ZONES, points: DISTANCE_POINTS, geojson } = parseWalkData(zoneData);
const ZONE_GEOJSON = geojson as FeatureCollection;

// EXPO_PUBLIC_ZONE_DEBUG=1 at build time: the zones speak their names, lap counts and distances over the music, for
// checking them on a walk with the screen locked (packages/walk/src/debug/zoneDebug.ts). The variable is inlined at build
// time, so without it the require (and its voice clips) is dropped from the bundle.
const ZONE_DEBUG: ZoneDebug | undefined =
  process.env.EXPO_PUBLIC_ZONE_DEBUG === '1'
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports -- only bundled in zone-debug builds
      { clips: require('./src/zoneDebugClips').ZONE_DEBUG_CLIPS, points: DISTANCE_POINTS }
    : undefined;

// Web has no GPS: the session starts with the pin in the middle of the walk.
const INITIAL_OVERRIDES: Overrides = HAS_GPS ? {} : { position: boundsCenter(WALK_BOUNDS) };

const LOCALE_UNITS = unitSystemForLocale(Intl.DateTimeFormat().resolvedOptions().locale);

export default function App() {
  const [started, setStarted] = useState(() => !audioNeedsGesture());
  return (
    <SafeAreaProvider>{started ? <Walker /> : <StartScreen onStarted={() => setStarted(true)} />}</SafeAreaProvider>
  );
}

// One big Start button. Creating the audio engine inside the click lets the browser start its AudioContext.
function StartScreen({ onStarted }: { onStarted: () => void }) {
  const dark = useColorScheme() === 'dark';
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showLicenses, setShowLicenses] = useState(false);
  const fg = dark ? '#eee' : '#1a1a1a';
  const start = () => {
    setStarting(true);
    setError(null);
    startWalkAudio().then(onStarted, (err: unknown) => {
      setError(String((err as Error)?.message ?? err));
      setStarting(false);
    });
  };
  return (
    <View style={[styles.container, styles.start, { backgroundColor: dark ? '#111' : '#fff' }]}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Pressable
        style={[styles.startButton, { borderColor: fg }]}
        disabled={starting}
        onPress={start}
        accessibilityRole="button"
        accessibilityLabel="Start"
      >
        <Text style={[styles.startIcon, { color: fg }]}>▶</Text>
        <Text style={[styles.startLabel, { color: fg }]}>{starting ? 'Starting…' : 'Start'}</Text>
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Pressable style={styles.licensesLink} onPress={() => setShowLicenses(true)} accessibilityRole="button">
        <Text style={{ color: '#9ca3af', fontSize: 13 }}>Licenses</Text>
      </Pressable>
      <LicensesModal visible={showLicenses} onClose={() => setShowLicenses(false)} dark={dark} />
    </View>
  );
}

function Walker() {
  const dark = useColorScheme() === 'dark';
  // Android draws the app edge to edge, under the status and navigation bars (iOS under the status bar and home
  // indicator), so the walker keeps clear of them: the view toggle then sits 12 px below the status bar on every
  // platform (the insets are 0 on web), and the map's buttons above the navigation bar.
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<MapView>('walk');
  const tiles = useWalkTiles();
  const gps = useGps();
  const walk = useWalk({
    fix: gps.fix,
    zones: ZONES,
    points: DISTANCE_POINTS,
    weatherStation: WEATHER_STATION,
    initialOverrides: INITIAL_OVERRIDES,
  });
  const rows = useMetadata(walk, LOCALE_UNITS);
  const { values, live, source } = walk;
  const moved = source === 'pin';
  const activePoints = activePointIds(DISTANCE_POINTS, values);
  // The units of the distances on the map: one choice for every point, kept as the walker moves between zones.
  const [distanceUnits, setDistanceUnits] = useState<UnitSystem>(LOCALE_UNITS);
  const labels = useMemo(() => pointLabels(DISTANCE_POINTS, values, distanceUnits), [values, distanceUnits]);
  // Silences the output only; the walk keeps playing underneath. For this session.
  const [muted, setMuted] = useState(false);
  const [showLicenses, setShowLicenses] = useState(false);
  const playback = useWalkPlayback(ZONES, values, muted, ZONE_DEBUG);

  const fg = dark ? '#eee' : '#1a1a1a';
  const bg = dark ? '#111' : '#fff';
  const status = gps.error
    ? `GPS: ${gps.error}`
    : HAS_GPS && !values.position
      ? 'Waiting for GPS…'
      : !playback.inWalk
        ? 'Walk into the park to hear the music.'
        : playback.state === 'starting'
          ? 'Starting the music…'
          : null;
  return (
    <View style={[styles.container, { backgroundColor: bg, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <View style={styles.mapArea}>
        {tiles.url ? (
          <SoundMap
            tilesUrl={tiles.url}
            bounds={WALK_BOUNDS}
            maxBounds={TILE_BOUNDS}
            minZoom={14}
            view={view}
            overlay={WALK_OVERLAY}
            zones={ZONE_GEOJSON}
            activePoints={activePoints}
            pointLabels={labels}
            parkLabels={PARK_LABELS}
            pin={values.position}
            pinMoved={moved}
            accuracyMeters={gps.fix?.accuracyMeters ?? null}
            onPinChange={(p) => walk.setOverride('position', p)}
          />
        ) : (
          <Text style={[styles.note, { color: fg }]}>{tiles.error ?? 'Loading map…'}</Text>
        )}
        <Pressable
          style={[styles.info, { backgroundColor: bg, borderColor: fg }]}
          onPress={() => setShowLicenses(true)}
          accessibilityRole="button"
          accessibilityLabel="Licenses"
        >
          <Text style={{ color: fg, fontSize: 16 }}>ⓘ</Text>
        </Pressable>
        <View style={styles.viewToggle}>
          {(['walk', 'rich'] as const).map((v) => (
            <Pressable
              key={v}
              style={[styles.segment, { backgroundColor: view === v ? fg : bg, borderColor: fg }]}
              onPress={() => setView(v)}
            >
              <Text style={{ color: view === v ? bg : fg, fontSize: 13 }}>{v === 'walk' ? 'Walk' : 'Rich'}</Text>
            </Pressable>
          ))}
        </View>
        {view === 'rich' ? (
          <Pressable
            style={[styles.units, { backgroundColor: bg, borderColor: fg }]}
            onPress={() => setDistanceUnits((u) => (u === 'metric' ? 'us' : 'metric'))}
            accessibilityRole="button"
            accessibilityLabel={
              distanceUnits === 'metric' ? 'Distances in meters; show feet' : 'Distances in feet; show meters'
            }
          >
            <Text style={{ fontSize: 14 }}>
              <Text style={distanceUnits === 'metric' ? { color: fg, fontWeight: '700' } : { color: '#9ca3af' }}>
                m
              </Text>
              <Text style={{ color: '#9ca3af' }}> / </Text>
              <Text style={distanceUnits === 'us' ? { color: fg, fontWeight: '700' } : { color: '#9ca3af' }}>ft</Text>
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          style={[styles.mute, { backgroundColor: bg, borderColor: fg }]}
          onPress={() => setMuted((m) => !m)}
          accessibilityRole="button"
          accessibilityLabel={muted ? 'Unmute' : 'Mute'}
        >
          <Text style={{ fontSize: 20 }}>{muted ? '🔇' : '🔊'}</Text>
        </Pressable>
        {moved && live.position ? (
          <Pressable
            style={[styles.backToGps, { backgroundColor: bg, borderColor: fg }]}
            onPress={() => walk.setOverride('position', undefined)}
          >
            <Text style={{ color: fg, fontSize: 14 }}>Back to GPS</Text>
          </Pressable>
        ) : null}
      </View>
      {status || playback.error ? (
        <View style={styles.bar}>
          {status ? <Text style={[styles.note, { color: fg }]}>{status}</Text> : null}
          {playback.error ? <Text style={styles.error}>{playback.error}</Text> : null}
        </View>
      ) : null}
      {view === 'rich' ? (
        <View style={styles.panel}>
          <MetadataPanel
            rows={rows}
            anyEdited={Object.keys(walk.overrides).some((key) => key !== 'position' || live.position !== null)}
            onRevertAll={walk.revertAll}
            note={walk.weatherError ? `Weather: ${walk.weatherError}` : null}
            dark={dark}
          />
        </View>
      ) : null}
      <LicensesModal visible={showLicenses} onClose={() => setShowLicenses(false)} dark={dark} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  mapArea: { flex: 1, alignItems: 'stretch', justifyContent: 'center' },
  info: {
    position: 'absolute',
    top: 12,
    left: 12,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewToggle: { position: 'absolute', top: 12, right: 12, flexDirection: 'row' },
  segment: { borderWidth: 1, paddingHorizontal: 14, paddingVertical: 6 },
  // Above the map's attribution button.
  mute: {
    position: 'absolute',
    bottom: 40,
    right: 12,
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Above the mute button.
  units: {
    position: 'absolute',
    bottom: 92,
    right: 12,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backToGps: {
    position: 'absolute',
    bottom: 16,
    alignSelf: 'center',
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  bar: { alignItems: 'center', padding: 12, gap: 6 },
  panel: { flex: 1 },
  note: { fontSize: 13, textAlign: 'center' },
  start: { alignItems: 'center', justifyContent: 'center', gap: 16 },
  startButton: {
    width: 180,
    height: 180,
    borderRadius: 90,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  startIcon: { fontSize: 56, marginLeft: 8 },
  startLabel: { fontSize: 24, fontWeight: '600' },
  error: { color: '#dc2626', fontSize: 13, textAlign: 'center' },
  licensesLink: { position: 'absolute', bottom: 32, padding: 8 },
});
