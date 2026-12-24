// Tap the logo: a plane takes off from it, loops once and leaves over the top
// corner. Plane and trail are drawn together from one position, so they can't
// drift apart.
import { MARKERS } from '../src/scenes/markers.js';
import { SPRING, animate, calm } from './motion.js';

const TIME = 2500; // ms
const SIZE = 46; // the plane, in pixels
const POINTS = 320;
let flying = false;

// Evenly spaced points along the way, each with its direction.
function route(d) {
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', d);
  const length = path.getTotalLength();
  const at = Array.from({ length: POINTS + 1 }, (_, i) => path.getPointAtLength((length * i) / POINTS));
  return { length, at };
}

export function flyover(from) {
  animate(from, [{ transform: 'none' }, { transform: 'rotate(-7deg) scale(.92)' }, { transform: 'none' }], { duration: 620, easing: SPRING });
  if (flying || calm()) return;
  flying = true;
  const r = from.getBoundingClientRect();
  const [w, h] = [innerWidth, innerHeight];
  const [x, y] = [r.left + r.height / 2, r.top + r.height / 2];
  const k = Math.min(w, h * 0.6) * 0.2; // the size of the loop
  const [cx, cy] = [w * 0.52, h * 0.42];
  // Down and across, once around, then up and away. Every part leaves in the
  // direction the last one arrived in.
  const c = k * 0.5523; // makes a quarter circle
  const { length, at } = route(`M${x} ${y} C${x + w * 0.02} ${cy} ${cx - k * 1.6} ${cy + k} ${cx} ${cy + k} c${c} 0 ${k} ${c - k} ${k} ${-k} s${c - k} ${-k} ${-k} ${-k} s${-k} ${k - c} ${-k} ${k} s${k - c} ${k} ${k} ${k} C${cx + k * 1.9} ${cy + k} ${w * 0.96} ${cy - k} ${w + 70} ${-70}`);
  const canvas = document.createElement('canvas');
  canvas.className = 'sky';
  canvas.setAttribute('aria-hidden', 'true');
  const scale = Math.min(3, devicePixelRatio || 1);
  canvas.width = w * scale;
  canvas.height = h * scale;
  document.body.append(canvas);
  const g = canvas.getContext('2d');
  const color = getComputedStyle(document.documentElement).getPropertyValue('--btn').trim();
  const shapes = MARKERS.plane.map(([, d, both]) => [new Path2D(d), both]);
  const tail = 0.34 * POINTS;
  const behind = (SIZE * 0.3 * POINTS) / length; // the trail starts under the plane

  const start = performance.now();
  const frame = (now) => {
    const t = Math.min(1, (now - start) / TIME);
    const go = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
    const head = (0.35 * t + 0.65 * go) * POINTS;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.clearRect(0, 0, w, h);
    const spot = (i) => {
      const a = at[Math.min(POINTS - 1, Math.floor(i))];
      const b = at[Math.min(POINTS, Math.floor(i) + 1)];
      const f = Math.min(1, i - Math.floor(i));
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, turn: Math.atan2(b.y - a.y, b.x - a.x) };
    };
    // One shape that runs from a point at its end to full width at the plane.
    const first = Math.max(0, head - tail);
    const last = head - behind;
    if (last > first) {
      const sides = [[], []];
      for (let n = 0; n <= 90; n++) {
        const i = first + ((last - first) * n) / 90;
        const p = spot(i);
        const wide = 3.2 * Math.min(1, (i - first) / (0.8 * tail)) ** 0.8;
        const [nx, ny] = [-Math.sin(p.turn) * wide, Math.cos(p.turn) * wide];
        sides[0].push([p.x + nx, p.y + ny]);
        sides[1].unshift([p.x - nx, p.y - ny]);
      }
      g.beginPath();
      sides.flat().forEach(([px, py]) => g.lineTo(px, py));
      g.closePath();
      g.globalAlpha = 0.92;
      g.fillStyle = color;
      g.shadowColor = color;
      g.shadowBlur = 10 * scale;
      g.fill();
      g.shadowBlur = 0;
    }
    const me = spot(head);
    const size = (SIZE / 100) * (0.35 + 0.65 * Math.min(1, t / 0.18));
    g.globalAlpha = Math.min(1, t / 0.06);
    g.translate(me.x, me.y);
    g.rotate(me.turn + Math.PI / 2);
    g.scale(size, size);
    g.translate(-50, -50);
    g.fillStyle = '#fff';
    g.strokeStyle = 'rgba(4,30,40,.85)';
    g.lineWidth = 5;
    g.lineJoin = 'round';
    for (const paint of ['stroke', 'fill']) {
      for (const [shape, both] of shapes) {
        g[paint](shape);
        if (!both) continue;
        g.save();
        g.transform(-1, 0, 0, 1, 100, 0);
        g[paint](shape);
        g.restore();
      }
    }
    if (t < 1) requestAnimationFrame(frame);
    else {
      canvas.remove();
      flying = false;
    }
  };
  requestAnimationFrame(frame);
}
