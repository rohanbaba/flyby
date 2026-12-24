// The two cameras. "Follow" travels with the plane. "Route" shows each route
// whole. Both are one smooth move from the first second to the last: they never
// stop, jump or start over between two flights.
// A pose is { p, up, dist }: the point on the globe the camera looks at, which
// way is up on screen, and how far away it is.
import * as THREE from 'three';
import { latLonToVec3, routeMidpoint, closer, slerp, ease, span, lerp } from './geo.js';
import { flown } from './timeline.js';

const Y = new THREE.Vector3(0, 1, 0);

// Part of v at right angles to p.
const flat = (v, p) => v.clone().addScaledVector(p, -v.dot(p)).normalize();
const north = (p) => flat(Math.abs(p.y) > 0.9999 ? new THREE.Vector3(1, 0, 0) : Y, p);
// Signed angle from a to b, turning around axis.
const turn = (a, b, axis) => Math.atan2(a.clone().cross(b).dot(axis), a.dot(b));

// Pose part way from a to b along the great circle. The roll needed to end
// upright is spread over the whole way, so routes close to a pole turn
// steadily instead of spinning as they pass it.
function glide(a, b, u) {
  const axis = a.p.clone().cross(b.p);
  if (axis.length() < 1e-5) {
    return { p: b.p.clone(), up: flat(a.up.clone().lerp(b.up, u), b.p), dist: lerp(a.dist, b.dist, u) };
  }
  axis.normalize();
  const ahead = (p) => axis.clone().cross(p).normalize();
  const r0 = turn(ahead(a.p), a.up, a.p);
  let dr = turn(ahead(b.p), b.up, b.p) - r0;
  dr = Math.atan2(Math.sin(dr), Math.cos(dr)); // the short way around
  const p = slerp(a.p, b.p, u).normalize();
  return { p, up: ahead(p).applyAxisAngle(p, r0 + dr * u), dist: lerp(a.dist, b.dist, u) };
}

const place = (lat, lon, dist) => {
  const p = latLonToVec3(lat, lon);
  return { p, up: north(p), dist };
};

// Move between two poses, pulling back on long moves.
function move(a, b, u) {
  const pose = glide(a, b, u);
  pose.dist += 0.5 * a.p.angleTo(b.p) * Math.sin(Math.PI * u);
  return pose;
}

// Drifting in from deep space while the title shows.
function arrive(opening, intro, t) {
  const u = span(t, 0, intro);
  return place(opening.lat, opening.lon - 25 * (1 - u), opening.dist + 2.5 * (1 - ease.inOutSine(u)));
}

// A slow turn during the summary, s seconds after the last flight.
function turning(pose, s) {
  if (s <= 0) return pose;
  const spin = THREE.MathUtils.degToRad(3.5 * (s < 1.5 ? (s * s) / 3 : s - 0.75)); // gathers speed first
  pose.p.applyAxisAngle(Y, spin);
  pose.up.applyAxisAngle(Y, spin);
  return pose;
}

// Average over a short window around t. It looks both ahead and behind, so
// corners are rounded without the camera falling behind.
function smoothed(raw, half, N) {
  return (t) => {
    const p = new THREE.Vector3();
    const up = new THREE.Vector3();
    let dist = 0;
    let sum = 0;
    for (let k = -N; k <= N; k++) {
      const w = 1 + Math.cos((Math.PI * k) / (N + 1));
      const pose = raw(Math.max(0, t + (half * k) / N));
      p.addScaledVector(pose.p, w);
      up.addScaledVector(pose.up, w);
      dist += pose.dist * w;
      sum += w;
    }
    p.normalize();
    return { p, up: flat(up, p), dist: dist / sum };
  };
}

const shortest = (segs) => Math.min(...segs.map((s) => s.end - s.start));

// Where the camera should be to show one whole route.
function wholeRoute(f, aspect, least) {
  const mid = routeMidpoint(f.fromAirport, f.toAirport);
  const angle = latLonToVec3(f.fromAirport.lat, f.fromAirport.lon).angleTo(latLonToVec3(f.toAirport.lat, f.toAirport.lon));
  let dist = 1.75 + 1.25 * angle + 0.35 * Math.sqrt(angle);
  if (aspect < 1) dist *= 1 + 0.5 * (1 - aspect);
  return { ...place(mid.lat, mid.lon, closer(dist, angle, least)), angle };
}

