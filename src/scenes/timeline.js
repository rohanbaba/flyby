// Decides when each part of the video happens. Pure data, so the same
// timeline drives both the preview stills and the final render.

export const DEFAULTS = {
  intro: 4.0, // seconds of title + globe reveal
  outro: 6.0, // seconds of the final summary
  perFlight: 2.8, // ideal seconds per flight
  minPerFlight: 1.1, // never faster than this
  maxDuration: 90, // try to keep the whole video under this
};

export function buildTimeline(flights, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const budget = Math.max(10, o.maxDuration - o.intro - o.outro);
  const n = flights.length;

  // Long-haul flights get a bit more screen time than short hops.
  const weights = flights.map((f) => 0.75 + 0.5 * Math.min(1, f.km / 9000));
  const weightSum = weights.reduce((a, b) => a + b, 0) || 1;
  const ideal = n * o.perFlight;
  const total = Math.max(n * o.minPerFlight, Math.min(ideal, budget));

  const segments = [];
  let t = o.intro;
  flights.forEach((f, i) => {
    const d = Math.max(o.minPerFlight, (weights[i] / weightSum) * total);
    segments.push({ index: i, start: t, end: t + d });
    t += d;
  });
  return { intro: o.intro, outro: o.outro, flightsEnd: t, duration: t + o.outro, segments };
}
