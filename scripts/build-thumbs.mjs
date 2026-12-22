// Renders the small look pictures used by the web app into web/thumbs/.
// Run after changing a look: npm run build:thumbs (needs ffmpeg).
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { LOOKS } from '../src/scenes/looks.js';
import { SHOW_LABELS } from '../src/scenes/options.js';

const run = promisify(execFile);
const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'web/thumbs');
await mkdir(out, { recursive: true });
const ffmpeg = process.env.FLYBY_FFMPEG || 'ffmpeg';

async function thumb(look) {
  const dir = await mkdtemp(path.join(tmpdir(), 'flyby-thumb-'));
  await run('node', [path.join(root, 'src/render/cli.mjs'), '--input', path.join(root, 'data/sample/sample-flights.csv'),
    '--look', look, '--size', '480x480', '--stills', '26', '--hide', Object.keys(SHOW_LABELS).join(','), '--out', dir]);
  const [png] = await readdir(dir);
  await run(ffmpeg, ['-loglevel', 'error', '-y', '-i', path.join(dir, png), '-vf', 'crop=400:400:40:0,scale=200:200:flags=lanczos', '-q:v', '4', path.join(out, `${look}.jpg`)]);
  await rm(dir, { recursive: true });
}
const names = Object.keys(LOOKS);
for (let i = 0; i < names.length; i += 4) await Promise.all(names.slice(i, i + 4).map(thumb));
console.log(`web/thumbs: ${names.length} looks`);
