// Learn more https://docs.expo.dev/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Bundle the walk's map tiles (walk-data/map.pmtiles) and the map's label fonts and icon
// sprites (packages/map/glyphs, packages/map/sprites) as assets.
config.resolver.assetExts.push('pmtiles', 'pbf', 'spritepng');

module.exports = config;
