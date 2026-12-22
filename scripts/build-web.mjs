// Builds the web app into site/ (a static folder for GitHub Pages).
import { build } from 'esbuild';
import { cp, mkdir, rm } from 'node:fs/promises';

const root = new URL('..', import.meta.url);
const out = new URL('site/', root);
const from = (p) => new URL(p, root);

await rm(out, { recursive: true, force: true });
await mkdir(new URL('fonts/', out), { recursive: true });
await mkdir(new URL('data/', out), { recursive: true });

await build({
  entryPoints: [from('web/app.js').pathname],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['chrome100', 'safari16', 'firefox110'],
  outfile: new URL('app.js', out).pathname,
  logLevel: 'warning',
});

const copies = [
  ['web/index.html', 'index.html'],
  ['web/style.css', 'style.css'],
  ['web/thumbs', 'thumbs'],
  ['assets/earth', 'assets/earth'],
  ['data/generated/airports.json', 'data/airports.json'],
  ['data/generated/land-dots.json', 'data/land-dots.json'],
  ['data/generated/world.json', 'data/world.json'],
  ['data/sample/sample-flights.csv', 'data/sample-flights.csv'],
  ['node_modules/@fontsource/inter/files/inter-latin-400-normal.woff2', 'fonts/inter-latin-400-normal.woff2'],
  ['node_modules/@fontsource/inter/files/inter-latin-500-normal.woff2', 'fonts/inter-latin-500-normal.woff2'],
  ['node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-500-normal.woff2', 'fonts/space-grotesk-latin-500-normal.woff2'],
  ['node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-700-normal.woff2', 'fonts/space-grotesk-latin-700-normal.woff2'],
];
for (const [src, dst] of copies) await cp(from(src), new URL(dst, out), { recursive: true });
// Tell GitHub Pages not to run Jekyll over the folder.
await cp(from('web/index.html'), new URL('404.html', out));
await import('node:fs/promises').then((fs) => fs.writeFile(new URL('.nojekyll', out), ''));
console.log('built site/');
