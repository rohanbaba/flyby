// Browser side of Flyby: builds the scene for a list of flights and draws
// any moment of the video with renderAt(seconds). Everything on screen is a
// pure function of time, so renders are exactly repeatable. Used by both the
// command line renderer (through window.flyby) and the web app.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { resolveLook } from './looks.js';
import { loadLogoImage } from './brand.js';
import { buildDotGlobe, buildRealisticGlobe } from './globe.js';
import { buildOutlineGlobe, buildHologramGlobe, buildHexGlobe, buildMapGlobe, buildReliefGlobe } from './views.js';
import { latLonToVec3, vec3ToLatLon, arcPoints, routeMidpoint, ease, span, lerp, lerpLon, clamp01 } from './geo.js';
import { flown } from './timeline.js';
import { createFollowCamera } from './follow.js';
import { createHud, FONTS } from './hud.js';
import { createSmoothPasses } from './smooth.js';
import { buildMarker, orientMarker } from './markers.js';

let state = null;

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.15, 'rgba(255,255,255,0.85)');
  grd.addColorStop(0.4, 'rgba(255,255,255,0.18)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// Dark themes add light (glow). Light themes and bright globes paint
// normally, since added light disappears against something bright.
const solid = (look) => look.theme === 'light' || look.solid;
const blendFor = (look) => (solid(look) ? THREE.NormalBlending : THREE.AdditiveBlending);

function arcMaterial(look) {
  return new THREE.ShaderMaterial({
    defines: solid(look) ? { LIGHT: 1 } : {},
    uniforms: {
      uHead: { value: 0 },
      uActive: { value: 0 },
      uDim: { value: 0.22 },
      uA: { value: new THREE.Color(look.arcStart) },
      uB: { value: new THREE.Color(look.arcEnd) },
    },
    vertexShader: /* glsl */ `
      varying float vU;
      void main() { vU = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uHead, uActive, uDim; uniform vec3 uA, uB; varying float vU;
      void main() {
        if (vU > uHead) discard;
        // Bright comet tail behind the head while flying, then a calm trail.
        float tail = smoothstep(uHead - 0.45, uHead, vU);
        float k = mix(uDim, 1.6, tail * uActive);
        vec3 c = mix(uA, uB, pow(clamp(vU, 0.0, 1.0), 1.5) * 0.6 + tail * 0.4 * uActive);
        #ifdef LIGHT
          gl_FragColor = vec4(c, clamp(k * 2.6, 0.0, 1.0));
        #else
          gl_FragColor = vec4(c * k, 1.0);
        #endif
      }`,
    transparent: true,
    blending: blendFor(look),
    depthWrite: false,
  });
}

function ringMesh(look) {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(0.8, 1.0, 64),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(look.ring),
      transparent: true,
      opacity: 0,
      blending: blendFor(look),
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  return m;
}

function placeOnSurface(obj, lat, lon, r = 1.003) {
  const p = latLonToVec3(lat, lon, r);
  obj.position.copy(p);
  obj.lookAt(p.clone().multiplyScalar(2));
}

// Is the Earth (unit sphere) between the camera and point p? Markers are
// drawn without depth testing, so they must be hidden by hand.
function behindGlobe(cam, p) {
  const d = p.clone().sub(cam);
  const a = d.dot(d);
  const b = 2 * cam.dot(d);
  const c = cam.dot(cam) - 1;
  const disc = b * b - 4 * a * c;
  if (disc <= 0) return false;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t > 0 && t < 0.999;
}

// Where the camera should be to frame one flight.
function flightShot(f, aspect) {
  const mid = routeMidpoint(f.fromAirport, f.toAirport);
  const a = latLonToVec3(f.fromAirport.lat, f.fromAirport.lon);
  const b = latLonToVec3(f.toAirport.lat, f.toAirport.lon);
  const angle = a.angleTo(b);
  let dist = 1.75 + 1.25 * angle + 0.35 * Math.sqrt(angle);
  if (aspect < 1) dist *= 1.0 + 0.5 * (1 - aspect);
  return { lat: mid.lat, lon: mid.lon, dist };
}

// Make sure the fonts used on the canvas are loaded before drawing. The text
// decides which files are needed: letters like Ł and ş are in their own.
export async function loadFonts(text = '') {
  const sample = `A${text}`;
  await Promise.all(
    ['700', '500'].map((w) => document.fonts.load(`${w} 20px ${FONTS.display}`, sample))
      .concat(['400', '500'].map((w) => document.fonts.load(`${w} 20px ${FONTS.body}`, sample))),
  );
}

// container: element the canvases go into (defaults to #stage).
export async function setup(config, container = document.getElementById('stage')) {
  destroy();
  // Canvases and the GPU context made by a setup that fails part way are
  // removed here, since destroy() only knows about a finished setup.
  const before = new Set(container.children);
  try {
    await build(config, container);
  } catch (e) {
    for (const el of [...container.children]) {
      if (before.has(el)) continue;
      if (el.tagName === 'CANVAS') el.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
      el.remove();
    }
    state = null;
    throw e;
  }
}

async function build(config, container) {
  const { width, height, flights, timeline, look: lookName, assetBase } = config;
  const look = resolveLook(lookName, config.theme, config.color, config.colors);
  const aspect = width / height;
  const pixelScale = height / 1080;

  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height);
  renderer.setClearColor(new THREE.Color(look.background), 1);
  container.appendChild(renderer.domElement);
  // Text layer on top of the 3D view.
  const hudCanvas = document.createElement('canvas');
  hudCanvas.width = width;
  hudCanvas.height = height;
  hudCanvas.className = 'flyby-hud';
  container.appendChild(hudCanvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(aspect < 1 ? 50 : 35, aspect, 0.01, 200);
  // Tall formats: lift the globe into the upper part of the frame, leaving
  // the lower part for the flight card and stats.
  // Square formats get a smaller lift, since their text is stacked too.
  if (aspect < 1.25) camera.setViewOffset(width, height, 0, height * 0.18 * clamp01((1.25 - aspect) / 0.69), width, height);

  const size = [width, height];
  const globe = await {
    realistic: () => buildRealisticGlobe(look, assetBase, pixelScale),
    dots: () => buildDotGlobe(look, config.landDots, pixelScale),
    outline: () => buildOutlineGlobe(look, config, pixelScale, size),
    hologram: () => buildHologramGlobe(look, config, pixelScale, size),
    hex: () => buildHexGlobe(look, config, pixelScale),
    map: () => buildMapGlobe(look, config, pixelScale, size),
    relief: () => buildReliefGlobe(look, config, pixelScale, size, assetBase),
  }[look.globe]();
  scene.add(globe.group);

  // Markers live in their own scene, drawn after the bloom pass so their
  // shapes stay crisp instead of dissolving into glow.
  const markerScene = new THREE.Scene();
  const glow = glowTexture();
  const tubeRadius = (look.globe === 'realistic' ? 0.0042 : 0.0032) * (solid(look) ? 1.35 : 1);
  const arcs = flights.map((f) => {
    const { points, angle } = arcPoints(f.fromAirport, f.toAirport);
    const curve = new THREE.CatmullRomCurve3(points);
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 200, tubeRadius, 8, false), arcMaterial(look));
    scene.add(mesh);
    const head = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glow, color: new THREE.Color(look.head), blending: blendFor(look), depthWrite: false, transparent: true }),
    );
    head.visible = false;
    scene.add(head);
    const marker = buildMarker(config.marker || 'plane', look);
    if (marker) {
      marker.visible = false;
      markerScene.add(marker);
    }
    const depRing = ringMesh(look);
    const arrRing = ringMesh(look);
    placeOnSurface(depRing, f.fromAirport.lat, f.fromAirport.lon);
    placeOnSurface(arrRing, f.toAirport.lat, f.toAirport.lon);
    scene.add(depRing, arrRing);
    return { f, curve, mesh, head, marker, depRing, arrRing, angle };
  });

  // A small glowing dot on every airport, shown once it has been visited.
  const airportDots = new Map();
  for (const f of flights) {
    for (const [code, ap] of [[f.from, f.fromAirport], [f.to, f.toAirport]]) {
      if (airportDots.has(code)) continue;
      const s = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: glow, color: new THREE.Color(look.ring), blending: blendFor(look), depthWrite: false, transparent: true, opacity: 0 }),
      );
      s.position.copy(latLonToVec3(ap.lat, ap.lon, 1.004));
      s.scale.setScalar(0.035);
      scene.add(s);
      airportDots.set(code, { sprite: s, firstSeen: Infinity, ap });
    }
  }
  timeline.segments.forEach((seg) => {
    const f = flights[seg.index];
    const d = airportDots.get(f.from);
    d.firstSeen = Math.min(d.firstSeen, seg.start);
    const e = airportDots.get(f.to);
    e.firstSeen = Math.min(e.firstSeen, seg.start + (seg.end - seg.start) * 0.85);
  });

  // Camera keyframes: one per flight, plus an opening and a closing shot.
  const shots = flights.map((f) => flightShot(f, aspect));
  const centroid = vec3ToLatLon(
    flights.reduce((acc, f) => acc.add(latLonToVec3(f.fromAirport.lat, f.fromAirport.lon)).add(latLonToVec3(f.toAirport.lat, f.toAirport.lon)), new THREE.Vector3()),
  );
  const far = aspect < 1 ? 4.9 : 4.3;
  const opening = { lat: (shots[0]?.lat ?? 20) * 0.5 + 8, lon: (shots[0]?.lon ?? 0) - 55, dist: far + 1.6 };
  const closing = { lat: centroid.lat * 0.6, lon: centroid.lon, dist: far };

  const follow = timeline.camera === 'follow' && flights.length ? createFollowCamera({ flights, timeline, opening, closing, aspect }) : null;

  const smooth = createSmoothPasses(camera, width, height);
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(1);
  composer.setSize(width, height);
  composer.addPass(smooth.pass(scene));
  if (look.bloom) composer.addPass(new UnrealBloomPass(new THREE.Vector2(width, height), look.bloom.strength, look.bloom.radius, look.bloom.threshold));
  composer.addPass(smooth.pass(markerScene, true));
  composer.addPass(new OutputPass());

  await loadFonts([config.title, config.subtitle, ...config.flights.flatMap((f) => [f.fromAirport?.city, f.fromAirport?.name, f.toAirport?.city, f.toAirport?.name, f.airline])].filter(Boolean).join(''));
  const logo = await loadLogoImage(look.theme);
  const hud = createHud(hudCanvas, config, look, logo);

  state = { renderer, scene, markerScene, camera, composer, smooth, globe, arcs, airportDots, shots, opening, closing, follow, timeline, flights, hud, hudCanvas, aspect, pixelScale, tubeRadius, width, height };
  hud.plan(arcs, aimCamera);
  // Draw one frame so shaders compile before timing starts.
  renderAt(0);
}

