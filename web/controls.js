// The options: look, colors, motion, text and size.
import { COLOR_PARTS, LOOKS, PALETTE_LABELS, contrast, currentColors, resolveLook } from '../src/scenes/looks.js';
import { DEFAULT_SHOW, SHOW_LABELS } from '../src/scenes/options.js';
import { canLast } from '../src/scenes/timeline.js';
import { MARKERS } from '../src/scenes/markers.js';
import { ask } from './dialog.js';
import { nameButton } from './export.js';
import { animate, calm, slidingThumb } from './motion.js';
import { PAID, createPlan } from './plan.js';
import * as platform from './platform.js';
import { hooks, mmss, rebuild, showSize, toEnding } from './preview.js';
import { $, state } from './state.js';
import * as store from './store.js';

export const plan = createPlan(PAID, platform.store);

const GROUPS = ['look', 'color', 'theme', 'marker', 'format', 'camera', 'speed', 'length', 'fileSize'];

// Marks the options that need a paid plan.
function showLocks() {
  for (const id of GROUPS) {
    for (const b of $(id).querySelectorAll('button')) b.classList.toggle('locked', !plan.allowed(`${id}:${b.dataset.v}`));
  }
}

// Marks the chosen button, for the eye and for screen readers.
function choose(id, value) {
  for (const b of $(id).querySelectorAll('button')) {
    b.classList.toggle('on', b.dataset.v === value);
    b.setAttribute('aria-pressed', b.dataset.v === value);
  }
}

const TURN = 640; // ms: building the scene waits until a color has finished its turn

// Shows what is in charge, speed or length. Lengths these flights can't have
// are switched off.
let flightCount = 0;
function showPace() {
  const exact = state.length && canLast(flightCount, +state.length);
  $('length').querySelectorAll('button').forEach((b) => (b.disabled = !!b.dataset.v && !canLast(flightCount, +b.dataset.v)));
  choose('length', exact ? state.length : '');
  choose('speed', exact ? null : state.speed);
}
export function fitLength(count, seconds) {
  flightCount = count;
  showPace();
  if (seconds) $('lengthNow').textContent = mmss(seconds);
}

function segmented(id, key) {
  choose(id, state[key]);
  $(id).addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (!plan.allowed(`${key}:${b.dataset.v}`)) {
      ask('This one is part of Flyby Plus.', { yes: 'Unlock', no: 'Not now' }).then((yes) => yes && plan.buy());
      return;
    }
    state[key] = b.dataset.v;
    choose(id, state[key]);
    // A length decides the speed, and a speed the length: the last one counts.
    if (key === 'speed') state.length = '';
    if (key === 'speed' || key === 'length') showPace();
    // Every look starts in its own colors; a preset replaces hand-made changes.
    if (key === 'look') state.color = '';
    if (key === 'look' || key === 'color') state.colors = {};
    // The background color decides dark or light, so choosing one clears it.
    if (key === 'theme') delete state.colors.background;
    if (['look', 'color', 'theme'].includes(key)) showColors();
    if (key === 'format') nameButton();
    if (key === 'fileSize') {
      hooks.changed();
      if (state.ready) showSize();
    } else rebuild(key === 'color' && !calm() ? TURN : 120);
  });
}

