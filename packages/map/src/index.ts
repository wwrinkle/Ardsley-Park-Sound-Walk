// The walk's map: one MapLibre style and a SoundMap component, SoundMap.native.tsx (@maplibre/maplibre-react-native)
// and SoundMap.tsx for the web (maplibre-gl + pmtiles), used by the walker and the admin (docs/ARCHITECTURE.md, 5.4).
export { SoundMap, type WebSoundMapProps } from './SoundMap';
export { buildWalkStyle } from './style';
export type { MapView, SoundMapProps } from './types';
