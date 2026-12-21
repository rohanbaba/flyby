// What travels along each route. Shapes are drawn top-down, nose pointing
// up, in a 100x100 box. Each part takes the look's 'head' or 'accent' color.
import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';

export const MARKERS = {
  dot: null, // just the glowing comet head
  plane: [
    ['head', 'M50 3 C54 3 56.5 9 56.5 17 L56.5 37 L95 58 L95 66 L56.5 55 L56.5 79 L69 88 L69 94 L50 89 L31 94 L31 88 L43.5 79 L43.5 55 L5 66 L5 58 L43.5 37 L43.5 17 C43.5 9 46 3 50 3 Z'],
  ],
  rocket: [
    ['accent', 'M38 80 L62 80 L56 98 L50 92 L44 98 Z'],
    ['head', 'M50 2 C63 14 67 30 67 50 L67 70 L79 82 L79 92 L65 86 L35 86 L21 92 L21 82 L33 70 L33 50 C33 30 37 14 50 2 Z'],
  ],
  paper: [
    ['head', 'M50 2 L88 96 L50 80 L12 96 Z'],
    ['accent', 'M50 2 L52 80 L50 80 L48 80 Z'],
  ],
  bird: [
    ['head', 'M54 34 C62 26 72 18 84 20 C90 21 94 26 98 34 C90 31 84 32 78 36 C70 40 62 44 54 48 Z', 'mirror'],
    ['head', 'M50 10 C54 10 56 15 56 22 L56 70 L65 85 L50 80 L35 85 L44 70 L44 22 C44 15 46 10 50 10 Z'],
  ],
  // A generic caped flying hero (fist forward, cape flowing behind).
  hero: [
    ['accent', 'M37 34 L63 34 L78 96 L50 88 L22 96 Z'],
    ['head', 'M46 2 L54 2 L54 22 L46 22 Z'],
    ['head', 'M57 29 A7 7 0 1 1 43 29 A7 7 0 1 1 57 29 Z'],
    ['head', 'M40 36 L60 36 L60 62 L57 88 L51 88 L50 64 L49 88 L43 88 L40 62 Z'],
  ],
};

export function buildMarker(name, look) {
  const def = MARKERS[name];
  if (!def) return null;
  const group = new THREE.Group();
  const loader = new SVGLoader();
  def.forEach(([colorKey, d, mirror], i) => {
    const data = loader.parse(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="${d}"/></svg>`);
    const shapes = data.paths.flatMap((p) => SVGLoader.createShapes(p));
    const geo = new THREE.ShapeGeometry(shapes, 8);
    // Center on the box, flip SVG's downward y, and scale to unit size.
    geo.translate(-50, -50, 0);
    geo.scale(0.01, -0.01, 0.01);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorKey === 'head' ? look.head : look.accent),
      side: THREE.DoubleSide,
      // Drawn in list order, on top of the scene behind it.
      depthTest: false,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = i;
    group.add(mesh);
    // 'mirror' parts are drawn once and reflected for the other side.
    if (mirror) {
      const copy = new THREE.Mesh(geo, mat);
      copy.scale.x = -1;
      copy.renderOrder = i;
      group.add(copy);
    }
  });
  return group;
}

const m = new THREE.Matrix4();
const right = new THREE.Vector3();
// Lay the marker flat over the Earth below it, nose along the route.
export function orientMarker(marker, position, tangent, size) {
  const up = position.clone().normalize();
  const fwd = tangent.clone().sub(up.clone().multiplyScalar(tangent.dot(up))).normalize();
  right.crossVectors(fwd, up).normalize();
  m.makeBasis(right, fwd, up);
  marker.quaternion.setFromRotationMatrix(m);
  marker.position.copy(position);
  marker.scale.setScalar(size);
}
