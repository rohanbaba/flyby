// The store texts must fit the limits of the App Store and Google Play.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const file = new URL('../app/store/listing.md', import.meta.url);

test('store texts fit their limits', { skip: !existsSync(file) }, () => {
  const parts = [...readFileSync(file, 'utf8').matchAll(/^## (.+) \((.+), (\d+)\)\n\n([\s\S]*?)(?=\n\n## )/gm)];
  assert.equal(parts.length, 6);
  for (const [, name, , max, text] of parts) {
    assert.ok(Buffer.byteLength(text) <= Number(max), `${name}: ${text.length} of ${max}`);
    assert.doesNotMatch(text, /\u2014|\b(best|#1|free|new|sale)\b/i, name);
  }
});
