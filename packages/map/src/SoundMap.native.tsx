// Native SoundMap: @maplibre/maplibre-react-native. Proven on Android in the spike (docs/ARCHITECTURE.md, section 5.4).
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Camera, Map, ViewAnnotation } from '@maplibre/maplibre-react-native';
import { buildWalkStyle, type MapAssets } from './style';
import { prepareMapAssets } from './nativeAssets';
import { DEFAULT_PIN_COLOR, type SoundMapProps } from './types';

export function SoundMap({
  tilesUrl,
  bounds,
  maxBounds,
  minZoom,
  overlay,
  zones,
  parkLabels,
  pin,
  pinColor,
  onPinChange,
}: SoundMapProps) {
  // undefined while the fonts and sprites are being copied, null if that failed (the map then has no labels or icons).
  const [assets, setAssets] = useState<MapAssets | null | undefined>(undefined);
  useEffect(() => {
    prepareMapAssets()
      .then(setAssets)
      .catch((err) => {
        console.warn('[SoundMap] fonts/sprites unavailable, no labels or icons', err);
        setAssets(null);
      });
  }, []);
  const mapStyle = useMemo(
    () => buildWalkStyle({ tilesUrl, overlay, zones, parkLabels, assets }),
    [tilesUrl, overlay, zones, parkLabels, assets]
  );
  if (assets === undefined) return <View style={styles.map} />;
  return (
    <Map style={styles.map} mapStyle={mapStyle} onPress={(e) => onPinChange(e.nativeEvent.lngLat)}>
      <Camera initialViewState={{ bounds }} maxBounds={maxBounds} minZoom={minZoom} />
      <ViewAnnotation
        id="pin"
        lngLat={pin}
        draggable
        onDrag={(e) => onPinChange(e.nativeEvent.lngLat)}
        onDragEnd={(e) => onPinChange(e.nativeEvent.lngLat)}
      >
        <View style={[styles.pin, { backgroundColor: pinColor ?? DEFAULT_PIN_COLOR }]} />
      </ViewAnnotation>
    </Map>
  );
}

const styles = StyleSheet.create({
  map: { flex: 1 },
  pin: { width: 22, height: 22, borderRadius: 11, borderWidth: 3, borderColor: '#fff' },
});
