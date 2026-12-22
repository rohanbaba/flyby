// Builds the web app into site/ (a static folder for GitHub Pages), or with
// --app into app/www/ for the iPhone and Android app.
import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';

const root = new URL('..', import.meta.url);
const forApp = process.argv.includes('--app');
const out = new URL(forApp ? 'app/www/' : 'site/', root);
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
  // The app saves and shares through the phone instead of the browser.
  plugins: forApp ? [{
    name: 'app-platform',
    setup: (b) => b.onResolve({ filter: /^\.\/platform\.js$/ }, () => ({ path: from('app/platform.js').pathname })),
  }] : [],
});

const copies = [
  ['web/index.html', 'index.html'],
  ['web/style.css', 'style.css'],
  ['web/privacy.html', 'privacy.html'],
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
if (forApp) {
  // The app may only load its own files: a guarantee that nothing is sent out.
  const policy = "default-src 'self' 'unsafe-inline' blob: data:; connect-src 'self' blob: data:";
  for (const page of ['index.html', 'privacy.html']) {
    const html = await readFile(new URL(page, out), 'utf8');
    await writeFile(new URL(page, out), html.replace('<html lang="en">', '<html lang="en" class="app">')
      .replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${policy}">`));
  }
} else {
  await cp(from('web/index.html'), new URL('404.html', out));
  // Tell GitHub Pages not to run Jekyll over the folder.
  await writeFile(new URL('.nojekyll', out), '');
}
console.log(`built ${forApp ? 'app/www' : 'site'}/`);
