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
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import * as esbuild from 'esbuild';
import { chromium } from 'playwright';
import { parseFlights, filterFlights, summarize } from '../ingest/flights.js';
import { buildTimeline } from '../scenes/timeline.js';
import { LOOKS } from '../scenes/looks.js';
import { DEFAULT_SHOW, SHOW_LABELS } from '../scenes/options.js';
import { frameSize } from '../scenes/formats.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const HELP = `Flyby: turn your flight history into a cinematic video.

Options:
  --input <file>      flight CSV (Flighty export or Flyby format)  [required]
  --year <yyyy>       only flights in this year
  --from <date>       only flights on or after this date (YYYY-MM-DD)
  --to <date>         only flights on or before this date
  --trip <name>       only flights tagged with this trip
  --title <text>      title shown at the start and end
  --look <name>       ${Object.keys(LOOKS).join(' | ')}   (default neon)
  --marker <name>     plane | dot | rocket | paper | bird | hero   (default plane)
  --format <name>     wide (16:9) | reel (9:16, Reels/Stories/TikTok/Shorts)
                      | feed (4:5, Instagram feed) | square (1:1)
                      | any ratio like 21:9 or 3:4   (default wide)
  --size <WxH>        exact pixel size, e.g. 1080x1920 (overrides --format)
  --height <px>       short side in pixels (default 1080)
  --fps <n>           frames per second (default 30)
  --max <seconds>     target maximum length (default 90)
  --out <file>        output path (default output/flyby-<look>-<format>.mp4)
  --stills <t,t,...>  render PNG frames at these times (seconds) instead of a video

What's on screen:
  --show <items>      turn items on, comma separated
  --hide <items>      turn items off, comma separated
                      items: ${Object.keys(SHOW_LABELS).join(', ')}
                      (on by default: all except date)
  --names <style>     route names: city (Mumbai) | airport (full name) | code (BOM)
  --units <unit>      km | mi
`;

const { values: args } = parseArgs({
  options: {
    input: { type: 'string' }, year: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' },
    trip: { type: 'string' }, title: { type: 'string' }, look: { type: 'string', default: 'neon' }, marker: { type: 'string', default: 'plane' },
    format: { type: 'string', default: 'wide' }, size: { type: 'string' }, height: { type: 'string', default: '1080' },
    fps: { type: 'string', default: '30' }, max: { type: 'string', default: '90' },
    out: { type: 'string' }, stills: { type: 'string' }, help: { type: 'boolean' },
    show: { type: 'string' }, hide: { type: 'string' }, names: { type: 'string' }, units: { type: 'string' },
  },
});
if (args.help || !args.input) {
  console.log(HELP);
  process.exit(args.help ? 0 : 1);
}
const MARKER_NAMES = ['plane', 'dot', 'rocket', 'paper', 'bird', 'hero'];
if (!MARKER_NAMES.includes(args.marker)) throw new Error(`Unknown marker "${args.marker}". Try: ${MARKER_NAMES.join(', ')}`);
if (!LOOKS[args.look]) throw new Error(`Unknown look "${args.look}". Try: ${Object.keys(LOOKS).join(', ')}`);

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
if (args.units) {
  if (!['km', 'mi'].includes(args.units)) throw new Error('--units must be km or mi');
  show.units = args.units;
}

// ---- Data -----------------------------------------------------------------
const airports = JSON.parse(await readFile(path.join(ROOT, 'data/generated/airports.json'), 'utf8'));
const { flights: all, skipped } = parseFlights(await readFile(args.input, 'utf8'), airports);
for (const s of skipped) console.warn(`  skipped line ${s.line}: ${s.reason}`);
const range = args.year ? { from: `${args.year}-01-01`, to: `${args.year}-12-31` } : {};
const flights = filterFlights(all, { from: args.from || range.from, to: args.to || range.to, trip: args.trip });
if (!flights.length) throw new Error('No flights match those filters.');

const years = [...new Set(flights.map((f) => f.date.slice(0, 4)))];
const summary = summarize(flights);
const title = args.title || (args.trip ? args.trip : years.length === 1 ? `${years[0]} in the air` : `${years[0]} to ${years.at(-1)}`);
const subtitle = `${summary.flights} flights  ·  ${summary.countries} ${summary.countries === 1 ? 'country' : 'countries'}`;
const timeline = buildTimeline(flights, { maxDuration: +args.max });
console.log(`${flights.length} flights, ${summary.km.toLocaleString()} km, video ${timeline.duration.toFixed(1)}s`);

// ---- Frame size -----------------------------------------------------------
const [width, height] = frameSize(args.format, +args.height, args.size);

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
const landDots = args.look && LOOKS[args.look].globe === 'dots'
  ? JSON.parse(await readFile(path.join(ROOT, 'data/generated/land-dots.json'), 'utf8'))
  : [];
// Send only what the page needs.
const slim = flights.map((f) => ({
  date: f.date, from: f.from, to: f.to, km: f.km, airline: f.airline, flight: f.flight,
  fromAirport: { lat: f.fromAirport.lat, lon: f.fromAirport.lon, city: f.fromAirport.city, name: f.fromAirport.name, cc: f.fromAirport.cc },
  toAirport: { lat: f.toAirport.lat, lon: f.toAirport.lon, city: f.toAirport.city, name: f.toAirport.name, cc: f.toAirport.cc },
}));
await page.evaluate(async (cfg) => {
  await window.flyby.setup(cfg);
}, { width, height, look: args.look, marker: args.marker, show, flights: slim, timeline, summary, title, subtitle, landDots, assetBase: '/assets/earth' });

const fmtName = args.size || `${args.format.replace(':', 'x')}`;
await mkdir(path.join(ROOT, 'output'), { recursive: true });

if (args.stills) {
  for (const t of args.stills.split(',').map(Number)) {
    await page.evaluate((t) => window.flyby.renderAt(t), t);
    const file = path.join(ROOT, 'output', `still-${args.look}-${fmtName}-${t}s.png`);
    await page.screenshot({ path: file });
    console.log(`wrote ${path.relative(ROOT, file)}`);
  }
} else {
  const fps = +args.fps;
  const out = args.out || path.join(ROOT, 'output', `flyby-${args.look}-${fmtName}.mp4`);
  const frames = Math.ceil(timeline.duration * fps);
  const ff = spawn('ffmpeg', [
    '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((resolve, reject) => ff.on('close', (c) => (c === 0 ? resolve() : reject(new Error(`ffmpeg exited ${c}`)))));
  const started = Date.now();
  for (let i = 0; i < frames; i++) {
    await page.evaluate((t) => window.flyby.renderAt(t), i / fps);
    const buf = await page.screenshot({ type: 'jpeg', quality: 95 });
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    if (i % fps === 0 || i === frames - 1) {
      const rate = (i + 1) / ((Date.now() - started) / 1000);
      process.stdout.write(`\r  frame ${i + 1}/${frames}  (${rate.toFixed(1)} fps, ~${Math.round((frames - i) / rate)}s left)   `);
    }
  }
  ff.stdin.end();
  await done;
  console.log(`\nwrote ${path.relative(process.cwd(), out)}`);
}

await browser.close();
server.close();
