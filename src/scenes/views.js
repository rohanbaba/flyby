// The map-like and digital globes: country outlines, hologram, hex tiles,
// political map and shaded relief. Country shapes come from Natural Earth.
import * as THREE from 'three';
import { feature, mesh, neighbors } from 'topojson-client';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { latLonToVec3 } from './geo.js';
import { atmosphere, addStars, graticule, load } from './globe.js';

const SPHERE_VERT = /* glsl */ `
  varying vec2 vUv; varying vec3 vNormal; varying vec3 vView; varying vec3 vPos;
  void main() { vUv = uv; vPos = position; vec4 wp = modelMatrix * vec4(position, 1.0);
    vNormal = normalize(mat3(modelMatrix) * normal); vView = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp; }`;

const color = (c) => ({ value: new THREE.Color(c) });

// Outlines as real lines with a width in pixels, so they stay crisp however
// close the camera gets. kind: 'coast', 'border' or 'all'.
function outlines(world, kind, { hex, width, opacity = 1, size, r = 1.0012 }) {
  const obj = world.objects.countries;
  const same = kind === 'coast' ? (a, b) => a === b : kind === 'border' ? (a, b) => a !== b : undefined;
  const pts = [];
  for (const line of mesh(world, obj, same).coordinates) {
    for (let i = 1; i < line.length; i++) {
      const [x0, y0] = line[i - 1];
      const [x1, y1] = line[i];
      // Skip the cuts along the date line and the South Pole: not real coasts.
      if (Math.abs(x0) > 179.9 && Math.abs(x1) > 179.9) continue;
      if (y0 < -89 || y1 < -89) continue;
      const a = latLonToVec3(y0, x0, r);
      const b = latLonToVec3(y1, x1, r);
      pts.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  const g = new LineSegmentsGeometry();
  g.setPositions(pts);
  const m = new LineMaterial({ color: new THREE.Color(hex), linewidth: width, transparent: true, opacity, depthWrite: false });
  m.resolution.set(size[0], size[1]);
  const lines = new LineSegments2(g, m);
  lines.frustumCulled = false;
  return lines;
}

// Makes longitudes run on past 180 instead of jumping to -180. A shape that
// circles the pole (Antarctica) is closed along the bottom of the map.
function unwrap(ring) {
  let turn = 0;
  const pts = ring.map(([lon, lat], i) => {
    if (i) {
      const d = lon - ring[i - 1][0];
      if (d > 180) turn -= 360;
      else if (d < -180) turn += 360;
    }
    return [lon + turn, lat];
  });
  const a = pts[0];
  const b = pts[pts.length - 1];
  if (Math.abs(b[0] - a[0]) > 180) pts.push([b[0], -90], [a[0], -90]);
  return pts;
}

// Paints every country onto a flat canvas in the layout globes use.
// fill(i) gives the color of country number i.
function paintCountries(world, fill, background, w = 4096) {
  const h = w / 2;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, w, h);
  feature(world, world.objects.countries).features.forEach((f, i) => {
    if (!f.geometry) return;
    const polys = f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates];
    ctx.beginPath();
    for (const poly of polys) {
      for (const ring of poly) {
        const pts = unwrap(ring);
        // Shapes crossing the date line run off one side of the canvas, so
        // they are drawn again shifted by a full turn.
        const lons = pts.map((p) => p[0]);
        const shifts = [0];
        if (Math.max(...lons) > 180) shifts.push(-360);
        if (Math.min(...lons) < -180) shifts.push(360);
        for (const s of shifts) {
          pts.forEach(([lon, lat], k) => ctx[k ? 'lineTo' : 'moveTo'](((lon + s + 180) / 360) * w, ((90 - lat) / 180) * h));
          ctx.closePath();
        }
      }
    }
    ctx.fillStyle = ctx.strokeStyle = fill(i);
    ctx.fill('evenodd');
    ctx.lineWidth = 1; // closes hairline gaps between neighbors
    ctx.stroke();
  });
  return c;
}

function canvasTexture(canvas, srgb = true) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// A plain sphere with a tinted edge; `r` slightly under 1 for tiled globes.
function oceanSphere(look, r = 1) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(r, 128, 128),
    new THREE.ShaderMaterial({
      defines: look.theme === 'light' ? { LIGHT: 1 } : {},
      uniforms: { uOcean: color(look.ocean), uRim: color(look.rim) },
      vertexShader: SPHERE_VERT,
      fragmentShader: /* glsl */ `
        uniform vec3 uOcean, uRim; varying vec3 vNormal; varying vec3 vView;
        void main() { float f = pow(1.0 - clamp(dot(normalize(vNormal), vView), 0.0, 1.0), 3.0);
          #ifdef LIGHT
            gl_FragColor = vec4(mix(uOcean, uRim, f * 0.55), 1.0);
          #else
            gl_FragColor = vec4(uOcean + uRim * f * 0.35, 1.0);
          #endif
        }`,
    }),
  );
}

