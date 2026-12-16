import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = name => readFileSync(fileURLToPath(new URL(`../${name}`, import.meta.url)), 'utf8');
const html = read('landing.html');
const css = read('landing.css');

test('every call to action leads into the existing sign-up or login page', () => {
  const ctas = [...html.matchAll(/<a [^>]*data-cta="[^"]+"[^>]*>/g)].map(m => m[0]);
  assert.ok(ctas.length >= 4);
  for (const tag of ctas) assert.match(tag, /href="\/(signup|login)"/);
});

test('it explains the five real steps: profile, matches, one-tap apply, interviews and messages', () => {
  for (const id of ['feature-profile', 'feature-matches', 'feature-apply', 'feature-interviews', 'feature-messages']) assert.match(html, new RegExp(`id="${id}"`));
  assert.equal((html.match(/class="lp-card[ "]/g) || []).length, 5);
});

test('it says interviews and messaging happen inside NextHour', () => {
  assert.ok((html.match(/Inside NextHour/g) || []).length >= 2);
  assert.match(html, /Book your interview in the app/);
  assert.match(html, /Message employers and track every job in the app/);
});

test('the old vague headline is gone', () => {
  assert.doesNotMatch(html, /Everything between/);
});

test('it follows the typography and color system: tokens only, dark theme loaded', () => {
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b/i);
  assert.doesNotMatch(css, /font-size:\s*\d+px/);
  assert.match(html, /tokens\.css/);
  assert.match(html, /dark\.css" media="\(prefers-color-scheme: dark\)"/);
});

test('every photo has alt text, a small file on disk, a credit row, and only the hero loads eagerly', async () => {
  const { existsSync, statSync, readFileSync: rf } = await import('node:fs');
  const credits = rf(fileURLToPath(new URL('../../../../docs/photo-credits.md', import.meta.url)), 'utf8');
  const imgs = [...html.matchAll(/<img class="lp-photo"[^>]*>|<img [^>]*hero-cafe-team[^>]*>/g)].map(m => m[0]);
  assert.equal(imgs.length, 6);
  for (const tag of imgs) {
    assert.match(tag, /alt="[^"]{15,}"/);
    assert.match(tag, /width="\d+" height="\d+"/);
    for (const [, file] of tag.matchAll(/\/client\/landing\/images\/([\w-]+\.webp)/g)) {
      const path = fileURLToPath(new URL(`../images/${file}`, import.meta.url));
      assert.ok(existsSync(path), file);
      assert.ok(statSync(path).size < 80_000, `${file} should stay small`);
    }
    const prefix = tag.match(/images\/([\w-]+?)-\d+\.webp/)[1];
    assert.ok(credits.includes(`\`${prefix}\``), `${prefix} needs a credit row`);
    assert.equal(/loading="lazy"/.test(tag), !prefix.startsWith('hero'));
  }
});
