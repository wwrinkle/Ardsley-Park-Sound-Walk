# Map sprites

Protomaps' `sprites/v4/light` sheet from [protomaps/basemaps-assets](https://github.com/protomaps/basemaps-assets)
(MIT, derived from tangrams/icons: see LICENSE.md). It holds the POI, one-way arrow, highway shield and town icons.

The files are stored under different names from the ones MapLibre requests, because of how Metro bundles them:

| Stored | Served as | Why |
| --- | --- | --- |
| `light.spritepng` | `light.png` | Expo bundles `.png` as an Android image resource, which has no file path to copy from |
| `light-2x.spritepng` | `light@2x.png` | same, and Metro reads `@2x` as a screen-density variant of `light.png` |
| `light.json` | `light.json` | |
| `light-2x.json` | `light@2x.json` | kept next to its image |

`src/nativeAssets.ts` and `scripts/copy-web-assets.js` copy them out under the served names.