function finish(group, look, pixelScale) {
  group.add(atmosphere(look.atmosphere, 1.18, 4.0, 0.9, look.theme === 'light'));
  addStars(group, look, 2500, 7, pixelScale);
}

// Country outlines on a dark or bright globe. With a grid: the blueprint.
export function buildOutlineGlobe(look, { world }, pixelScale, size) {
  const group = new THREE.Group();
  group.add(oceanSphere(look));
  if (look.grid) group.add(graticule(look.grid, look.theme === 'light' ? 0.9 : 0.55));
  group.add(outlines(world, 'border', { hex: look.land, width: 1.1 * pixelScale, opacity: 0.55, size }));
  group.add(outlines(world, 'coast', { hex: look.line || look.land, width: 2.0 * pixelScale, size }));
  finish(group, look, pixelScale);
  return { group, update() {} };
}

// See-through globe: the far side shows faintly behind the near side.
export function buildHologramGlobe(look, { world }, pixelScale, size) {
  const group = new THREE.Group();
  const line = look.line || look.land;
  const far = outlines(world, 'coast', { hex: line, width: 1.6 * pixelScale, opacity: 0.75, size });
  far.renderOrder = -3;
  far.material.depthTest = false;
  // Half-clear shell: dims the far side, and its depth hides far-side
  // copies of the near lines and of the routes.
  const time = { value: 0 };
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(1, 128, 128),
    new THREE.ShaderMaterial({
      defines: look.theme === 'light' ? { LIGHT: 1 } : {},
      uniforms: { uOcean: color(look.ocean), uRim: color(look.rim), uTime: time },
      vertexShader: SPHERE_VERT,
      fragmentShader: /* glsl */ `
        uniform vec3 uOcean, uRim; uniform float uTime;
        varying vec3 vNormal; varying vec3 vView; varying vec3 vPos;
        void main() {
          float f = pow(1.0 - clamp(dot(normalize(vNormal), vView), 0.0, 1.0), 2.0);
          float lat = asin(clamp(vPos.y, -1.0, 1.0));
          // Fine scan lines, plus one bright band sweeping pole to pole.
          float scan = smoothstep(0.55, 1.0, sin(lat * 260.0) * 0.5 + 0.5);
          float off = (lat - (mod(uTime * 0.35, 4.0) - 2.0)) * 9.0;
          float band = exp(-off * off);
          float g = f * 0.6 + scan * 0.07 + band * 0.22;
          #ifdef LIGHT
            gl_FragColor = vec4(mix(uOcean, uRim, clamp(g, 0.0, 1.0)), 0.66 + 0.3 * f);
          #else
            gl_FragColor = vec4(uOcean + uRim * g, 0.68 + 0.25 * f);
          #endif
        }`,
      transparent: true,
      depthWrite: true,
    }),
  );
  shell.renderOrder = -2;
  const near = outlines(world, 'coast', { hex: line, width: 2.0 * pixelScale, size });
  near.renderOrder = -1;
  group.add(far, shell, near);
  finish(group, look, pixelScale);
  return { group, update(t) { time.value = t; } };
}

