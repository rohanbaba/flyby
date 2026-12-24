// The two cameras. "Follow" travels with the plane. "Route" shows each route
// whole. Both are one smooth move from the first second to the last: they never
// stop, jump or start over between two flights.
// A pose is { p, up, dist }: the point on the globe the camera looks at, which
// way is up on screen, and how far away it is.
import * as THREE from 'three';
import { arcPoints, latLonToVec3, routeMidpoint, slerp, clamp01, ease, span, lerp } from './geo.js';
import { flown } from './timeline.js';

const Y = new THREE.Vector3(0, 1, 0);

export function createLens(aspect, height = 1000) {
  const lens = new THREE.PerspectiveCamera(aspect < 1 ? 50 : 35, aspect, 0.01, 200);
  // Tall videos have their words at the bottom: the globe moves up a little.
  if (aspect < 1.25) lens.setViewOffset(height * aspect, height, 0, height * 0.18 * clamp01((1.25 - aspect) / 0.69), height * aspect, height);
  return lens;
}

// Points the lens as a pose says. It sits a little south of the target and
// looks slightly above the surface, so the curve of the Earth reads as a
// horizon. Close shots aim right at the route, wide shots nearer the center.
export function aim(lens, pose) {
  const wide = clamp01((pose.dist - 1.7) / 2.2);
  const tilt = THREE.MathUtils.degToRad((lens.aspect < 1 ? 14 : 18) * (0.45 + 0.55 * wide));
  const at = lerp(1 - 0.05 * Math.min(1, (pose.dist - 1) / 0.7), 0.35, wide);
  lens.position.copy(pose.p).multiplyScalar(Math.cos(tilt)).addScaledVector(pose.up, -Math.sin(tilt)).multiplyScalar(pose.dist);
  lens.up.copy(pose.up);
  lens.lookAt(pose.p.clone().multiplyScalar(at));
  lens.updateMatrixWorld(); // the labels are placed before the 3D view is drawn
}

// How low the camera may go, as the piece of the Earth (in radians) that the
// short side of the video shows. Satellite pictures get soft from too close by,
// and countries made of dots or tiles lose their shape. Lines stay sharp.
export const NEAREST = { coarse: 0.2, sharp: 0.14 };

// How far away the camera has to be for a flight to fill its part of the
// picture, whatever its length, its direction and the shape of the video.
// share: that part. Long flights get all of it, short ones less, so a hop
// still feels shorter than a crossing.
export function fitting(f, aspect, share, nearest, farthest) {
  const lens = createLens(aspect);
  const mid = routeMidpoint(f.fromAirport, f.toAirport);
  const { points, angle } = arcPoints(f.fromAirport, f.toAirport, 24);
  const full = 0.72 + 0.28 * Math.min(1, angle / 1.2);
  const half = Math.tan(THREE.MathUtils.degToRad(lens.fov / 2));
  const low = nearest / (2 * half * Math.min(1, aspect));
  const v = new THREE.Vector3();
  const fits = (dist) => {
    aim(lens, place(mid.lat, mid.lon, dist));
    const box = new THREE.Box2();
    for (const p of points) box.expandByPoint(v.copy(p).project(lens));
    return (box.max.x - box.min.x) / 2 <= share.width * full && (box.max.y - box.min.y) / 2 <= share.height * full;
  };
  let [a, b] = [Math.log(low), Math.log(farthest)];
  if (fits(1 + low)) return { angle, dist: 1 + low };
  for (let k = 0; k < 18; k++) {
    const m = (a + b) / 2;
    if (fits(1 + Math.exp(m))) b = m;
    else a = m;
  }
  return { angle, dist: 1 + Math.exp(b) };
}

