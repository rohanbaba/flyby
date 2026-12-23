// The "Create" button: records the video, then offers to save or share it.
import { composite, getDuration } from '../src/scenes/main.js';
import { ask } from './dialog.js';
import { checkMark } from './motion.js';
import * as platform from './platform.js';
import { bitrate, doneRecording, draw, readyToRecord, setPlaying, settled } from './preview.js';
import { pickCodec, record } from './recorder.js';
import { $, FPS, state } from './state.js';

let stop = false;
export const stopExport = () => { stop = true; };

let starting = false; // tapped, but not recording yet
function showProgress(on) {
  $('exportBtn').hidden = on;
  $('progress').hidden = !on;
  $('progressFill').style.width = '0';
  $('progressText').textContent = 'Getting ready…';
}

export async function exportVideo({ onStart }) {
  if (starting || state.exporting || !state.ready) return;
  // Answer the tap at once: getting ready can take a few seconds.
  starting = true;
  stop = false;
  onStart();
  setPlaying(false);
  $('result').hidden = true;
  showProgress(true);
  setLocked(true);
  let codec = null;
  let ready = false;
  try {
    ready = await readyToRecord();
    if (ready && !stop) codec = await pickCodec(...state.size, bitrate(...state.size), FPS);
  } catch (e) {
    console.error(e);
  }
  starting = false;
  if (!codec || stop) {
    showProgress(false);
    setLocked(false);
    doneRecording();
    if (ready && !stop) ask(platform.saveVideo ? 'This phone cannot record video here. Updating the system usually fixes it.' : 'This browser cannot record video here. Try the latest Chrome, Edge or Safari.');
    return;
  }
  const [width, height] = state.size;
  // Named from the options this video is made with.
  const name = `flyby-${state.look}-${state.color ? `${state.color}-` : ''}${Object.keys(state.colors).length ? 'custom-' : ''}${state.format}${state.theme === 'light' ? '-light' : ''}.mp4`;
  state.exporting = true;
  setLocked(true);
  const lock = await navigator.wakeLock?.request('screen').catch(() => null); // keep the phone awake

  let blob = null;
  let failed = null;
  try {
    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const ctx = out.getContext('2d');
    const started = performance.now();
    blob = await record({
      codec,
      fps: FPS,
      frames: Math.ceil(getDuration() * FPS),
      stopped: () => stop,
      drawFrame(i) {
        if (state.lost) throw new Error('the phone paused the graphics. Keep Flyby open while it works');
        state.t = i / FPS;
        draw();
        composite(ctx);
        return out;
      },
      onProgress(p) {
        const left = ((performance.now() - started) / 1000) * (1 / p - 1);
        $('progressFill').style.width = `${(p * 100).toFixed(1)}%`;
        $('progressText').textContent = `${Math.round(p * 100)}%  ·  about ${Math.ceil(left)} s left`;
      },
    });
  } catch (e) {
    failed = e;
  } finally {
    lock?.release().catch(() => {});
    state.exporting = false;
    showProgress(false);
    setLocked(false);
    doneRecording();
  }
  if (failed) {
    console.error(failed);
    platform.haptic('error');
    ask(`The video could not be finished: ${failed.message || failed}. Please try again.`);
  } else if (blob) offer(blob, name);
}

// Shows the finished video, with ways to keep it.
function offer(blob, name) {
  const save = $('downloadLink');
  // Free the previous video before offering the new one.
  if (save.href.startsWith('blob:')) URL.revokeObjectURL(save.href);
  save.href = URL.createObjectURL(blob);
  save.download = name;
  save.textContent = `Save (${(blob.size / 1e6).toFixed(1)} MB)`;
  save.onclick = platform.saveVideo ? (e) => {
    e.preventDefault();
    withButton(save, () => platform.saveVideo(blob, name), platform.SAVED);
  } : null;
  $('result').hidden = false;
  $('exportBtn').hidden = true;
  platform.haptic('success');
  $('frame').classList.remove('finished');
  void $('frame').offsetWidth;
  $('frame').classList.add('finished'); // a ring of light around it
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
  for (const id of ['playBtn', 'scrub', 'tapBtn']) $(id).disabled = on;
}

// Back to editing after a video was made.
export function hideResult() {
  if (state.exporting || starting) return;
  $('result').hidden = true;
  $('exportBtn').hidden = false;
}
