import * as THREE from 'three';

const RAD = Math.PI / 180;

// Same convention as three.js SphereGeometry UVs, so equirectangular Earth
// textures line up with these coordinates.
export function latLonToVec3(lat, lon, r = 1) {
  const phi = (90 - lat) * RAD;
  const theta = (lon + 180) * RAD;
  return new THREE.Vector3(
    -r * Math.sin(phi) * Math.cos(theta),
    r * Math.cos(phi),
    r * Math.sin(phi) * Math.sin(theta),
  );
}

export function vec3ToLatLon(v) {
  const n = v.clone().normalize();
  const lat = 90 - Math.acos(n.y) / RAD;
  let lon = Math.atan2(n.z, -n.x) / RAD - 180;
  if (lon < -180) lon += 360;
  return { lat, lon };
}

export function slerp(a, b, t) {
  const angle = a.angleTo(b);
  if (angle < 1e-6) return a.clone();
  const s = Math.sin(angle);
  return a
    .clone()
    .multiplyScalar(Math.sin((1 - t) * angle) / s)
    .add(b.clone().multiplyScalar(Math.sin(t * angle) / s));
}

// Great-circle path lifted off the surface; longer flights fly higher.
export function arcPoints(fromLL, toLL, segments = 160) {
  const a = latLonToVec3(fromLL.lat, fromLL.lon);
  const b = latLonToVec3(toLL.lat, toLL.lon);
  const angle = a.angleTo(b);
  const height = 0.015 + 0.22 * (angle / Math.PI) + 0.04 * Math.sqrt(angle / Math.PI);
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    pts.push(slerp(a, b, t).multiplyScalar(1 + height * Math.sin(Math.PI * t)));
  }
  return { points: pts, angle, height };
}

// Short flights are seen from closer by, or they would be a dot on the globe.
// dist is the camera's distance from the middle of the Earth, for long flights.
// least: how much of the height is left for the shortest. Satellite pictures get
// soft from too close by, drawn maps don't.
export const LOW = { photo: 0.48, drawn: 0.34 };
export function closer(dist, angle, least = LOW.photo) {
  const u = Math.min(1, Math.max(0, (angle - 0.05) / 0.5));
  return 1 + (dist - 1) * (least + (1 - least) * u * u * (3 - 2 * u));
}

// Midpoint of the route on the surface (used to aim the camera).
export function routeMidpoint(fromLL, toLL) {
  const a = latLonToVec3(fromLL.lat, fromLL.lon);
  const b = latLonToVec3(toLL.lat, toLL.lon);
  return vec3ToLatLon(slerp(a, b, 0.5));
}

export const ease = {
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  outExpo: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
};

export const clamp01 = (x) => Math.min(1, Math.max(0, x));
// Progress of t through [a, b], clamped to 0..1.
export const span = (t, a, b) => clamp01((t - a) / (b - a));
export const lerp = (a, b, t) => a + (b - a) * t;
