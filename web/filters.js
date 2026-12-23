// Which of the flights are in the video: year, trip and dates.
import { filterFlights, yearsOf } from '../src/ingest/flights.js';
import { $, state } from './state.js';

// Lists the years and trips in use, keeping the current choices that still fit.
export function fillFilters(year, reset = false) {
  const years = yearsOf(state.all);
  const trips = [...new Set(state.all.map((f) => f.trip).filter(Boolean))];
  const was = { year: $('year').value, trip: $('trip').value, first: !$('year').options.length };
  // Options are built as elements, never from HTML: trip names come from
  // the user's file and may contain characters like < or &.
  $('year').replaceChildren(new Option('All years', ''), ...years.map((y) => new Option(y, y)));
  $('trip').replaceChildren(new Option('All trips', ''), ...trips.map((t) => new Option(t, t)));
  $('trip').disabled = !trips.length;
  // "All years" is a choice too. A year that is gone falls back to the newest.
  const keep = year ?? (was.first ? null : was.year);
  $('year').value = keep === '' || years.includes(keep) ? keep : years.at(-1) || '';
  if (year || reset || !trips.includes(was.trip)) $('trip').value = '';
  else $('trip').value = was.trip;
  if (year || reset) $('fromDate').value = $('toDate').value = '';
}

export function selectedFlights() {
  const y = $('year').value;
  return filterFlights(state.all, {
    from: $('fromDate').value || (y ? `${y}-01-01` : undefined),
    to: $('toDate').value || (y ? `${y}-12-31` : undefined),
    trip: $('trip').value || undefined,
  });
}
