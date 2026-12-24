// Turns drawn frames into an MP4, with the phone's or computer's own video
// encoder. Knows nothing about the page or about flights.
import { Muxer, StreamTarget } from 'mp4-muxer';

const QUEUE = 6; // frames waiting in the encoder before the next one is drawn
const AHEAD = 3; // pictures under way at once, see record()
const STALLED = 20000; // ms without any progress before giving up

// Encodes a few plain frames, the way a recording does. Some phones say yes to
// a setup that then never gives a frame back.
async function worksHere(config, fps) {
  let failed = false;
  let encoder = null;
  try {
    encoder = new VideoEncoder({ output: () => {}, error: () => (failed = true) });
    encoder.configure(config);
    const c = document.createElement('canvas');
    c.width = config.width;
    c.height = config.height;
    const ctx = c.getContext('2d');
    for (let i = 0; i < QUEUE + 6; i++) {
      ctx.fillStyle = `hsl(${i * 30}, 60%, 40%)`;
      ctx.fillRect(0, 0, c.width, c.height);
      const frame = new VideoFrame(c, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(frame, { keyFrame: i === 0 });
      frame.close();
    }
    const until = performance.now() + 2500;
    while (encoder.encodeQueueSize > QUEUE && !failed && performance.now() < until) await new Promise((r) => setTimeout(r, 10));
    return !failed && encoder.encodeQueueSize <= QUEUE;
  } catch {
    return false;
  } finally {
    if (encoder && encoder.state !== 'closed') encoder.close();
  }
}

// What to try, best first. Safari's encoder says yes to "quality" and then
// hangs, so there every setup is tried in "realtime" before that.
const CODECS = [
  ['avc', 'avc1.640028'], ['avc', 'avc1.640032'], ['avc', 'avc1.4d0028'], ['avc', 'avc1.42e032'],
  ['vp9', 'vp09.00.40.08'], ['av1', 'av01.0.08M.08'],
];
const SETUPS = /Apple/.test(navigator.vendor)
  ? ['realtime', 'quality'].flatMap((mode) => CODECS.map((c) => [...c, mode]))
  : CODECS.flatMap((c) => ['quality', 'realtime'].map((mode) => [...c, mode]));
const tested = new Map(); // what works at each video size, found once

export async function pickCodec(width, height, bitrate, fps) {
  if (typeof VideoEncoder === 'undefined') return null;
  const key = `${width}x${height}`;
  const known = tested.get(key);
  for (const setup of known ? [known] : SETUPS) {
    const [muxCodec, codec, latencyMode] = setup;
    const config = { codec, width, height, bitrate, bitrateMode: 'variable', latencyMode, framerate: fps };
    try {
      const { supported } = await VideoEncoder.isConfigSupported(config);
      if (!supported || (!known && !(await worksHere(config, fps)))) continue;
      tested.set(key, setup);
      return { muxCodec, config };
    } catch {
      /* try the next one */
    }
  }
  return null;
}

// Collects the file as it is written. Finished parts become Blobs, which the
// system can keep out of memory, so a long video needs little more than a
// short one. Only the start stays open: the index is filled in there last.
function collector(headSize) {
  const PART = 4 * 1024 * 1024;
  const head = new Uint8Array(headSize);
  let headUsed = 0;
  const parts = [];
  let part = new Uint8Array(PART);
  let used = 0;
  let end = headSize; // where the next byte after the head belongs
  const seal = () => {
    if (used) parts.push(new Blob([part.slice(0, used)]));
    used = 0;
  };
  return {
    write(data, position) {
      if (position < headSize) {
        const n = Math.min(data.length, headSize - position);
        head.set(data.subarray(0, n), position);
        headUsed = Math.max(headUsed, position + n);
        data = data.subarray(n);
        position += n;
      }
      if (!data.length) return;
      if (position !== end) throw new Error('the video file was written out of order');
      end += data.length;
      while (data.length) {
        const n = Math.min(data.length, PART - used);
        part.set(data.subarray(0, n), used);
        used += n;
        data = data.subarray(n);
        if (used === PART) seal();
      }
    },
    finish() {
      seal();
      return new Blob([head.subarray(0, headUsed), ...parts], { type: 'video/mp4' });
    },
  };
}

// Records `frames` frames. drawFrame(i, ctx) draws one onto the canvas it is
// given. Reading a picture that was just drawn means waiting for the graphics
// chip, so there are a few canvases in turn, and each is read a little later,
// when it is long done. That alone saves a third of the time on iPhones. Returns
// the finished file, or null when stopped() said to stop. Throws when the
// encoder fails or stops answering.
export async function record({ codec, frames, fps, drawFrame, stopped, onProgress }) {
  const { width, height } = codec.config;
  let failed = null;
  let answered = performance.now();
  const file = collector(Math.max(1 << 20, frames * 64));
  const muxer = new Muxer({
    target: new StreamTarget({ onData: (data, position) => file.write(data, position) }),
    video: { codec: codec.muxCodec, width, height, frameRate: fps },
    // Room for the index at the start, so the video plays before it has loaded.
    fastStart: { expectedVideoChunks: frames },
  });
  const canvases = Array.from({ length: AHEAD }, () => {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    return c.getContext('2d', { alpha: false });
  });
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      answered = performance.now();
      try {
        muxer.addVideoChunk(chunk, meta);
      } catch (e) {
        failed ||= e;
      }
    },
    error: (e) => { failed ||= e; },
  });
  // Waits for something the encoder does, but never forever. Time spent in
  // the background doesn't count: the page sleeps there.
  const waitFor = async (done) => {
    let looked = performance.now();
    answered = looked;
    while (!done() && !failed && !stopped()) {
      await new Promise((r) => {
        const timer = setTimeout(r, 50);
        encoder.addEventListener('dequeue', () => { clearTimeout(timer); r(); }, { once: true });
        if (encoder.encodeQueueSize <= QUEUE) setTimeout(r, 4);
      });
      const now = performance.now();
      if (document.hidden || now - looked > 3000) answered = now; // it slept
      looked = now;
      if (performance.now() - answered > STALLED) throw new Error('the video encoder stopped responding');
    }
    if (failed) throw failed;
  };
  try {
    encoder.configure(codec.config);
    for (let n = 0; n < frames + AHEAD - 1 && !stopped(); n++) {
      if (n < frames) drawFrame(n, canvases[n % AHEAD]);
      const i = n - AHEAD + 1; // the picture that is ready by now
      if (i < 0) continue;
      const frame = new VideoFrame(canvases[i % AHEAD].canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      try {
        encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      } finally {
        frame.close();
      }
      await waitFor(() => encoder.encodeQueueSize <= QUEUE);
      if (i % 10 === 0) {
        onProgress((i + 1) / frames);
        await new Promise((r) => setTimeout(r, 0)); // keep the page responsive
      }
    }
    if (stopped()) return null;
    let flushed = false;
    encoder.flush().then(() => { flushed = true; }, (e) => { failed ||= e; });
    await waitFor(() => flushed);
    if (stopped()) return null;
    muxer.finalize();
    return file.finish();
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
}
