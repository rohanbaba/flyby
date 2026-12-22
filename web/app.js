// Flyby web app: pick flights and options, preview live, and record the
// video on this device. Nothing is uploaded anywhere.
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { parseFlights, filterFlights, summarize, describeSummary } from '../src/ingest/flights.js';
import { buildTimeline } from '../src/scenes/timeline.js';
import { DEFAULT_SHOW, SHOW_LABELS } from '../src/scenes/options.js';
import { LOOKS, PALETTES, PALETTE_LABELS, COLOR_PARTS, currentColors, resolveLook, contrast } from '../src/scenes/looks.js';
import { frameSize } from '../src/scenes/formats.js';
import { setup, renderAt, composite, getDuration, destroy } from '../src/scenes/main.js';
import { logoSvg } from '../src/scenes/brand.js';

const $ = (id) => document.getElementById(id);
const FPS = 30;

const state = {
  airports: null,
  landDots: null,
  all: [], // every parsed flight
  sourceName: '',
  world: null,
  look: 'earth',
  color: '', // a preset name; empty means the look's own colors
  colors: {}, // single colors changed by hand, like { route: '#ff0055' }
  theme: 'dark',
  marker: 'plane',
  format: 'reel',
  camera: 'route',
  speed: '1',
  show: { ...DEFAULT_SHOW },
  t: 0,
  playing: false,
  ready: false,
  size: [1920, 1080],
  exporting: false,
};

// ---- data -------------------------------------------------------------------
async function loadBaseData() {
  const json = async (url) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
    return res.json();
  };
  const [airports, land, world] = await Promise.all([json('data/airports.json'), json('data/land-dots.json'), json('data/world.json')]);
  state.airports = airports;
  state.landDots = land;
  state.world = world;
}

function useCsv(text, name) {
  const note = $('dataNote');
  try {
    const { flights, skipped } = parseFlights(text, state.airports);
    if (!flights.length) throw new Error('No flights found in that file.');
    state.all = flights;
    state.sourceName = name;
    note.className = 'note';
    note.textContent = `${flights.length} ${flights.length === 1 ? 'flight' : 'flights'} loaded from ${name}` + (skipped.length ? `, ${skipped.length} rows skipped (${[...new Set(skipped.map((s) => s.reason.replace(/ ".*"| [A-Z0-9]{3,4}$/, '')))].join(', ')})` : '');
    fillFilters();
    rebuild();
  } catch (e) {
    note.className = 'note err';
    note.textContent = e.message;
  }
}

function fillFilters() {
  const years = [...new Set(state.all.map((f) => f.date.slice(0, 4)))].sort();
  // Options are built as elements, never from HTML: trip names come from
  // the user's file and may contain characters like < or &.
  $('year').replaceChildren(new Option('All years', ''), ...years.map((y) => new Option(y, y)));
  // Default to the most recent year with flights.
  $('year').value = years.at(-1) || '';
  const trips = [...new Set(state.all.map((f) => f.trip).filter(Boolean))];
  $('trip').replaceChildren(new Option('All trips', ''), ...trips.map((t) => new Option(t, t)));
  $('trip').disabled = !trips.length;
  $('fromDate').value = '';
  $('toDate').value = '';
}

function selectedFlights() {
  const y = $('year').value;
  return filterFlights(state.all, {
    from: $('fromDate').value || (y ? `${y}-01-01` : undefined),
    to: $('toDate').value || (y ? `${y}-12-31` : undefined),
    trip: $('trip').value || undefined,
  });
}

function buildConfig(width, height) {
  const flights = selectedFlights();
  if (!flights.length) return null;
  const years = [...new Set(flights.map((f) => f.date.slice(0, 4)))];
  const summary = summarize(flights);
  const auto = $('trip').value || (years.length === 1 ? `${years[0]} in the air` : `${years[0]} to ${years.at(-1)}`);
  $('title').placeholder = auto;
  return {
    width,
    height,
    look: state.look,
    color: state.color || undefined,
    colors: state.colors,
    theme: state.theme,
    marker: state.marker,
    show: state.show,
    flights,
    summary,
    title: $('title').value.trim() || auto,
    subtitle: describeSummary(summary),
    timeline: buildTimeline(flights, { maxDuration: +$('maxLen').value, speed: +state.speed, camera: state.camera }),
    landDots: state.landDots,
    world: state.world,
    assetBase: 'assets/earth',
  };
}

