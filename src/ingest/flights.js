// Turns a flight log CSV into a clean list of flights.
//
// Supported inputs:
//  - Flighty's CSV export
//  - The generic Flyby format (see docs/csv-format.md): date, from, to, plus
//    optional airline and flight columns.
// Column names are matched loosely, so most flight logs with a date and two
// airport codes per row will work.
import { parseCsvObjects } from './csv.js';
import { resolveAirline } from './airlines.js';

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

const MONTH_NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n) => String(n).padStart(2, '0');
const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
function ymd(y, m, d) {
  if (!(y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= DAYS_IN[m - 1])) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

// Are dd/mm/yyyy style dates day-first? Decided once for the whole file, so
// every row reads the same way: day-first if any first number is over 12,
// otherwise month-first.
function dayFirstFor(values) {
  return values.some((v) => {
    const m = (v || '').match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    return m && +m[1] > 12;
  });
}

// Accepts 2026-03-04, 2026-03-04T10:20, 2026/03/04, 04/03/2026 (order from
// dayFirstFor), "4 Mar 2026", "March 4, 2026" and "Mar 4 2026". Never goes
// through UTC, so the day is the same in every time zone.
function parseDate(raw, dayFirst = false) {
  if (!raw) return null;
  raw = raw.trim();
  let m = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) return dayFirst ? ymd(+m[3], +m[2], +m[1]) : ymd(+m[3], +m[1], +m[2]);
  const month = (w) => MONTH_NAMES.indexOf(w.slice(0, 3).toLowerCase()) + 1;
  m = raw.match(/^(\d{1,2})\s+([A-Za-z]{3,})\.?,?\s+(\d{4})/); // 4 Mar 2026
  if (m && month(m[2])) return ymd(+m[3], month(m[2]), +m[1]);
  m = raw.match(/^([A-Za-z]{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/); // March 4, 2026
  if (m && month(m[1])) return ymd(+m[3], month(m[1]), +m[2]);
  return null;
}

const truthy = (v) => /^(true|yes|y|1)$/i.test(v || '');

// Airports are keyed by IATA code (BOM). ICAO codes (VABB) work too.
const icaoIndex = new WeakMap();
function findAirport(airports, code) {
  if (airports[code]) return [code, airports[code]];
  if (code.length !== 4) return [code, null];
  if (!icaoIndex.has(airports)) {
    const idx = new Map();
    for (const [iata, a] of Object.entries(airports)) if (a.icao) idx.set(a.icao, iata);
    icaoIndex.set(airports, idx);
  }
  const iata = icaoIndex.get(airports).get(code);
  return iata ? [iata, airports[iata]] : [code, null];
}

// Builds one full flight from its few typed or stored facts. Returns
// { flight } or { error }.
export function makeFlight(rec, airports) {
  const [from, a] = findAirport(airports, rec.from);
  const [to, b] = findAirport(airports, rec.to);
  if (!a || !b) return { error: `unknown airport ${!a ? from : to}` };
  if (from === to) return { error: 'same origin and destination' };
  const km = distanceKm(a, b);
  const al = resolveAirline(rec.airline, rec.flight);
  return {
    flight: {
      date: rec.date,
      from,
      to,
      fromAirport: a,
      toAirport: b,
      airline: al.name, // IndiGo
      airlineCode: rec.airlineCode || al.code, // 6E
      flight: al.flight, // 6E5099
      aircraft: rec.aircraft || '',
      trip: rec.trip || '',
      km,
      // Rough block time from distance; local times in exports lack time zones.
      minutes: Math.round(30 + (km / 820) * 60),
    },
  };
}

// The facts worth storing; everything else is worked out again on loading.
export function toRecord(f) {
  const rec = { date: f.date, from: f.from, to: f.to };
  for (const k of ['airline', 'airlineCode', 'flight', 'aircraft', 'trip']) if (f[k]) rec[k] = f[k];
  return rec;
}

// Adds imported flights to a list without repeating ones already there, so
// the same (or a newer) export can be imported again. Two flights are the
// same when date and route match and their flight numbers don't disagree.
export function mergeFlights(existing, incoming) {
  const out = [...existing];
  const free = new Set(existing.keys());
  let added = 0;
  for (const f of incoming) {
    let hit = -1;
    for (const i of free) {
      const e = existing[i];
      if (e.date === f.date && e.from === f.from && e.to === f.to && (!e.flight || !f.flight || e.flight === f.flight)) {
        hit = i;
        if (e.flight === f.flight) break; // an exact match is best
      }
    }
    if (hit < 0) {
      out.push(f);
      added++;
      continue;
    }
    free.delete(hit);
    const e = existing[hit];
    // Fill in what was missing, keep what was there.
    if (!e.flight && f.flight) out[hit] = { ...f, trip: e.trip || f.trip };
    else if (!e.trip && f.trip) out[hit] = { ...e, trip: f.trip };
  }
  out.sort((x, y) => x.date.localeCompare(y.date));
  return { flights: out, added };
}

export function parseFlights(csvText, airports) {
  const rows = parseCsvObjects(csvText);
  if (!rows.length) throw new Error('That file has no flights in it. Is it empty, or only a header row?');
  const cols = columnMap(Object.keys(rows[0]));
  for (const need of ['date', 'from', 'to']) {
    if (!cols[need]) {
      throw new Error(
        `Could not find a "${need}" column. Found columns: ${Object.keys(rows[0]).join(', ')}`,
      );
    }
  }
  const dayFirst = dayFirstFor(rows.map((r) => r[cols.date]));

  const flights = [];
  const skipped = [];
  rows.forEach((r) => {
    const line = r.__line;
    if (cols.canceled && truthy(r[cols.canceled])) return skipped.push({ line, reason: 'canceled' });
    const date = parseDate(r[cols.date], dayFirst);
    let from = (r[cols.from] || '').trim().toUpperCase();
    let to = (r[cols.to] || '').trim().toUpperCase();
    const diverted = cols.divertedTo && (r[cols.divertedTo] || '').trim().toUpperCase();
    if (diverted) to = diverted;
    if (!date) return skipped.push({ line, reason: `unreadable date "${r[cols.date]}"` });
    if (!from || !to) return skipped.push({ line, reason: `missing ${!from ? 'departure' : 'arrival'} airport` });
    const made = makeFlight({
      date,
      from,
      to,
      airline: cols.airline ? r[cols.airline] : '',
      flight: cols.flight ? r[cols.flight] : '',
      aircraft: cols.aircraft ? r[cols.aircraft] : '',
      trip: cols.trip ? r[cols.trip] : '',
    }, airports);
    if (made.error) return skipped.push({ line, reason: made.error });
    flights.push(made.flight);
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

// "23 flights  ·  10 countries" (singular when there is one).
export function describeSummary(summary) {
  const n = (k, one, many) => `${summary[k]} ${summary[k] === 1 ? one : many}`;
  return `${n('flights', 'flight', 'flights')}  ·  ${n('countries', 'country', 'countries')}`;
}
