#!/usr/bin/env node
// Writes walk-data/park-labels.json: one labeled point per sports field (its sport) and playground (its name, or
// "Playground") in the map area. The Protomaps tiles have the shapes but drop OpenStreetMap's sport tag and names on
// them, so this asks OpenStreetMap directly (Overpass API). Re-run after re-cutting walk-data/map.pmtiles:
// npm run walk-data:park-labels
// The data is © OpenStreetMap contributors (ODbL), credited in the map's attribution.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PMTiles } from 'pmtiles';

const WALK_DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'walk-data');
const OUT = path.join(WALK_DATA, 'park-labels.json');

// The tile extract's bounds, from its header.
const buf = fs.readFileSync(path.join(WALK_DATA, 'map.pmtiles'));
const source = {
  getKey: () => 'map.pmtiles',
  getBytes: async (offset, length) => ({
    data: buf.buffer.slice(buf.byteOffset + offset, buf.byteOffset + offset + length),
  }),
};
const { minLon, minLat, maxLon, maxLat } = await new PMTiles(source).getHeader();

const bbox = `${minLat},${minLon},${maxLat},${maxLon}`;
const query =
  `[out:json][timeout:60];` +
  `(way(${bbox})[leisure=pitch][sport];way(${bbox})[leisure=playground];node(${bbox})[leisure=playground];);` +
  `out tags geom;`;
const res = await fetch('https://overpass-api.de/api/interpreter', {
  method: 'POST',
  // Overpass refuses requests without an identifying User-Agent.
  headers: { 'User-Agent': 'ArdsleyParkSoundWalk-walk-data/1.0 (fetch-park-labels.mjs)' },
  body: new URLSearchParams({ data: query }),
});
if (!res.ok) throw new Error(`Overpass: HTTP ${res.status} ${await res.text()}`);
const { elements } = await res.json();

// "american_football;soccer" -> "American football / Soccer"
const label = (sport) =>
  sport
    .split(';')
    .map((s) => s.trim().replace(/_/g, ' '))
    .filter(Boolean)
    .map((s) => s[0].toUpperCase() + s.slice(1))
    .join(' / ');

// Area-weighted centroid of the outline; the fields are small and roughly convex, so it lands inside them.
function centroid(points) {
  let a = 0;
  let x = 0;
  let y = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const cross = points[j].lon * points[i].lat - points[i].lon * points[j].lat;
    a += cross;
    x += (points[j].lon + points[i].lon) * cross;
    y += (points[j].lat + points[i].lat) * cross;
  }
  if (a === 0) return [points[0].lon, points[0].lat];
  return [x / (3 * a), y / (3 * a)];
}

const round = (v) => Math.round(v * 1e6) / 1e6;

const features = elements
  .filter((e) => (e.type === 'way' && e.geometry?.length > 2) || e.type === 'node')
  .sort((a, b) => a.type.localeCompare(b.type) || a.id - b.id)
  .map((e) => {
    const playground = e.tags.leisure === 'playground';
    const coordinates = e.type === 'node' ? [e.lon, e.lat] : centroid(e.geometry);
    return {
      type: 'Feature',
      properties: {
        kind: playground ? 'playground' : 'pitch',
        label: playground ? (e.tags.name ?? 'Playground') : label(e.tags.sport),
        ...(playground ? {} : { sport: e.tags.sport }),
        osm: `${e.type}/${e.id}`,
      },
      geometry: { type: 'Point', coordinates: coordinates.map(round) },
    };
  });

fs.writeFileSync(OUT, JSON.stringify({ type: 'FeatureCollection', features }, null, 1) + '\n');
const count = (kind) => features.filter((f) => f.properties.kind === kind).length;
console.log(
  `${count('pitch')} fields and ${count('playground')} playgrounds written to ${path.relative(process.cwd(), OUT)}`,
);