// Camera position for time t, as {lat, lon, dist}.
function cameraAt(t) {
  const { shots, opening, closing, timeline } = state;
  const segs = timeline.segments;
  if (!segs.length) return opening;

  if (t < timeline.intro) {
    // Slow drift in from deep space toward the first flight.
    const p = ease.inOutSine(span(t, 0, timeline.intro));
    const start = { ...opening, dist: opening.dist + 2.5, lon: opening.lon - 25 };
    return { lat: lerp(start.lat, opening.lat, p), lon: lerpLon(start.lon, opening.lon, p), dist: lerp(start.dist, opening.dist, p) };
  }

  const blend = (a, b, p, swoop) => {
    const e = ease.inOutCubic(p);
    const gap = latLonToVec3(a.lat, a.lon).angleTo(latLonToVec3(b.lat, b.lon));
    // Pull back in the middle of long camera moves, like a crane shot.
    const peak = Math.max(a.dist, b.dist) + swoop * gap;
    const d = (1 - e) * (1 - e) * a.dist + 2 * e * (1 - e) * peak + e * e * b.dist;
    return { lat: lerp(a.lat, b.lat, e), lon: lerpLon(a.lon, b.lon, e), dist: d };
  };

  if (t >= timeline.flightsEnd) {
    const last = shots[shots.length - 1];
    const p = span(t, timeline.flightsEnd, timeline.flightsEnd + 2.6);
    const c = blend(last, closing, p, 0.4);
    c.lon += (t - timeline.flightsEnd) * 3.5; // slow turn while the summary shows
    return c;
  }

  const i = segs.findIndex((s) => t < s.end);
  const seg = segs[i];
  const prev = i === 0 ? opening : shots[i - 1];
  const dur = seg.end - seg.start;
  const moveTime = Math.min(dur * 0.42, 1.6);
  const p = span(t, seg.start, seg.start + moveTime);
  const c = blend(prev, shots[i], p, 0.55);
  // Gentle drift so the frame never sits still.
  const drift = (t - seg.start) / dur;
  c.lon += drift * 2.0;
  c.dist *= 1 - 0.04 * drift;
  return c;
}

