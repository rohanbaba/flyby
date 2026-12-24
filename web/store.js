// Everything kept between visits, on this device only. What is saved carries a
// version number, so newer versions of Flyby can always read older data.
import * as platform from './platform.js';

// ---- flights: precious, so nothing here is ever thrown away silently --------
const FLIGHTS = 'flyby.flights';
const DAMAGED = `${FLIGHTS}.damaged`;
const VERSION = 1;

// Turns data from an older version into the next one: upgrades[n] makes n + 1.
// The first release saved a plain list.
const upgrades = [(list) => ({ version: 1, flights: list })];

// Reads saved text. Returns { flights } or { newer } or { broken }.
export function readFlights(text) {
  if (!text) return { flights: [] };
  try {
    let data = JSON.parse(text);
    let version = Array.isArray(data) ? 0 : data.version;
    if (!Number.isInteger(version)) return { broken: true };
    if (version > VERSION) return { newer: true };
    for (; version < VERSION; version++) data = upgrades[version](data);
    if (!Array.isArray(data.flights)) return { broken: true };
    return { flights: data.flights };
  } catch {
    return { broken: true };
  }
}

export const writeFlights = (flights) => JSON.stringify({ version: VERSION, flights });

let aside = []; // saved flights this version can't show, kept for one that can
// Nothing may be saved until the saved flights were read, or they would be
// replaced. Stays on for data this version must leave alone.
let locked = true;

// Your saved flights. usable() says whether one can be shown.
export async function loadFlights(usable) {
  locked = true;
  let text = null;
  try {
    text = await platform.read(FLIGHTS);
  } catch {
    return { records: [], problem: 'Your saved flights could not be read. Close Flyby and open it again.' };
  }
  const { flights, newer, broken } = readFlights(text);
  if (newer) {
    return { records: [], problem: 'Your flights were saved by a newer Flyby. Update this one to see them.' };
  }
  if (broken) {
    try {
      await platform.write(DAMAGED, text);
    } catch {
      return { records: [], problem: 'Your saved flights are damaged and could not be opened. New ones cannot be saved, because this device is full.' };
    }
    locked = false;
    return { records: [], problem: 'Your saved flights are damaged and could not be opened. A copy was kept on this device.' };
  }
  locked = false;
  const good = flights.filter((r) => r && usable(r));
  aside = flights.filter((r) => !good.includes(r));
  const n = aside.length;
  return { records: good, problem: n ? `${n} saved ${n === 1 ? 'flight uses an airport' : 'flights use airports'} this version doesn't know. ${n === 1 ? 'It is' : 'They are'} kept, but not shown.` : '' };
}

// One save at a time, so a quick second change never loses to the first.
let saving = Promise.resolve();
export function saveFlights(records) {
  if (locked) return Promise.reject(new Error('locked'));
  const all = [...records, ...aside];
  const text = all.length ? writeFlights(all) : null;
  saving = saving.catch(() => {}).then(() => platform.write(FLIGHTS, text));
  return saving;
}

// "Delete all" means all: also what could not be shown.
export function forgetHidden() {
  if (locked) return;
  aside = [];
  platform.write(DAMAGED, null).catch(() => {});
}

// Calls back when another tab of the website changed the saved flights.
export const onChangedElsewhere = (changed) => platform.onWrite?.(FLIGHTS, changed);

// ---- small choices: nice to have back, no harm when gone ---------------------
// In a private window these can fail; the choice then lasts until it closes.
function get(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function set(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* not kept */ }
}

export function loadStyle() {
  try {
    const style = JSON.parse(get('flyby.style'));
    return style && typeof style === 'object' ? style : null;
  } catch {
    return null;
  }
}
export const saveStyle = (style) => set('flyby.style', JSON.stringify(style));
export const saveTheme = (theme) => set('flyby.theme', theme); // read in index.html, before the page shows
const WELCOME = '2'; // a new number shows the first screen once more
export const welcomed = () => get('flyby.welcomed') === WELCOME;
export const setWelcomed = () => set('flyby.welcomed', WELCOME);
