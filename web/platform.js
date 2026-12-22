// What differs between the website and the phone app. This is the website's
// version: flights are kept in this browser, and the browser itself saves and
// shares videos.
const KEY = 'flyby.flights';

export async function loadFlights() {
  return JSON.parse(localStorage.getItem(KEY) || '[]');
}

export async function saveFlights(records) {
  if (records.length) localStorage.setItem(KEY, JSON.stringify(records));
  else localStorage.removeItem(KEY);
}

export const saveVideo = null;
export const shareVideo = null;
export const barsFor = null; // the browser colors its own bars
