// When things happen in the video, and how large it is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTimeline, flown } from '../src/scenes/timeline.js';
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
