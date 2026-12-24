// The ring of light around the video while it is being made. The light comes out
// of the Create button, runs to the edge of the video and draws the ring from
// there, always at the head of the line, so it never goes out on the way. Closed,
// it flares up and the video is there. Canceled, it runs back.
import { GLIDE, animate, calm } from './motion.js';
import { $ } from './state.js';

const DOT = 16; // px, the light on its way
let from = null; // where the button was, and what it said

const wait = (ms) => new Promise((r) => setTimeout(r, calm() ? 0 : ms));
// Until the screen really shows the last change (or soon, if nobody is looking).
const shown = () => Promise.race([
  new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  new Promise((r) => setTimeout(r, 120)),
]);
const over = (animation) => animation?.finished.catch(() => {});

// Lays the ring exactly on the video's edge. It starts at the middle of the
// lower side, right above the button.
function place() {
  const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = $('frame');
  Object.assign($('ring').style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  const r = Math.min(parseFloat(getComputedStyle($('frame')).borderTopLeftRadius) || 0, w / 2, h / 2);
  const c = (dx, dy) => `a${r} ${r} 0 0 1 ${dx} ${dy}`;
  const d = `M${w / 2} ${h}H${r}${c(-r, -r)}V${r}${c(r, -r)}H${w - r}${c(r, r)}V${h - r}${c(-r, r)}Z`;
  for (const p of $('ring').querySelectorAll('.line path')) p.setAttribute('d', d);
}

// The button shrinks to a point of light that flies to the ring's start, or the
// other way around.
function fly(back) {
  const light = $('light');
  const box = $('frame').getBoundingClientRect();
  const { rect, label } = from;
  Object.assign(light.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
  light.firstChild.textContent = label;
  light.hidden = false;
  const small = `inset(${(rect.height - DOT) / 2}px ${(rect.width - DOT) / 2}px round ${DOT}px)`;
  const by = `translate(${box.left + box.width / 2 - rect.left - rect.width / 2}px, ${box.bottom - rect.top - rect.height / 2}px)`;
  const options = { duration: back ? 420 : 560, easing: 'linear', direction: back ? 'reverse' : 'normal', fill: 'both' };
  animate(light.firstChild, [{ opacity: 1 }, { opacity: 0, offset: 0.2 }, { opacity: 0 }], options);
  return over(animate(light, [
    { clipPath: 'inset(0 round 14px)', transform: 'none', easing: 'cubic-bezier(.6,0,.3,1)' },
    { clipPath: small, transform: 'none', offset: 0.55, easing: 'cubic-bezier(.5,0,.6,1)' },
    { clipPath: small, transform: by },
  ], options));
}

export async function lightRing(button, rect) {
  from = { rect, label: button.textContent };
  const ring = $('ring');
  place();
  ring.className = 'ring';
  ring.hidden = false;
  ring.style.setProperty('--p', 0);
  ring.removeAttribute('aria-valuenow');
  $('progressText').textContent = '';
  $('progressLeft').textContent = 'Getting ready…';
  animate(ring, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 220, fill: 'backwards', easing: 'ease' });
  await fly(false);
  // Both lights are on the same spot for a moment: getting ready keeps the
  // phone busy, and a gap here would last until it is done.
  ring.classList.add('waiting'); // the light rests at the start and breathes
  await shown();
  $('light').hidden = true;
  await shown();
}

export function fillRing(p, seconds) {
  const ring = $('ring');
  if (ring.classList.contains('waiting')) {
    ring.classList.replace('waiting', 'filling');
    animate($('progressText'), [{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'none' }], { duration: 420 });
  }
  ring.style.setProperty('--p', p);
  ring.setAttribute('aria-valuenow', Math.round(p * 100));
  $('progressText').textContent = `${Math.round(p * 100)}%`;
  $('progressLeft').textContent = p < 0.02 ? '' : `${Math.ceil(seconds)} s left`; // the first guess is far off
}

// The ring closes and lets the video go.
export async function closeRing() {
  const ring = $('ring');
  fillRing(1, 0);
  $('progressLeft').textContent = '';
  await wait(200); // the last stretch of the line
  ring.classList.add('closed');
  await wait(520);
  await over(animate(ring, [{ opacity: 1 }, { opacity: 0 }], { duration: 380, easing: 'ease', fill: 'forwards' }));
  hide();
}

// Canceled: the light runs back into the button.
export async function dropRing() {
  const ring = $('ring');
  const drawn = ring.classList.contains('filling');
  ring.classList.add('dropping');
  ring.style.setProperty('--p', 0);
  animate($('progress'), [{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease', fill: 'forwards' });
  if (drawn) await wait(380);
  animate(ring, [{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: 'ease', fill: 'forwards' });
  const back = fly(true); // from where the ring's own light is now
  ring.classList.add('left');
  await back;
  hide();
}

function hide() {
  for (const el of [$('ring'), $('light'), $('progress')]) {
    el.hidden = true;
    for (const a of el.getAnimations({ subtree: true })) a.cancel();
  }
}

export const setupRing = () => new ResizeObserver(() => $('ring').hidden || place()).observe($('frame'));
