// Native SoundMap: @maplibre/maplibre-react-native. Proven on Android in the spike (docs/ARCHITECTURE.md, section 5.4).
// The style (buildWalkStyle) holds the basemap and the walk's static sources. The position and rich layers are Layer
// components below the labels: changing the style prop reloads the whole map, so the view and the walker's position
// never go through it.
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Camera, GeoJSONSource, Layer, Map, ViewAnnotation, type LayerProps } from '@maplibre/maplibre-react-native';
import {
  accuracyFeatures,
  buildWalkStyle,
  labelsBegin,
  LINK_LABEL_LAYERS,
  linkFeatures,
  LINKS_SOURCE,
  POSITION_LAYERS,
  POSITION_SOURCE,
  richLayers,
  type MapAssets,
} from './style';
import { prepareMapAssets } from './nativeAssets';
import { PIN_COLOR, type SoundMapProps } from './types';

const RICH_LAYERS = richLayers();
const RICH_STATIC_LAYERS = RICH_LAYERS.filter((layer) => 'source' in layer && layer.source !== LINKS_SOURCE);
const RICH_LINK_LAYERS = RICH_LAYERS.filter((layer) => 'source' in layer && layer.source === LINKS_SOURCE);

export function SoundMap({
  tilesUrl,
  bounds,
  maxBounds,
  minZoom,
  view,
  overlay,
  zones,
  activePoints = [],
  pointLabels,
  parkLabels,
  pin,
  pinMoved,
  accuracyMeters = null,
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
  const accuracy = useMemo(
    () => accuracyFeatures(pinMoved ? null : pin, accuracyMeters),
    [pin, pinMoved, accuracyMeters]
  );
  const activeKey = activePoints.join(',');
  const labelsKey = JSON.stringify(pointLabels ?? {});
  const links = useMemo(
    () => linkFeatures(pin, zones, activePoints, pointLabels),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- activeKey and labelsKey stand for activePoints and pointLabels
    [pin, zones, activeKey, labelsKey]
  );
  if (assets === undefined) return <View style={styles.map} />;
  const beforeId = labelsBegin(assets);
  const layer = (spec: (typeof RICH_LAYERS)[number]) => (
    <Layer key={spec.id} {...(spec as LayerProps)} beforeId={beforeId} />
  );
  const rich = view === 'rich';
  return (
    <Map
      style={styles.map}
      mapStyle={mapStyle}
      // Tapping moves the dot in the rich view only: on a walk, a tap is more likely a pan gone wrong.
      onPress={(e) => rich && onPinChange(e.nativeEvent.lngLat)}
    >
      <Camera initialViewState={{ bounds }} maxBounds={maxBounds} minZoom={minZoom} />
      <GeoJSONSource id={POSITION_SOURCE} data={accuracy}>
        {POSITION_LAYERS.map(layer)}
      </GeoJSONSource>
      {rich ? RICH_STATIC_LAYERS.map(layer) : null}
      <GeoJSONSource id={LINKS_SOURCE} data={links}>
        {rich ? RICH_LINK_LAYERS.map(layer) : null}
        {/* The point labels, on top of everything; they need the fonts. */}
        {rich && assets
          ? LINK_LABEL_LAYERS.map((spec) => <Layer key={spec.id} {...(spec as LayerProps)} />)
          : null}
      </GeoJSONSource>
      {pin ? (
        <ViewAnnotation
          id="pin"
          lngLat={pin}
          draggable
          onDrag={(e) => onPinChange(e.nativeEvent.lngLat)}
          onDragEnd={(e) => onPinChange(e.nativeEvent.lngLat)}
        >
          <View style={[styles.pin, pinMoved ? styles.pinMoved : styles.pinGps]} />
        </ViewAnnotation>
      ) : null}
    </Map>
  );
}

// The dot: solid while it follows GPS, hollow once dragged away.
const styles = StyleSheet.create({
  map: { flex: 1 },
  pin: { width: 22, height: 22, borderRadius: 11 },
  pinGps: { backgroundColor: PIN_COLOR, borderWidth: 3, borderColor: '#fff' },
  pinMoved: { backgroundColor: '#fff', borderWidth: 5, borderColor: PIN_COLOR },
});
