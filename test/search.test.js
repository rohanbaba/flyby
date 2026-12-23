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