// Zooming feels even when the height changes by the same factor every moment,
// not by the same distance.
const zoom = (a, b, u) => 1 + Math.exp(lerp(Math.log(a - 1), Math.log(b - 1), u));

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
    return { p: b.p.clone(), up: flat(a.up.clone().lerp(b.up, u), b.p), dist: zoom(a.dist, b.dist, u) };
  }
  axis.normalize();
  const ahead = (p) => axis.clone().cross(p).normalize();
  const r0 = turn(ahead(a.p), a.up, a.p);
  let dr = turn(ahead(b.p), b.up, b.p) - r0;
  dr = Math.atan2(Math.sin(dr), Math.cos(dr)); // the short way around
  const p = slerp(a.p, b.p, u).normalize();
  return { p, up: ahead(p).applyAxisAngle(p, r0 + dr * u), dist: zoom(a.dist, b.dist, u) };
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

// From the opening shot down to the first flight. The height drops evenly at
// first, so the globe stays clear of the title.
function descend(far, first, u) {
  const pose = move(far, first, u);
  pose.dist += (lerp(far.dist, first.dist, u) - zoom(far.dist, first.dist, u)) * (1 - u * u * 0.5);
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
function wholeRoute(f, aspect, nearest) {
  const mid = routeMidpoint(f.fromAirport, f.toAirport);
  const { angle, dist } = fitting(f, aspect, { width: 0.66, height: aspect < 1 ? 0.34 : 0.46 }, nearest, 4.2);
  // High enough to see both ends of a very long route over the horizon.
  const over = 1 / Math.cos(Math.min(1.25, angle / 2 + 0.14));
  return { ...place(mid.lat, mid.lon, Math.max(dist, over)), angle };
}

// The camera is right over a route when its plane is half way, and on its way
// from the last one or to the next one for the rest of the time.
export function createRouteCamera({ flights, timeline, opening, closing, aspect, nearest }) {
  const segs = timeline.segments;
  const shots = flights.map((f) => wholeRoute(f, aspect, nearest));
  const end = place(closing.lat, closing.lon, closing.dist);
  const at = segs.map((s) => (s.flyStart + s.flyEnd) / 2);
  const from = timeline.intro - Math.min(2.4, timeline.intro * 0.6);
  const last = segs.at(-1);
  const leave = last.end - (last.end - last.start) * 0.4;

  function raw(t) {
    if (t < at[0]) {
      const far = arrive(opening, timeline.intro, t);
      const u = ease.inOutSine(span(t, from, at[0]));
      return u > 0 ? descend(far, shots[0], u) : far;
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

export function createFollowCamera({ flights, timeline, opening, closing, aspect, nearest }) {
  const segs = timeline.segments;
  const legs = flights.map((f) => {
    const { angle, dist } = fitting(f, aspect, { width: 0.7, height: aspect < 1 ? 0.34 : 0.46 }, nearest, aspect < 1 ? 4.2 : 3);
    return { a: place(f.fromAirport.lat, f.fromAirport.lon, dist), b: place(f.toAirport.lat, f.toAirport.lon, dist), angle, dist };
  });
  // Low over the airports, high enough half way to see where it is going. Between
  // two flights the camera is as low as the shorter one needs.
  const near = (leg) => Math.min(leg.dist, 1 + (aspect < 1 ? 1 : 0.8));
  legs.forEach((leg, i) => {
    leg.a.dist = Math.min(near(leg), i ? near(legs[i - 1]) : Infinity);
    leg.b.dist = Math.min(near(leg), i < legs.length - 1 ? near(legs[i + 1]) : Infinity);
  });
  const end = place(closing.lat, closing.lon, closing.dist);
  const approach = Math.min(2.4, timeline.intro * 0.6);

  // On the plane: climbing away, and coming down again to land.
  const onPlane = (i, t) => {
    const u = flown(segs[i], t);
    const pose = glide(legs[i].a, legs[i].b, u);
    pose.dist = zoom(pose.dist, legs[i].dist, Math.sin(Math.PI * u) ** 1.5);
    return pose;
  };
  function raw(t) {
    if (t < timeline.intro) {
      const far = arrive(opening, timeline.intro, t);
      const u = ease.inOutSine(span(t, timeline.intro - approach, timeline.intro));
      return u > 0 ? descend(far, legs[0].a, u) : far;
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
