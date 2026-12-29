// The published WCAG 2.2 A and AA rules that axe-core can test, on every built page, at every size `look`
// uses, with the menu open and closed and the form's mistakes showing. What axe can't judge about how
// clearly words stand out is measured from the picture. Every page that fails has a twin that passes.
import test from './lib/counted.mjs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { look } from '../live/look.mjs';
import { faintLettering } from '../live/access/lettering.mjs';
import { findBrowser } from '../live/motion/browser.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), folder = path.join(root, 'scripts/live/access'), skip = findBrowser() ? false : 'no Chrome, Edge or Brave on this computer';
const page = (body, { css = '', head = '<meta name="viewport" content="width=device-width, initial-scale=1">', title = 'Corrie Glass' } = {}) => `<!doctype html><html lang="en-AU"><head><meta charset="utf-8">${head}<title>${title}</title><style>body{margin:0;font:18px/1.5 Arial,sans-serif;color:#222;background:#fff}h1{font-size:40px;line-height:1.1;margin:1rem}p{margin:1rem}a,button,summary{display:inline-block;padding:.8rem}${css}</style></head><body>${body}</body></html>`;
const plain = (body, more) => page(`<main><h1>Glass cut while you wait</h1>${body}</main>`, more);
function site(t, pages) {
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'palate-access-'))); t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  for (const [name, html] of Object.entries(pages)) { const file = path.join(project, 'dist', name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, html); }
  return project;
}
const seen = async (t, html, more = {}) => { const project = site(t, { 'index.html': html, ...more }), result = await look(project); return { ...result, project, rules: result.problems.filter(one => one.rule).map(one => one.rule), text: result.problems.map(one => `${one.says} ${one.fix}`).join('\n') }; };
const BIG = 'font:700 90px/1 Arial,sans-serif;margin:0;overflow-wrap:anywhere;';
const PIC = '<img alt="A pane" width="40" height="40" src="data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'40\' height=\'40\'%3E%3Crect width=\'40\' height=\'40\' fill=\'%23357\'/%3E%3C/svg%3E">';

test('large words people can see at 1.25 to 1 fail, whatever a screen reader is told, and at 3 to 1 they pass', { skip }, async t => {
  for (const hidden of ['', ' aria-hidden="true"', ' role="presentation"']) {
    const bad = await seen(t, plain(`<p${hidden} style="${BIG}color:#e6e6e6">Corrie</p>`)); assert.deepEqual(bad.rules, ['color-contrast'], hidden); assert.match(bad.text, /"Corrie".*1\.2\d to 1.*3/);
    assert.deepEqual((await seen(t, plain(`<p${hidden} style="${BIG}color:#929292">Corrie</p>`))).rules, [], hidden);
  }
});
const PHOTO = 'data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27400%27 height=%27200%27%3E%3Cdefs%3E%3ClinearGradient id=%27g%27%3E%3Cstop stop-color=%27A%27/%3E%3Cstop offset=%271%27 stop-color=%27B%27/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width=%27400%27 height=%27200%27 fill=%27url(%23g)%27/%3E%3C/svg%3E', over = (a, b) => `background:url("${PHOTO.replace('A', a).replace('B', b)}") center/cover`;
for (const [name, bad, good] of [
  ['drawn as a picture of letters', '<svg aria-hidden="true" width="300" height="100"><text y="80" font-size="80" font-family="Arial" fill="#e6e6e6">Corrie</text></svg>', '<svg aria-hidden="true" width="300" height="100"><text y="80" font-size="80" font-family="Arial" fill="#777">Corrie</text></svg>'],
  ['over a gradient', `<div style="background:linear-gradient(#fff,#f3f3f3)"><p style="${BIG}color:#ddd">Corrie</p></div>`, `<div style="background:linear-gradient(#fff,#f3f3f3)"><p style="${BIG}color:#777">Corrie</p></div>`],
  ['only outlined', `<p style="${BIG}color:transparent;-webkit-text-stroke:3px #e6e6e6">Corrie</p>`, `<p style="${BIG}color:transparent;-webkit-text-stroke:3px #666">Corrie</p>`],
  ['added by the styles', `<p class="w" style="${BIG}"></p><style>.w::before{content:"Corrie";color:#e6e6e6}</style>`, `<p class="w" style="${BIG}"></p><style>.w::before{content:"Corrie";color:#777}</style>`],
  ['over a pale photo', `<div style='${over('%23eee', '%23ddd')}'><p style="${BIG}color:#fff">Corrie</p></div>`, `<div style='${over('%23234', '%23456')}'><p style="${BIG}color:#fff">Corrie</p></div>`],
  ['half over the pale side of a photo', `<div style='width:300px;${over('%23123', '%23fff')}'><p style="${BIG}color:#fff">Corrie</p></div>`, `<div style='width:300px;${over('%23123', '%23567')}'><p style="${BIG}color:#fff">Corrie</p></div>`],
]) test(`words ${name} are measured from the picture`, { skip }, async t => {
  const one = await seen(t, plain(bad)); assert.deepEqual(one.rules, ['color-contrast'], one.text); assert.match(one.text, /Corrie/); const two = await seen(t, plain(good)); assert.deepEqual(two.rules, [], two.text);
});
test('a paragraph over a dark photo passes, over a pale one it fails, and a shadow that does its job counts', { skip }, async t => {
  const words = (style, wall) => plain(`<div style='${wall}'><p style="margin:0;padding:1rem;${style}">We cut a pane to size in about ten minutes, and wrap it for the drive home.</p></div>`);
  assert.deepEqual((await seen(t, words('color:#fff', over('%23123', '%23345')))).rules, []); assert.deepEqual((await seen(t, words('color:#fff', over('%23bbb', '%23ccc')))).rules, ['color-contrast']);
  assert.deepEqual((await seen(t, words(`color:#fff;font:700 40px/1.2 Arial;text-shadow:${Array(8).fill('0 0 5px #000').join()}`, over('%23999', '%23aaa')))).rules, []);
});

