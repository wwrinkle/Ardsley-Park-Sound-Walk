#!/usr/bin/env node
// Writes walk-data/field-sports.json: one point per sports field in the map area, labelled with its sport. The
// Protomaps tiles have the field shapes but drop OpenStreetMap's sport tag, so this asks OpenStreetMap directly
// (Overpass API). Re-run after re-cutting walk-data/map.pmtiles: npm run walk-data:field-sports
// The data is © OpenStreetMap contributors (ODbL), credited in the map's attribution.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PMTiles } from 'pmtiles';

const WALK_DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'walk-data');
const OUT = path.join(WALK_DATA, 'field-sports.json');

// The tile extract's bounds, from its header.
const buf = fs.readFileSync(path.join(WALK_DATA, 'map.pmtiles'));
const source = {
  getKey: () => 'map.pmtiles',
  getBytes: async (offset, length) => ({ data: buf.buffer.slice(buf.byteOffset + offset, buf.byteOffset + offset + length) }),
};
const { minLon, minLat, maxLon, maxLat } = await new PMTiles(source).getHeader();

const query = `[out:json][timeout:60];way(${minLat},${minLon},${maxLat},${maxLon})[leisure=pitch][sport];out tags geom;`;
const res = await fetch('https://overpass-api.de/api/interpreter', {
  method: 'POST',
  // Overpass refuses requests without an identifying User-Agent.
  headers: { 'User-Agent': 'SoundWalk-walk-data/1.0 (fetch-field-sports.mjs)' },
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

const features = elements
  .filter((e) => e.type === 'way' && e.geometry?.length > 2)
  .sort((a, b) => a.id - b.id)
  .map((e) => ({
    type: 'Feature',
    properties: { label: label(e.tags.sport), sport: e.tags.sport, osm: `way/${e.id}` },
    geometry: { type: 'Point', coordinates: centroid(e.geometry).map((v) => Math.round(v * 1e6) / 1e6) },
  }));

fs.writeFileSync(OUT, JSON.stringify({ type: 'FeatureCollection', features }, null, 1) + '\n');
console.log(`${features.length} fields written to ${path.relative(process.cwd(), OUT)}`);
