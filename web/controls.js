// The options: look, colors, motion, text and size.
import { COLOR_PARTS, LOOKS, PALETTE_LABELS, contrast, currentColors, resolveLook } from '../src/scenes/looks.js';
import { DEFAULT_SHOW, SHOW_LABELS } from '../src/scenes/options.js';
import { ask } from './dialog.js';
import { slidingThumb } from './motion.js';
import { PAID, createPlan } from './plan.js';
import * as platform from './platform.js';
import { hooks, rebuild, showSize } from './preview.js';
import { $, state } from './state.js';
import * as store from './store.js';

const CREATE = { reel: 'Create my Reel', feed: 'Create my post', square: 'Create my post', wide: 'Create my video' };

export const plan = createPlan(PAID, platform.store);

const GROUPS = ['look', 'color', 'theme', 'marker', 'format', 'camera', 'speed', 'fileSize'];

// Marks the options that need a paid plan.
function showLocks() {
  for (const id of GROUPS) {
    for (const b of $(id).querySelectorAll('button')) b.classList.toggle('locked', !plan.allowed(`${id}:${b.dataset.v}`));
  }
}

function segmented(id, key) {
  $(id).addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (!plan.allowed(`${key}:${b.dataset.v}`)) {
      ask('This one is part of Flyby Plus.', { yes: 'Unlock', no: 'Not now' }).then((yes) => yes && plan.buy());
      return;
    }
    $(id).querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    state[key] = b.dataset.v;
    // Every look starts in its own colors; a preset replaces hand-made changes.
    if (key === 'look') state.color = '';
    if (key === 'look' || key === 'color') state.colors = {};
    // The background color decides dark or light, so choosing one clears it.
    if (key === 'theme') delete state.colors.background;
    if (['look', 'color', 'theme'].includes(key)) showColors();
    if (key === 'format') $('exportBtn').textContent = CREATE[state.format];
    if (key === 'fileSize') {
      hooks.changed();
      if (state.ready) showSize();
    } else rebuild();
  });
}

// One picture card per look, grouped by kind.
function buildLooks() {
  const groups = [...new Set(Object.values(LOOKS).map((l) => l.group))];
  $('look').innerHTML = groups.map((g) => `<h3>${g}</h3><div class="cards">${Object.entries(LOOKS).filter(([, l]) => l.group === g)
    .map(([k, l]) => `<button data-v="${k}" title="${l.about}" class="${k === state.look ? 'on' : ''}"><img src="thumbs/${k}.jpg" alt="" width="200" height="200">${l.label}</button>`).join('')}</div>`).join('');
  $('color').innerHTML = [['', 'Default'], ...Object.entries(PALETTE_LABELS)]
    .map(([k, label]) => `<button data-v="${k}"><i></i>${label}</button>`).join('');
  $('parts').innerHTML = Object.entries(COLOR_PARTS)
    .map(([k, p]) => `<label data-part="${k}"><input type="color" data-k="${k}">${p.label}</label>`).join('');
  $('parts').addEventListener('input', (e) => {
    const k = e.target.dataset.k;
    if (!k) return;
    state.colors = { ...state.colors, [k]: e.target.value };
    if (k === 'background') {
      // Text flips between white and dark to stay readable.
      state.theme = resolveLook(state.look, state.theme, state.color, state.colors).theme;
      $('theme').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === state.theme));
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
    b.classList.toggle('on', b.dataset.v === color);
    b.setAttribute('aria-pressed', b.dataset.v === color);
  });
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
    .map(([k, label]) => `<label><input type="checkbox" data-k="${k}" ${state.show[k] ? 'checked' : ''}>${label}</label>`)
    .join('');
  $('checks').addEventListener('change', (e) => {
    const k = e.target.dataset.k;
    if (!k) return;
    state.show = { ...state.show, [k]: e.target.checked };
    rebuild();
  });
}

// The look and options are kept on this device, so Flyby opens as you left it.
const KEPT = ['look', 'color', 'colors', 'theme', 'marker', 'format', 'camera', 'speed', 'fileSize'];
export function saveStyle() {
  const style = { show: state.show, maxLen: $('maxLen').value, quality: $('quality').value };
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
  for (const k of ['theme', 'marker', 'format', 'camera', 'speed', 'fileSize']) {
    const button = [...$(k).querySelectorAll('button')].find((b) => b.dataset.v === was[k]);
    if (!button) continue;
    state[k] = was[k];
    $(k).querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === button));
  }
  for (const [k, v] of Object.entries(was.show || {})) {
    if (typeof v === typeof DEFAULT_SHOW[k]) state.show[k] = v;
  }
  const pick = (id, v) => [...$(id).options].some((o) => o.value === v) && ($(id).value = v);
  pick('maxLen', was.maxLen);
  pick('quality', was.quality);
  for (const k of ['names', 'units', 'airlineAs', 'brandStyle']) if (!pick(k, state.show[k])) state.show[k] = $(k).value;
  $('exportBtn').textContent = CREATE[state.format];
}

export function setupControls() {
  loadStyle();
  buildChecks();
  buildLooks();
  showColors();
  for (const id of GROUPS) segmented(id, id);
  for (const id of ['theme', 'marker', 'format', 'camera', 'speed', 'fileSize']) slidingThumb($(id));
  plan.onChange(showLocks);
  showLocks();
  plan.load();
  for (const id of ['year', 'trip', 'fromDate', 'toDate', 'quality', 'maxLen']) $(id).addEventListener('change', () => rebuild());
  // Choosing a trip shows all of it, whatever year it was in.
  $('trip').addEventListener('change', () => {
    if ($('trip').value) $('year').value = '';
  });
  $('title').addEventListener('input', () => rebuild(400)); // wait for a pause in typing
  for (const id of ['names', 'units', 'airlineAs', 'brandStyle']) {
    $(id).addEventListener('change', (e) => {
      state.show = { ...state.show, [id]: e.target.value };
      rebuild();
    });
  }
}
