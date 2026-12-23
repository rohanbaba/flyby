// Builds data/generated/airports.json from the public-domain OurAirports
// dataset: IATA code -> name, city, country, latitude, longitude, ICAO code.
import { readFile, writeFile } from 'node:fs/promises';
import { parseCsvObjects } from '../src/ingest/csv.js';

const BASE = 'https://raw.githubusercontent.com/davidmegginson/ourairports-data/main';

const [airportsCsv, countriesCsv] = await Promise.all(
  ['airports.csv', 'countries.csv'].map(async (f) => {
    const res = await fetch(`${BASE}/${f}`);
    if (!res.ok) throw new Error(`Download failed for ${f}: ${res.status}`);
    return res.text();
  }),
);

const overrides = JSON.parse(await readFile(new URL('./city-overrides.json', import.meta.url), 'utf8'));
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// "Paris (Roissy-en-France, Val-d'Oise)" -> "Paris", "London, Essex" -> "London"
const cleanCity = (c) => c.replace(/\s*\(.*?\)\s*/g, ' ').split(',')[0].trim();

const countries = Object.fromEntries(parseCsvObjects(countriesCsv).map((c) => [c.code, c.name]));
const rank = { large_airport: 3, medium_airport: 2, small_airport: 1 };
const out = {};
for (const a of parseCsvObjects(airportsCsv)) {
  const iata = a.iata_code;
  if (!/^[A-Z0-9]{3}$/.test(iata) || a.type === 'closed') continue;
  // The official town stays findable: "Köln" finds Cologne.
  const town = cleanCity(a.municipality);
  const city = overrides[iata] || town;
  const entry = {
    name: a.name,
    city,
    country: countries[a.iso_country] || a.iso_country,
    cc: a.iso_country,
    lat: +(+a.latitude_deg).toFixed(4),
    lon: +(+a.longitude_deg).toFixed(4),
    ...(/^[A-Z]{4}$/.test(a.icao_code || a.gps_code) ? { icao: a.icao_code || a.gps_code } : {}),
    ...(town !== city && plain(town) !== plain(city) && !plain(a.name).includes(plain(town)) ? { aka: town } : {}),
    r: Math.max(0, (rank[a.type] || 0) - (a.scheduled_service === 'yes' ? 0 : 1)),
  };
  // Some codes appear twice (heliports etc.): keep the biggest airport.
  if (!out[iata] || entry.r > out[iata].r) out[iata] = entry;
}
// Keep the size (3 large, 2 medium) so search can list big airports first.
// Scheduled service matters more than runway size, so airports without it drop one.
for (const v of Object.values(out)) if (v.r < 2) delete v.r;
await writeFile(new URL('../data/generated/airports.json', import.meta.url), JSON.stringify(out));
console.log(`airports.json: ${Object.keys(out).length} airports`);
