// On web the fonts and sprites are served from the app's public/ folder (scripts/copy-web-assets.js copies them there).
import type { MapAssets } from './style';

export function mapAssets(): MapAssets {
  return {
    glyphs: `${window.location.origin}/glyphs/{fontstack}/{range}.pbf`,
    sprite: `${window.location.origin}/sprites/light`,
  };
}