// The camera is right over a route when its plane is half way, and on its way
// from the last one or to the next one for the rest of the time.
export function createRouteCamera({ flights, timeline, opening, closing, aspect, least }) {
  const segs = timeline.segments;
  const shots = flights.map((f) => wholeRoute(f, aspect, least));
  const end = place(closing.lat, closing.lon, closing.dist);
  const at = segs.map((s) => (s.flyStart + s.flyEnd) / 2);
  const from = timeline.intro - Math.min(2.4, timeline.intro * 0.6);
  const last = segs.at(-1);
  const leave = last.end - (last.end - last.start) * 0.4;

  function raw(t) {
    if (t < at[0]) {
      const far = arrive(opening, timeline.intro, t);
      const u = ease.inOutSine(span(t, from, at[0]));
      return u > 0 ? move(far, shots[0], u) : far;
    }
    const i = at.findLastIndex((m) => t >= m);
    if (i === shots.length - 1) {
      return turning(move(shots[i], end, ease.inOutSine(span(t, leave, timeline.flightsEnd + 2.6))), t - timeline.flightsEnd);
    }
    const [a, b] = [shots[i], shots[i + 1]];
    // The ends of a very long route only just fit: stay until it is flown.
    const stay = Math.min(0.75, a.angle * 0.4);
    const x = span(t, lerp(at[i], segs[i].flyEnd, stay), at[i + 1]);
    const u = lerp(x, ease.inOutSine(x), 0.5); // a little slower over each route
    const pose = glide(a, b, u);
    // Routes that don't meet: from higher up, so the way between them is seen.
    const apart = Math.max(0, a.p.angleTo(b.p) - (a.angle + b.angle) / 2);
    pose.dist += 0.7 * apart * Math.sin(Math.PI * u) ** 2;
    return pose;
  }
  // A slight sway, so the camera also moves when the next flight goes back the
  // way it came.
  const swaying = (t) => {
    const pose = raw(t);
    const sway = 0.035 * Math.sin(Math.max(0, t - timeline.intro) / 1.8);
    pose.p.applyAxisAngle(Y, sway);
    pose.up.applyAxisAngle(Y, sway);
    return pose;
  };
  return smoothed(swaying, Math.min(1, shortest(segs) * 0.4), 10);
}

export function createFollowCamera({ flights, timeline, opening, closing, aspect, least }) {
  const segs = timeline.segments;
  const tall = aspect < 1 ? 1 + 0.5 * (1 - aspect) : 1;
  const near = 1.95 * tall;
  const legs = flights.map((f) => {
    const a = place(f.fromAirport.lat, f.fromAirport.lon, near);
    const b = place(f.toAirport.lat, f.toAirport.lon, near);
    const angle = a.p.angleTo(b.p);
    return { a, b, angle, dist: closer(near, angle, least) };
  });
  // Between two flights the camera is as low as the shorter one needs: a long
  // flight comes down to it on arrival, and climbs away again after it.
  legs.forEach((leg, i) => {
    leg.a.dist = Math.min(leg.dist, legs[i - 1]?.dist ?? Infinity);
    leg.b.dist = Math.min(leg.dist, legs[i + 1]?.dist ?? Infinity);
  });
  const end = place(closing.lat, closing.lon, closing.dist);
  const approach = Math.min(2.4, timeline.intro * 0.6);

  // On the plane, rising a little in the middle of long flights.
  const onPlane = (i, t) => {
    const u = flown(segs[i], t);
    const pose = glide(legs[i].a, legs[i].b, u);
    const { a, b, dist, angle } = legs[i];
    pose.dist = lerp(a.dist, dist, ease.inOutSine(span(u, 0, 0.45))) + (b.dist - dist) * ease.inOutSine(span(u, 0.55, 1));
    pose.dist += 0.75 * angle * Math.sin(Math.PI * u) * tall;
    return pose;
  };
  function raw(t) {
    if (t < timeline.intro) {
      const far = arrive(opening, timeline.intro, t);
      const u = ease.inOutSine(span(t, timeline.intro - approach, timeline.intro));
      return u > 0 ? move(far, legs[0].a, u) : far;
    }
    if (t >= timeline.flightsEnd) {
      const u = ease.inOutCubic(span(t, timeline.flightsEnd, timeline.flightsEnd + 2.6));
      return turning(move(legs.at(-1).b, end, u), t - timeline.flightsEnd);
    }
    const i = segs.findIndex((s) => t < s.end);
    const seg = segs[i];
    const here = onPlane(i, t);
    // Next flight leaves from somewhere else: catch up with the plane while
    // it is already taking off.
    if (i > 0 && t < seg.start + seg.hop) return move(legs[i - 1].b, here, ease.inOutSine(span(t, seg.start, seg.start + seg.hop)));
    return here;
  }

  return smoothed(raw, Math.min(0.5, shortest(segs) * 0.26), 8);
}