// ---- preview ----------------------------------------------------------------
let rebuildTimer = null;
let building = Promise.resolve();
let rebuildPending = false; // an option changed while exporting
function rebuild(delay = 120) {
  // A finished video no longer matches once something changes.
  hideResult();
  if (state.exporting) {
    rebuildPending = true;
    return;
  }
  clearTimeout(rebuildTimer);
  // Rebuilds run one at a time; one that fails never blocks the next.
  rebuildTimer = setTimeout(() => {
    rebuildTimer = null;
    building = building.then(doRebuild).catch(showBuildError);
  }, delay);
}

function showBuildError(e) {
  console.error(e);
  $('busy').hidden = true;
  const note = $('dataNote');
  note.className = 'note err';
  note.textContent = `Could not build the preview: ${e.message || e}`;
}

// No scene: nothing to play or record.
function clearScene(message) {
  state.ready = false;
  setPlaying(false);
  destroy();
  $('empty').hidden = false;
  $('empty').querySelector('p').textContent = message;
  $('exportBtn').disabled = true;
  $('ig').hidden = true;
  $('time').textContent = '0:00 / 0:00';
  $('lenNote').hidden = true;
}

async function doRebuild() {
  if (!state.all.length || state.exporting) return;
  const [w, h] = frameSize(state.format, +$('quality').value);
  const config = buildConfig(w, h);
  if (!config) return clearScene('No flights match those filters');
  $('empty').hidden = true;
  $('busy').hidden = false;
  // The old scene is torn down while the new one builds: stop drawing it.
  state.ready = false;
  state.size = [w, h];
  $('frame').style.aspectRatio = `${w} / ${h}`;
  $('frame').style.setProperty('--ar', w / h);
  try {
    await setup(config, $('stage'));
  } catch (e) {
    clearScene('Could not build the preview');
    throw e;
  }
  state.ready = true;
  showIg();
  state.t = Math.min(state.t, getDuration());
  fitStage();
  draw();
  $('busy').hidden = true;
  $('exportBtn').disabled = false;
  // Say so when the flights need more time than the chosen maximum.
  const max = +$('maxLen').value;
  const need = getDuration();
  $('lenNote').hidden = need <= max + 0.5;
  $('lenNote').textContent = `${config.flights.length} flights${state.speed === '1' ? '' : ` at ${state.speed}x speed`} need about ${Math.ceil(need - 0.01)} s, over the ${max} s maximum.`;
}

// Scale the full-size canvases down to fit the preview box.
function fitStage() {
  const box = $('frame').getBoundingClientRect();
  const k = Math.min(box.width / state.size[0], box.height / state.size[1]);
  for (const c of $('stage').querySelectorAll('canvas')) {
    c.style.width = `${state.size[0]}px`;
    c.style.height = `${state.size[1]}px`;
    c.style.transform = `scale(${k})`;
  }
}

const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function draw() {
  if (!state.ready) return;
  renderAt(state.t);
  const d = getDuration();
  $('scrub').value = Math.round((state.t / d) * 1000);
  $('time').textContent = `${mmss(state.t)} / ${mmss(d)}`;
}

let last = 0;
function tick(now) {
  // Schedule the next frame first, so one bad frame never stops playback.
  requestAnimationFrame(tick);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (state.playing && state.ready && !state.exporting) {
    state.t += dt;
    if (state.t >= getDuration()) {
      state.t = getDuration();
      setPlaying(false);
    }
    draw();
  }
}

function setPlaying(on) {
  if (on && !state.ready) return; // nothing loaded yet
  if (on && state.t >= getDuration() - 0.05) state.t = 0;
  state.playing = on;
  $('playBtn').textContent = on ? '❚❚' : '▶';
}

