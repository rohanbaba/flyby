// Makes the pictures in README.md from the sample flights: npm run build:readme
// Needs ffmpeg. Run it again after changing the brand, a look or the interface.
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { chromium, webkit } from 'playwright';
import { serve } from '../test/browser/serve.js';

const run = promisify(execFile);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'docs/images');
const tmp = await mkdtemp(path.join(tmpdir(), 'flyby-readme-'));
const render = (...args) => run(process.execPath, ['src/render/cli.mjs', '--input', 'data/sample/sample-flights.csv', ...args], { cwd: root });
await mkdir(out, { recursive: true });

// The film at the top: a few seconds of a real render, as a small animation.
const HERO = { from: 4.2, seconds: 8, width: 840, fps: 15 };
async function hero() {
  const film = path.join(tmp, 'film.mp4');
  await render('--look', 'earth', '--camera', 'follow', '--title', '2026 in the air', '--height', '720', '--out', film);
  await run('ffmpeg', ['-loglevel', 'error', '-ss', `${HERO.from}`, '-t', `${HERO.seconds}`, '-i', film,
    '-vf', `fps=${HERO.fps},scale=${HERO.width}:-2:flags=lanczos`, path.join(tmp, 'film-%04d.png')]);
  const frames = (await readdir(tmp)).filter((f) => f.startsWith('film-')).sort();
  await writeFile(path.join(out, 'film.webp'), animated(await toWebp(frames, 0.6, false), 1000 / HERO.fps));
}

// Every look, side by side.
const LOOKS = [
  [['earth', 'Day & night'], ['clear', 'No clouds'], ['daylight', 'Daylight'], ['sunny', 'Clear day'], ['night', 'City lights'], ['terrain', 'Terrain'], ['relief', 'Relief']],
  [['neon', 'Dots'], ['outline', 'Outline'], ['hologram', 'Hologram'], ['hex', 'Hex tiles'], ['blueprint', 'Blueprint'], ['map', 'Country map']],
];
async function looks() {
  const T = 9; // seconds: over Europe, on the way to London
  const all = LOOKS.flat();
  const lane = async () => {
    for (let l; (l = all.shift()); ) await render('--look', l[0], '--camera', 'follow', '--format', 'feed', '--height', '540', '--hide', 'brand,title,stats,counter,progress,distance,airline,flightNumber,codes', '--stills', `${T}`, '--out', path.join(tmp, l[0]));
  };
  await Promise.all([lane(), lane(), lane()]);
  const pic = async (look) => {
    const [file] = (await readdir(path.join(tmp, look))).filter((f) => f.endsWith('.png'));
    return pathToFileURL(path.join(tmp, look, file)).href;
  };
  const rows = await Promise.all(LOOKS.map(async (row) => `<div>${(await Promise.all(row.map(async ([look, name]) => `<figure><i style="background-image:url('${await pic(look)}')"></i><figcaption>${name}</figcaption></figure>`))).join('')}</div>`));
  await page(`<style>div{display:flex;gap:14px;margin-bottom:16px}figure{flex:1;margin:0;font:600 17px Inter,system-ui;color:#7d8b99;text-align:center}
    i{display:block;height:250px;border-radius:14px;background:center 38%/cover;margin-bottom:10px}</style>${rows.join('')}`, 1400, 'looks.png');
}

