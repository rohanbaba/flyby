// The app swaps web/platform.js for app/platform.js, so both must offer the
// same names, and nothing else may depend on what kind of device it is on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const names = (p) => [...read(p).matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)].map((m) => m[1]).sort();

// The app's own folder is not in every copy of the project.
const skip = !existsSync(new URL('../app/platform.js', import.meta.url));
test('the website and the app offer the same platform functions', { skip }, () => {
  assert.deepEqual(names('app/platform.js'), names('web/platform.js'));
});

test('every platform function that is used exists', () => {
  const have = names('web/platform.js');
  for (const f of readdirSync(new URL('../web/', import.meta.url)).filter((x) => x.endsWith('.js') && x !== 'platform.js')) {
    for (const [, name] of read(`web/${f}`).matchAll(/\bplatform\.(?!js\b)(\w+)/g)) assert.ok(have.includes(name), `${f}: ${name}`);
  }
});

test('only the platform file knows about Capacitor', () => {
  for (const f of readdirSync(new URL('../web/', import.meta.url)).filter((x) => x.endsWith('.js'))) assert.doesNotMatch(read(`web/${f}`), /@capacitor/, f);
});

test('the flight rules and the video scene never reach into the page', () => {
  for (const dir of ['src/ingest', 'src/scenes']) {
    for (const f of readdirSync(new URL(`../${dir}/`, import.meta.url)).filter((x) => x.endsWith('.js'))) assert.doesNotMatch(read(`${dir}/${f}`), /from '(\.\.\/)+(web|app)\//, `${dir}/${f}`);
  }
});
