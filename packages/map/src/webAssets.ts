// On web the fonts and sprites are served from the app's public/ folder (scripts/copy-web-assets.js copies them there).
// They're found next to the page, not at the site's root, so the app works from a subfolder too (the walker on GitHub
// Pages). MapLibre needs absolute URLs, and its {fontstack} and {range} placeholders mustn't be URL-encoded, so the
// page's folder is resolved first and the rest appended.
import type { MapAssets } from './style';

export function mapAssets(): MapAssets {
  const base = new URL('.', document.baseURI).href;
  return {
    glyphs: `${base}glyphs/{fontstack}/{range}.pbf`,
    sprites: `${base}sprites`,
  };
}
