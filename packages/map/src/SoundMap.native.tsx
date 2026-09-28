// Native SoundMap: @maplibre/maplibre-react-native. Proven on Android in the spike (docs/ARCHITECTURE.md, section 5.4).
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Camera, Map, ViewAnnotation } from '@maplibre/maplibre-react-native';
import { buildWalkStyle } from './style';
import { DEFAULT_PIN_COLOR, type SoundMapProps } from './types';

export function SoundMap({ tilesUrl, bounds, maxBounds, minZoom, overlay, pin, pinColor, onPinChange }: SoundMapProps) {
  const mapStyle = useMemo(() => buildWalkStyle(tilesUrl, overlay), [tilesUrl, overlay]);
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
