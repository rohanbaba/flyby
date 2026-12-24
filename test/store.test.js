// Saved flights must survive updates, damage and quick changes.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

let disk;
beforeEach(() => {
  disk = new Map();
  globalThis.localStorage = {
    getItem: (k) => disk.get(k) ?? null,
    setItem: (k, v) => disk.set(k, String(v)),
    removeItem: (k) => disk.delete(k),
  };
});
// A fresh copy each time, like opening the app again.
let n = 0;
const open = () => import(`../web/store.js?${n++}`);
const KEY = 'flyby.flights';
const A = { from: 'BOM', to: 'DXB' };
const B = { from: 'DXB', to: 'LHR' };
const any = () => true;

test('nothing saved yet', async () => {
  assert.deepEqual(await (await open()).loadFlights(any), { records: [], problem: '' });
});

test('flights saved by the first release still open', async () => {
  disk.set(KEY, JSON.stringify([A, B]));
  const store = await open();
  assert.deepEqual((await store.loadFlights(any)).records, [A, B]);
  await store.saveFlights([B]);
  assert.deepEqual(JSON.parse(disk.get(KEY)), { version: 1, flights: [B] });
  assert.deepEqual((await (await open()).loadFlights(any)).records, [B]);
});

test('flights this version cannot show are kept when saving', async () => {
  const odd = { from: 'BOM', to: 'QQQ' };
  disk.set(KEY, JSON.stringify([A, odd]));
  const store = await open();
  const { records, problem } = await store.loadFlights((r) => r.to !== 'QQQ');
  assert.deepEqual(records, [A]);
  assert.match(problem, /kept, but not shown/);
  await store.saveFlights([A, B]);
  assert.deepEqual(JSON.parse(disk.get(KEY)).flights, [A, B, odd]);
});

test('data from a newer version is never overwritten', async () => {
  const newer = JSON.stringify({ version: 99, trips: [] });
  disk.set(KEY, newer);
  const store = await open();
  assert.match((await store.loadFlights(any)).problem, /newer Flyby/);
  await assert.rejects(store.saveFlights([A]));
  assert.equal(disk.get(KEY), newer);
});

test('a copy of damaged data is kept', async () => {
  for (const bad of ['[{"from":"BO', '{"version":1}', '"hello"', '7']) {
    disk.clear();
    disk.set(KEY, bad);
    const store = await open();
    assert.match((await store.loadFlights(any)).problem, /damaged/, bad);
    await store.saveFlights([A]);
    assert.equal(disk.get(`${KEY}.damaged`), bad);
    assert.deepEqual((await (await open()).loadFlights(any)).records, [A]);
  }
});

test('the last of many quick changes is the one kept', async () => {
  const store = await open();
  await store.loadFlights(any);
  await Promise.all([store.saveFlights([A]), store.saveFlights([A, B]), store.saveFlights([B])]);
  assert.deepEqual(JSON.parse(disk.get(KEY)).flights, [B]);
  await store.saveFlights([]);
  assert.equal(disk.has(KEY), false);
});

test('a full or closed storage says so, and never breaks the page', async () => {
  const store = await open();
  await store.loadFlights(any);
  localStorage.setItem = () => { throw new Error('full'); };
  await assert.rejects(store.saveFlights([A]));
  assert.doesNotThrow(() => store.saveStyle({ look: 'earth' }));
});

test('nothing is saved before the saved flights were read', async () => {
  disk.set(KEY, JSON.stringify([A]));
  const store = await open();
  await assert.rejects(store.saveFlights([B]));
  await store.loadFlights(any);
  await store.saveFlights([A, B]);
  assert.deepEqual(JSON.parse(disk.get(KEY)).flights, [A, B]);
});

test('delete all also forgets what could not be shown', async () => {
  disk.set(KEY, JSON.stringify([A, { from: 'BOM', to: 'QQQ' }]));
  disk.set(`${KEY}.damaged`, 'x');
  const store = await open();
  await store.loadFlights((r) => r.to !== 'QQQ');
  store.forgetHidden();
  await store.saveFlights([]);
  assert.equal(disk.size, 0);
});
