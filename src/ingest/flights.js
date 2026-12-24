// Turns a flight log CSV into a clean list of flights.
//
// Supported inputs:
//  - Flighty's CSV export
//  - The generic Flyby format (see docs/csv-format.md): from, to, plus
//    optional date, airline and flight columns.
// Column names are matched loosely, so most flight logs with two airport
// codes per row will work.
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
  status: ['status', 'flight status'],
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
// every row reads the same way: a number over 12 must be the day.
// With nothing over 12 on either side, the usual order here decides (guessed).
const SHORT = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/;
function dayOrder(values, usual) {
  const short = values.map((v) => (v || '').trim().match(SHORT)).filter(Boolean);
  if (short.some((m) => +m[1] > 12)) return { dayFirst: true };
  if (short.some((m) => +m[2] > 12)) return { dayFirst: false };
  return { dayFirst: usual, guessed: short.some((m) => +m[1] !== +m[2]) };
}
const fullYear = (y) => (y.length > 2 ? +y : +y + (+y < 70 ? 2000 : 1900));

// Accepts 2026-03-04, 2026-03-04T10:20, 2026/03/04, 04/03/2026 (order from
// dayOrder), 4-Mar-26, "4 Mar 2026", "March 4, 2026" and "Mar 4 2026". Never goes
// through UTC, so the day is the same in every time zone.
function parseDate(raw, dayFirst = false) {
  if (!raw) return null;
  raw = raw.trim();
  let m = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = raw.match(SHORT);
  if (m) return dayFirst ? ymd(fullYear(m[3]), +m[2], +m[1]) : ymd(fullYear(m[3]), +m[1], +m[2]);
  const month = (w) => MONTH_NAMES.indexOf(w.slice(0, 3).toLowerCase()) + 1;
  m = raw.match(/^(\d{1,2})[\s-]+([A-Za-z]{3,})\.?,?[\s-]+(\d{4}|\d{2})(?!\d)/); // 4 Mar 2026
  if (m && month(m[2])) return ymd(fullYear(m[3]), month(m[2]), +m[1]);
  m = raw.match(/^([A-Za-z]{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/); // March 4, 2026
  if (m && month(m[1])) return ymd(+m[3], month(m[1]), +m[2]);
  return null;
}

// "Mumbai / Chhatrapati Shivaji (BOM/VABB)" is BOM.
const airportCode = (v) => (v || '').trim().toUpperCase().replace(/^.*\(([A-Z]{3,4})(?:\s*\/\s*[A-Z]{3,4})?\)$/, '$1');

const canceled = (v) => /^cancel/i.test((v || '').trim());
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

// A lasting name for each flight, so the same one can be recognized on
// another device or in a backup.
function newId() {
  return [...crypto.getRandomValues(new Uint8Array(9))].map((b) => b.toString(36).padStart(2, '0')).join('');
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
      id: rec.id || newId(),
      date: rec.date || '', // optional: the order of the list is what counts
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
  const rec = { id: f.id, from: f.from, to: f.to };
  for (const k of ['date', 'airline', 'airlineCode', 'flight', 'aircraft', 'trip']) if (f[k]) rec[k] = f[k];
  return rec;
}

// ---- order ----------------------------------------------------------------
// The order of the list is the order flown. Dates are optional and only help
// to find a flight's place, so a list put in order by hand stays that way.

// Every flight's date, where one without a date counts as flown right after
// the flight before it (or, at the start, together with the first dated one).
export function flownDates(flights, start = flights.find((f) => f.date)?.date || '') {
  let at = start;
  return flights.map((f) => (at = f.date || at));
}

// The list by date. Flights without one stay behind the flight before them,
// or in front when there is none.
export function sortByDate(flights) {
  const dates = flownDates(flights, '');
  return flights.map((f, i) => [f, dates[i]]).sort((x, y) => x[1].localeCompare(y[1])).map(([f]) => f);
}

export const inDateOrder = (flights) => {
  const dates = flownDates(flights, '');
  return dates.every((d, i) => !i || dates[i - 1] <= d);
};

// Adds a flight where it belongs: by its date, or without one right after
// the given flight, or else at the end.
export function placeFlight(flights, f, after) {
  let at = f.date ? flights.findIndex((x) => x.date > f.date) : flights.indexOf(after) + 1;
  if (at < 0 || (!f.date && at === 0)) at = flights.length;
  return [...flights.slice(0, at), f, ...flights.slice(at)];
}

export const yearsOf = (flights) => [...new Set(flights.map((f) => f.date.slice(0, 4)).filter(Boolean))].sort();

// The title a video gets when none is typed in.
export function autoTitle(flights, trip) {
  const years = yearsOf(flights);
  if (trip) return trip;
  if (!years.length) return 'My flights';
  return years.length === 1 ? `${years[0]} in the air` : `${years[0]} to ${years.at(-1)}`;
}

// Adds imported flights to a list without repeating ones already there, so
// the same (or a newer) export can be imported again. Two flights are the
// same when date and route match and their flight numbers don't disagree.
export function mergeFlights(existing, incoming) {
  let out = [...existing];
  const free = new Set(existing.keys());
  let added = 0;
  let before; // the flight before this one in the file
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
      out = placeFlight(out, f, before);
      before = f;
      added++;
      continue;
    }
    free.delete(hit);
    const e = existing[hit];
    const at = out.indexOf(e);
    // Fill in what was missing, keep what was there.
    if (!e.flight && f.flight) out[at] = { ...f, id: e.id, trip: e.trip || f.trip };
    else if (!e.trip && f.trip) out[at] = { ...e, trip: f.trip };
    before = out[at];
  }
  return { flights: out, added };
}

// dayFirst: how 05/03/2026 is read when the file itself leaves it open. The
// result's `guessed` says which order was assumed then: 'day' or 'month'.
export function parseFlights(csvText, airports, { dayFirst: usual = false } = {}) {
  const rows = parseCsvObjects(csvText);
  if (!rows.length) throw new Error('That file has no flights in it. Is it empty, or only a header row?');
  const cols = columnMap(Object.keys(rows[0]));
  for (const need of ['from', 'to']) {
    if (!cols[need]) {
      throw new Error(
        `Could not find a "${need}" column. Found columns: ${Object.keys(rows[0]).join(', ').slice(0, 160)}`,
      );
    }
  }
  const { dayFirst, guessed } = dayOrder(cols.date ? rows.map((r) => r[cols.date]) : [], usual);

  const flights = [];
  const skipped = [];
  rows.forEach((r) => {
    const line = r.__line;
    if ((cols.canceled && (truthy(r[cols.canceled]) || canceled(r[cols.canceled]))) || (cols.status && canceled(r[cols.status]))) return skipped.push({ line, reason: 'canceled' });
    const typed = (cols.date && r[cols.date] || '').trim(); // may be left out
    const date = parseDate(typed, dayFirst);
    const from = airportCode(r[cols.from]);
    let to = airportCode(r[cols.to]);
    const diverted = cols.divertedTo && airportCode(r[cols.divertedTo]);
    if (diverted) to = diverted;
    if (typed && !date) return skipped.push({ line, reason: `unreadable date "${typed}"` });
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
  return { flights: sortByDate(flights), skipped, guessed: guessed ? (dayFirst ? 'day' : 'month') : '' };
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

// Keep flights inside a date range (inclusive, YYYY-MM-DD strings). Flights
// without a date go with the ones around them.
export function filterFlights(flights, { from, to, trip } = {}) {
  const dates = flownDates(flights);
  return flights.filter(
    (f, i) =>
      (!from || dates[i] >= from) &&
      (!to || dates[i] <= to) &&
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
