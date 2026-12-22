// Builds data/generated/land-dots.json: an evenly spaced grid of points that
// fall on land, used to draw the dotted globe. Source: Natural Earth via
// the world-atlas package (public domain).
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { feature } from 'topojson-client';
import { geoContains, geoBounds } from 'd3-geo';

const require = createRequire(import.meta.url);
const topo = JSON.parse(await readFile(require.resolve('world-atlas/land-50m.json'), 'utf8'));
const land = feature(topo, topo.objects.land);
// Split into separate land masses with bounding boxes, so each point only
// gets the full (slow) polygon test against land that could contain it.
const parts = land.features.flatMap((f) =>
  f.geometry.type === 'MultiPolygon'
    ? f.geometry.coordinates.map((c) => ({ type: 'Polygon', coordinates: c }))
    : [f.geometry],
).map((g) => ({ g, b: geoBounds(g) }));
const inBox = ([[x0, y0], [x1, y1]], lon, lat) =>
  lat >= y0 && lat <= y1 && (x0 <= x1 ? lon >= x0 && lon <= x1 : lon >= x0 || lon <= x1);
const onLand = (lon, lat) => parts.some(({ g, b }) => inBox(b, lon, lat) && geoContains(g, [lon, lat]));

const STEP = 0.7; // degrees between dot rows
const dots = [];
for (let lat = -85; lat <= 85; lat += STEP) {
  // Keep spacing even on the sphere: fewer dots per row near the poles.
  const n = Math.max(1, Math.round((360 / STEP) * Math.cos((lat * Math.PI) / 180)));
  for (let i = 0; i < n; i++) {
    const lon = -180 + (i * 360) / n;
    if (onLand(lon, lat)) dots.push(+lat.toFixed(2), +lon.toFixed(2));
  }
}
await writeFile(new URL('../data/generated/land-dots.json', import.meta.url), JSON.stringify(dots));
console.log(`land-dots.json: ${dots.length / 2} dots`);

// Country shapes for the outline, map, hex and relief views.
const world = await readFile(require.resolve('world-atlas/countries-50m.json'), 'utf8');
await writeFile(new URL('../data/generated/world.json', import.meta.url), world);
console.log('world.json: country shapes');