// A small picture of what flies along the route, from the same shapes.
function flyer(name) {
  const shape = ([part, d]) => `<path class="${part}" d="${d}"/>`;
  const parts = (MARKERS[name] || []).map((p) => shape(p) + (p[2] ? `<g transform="matrix(-1 0 0 1 100 0)">${shape(p)}</g>` : '')).join('');
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${parts || '<circle class="halo" cx="50" cy="50" r="34"/><circle class="head" cx="50" cy="50" r="15"/>'}</svg>`;
}

// A button that opens the part below it.
export function folding(button, part) {
  button.addEventListener('click', () => {
    part.hidden = !part.hidden;
    button.setAttribute('aria-expanded', !part.hidden);
    if (part.hidden) return;
    animate(part, [{ opacity: 0, transform: 'translateY(-10px)' }, { opacity: 1, transform: 'none' }]);
    part.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
}

// One picture card per look, grouped by kind.
function buildLooks() {
  const groups = [...new Set(Object.values(LOOKS).map((l) => l.group))];
  $('look').innerHTML = groups.map((g) => `<h3>${g}</h3><div class="cards">${Object.entries(LOOKS).filter(([, l]) => l.group === g)
    .map(([k, l]) => `<button data-v="${k}" title="${l.about}" class="${k === state.look ? 'on' : ''}"><img src="thumbs/${k}.jpg" alt="" width="200" height="200">${l.label}</button>`).join('')}</div>`).join('');
  $('color').innerHTML = [['', 'Default'], ...Object.entries(PALETTE_LABELS)]
    .map(([k, label]) => `<button data-v="${k}"><i></i>${label}</button>`).join('');
  $('marker').querySelectorAll('button').forEach((b) => b.insertAdjacentHTML('afterbegin', flyer(b.dataset.v)));
  $('parts').innerHTML = Object.entries(COLOR_PARTS)
    .map(([k, p]) => `<label data-part="${k}"><input type="color" data-k="${k}">${p.label}</label>`).join('');
  $('parts').addEventListener('input', (e) => {
    const k = e.target.dataset.k;
    if (!k) return;
    state.colors = { ...state.colors, [k]: e.target.value };
    if (k === 'background') {
      // Text flips between white and dark to stay readable.
      state.theme = resolveLook(state.look, state.theme, state.color, state.colors).theme;
      choose('theme', state.theme);
    }
    showColors();
    rebuild(300); // wait for a pause while dragging in the color picker
  });
  $('resetColors').addEventListener('click', () => {
    state.colors = {};
    showColors();
    rebuild();
  });
}

// Shows the presets as they would look on this globe, and the colors in use.
function showColors() {
  const { look, theme, color, colors } = state;
  $('color').querySelectorAll('button').forEach((b) => {
    const c = currentColors(look, theme, b.dataset.v);
    b.style.setProperty('--a', c.route);
    b.style.setProperty('--b', c.routeEnd);
    b.style.setProperty('--c', c.land || c.glow);
  });
  choose('color', color);
  const now = currentColors(look, theme, color, colors);
  $('parts').querySelectorAll('label').forEach((l) => {
    const k = l.dataset.part;
    l.hidden = !(k in now);
    if (k in now) l.querySelector('input').value = now[k];
    l.classList.toggle('changed', k in colors);
  });
  $('resetColors').hidden = !Object.keys(colors).length;
  $('colorNote').hidden = !Object.keys(colors).length || contrast(now.text, now.background) >= 2.5;
}

function buildChecks() {
  $('checks').innerHTML = Object.entries(SHOW_LABELS)
    .map(([k, label]) => `<label><input type="checkbox" data-k="${k}" ${state.show[k] ? 'checked' : ''}><span>${label}</span></label>`)
    .join('');
  $('checks').addEventListener('change', (e) => {
    const k = e.target.dataset.k;
    if (!k) return;
    state.show = { ...state.show, [k]: e.target.checked };
    if (k === 'summary') toEnding();
    else state.ending = false;
    rebuild();
  });
}

// Details that none of the flights has can't be shown: say so at the switch,
// instead of a switch that does nothing.
const NEEDS = { date: ['date', 'Dates (none added yet)'], airline: ['airline', 'Airline (none added yet)'], flightNumber: ['flight', 'Flight number (none added yet)'] };
export function fitChecks(flights) {
  for (const [k, [field, without]] of Object.entries(NEEDS)) {
    const box = $('checks').querySelector(`[data-k=${k}]`);
    box.disabled = !flights.some((f) => f[field]);
    box.parentElement.querySelector('span').textContent = box.disabled ? without : SHOW_LABELS[k];
  }
}

// The look and options are kept on this device, so Flyby opens as you left it.
const KEPT = ['look', 'color', 'colors', 'theme', 'marker', 'format', 'camera', 'speed', 'length', 'fileSize'];
export function saveStyle() {
  const style = { v: 2, show: state.show, quality: $('quality').value, title: $('title').value };
  for (const k of KEPT) style[k] = state[k];
  store.saveStyle(style);
}

function loadStyle() {
  const was = store.loadStyle();
  if (!was) return;
  // Only values this version still knows.
  if (Object.hasOwn(LOOKS, was.look)) state.look = was.look;
  if (was.color && Object.hasOwn(PALETTE_LABELS, was.color)) state.color = was.color;
  for (const [k, v] of Object.entries(was.colors || {})) {
    if (Object.hasOwn(COLOR_PARTS, k) && /^#[0-9a-f]{6}$/i.test(v)) state.colors[k] = v;
  }
  // Before version 2 every choice was saved, also the ones never made. Following
  // the plane is the standard now, so an old "whole route" is not kept.
  if (!was.v) delete was.camera;
  for (const k of ['theme', 'marker', 'format', 'camera', 'speed', 'length', 'fileSize']) {
    if ([...$(k).querySelectorAll('button')].some((b) => b.dataset.v === was[k])) state[k] = was[k];
  }
  for (const [k, v] of Object.entries(was.show || {})) {
    if (typeof v === typeof DEFAULT_SHOW[k]) state.show[k] = v;
  }
  const pick = (id, v) => [...$(id).options].some((o) => o.value === v) && ($(id).value = v);
  pick('quality', was.quality);
  if (typeof was.title === 'string') $('title').value = was.title;
  for (const k of ['names', 'units', 'airlineAs', 'brandStyle']) if (!pick(k, state.show[k])) state.show[k] = $(k).value;
}

export function setupControls() {
  loadStyle();
  nameButton();
  folding($('customBtn'), $('custom'));
  folding($('helpBtn'), $('help'));
  buildChecks();
  buildLooks();
  showColors();
  for (const id of GROUPS) segmented(id, id);
  for (const id of ['theme', 'marker', 'format', 'camera', 'speed', 'length', 'fileSize']) slidingThumb($(id));
  plan.onChange(showLocks);
  showLocks();
  plan.load();
  for (const id of ['year', 'trip', 'fromDate', 'toDate', 'quality']) $(id).addEventListener('change', () => rebuild());
  // Choosing a trip shows all of it, whatever year it was in.
  $('trip').addEventListener('change', () => {
    if ($('trip').value) $('year').value = $('fromDate').value = $('toDate').value = '';
  });
  // A year and dates of your own would contradict each other: the last one wins.
  $('year').addEventListener('change', () => { $('fromDate').value = $('toDate').value = ''; });
  for (const id of ['fromDate', 'toDate']) $(id).addEventListener('change', () => { if ($(id).value) $('year').value = ''; });
  $('title').addEventListener('input', () => rebuild(400)); // wait for a pause in typing
  for (const id of ['names', 'units', 'airlineAs', 'brandStyle']) {
    $(id).addEventListener('change', (e) => {
      state.show = { ...state.show, [id]: e.target.value };
      rebuild();
    });
  }
}
