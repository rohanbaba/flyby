// The live preview: builds the scene for the current flights and options, and
// plays it.
import { autoTitle, describeSummary, summarize } from '../src/ingest/flights.js';
import { frameSize } from '../src/scenes/formats.js';
import { composite, destroy, getDuration, getTimeline, renderAt, setup } from '../src/scenes/main.js';
import { buildTimeline } from '../src/scenes/timeline.js';
import { selectedFlights } from './filters.js';
import { animate } from './motion.js';
import { $, state } from './state.js';

function buildConfig(width, height) {
  const flights = selectedFlights();
  hooks.built(flights);
  const partly = state.mine.length && flights.length < state.mine.length;
  $('mineShown').textContent = partly ? `, ${flights.length} in the video` : '';
  if (!flights.length) return null;
  const summary = summarize(flights);
  const auto = autoTitle(flights, $('trip').value);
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
    timeline: buildTimeline(flights, { maxDuration: 60, length: +state.length, speed: +state.speed, camera: state.camera }),
    landDots: state.landDots,
    world: state.world,
    assetBase: 'assets/earth',
  };
}

// Everything that decides what the video looks like, to tell whether it changed.
export const version = () => JSON.stringify([
  state.look, state.color, state.colors, state.theme, state.marker, state.format, state.camera, state.speed, state.length, state.show,
  state.fileSize, $('quality').value, $('title').value.trim(), $('trip').value, selectedFlights(),
]);

let rebuildTimer = null;
let building = Promise.resolve();
let rebuildPending = false; // an option changed while recording

// Set by app.js, so this file needs to know nothing about the rest of the page.
export const hooks = {
  changed() {}, // an option or a flight changed
  greeting: () => false, // the first screen: the globe keeps turning
  styling: () => false, // someone is changing how the video looks
  tapped: () => false, // a tap on the video that did something else
  built() {}, // called with the flights in the video, and how long it is
};

export function rebuild(delay = 120) {
  hooks.changed();
  if (state.exporting) {
    rebuildPending = true;
    return;
  }
  clearTimeout(rebuildTimer);
  // Rebuilds run one at a time; one that fails never blocks the next.
  rebuildTimer = setTimeout(() => {
    rebuildTimer = null;
    building = building.then(() => doRebuild()).catch(showBuildError);
  }, delay);
}

export function showBuildError(e) {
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
}

// Phones preview at 720p to play smoothly; the video itself is made at the
// chosen resolution.
const small = matchMedia('(pointer: coarse)').matches;
export const finalQuality = () => +$('quality').value;
const previewQuality = () => (small ? Math.min(720, finalQuality()) : finalQuality());

