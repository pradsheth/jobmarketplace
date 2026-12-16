import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const html = readFileSync(fileURLToPath(new URL('../employers.html', import.meta.url)), 'utf8');

test('every call to action leads to employer sign-up or sign in', () => {
  const ctas = [...html.matchAll(/<a [^>]*data-cta="[^"]+"[^>]*>/g)].map(m => m[0]);
  assert.ok(ctas.length >= 4);
  for (const tag of ctas) assert.match(tag, /href="\/(signup\?role=employer|login)"/);
});

test('it explains the five real steps and highlights For employers in the header', () => {
  for (const id of ['feature-post', 'feature-matches', 'feature-apply', 'feature-interviews', 'feature-hire']) assert.match(html, new RegExp(`id="${id}"`));
  assert.match(html, /data-active="employer"/);
  assert.doesNotMatch(html, /Worker/);
});

test('every photo reuses a landing image that exists and has alt text', () => {
  const imgs = [...html.matchAll(/<img [^>]*>/g)].map(m => m[0]);
  assert.equal(imgs.length, 6);
  for (const tag of imgs) {
    assert.match(tag, /alt="[^"]{15,}"/);
    for (const [, file] of tag.matchAll(/\/client\/landing\/images\/([\w-]+\.webp)/g)) assert.ok(existsSync(fileURLToPath(new URL(`../images/${file}`, import.meta.url))), file);
  }
});
