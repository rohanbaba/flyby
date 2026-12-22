#!/usr/bin/env node
// Flyby renderer.
//
//   npm run render -- --input data/private/flights.csv --year 2026
//   npm run render -- --input data/sample/sample-flights.csv --look earth --format 9:16
//   npm run render -- --input ... --stills 5,12,30     (quick PNG frames)
//
// Run with --help for every option.
import { readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import * as esbuild from 'esbuild';
import { chromium } from 'playwright';
import { parseFlights, filterFlights, summarize, describeSummary } from '../ingest/flights.js';
import { buildTimeline, CAMERAS, SPEED_RANGE } from '../scenes/timeline.js';
import { LOOKS, LOOK_ALIASES, PALETTES, THEMES, COLOR_PARTS, partsFor, parseHex, resolveLook, needsDots, needsWorld } from '../scenes/looks.js';
import { DEFAULT_SHOW, SHOW_LABELS } from '../scenes/options.js';
import { frameSize } from '../scenes/formats.js';

// Problems with the input or options print one clear line, not a stack trace.
// Set FLYBY_DEBUG=1 to see the full trace.
for (const ev of ['uncaughtException', 'unhandledRejection']) {
  process.on(ev, (e) => {
    console.error(`\nflyby: ${e?.message || e}`);
    if (process.env.FLYBY_DEBUG) console.error(e?.stack);
    process.exit(1);
  });
}

// Paths are shown relative to the current folder when inside it.
const shown = (p) => (path.relative(process.cwd(), p).startsWith('..') ? p : path.relative(process.cwd(), p));
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const HELP = `Flyby: turn your flight history into a cinematic video.

Options:
  --input <file>      flight CSV (Flighty export or Flyby format)  [required]
  --year <yyyy>       only flights in this year
  --from <date>       only flights on or after this date (YYYY-MM-DD)
  --to <date>         only flights on or before this date
  --trip <name>       only flights tagged with this trip
  --title <text>      title shown at the start and end
  --look <name>       the kind of globe (default neon):
${Object.entries(LOOKS).map(([k, v]) => `                        ${k.padEnd(10)} ${v.about}`).join('\n')}
  --color <name>      color preset (default: the look's own colors):
                      ${Object.keys(PALETTES).join(' | ')}
  --custom <list>     change single colors, for example route=ff0055,plane=ffffff
                      parts: ${Object.keys(COLOR_PARTS).join(', ')}
                      (land and sea only for looks that are drawn, not photos)
  --theme <name>      dark | light   (default dark)
  --marker <name>     plane | dot | rocket | paper | bird | hero   (default plane)
  --format <name>     wide (16:9) | reel (9:16, Reels/Stories/TikTok/Shorts)
                      | feed (4:5, Instagram feed) | square (1:1)
                      | any ratio like 21:9 or 3:4   (default wide)
  --size <WxH>        exact pixel size, e.g. 1080x1920 (overrides --format)
  --height <px>       short side in pixels (default 1080)
  --fps <n>           frames per second (default 30)
  --max <seconds>     target maximum length (default 90)
  --speed <n>         flight speed: 0.5 is half as fast, 2 is twice as fast
                      (default 1; slower videos can go past --max)
  --camera <name>     route (frames each route) | follow (travels with the
                      plane, no pause between flights)   (default route)
  --out <file>        output path (default output/flyby-<look>-<format>.mp4)
  --stills <t,t,...>  render PNG frames at these times (seconds) instead of a video
                      (into output/, or the folder given with --out)

What's on screen:
  --show <items>      turn items on, comma separated
  --hide <items>      turn items off, comma separated
                      items: ${Object.keys(SHOW_LABELS).join(', ')}
                      (on by default: all except date; safeArea is for reels only)
  --names <style>     route names: city (Mumbai) | airport (full name) | code (BOM)
  --airline <style>   airline as: name (IndiGo 6E5099) | code (6E5099)
  --brand <style>     Flyby mark as: logo | text   (hide it with --hide brand)
  --units <unit>      km | mi
`;

const { values: args } = parseArgs({
  allowNegative: true,
  options: {
    input: { type: 'string' }, year: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' },
    trip: { type: 'string' }, title: { type: 'string' }, look: { type: 'string', default: 'neon' }, color: { type: 'string' }, custom: { type: 'string' }, marker: { type: 'string', default: 'plane' },
    format: { type: 'string', default: 'wide' }, size: { type: 'string' }, height: { type: 'string', default: '1080' },
    fps: { type: 'string', default: '30' }, max: { type: 'string', default: '90' }, speed: { type: 'string', default: '1' }, camera: { type: 'string', default: 'route' },
    out: { type: 'string' }, stills: { type: 'string' }, help: { type: 'boolean' },
    show: { type: 'string' }, hide: { type: 'string' }, names: { type: 'string' }, units: { type: 'string' },
    theme: { type: 'string', default: 'dark' }, airline: { type: 'string' }, brand: { type: 'string' },
  },
});
if (args.help || !args.input) {
  console.log(HELP);
  process.exit(args.help ? 0 : 1);
}
// Names are not case sensitive: --look Neon works.
for (const k of ['look', 'color', 'marker', 'camera', 'theme', 'format', 'names', 'airline', 'brand', 'units']) {
  if (typeof args[k] === 'string') args[k] = args[k].trim().toLowerCase();
}
// A number option, checked: must be a finite number within [min, max].
function num(name, min, max = Infinity) {
  const v = Number(args[name]);
  if (args[name] === undefined || args[name] === '' || !Number.isFinite(v) || v < min || v > max) {
    throw new Error(`--${name} must be a number from ${min}${max === Infinity ? ' up' : ` to ${max}`} (got "${args[name]}")`);
  }
  return v;
}
const fps = num('fps', 1, 120);
const maxLen = num('max', 5);
const shortSide = num('height', 144, 4320);
const speed = num('speed', ...SPEED_RANGE);
if (!CAMERAS.includes(args.camera)) throw new Error(`Unknown camera "${args.camera}". Try: ${CAMERAS.join(', ')}`);
const MARKER_NAMES = ['plane', 'dot', 'rocket', 'paper', 'bird', 'hero'];
if (!MARKER_NAMES.includes(args.marker)) throw new Error(`Unknown marker "${args.marker}". Try: ${MARKER_NAMES.join(', ')}`);
if (!LOOKS[args.look] && !LOOK_ALIASES[args.look]) throw new Error(`Unknown look "${args.look}". Try: ${Object.keys(LOOKS).join(', ')}`);
if (args.color && !PALETTES[args.color]) throw new Error(`Unknown color "${args.color}". Try: ${Object.keys(PALETTES).join(', ')}`);
const colors = {};
for (const item of (args.custom || '').split(',').map((x) => x.trim()).filter(Boolean)) {
  const [name, value] = item.split('=').map((x) => x.trim());
  const part = Object.keys(COLOR_PARTS).find((k) => k.toLowerCase() === name.toLowerCase());
  if (!part) throw new Error(`Unknown color part "${name}". Try: ${Object.keys(COLOR_PARTS).join(', ')}`);
  colors[part] = parseHex(value);
  if (!colors[part]) throw new Error(`--custom ${name} needs a color like ff0055 (got "${value ?? ''}")`);
  if (!partsFor(args.look).includes(part)) console.warn(`  note: "${args.look}" is a photo, so its ${part} color cannot change`);
}
if (!THEMES.includes(args.theme)) throw new Error(`Unknown theme "${args.theme}". Try: ${THEMES.join(', ')}`);

// ---- What to show ----------------------------------------------------------
const ALIASES = { dates: 'date', flight: 'flightNumber', 'flight-number': 'flightNumber', flightnumber: 'flightNumber', code: 'codes', label: 'labels', bar: 'progress', totals: 'stats' };
const show = { ...DEFAULT_SHOW };
for (const [list, on] of [[args.show, true], [args.hide, false]]) {
  for (let item of (list || '').split(',').map((x) => x.trim()).filter(Boolean)) {
    item = ALIASES[item.toLowerCase()] || item;
    if (!(item in SHOW_LABELS)) throw new Error(`Unknown item "${item}". Try: ${Object.keys(SHOW_LABELS).join(', ')}`);
    show[item] = on;
  }
}
if (args.names) {
  if (!['city', 'airport', 'code'].includes(args.names)) throw new Error('--names must be city, airport or code');
  show.names = args.names;
}
if (args.airline) {
  if (!['name', 'code'].includes(args.airline)) throw new Error('--airline must be name or code');
  show.airlineAs = args.airline;
}
if (args.brand) {
  if (!['logo', 'text'].includes(args.brand)) throw new Error('--brand must be logo or text');
  show.brandStyle = args.brand;
}
if (args.units) {
  if (!['km', 'mi'].includes(args.units)) throw new Error('--units must be km or mi');
  show.units = args.units;
}

// ---- Data -----------------------------------------------------------------
const airports = JSON.parse(await readFile(path.join(ROOT, 'data/generated/airports.json'), 'utf8'));
if (!existsSync(args.input)) throw new Error(`Cannot find the input file "${args.input}"`);
const { flights: all, skipped } = parseFlights(await readFile(args.input, 'utf8'), airports);
for (const s of skipped) console.warn(`  skipped line ${s.line}: ${s.reason}`);
if (args.year && !/^\d{4}$/.test(args.year)) throw new Error(`--year must look like 2026 (got "${args.year}")`);
for (const k of ['from', 'to']) {
  if (args[k] && !/^\d{4}-\d{2}-\d{2}$/.test(args[k])) throw new Error(`--${k} must look like 2026-03-01 (got "${args[k]}")`);
}
const range = args.year ? { from: `${args.year}-01-01`, to: `${args.year}-12-31` } : {};
const flights = filterFlights(all, { from: args.from || range.from, to: args.to || range.to, trip: args.trip });
if (!flights.length) {
  const yrs = [...new Set(all.map((f) => f.date.slice(0, 4)))].sort();
  throw new Error(`No flights match those filters. The file has flights in ${yrs.join(', ') || 'no year'}.`);
}

const years = [...new Set(flights.map((f) => f.date.slice(0, 4)))];
const summary = summarize(flights);
const title = args.title || (args.trip ? args.trip : years.length === 1 ? `${years[0]} in the air` : `${years[0]} to ${years.at(-1)}`);
const subtitle = describeSummary(summary);
const timeline = buildTimeline(flights, { maxDuration: maxLen, speed, camera: args.camera });
console.log(`${flights.length} ${flights.length === 1 ? 'flight' : 'flights'}, ${summary.km.toLocaleString()} km, video ${timeline.duration.toFixed(1)}s`);
if (timeline.duration > maxLen + 0.5) {
  console.warn(`  note: ${flights.length} flights${speed === 1 ? '' : ` at ${speed}x speed`} need ${Math.ceil(timeline.duration - 0.01)}s, longer than --max ${maxLen}`);
}

// Stills: times in seconds, each within the video.
const stills = args.stills?.split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
  const t = Number(x);
  if (!Number.isFinite(t) || t < 0) throw new Error(`--stills takes times in seconds like 5,20,60 (got "${x}")`);
  if (t > timeline.duration) throw new Error(`--stills ${x} is past the end of the video (${timeline.duration.toFixed(1)}s)`);
  return t;
});
if (args.stills !== undefined && !stills.length) throw new Error('--stills takes times in seconds like 5,20,60');