test('a page that only allows its own styles is still measured', { skip }, async t => {
  const own = html => html.replace('<title>', `<meta http-equiv="Content-Security-Policy" content="style-src 'sha256-${crypto.createHash('sha256').update(/<style>([^]*?)<\/style>/.exec(html)[1]).digest('base64')}'; script-src 'none'"><title>`);
  const words = colour => own(plain('<div class="g"><p class="w">Corrie</p></div>', { css: `.g{background:linear-gradient(#fff,#f3f3f3)}.w{${BIG}color:${colour}}` }));
  assert.deepEqual((await seen(t, words('#ddd'))).rules, ['color-contrast']); assert.deepEqual((await seen(t, words('#777'))).rules, []);
});
test('words caught halfway through a fade are not a fault, and words that stay faint are', { skip }, async t => {
  const fade = '@keyframes turn{0%,8%{opacity:1}20%,100%{opacity:0}}.turn{animation:turn 60s linear infinite}@keyframes in{from{opacity:0}}.in{animation:in 4s linear both}';
  assert.deepEqual((await seen(t, plain('<p class="in">Cut to size</p>', { css: fade }))).rules, []); assert.deepEqual((await seen(t, plain('<p style="opacity:.3">Cut to size</p>', { css: fade }))).rules, ['color-contrast']);
});
test('words that never stop moving are named for somebody to look at, not passed in silence', { skip }, async t => {
  const one = await seen(t, plain('<div style="overflow:hidden;white-space:nowrap;background:linear-gradient(90deg,#fff,#345,#fff)"><p style="margin:0;font-size:60px;animation:go 3s linear infinite">Mirrors and panes</p></div>', { css: '@keyframes go{from{transform:translateX(100%)}to{transform:translateX(-100%)}}' }));
  assert.deepEqual(one.rules, []); assert.deepEqual(one.accessibility.unmeasured, ['"Mirrors and panes" on /']); assert.match(one.tell.join(' '), /couldn't judge/);
  const kept = JSON.parse(fs.readFileSync(path.join(one.project, '.palate/checks/look.json'), 'utf8')).found; assert.deepEqual(kept.map(item => [item.code, item.sure, item.pages]), [['unjudged-words', false, ['/']]]);
});
test('words over a gradient are judged by its worst part, with something laid between them too', { skip }, async t => {
  const over = (wall, more = '') => plain(`<div style="position:relative;background:linear-gradient(90deg,${wall})">${more}<p style="position:relative;margin:0;padding:1rem;width:90%">Cut to size, and wrapped for the drive home while you wait at the bench.</p></div>`);
  assert.deepEqual((await seen(t, over('#fff,#ddd'))).rules, []); assert.deepEqual((await seen(t, over('#fff 0%,#555 40%,#444'))).rules, ['color-contrast']);
  assert.deepEqual((await seen(t, over('#fff,#ddd', '<div style="position:absolute;inset:0;background:url(/pane.svg) center/cover"></div>'), { 'pane.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><rect width="9" height="9" fill="#333"/></svg>' })).rules, ['color-contrast']);
});
test('a dropdown on a computer is opened, and a button in the header that is no menu is left out of it', { skip }, async t => {
  const drop = colour => page(`<header><nav><a href="/">Home</a><button aria-expanded="false" aria-controls="d">Glass</button><div id="d" hidden style="background:#fff">${['Float', 'Bent', 'Old'].map(name => `<a href="/${name}/" style="color:${colour}">${name}</a>`).join('')}</div></nav></header><main><h1>Glass cut while you wait</h1></main><script>document.querySelector('button').onclick=e=>{const d=document.querySelector('#d');d.hidden=!d.hidden;e.target.setAttribute('aria-expanded',!d.hidden)}</script>`, { css: '@media(max-width:600px){header{display:none}}' });
  const one = await seen(t, drop('#ccc')); assert.deepEqual(one.rules, ['color-contrast']); assert.match(one.text, /at 1440 wide, with the menu open/);
  const other = await seen(t, page('<header><button type="button" onclick="document.body.classList.toggle(\'dark\')">Dark</button><a href="tel:0355500100">Ring us</a></header><main><h1>Glass cut while you wait</h1></main>')); assert.deepEqual(other.rules, []); assert.deepEqual(other.accessibility.with, []);
});
test('a picture straight inside a group of a definition list fails, and inside the answer it passes', { skip }, async t => {
  const bad = await seen(t, plain(`<dl><div>${PIC}<dt>Float</dt><dd>4 mm</dd></div></dl>`)); assert.deepEqual(bad.rules, ['definition-list']); assert.match(bad.text, /definition-list|<dl>/);
  assert.deepEqual((await seen(t, plain(`<dl><div><dt>Float</dt><dd>${PIC} 4 mm</dd></div></dl>`))).rules, []);
});
test('any failure counts, however mild the tool thinks it is, and the rule it leaves off is on', { skip }, async t => {
  assert.deepEqual((await seen(t, plain('<p>Open.</p>', { head: '<meta name="viewport" content="width=device-width, user-scalable=no">' }))).rules, ['meta-viewport']);
  const small = 'style="padding:0;width:14px;height:14px;font-size:14px;line-height:1;border:0"'; assert.deepEqual((await seen(t, plain(`<div><button ${small}>a</button><button ${small}>b</button><button ${small}>c</button></div>`))).rules, ['target-size']);
});
test('advice that is not in the standard is left out', { skip }, async t => { assert.deepEqual((await seen(t, page('<h3>Straight in at a third-level heading</h3><p>And no main part.</p>'))).rules, []); });

test('every page is checked, past the ones that are photographed, and a fault on all of them is said once', { skip }, async t => {
  const pages = Object.fromEntries(Array.from({ length: 12 }, (_, n) => [`p${String(n).padStart(2, '0')}/index.html`, plain(`<p>Page ${n}.</p>${n === 11 ? `<p style="${BIG}color:#e6e6e6">Last</p>` : ''}`)]));
  const one = await seen(t, plain('<p>Home.</p>'), pages); assert.deepEqual(one.rules, ['color-contrast']); assert.equal(one.problems[0].page, '/p11/'); assert.equal(one.accessibility.pages, 13); assert.deepEqual(one.accessibility.sizes, [1440, 390, 320]);
  const foot = html => html.replace('</main>', `</main><footer><p style="${BIG}color:#e6e6e6">Corrie</p></footer>`), all = await seen(t, foot(plain('<p>Home.</p>')), Object.fromEntries(Object.entries(pages).slice(0, 4).map(([name, html]) => [name, foot(html)])));
  assert.equal(all.problems.length, 1, all.text); assert.match(all.problems[0].says, /all 5 pages/);
});
test('a fault only a small phone has is found, and the size is given', { skip }, async t => {
  const one = await seen(t, plain('<p class="only">Ring the bell</p>', { css: '@media(max-width:340px){.only{color:#ccc}}' })); assert.deepEqual(one.rules, ['color-contrast']); assert.match(one.text, /at 320 wide/); assert.doesNotMatch(one.text, /1440|390/);
});

const LINKS = colour => ['Repairs', 'Mirrors', 'Prices'].map(name => `<a href="/${name}/" style="color:${colour}">${name}</a>`).join('');
const MENUS = {
  'a details': colour => `<header><details><summary>Menu</summary><nav style="background:#fff">${LINKS(colour)}</nav></details></header>`,
  'a button with a popover': colour => `<header><button popovertarget="m">Menu</button><nav id="m" popover style="background:#fff">${LINKS(colour)}</nav></header>`,
  'a button and a script': colour => `<header><button aria-expanded="false" aria-controls="m">Menu</button><nav id="m" hidden style="background:#fff">${LINKS(colour)}</nav></header><script>document.querySelector('[aria-controls]').onclick=e=>{const open=e.currentTarget.getAttribute('aria-expanded')==='false';e.currentTarget.setAttribute('aria-expanded',open);document.querySelector('#m').hidden=!open}</script>`,
};
for (const [name, menu] of Object.entries(MENUS)) test(`the menu is checked open as well: ${name}`, { skip }, async t => {
  const bad = await seen(t, page(`${menu('#ccc')}<main><h1>Glass cut while you wait</h1></main>`)); assert.deepEqual(bad.rules, ['color-contrast'], bad.text); assert.match(bad.text, /with the menu open/); assert.match(bad.text, /Repairs/);
  const good = await seen(t, page(`${menu('#333')}<main><h1>Glass cut while you wait</h1></main>`)); assert.deepEqual(good.rules, [], good.text); assert.ok(good.accessibility.with.includes('the menu open'));
});

test('the form is checked with its mistakes showing, and nothing is ever sent', { skip }, async t => {
  let asked = 0; const other = http.createServer((request, response) => { asked++; response.setHeader('access-control-allow-origin', '*'); response.end('{}'); }); await new Promise(resolve => other.listen(0, '127.0.0.1', resolve)); t.after(() => other.close()); const at = `http://127.0.0.1:${other.address().port}/take`;
  const form = (colour, checks, attrs = '') => plain(`<form action="${at}" method="post" ${attrs}><label>Your name <input name="name"></label><br><label>Email <input type="email" name="email"></label><p class="say" hidden style="color:${colour}">Add your name so we know who to ask for.</p><button>Send it</button></form><script>document.querySelector('form').addEventListener('submit',e=>{${checks ? `const bad=!e.target.name.value;document.querySelector('.say').hidden=!bad;if(bad){e.preventDefault();return}` : ''}${checks === 'fetch' ? `e.preventDefault();` : ''}});${checks === '' ? `document.querySelector('form').addEventListener('submit',e=>{e.preventDefault();fetch('${at}',{method:'POST',body:'x'});navigator.sendBeacon('${at}','x')})` : ''}</script>`);
  const bad = await seen(t, form('#ccc', 'yes', 'novalidate')); assert.deepEqual(bad.rules, ['color-contrast'], bad.text); assert.match(bad.text, /mistakes showing/); assert.match(bad.text, /Add your name/);
  const good = await seen(t, form('#a11', 'yes', 'novalidate')); assert.deepEqual(good.rules, [], good.text); assert.ok(good.accessibility.with.includes("the form's mistakes showing"));
  // One that checks nothing would go straight out, by itself or by its script.
  await seen(t, form('#a11', false, 'novalidate')); await seen(t, form('#a11', '', 'novalidate')); assert.equal(asked, 0);
});

test('nothing found is said as that, and never as "accessible"', { skip }, async t => {
  const { ok, accessibility, tell } = await seen(t, plain('<p>Open six days.</p>')); assert.equal(ok, true); assert.equal(accessibility.found, 0);
  const said = tell.join(' '); assert.match(said, /found nothing/); assert.match(said, /doesn't mean|isn't the same/); assert.doesNotMatch(said, /(?:is|are|fully) (?:accessible|compliant)\b(?!.*(?:doesn't|isn't))/i);
});

// ---------------------------------------------------------------- the tool itself
const published = { 'axe.min.js': '29348999450cdf2849a8e70b7912fc2da85a849da39c0d0d5394f51d4a9ed95c', 'LICENSE-axe-core.txt': 'af175b9d96ee93c21a036152e1b905b0b95304d4ae8c2c921c7609100ba8df7e', 'LICENSE-axe-core-3RD-PARTY.txt': '4f8563870d0fca38bbc3e00b6f670cb7fa9f380ba9f26a7f7d1184a6b18b1653' };
// A name drawn as shapes, the way a build draws one: no typed letter in it for the tool to read. A client's own logo may be
// pale, and the standard lets it, so this is always a question and never a fail.
const GLYPHS = { C: 'M38 10Q32 0 20 0Q0 0 0 20Q0 40 20 40Q32 40 38 30L30 25Q27 31 20 31Q10 31 10 20Q10 9 20 9Q27 9 30 15Z', O: 'M20 0Q40 0 40 20Q40 40 20 40Q0 40 0 20Q0 0 20 0ZM20 9Q10 9 10 20Q10 31 20 31Q30 31 30 20Q30 9 20 9Z', R: 'M0 40V0H24Q36 0 36 12Q36 22 26 24L38 40H27L16 25H9V40ZM9 9V17H23Q27 17 27 13Q27 9 23 9Z', I: 'M0 0H10V40H0Z', E: 'M0 0H34V9H10V16H30V24H10V31H34V40H0Z', G: 'M38 10Q32 0 20 0Q0 0 0 20Q0 40 20 40Q34 40 39 30V18H20V26H29Q27 31 20 31Q10 31 10 20Q10 9 20 9Q27 9 30 15Z', L: 'M0 0H10V31H32V40H0Z', A: 'M15 0H25L40 40H29L26 31H14L11 40H0ZM20 12L16.5 23H23.5Z', S: 'M36 10Q30 0 19 0Q3 0 3 12Q3 21 18 24Q28 26 28 29Q28 32 20 32Q12 32 9 26L0 30Q6 40 20 40Q38 40 38 28Q38 19 22 16Q13 14 13 11Q13 8 19 8Q25 8 28 13Z' }, WIDE = { I: 10, L: 32, E: 34 };
const glyphs = (text, gap = 5) => { let x = 0; const parts = [...text].map(letter => { const at = x; if (letter === ' ') { x += 18; return null; } x += (WIDE[letter] || 40) + gap; return [at, GLYPHS[letter]]; }).filter(Boolean); return { parts, wide: x - gap }; };
const lettered = (text, fill, { how = 'paths', more = 'aria-hidden="true"', width = '100%', gap, under = '' } = {}) => {
  const { parts, wide } = glyphs(text, gap), shapes = under + parts.map(([at, d]) => `<path transform="translate(${at} 0)" d="${d}"/>`).join(''), file = colour => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wide} 40" fill="${colour}">${shapes}</svg>`)}`;
  if (how === 'img') return `<img src="${file(fill)}" ${more} style="display:block;width:${width};aspect-ratio:${wide}/40">`;
  if (how === 'mask') return `<div ${more} style="width:${width};aspect-ratio:${wide}/40;background:${fill};-webkit-mask:url(&quot;${file('#000')}&quot;) center/100% 100%;mask:url(&quot;${file('#000')}&quot;) center/100% 100%"></div>`;
  if (how === 'use') return `<svg width="0" height="0" style="position:absolute"><symbol id="name" viewBox="0 0 ${wide} 40">${shapes}</symbol></svg><svg ${more} viewBox="0 0 ${wide} 40" style="display:block;width:${width}" fill="${fill}"><use href="#name"/></svg>`;
  return `<svg ${more} viewBox="0 0 ${wide} 40" style="display:block;width:${width}" fill="${fill}">${shapes}</svg>`;
};
const FOOT = inside => plain(`<footer style="background:#1d3a2f;padding:24px">${inside}</footer>`), FAINT = '#456355', CLEAR = '#a9c4b4'; // 1.8 and 6.6 to 1 on that green
const kept = one => JSON.parse(fs.readFileSync(path.join(one.project, '.palate/checks/look.json'), 'utf8')).found.filter(item => item.code === 'faint-lettering');
for (const how of ['paths', 'use', 'img', 'mask']) test(`a large name drawn with ${how}, too faint to read, is asked about, and the same name easy to read isn't`, { skip }, async t => {
  const bad = await seen(t, FOOT(lettered('CORRIE GLASS', FAINT, { how }))), asked = kept(bad); assert.deepEqual(bad.rules, [], 'a question, and not a rule that nobody can get past');
  assert.equal(asked.length, 1, JSON.stringify(asked)); assert.equal(asked[0].sure, false); assert.match(asked[0].says, /drawn.*1\.[6-9]\d? to 1.*3 to 1/); assert.equal(bad.accessibility.faint?.length, 1, 'whoever ran it is told as well');
  const good = await seen(t, FOOT(lettered('CORRIE GLASS', CLEAR, { how }))); assert.deepEqual(kept(good), []); assert.equal(good.accessibility.faint, undefined);
});
test('a name set wide is known by having as many letters as the page\'s own name, and one joined up by being called that', { skip }, async t => {
  assert.equal(kept(await seen(t, FOOT(lettered('CORRIE GLASS', FAINT, { gap: 34 })))).length, 1); const joined = more => FOOT(lettered('CORRIE GLASS', FAINT, { more, under: '<path d="M0 18H470V23H0Z"/>' }));
  assert.equal(kept(await seen(t, joined('role="img" aria-label="Corrie Glass"'))).length, 1); assert.deepEqual(kept(await seen(t, joined('role="img" aria-label="Reeds along the bank"'))), []);
});
test('it says whose name it is when the page does, and names one drawing once for the whole site', { skip }, async t => {
  const html = FOOT(lettered('CORRIE GLASS', FAINT, { more: 'role="img" aria-label="Corrie Glass"' })), [first, ...more] = kept(await seen(t, html, { 'about/index.html': html, 'visit/index.html': html })); assert.deepEqual(more, []); assert.match(first.says, /"Corrie Glass"/); assert.match(first.says, /all 3 pages/);
});
const ROW = shape => `<svg aria-hidden="true" viewBox="0 0 400 40" style="display:block;width:100%" fill="${FAINT}">${shape}</svg>`, many = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('');
for (const [name, inside] of [
  ['hills', ROW('<path d="M0 40Q40 0 90 26T190 14T290 28T400 6V40Z"/>')],
  ['a fence of pickets', ROW(many(24, i => `<path d="M${i * 17} 40V8L${i * 17 + 6} 0L${i * 17 + 12} 8V40Z"/>`))],
  ['bars of different heights', ROW(many(14, i => `<rect x="${i * 29}" y="${(i * 7) % 24}" width="22" height="${40 - ((i * 7) % 24)}"/>`))],
  ['a row of dots', ROW(many(10, i => `<circle cx="${20 + i * 40}" cy="20" r="18"/>`))],
  ['tools, set well apart', ROW('<path d="M0 40V22H14V0H26V22H40V40Z"/><path d="M90 0H126L112 18V40H104V18Z"/><circle cx="200" cy="20" r="19"/><path d="M270 0L310 40H290L270 20Z"/><path d="M360 40L380 0L400 40H388L380 24L372 40Z"/>')],
  ['panes scattered at every size', ROW(many(16, i => `<rect x="${(i * 97) % 370}" y="${(i * 13) % 26}" width="${8 + ((i * 11) % 26)}" height="${6 + ((i * 5) % 14)}"/>`))],
  ['a row of the same window', ROW(many(12, i => `<path fill-rule="evenodd" d="M${i * 33} 0h28v40h-28zM${i * 33 + 5} 5v12h18v-12zM${i * 33 + 5} 22v13h18v-13z"/>`))],
  ['eleven people standing apart, as many as there are letters in the name', ROW(many(11, i => `<path d="M${i * 36} 40V${24 - (i % 4) * 2}Q${i * 36 + 1} 13 ${i * 36 + 5} 12A5 5 0 1 1 ${i * 36 + 11} 12Q${i * 36 + 15} 13 ${i * 36 + 16 - (i % 3) * 3} 24V40H${i * 36 + 10}V28H${i * 36 + 6}V40Z"/>`))],
  ['people standing in a row', ROW(many(9, i => `<path d="M${i * 44} 40V${24 - (i % 4) * 2}Q${i * 44 + 2} 13 ${i * 44 + 11} 12A7 7 0 1 1 ${i * 44 + 19} 12Q${i * 44 + 28} 13 ${i * 44 + 30 - (i % 3) * 4} 24V40Z"/>`))],
  ['narrow signs, set well apart', ROW(['M0 0H30V40H0V30H20V24H4V16H20V10H0Z', 'M0 0H10V15H20V0H30V40H20V25H10V40H0Z', 'M0 40V0H30V10H10V40Z', 'M0 0H10V30H30V40H0ZM18 0H30V20H18Z', 'M0 0H30V10H20V40H10V10H0Z', 'M0 0H8L15 14L22 0H30L20 20L30 40H22L15 26L8 40H0L10 20Z'].map((d, i) => `<path transform="translate(${i * 66} 0)" d="${d}"/>`).join(''))],
  ['line icons, close together', ROW('<g fill="none" stroke="#456355" stroke-width="4"><circle cx="20" cy="20" r="17"/><path d="M20 10V21L28 25"/><path d="M46 4H86V36H46ZM46 6L66 22L86 6"/><path d="M92 38V16L112 2L132 16V38Z"/><circle cx="154" cy="17" r="14"/><path d="M164 27L176 38M202 37C178 22 186 2 202 13C218 2 226 22 202 37Z"/><path d="M230 3H266V37H230ZM238 14H258M238 24H258"/></g>')],
  ['stones, leaves and pegs, all different', ROW(['<ellipse cx="17" cy="21" rx="17" ry="19"/>', '<path d="M12 40V0H22V40Z"/>', '<path d="M17 0L34 40H0Z"/>', '<path d="M0 0H34L17 40Z"/>', '<path d="M6 0H34L28 40H0Z"/>', '<path d="M0 40V14L30 0V40Z"/>', '<path d="M0 0L32 10V40H0Z"/>', '<path d="M17 0L34 20L17 40L0 20Z"/>', '<path d="M0 40Q0 0 34 0Q34 40 0 40Z"/>', '<path d="M0 0H26V40H12Z"/>'].map((one, i) => `<g transform="translate(${i * 40} 0)">${one}</g>`).join(''))],
  ['kites and rings at different heights', ROW(['<path fill-rule="evenodd" d="M13 0L26 13L13 26L0 13ZM13 7L19 13L13 19L7 13Z"/>', '<path d="M0 0H8V18H18V0H26V26H0Z"/>', '<path fill-rule="evenodd" d="M13 0A13 13 0 1 0 14 0ZM13 7A6 6 0 1 1 12 7Z"/>', '<path d="M0 26L13 0L26 26H18L13 15L8 26Z"/>', '<path d="M0 0H26V8H8V18H26V26H0Z"/>'].flatMap((one, i, all) => [one, all[(i + 2) % 5]]).map((one, i) => `<g transform="translate(${i * 32} ${[0, 9, 3, 13, 6, 11, 1, 12, 5, 8][i]})">${one}</g>`).join(''))],
  ['a wavy line', '<svg aria-hidden="true" viewBox="0 0 400 40" style="display:block;width:100%"><path d="M0 20Q25 0 50 20T100 20T150 20T200 20T250 20T300 20T350 20T400 20" fill="none" stroke="#456355" stroke-width="6"/></svg>'],
]) test(`a faint drawing with no words in it is no question: ${name}`, { skip }, async t => { const one = await seen(t, FOOT(inside)); assert.deepEqual([one.rules, kept(one)], [[], []]); });
test('a site full of drawings does not hold the check up, and the name in its footer is still found', { skip }, async t => {
  const art = page => many(30, i => ROW(many(8, n => `<path d="M${n * 50} 40V${(i * 5 + n * 7 + page * 3) % 30}H${n * 50 + 20 + ((i + n) % 9)}V40H${n * 50 + 12}V34H${n * 50 + 8}V40Z"/>`))), html = page => plain(`${art(page)}<footer style="background:#1d3a2f;padding:24px">${lettered('CORRIE GLASS', FAINT)}</footer>`);
  const from = Date.now(), one = await seen(t, html(0), Object.fromEntries([1, 2, 3, 4, 5].map(n => [`p${n}/index.html`, html(n)]))), took = Date.now() - from; assert.equal(kept(one).length, 1, JSON.stringify(kept(one))); t.diagnostic(`${took} ms`); assert.ok(took < 60000, `${took} ms`);
});
test('no more than 30 drawings are looked at on a whole site, and one that cannot be is left without losing the rest', async () => {
  const seen = [], known = new Map(), page = from => ({ shot: async () => { throw new Error('not in this test'); }, run: async (fn, n) => { if (fn.name === 'drawings') return Array.from({ length: 25 }, (_, i) => ({ n: i, name: '', own: false, spellings: [], key: `${from}|${i}` })); if (fn.name === 'place') { seen.push(`${from}|${n}`); if (n === 3) throw new Error('it went away'); } return null; } });
  for (const from of ['a', 'b', 'a', 'c']) assert.deepEqual(await faintLettering(page(from), { known, settle: async () => {}, contrast: () => null }), []); assert.equal(seen.length, 30, 'each once, and no more than that'); assert.ok(seen.includes('a|4'), 'the one after it was still looked at');
});
test('a faint name that is only small is left to the ones that are large', { skip }, async t => { assert.deepEqual(kept(await seen(t, FOOT(lettered('CORRIE GLASS', FAINT, { width: '90px' })))), []); });
test('a drawn name caught fading in is not a question, and one that stays faint is', { skip }, async t => {
  const fades = (from, to) => FOOT(`<style>@keyframes in{${from}to{opacity:${to}}}.in{animation:in 3s linear both}</style><div class="in">${lettered('CORRIE GLASS', CLEAR)}</div><script>const el = document.querySelector('.in'); el.style.animationName = 'none'; new IntersectionObserver(([one]) => { el.style.animationName = one.isIntersecting ? 'in' : 'none'; }).observe(el);</script><div style="height:220vh"></div>`);
  assert.deepEqual(kept(await seen(t, fades('0%,90%{opacity:.25}', 1))), []); assert.equal(kept(await seen(t, fades('0%{opacity:0}', 0.3))).length, 1);
});
test('axe-core is the published 4.14.1, unchanged, with its notices beside it', () => {
  for (const [name, sum] of Object.entries(published)) assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(folder, name))).digest('hex'), sum, `${name} is not the one in the npm package. Never edit it: replace it with a published one, and its checksum here`);
  assert.match(fs.readFileSync(path.join(folder, 'axe.min.js'), 'utf8').slice(0, 700), /axe v4\.14\.1[^]*Mozilla Public/);
});
const files = at => fs.readdirSync(at, { recursive: true, withFileTypes: true }).filter(item => item.isFile()).map(item => path.join(item.parentPath, item.name)).sort(), MARKS = /axe v4\.|Deque|axe\.min|axe-core/;
test('it never gets into the site, or into what a build reads', { skip }, async t => {
  const project = site(t, { 'index.html': plain(`<p style="${BIG}color:#e6e6e6">Corrie</p>`) }), sums = () => files(path.join(project, 'dist')).map(file => [file, crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')]), before = sums();
  const result = await look(project); assert.deepEqual(sums(), before, 'the finished site is as it was'); for (const file of files(project)) assert.doesNotMatch(fs.readFileSync(file, 'latin1'), MARKS, file);
  const said = JSON.stringify(result); assert.ok(said.length < 6000, `${said.length} characters`); assert.doesNotMatch(said, /Deque|function/);
  // Nothing in the starter asks for it, and no page Claude reads sends it there.
  for (const at of ['templates', 'references', 'agents', 'commands', 'hooks', 'skill-lite']) for (const file of files(path.join(root, at)).filter(name => !name.includes('node_modules') && /\.(?:md|mjs|js|ts|astro|json|css|html|toml)$/.test(name))) if (!/commands\/(?:setup|post)\.md$/.test(file)) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /axe\.min|axe-core/, file);
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'SKILL.md'), 'utf8'), /axe\.min|axe-core/);
});