// Land as raised hexagonal tiles over a lower ocean.
export function buildHexGlobe(look, { world }, pixelScale) {
  const group = new THREE.Group();
  group.add(oceanSphere(look, 0.982));
  const w = 2048;
  const mask = paintCountries(world, () => '#fff', '#000', w).getContext('2d').getImageData(0, 0, w, w / 2).data;
  const isLand = (lat, lon) => {
    const x = Math.min(w - 1, Math.floor((((lon + 540) % 360) / 360) * w));
    const y = Math.min(w / 2 - 1, Math.floor(((90 - lat) / 180) * (w / 2)));
    return mask[(y * w + x) * 4] > 127;
  };
  const STEP = 1.25; // degrees between tiles
  const spots = [];
  let row = 0;
  for (let lat = -84; lat <= 84; lat += STEP * 0.866, row++) {
    const n = Math.round((360 * Math.cos((lat * Math.PI) / 180)) / STEP);
    for (let i = 0; i < n; i++) {
      const lon = -180 + ((i + (row % 2) / 2) * 360) / n;
      if (isLand(lat, lon)) spots.push([lat, lon]);
    }
  }
  const geo = new THREE.CylinderGeometry(1, 1, 1, 6);
  geo.translate(0, -0.5, 0); // tops at the origin, bodies reach down
  const tiles = new THREE.InstancedMesh(
    geo,
    new THREE.ShaderMaterial({
      defines: look.theme === 'light' ? { LIGHT: 1 } : {},
      uniforms: { uTop: color(look.land), uSide: color(look.rim) },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vUp; varying vec3 vView; varying float vRand;
        void main() {
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vN = normalize(mat3(instanceMatrix) * normal);
          vUp = normalize(instanceMatrix[3].xyz); vView = normalize(cameraPosition - wp.xyz);
          vRand = fract(sin(dot(instanceMatrix[3].xyz, vec3(127.1, 311.7, 74.7))) * 43758.5);
          gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop, uSide; varying vec3 vN; varying vec3 vUp; varying vec3 vView; varying float vRand;
        void main() {
          float top = step(0.9, dot(normalize(vN), vUp));
          float face = clamp(dot(vUp, vView), 0.0, 1.0);
          #ifdef LIGHT
            vec3 c = mix(uTop * 0.55, mix(uTop, vec3(1.0), 0.35 + vRand * 0.3), top);
          #else
            vec3 c = mix(uSide * 0.45, uTop * (0.6 + vRand * 0.5), top) * (0.4 + 0.6 * face);
          #endif
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
    spots.length,
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const radius = (STEP * Math.PI) / 180 / 2 * 1.04;
  spots.forEach(([lat, lon], i) => {
    const dir = latLonToVec3(lat, lon);
    q.setFromUnitVectors(up, dir);
    const h = Math.abs(Math.sin(lat * 12.99 + lon * 78.23) * 43758.5) % 1;
    m.compose(dir.clone().multiplyScalar(0.9955 + 0.006 * h), q, new THREE.Vector3(radius, 0.03, radius));
    tiles.setMatrixAt(i, m);
  });
  tiles.frustumCulled = false;
  group.add(tiles);
  finish(group, look, pixelScale);
  return { group, update() {} };
}

// Political map: each country filled, never the same color as a neighbor.
export function buildMapGlobe(look, { world }, pixelScale, size) {
  const group = new THREE.Group();
  const near = neighbors(world.objects.countries.geometries);
  const pick = [];
  near.forEach((list, i) => {
    const used = new Set(list.filter((j) => j < i).map((j) => pick[j]));
    let k = i % look.fills.length;
    for (let n = 0; n < look.fills.length && used.has(k); n++) k = (k + 1) % look.fills.length;
    pick[i] = k;
  });
  const tex = canvasTexture(paintCountries(world, (i) => look.fills[pick[i]], look.ocean));
  group.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(1, 128, 128),
      new THREE.ShaderMaterial({
        uniforms: { uMap: { value: tex }, uRim: color(look.rim) },
        vertexShader: SPHERE_VERT,
        fragmentShader: /* glsl */ `
          uniform sampler2D uMap; uniform vec3 uRim; varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;
          void main() { float f = pow(1.0 - clamp(dot(normalize(vNormal), vView), 0.0, 1.0), 3.0);
            gl_FragColor = vec4(mix(texture2D(uMap, vUv).rgb, uRim, f * 0.6), 1.0); }`,
      }),
    ),
  );
  if (look.grid) group.add(graticule(look.grid, 0.35));
  group.add(outlines(world, 'all', { hex: look.line, width: 1.5 * pixelScale, size }));
  finish(group, look, pixelScale);
  return { group, update() {} };
}

// Shaded relief: mountains and valleys modeled in one color, like a
// plaster globe. Sea and land are told apart with the country shapes.
export async function buildReliefGlobe(look, { world }, pixelScale, size, assetBase) {
  const relief = await load(`${assetBase}/earth-relief.jpg`, false);
  const group = new THREE.Group();
  const mask = canvasTexture(paintCountries(world, () => '#fff', '#000'), false);
  group.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(1, 160, 160),
      new THREE.ShaderMaterial({
        defines: { EDGE: look.theme === 'light' ? '0.82' : '0.55' },
        uniforms: { uRelief: { value: relief }, uMask: { value: mask }, uOcean: color(look.ocean), uLand: color(look.land), uRim: color(look.rim) },
        vertexShader: SPHERE_VERT,
        fragmentShader: /* glsl */ `
          uniform sampler2D uRelief, uMask; uniform vec3 uOcean, uLand, uRim;
          varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;
          void main() {
            float land = smoothstep(0.35, 0.65, texture2D(uMask, vUv).r);
            // Flat ground sits near 0.8 in the source: push slopes away from it.
            float h = texture2D(uRelief, vUv).r;
            float s = clamp(0.8 + (h - 0.8) * 2.0, 0.05, 1.25);
            float face = clamp(dot(normalize(vNormal), vView), 0.0, 1.0);
            vec3 c = mix(uOcean, uLand * s, land) * mix(EDGE, 1.0, face);
            gl_FragColor = vec4(mix(c, uRim, pow(1.0 - face, 3.0) * 0.5), 1.0);
          }`,
      }),
    ),
  );
  finish(group, look, pixelScale);
  return { group, update() {} };
}