// ffmpeg: FLYBY_FFMPEG, then the one on PATH, then the usual Homebrew places.
// Each candidate is run once to make sure it actually works.
let FFMPEG = null;
if (!stills) {
  for (const c of [process.env.FLYBY_FFMPEG, 'ffmpeg', '/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].filter(Boolean)) {
    if (spawnSync(c, ['-version'], { stdio: 'ignore' }).status === 0) { FFMPEG = c; break; }
  }
  if (!FFMPEG) throw new Error('ffmpeg is missing or broken. Install it (brew install ffmpeg) or set FLYBY_FFMPEG to its path.');
}

// ---- Frame size -----------------------------------------------------------
const [width, height] = frameSize(args.format, shortSide, args.size);
if (width < 64 || height < 64 || width > 8192 || height > 8192) throw new Error(`Frame size ${width}x${height} is out of range (64 to 8192 pixels a side)`);

// ---- Serve the scene ------------------------------------------------------
const bundle = await esbuild.build({
  entryPoints: [path.join(ROOT, 'src/scenes/main.js')],
  bundle: true, write: false, format: 'iife', minify: true, logLevel: 'error',
});
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (url === '/__bundle.js') return res.end(bundle.outputFiles[0].contents);
  const file = path.join(ROOT, url === '/' ? 'src/scenes/index.html' : url);
  if (!file.startsWith(ROOT + path.sep)) return res.writeHead(403).end();
  try {
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

// Use the system's preinstalled Chromium if there is one.
const preinstalled = '/opt/pw-browsers/chromium';
// Macs render on the GPU through Metal; elsewhere fall back to the software
// renderer, which works on any machine (including servers with no GPU).
const gpuArgs = process.platform === 'darwin'
  ? ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({
  ...(process.env.FLYBY_CHROMIUM ? { executablePath: process.env.FLYBY_CHROMIUM } : {}),
  args: gpuArgs,
}).catch(async (e) => {
  if (existsSync(preinstalled)) return chromium.launch({ executablePath: preinstalled, args: gpuArgs });
  throw e;
});
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.error('page error:', e.message));
page.on('console', (m) => m.type() === 'error' && console.error('page:', m.text()));
await page.goto(base);
const data = async (name) => JSON.parse(await readFile(path.join(ROOT, 'data/generated', name), 'utf8'));
const landDots = needsDots(args.look) ? await data('land-dots.json') : [];
const world = needsWorld(args.look) ? await data('world.json') : null;
// Send only what the page needs.
const slim = flights.map((f) => ({
  date: f.date, from: f.from, to: f.to, km: f.km, airline: f.airline, airlineCode: f.airlineCode, flight: f.flight,
  fromAirport: { lat: f.fromAirport.lat, lon: f.fromAirport.lon, city: f.fromAirport.city, name: f.fromAirport.name, cc: f.fromAirport.cc },
  toAirport: { lat: f.toAirport.lat, lon: f.toAirport.lon, city: f.toAirport.city, name: f.toAirport.name, cc: f.toAirport.cc },
}));
await page.evaluate(async (cfg) => {
  await window.flyby.setup(cfg);
}, { width, height, look: args.look, color: args.color, colors, theme: args.theme, marker: args.marker, show, flights: slim, timeline, summary, title, subtitle, landDots, world, assetBase: '/assets/earth' });

// A chosen background can switch the theme, so name files after the result.
const theme = resolveLook(args.look, args.theme, args.color, colors).theme;
const fmtName = (args.color ? `${args.color}-` : '') + (Object.keys(colors).length ? 'custom-' : '') + (args.size || `${args.format.replace(':', 'x')}`) + (theme === 'light' ? '-light' : '') + (args.camera === 'follow' ? '-follow' : '') + (speed === 1 ? '' : `-${speed}x`);
await mkdir(path.join(ROOT, 'output'), { recursive: true });

if (stills) {
  const dir = args.out ? path.resolve(args.out) : path.join(ROOT, 'output');
  await mkdir(dir, { recursive: true });
  for (const t of stills) {
    await page.evaluate((t) => window.flyby.renderAt(t), t);
    const file = path.join(dir, `still-${args.look}-${fmtName}-${t}s.png`);
    await page.screenshot({ path: file });
    console.log(`wrote ${shown(file)}`);
  }
} else {
  const out = path.resolve(args.out || path.join(ROOT, 'output', `flyby-${args.look}-${fmtName}.mp4`));
  await mkdir(path.dirname(out), { recursive: true });
  const frames = Math.ceil(timeline.duration * fps);
  const ff = spawn(FFMPEG, [
    '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  let ffDone = false;
  const done = new Promise((resolve, reject) => ff.on('close', (c) => {
    ffDone = true;
    c === 0 ? resolve() : reject(new Error(`ffmpeg stopped with an error (exit ${c}); see its message above`));
  }));
  // If ffmpeg stops early, writing to it fails: let `done` report why.
  ff.stdin.on('error', () => {});
  const started = Date.now();
  for (let i = 0; i < frames; i++) {
    await page.evaluate((t) => window.flyby.renderAt(t), i / fps);
    const buf = await page.screenshot({ type: 'jpeg', quality: 95 });
    if (ffDone) break;
    if (!ff.stdin.write(buf)) await Promise.race([new Promise((r) => ff.stdin.once('drain', r)), done]);
    if (i % fps === 0 || i === frames - 1) {
      const rate = (i + 1) / ((Date.now() - started) / 1000);
      process.stdout.write(`\r  frame ${i + 1}/${frames}  (${rate.toFixed(1)} fps, ~${Math.round((frames - i) / rate)}s left)   `);
    }
  }
  ff.stdin.end();
  await done;
  console.log(`\nwrote ${shown(out)}`);
}

await browser.close();
server.close();
