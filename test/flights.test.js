// The rules for flights: reading files, order, filtering and merging.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeText } from '../src/ingest/csv.js';
import { autoTitle, filterFlights, flownDates, inDateOrder, makeFlight, mergeFlights, parseFlights, placeFlight, sortByDate, summarize, toRecord } from '../src/ingest/flights.js';

const airports = JSON.parse(readFileSync(new URL('../data/generated/airports.json', import.meta.url)));
const fly = (from, to, date = '', more = {}) => makeFlight({ from, to, date, ...more }, airports).flight;
const route = (list) => list.map((f) => `${f.from}-${f.to}`).join(' ');
const parse = (text) => parseFlights(text, airports);

test('reads the sample file without skipping anything', () => {
  const { flights, skipped } = parse(readFileSync(new URL('../data/sample/sample-flights.csv', import.meta.url), 'utf8'));
  assert.equal(flights.length, 23);
  assert.equal(skipped.length, 0);
});

test('dates are optional, and then the order of the file counts', () => {
  assert.equal(route(parse('from,to\nBOM,DXB\nJFK,SFO\nDXB,LHR\n').flights), 'BOM-DXB JFK-SFO DXB-LHR');
});

test('reads many ways of writing a date', () => {
  for (const d of ['2026-03-04', '2026/03/04', '4 Mar 2026', '"March 4, 2026"', 'Mar 4 2026', '2026-03-04T10:20']) {
    assert.equal(parse(`date,from,to\n${d},BOM,DXB\n`).flights[0].date, '2026-03-04', d);
  }
});

test('one day over 12 makes the whole file day-first', () => {
  assert.deepEqual(parse('date,from,to\n04/03/2026,BOM,DXB\n25/03/2026,DXB,BOM\n').flights.map((f) => f.date), ['2026-03-04', '2026-03-25']);
});

test('says why a row was skipped', () => {
  const { flights, skipped } = parse('date,from,to,canceled\n2026-01-01,BOM,QQQ,\n2026-01-02,BOM,DXB,true\nsoon,BOM,DXB,\n2026-01-03,BOM,BOM,\n2026-01-04,,DXB,\n');
  assert.equal(flights.length, 0);
  assert.deepEqual(skipped.map((s) => s.line), [2, 3, 4, 5, 6]);
  assert.match(skipped[0].reason, /unknown airport QQQ/);
  assert.match(skipped[1].reason, /canceled/);
});

test('a file without airports explains itself', () => {
  assert.throws(() => parse('foo,bar\n1,2\n'), /"from" column/);
  assert.throws(() => parse('from,to\n'), /no flights/);
});

test('a diverted flight ends where it landed', () => {
  assert.equal(route(parse('from,to,diverted to\nBOM,LHR,CDG\n').flights), 'BOM-CDG');
});

test('a dated flight goes to its place, an undated one after the last added', () => {
  const list = [fly('BOM', 'DXB', '2026-01-01'), fly('DXB', 'LHR', '2026-03-01')];
  assert.equal(route(placeFlight(list, fly('JFK', 'SFO', '2026-02-01'))), 'BOM-DXB JFK-SFO DXB-LHR');
  assert.equal(route(placeFlight(list, fly('JFK', 'SFO'), list[0])), 'BOM-DXB JFK-SFO DXB-LHR');
  assert.equal(route(placeFlight(list, fly('JFK', 'SFO'))), 'BOM-DXB DXB-LHR JFK-SFO');
});

test('sorting keeps undated flights behind the one before them', () => {
  const list = [fly('JFK', 'SFO'), fly('DXB', 'LHR', '2026-03-01'), fly('LHR', 'CDG'), fly('BOM', 'DXB', '2026-01-01')];
  assert.equal(inDateOrder(list), false);
  assert.equal(route(sortByDate(list)), 'JFK-SFO BOM-DXB DXB-LHR LHR-CDG');
  assert.deepEqual(flownDates(list), ['2026-03-01', '2026-03-01', '2026-03-01', '2026-01-01']);
});

test('importing the same file twice adds nothing', () => {
  const { flights } = parse('date,from,to,flight\n2026-01-01,BOM,DXB,EK501\n2026-01-01,DXB,LHR,EK1\n');
  const again = mergeFlights(flights, parse('date,from,to,flight\n2026-01-01,BOM,DXB,EK501\n2026-01-01,DXB,LHR,EK1\n2026-02-01,LHR,JFK,BA1\n').flights);
  assert.equal(again.added, 1);
  assert.equal(again.flights.length, 3);
});

test('years, trips and titles', () => {
  const list = [fly('BOM', 'DXB', '2025-12-31'), fly('DXB', 'LHR', '2026-01-01', { trip: 'Europe' })];
  assert.equal(filterFlights(list, { from: '2026-01-01', to: '2026-12-31' }).length, 1);
  assert.equal(filterFlights(list, { trip: 'europe' }).length, 1);
  assert.equal(autoTitle(list), '2025 to 2026');
  assert.equal(autoTitle([fly('BOM', 'DXB')]), 'My flights');
  assert.equal(summarize(list).countries, 3);
});

test('a flight survives being saved and loaded', () => {
  const f = fly('BOM', 'DXB', '2026-01-01', { flight: '6E1451', trip: 'Work' });
  assert.deepEqual(makeFlight(JSON.parse(JSON.stringify(toRecord(f))), airports).flight, f);
});

test('the dates spreadsheets write', () => {
  const dates = (list, options) => parseFlights(`date,from,to\n${list.map((d) => `${d},BOM,DXB`).join('\n')}\n`, airports, options);
  for (const d of ['3/30/26', '30/3/26', '30-Mar-26', '30-Mar-2026', '30 Mar 2026']) assert.equal(dates([d]).flights[0].date, '2026-03-30', d);
  // Nothing in the file says which number is the day: the device decides, and
  // the result says that it was a guess.
  assert.deepEqual([dates(['05/03/2026']).flights[0].date, dates(['05/03/2026']).guessed], ['2026-05-03', 'month']);
  const day = dates(['05/03/2026'], { dayFirst: true });
  assert.deepEqual([day.flights[0].date, day.guessed], ['2026-03-05', 'day']);
  assert.equal(dates(['05/03/2026', '3/30/2026'], { dayFirst: true }).flights[0].date, '2026-03-30');
  assert.equal(dates(['2026-03-05', '05/05/2026']).guessed, '');
});

test('canceled flights, however the file says it', () => {
  const { flights, skipped } = parse('from,to,status,canceled\nBOM,DXB,Cancelled,\nBOM,DXB,,Canceled\nBOM,DXB,Landed,false\n');
  assert.equal(flights.length, 1);
  assert.deepEqual(skipped.map((s) => s.reason), ['canceled', 'canceled']);
});

test('airports written with their name', () => {
  const [f] = parse('from,to\nMumbai / Chhatrapati Shivaji (BOM/VABB),Dubai (DXB)\n').flights;
  assert.deepEqual([f.from, f.to], ['BOM', 'DXB']);
});

test('files in other encodings', () => {
  const text = 'from,to,trip\nBOM,DXB,S\u00e3o Paulo\n';
  const utf16 = new Uint8Array(Buffer.from(`\ufeff${text}`, 'utf16le'));
  for (const bytes of [Buffer.from(text), Buffer.from(text, 'latin1'), utf16, utf16.buffer]) {
    assert.equal(parse(decodeText(bytes)).flights[0].trip, 'S\u00e3o Paulo');
  }
});
