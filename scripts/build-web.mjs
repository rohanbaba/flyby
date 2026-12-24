// Builds the web app into site/ (a static folder for GitHub Pages), or with
// --app into app/www/ for the iPhone and Android app.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { COLORS } from '../src/brand.js';
import { brandCss } from '../src/scenes/brand.js';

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
  define: { __VERSION__: JSON.stringify(JSON.parse(await readFile(from('package.json'), 'utf8')).version) },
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
  ['assets/brand/flyby-app-icon.png', 'icon.png'],
  ['assets/earth', 'assets/earth'],
  ['data/generated/airports.json', 'data/airports.json'],
  ['data/generated/land-dots.json', 'data/land-dots.json'],
  ['data/generated/world.json', 'data/world.json'],
  ['data/sample/sample-flights.csv', 'data/sample-flights.csv'],
  ['node_modules/@fontsource/inter/files/inter-latin-ext-400-normal.woff2', 'fonts/inter-latin-ext-400-normal.woff2'],
  ['node_modules/@fontsource/inter/files/inter-latin-ext-500-normal.woff2', 'fonts/inter-latin-ext-500-normal.woff2'],
  ['node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-ext-500-normal.woff2', 'fonts/space-grotesk-latin-ext-500-normal.woff2'],
  ['node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-ext-700-normal.woff2', 'fonts/space-grotesk-latin-ext-700-normal.woff2'],
  ['node_modules/@fontsource/inter/files/inter-latin-400-normal.woff2', 'fonts/inter-latin-400-normal.woff2'],
  ['node_modules/@fontsource/inter/files/inter-latin-500-normal.woff2', 'fonts/inter-latin-500-normal.woff2'],
  ['node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-500-normal.woff2', 'fonts/space-grotesk-latin-500-normal.woff2'],
  ['node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-700-normal.woff2', 'fonts/space-grotesk-latin-700-normal.woff2'],
];
for (const [src, dst] of copies) await cp(from(src), new URL(dst, out), { recursive: true });
// Fill in the brand colors.
const edit = async (page, change) => writeFile(new URL(page, out), change(await readFile(new URL(page, out), 'utf8')));
await edit('style.css', (css) => css.replace(/\/\* BRAND COLORS.*?\*\//, brandCss));
await edit('index.html', (html) => html.replace('{{dark.bg}}', COLORS.dark.page.bg).replace('{{light.bg}}', COLORS.light.page.bg));

// Some words are only true in the app, others only on the website.
await edit('index.html', (html) => html.replace(forApp ? /<(p|span) data-web>.*?<\/\1>/g : /<(p|span) data-app>.*?<\/\1>/g, ''));
// An app doesn't zoom like a page does.
if (forApp) await edit('index.html', (html) => html.replace('initial-scale=1,', 'initial-scale=1, maximum-scale=1, user-scalable=no,'));

// The licenses of everything inside, which must come along with each copy.
const PARTS = [
  ['Inter (font)', 'node_modules/@fontsource/inter/LICENSE'],
  ['Space Grotesk (font)', 'node_modules/@fontsource/space-grotesk/LICENSE'],
  ['three.js', 'node_modules/three/LICENSE'],
  ['mp4-muxer', 'node_modules/mp4-muxer/LICENSE'],
  ['topojson-client', 'node_modules/topojson-client/LICENSE'],
  ...(forApp ? [
    ['Capacitor', 'app/node_modules/@capacitor/core/LICENSE'],
    ['Capacitor plugins', 'app/node_modules/@capacitor/filesystem/LICENSE'],
    ['Apache Cordova and AndroidX', 'app/node_modules/xcode/LICENSE'], // the Apache License 2.0 text
  ] : []),
  ['Flyby', 'LICENSE'],
];
const plain = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').trim();
const texts = await Promise.all(PARTS.map(async ([name, file]) => `<h2>${name}</h2>\n<pre>${plain(await readFile(from(file), 'utf8'))}</pre>`));
const privacy = await readFile(from('web/privacy.html'), 'utf8');
await writeFile(new URL('licenses.html', out), privacy.replace(/<title>.*?<\/title>/, '<title>Flyby licenses</title>')
  .replace(/<h1>[\s\S]*(?=<\/main>)/, () => `<h1>Licenses</h1>\n<p>Flyby is made with the work of others. Thank you.</p>\n${texts.join('\n')}\n`));

// A new version gets new addresses, so no browser keeps showing an old one.
const stamp = createHash('sha256').update(await readFile(new URL('app.js', out))).update(await readFile(new URL('style.css', out))).digest('hex').slice(0, 8);
for (const page of ['index.html', 'privacy.html', 'licenses.html']) {
  await edit(page, (html) => html.replace('src="app.js"', `src="app.js?v=${stamp}"`).replace('href="style.css"', `href="style.css?v=${stamp}"`));
}

if (forApp) {
  // Shown on phones whose built-in browser is too old to make videos.
  await cp(from('web/update.html'), new URL('update.html', out));
  await edit('update.html', (html) => html.replace(/\{\{dark\.(\w+)\}\}/g, (_, k) => COLORS.dark.page[k]));
  // The app may only load its own files: a guarantee that nothing is sent out.
  const policy = "default-src 'self' 'unsafe-inline' blob: data:; connect-src 'self' blob: data:";
  for (const page of ['index.html', 'privacy.html', 'licenses.html']) {
    await edit(page, (html) => html.replace('<html lang="en">', '<html lang="en" class="app">')
      .replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${policy}">`));
  }
} else {
  await cp(new URL('index.html', out), new URL('404.html', out));
  // Tell GitHub Pages not to run Jekyll over the folder.
  await writeFile(new URL('.nojekyll', out), '');
}
console.log(`built ${forApp ? 'app/www' : 'site'}/`);