// The interface on a phone, in four steps.
async function phones() {
  const s = await serve();
  const b = await webkit.launch();
  const c = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const p = await c.newPage();
  const shots = [];
  const shoot = async () => { const f = path.join(tmp, `phone-${shots.length}.png`); await p.screenshot({ path: f }); shots.push(f); };
  await p.goto(s.url);
  await p.waitForSelector('body.loaded');
  await p.waitForTimeout(1500);
  await shoot();
  await p.tap('#welcomeSkip');
  await p.waitForTimeout(800);
  await p.tap('#tabs [data-tab=flights]');
  await p.waitForTimeout(1200);
  await shoot();
  await p.tap('#tabs [data-tab=look]');
  await p.waitForTimeout(1800);
  await shoot();
  await p.tap('#sheetDone');
  await p.waitForTimeout(900);
  await p.tap('#exportBtn');
  await p.waitForFunction(() => +document.querySelector('#ring').getAttribute('aria-valuenow') >= 62, null, { timeout: 90000 });
  await shoot();
  await b.close();
  await s.close();
  await page(`<style>body{display:flex;align-items:flex-start;gap:34px;padding:10px}img{width:300px;border-radius:44px;border:9px solid #10161f;box-shadow:0 0 0 1.5px #4a5563}</style>
    ${shots.map((f) => `<img src="${pathToFileURL(f).href}">`).join('')}`, 1322, 'app.png');
}

// Draws a page with a see-through background, for GitHub's light and dark theme.
async function page(html, width, name) {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width, height: 100 }, deviceScaleFactor: 1.5 });
  const file = path.join(tmp, `${name}.html`);
  await writeFile(file, `<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;background:none}</style>${html}`);
  await p.goto(pathToFileURL(file).href, { waitUntil: 'networkidle' });
  await p.screenshot({ path: path.join(tmp, name), fullPage: true, omitBackground: true });
  await b.close();
  const [picture] = await toWebp([name], 0.86, true);
  await writeFile(path.join(out, name.replace('.png', '.webp')), picture.file);
}

// PNG files in, WebP out. The browser does it, because not every ffmpeg can.
async function toWebp(names, quality, alpha) {
  const b = await chromium.launch();
  const p = await b.newPage();
  const files = [];
  for (const name of names) {
    const png = (await readFile(path.join(tmp, name))).toString('base64');
    const [width, height, data] = await p.evaluate(async ([png, quality, alpha]) => {
      const img = new Image();
      img.src = `data:image/png;base64,${png}`;
      await img.decode();
      const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
      c.getContext('2d', { alpha }).drawImage(img, 0, 0);
      return [c.width, c.height, c.toDataURL('image/webp', quality).split(',')[1]];
    }, [png, quality, alpha]);
    files.push({ width, height, file: Buffer.from(data, 'base64') });
  }
  await b.close();
  return files;
}

// Joins still WebP pictures into one that plays forever (the WebP container
// format: https://developers.google.com/speed/webp/docs/riff_container).
function animated(frames, ms) {
  const u = (value, bytes) => { const b = Buffer.alloc(bytes); b.writeUIntLE(value, 0, bytes); return b; };
  const chunk = (id, ...parts) => {
    const data = Buffer.concat(parts);
    return Buffer.concat([Buffer.from(id), u(data.length, 4), data, Buffer.alloc(data.length % 2)]);
  };
  const size = ({ width, height }) => [u(width - 1, 3), u(height - 1, 3)];
  const picture = (file) => {
    for (let at = 12; at < file.length; ) {
      const next = at + 8 + file.readUInt32LE(at + 4) + (file.readUInt32LE(at + 4) % 2);
      if (/^VP8[ L]$/.test(file.toString('latin1', at, at + 4))) return file.subarray(at, next);
      at = next;
    }
    throw new Error('no picture in the WebP file');
  };
  const NO_BLEND = 2;
  const body = Buffer.concat([
    chunk('VP8X', Buffer.from([2, 0, 0, 0]), ...size(frames[0])), // 2: animated
    chunk('ANIM', u(0, 4), u(0, 2)), // no background, forever
    ...frames.map((f) => chunk('ANMF', u(0, 6), ...size(f), u(Math.round(ms), 3), Buffer.from([NO_BLEND]), picture(f.file))),
  ]);
  return Buffer.concat([Buffer.from('RIFF'), u(body.length + 4, 4), Buffer.from('WEBP'), body]);
}

const only = process.argv[2];
for (const [name, make] of Object.entries({ hero, looks, phones })) if (!only || only === name) { await make(); console.log('made', name); }
await rm(tmp, { recursive: true });
