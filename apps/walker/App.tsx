// The walker (docs/ARCHITECTURE.md, section 5.1): the walk's map in one of two views. The walk plays by itself: every
// playing zone's behavior, mixed (createZoneMixer), through Tone.js and rn-web-audio-compat. Playback starts when the
// walker opens, silent until the dot is in a zone (useWalkPlayback). A landing screen comes first (src/About.tsx): what the
// walk is and how to walk it, and a Start button. Browsers only start audio from a click, so on web that button also
// starts the audio, and the map loads after it.
// - Walk view: the map and the walker's dot. The dot follows GPS (solid, with its accuracy circle); dragged,
//   it turns hollow and "Back to GPS" appears. On web the dot starts in the middle of the walk, and "Use my location"
//   switches it to the browser's location, which follows only while the page is open with the screen on (gps.web.ts).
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
import { AboutModal, Landing } from './src/About';
import { audioNeedsGesture } from './src/audioGate';
import { CAN_ASK_GPS, HAS_GPS, requestLocation, useGps } from './src/useGps';
import { LicensesModal } from './src/Licenses';
import { MetadataPanel } from './src/MetadataPanel';
import { markStartTapped } from './src/outputRecording';
import { RecordButton, RecordingsModal } from './src/Recordings';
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

// Web starts without GPS, with the pin in the middle of the walk.
const INITIAL_OVERRIDES: Overrides = HAS_GPS ? {} : { position: boundsCenter(WALK_BOUNDS) };

const LOCALE_UNITS = unitSystemForLocale(Intl.DateTimeFormat().resolvedOptions().locale);

export default function App() {
  const [started, setStarted] = useState(false);
  return (
    <SafeAreaProvider>{started ? <Walker /> : <StartScreen onStarted={() => setStarted(true)} />}</SafeAreaProvider>
  );
}

// The landing screen. Where audio needs a gesture (web), Start creates the audio engine inside the click, which lets
// the browser start its AudioContext; on native it only opens the walker, which starts the audio itself.
function StartScreen({ onStarted }: { onStarted: () => void }) {
  const dark = useColorScheme() === 'dark';
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showLicenses, setShowLicenses] = useState(false);
  const start = () => {
    // A recording build (EXPO_PUBLIC_RECORDING=1): a clap, marked in the recording, to line it up with a video.
    markStartTapped();
    if (!audioNeedsGesture()) {
      onStarted();
      return;
    }
    setStarting(true);
    setError(null);
    startWalkAudio().then(onStarted, (err: unknown) => {
      setError(String((err as Error)?.message ?? err));
      setStarting(false);
    });
  };
  return (
    <View style={[styles.container, { backgroundColor: dark ? '#111' : '#fff' }]}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Landing dark={dark} starting={starting} error={error} onStart={start} onLicenses={() => setShowLicenses(true)} />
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
  // Native follows GPS from the start; web after "Use my location" (locateMe).
  const [following, setFollowing] = useState(HAS_GPS);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);
  const gps = useGps(following);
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
  // ⓘ opens About, whose Licenses link swaps it for the licenses.
  const [sheet, setSheet] = useState<'about' | 'licenses' | 'recordings' | null>(null);
  const playback = useWalkPlayback(ZONES, values, muted, ZONE_DEBUG);

  // Web: asks for one position first (the permission prompt), and only then lets GPS move the dot, so a refusal
  // leaves the dot where it was.
  const locateMe = () => {
    setLocating(true);
    setLocateError(null);
    requestLocation()
      .then(
        () => {
          walk.setOverride('position', undefined);
          setFollowing(true);
        },
        (err: unknown) => setLocateError(`Location: ${String((err as Error)?.message ?? err)}`),
      )
      .finally(() => setLocating(false));
  };

  // Web: back to the dot. A dot the walker dragged stays where it is; one that was following the browser's location
  // (which can be far from the park, on a desktop) goes back to the middle of the walk.
  const stopLocating = () => {
    setFollowing(false);
    if (!moved) walk.setOverride('position', boundsCenter(WALK_BOUNDS));
  };

  const fg = dark ? '#eee' : '#1a1a1a';
  const bg = dark ? '#111' : '#fff';
  const status = gps.error
    ? `GPS: ${gps.error}`
    : following && !values.position
      ? 'Waiting for GPS…'
      : !playback.inWalk
        ? 'Walk into the park to hear the music.'
        : playback.state === 'starting'
          ? 'Starting the music…'
          : null;
  // A browser stops the music when the screen locks or the page is hidden.
  const webHint =
    following && !HAS_GPS && !moved
      ? 'Keep this page open with the screen on. The iPhone and Android apps, coming soon, keep playing with it locked.'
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
          onPress={() => setSheet('about')}
          accessibilityRole="button"
          accessibilityLabel="About"
        >
          <Text style={{ color: fg, fontSize: 16 }}>ⓘ</Text>
        </Pressable>
        <View style={styles.record}>
          <RecordButton bg={bg} fg={fg} onPress={() => setSheet('recordings')} />
        </View>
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
        <View style={styles.positionButtons} pointerEvents="box-none">
          {CAN_ASK_GPS && !following ? (
            <Pressable
              style={[styles.positionButton, { backgroundColor: bg, borderColor: fg }]}
              disabled={locating}
              onPress={locateMe}
              accessibilityRole="button"
            >
              <Text style={{ color: fg, fontSize: 14 }}>{locating ? 'Finding you…' : 'Use my location'}</Text>
            </Pressable>
          ) : null}
          {moved && live.position ? (
            <Pressable
              style={[styles.positionButton, { backgroundColor: bg, borderColor: fg }]}
              onPress={() => walk.setOverride('position', undefined)}
              accessibilityRole="button"
            >
              <Text style={{ color: fg, fontSize: 14 }}>Back to GPS</Text>
            </Pressable>
          ) : null}
          {following && !HAS_GPS ? (
            <Pressable
              style={[styles.positionButton, { backgroundColor: bg, borderColor: fg }]}
              onPress={stopLocating}
              accessibilityRole="button"
            >
              <Text style={{ color: fg, fontSize: 14 }}>Stop using my location</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      {status || webHint || locateError || playback.error ? (
        <View style={styles.bar}>
          {status ? <Text style={[styles.note, { color: fg }]}>{status}</Text> : null}
          {webHint ? <Text style={[styles.note, { color: fg }]}>{webHint}</Text> : null}
          {locateError ? <Text style={styles.error}>{locateError}</Text> : null}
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
      <AboutModal
        visible={sheet === 'about'}
        dark={dark}
        onClose={() => setSheet(null)}
        onLicenses={() => setSheet('licenses')}
      />
      <LicensesModal visible={sheet === 'licenses'} onClose={() => setSheet(null)} dark={dark} />
      <RecordingsModal visible={sheet === 'recordings'} onClose={() => setSheet(null)} dark={dark} />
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
  // A recording build's REC button, under ⓘ.
  record: { position: 'absolute', top: 56, left: 12 },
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
  // Use my location, Back to GPS, Stop using my location: side by side, centered at the bottom of the map.
  positionButtons: {
    position: 'absolute',
    // Above the map's attribution, which opens across the bottom on a narrow screen.
    bottom: 48,
    // Clear of the mute button at the bottom right.
    left: 64,
    right: 64,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  positionButton: {
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  bar: { alignItems: 'center', padding: 12, gap: 6 },
  panel: { flex: 1 },
  note: { fontSize: 13, textAlign: 'center' },
  error: { color: '#dc2626', fontSize: 13, textAlign: 'center' },
});
