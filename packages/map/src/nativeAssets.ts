// MapLibre Native reads glyphs and sprites through URLs: a {fontstack}/{range}.pbf template, and a sprite base it
// appends @2x.json / @2x.png to. The bundled files need that layout on disk, but expo-asset gives each one a hashed name
// in a flat cache folder, so this copies them into cache/glyphs/<font>/<range>.pbf and cache/sprites/{light,walk}*.
// Glyphs: one Latin range per font, since every name in the walk's tile extract is ASCII.
import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';
import type { MapAssets } from './style';

/* eslint-disable @typescript-eslint/no-require-imports -- Metro asset imports */
const GLYPH_FILES = [
  { font: 'NotoSans-Regular', range: '0-255', module: require('../glyphs/NotoSans-Regular/0-255.pbf') },
  { font: 'NotoSans-Medium', range: '0-255', module: require('../glyphs/NotoSans-Medium/0-255.pbf') },
  { font: 'NotoSans-Italic', range: '0-255', module: require('../glyphs/NotoSans-Italic/0-255.pbf') },
];
// The files are stored under names Metro bundles as plain files, and copied out under the names MapLibre asks for
// (sprites/README.md). Metro treats .json as code, so the indexes arrive as objects and are written back out.
const SPRITE_FILES = [
  { name: 'light.png', module: require('../sprites/light.spritepng') },
  { name: 'light@2x.png', module: require('../sprites/light-2x.spritepng') },
  { name: 'light.json', json: require('../sprites/light.json') },
  { name: 'light@2x.json', json: require('../sprites/light-2x.json') },
  { name: 'walk.png', module: require('../sprites/walk.spritepng') },
  { name: 'walk@2x.png', module: require('../sprites/walk-2x.spritepng') },
  { name: 'walk.json', json: require('../sprites/walk.json') },
  { name: 'walk@2x.json', json: require('../sprites/walk-2x.json') },
];
/* eslint-enable @typescript-eslint/no-require-imports */

async function copyAsset(module: number, dest: File) {
  const asset = Asset.fromModule(module);
  await asset.downloadAsync();
  await new File(asset.localUri ?? asset.uri).copy(dest, { overwrite: true });
}

const withoutSlash = (uri: string) => uri.replace(/\/$/, '');

let prepared: Promise<MapAssets> | null = null;

export function prepareMapAssets(): Promise<MapAssets> {
  prepared ??= (async () => {
    const glyphs = new Directory(Paths.cache, 'glyphs');
    for (const { font, range, module } of GLYPH_FILES) {
      const dir = new Directory(glyphs, font);
      dir.create({ intermediates: true, idempotent: true });
      await copyAsset(module, new File(dir, `${range}.pbf`));
    }
    const sprites = new Directory(Paths.cache, 'sprites');
    sprites.create({ intermediates: true, idempotent: true });
    for (const file of SPRITE_FILES) {
      const dest = new File(sprites, file.name);
      if ('json' in file) {
        dest.create({ overwrite: true });
        dest.write(JSON.stringify(file.json));
      } else {
        await copyAsset(file.module, dest);
      }
    }
    return {
      glyphs: `${withoutSlash(glyphs.uri)}/{fontstack}/{range}.pbf`,
      sprites: withoutSlash(sprites.uri),
    };
  })();
  prepared.catch(() => {
    prepared = null;
  });
  return prepared;
}
