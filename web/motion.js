// Movement shared by the whole interface. Everything here stands still for
// people who asked their device for less motion.
const still = matchMedia('(prefers-reduced-motion: reduce)');
export const calm = () => still.matches;
export const SPRING = 'cubic-bezier(.3,1.45,.45,1)'; // goes a little past, then settles
export const GLIDE = 'cubic-bezier(.22,.9,.24,1)';

export function animate(el, frames, options) {
  return calm() ? null : el.animate(frames, { duration: 300, easing: GLIDE, ...options });
}

// A highlight that slides to whichever button in the box is chosen (class
// "on"), instead of jumping there.
export function slidingThumb(box) {
  const thumb = document.createElement('span');
  thumb.className = 'thumb';
  thumb.setAttribute('aria-hidden', 'true');
  box.prepend(thumb);
  box.classList.add('slides');
  let placed = false;
  const place = () => {
    const on = box.querySelector('button.on');
    if (!on || !on.offsetWidth) { // nothing chosen, or not on screen
      thumb.style.opacity = 0;
      placed = false;
      return;
    }
    // The first time it is simply there.
    thumb.style.transition = placed ? '' : 'none';
    Object.assign(thumb.style, { opacity: 1, width: `${on.offsetWidth}px`, height: `${on.offsetHeight}px`, transform: `translate(${on.offsetLeft}px, ${on.offsetTop}px)` });
    if (!placed) void thumb.offsetWidth;
    placed = true;
  };
  new ResizeObserver(place).observe(box);
  new MutationObserver(place).observe(box, { subtree: true, attributes: true, attributeFilter: ['class'] });
}

// Lets a panel be pulled down by its top edge. A quick flick is enough.
export function pullDown(handle, panel, { when = () => true, close }) {
  handle.addEventListener('pointerdown', (e) => {
    if (!when() || e.target.closest('button')) return;
    handle.setPointerCapture(e.pointerId);
    const start = e.clientY;
    let by = 0;
    let speed = 0;
    let last = { y: start, t: e.timeStamp };
    panel.classList.add('dragging');
    const moved = (ev) => {
      by = Math.max(0, ev.clientY - start);
      const dt = ev.timeStamp - last.t;
      if (dt > 0) speed = (ev.clientY - last.y) / dt;
      last = { y: ev.clientY, t: ev.timeStamp };
      panel.style.transform = `translateY(${by}px)`;
    };
    const end = (ev) => {
      handle.removeEventListener('pointermove', moved);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      panel.classList.remove('dragging');
      panel.style.transform = '';
      if (ev.type === 'pointerup' && (by > panel.offsetHeight * 0.33 || (by > 12 && speed > 0.45))) close(by);
      else if (by) animate(panel, [{ transform: `translateY(${by}px)` }, { transform: 'none' }]);
    };
    handle.addEventListener('pointermove', moved);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  });
}

// Changes the whole page at once, spreading out from where it was tapped.
export function reveal(change, from) {
  if (calm() || !document.startViewTransition) return change();
  const r = from.getBoundingClientRect();
  const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const t = document.startViewTransition(change);
  t.ready.then(() => document.documentElement.animate(
    { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] },
    { duration: 520, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' },
  )).catch(() => {}); // a second tap replaces the first: fine
  return undefined;
}

// A check mark that draws itself.
export function checkMark() {
  const t = document.createElement('template');
  t.innerHTML = '<svg class="check" viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="m5 12.500 4.600 4.600L19 7.500"/></svg>';
  return t.content.firstChild;
}

// The "Size" picture: a phone turns into a wide screen with a play button, and
// back. Its sides move while the line keeps its width, as a real shape would.
let shifting = 0;
export function shapeShift(svg) {
  if (calm()) return;
  const rect = svg.querySelector('rect');
  const TALL = [7, 3.5, 10, 17, 2.5];
  const WIDE = [2.5, 6.25, 19, 11.5, 3];
  const id = ++shifting;
  const start = performance.now();
  const smooth = (x) => { const u = Math.min(1, Math.max(0, x)); return u * u * u * (u * (6 * u - 15) + 10); };
  const frame = (now) => {
    if (id !== shifting) return;
    const t = now - start;
    const k = smooth(t / 380) - smooth((t - 780) / 380);
    ['x', 'y', 'width', 'height', 'rx'].forEach((a, i) => rect.setAttribute(a, TALL[i] + (WIDE[i] - TALL[i]) * k));
    svg.querySelector('.bar').style.opacity = Math.max(0, 1 - 3 * k);
    svg.querySelector('.play').style.opacity = Math.max(0, 3 * k - 2);
    if (t < 1200) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
