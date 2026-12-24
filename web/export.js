// The "Create" button: records the video, then offers to save or share it.
import { composite, getDuration } from '../src/scenes/main.js';
import { ask } from './dialog.js';
import { animate, checkMark } from './motion.js';
import * as platform from './platform.js';
import { bitrate, doneRecording, draw, readyToRecord, setPlaying, settled, version } from './preview.js';
import { pickCodec, record } from './recorder.js';
import { closeRing, dropRing, fillRing, lightRing, setupRing } from './ring.js';
import { $, FPS, state } from './state.js';

let stop = false;
export const stopExport = () => { stop = true; };

// The last video made: { url, picture, format, version }. While nothing has
// changed since, it can be shared or saved. After a change it stays within
// reach as a small picture beside the button, which now says "Update".
let made = null;
const NAMES = { reel: 'Reel', feed: 'post', square: 'post', wide: 'video' };
export function nameButton() {
  $('exportBtn').textContent = `${made?.format === state.format ? 'Update' : 'Create'} my ${NAMES[state.format]}`;
}

function showButtons({ busy = false } = {}) {
  const watching = document.body.classList.contains('watching');
  const current = !!made && made.version === version();
  $('progress').hidden = !busy;
  $('result').hidden = busy || !(current || watching);
  $('create').hidden = busy || !$('result').hidden;
  $('lastBtn').hidden = !made;
  nameButton();
}

