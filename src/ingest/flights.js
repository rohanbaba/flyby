// Turns a flight log CSV into a clean list of flights.
//
// Supported inputs:
//  - Flighty's CSV export
//  - The generic Flyby format (see docs/csv-format.md): date, from, to, plus
//    optional airline and flight columns.
// Column names are matched loosely, so most flight logs with a date and two
// airport codes per row will work.
import { parseCsvObjects } from './csv.js';

const ALIASES = {
  date: ['date', 'flight date', 'departure date', 'dep date', 'day'],
  from: ['from', 'origin', 'departure airport', 'from airport', 'dep airport', 'departure', 'dep'],
  to: ['to', 'destination', 'arrival airport', 'to airport', 'arr airport', 'arrival', 'arr'],
  airline: ['airline', 'carrier', 'airline name'],
  flight: ['flight', 'flight number', 'flight no', 'flight #', 'flight_number'],
  aircraft: ['aircraft type name', 'aircraft', 'aircraft type', 'plane'],
  canceled: ['canceled', 'cancelled'],
  divertedTo: ['diverted to'],
  trip: ['trip', 'trip name', 'tag'],
};

const norm = (s) => s.toLowerCase().replace(/[_\s]+/g, ' ').trim();

function columnMap(headers) {
  const byNorm = new Map(headers.map((h) => [norm(h), h]));
  const map = {};
  for (const [key, names] of Object.entries(ALIASES)) {
    const hit = names.find((n) => byNorm.has(n));
    if (hit) map[key] = byNorm.get(hit);
  }
  return map;
}

// Accepts 2026-03-04, 2026-03-04T10:20, 2026/03/04, 04/03/2026 is ambiguous
// so day-first vs month-first is guessed from values over 12.
function parseDate(raw) {
  if (!raw) return null;
  let m = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) {
    let [a, b] = [+m[1], +m[2]];
    const [d, mo] = a > 12 ? [a, b] : b > 12 ? [b, a] : [b, a]; // default month-first
    return `${m[3]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  const t = Date.parse(raw);
  return Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
}

const truthy = (v) => /^(true|yes|y|1)$/i.test(v || '');

export function parseFlights(csvText, airports) {
  const rows = parseCsvObjects(csvText);
  if (!rows.length) return { flights: [], skipped: [] };
  const cols = columnMap(Object.keys(rows[0]));
  for (const need of ['date', 'from', 'to']) {
    if (!cols[need]) {
      throw new Error(
        `Could not find a "${need}" column. Found columns: ${Object.keys(rows[0]).join(', ')}`,
      );
    }
  }

  const flights = [];
  const skipped = [];
  rows.forEach((r, i) => {
    const line = i + 2;
    if (cols.canceled && truthy(r[cols.canceled])) return skipped.push({ line, reason: 'canceled' });
    const date = parseDate(r[cols.date]);
    const from = (r[cols.from] || '').toUpperCase();
    let to = (r[cols.to] || '').toUpperCase();
    const diverted = cols.divertedTo && (r[cols.divertedTo] || '').toUpperCase();
    if (diverted) to = diverted;
    if (!date) return skipped.push({ line, reason: `unreadable date "${r[cols.date]}"` });
    const a = airports[from];
    const b = airports[to];
    if (!a || !b) {
      return skipped.push({ line, reason: `unknown airport ${!a ? from : to}` });
    }
    if (from === to) return skipped.push({ line, reason: 'same origin and destination' });
    const km = distanceKm(a, b);
    flights.push({
      date,
      from,
      to,
      fromAirport: a,
      toAirport: b,
      airline: cols.airline ? r[cols.airline] : '',
      flight: cols.flight ? r[cols.flight] : '',
      aircraft: cols.aircraft ? r[cols.aircraft] : '',
      trip: cols.trip ? r[cols.trip] : '',
      km,
      // Rough block time from distance; local times in exports lack time zones.
      minutes: Math.round(30 + (km / 820) * 60),
    });
  });
  flights.sort((x, y) => x.date.localeCompare(y.date));
  return { flights, skipped };
}

export function distanceKm(a, b) {
  const R = 6371;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

// Keep flights inside a date range (inclusive, YYYY-MM-DD strings).
export function filterFlights(flights, { from, to, trip } = {}) {
  return flights.filter(
    (f) =>
      (!from || f.date >= from) &&
      (!to || f.date <= to) &&
      (!trip || f.trip.toLowerCase() === trip.toLowerCase()),
  );
}

export function summarize(flights) {
  const km = flights.reduce((s, f) => s + f.km, 0);
  const airports = new Set(flights.flatMap((f) => [f.from, f.to]));
  const countries = new Set(flights.flatMap((f) => [f.fromAirport.cc, f.toAirport.cc]));
  const airlines = new Set(flights.map((f) => f.airline).filter(Boolean));
  return {
    flights: flights.length,
    km,
    hours: Math.round(flights.reduce((s, f) => s + f.minutes, 0) / 60),
    airports: airports.size,
    countries: countries.size,
    airlines: airlines.size,
    aroundEarth: km / 40075,
  };
}