// A picture of the scene as it is now, shown until the next one is ready.
function keepPicture() {
  if (!state.ready || state.lost) return null;
  const c = document.createElement('canvas');
  [c.width, c.height] = state.size;
  c.className = 'ghost';
  composite(c.getContext('2d'));
  $('frame').querySelectorAll('.ghost').forEach((g) => g.remove());
  $('stage').after(c);
  return c;
}
function fadePicture(c) {
  if (!c) return;
  const fade = animate(c, [{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: 'ease-in-out', fill: 'forwards' });
  if (fade) fade.onfinish = () => c.remove();
  else c.remove();
}

async function doRebuild(quality = previewQuality()) {
  if (!state.all.length || state.exporting) return;
  const [w, h] = frameSize(state.format, quality);
  const config = buildConfig(w, h);
  if (!config) return clearScene('No flights match those filters');
  $('empty').hidden = true;
  $('busy').hidden = false;
  const picture = keepPicture();
  const frame = $('frame');
  const was = frame.getBoundingClientRect();
  // The old scene is torn down while the new one builds: stop drawing it.
  state.ready = false;
  state.size = [w, h];
  $('frame').style.aspectRatio = `${w} / ${h}`;
  $('frame').style.setProperty('--ar', w / h);
  $('frame').dataset.shape = state.format;
  const is = frame.getBoundingClientRect();
  if (was.width && Math.abs(was.width / was.height - is.width / is.height) > 0.01) {
    animate(frame, [{ width: `${was.width}px`, height: `${was.height}px` }, { width: `${is.width}px`, height: `${is.height}px` }], { duration: 460 });
  }
  try {
    await setup(config, $('stage'));
  } catch (e) {
    picture?.remove();
    clearScene('Could not build the preview');
    throw e;
  }
  state.ready = true;
  state.lost = false;
  // Phones may take the graphics away while the app is in the background.
  // Then the scene is simply built again.
  const canvas = $('stage').querySelector('canvas');
  canvas.addEventListener('webglcontextlost', () => {
    if (!canvas.isConnected) return; // taken down by us
    state.lost = true;
    if (!state.exporting) building = building.then(() => doRebuild()).catch(showBuildError);
  });
  showIg();
  // Show a flight that was just added, in the middle of its route.
  const at = state.showing ? config.flights.indexOf(state.showing) : -1;
  state.showing = null;
  const seg = at >= 0 && config.timeline.segments[at];
  if (seg) state.t = seg.flyStart + (seg.flyEnd - seg.flyStart) * 0.5;
  state.t = Math.min(state.t, getDuration());
  if (hooks.styling() && !state.ending) toFlights();
  showSize();
  fitStage();
  draw();
  fadePicture(picture);
  $('busy').hidden = true;
  $('exportBtn').disabled = false;
  hooks.built(config.flights, getDuration());
}

// Scale the full-size canvases down to fit the preview box.
export function fitStage() {
  // The size it has on the page, also while it is moving or shrinking there.
  const box = getComputedStyle($('frame'));
  const k = Math.min(parseFloat(box.width) / state.size[0], parseFloat(box.height) / state.size[1]);
  for (const c of $('stage').querySelectorAll('canvas')) {
    c.style.width = `${state.size[0]}px`;
    c.style.height = `${state.size[1]}px`;
    c.style.transform = `scale(${k})`;
  }
}

export const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export function draw() {
  if (!state.ready) return;
  renderAt(state.t);
  const d = getDuration();
  $('scrub').value = Math.round((state.t / d) * 1000);
  $('scrub').style.setProperty('--at', `${(state.t / d) * 100}%`);
  $('time').textContent = `${mmss(state.t)} / ${mmss(d)}`;
}

// Someone is changing the look or the text: show a flight under way, where
// every change can be seen, instead of the title or the end.
export function toFlights() {
  const line = getTimeline();
  if (!line?.segments.length || (state.t >= line.intro + 0.6 && state.t < line.flightsEnd - 0.4)) return;
  const seg = line.segments[Math.floor((line.segments.length - 1) / 2)];
  state.t = seg.flyStart + (seg.flyEnd - seg.flyStart) * 0.5;
}
// And for the closing summary, the end.
export function toEnding() {
  const line = getTimeline();
  if (!line) return;
  state.ending = true;
  state.t = line.flightsEnd + 3.6;
  setPlaying(false);
}

let last = 0;
function tick(now) {
  // Schedule the next frame first, so one bad frame never stops playback.
  requestAnimationFrame(tick);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (state.playing && state.ready && !state.exporting) {
    state.t += dt;
    const line = getTimeline();
    if (hooks.styling() && !state.ending && state.t >= line.flightsEnd - 0.4) state.t = line.intro + 0.6;
    if (state.t >= getDuration() && !hooks.greeting()) {
      state.t = getDuration();
      setPlaying(false);
    }
    draw();
  }
}

// The whole globe with every route lit up, slowly turning (the end of the
// video, which can go on for as long as it takes).
export function toGlobe() {
  const line = getTimeline();
  if (line) state.t = line.flightsEnd + 3.2;
}

export function setPlaying(on) {
  if (on && !state.ready) return; // nothing loaded yet
  if (on && state.t >= getDuration() - 0.05 && !hooks.greeting()) state.t = 0;
  state.playing = on;
  if (on) state.ending = false;
  $('playBtn').classList.toggle('playing', on);
}

// The scene at the video's full size, for recording. Applies any change still
// waiting on its short delay first, so the video matches the controls. Says
// whether there is something to record.
export async function readyToRecord() {
  if (rebuildTimer) {
    clearTimeout(rebuildTimer);
    rebuildTimer = null;
    building = building.then(() => doRebuild()).catch(showBuildError);
  }
  await building;
  if (!state.ready) return false;
  setPlaying(false);
  if (previewQuality() !== finalQuality()) {
    building = building.then(() => doRebuild(finalQuality())).catch(showBuildError);
    await building;
  }
  return state.ready;
}

// Back to the preview: shows what was changed while recording.
export function doneRecording() {
  if (rebuildPending) {
    rebuildPending = false;
    rebuild(0);
  } else if (state.lost || previewQuality() !== finalQuality()) {
    building = building.then(() => doRebuild()).catch(showBuildError);
  }
}

export const settled = () => building;

// Bits per second for each pixel in the frame. Instagram squeezes uploads to
// roughly the "small" level itself, so "balanced" loses nothing visible there.
const FILE_SIZES = { small: 1.2, balanced: 2.6, best: 6 };
export const bitrate = (w, h) => Math.round(w * h * FILE_SIZES[state.fileSize]);

export function showSize() {
  const mb = (bitrate(...frameSize(state.format, finalQuality())) * getDuration()) / 8e6;
  $('sizeNote').textContent = `About ${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB for this video.`;
}

// Sketch of Instagram's own buttons over the preview (never in the video).
let igOn = false;

function showIg() {
  const tall = state.format === 'reel';
  $('igBtn').hidden = !tall;
  $('ig').hidden = !(igOn && tall && state.ready);
}

export function startPreview() {
  $('playBtn').addEventListener('click', () => setPlaying(!state.playing));
  $('tapBtn').addEventListener('click', () => {
    if (hooks.tapped()) return;
    setPlaying(!state.playing);
    if (!state.ready) return;
    // Says what the tap did, for a moment.
    $('flash').className = `flash ${state.playing ? '' : 'paused'}`;
    void $('flash').offsetWidth;
    $('flash').classList.add('go');
  });
  $('scrub').addEventListener('input', (e) => {
    state.t = (e.target.value / 1000) * getDuration();
    draw();
  });
  $('igBtn').addEventListener('click', () => {
    igOn = !igOn;
    $('igBtn').setAttribute('aria-pressed', igOn);
    showIg();
  });
  document.addEventListener('visibilitychange', () => document.hidden && setPlaying(false));
  new ResizeObserver(fitStage).observe($('frame'));
  requestAnimationFrame(tick);
}
