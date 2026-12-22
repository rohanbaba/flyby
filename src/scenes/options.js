// What appears on screen. Every item can be switched on or off, from the
// command line (--show / --hide) or from the web app.

export const DEFAULT_SHOW = {
  brand: true, // Flyby mark at the start, in the corner and at the end
  brandStyle: 'logo', // 'logo' (the Flyby logo) or 'text' (FLYBY in letters)
  title: true, // title at the start, in the corner and on the summary
  counter: true, // "07 / 23"
  names: 'city', // route line: 'city' (Mumbai), 'airport' (full airport name) or 'code' (BOM)
  codes: true, // "BOM → SFO" under the route
  date: false, // date of each flight
  distance: true, // distance of each flight
  airline: true, // airline
  airlineAs: 'name', // 'name' (IndiGo 6E5099) or 'code' (6E5099)
  flightNumber: true, // flight number, e.g. AI179
  progress: true, // thin progress bar under the card
  labels: true, // city names next to the airports on the globe
  stats: true, // running totals in the corner
  summary: true, // closing summary screen
  safeArea: true, // Reels and Stories: keep text clear of Instagram's own buttons
  units: 'km', // 'km' or 'mi'
};

// Human-friendly descriptions, used by the web app and --help.
export const SHOW_LABELS = {
  brand: 'Flyby logo',
  title: 'Title',
  counter: 'Flight counter (07 / 23)',
  codes: 'Airport codes (BOM → SFO)',
  date: 'Dates',
  distance: 'Distance',
  airline: 'Airline',
  flightNumber: 'Flight number',
  progress: 'Progress bar',
  labels: 'City labels on the globe',
  stats: 'Running totals',
  summary: 'Closing summary',
  safeArea: 'Room for Instagram buttons',
};

export function resolveShow(partial = {}) {
  return { ...DEFAULT_SHOW, ...partial };
}
