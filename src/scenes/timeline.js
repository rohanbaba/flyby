// Decides when each part of the video happens. Pure data, so the same
// timeline drives both the preview stills and the final render.

export const DEFAULTS = {
  intro: 4.0, // seconds of title + globe reveal
  outro: 6.0, // seconds of the final summary
  perFlight: 2.8, // ideal seconds per flight
  minPerFlight: 1.1, // never faster than this
  maxDuration: 90, // try to keep the whole video under this
  length: 0, // exact seconds for the whole video, when the flights allow it
  speed: 1, // 2 = flights go twice as fast, 0.5 = half as fast
  camera: 'route', // 'route' frames each route, 'follow' travels with the plane
};

export const CAMERAS = ['route', 'follow'];
export const SPEED_RANGE = [0.25, 4];

// How far along its route a flight is at time t, from 0 to 1.
export function flown(seg, t) {
  const x = Math.min(1, Math.max(0, (t - seg.flyStart) / (seg.flyEnd - seg.flyStart)));
  const eased = (1 - Math.cos(Math.PI * x)) / 2;
  // With the follow camera the plane leaves briskly, so it never seems to wait.
  return seg.follow ? (eased + x) / 2 : eased;
}

// Angle between two airports as seen from the center of the Earth.
function angleBetween(a, b) {
  const R = Math.PI / 180;
  const c = Math.sin(a.lat * R) * Math.sin(b.lat * R) + Math.cos(a.lat * R) * Math.cos(b.lat * R) * Math.cos((a.lon - b.lon) * R);
  return Math.acos(Math.min(1, Math.max(-1, c)));
}

// When the plane moves within its slot.
function flightTimes(flights, i, start, end, follow) {
  const dur = end - start;
  if (!follow) return { flyStart: start + Math.min(dur * 0.22, 0.8), flyEnd: end - Math.min(dur * 0.12, 0.35) };
  // Take off at once when the last flight landed here (or close by).
  // Otherwise the camera needs a moment to get to the new airport.
  const gap = i ? angleBetween(flights[i - 1].toAirport, flights[i].fromAirport) : 0;
  const hop = gap ? Math.min(dur * 0.4, 0.3 + 0.5 * gap) : 0;
  return { follow: true, hop, flyStart: start + (gap > 0.03 ? hop * 0.5 : 0), flyEnd: end };
}

// Can this many flights fill exactly this many seconds? Not when they would
// be too fast to see, or so slow that nothing seems to happen.
const SLOWEST = 7; // seconds per flight
export function canLast(n, seconds, o = DEFAULTS) {
  const each = (seconds - o.intro - o.outro) / n;
  return each >= o.minPerFlight && each <= SLOWEST;
}

export function buildTimeline(flights, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const budget = Math.max(10, o.maxDuration - o.intro - o.outro);
  const n = flights.length;

  // Long-haul flights get a bit more screen time than short hops.
  const weights = flights.map((f) => 0.75 + 0.5 * Math.min(1, f.km / 9000));
  const weightSum = weights.reduce((a, b) => a + b, 0) || 1;
  const ideal = n * o.perFlight;
  const total = Math.max(n * o.minPerFlight, Math.min(ideal, budget));
  // Speed is applied last, so it always changes the video, even when the
  // flights were squeezed to fit the maximum. The titles keep their timing.

  const exact = o.length && canLast(n, o.length, o) ? o.length - o.intro - o.outro : 0;

  const segments = [];
  let t = o.intro;
  flights.forEach((f, i) => {
    const share = weights[i] / weightSum;
    const d = exact ? share * exact : Math.max(o.minPerFlight, share * total) / o.speed;
    segments.push({ index: i, start: t, end: t + d, ...flightTimes(flights, i, t, t + d, o.camera === 'follow') });
    t += d;
  });
  return { camera: o.camera, intro: o.intro, outro: o.outro, flightsEnd: t, duration: t + o.outro, segments };
}
