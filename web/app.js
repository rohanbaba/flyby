// Flyby web app: pick flights and options, preview live, and record the
// video on this device. Nothing is uploaded anywhere.
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { parseFlights, filterFlights, summarize } from '../src/ingest/flights.js';
import { buildTimeline } from '../src/scenes/timeline.js';
import { DEFAULT_SHOW, SHOW_LABELS } from '../src/scenes/options.js';
import { frameSize } from '../src/scenes/formats.js';
import { setup, renderAt, composite, getDuration } from '../src/scenes/main.js';

const $ = (id) => document.getElementById(id);
const FPS = 30;

const state = {
  airports: null,
  landDots: null,
  all: [], // every parsed flight
  sourceName: '',
  look: 'neon',
  marker: 'plane',
  format: 'wide',
  show: { ...DEFAULT_SHOW },
  t: 0,
  playing: false,
  ready: false,
  size: [1920, 1080],
  exporting: false,
};

// ---- data -------------------------------------------------------------------
async function loadBaseData() {
  const [airports, land] = await Promise.all([
    fetch('data/airports.json').then((r) => r.json()),
    fetch('data/land-dots.json').then((r) => r.json()),
  ]);
  state.airports = airports;
  state.landDots = land;
}

function useCsv(text, name) {
  const note = $('dataNote');
  try {
    const { flights, skipped } = parseFlights(text, state.airports);
    if (!flights.length) throw new Error('No flights found in that file.');
    state.all = flights;
    state.sourceName = name;
    note.className = 'note';
    note.textContent = `${flights.length} flights loaded from ${name}` + (skipped.length ? `, ${skipped.length} rows skipped (${[...new Set(skipped.map((s) => s.reason.replace(/ ".*"| [A-Z0-9]{3,4}$/, '')))].join(', ')})` : '');
    fillFilters();
    rebuild();
  } catch (e) {
    note.className = 'note err';
    note.textContent = e.message;
  }
}

function fillFilters() {
  const years = [...new Set(state.all.map((f) => f.date.slice(0, 4)))].sort();
  $('year').innerHTML = `<option value="">All years</option>` + years.map((y) => `<option>${y}</option>`).join('');
  // Default to the most recent year with flights.
  $('year').value = years.at(-1) || '';
  const trips = [...new Set(state.all.map((f) => f.trip).filter(Boolean))];
  $('trip').innerHTML = `<option value="">All trips</option>` + trips.map((t) => `<option>${t}</option>`).join('');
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
    marker: state.marker,
    show: state.show,
    flights,
    summary,
    title: $('title').value.trim() || auto,
    subtitle: `${summary.flights} flights  ·  ${summary.countries} ${summary.countries === 1 ? 'country' : 'countries'}`,
    timeline: buildTimeline(flights, { maxDuration: +$('maxLen').value }),
    landDots: state.landDots,
    assetBase: 'assets/earth',
  };
}

// ---- preview ----------------------------------------------------------------
let rebuildTimer = null;
let building = Promise.resolve();
function rebuild() {
  clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(() => (building = building.then(doRebuild)), 120);
}

async function doRebuild() {
  if (!state.all.length || state.exporting) return;
  const [w, h] = frameSize(state.format, +$('quality').value);
  const config = buildConfig(w, h);
  $('empty').hidden = !!config;
  if (!config) {
    $('empty').querySelector('p').textContent = 'No flights match those filters';
    return;
  }
  $('busy').hidden = false;
  state.size = [w, h];
  $('frame').style.aspectRatio = `${w} / ${h}`;
  await setup(config, $('stage'));
  state.ready = true;
  state.t = Math.min(state.t, getDuration());
  fitStage();
  draw();
  $('busy').hidden = true;
  $('exportBtn').disabled = false;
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
  if (state.playing && state.ready && !state.exporting) {
    const dt = Math.min(0.1, (now - last) / 1000);
    state.t += dt;
    if (state.t >= getDuration()) {
      state.t = getDuration();
      setPlaying(false);
    }
    draw();
  }
  last = now;
  requestAnimationFrame(tick);
}

function setPlaying(on) {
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
  await building;
  const [width, height] = state.size;
  const codec = await pickCodec(width, height);
  if (!codec) {
    alert('This browser cannot record video here. Try the latest Chrome, Edge or Safari.');
    return;
  }
  state.exporting = true;
  setPlaying(false);
  $('exportBtn').disabled = true;
  $('result').hidden = true;
  $('progress').hidden = false;

  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: codec.muxCodec, width, height, frameRate: FPS }, fastStart: 'in-memory' });
  let failed = null;
  const encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => (failed = e) });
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
    encoder.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
    frame.close();
    // Let the encoder catch up and keep the page responsive.
    while (encoder.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 5));
    if (i % 10 === 0) {
      const p = (i + 1) / frames;
      const left = ((performance.now() - started) / 1000) * (1 / p - 1);
      $('progressFill').style.width = `${(p * 100).toFixed(1)}%`;
      $('progressText').textContent = `${Math.round(p * 100)}%  ·  about ${Math.ceil(left)} s left`;
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  if (!failed) await encoder.flush();
  encoder.close();
  state.exporting = false;
  $('exportBtn').disabled = false;
  $('progress').hidden = true;
  if (failed) {
    alert(`Recording failed: ${failed.message}`);
    return;
  }
  muxer.finalize();
  const blob = new Blob([muxer.target.buffer], { type: 'video/mp4' });
  const name = `flyby-${state.look}-${state.format}.mp4`;
  const url = URL.createObjectURL(blob);
  $('downloadLink').href = url;
  $('downloadLink').download = name;
  $('downloadLink').textContent = `Download (${(blob.size / 1e6).toFixed(1)} MB)`;
  $('result').hidden = false;
  // On phones, sharing is the easiest way to save to Photos or post it.
  const file = new File([blob], name, { type: 'video/mp4' });
  if (navigator.canShare?.({ files: [file] })) {
    $('shareBtn').hidden = false;
    $('shareBtn').onclick = () => navigator.share({ files: [file], title: 'My Flyby' }).catch(() => {});
  }
}

// ---- controls ---------------------------------------------------------------------
function segmented(id, key) {
  $(id).addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    $(id).querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    state[key] = b.dataset.v;
    rebuild();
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
  buildChecks();
  segmented('look', 'look');
  segmented('marker', 'marker');
  segmented('format', 'format');
  for (const id of ['year', 'trip', 'fromDate', 'toDate', 'quality', 'maxLen']) $(id).addEventListener('change', rebuild);
  $('title').addEventListener('input', rebuild);
  $('names').addEventListener('change', (e) => { state.show = { ...state.show, names: e.target.value }; rebuild(); });
  $('units').addEventListener('change', (e) => { state.show = { ...state.show, units: e.target.value }; rebuild(); });
  $('fileInput').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (file) useCsv(await file.text(), file.name);
  });
  $('sampleBtn').addEventListener('click', useSample);
  $('sampleBtn2').addEventListener('click', useSample);
  $('playBtn').addEventListener('click', () => setPlaying(!state.playing));
  $('scrub').addEventListener('input', (e) => {
    state.t = (e.target.value / 1000) * getDuration();
    draw();
  });
  $('exportBtn').addEventListener('click', exportVideo);
  addEventListener('resize', fitStage);
  requestAnimationFrame(tick);
  $('busy').hidden = false;
  $('busy').querySelector('span').textContent = 'Loading airports…';
  await loadBaseData();
  $('busy').hidden = true;
  $('busy').querySelector('span').textContent = 'Building the globe…';
}

main();
