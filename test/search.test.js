// Finding an airport while typing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { searchAirports } from '../src/ingest/search.js';

const airports = JSON.parse(readFileSync(new URL('../data/generated/airports.json', import.meta.url)));
const first = (q) => searchAirports(airports, q, 1)[0]?.code;

test('the airport people mean comes first', () => {
  const wanted = { bom: 'BOM', mumbai: 'BOM', london: 'LHR', 'new york': 'JFK', paris: 'CDG', goa: 'GOI', tokyo: 'HND', dubai: 'DXB', 'london gat': 'LGW', egll: 'LHR' };
  for (const [q, code] of Object.entries(wanted)) assert.equal(first(q), code, q);
});

test('accents and local names are understood', () => {
  const wanted = { 'sao paulo': 'GRU', lodz: 'LCJ', 'köln': 'CGN', koln: 'CGN', cologne: 'CGN', firenze: 'FLR', papeete: 'PPT', tromso: 'TOS' };
  for (const [q, code] of Object.entries(wanted)) assert.equal(first(q), code, q);
});

test('other names, city codes and old names', () => {
  const wanted = {
    'new delhi': 'DEL', 'New Del': 'DEL', bombay: 'BOM', calcutta: 'CCU', madras: 'MAA', saigon: 'SGN', nyc: 'JFK', 'München': 'MUC', peking: 'PEK', kiev: 'KBP',
    hawaii: 'HNL', 'chicago ohare': 'ORD', "chicago o'hare": 'ORD', 'washington dc': 'IAD', trivandrum: 'TRV', lon: 'LHR',
  };
  for (const [q, code] of Object.entries(wanted)) assert.equal(first(q), code, q);
  assert.equal(searchAirports(airports, 'washington dc').some((h) => h.code === 'JPN'), false); // a heliport
  assert.equal(first('jpn'), 'JPN'); // unless asked for
});

test('typing mistakes give a guess, not an answer', () => {
  for (const [q, code] of Object.entries({ mumbay: 'BOM', londn: 'LHR', 'san francsico': 'SFO' })) {
    const [hit] = searchAirports(airports, q);
    assert.deepEqual([hit.code, hit.guess], [code, true], q);
  }
  assert.equal(searchAirports(airports, 'mumbai')[0].guess, undefined);
});

test('nonsense finds nothing', () => {
  assert.deepEqual(searchAirports(airports, 'zzzzqq'), []);
  assert.deepEqual(searchAirports(airports, '  '), []);
});

test('every airport is usable', () => {
  for (const [code, a] of Object.entries(airports)) {
    assert.match(code, /^[A-Z0-9]{3}$/);
    assert.ok(Math.abs(a.lat) <= 90 && Math.abs(a.lon) <= 180, code);
    assert.ok(a.city || a.name, code);
  }
});