// Puts the 3D camera where it belongs at time t.
function aimCamera(t) {
  const s = state;
  const cam = s.follow ? s.follow(t) : cameraAt(t);
  // Sit a little south of the target and look slightly above the surface,
  // so the curve of the Earth reads as a horizon.
  // Close shots aim right at the route; wide shots aim nearer the center.
  const closeness = clamp01((cam.dist - 1.7) / 2.2);
  const tilt = (s.aspect < 1 ? 14 : 18) * (0.45 + 0.55 * closeness);
  const lookR = lerp(0.95, 0.35, closeness);
  let look;
  if (s.follow) {
    const a = THREE.MathUtils.degToRad(tilt);
    s.camera.position.copy(cam.p).multiplyScalar(Math.cos(a)).addScaledVector(cam.up, -Math.sin(a)).multiplyScalar(cam.dist);
    look = cam.p.clone().multiplyScalar(lookR);
    s.camera.up.copy(cam.up);
  } else {
    const camLat = Math.max(-80, Math.min(80, cam.lat - tilt));
    s.camera.position.copy(latLonToVec3(camLat, cam.lon, cam.dist));
    look = latLonToVec3(cam.lat, cam.lon, lookR);
    s.camera.up.set(0, 1, 0);
  }
  s.camera.lookAt(look);
  s.camera.updateMatrixWorld(); // the labels are placed before the 3D view is drawn
  return s.camera;
}

