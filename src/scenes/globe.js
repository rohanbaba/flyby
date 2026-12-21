// Builds the two kinds of globe: a stylized dotted globe and a realistic
// Earth with day/night lighting, city lights and clouds.
import * as THREE from 'three';
import { latLonToVec3 } from './geo.js';

const loader = new THREE.TextureLoader();
const load = (url, srgb = true) =>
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

function atmosphere(color, scale, power, intensity) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(scale, 96, 96),
    new THREE.ShaderMaterial({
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
          gl_FragColor = vec4(uColor * g, g);
        }`,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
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

export function buildDotGlobe(look, landDots, pixelScale) {
  const group = new THREE.Group();

  // Dark ocean sphere with a soft lit rim.
  group.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(1, 128, 128),
      new THREE.ShaderMaterial({
        uniforms: { uOcean: { value: new THREE.Color(look.ocean) }, uRim: { value: new THREE.Color(look.rim) } },
        vertexShader: /* glsl */ `
          varying vec3 vNormal; varying vec3 vView;
          void main() { vec4 wp = modelMatrix * vec4(position, 1.0);
            vNormal = normalize(mat3(modelMatrix) * normal); vView = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp; }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uOcean; uniform vec3 uRim; varying vec3 vNormal; varying vec3 vView;
          void main() { float f = pow(1.0 - max(dot(vNormal, vView), 0.0), 3.0);
            gl_FragColor = vec4(uOcean + uRim * f * 0.3, 1.0); }`,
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
  group.add(atmosphere(look.atmosphere, 1.18, 4.0, 0.9));
  const stars = starfield(2500);
  stars.material.uniforms.uScale.value = pixelScale;
  group.add(stars);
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

// Only NASA imagery is used (public domain): Blue Marble for daytime and
// Black Marble for city lights. Oceans, clouds and stars are generated.
export async function buildRealisticGlobe(look, assetBase, pixelScale) {
  const [day, night] = await Promise.all([
    load(`${assetBase}/earth-blue-marble.jpg`),
    load(`${assetBase}/earth-night.jpg`),
  ]);
  const group = new THREE.Group();
  const sun = { value: new THREE.Vector3(1, 0.3, 0.5).normalize() };

  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(1, 192, 192),
    new THREE.ShaderMaterial({
      uniforms: { uDay: { value: day }, uNight: { value: night }, uSun: sun, uAtmo: { value: new THREE.Color(look.atmosphere) } },
      vertexShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;
        void main() { vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0);
          vNormal = normalize(mat3(modelMatrix) * normal); vView = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uDay, uNight; uniform vec3 uSun, uAtmo;
        varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;
        void main() {
          vec3 n = normalize(vNormal);
          float light = dot(n, uSun);
          float dayMix = smoothstep(-0.18, 0.3, light);
          vec3 dayCol = texture2D(uDay, vUv).rgb;
          vec3 lit = dayCol * (0.06 + 0.95 * pow(max(light, 0.0), 0.8));
          // Keep only the city lights from the night image, in a warm sodium tint.
          float lum = dot(texture2D(uNight, vUv).rgb, vec3(0.299, 0.587, 0.114));
          vec3 nightCol = vec3(1.0, 0.72, 0.38) * smoothstep(0.24, 0.8, lum) * 2.0 + dayCol * 0.015;
          vec3 col = mix(nightCol, lit, dayMix);
          // Sun glint on oceans (water = where blue clearly dominates).
          float water = smoothstep(0.01, 0.06, dayCol.b - max(dayCol.r, dayCol.g));
          vec3 h = normalize(uSun + vView);
          col += vec3(1.0, 0.92, 0.8) * pow(max(dot(n, h), 0.0), 60.0) * water * 0.6 * dayMix;
          // Atmospheric haze toward the edge on the lit side.
          float rim = pow(1.0 - max(dot(n, vView), 0.0), 2.5);
          col += uAtmo * rim * (0.15 + 0.6 * dayMix);
          gl_FragColor = vec4(col, 1.0);
        }`,
    }),
  );
  group.add(earth);

  const cloudUniforms = { uSun: sun, uTime: { value: 0 } };
  const cloudMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.006, 160, 160),
    new THREE.ShaderMaterial({
      uniforms: cloudUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vPos; varying vec3 vNormal;
        void main() { vPos = position; vNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`,
      fragmentShader: NOISE_GLSL + /* glsl */ `
        uniform vec3 uSun; uniform float uTime; varying vec3 vPos; varying vec3 vNormal;
        void main() {
          vec3 p = normalize(vPos);
          // Stretch along latitude so clouds form bands, then warp for swirls.
          vec3 q = vec3(p.x * 2.6, p.y * 4.5, p.z * 2.6);
          vec3 warp = vec3(fbm(q + 3.1), fbm(q + 7.4), fbm(q + 1.7));
          float c = fbm(q * 1.4 + warp * 1.6 + uTime * 0.01);
          float cover = smoothstep(0.52, 0.78, c) * 0.85;
          float l = smoothstep(-0.15, 0.35, dot(normalize(vNormal), uSun));
          gl_FragColor = vec4(vec3(1.0) * (0.04 + 0.96 * l), cover * (0.2 + 0.8 * l));
        }`,
      transparent: true,
      depthWrite: false,
    }),
  );
  group.add(cloudMesh);
  group.add(atmosphere(look.atmosphere, 1.1, 4.5, 1.1));
  const stars = starfield(4000, 11);
  stars.material.uniforms.uScale.value = pixelScale;
  group.add(stars);

  return {
    group,
    // Keep the sun at a fixed angle to the camera so the frame always shows
    // a lit side and a sliver of night with city lights.
    update(t, camera) {
      const c = camera.position.clone().normalize();
      const side = new THREE.Vector3(0, 1, 0).cross(c).normalize();
      sun.value.copy(c.multiplyScalar(0.12).add(side.multiplyScalar(-1)).add(new THREE.Vector3(0, 0.2, 0)).normalize());
      cloudMesh.rotation.y = t * 0.004;
      cloudUniforms.uTime.value = t;
    },
  };
}
