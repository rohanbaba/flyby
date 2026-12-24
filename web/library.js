// Your flights: loading, importing, changing and saving them.
import { makeFlight, mergeFlights, parseFlights, toRecord, yearsOf } from '../src/ingest/flights.js';
import { fillFilters, selectedFlights } from './filters.js';
import { rebuild } from './preview.js';
import { $, state } from './state.js';
import * as store from './store.js';

let shown = () => {}; // draws the list of flights
export const onFlights = (show) => { shown = show; };

export async function loadBaseData() {
  const json = async (url) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
    return res.json();
  };
  const [airports, land, world] = await Promise.all([json('data/airports.json'), json('data/land-dots.json'), json('data/world.json')]);
  state.airports = airports;
  state.landDots = land;
  state.world = world;
}

function say(text, bad = false) {
  $('dataNote').className = bad ? 'note err' : 'note';
  $('dataNote').textContent = text;
}

// Does this device write 5 March as 05/03? Used when a file leaves it open.
const daysFirst = () => new Intl.DateTimeFormat().formatToParts(new Date()).find((p) => p.type === 'day' || p.type === 'month').type === 'day';

// Adds a file's flights to yours, skipping any already there.
export function importCsv(text, name) {
  try {
    if (/[\0-\x08]/.test(text.slice(0, 4000))) throw new Error('That file is not a CSV file. A CSV file is plain text, with one flight per line.');
    const { flights, skipped, guessed } = parseFlights(text, state.airports, { dayFirst: daysFirst() });
    const why = [...new Set(skipped.map((s) => s.reason.replace(/ [A-Z0-9]{3,4}$/, '')))].slice(0, 3).join(', ');
    if (!flights.length) throw new Error(`No flights could be read from that file (${why}).`);
    const { flights: all, added } = mergeFlights(state.mine, flights);
    const n = (k) => `${k} ${k === 1 ? 'flight' : 'flights'}`;
    const known = flights.length - added;
    setMine(all, { year: yearsOf(flights).at(-1) });
    say(`Added ${n(added)} from ${name}` + (known ? `, ${known} already here` : '') + (skipped.length ? `, ${skipped.length} ${skipped.length === 1 ? 'row' : 'rows'} skipped (${why})` : '') + '.'
      + (guessed ? ` Dates were read as ${guessed === 'day' ? 'day/month' : 'month/day'}.` : ''));
  } catch (e) {
    say(e.message, true);
  }
}

// Saves and shows your flights. With none left, the samples come back.
// show: the flight just added, which the preview jumps to.
export function setMine(flights, { show, year, wait, save = true, forget = false } = {}) {
  state.mine = flights;
  if (forget) store.forgetHidden();
  if (save) {
    store.saveFlights(flights.map(toRecord)).catch(() => {
      say('Could not save your flights on this device. They will be gone when you close this page.', true);
    });
  }
  const usingSample = !flights.length;
  state.all = usingSample ? state.sample : flights;
  fillFilters(year);
  if (show && !selectedFlights().includes(show)) {
    // The filters hide the new flight: show all, never just that one.
    fillFilters('', true);
  }
  $('sampleBtn').hidden = !usingSample;
  state.showing = show || null;
  shown(flights);
  say(usingSample ? 'Showing sample flights. Add your first one above.' : '');
  rebuild(wait || (show ? 500 : 120)); // a short wait keeps fast typing smooth
}

// Your saved flights, or the samples when there are none yet.
export async function loadFlights() {
  try {
    const res = await fetch('data/sample-flights.csv');
    if (res.ok) state.sample = parseFlights(await res.text(), state.airports).flights;
  } catch { /* your own flights matter more */ }
  await loadMine();
  store.onChangedElsewhere(loadMine);
}

async function loadMine() {
  const { records, problem } = await store.loadFlights((rec) => !makeFlight(rec, state.airports).error);
  // Flights from before they had an id get one now, and keep it.
  // One that didn't change stays the same object, so a flight open for editing
  // is still found in the list.
  const known = new Map(state.mine.map((f) => [JSON.stringify(toRecord(f)), f]));
  const flights = records.map((r) => makeFlight(r, state.airports).flight).map((f) => known.get(JSON.stringify(toRecord(f))) || f);
  setMine(flights, { save: records.some((r) => !r.id) });
  if (problem) say(problem, true);
}
