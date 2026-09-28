// MAP SPIKE (throwaway), native: MapLibre + the bundled walk-data/map.pmtiles, one test zone, a draggable pin, and
// audio controls to check the map doesn't hurt audio. See docs/ARCHITECTURE.md section 5.4. Logs use [MAPSPIKE].

import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { Camera, Map, ViewAnnotation } from '@maplibre/maplibre-react-native';
import { measureAudioLoad, toggleStrudelProofOfLife } from '../audio/strudelSetup';
import {
  REMOTE_DEMO_STYLE,
  TEST_ZONE,
  WALK_BOUNDS,
  WALK_CENTER,
  buildWalkStyle,
  isInsidePolygon,
  type LngLat,
} from './walkArea';

const log = (...args: unknown[]) => console.log('[MAPSPIKE]', ...args);

type StyleMode = 'local' | 'remote';

export function MapSpike({ onClose }: { onClose: () => void }) {
  const [styleMode, setStyleMode] = useState<StyleMode>('local');
  const [mapMounted, setMapMounted] = useState(true);
  const [tilesUri, setTilesUri] = useState<string | null>(null);
  const [status, setStatus] = useState<string[]>([]);
  const [pin, setPin] = useState<LngLat>(WALK_CENTER);
  const [synthPlaying, setSynthPlaying] = useState(false);
  const [loadLines, setLoadLines] = useState<string[]>([]);
  const [loadRunning, setLoadRunning] = useState(false);

  const addStatus = (line: string) => {
    log(line);
    setStatus((prev) => [...prev.slice(-5), line]);
  };

  // expo-asset copies the bundled file out of the APK into the cache directory (Android release) and gives a real
  // file:// path, which is what MapLibre's pmtiles:// source needs.
  useEffect(() => {
    (async () => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro asset import
        const asset = Asset.fromModule(require('../../walk-data/map.pmtiles'));
        await asset.downloadAsync();
        const uri = asset.localUri ?? asset.uri;
        const file = new File(uri);
        addStatus(`tiles at ${uri} (exists=${file.exists}, ${file.exists ? file.size : 0} bytes)`);
        setTilesUri(uri);
      } catch (err) {
        addStatus(`asset load failed: ${String(err)}`);
      }
    })();
  }, []);

  const mapStyle = useMemo(() => {
    if (styleMode === 'remote') return REMOTE_DEMO_STYLE;
    return tilesUri ? buildWalkStyle(`pmtiles://${tilesUri}`) : null;
  }, [styleMode, tilesUri]);

  const inside = isInsidePolygon(pin, TEST_ZONE);
  useEffect(() => {
    log(`pin ${pin[0].toFixed(6)},${pin[1].toFixed(6)} inside=${inside}`);
  }, [pin, inside]);

  const onSynthPress = () => {
    toggleStrudelProofOfLife()
      .then(setSynthPlaying)
      .catch((err) => log('synth error', err));
  };

  const onMeasurePress = () => {
    if (loadRunning) return;
    setLoadRunning(true);
    setLoadLines([]);
    log(`measuring: map=${mapMounted ? styleMode : 'unmounted'}`);
    measureAudioLoad(10, (line) => setLoadLines((prev) => [...prev, line]))
      .catch((err) => log('measure error', err))
      .finally(() => setLoadRunning(false));
  };

  return (
    <View style={styles.container}>
      <View style={styles.mapArea}>
        {mapMounted && mapStyle ? (
          <Map
            key={styleMode}
            style={styles.map}
            mapStyle={mapStyle}
            onPress={(e) => setPin(e.nativeEvent.lngLat)}
            onDidFinishLoadingMap={() => addStatus(`map loaded (${styleMode})`)}
            onDidFailLoadingMap={() => addStatus(`map FAILED to load (${styleMode})`)}
          >
            <Camera initialViewState={{ bounds: WALK_BOUNDS }} />
            <ViewAnnotation
              id="pin"
              lngLat={pin}
              draggable
              onDrag={(e) => setPin(e.nativeEvent.lngLat)}
              onDragEnd={(e) => setPin(e.nativeEvent.lngLat)}
            >
              <View style={[styles.pin, inside && styles.pinInside]} />
            </ViewAnnotation>
          </Map>
        ) : (
          <View style={[styles.map, styles.placeholder]}>
            <Text>{mapMounted ? 'loading tiles…' : 'map unmounted'}</Text>
          </View>
        )}
      </View>

      <ScrollView style={styles.panel} contentContainerStyle={styles.panelContent}>
        <Text style={styles.zone}>
          Pin {inside ? 'INSIDE' : 'outside'} test zone ({pin[0].toFixed(5)}, {pin[1].toFixed(5)})
        </Text>
        <View style={styles.row}>
          <Button label={`Style: ${styleMode}`} onPress={() => setStyleMode(styleMode === 'local' ? 'remote' : 'local')} />
          <Button label={mapMounted ? 'Unmount map' : 'Mount map'} onPress={() => setMapMounted(!mapMounted)} />
        </View>
        <View style={styles.row}>
          <Button label={synthPlaying ? 'Stop synth' : 'Play synth'} onPress={onSynthPress} />
          <Button label={loadRunning ? 'Measuring…' : 'Measure load (10 s)'} onPress={onMeasurePress} />
          <Button label="Back" onPress={onClose} />
        </View>
        {loadLines.map((line, i) => (
          <Text key={`l${i}`} style={styles.mono}>
            {line}
          </Text>
        ))}
        {status.map((line, i) => (
          <Text key={`s${i}`} style={styles.mono}>
            {line}
          </Text>
        ))}
      </ScrollView>
    </View>
  );
}

function Button({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.button} onPress={onPress}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  mapArea: { flex: 3 },
  map: { flex: 1 },
  placeholder: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#eee' },
  pin: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#ef4444',
    borderWidth: 3,
    borderColor: '#fff',
  },
  pinInside: { backgroundColor: '#7c3aed' },
  panel: { flex: 2 },
  panelContent: { padding: 12, gap: 8 },
  zone: { fontSize: 15, fontWeight: '600' },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  button: { backgroundColor: '#1f2937', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 6 },
  buttonText: { color: '#fff' },
  mono: { fontFamily: 'monospace', fontSize: 11 },
});
