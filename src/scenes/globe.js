// Builds the dotted globe and the satellite globes (day and night, full
// daylight, city lights, terrain; with or without clouds). The map-like
// globes are in views.js.
import * as THREE from 'three';
import { latLonToVec3 } from './geo.js';

const loader = new THREE.TextureLoader();
export const load = (url, srgb = true) =>
  new Promise((resolve, reject) =>
    loader.load(
      url,
      (t) => {
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        resolve(t);
      },
      undefined,
      reject,
    ),
  );

export function atmosphere(color, scale, power, intensity, light = false) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(scale, 96, 96),
    new THREE.ShaderMaterial({
      defines: light ? { LIGHT: 1 } : {},
      uniforms: { uColor: { value: new THREE.Color(color) }, uPower: { value: power }, uIntensity: { value: intensity } },
      vertexShader: /* glsl */ `
        varying vec3 vNormal;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uPower; uniform float uIntensity;
        varying vec3 vNormal;
        void main() {
          // Back faces of a larger sphere: brightest at the planet's edge,
          // fading smoothly into space.
          float g = pow(clamp(0.62 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 0.0, 1.0), uPower) * uIntensity;
          #ifdef LIGHT
            // On a bright background, a soft tint instead of added light.
            gl_FragColor = vec4(uColor, clamp(g * 0.7, 0.0, 1.0));
          #else
            gl_FragColor = vec4(uColor * g, g);
          #endif
        }`,
      side: THREE.BackSide,
      blending: light ? THREE.NormalBlending : THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  );
}

function starfield(count, seed = 7) {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const pos = new Float32Array(count * 3);
  const size = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const v = new THREE.Vector3(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1).normalize().multiplyScalar(60);
    pos.set([v.x, v.y, v.z], i * 3);
    size[i] = Math.pow(rand(), 6) * 3 + 0.6;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('size', new THREE.BufferAttribute(size, 1));
  return new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float size; uniform float uScale; varying float vA;
        void main() { vA = min(1.0, size / 2.0); gl_PointSize = size * uScale;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard;
          gl_FragColor = vec4(vec3(0.75, 0.82, 1.0) * (1.0 - d * 2.0) * (0.35 + vA * 0.5), 1.0); }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
}

export function addStars(group, look, count, seed, pixelScale) {
  if (!look.stars) return;
  const stars = starfield(count, seed);
  stars.material.uniforms.uScale.value = pixelScale;
  group.add(stars);
}

// Latitude and longitude lines every 15 degrees, just above the surface.
// The ocean sphere hides the lines on the far side.
export function graticule(color, opacity) {
  const pts = [];
  const seg = (a, b) => pts.push(a.x, a.y, a.z, b.x, b.y, b.z);
  for (let lat = -75; lat <= 75; lat += 15) {
    for (let lon = -180; lon < 180; lon += 3) seg(latLonToVec3(lat, lon, 1.001), latLonToVec3(lat, lon + 3, 1.001));
  }
  for (let lon = -180; lon < 180; lon += 15) {
    for (let lat = -84; lat < 84; lat += 3) seg(latLonToVec3(lat, lon, 1.001), latLonToVec3(lat + 3, lon, 1.001));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity, depthWrite: false }));
}

export function buildDotGlobe(look, landDots, pixelScale) {
  const group = new THREE.Group();

  // Dark ocean sphere with a soft lit rim.
  group.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(1, 128, 128),
      new THREE.ShaderMaterial({
        defines: look.theme === 'light' ? { LIGHT: 1 } : {},
        uniforms: { uOcean: { value: new THREE.Color(look.ocean) }, uRim: { value: new THREE.Color(look.rim) } },
        vertexShader: /* glsl */ `
          varying vec3 vNormal; varying vec3 vView;
          void main() { vec4 wp = modelMatrix * vec4(position, 1.0);
            vNormal = normalize(mat3(modelMatrix) * normal); vView = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp; }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uOcean; uniform vec3 uRim; varying vec3 vNormal; varying vec3 vView;
          void main() { float f = pow(1.0 - clamp(dot(vNormal, vView), 0.0, 1.0), 3.0);
            #ifdef LIGHT
              // Bright globe: tint toward the rim color so its edge reads.
              gl_FragColor = vec4(mix(uOcean, uRim, f * 0.55), 1.0);
            #else
              gl_FragColor = vec4(uOcean + uRim * f * 0.3, 1.0);
            #endif
          }`,
      }),
    ),
  );

  // Land as a field of dots; dots near the edge of the globe fade out.
  const n = landDots.length / 2;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const v = latLonToVec3(landDots[i * 2], landDots[i * 2 + 1], 1.0015);
    pos.set([v.x, v.y, v.z], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dots = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(look.land) }, uSize: { value: 2.6 * pixelScale } },
      vertexShader: /* glsl */ `
        uniform float uSize; varying float vFacing;
        void main() { vec4 wp = modelMatrix * vec4(position, 1.0);
          vFacing = dot(normalize(wp.xyz), normalize(cameraPosition - wp.xyz));
          vec4 mv = viewMatrix * wp;
          gl_PointSize = uSize * (3.0 / -mv.z);
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; varying float vFacing;
        void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard;
          float a = smoothstep(0.5, 0.15, d) * smoothstep(0.0, 0.45, vFacing);
          gl_FragColor = vec4(uColor * (0.55 + 0.45 * vFacing), a); }`,
      transparent: true,
      depthWrite: false,
    }),
  );
  group.add(dots);
  if (look.grid) group.add(graticule(look.grid, look.theme === 'light' ? 0.9 : 0.55));
  group.add(atmosphere(look.atmosphere, 1.18, 4.0, 0.9, look.theme === 'light'));
  addStars(group, look, 2500, 7, pixelScale);
  return { group, update() {} };
}

