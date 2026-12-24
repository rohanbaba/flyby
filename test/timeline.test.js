// When things happen in the video, and how large it is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTimeline, canLast, flown } from '../src/scenes/timeline.js';
import { createFollowCamera, createRouteCamera, fitting } from '../src/scenes/camera.js';
import { frameSize } from '../src/scenes/formats.js';
import { LOOKS, resolveLook, contrast } from '../src/scenes/looks.js';

const leg = (km = 3000) => ({ km, fromAirport: { lat: 19, lon: 73 }, toAirport: { lat: 25, lon: 55 } });
const legs = (n) => Array.from({ length: n }, () => leg());

test('flights follow each other without gaps', () => {
  for (const camera of ['route', 'follow']) {
    const t = buildTimeline(legs(12), { camera });
    assert.equal(t.segments[0].start, t.intro);
    t.segments.forEach((s, i) => {
      if (i) assert.ok(Math.abs(s.start - t.segments[i - 1].end) < 1e-9);
      assert.ok(s.flyStart >= s.start && s.flyEnd <= s.end && s.flyEnd > s.flyStart);
      assert.equal(flown(s, s.flyStart), 0);
      assert.equal(flown(s, s.flyEnd), 1);
    });
    assert.ok(Math.abs(t.duration - t.flightsEnd - t.outro) < 1e-9);
  }
});

test('the maximum length holds while flights stay watchable', () => {
  assert.ok(buildTimeline(legs(23), { maxDuration: 60 }).duration <= 60.01);
  assert.ok(buildTimeline(legs(200), { maxDuration: 60 }).duration > 60); // never too fast to see
});

test('an exact length is kept, or left out when the flights cannot fill it', () => {
  for (const n of [3, 7, 18]) {
    for (const speed of [0.5, 2]) assert.ok(Math.abs(buildTimeline(legs(n), { length: 30, speed }).duration - 30) < 1e-9, `${n}`);
  }
  assert.equal(canLast(40, 30), false);
  assert.equal(canLast(2, 90), false);
  assert.equal(buildTimeline(legs(40), { length: 30 }).duration, buildTimeline(legs(40)).duration);
});

test('the follow camera comes closer for short flights, without a jump', () => {
  const [lon, bom, goi, sfo] = [{ lat: 51, lon: 0 }, { lat: 19, lon: 73 }, { lat: 15, lon: 74 }, { lat: 37, lon: -122 }];
  const trip = [[lon, bom, 7200], [bom, goi, 425], [goi, bom, 425], [bom, sfo, 13500]].map(([fromAirport, toAirport, km]) => ({ fromAirport, toAirport, km }));
  const timeline = buildTimeline(trip, { camera: 'follow' });
  const at = createFollowCamera({ flights: trip, timeline, opening: { lat: 20, lon: 0, dist: 6 }, closing: { lat: 20, lon: 40, dist: 5 }, aspect: 9 / 16, nearest: 0.24 });
  const middle = (i) => at((timeline.segments[i].start + timeline.segments[i].end) / 2).dist - 1;
  assert.ok(middle(1) < middle(0) * 0.6);
  let was = at(0);
  for (let t = 1 / 30; t < timeline.duration; t += 1 / 30) {
    const now = at(t);
    assert.ok(Math.abs(Math.log((now.dist - 1) / (was.dist - 1))) < 0.06, `zoom at ${t.toFixed(2)}`);
    assert.ok(now.p.angleTo(was.p) < 0.12, `place at ${t.toFixed(2)}`);
    was = now;
  }
});

test('the camera zooms to the size of the trip, in every direction and shape', () => {
  const bom = { lat: 19, lon: 73 };
  const to = (lat, lon) => ({ fromAirport: bom, toAirport: { lat, lon } });
  for (const aspect of [16 / 9, 4 / 5, 9 / 16]) {
    const height = (f) => fitting(f, aspect, { width: 0.7, height: 0.4 }, 0.2, 4).dist - 1;
    const sizes = [to(18.5, 74), to(20, 77), to(22, 88), to(25, 55), to(1, 104), to(51, 0)].map(height);
    assert.ok(sizes.at(-1) > sizes[0] * 3, `long trips from much higher: ${sizes}`);
    assert.ok(sizes.every((h) => h > 0.1 && h <= 4));
  }
  // A wide video has more room for east to west than for north to south.
  const at = (f, aspect) => fitting(f, aspect, { width: 0.7, height: 0.4 }, 0.1, 4).dist;
  assert.ok(at(to(19, 88), 16 / 9) < at(to(34, 73), 16 / 9));
});

test('the whole route camera is one smooth move that never stops or jumps', () => {
  const [bom, del, sfo, jfk] = [{ lat: 19, lon: 73 }, { lat: 28, lon: 77 }, { lat: 37, lon: -122 }, { lat: 40, lon: -74 }];
  const trip = [[bom, del, 1140], [del, bom, 1140], [bom, sfo, 13500], [jfk, del, 11700]].map(([fromAirport, toAirport, km]) => ({ fromAirport, toAirport, km }));
  const timeline = buildTimeline(trip);
  const at = createRouteCamera({ flights: trip, timeline, opening: { lat: 20, lon: 0, dist: 6 }, closing: { lat: 20, lon: 40, dist: 5 }, aspect: 9 / 16, nearest: 0.24 });
  const deg = 180 / Math.PI;
  let was = at(0);
  let speed = null;
  for (let t = 1 / 30; t < timeline.duration; t += 1 / 30) {
    const now = at(t);
    const move = was.p.clone().cross(now.p).multiplyScalar(30 * deg); // degrees per second
    if (speed) assert.ok(move.distanceTo(speed) < 6, `a jolt at ${t.toFixed(2)}`);
    assert.ok(Math.abs(Math.log((now.dist - 1) / (was.dist - 1))) < 0.06, `zoom at ${t.toFixed(2)}`);
    speed = move;
    was = now;
  }
});

test('speed changes only the flights', () => {
  const a = buildTimeline(legs(5));
  const b = buildTimeline(legs(5), { speed: 2 });
  assert.ok(Math.abs((a.flightsEnd - a.intro) / 2 - (b.flightsEnd - b.intro)) < 1e-9);
  assert.equal(a.intro, b.intro);
});

test('sizes are even, as video encoders need', () => {
  assert.deepEqual(frameSize('reel', 1080), [1080, 1920]);
  assert.deepEqual(frameSize('wide', 1080), [1920, 1080]);
  for (const f of ['reel', 'feed', 'square', 'wide']) for (const q of [719, 720, 1080]) assert.ok(frameSize(f, q).every((n) => n % 2 === 0));
  assert.throws(() => frameSize('round'));
});

test('text can be read in every look and theme', () => {
  for (const name of Object.keys(LOOKS)) {
    for (const theme of ['dark', 'light']) {
      const look = resolveLook(name, theme);
      assert.ok(contrast(look.text || '#f4f7fb', look.background) >= 4.5, `${name} ${theme}`);
    }
  }
});