// Plays the real file of the last video, on a screen of its own.
function openLast() {
  const v = $('made');
  v.src = made.url;
  v.hidden = false;
  setPlaying(false);
  document.body.classList.add('watching');
  animate(v, [{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 380 });
  v.play().catch(() => {});
  showButtons();
}
export function closeLast() {
  if (!document.body.classList.contains('watching')) return false;
  $('made').pause();
  $('made').hidden = true;
  document.body.classList.remove('watching');
  showButtons();
  return true;
}
export function setupExport() {
  setupRing();
  $('lastBtn').addEventListener('click', openLast);
  $('watchBack').addEventListener('click', closeLast);
}

let starting = false; // tapped, but not recording yet

export async function exportVideo({ onStart }) {
  if (starting || state.exporting || !state.ready) return;
  // Answer the tap at once: getting ready can take a few seconds.
  starting = true;
  stop = false;
  onStart();
  setPlaying(false);
  closeLast();
  const rect = $('exportBtn').getBoundingClientRect();
  showButtons({ busy: true });
  setLocked(true);
  await lightRing($('exportBtn'), rect); // first, because getting ready keeps the phone busy
  let codec = null;
  let ready = false;
  try {
    ready = !stop && await readyToRecord();
    if (ready && !stop) codec = await pickCodec(...state.size, bitrate(...state.size), FPS);
  } catch (e) {
    console.error(e);
  }
  if (!codec || stop) {
    await dropRing();
    starting = false;
    showButtons();
    setLocked(false);
    doneRecording();
    if (ready && !stop) ask(platform.saveVideo ? 'This phone cannot record video here. Updating the system usually fixes it.' : 'This browser cannot record video here. Try the latest Chrome, Edge or Safari.');
    return;
  }
  // Named from the options this video is made with.
  const name = `flyby-${state.look}-${state.color ? `${state.color}-` : ''}${Object.keys(state.colors).length ? 'custom-' : ''}${state.format}${state.theme === 'light' ? '-light' : ''}.mp4`;
  starting = false;
  state.exporting = true;
  // Keep the phone awake. The system ends this whenever Flyby is left.
  let lock = null;
  const stayAwake = async () => { if (!document.hidden) lock = await navigator.wakeLock?.request('screen').catch(() => null); };
  await stayAwake();
  document.addEventListener('visibilitychange', stayAwake);

  let blob = null;
  const making = { format: state.format, version: version() };
  const frames = Math.ceil(getDuration() * FPS);
  const picture = document.createElement('canvas');
  let failed = null;
  try {
    const started = performance.now();
    blob = await record({
      codec,
      fps: FPS,
      frames,
      stopped: () => stop,
      drawFrame(i, ctx) {
        if (state.lost) throw new Error('the phone paused the graphics. Keep Flyby open while it works');
        state.t = i / FPS;
        draw();
        composite(ctx);
        if (i !== Math.round(frames * 0.45)) return;
        picture.height = 160;
        picture.width = Math.round((160 * ctx.canvas.width) / ctx.canvas.height);
        picture.getContext('2d').drawImage(ctx.canvas, 0, 0, picture.width, picture.height);
      },
      onProgress(p) {
        fillRing(p, ((performance.now() - started) / 1000) * (1 / p - 1));
      },
    });
  } catch (e) {
    failed = e;
  } finally {
    document.removeEventListener('visibilitychange', stayAwake);
    lock?.release().catch(() => {});
  }
  if (blob) platform.haptic('success');
  await (blob ? closeRing() : dropRing());
  state.exporting = false;
  showButtons();
  setLocked(false);
  doneRecording();
  if (failed) {
    console.error(failed);
    platform.haptic('error');
    ask(`The video could not be finished: ${failed.message || failed}. Please try again.`);
  } else if (blob) {
    $('lastBtn').replaceChildren(picture);
    if (made) URL.revokeObjectURL(made.url); // frees the one before
    made = { ...making, url: URL.createObjectURL(blob) };
    offer(blob, name);
  }
}

// Shows the finished video, with ways to keep it.
function offer(blob, name) {
  const save = $('downloadLink');
  save.href = made.url;
  save.download = name;
  save.textContent = `Save (${(blob.size / 1e6).toFixed(1)} MB)`;
  save.onclick = platform.saveVideo ? (e) => {
    e.preventDefault();
    withButton(save, () => platform.saveVideo(blob, name), platform.SAVED);
  } : null;
  showButtons();
  // Play it from the start, once the preview is back.
  settled().then(() => {
    if ($('result').hidden || document.hidden) return;
    state.t = 0;
    setPlaying(true);
  });
  // On phones, sharing is the easiest way to save to Photos or post it.
  const file = new File([blob], name, { type: 'video/mp4' });
  $('shareBtn').hidden = !platform.shareVideo && !navigator.canShare?.({ files: [file] });
  save.classList.toggle('primary', $('shareBtn').hidden);
  $('shareBtn').onclick = () => (platform.shareVideo
    ? withButton($('shareBtn'), () => platform.shareVideo(blob, name))
    : navigator.share({ files: [file], title: 'My Flyby' }).catch(() => {}));
}

// Runs a slow action from a button: no double taps, and says how it went.
async function withButton(button, action, done) {
  if (button.classList.contains('working')) return;
  button.classList.add('working');
  try {
    await action();
    if (done) {
      button.replaceChildren(checkMark(), done);
      platform.haptic('success');
    }
  } catch (e) {
    platform.haptic('error');
    ask(e.message || String(e));
  } finally {
    button.classList.remove('working');
  }
}

// While recording, the options and player are locked.
function setLocked(on) {
  $('exportBtn').disabled = on || !state.ready;
  $('controls').classList.toggle('locked', on);
  document.body.classList.toggle('exporting', on);
  for (const id of ['playBtn', 'scrub', 'tapBtn', 'settingsBtn', 'sampleBtn']) $(id).disabled = on;
}

// Something changed: is the last video still what the preview shows? If not, the
// button comes back and shines once, to say there is something new to make.
export function changed() {
  if (state.exporting || starting) return;
  closeLast();
  const was = !$('result').hidden;
  showButtons();
  if (!was || !$('result').hidden) return;
  $('exportBtn').classList.remove('new');
  void $('exportBtn').offsetWidth;
  $('exportBtn').classList.add('new');
}