// Value noise + fractal sum, used for procedural clouds.
const NOISE_GLSL = /* glsl */ `
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 6; i++) { v += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; } return v; }
`;

// The swirls of the clouds never change, only the detail in them drifts. They
// are the heavy part (three quarters of the work), so they are drawn once,
// onto the inside of a cube, and looked up from then on.
function bakeSwirls(renderer) {
  const target = new THREE.WebGLCubeRenderTarget(1024, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const scene = new THREE.Scene();
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(1, 96, 96),
    new THREE.ShaderMaterial({
      vertexShader: 'varying vec3 vPos; void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `${NOISE_GLSL}
        varying vec3 vPos;
        void main() {
          vec3 p = normalize(vPos);
          // Stretch along latitude so clouds form bands, then warp for swirls.
          vec3 q = vec3(p.x * 2.6, p.y * 4.5, p.z * 2.6);
          gl_FragColor = vec4(fbm(q + 3.1), fbm(q + 7.4), fbm(q + 1.7), 1.0);
        }`,
      side: THREE.BackSide,
      toneMapped: false,
    }),
  );
  scene.add(ball);
  new THREE.CubeCamera(0.1, 2, target).update(renderer, scene);
  ball.geometry.dispose();
  ball.material.dispose();
  return target;
}

// Imagery is public domain: NASA Blue Marble for daytime, NASA Black Marble
// for city lights, Natural Earth for terrain. Clouds and stars are generated.
// look.sun: 'side' (part day, part night), 'full' (all daylight) or 'none'
// (all night, city lights only). look.clouds: true or false.
export async function buildRealisticGlobe(look, assetBase, pixelScale, renderer) {
  const full = look.sun === 'full';
  // Full daylight never shows the night side, so skip that download.
  const [day, night] = await Promise.all([
    load(`${assetBase}/${look.image || 'earth-blue-marble.jpg'}`),
    full ? null : load(`${assetBase}/earth-night.jpg`),
  ]);
  const group = new THREE.Group();
  const sun = { value: new THREE.Vector3(1, 0.3, 0.5).normalize() };

  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(1, 192, 192),
    new THREE.ShaderMaterial({
      defines: { ...(full ? { FULL_DAY: 1 } : {}), ...(look.sun === 'none' ? { ALL_NIGHT: 1 } : {}), ...(look.image ? { MAP: 1 } : {}) },
      uniforms: { uDay: { value: day }, uNight: { value: night }, uSun: sun, uAtmo: { value: new THREE.Color(look.atmosphere) } },
      vertexShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;
        void main() { vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0);
          vNormal = normalize(mat3(modelMatrix) * normal); vView = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uDay, uNight; uniform vec3 uSun, uAtmo;
        varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;
        // Water is where blue clearly dominates. Compared as a ratio, on a
        // softened copy of the image, so dark deep sea counts evenly and
        // the photo's compression blocks do not show in the sun glint.
        float waterAt(vec2 uv) {
          vec3 d = texture2D(uDay, uv, 3.0).rgb;
          return smoothstep(1.05, 1.6, d.b / (max(d.r, d.g) + 0.002));
        }
        void main() {
          // From close by the sun's glint would be a grey patch over the whole sea.
          float glint = smoothstep(0.55, 1.2, length(cameraPosition) - 1.0);
          vec3 n = normalize(vNormal);
          #ifdef FULL_DAY
            // Even daylight: bright all over, a little softer at the edge.
            vec3 c = texture2D(uDay, vUv).rgb;
            float face = clamp(dot(n, vView), 0.0, 1.0);
            #ifndef MAP
              c = pow(c, vec3(0.8)) * 1.18;
              float sea = waterAt(vUv);
              c += vec3(1.0, 0.95, 0.85) * pow(max(dot(n, normalize(uSun + vView)), 0.0), 60.0) * sea * 0.16 * glint;
            #endif
            c *= 0.62 + 0.38 * smoothstep(0.0, 0.75, max(dot(n, uSun), 0.0));
            gl_FragColor = vec4(c + uAtmo * pow(1.0 - face, 2.5) * 0.7, 1.0);
            return;
          #endif
          float light = dot(n, uSun);
          float dayMix = smoothstep(-0.18, 0.3, light);
          #ifdef ALL_NIGHT
            dayMix = 0.0;
          #endif
          vec3 dayCol = texture2D(uDay, vUv).rgb;
          vec3 lit = dayCol * (0.06 + 0.95 * pow(max(light, 0.0), 0.8));
          // Keep only the city lights from the night image, in a warm sodium
          // tint. The image is dark and bluish: cities are its only red parts.
          float city = smoothstep(0.015, 0.16, texture2D(uNight, vUv).r);
          vec3 nightCol = vec3(1.0, 0.72, 0.38) * city * 1.7 + dayCol * 0.015;
          #ifdef ALL_NIGHT
            // Moonlight, so coastlines still read between the cities.
            nightCol += dot(dayCol, vec3(0.333)) * vec3(0.10, 0.17, 0.34);
          #endif
          vec3 col = mix(nightCol, lit, dayMix);
          // Sun glint on oceans.
          float water = waterAt(vUv);
          vec3 h = normalize(uSun + vView);
          col += vec3(1.0, 0.92, 0.8) * pow(max(dot(n, h), 0.0), 90.0) * water * 0.28 * dayMix * glint;
          // Atmospheric haze toward the edge on the lit side.
          float rim = pow(1.0 - clamp(dot(n, vView), 0.0, 1.0), 2.5);
          col += uAtmo * rim * (0.15 + 0.6 * dayMix);
          gl_FragColor = vec4(col, 1.0);
        }`,
    }),
  );
  group.add(earth);

  const swirls = look.clouds ? bakeSwirls(renderer) : null;
  const cloudUniforms = { uSun: sun, uTime: { value: 0 }, uNear: { value: 0 }, uSwirls: { value: swirls?.texture } };
  const cloudMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.006, 160, 160),
    new THREE.ShaderMaterial({
      defines: full ? { FULL_DAY: 1 } : {},
      uniforms: cloudUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vPos; varying vec3 vNormal;
        void main() { vPos = position; vNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`,
      fragmentShader: NOISE_GLSL + /* glsl */ `
        uniform vec3 uSun; uniform float uTime, uNear; uniform samplerCube uSwirls; varying vec3 vPos; varying vec3 vNormal;
        void main() {
          vec3 p = normalize(vPos);
          vec3 q = vec3(p.x * 2.6, p.y * 4.5, p.z * 2.6);
          vec3 warp = textureCube(uSwirls, p).rgb;
          float c = fbm(q * 1.4 + warp * 1.6 + uTime * 0.01);
          // From close by, one cloud would be a grey haze over everything: there it
          // breaks up into small ones.
          if (uNear > 0.0) c += uNear * (fbm(q * 11.0 + warp * 3.0) - 0.56) * 0.75;
          float cover = smoothstep(0.52, 0.78, c) * (0.85 - 0.25 * uNear);
          float l = smoothstep(-0.15, 0.35, dot(normalize(vNormal), uSun));
          #ifdef FULL_DAY
            l = max(l, 0.75);
          #endif
          gl_FragColor = vec4(vec3(1.0) * (0.04 + 0.96 * l), cover * (0.2 + 0.8 * l));
        }`,
      transparent: true,
      depthWrite: false,
    }),
  );
  if (look.clouds) group.add(cloudMesh);
  group.add(atmosphere(look.atmosphere, 1.1, 4.5, 1.1, look.theme === 'light'));
  addStars(group, look, 4000, 11, pixelScale);

  return {
    group,
    dispose: () => swirls?.dispose(),
    // Keep the sun at a fixed angle to the camera so the frame always shows
    // a lit side and a sliver of night with city lights.
    update(t, camera) {
      const c = camera.position.clone().normalize();
      const side = new THREE.Vector3(0, 1, 0).cross(c).normalize();
      // Full daylight: the sun sits behind the camera, off to one side.
      const front = full ? 1.6 : 0.12;
      sun.value.copy(c.multiplyScalar(front).add(side.multiplyScalar(-1)).add(new THREE.Vector3(0, 0.2, 0)).normalize());
      cloudMesh.rotation.y = t * 0.004;
      cloudUniforms.uTime.value = t;
      cloudUniforms.uNear.value = Math.min(1, Math.max(0, (1.05 - (camera.position.length() - 1)) / 0.45));
    },
  };
}