export function renderAt(t) {
  const s = state;
  aimCamera(t);
  s.globe.update(t, s.camera);

  const segs = s.timeline.segments;
  const camDir = s.camera.position.clone().normalize();
  let active = null;

  s.arcs.forEach((arc, i) => {
    const seg = segs[i];
    const { flyStart, flyEnd } = seg;
    const fly = flown(seg, t);
    const u = arc.mesh.material.uniforms;
    u.uHead.value = t < flyStart ? 0 : fly;
    // Bright while flying, settling to a calm glow afterwards.
    const settle = span(t, flyEnd, flyEnd + 1.2);
    u.uActive.value = t < flyStart ? 0 : 1 - settle;
    // In the finale every route lights up again.
    const finale = span(t, s.timeline.flightsEnd + 1.2, s.timeline.flightsEnd + 3.2);
    u.uDim.value = 0.22 + 0.2 * ease.outCubic(finale);

    const flying = t >= flyStart && t <= flyEnd;
    arc.head.visible = flying;
    if (arc.marker) arc.marker.visible = flying && !behindGlobe(s.camera.position, arc.curve.getPointAt(Math.min(Math.max(fly, 0.001), 0.999)));
    if (flying) {
      const at = Math.min(Math.max(fly, 0.001), 0.999);
      const pos = arc.curve.getPointAt(at);
      arc.head.position.copy(pos);
      const camDist = s.camera.position.distanceTo(pos);
      if (arc.marker) {
        // Keep the marker a steady size on screen, and fade it in and out
        // at take-off and landing.
        const grow = Math.min(span(fly, 0, 0.08), 1 - span(fly, 0.92, 1));
        orientMarker(arc.marker, pos, arc.curve.getTangentAt(at), 0.05 * camDist * (s.aspect < 1 ? 1.25 : 1) * (0.4 + 0.6 * grow));
        arc.head.scale.setScalar(0.03 * camDist);
        arc.head.position.copy(arc.curve.getPointAt(Math.max(at - 0.012, 0)));
      } else {
        arc.head.scale.setScalar(0.07 * Math.min(1, 0.55 + arc.angle));
      }
    }

    const pulse = (ring, at, size) => {
      const p = span(t, at, at + 1.1);
      ring.material.opacity = p > 0 && p < 1 ? (1 - p) * 0.9 : 0;
      ring.scale.setScalar(0.005 + size * ease.outExpo(p));
    };
    const ringSize = 0.025 + 0.03 * Math.min(1, arc.angle);
    pulse(arc.depRing, flyStart - 0.1, ringSize);
    pulse(arc.arrRing, flyEnd - 0.05, ringSize * 1.3);

    if (t >= seg.start && t < seg.end) active = { arc, seg, fly };
  });

  s.airportDots.forEach((d) => {
    const on = span(t, d.firstSeen, d.firstSeen + 0.4);
    const facing = d.sprite.position.clone().normalize().dot(camDir);
    d.sprite.material.opacity = on * clamp01(facing * 3);
  });

  s.hud.update(t, active, s.camera);
  s.composer.render();
}

// Draw the current frame (3D view + text) into a 2D context, for recording.
export function composite(ctx) {
  ctx.drawImage(state.renderer.domElement, 0, 0);
  ctx.drawImage(state.hudCanvas, 0, 0);
}

export function destroy() {
  if (!state) return;
  for (const sc of [state.scene, state.markerScene]) {
    sc.traverse((o) => {
      o.geometry?.dispose();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      mats.forEach((m) => {
        Object.values(m.uniforms || {}).forEach((u) => u.value?.isTexture && u.value.dispose());
        m.map?.dispose();
        m.dispose();
      });
    });
  }
  state.composer.dispose?.();
  state.smooth.dispose();
  state.renderer.dispose();
  state.renderer.forceContextLoss();
  state.renderer.domElement.remove();
  state.hudCanvas.remove();
  state = null;
}

export const getDuration = () => state?.timeline.duration ?? 0;

if (typeof window !== 'undefined') window.flyby = { setup, renderAt, composite, destroy };