// ---- export ----------------------------------------------------------------------
async function pickCodec(width, height) {
  if (typeof VideoEncoder === 'undefined') return null;
  const candidates = [
    ['avc', 'avc1.640028'], ['avc', 'avc1.640032'], ['avc', 'avc1.4d0028'], ['avc', 'avc1.42e032'],
    ['vp9', 'vp09.00.40.08'], ['av1', 'av01.0.08M.08'],
  ];
  for (const [muxCodec, codec] of candidates) {
    const config = { codec, width, height, bitrate: width * height * 6, framerate: FPS };
    try {
      const { supported } = await VideoEncoder.isConfigSupported(config);
      if (supported) return { muxCodec, config };
    } catch {
      /* try the next one */
    }
  }
  return null;
}

async function exportVideo() {
  if (state.exporting || !state.ready) return;
  // Apply any option change still waiting on its short delay first, so the
  // video matches what the controls show.
  if (rebuildTimer) {
    clearTimeout(rebuildTimer);
    rebuildTimer = null;
    building = building.then(doRebuild).catch(showBuildError);
  }
  await building;
  if (!state.ready) return;
  const [width, height] = state.size;
  const codec = await pickCodec(width, height);
  if (!codec) {
    alert('This browser cannot record video here. Try the latest Chrome, Edge or Safari.');
    return;
  }
  // Named from the options this video is made with.
  const name = `flyby-${state.look}-${state.color ? `${state.color}-` : ''}${Object.keys(state.colors).length ? 'custom-' : ''}${state.format}${state.theme === 'light' ? '-light' : ''}.mp4`;
  state.exporting = true;
  setPlaying(false);
  setLocked(true);
  $('result').hidden = true;
  $('exportBtn').hidden = true;
  $('progress').hidden = false;
  $('progressFill').style.width = '0';
  $('progressText').textContent = 'Starting…';
  const lock = await navigator.wakeLock?.request('screen').catch(() => null); // keep the phone awake

  let failed = null;
  let blob = null;
  const encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => (failed = e) });
  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: codec.muxCodec, width, height, frameRate: FPS }, fastStart: 'in-memory' });
  try {
    encoder.configure(codec.config);
    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const ctx = out.getContext('2d');
    const frames = Math.ceil(getDuration() * FPS);
    const started = performance.now();
    for (let i = 0; i < frames && !failed; i++) {
      state.t = i / FPS;
      draw();
      composite(ctx);
      const frame = new VideoFrame(out, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      try {
        encoder.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
      } finally {
        frame.close();
      }
      // Let the encoder catch up and keep the page responsive.
      while (encoder.encodeQueueSize > 6 && !failed) await new Promise((r) => setTimeout(r, 5));
      if (i % 10 === 0) {
        const p = (i + 1) / frames;
        const left = ((performance.now() - started) / 1000) * (1 / p - 1);
        $('progressFill').style.width = `${(p * 100).toFixed(1)}%`;
        $('progressText').textContent = `${Math.round(p * 100)}%  ·  about ${Math.ceil(left)} s left`;
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    if (!failed) await encoder.flush();
    if (!failed) {
      muxer.finalize();
      blob = new Blob([muxer.target.buffer], { type: 'video/mp4' });
    }
  } catch (e) {
    failed = failed || e;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
    lock?.release().catch(() => {});
    state.exporting = false;
    $('exportBtn').hidden = false;
    setLocked(false);
    $('progress').hidden = true;
    // Options changed during the export: show them now.
    if (rebuildPending) {
      rebuildPending = false;
      rebuild(0);
    }
  }
  if (failed) {
    alert(`Recording failed: ${failed.message || failed}`);
    return;
  }
  // Free the previous video before offering the new one.
  if ($('downloadLink').href.startsWith('blob:')) URL.revokeObjectURL($('downloadLink').href);
  $('downloadLink').href = URL.createObjectURL(blob);
  $('downloadLink').download = name;
  $('downloadLink').textContent = `Save video (${(blob.size / 1e6).toFixed(1)} MB)`;
  $('result').hidden = false;
  $('exportBtn').hidden = true;
  // On phones, sharing is the easiest way to save to Photos or post it.
  const file = new File([blob], name, { type: 'video/mp4' });
  $('shareBtn').hidden = !navigator.canShare?.({ files: [file] });
  $('downloadLink').classList.toggle('primary', $('shareBtn').hidden);
  $('shareBtn').onclick = () => navigator.share({ files: [file], title: 'My Flyby' }).catch(() => {});
}

// While recording, the options and player are locked.
function setLocked(on) {
  $('exportBtn').disabled = on || !state.ready;
  $('controls').classList.toggle('locked', on);
  for (const id of ['playBtn', 'scrub', 'tapBtn']) $(id).disabled = on;
}

// Back to editing after a video was made.
function hideResult() {
  if (state.exporting) return;
  $('result').hidden = true;
  $('exportBtn').hidden = false;
}

// Sketch of Instagram's own buttons over the preview (never in the video).
let igOn = false;
function showIg() {
  const tall = state.format === 'reel';
  $('igBtn').hidden = !tall;
  $('ig').hidden = !(igOn && tall && state.ready);
}

const CREATE = { reel: 'Create my Reel', feed: 'Create my post', square: 'Create my post', wide: 'Create my video' };

// ---- controls ---------------------------------------------------------------------
function segmented(id, key) {
  $(id).addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    $(id).querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    state[key] = b.dataset.v;
    // Every look starts in its own colors; a preset replaces hand-made changes.
    if (key === 'look') state.color = '';
    if (key === 'look' || key === 'color') state.colors = {};
    // The background color decides dark or light, so choosing one clears it.
    if (key === 'theme') delete state.colors.background;
    if (['look', 'color', 'theme'].includes(key)) showColors();
    if (key === 'format') $('exportBtn').textContent = CREATE[state.format];
    rebuild();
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

function buildTabs() {
  $('tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    $('tabs').querySelectorAll('button').forEach((x) => {
      x.classList.toggle('on', x === b);
      x.setAttribute('aria-selected', x === b);
    });
    document.querySelectorAll('[data-panel]').forEach((p) => (p.hidden = p.dataset.panel !== b.dataset.tab));
  });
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

async function useSample() {
  const text = await fetch('data/sample-flights.csv').then((r) => r.text());
  useCsv(text, 'sample flights');
}

async function main() {
  $('logo').innerHTML = logoSvg('full', { text: 'currentColor' });
  buildChecks();
  buildLooks();
  buildTabs();
  showColors();
  segmented('look', 'look');
  segmented('color', 'color');
  segmented('theme', 'theme');
  segmented('marker', 'marker');
  segmented('format', 'format');
  segmented('camera', 'camera');
  segmented('speed', 'speed');
  for (const id of ['year', 'trip', 'fromDate', 'toDate', 'quality', 'maxLen']) $(id).addEventListener('change', rebuild);
  $('title').addEventListener('input', () => rebuild(400)); // wait for a pause in typing
  $('names').addEventListener('change', (e) => { state.show = { ...state.show, names: e.target.value }; rebuild(); });
  for (const id of ['units', 'airlineAs', 'brandStyle']) {
    $(id).addEventListener('change', (e) => { state.show = { ...state.show, [id]: e.target.value }; rebuild(); });
  }
  $('fileInput').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    // Clear the choice so picking the same file again (after editing it) works.
    e.target.value = '';
    if (file) useCsv(await file.text(), file.name);
  });
  // Choosing a trip shows all of it, whatever year it was in.
  $('trip').addEventListener('change', () => {
    if ($('trip').value) $('year').value = '';
  });
  $('sampleBtn').addEventListener('click', useSample);
  $('sampleBtn2').addEventListener('click', useSample);
  for (const id of ['playBtn', 'tapBtn']) $(id).addEventListener('click', () => setPlaying(!state.playing));
  $('againBtn').addEventListener('click', hideResult);
  $('igBtn').addEventListener('click', () => {
    igOn = !igOn;
    $('igBtn').setAttribute('aria-pressed', igOn);
    showIg();
  });
  $('scrub').addEventListener('input', (e) => {
    state.t = (e.target.value / 1000) * getDuration();
    draw();
  });
  $('exportBtn').addEventListener('click', exportVideo);
  addEventListener('resize', fitStage);
  requestAnimationFrame(tick);
  $('busy').hidden = false;
  $('busy').querySelector('span').textContent = 'Loading airports…';
  try {
    await loadBaseData();
    // Start with something to look at; adding your own file replaces it.
    await useSample();
    await new Promise((r) => setTimeout(r, 200));
    await building;
    state.t = 5;
    draw();
  } catch (e) {
    showBuildError(e);
  }
  $('busy').querySelector('span').textContent = 'Building the globe…';
}

main();
