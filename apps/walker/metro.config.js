// Learn more https://docs.expo.dev/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Bundle the walk's map tiles (walk-data/map.pmtiles) as an asset.
config.resolver.assetExts.push('pmtiles');

module.exports = config;
