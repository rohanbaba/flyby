// The "follow" camera: it travels with the plane instead of framing each
// route from a fixed spot. A pose is { p, up, dist }: the point on the globe
// the camera looks at, which way is up on screen, and how far away it is.
import * as THREE from 'three';
import { latLonToVec3, slerp, ease, span, lerp } from './geo.js';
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

export function createFollowCamera({ flights, timeline, opening, closing, aspect }) {
  const segs = timeline.segments;
  const tall = aspect < 1 ? 1 + 0.5 * (1 - aspect) : 1;
  const near = 1.95 * tall;
  const legs = flights.map((f) => {
    const a = place(f.fromAirport.lat, f.fromAirport.lon, near);
    const b = place(f.toAirport.lat, f.toAirport.lon, near);
    return { a, b, angle: a.p.angleTo(b.p) };
  });
  const start = place(opening.lat, opening.lon, opening.dist);
  const end = place(closing.lat, closing.lon, closing.dist);
  const approach = Math.min(2.4, timeline.intro * 0.6);

  // On the plane, rising a little in the middle of long flights.
  const onPlane = (i, t) => {
    const u = flown(segs[i], t);
    const pose = glide(legs[i].a, legs[i].b, u);
    pose.dist += 0.75 * legs[i].angle * Math.sin(Math.PI * u) * tall;
    return pose;
  };
  // Move between two poses, pulling back on long moves.
  const move = (a, b, u) => {
    const pose = glide(a, b, u);
    pose.dist += 0.5 * a.p.angleTo(b.p) * Math.sin(Math.PI * u);
    return pose;
  };

  function raw(t) {
    if (t < timeline.intro) {
      const far = place(opening.lat, opening.lon - 25 * (1 - span(t, 0, timeline.intro)), opening.dist + 2.5 * (1 - ease.inOutSine(span(t, 0, timeline.intro))));
      const u = ease.inOutSine(span(t, timeline.intro - approach, timeline.intro));
      return u > 0 ? move(far, legs[0].a, u) : far;
    }
    if (t >= timeline.flightsEnd) {
      const u = ease.inOutCubic(span(t, timeline.flightsEnd, timeline.flightsEnd + 2.6));
      const pose = move(legs.at(-1).b, end, u);
      const spin = ((t - timeline.flightsEnd) * 3.5 * Math.PI) / 180; // slow turn during the summary
      pose.p.applyAxisAngle(Y, spin);
      pose.up.applyAxisAngle(Y, spin);
      return pose;
    }
    const i = segs.findIndex((s) => t < s.end);
    const seg = segs[i];
    const here = onPlane(i, t);
    // Next flight leaves from somewhere else: catch up with the plane while
    // it is already taking off.
    if (i > 0 && t < seg.start + seg.hop) return move(legs[i - 1].b, here, ease.inOutSine(span(t, seg.start, seg.start + seg.hop)));
    return here;
  }

  // Average over a short window around t. It looks both ahead and behind, so
  // corners are rounded without the camera falling behind the plane.
  const shortest = Math.min(...segs.map((s) => s.end - s.start));
  const half = Math.min(0.3, shortest * 0.18);
  const N = 6;
  return function followAt(t) {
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
