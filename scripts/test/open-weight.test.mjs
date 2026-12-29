// What a page weighs on a phone, and what makes it heavy.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { weigh, AIM, MOST } from '../live/audit/weight.mjs';
import { readPage } from '../live/audit/site.mjs';

function made(body, files, head = '') {
  const bytes = Object.fromEntries(Object.entries(files).map(([name, value]) => [name, typeof value === 'number' ? crypto.randomBytes(value) : Buffer.from(value)])), page = readPage(`<!doctype html><head>${head}</head><body>${body}</body>`, '/');
  page.styles = page.of('style').map(item => item.raw); return weigh({ size: name => bytes[name].length, bytes: name => bytes[name] }, page, { file: href => (bytes[href.split('?')[0]] ? href.split('?')[0] : null), scripts: Object.keys(files).filter(name => name.endsWith('.js')) });
}
test('a phone\'s own picture is counted, once, and never the big one', () => {
  const one = made('<img src="/big.jpg" srcset="/s.jpg 400w, /m.jpg 800w, /big.jpg 2400w"><img src="/m.jpg">', { '/big.jpg': 3_000_000, '/m.jpg': 90_000, '/s.jpg': 30_000 }); assert.ok(one.total > 90_000 && one.total < 95_000, String(one.total)); assert.match(one.biggest[0], /^m\.jpg \(picture, 90 KB\)$/);
  assert.ok(made('<img src="/a.jpg" srcset="/a.jpg 1x, /b.jpg 2x">', { '/a.jpg': 10_000, '/b.jpg': 40_000 }).total > 40_000);
  assert.ok(made('<picture><source media="(min-width: 60rem)" srcset="/wide.jpg"><img src="/tall.jpg"></picture>', { '/wide.jpg': 900_000, '/tall.jpg': 50_000 }).total < 60_000);
});
test('what a phone never asks for isn\'t counted', () => {
  const css = '<style>@media (min-width: 800px) { .a { background: url(/desk.jpg) } } .b { background: url("/both.jpg") } @font-face { font-family: X; src: url(/latin.woff2); unicode-range: U+0000-00FF } @font-face { font-family: X; src: url(/greek.woff2); unicode-range: U+0370-03FF }</style>';
  const { total } = made('<video src="/film.mp4" preload="none" poster="/still.jpg"></video><img hidden src="/hidden.jpg">', { '/desk.jpg': 700_000, '/both.jpg': 20_000, '/latin.woff2': 30_000, '/greek.woff2': 600_000, '/film.mp4': 9_000_000, '/still.jpg': 40_000, '/hidden.jpg': 800_000 }, css); assert.ok(total > 90_000 && total < 95_000, String(total));
  assert.equal(made('<video autoplay muted src="/film.mp4"></video>', { '/film.mp4': 6_000_000 }).over, true);
});
test('small things add up to a heavy page, and the biggest are named', () => {
  const files = Object.fromEntries(Array.from({ length: 12 }, (_, n) => [`/p${n}.jpg`, 200_000 + n])), { total, biggest, heavy, over } = made(Object.keys(files).map(name => `<img src="${name}">`).join(''), files);
  assert.equal(heavy, true); assert.equal(over, false); assert.ok(total > AIM && total < MOST); assert.equal(biggest.length, 3); assert.match(biggest[0], /p11\.jpg/);
  assert.equal(made('<p>hi</p>', { '/a.js': 'x'.repeat(100_000) }).heavy, false, 'scripts are counted as they travel, packed');
});
