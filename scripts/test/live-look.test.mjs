// `palate.mjs look`, in a real browser: pictures of every stop, on a computer and two phones.
import test from './lib/counted.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { look } from '../live/look.mjs';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { alreadyContained, findBrowser } from '../live/motion/browser.mjs';
import { decode } from '../live/motion/pixels.mjs';

const skip = findBrowser() ? false : 'no Chrome, Edge or Brave on this computer';
const site = (t, pages) => {
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'palate-look-'))); t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  for (const [name, body] of Object.entries(pages)) { const file = path.join(project, 'dist', name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, `<!doctype html><html lang="en-AU"><title>Knives</title><meta name="viewport" content="width=device-width"><style>body{margin:0}button,input,select,textarea{font:inherit}</style>${body}`); }
  return project;
};
const band = (colour, height) => `<div style="height:${height};background:${colour}"></div>`;
test('every page is photographed all the way down, at three sizes', { skip }, async t => {
  const project = site(t, { 'index.html': band('#f00', '100vh') + band('#0f0', '100vh') + band('#00f', '100vh'), 'about/index.html': band('#ff0', '50vh'), '404.html': 'Gone' });
  const result = await look(project); assert.equal(result.ok, true); assert.deepEqual(result.problems, []);
  assert.deepEqual(result.pictures.map(({ page, sizes }) => `${page} ${sizes}`), ['/ 1440', '/ 390,320', '/about/ 1440', '/about/ 390,320']);
  assert.ok(result.pictures[0].stops[0] >= 3 && result.pictures[1].stops.length === 2); assert.deepEqual(result.pictures[2].stops, [1]);
  // The first stop is red and the last is blue, so the scroll was real and the order is right.
  const picture = decode(fs.readFileSync(path.join(project, result.pictures[0].path))), pixel = (x, y) => { const step = picture.data.length / (picture.width * picture.height), at = (y * picture.width + x) * step; return [...picture.data.slice(at, at + 3)]; };
  assert.deepEqual(pixel(300, 200), [255, 0, 0]); const last = result.pictures[0].stops[0] - 1, row = Math.floor(last / 3), column = last % 3;
  assert.deepEqual(pixel(8 + column * 628 + 300, 8 + row * 396 + 200), [0, 0, 255]);
});
test('it says when a page scrolls sideways, looks at one page, and never leaves this computer', { skip }, async t => {
  const project = site(t, { 'index.html': 'Home', 'wide/index.html': '<div style="width:360px">Wide</div>' });
  const result = await look(project, { page: 'wide' }); assert.equal(result.ok, false); assert.deepEqual(result.pictures.map(item => item.page), ['/wide/', '/wide/']);
  assert.equal(result.problems.length, 1); assert.match(result.problems[0].says, /At 320 wide, the page scrolls sideways by 40 pixels/);
  await assert.rejects(look(project, { page: 'https://example.com/' }), /on this computer/); await assert.rejects(look(project, { page: '/gone/' }), /isn't a built page/);
  fs.rmSync(path.join(project, 'dist'), { recursive: true }); await assert.rejects(look(project), /Build it first/);
});
const says = async (t, body) => (await look(site(t, { 'index.html': `<style>h1,h2{font:700 40px/1.1 Arial,'Liberation Sans',sans-serif}p{font:18px Arial,sans-serif}</style>${body}` }))).problems.map(one => `${one.says} ${one.fix}`);
test('it says when the words of a heading run together, and what to add', { skip }, async t => {
  const [only, ...rest] = await says(t, '<h1 style="letter-spacing:-.07em">Blades back by Friday</h1><h2>Bring the whole drawer</h2><h2 style="letter-spacing:-.02em">Come and see us</h2>');
  assert.deepEqual(rest, []); assert.match(only, /The words run together in "Blades back by Friday"\. The gap between them is 0\.1\d/); assert.match(only, /word-spacing: 0\.1\dem/);
  const add = /word-spacing: ([\d.]+)em/.exec(only)[1];
  assert.deepEqual(await says(t, `<h1 style="letter-spacing:-.07em;word-spacing:${add}em">Blades back by Friday</h1>`), [], 'doing what it says settles it');
});
test('a heading that is only wrapped, stacked, cut into pieces, hidden or turned is left alone', { skip }, async t => {
  assert.deepEqual(await says(t, `<h1 style="width:5em">Wait while the stone does its work</h1><h2><span style="display:block">Tuesday</span> <span style="display:block">at the market</span></h2><h2>${['One', ' ', 'two', ' ', 'three'].map(part => `<span style="display:inline-block;white-space:pre">${part}</span>`).join('')}</h2><h2 style="display:none;letter-spacing:-.2em">Not here yet</h2><div style="overflow:hidden;padding:3rem"><h2 style="transform:rotate(-8deg);letter-spacing:-.07em">Turned a little</h2></div><h2></h2><h2>One</h2>`), []);
  assert.match((await says(t, `<h1>${['One', ' ', 'two'].map(part => `<span style="display:inline-block;white-space:pre;letter-spacing:-.09em">${part}</span>`).join('')}</h1>`))[0], /run together/, 'cut into pieces and too close is still seen');
});
test('it says when a headline takes over a phone, and when print is too small', { skip }, async t => {
  assert.match((await says(t, '<h1 style="width:min(100%,300px)">Every knife in the drawer sharp again before you have finished your coffee this morning</h1>'))[0], /On a phone, "Every knife.*" takes [6-9] lines/);
  assert.deepEqual(await says(t, '<p style="font-size:14px">Open Saturday</p><p style="font-size:9px" aria-hidden="true">Drawn on</p><svg width="90" height="20"><text y="12" font-size="8">Label</text></svg>'), []);
  assert.match((await says(t, '<p style="font-size:11px">Photo by Ines</p><p style="font-size:12px">All rights kept</p>'))[0], /^2 pieces of text are under 14 pixels: "Photo by Ines", "All rights kept"\./);
  assert.match((await says(t, '<p style="font-size:13px">Photo by Ines</p>'))[0], /^One piece of text is under 14 pixels/, 'the guide says nothing under 14');
  const five = tag => `<${tag} style="width:290px">${'Sharp knives '.repeat(5)}</${tag}>`; assert.match((await says(t, five('h1')))[0], /takes 5 lines/); assert.deepEqual(await says(t, five('h2')), [], 'four is for the headline'); assert.deepEqual(await says(t, five('h1').replace('Sharp knives ', '')), [], 'and four is fine');
  // Smaller by nature, and nobody chose it.
  assert.deepEqual(await says(t, '<p style="font-size:16px">The 4<sup>th</sup> of May, H<sub>two</sub>O, and <code>npm run build</code></p><pre>npm ci</pre>'), []);
});
test('type in a panel that is shut is still checked, and words only a screen reader gets are not', { skip }, async t => {
  const inside = '<h2 style="letter-spacing:-.09em">Blades back by Friday</h2><p style="font-size:11px">Not on public holidays</p>';
  for (const shut of ['height:0;overflow:hidden', 'max-height:0;overflow:hidden', 'display:grid;grid-template-rows:0fr;overflow:hidden']) { const found = (await says(t, `<h1>Knives</h1><div style="${shut}"><div style="min-height:0;overflow:hidden">${inside}</div></div>`)).join(' '); assert.match(found, /run together in "Blades back by Friday"/, shut); assert.match(found, /under 14 pixels: "Not on public holidays"/, shut); }
  assert.deepEqual(await says(t, `<h1>Knives</h1><div style="position:absolute;width:1px;height:1px;overflow:hidden">${inside}</div>`), []);
});
test('a word or an email broken in the middle is said once, with where, and an ordinary break is left alone', { skip }, async t => {
  const narrow = 'width:200px;overflow-wrap:anywhere', long = 'bookings.and.enquiries@secondstreetsharpening.example';
  const [only, ...rest] = await says(t, `<p style="${narrow}">Write to ${long}</p><h2 style="width:150px;word-break:break-all">Resharpening</h2>`); assert.deepEqual(rest, []); assert.match(only, /^2 words are broken in the middle, from one line to the next: "bookings\.and.*", 1440 wide; "Resharpening", 1440 wide\./);
  assert.match((await says(t, '<h2 style="word-break:break-all;font-size:80px">Sharpening</h2>'))[0], /^A word is broken in the middle, from one line to the next: "Sharpening", 390 wide\./, 'on the first size it happens at');
  for (const word of ['Заточування', 'Ακονίζουμε']) assert.match((await says(t, `<h2 style="width:150px;word-break:break-all">${word}</h2>`))[0], /^A word is broken in the middle/, 'in any alphabet with spaces between its words');
  for (const [name, body] of Object.entries({
    'words that wrap': `<p style="${narrow}">We sharpen every knife in the drawer by hand, on a stone, while you wait.</p>`, 'a hyphen already there': '<p style="width:90px">Left-handed scissors</p>', 'words for a screen reader, in a box a pixel wide': `<div style="overflow-wrap:anywhere"><h2 style="position:absolute;width:1px;height:1px;overflow:hidden">Everything we sharpen in the workshop</h2><p style="position:absolute;clip-path:inset(50%);width:40px">Resharpening</p></div>`, 'a long name in code': '<p style="width:160px;overflow-wrap:anywhere">Run <code>resharpenEverythingInTheDrawer</code></p>', 'a hyphen the browser adds': `<p lang="en" style="${narrow};width:90px;hyphens:auto">Extraordinarily complicated resharpening</p>`,
    'a break put there': `<p style="width:210px">bookings@<wbr>secondstreet.example</p>`, 'a soft hyphen': '<p style="width:90px">Resharp&shy;ening knives</p>', 'an address on the web': `<p style="${narrow}">secondstreetsharpening.example/prices/kitchen-knives/by-post</p>`,
    'a language with no spaces': `<p lang="ja" style="${narrow}">包丁を研ぐ仕事をしていますのでいつでもお持ちください</p>`, 'a field somebody types in': `<label>Email <textarea style="width:120px">${long}</textarea></label>`, 'a big first letter': '<style>.d::first-letter{float:left;font-size:64px;line-height:.9}</style><p class="d" style="width:240px">Every blade is looked at under a lamp before it goes near a stone.</p>', 'out of sight': `<p style="${narrow};display:none">${long}</p>`,
  })) assert.deepEqual((await says(t, body)).filter(one => /broken/.test(one)), [], name);
});
// The same photograph or the same list twice on a page. Only a question, and nothing at all when there's an ordinary reason for it.
const GREY = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg==', 'base64'), shot = (src, alt, more = '') => `<img src="${src}" alt="${alt}" width="400" height="300" ${more}>`;
const asked = async (t, body) => { const project = site(t, { 'index.html': `<style>img{max-width:100%}</style><main><h1>Knives</h1>${body}</main>` }); for (const [, name] of body.matchAll(/src="\/([^"?]+)/g)) { const file = path.join(project, 'dist', name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, GREY); } return look(project); };
const HOURS = hours => `<dl>${['Monday', 'Tuesday', 'Wednesday', 'Thursday'].map((day, n) => `<dt>${day}</dt><dd>${hours[n % hours.length]}</dd>`).join('')}</dl>`;
const JOBS = tag => `<${tag}><li>Kitchen knives</li><li>Garden shears</li><li>Chisels and planes</li><li>Scissors</li></${tag}>`;
for (const [name, code, body] of [
  ['one photograph for two steps', 'picture-twice', shot('/_astro/stone.B1x2Y3z4_Z1a.webp', 'A blade on the stone') + '<p>Then we rinse it.</p>' + shot('/_astro/stone.B1x2Y3z4_Q9b.webp', 'Rinsing')],
  ['the same hours in two places', 'list-twice', `<h2>Open</h2>${HOURS(['9 to 5'])}<p>We come to you.</p><h2>When to find us</h2>${HOURS(['9 to 5'])}`],
  ['one list in two places', 'list-twice', `<h2>What we sharpen</h2>${JOBS('ul')}<p>We come to you.</p><h2>Bring us any of these</h2>${JOBS('ol')}`],
]) test(`asked about, and never failed: ${name}`, { skip }, async t => {
  const result = await asked(t, body); assert.deepEqual([result.ok, result.problems], [null, []]); assert.deepEqual(result.unsure.map(item => item.code), [code]); const [item] = result.unsure; assert.ok(item.says && item.fix && item.id); assert.deepEqual(item.look, [result.pictures[0].path], 'with a picture to look at');
});
// Space with nothing in it. The two limits come from good sites (empty.mjs), so these are plainly past them.
const WORDS_ = n => '<p style="padding:0 2rem;font-size:18px;line-height:1.6">We put an edge on every knife in the drawer while you wait, and tell you how to keep it that way for longer.</p>'.repeat(n), GAP = high => `<main><h1>Knives</h1><h2>Prices</h2>${WORDS_(3)}<div style="height:${high}"></div><h2>Find us</h2>${WORDS_(30)}</main>`;
const FLAT = `data:image/png;base64,${GREY.toString('base64')}`, WHOLE = 'position:absolute;inset:0;width:100%;height:100%';
const PART = inside => `<style>.s{height:400vh}.s>div{position:sticky;top:0;height:100vh;display:grid;place-items:center}</style><main><h1>Knives</h1>${WORDS_(20)}<section class="s"><h2 style="position:absolute;left:-999px">How it gets sharp</h2><div>${inside}</div></section>${WORDS_(30)}</main>`;
test('a bare band and a part that stays put with one line on it are asked about, with where and a picture', { skip }, async t => {
  const band_ = await look(site(t, { 'index.html': GAP('60vh') })); assert.deepEqual([band_.ok, band_.problems, band_.unsure?.map(item => item.code)], [null, [], ['bare-band']]); assert.match(band_.unsure[0].says, /half a screen or more: after "Prices" on /); assert.ok(band_.unsure[0].look.length >= 1 && band_.unsure[0].look.every(file => band_.pictures.some(picture => picture.path === file)));
  for (const grain of [`body{background:#fff url(${FLAT})}`, `body::before{content:"";position:fixed;inset:0;opacity:.05;pointer-events:none;background:url(${FLAT})}`]) assert.deepEqual((await look(site(t, { 'index.html': `<style>${grain}</style>${GAP('60vh')}` }))).unsure?.map(item => item.code), ['bare-band'], `a texture behind the whole page is still nothing: ${grain.slice(0, 20)}`);
  const part = await look(site(t, { 'index.html': PART('<p style="font-size:20px">Then we test the edge on paper.</p>') })), thin = part.unsure || []; assert.deepEqual(thin.map(item => item.code), ['thin-part'], `one question for one place: ${JSON.stringify(thin)}`); assert.match(thin[0].says, /"How it gets sharp" stays put for a whole screen of scrolling with next to nothing on it, on a computer and a phone\./); assert.deepEqual(thin[0].look, [part.scenes[0].path]); assert.equal(part.scenes[0].thin, undefined); for (const { fix } of [...band_.unsure, ...thin]) assert.match(fix, /^Is the pause the point\? .*Don't add anything just to fill it\.$/);
});
test('space that has a reason is not asked about', { skip }, async t => {
  for (const [name, body] of Object.entries({
    'room between two sections': GAP('200px'), 'a short page, bare to its end': `<main><h1>Thanks</h1><p>We'll ring you today.</p></main><footer style="position:fixed;bottom:0">Knives</footer>`,
    'a footer at the bottom of a short page': `<style>body{display:flex;flex-direction:column;min-height:100vh}footer{margin-top:auto}</style><main><h1>Thanks</h1><p>We'll ring you today.</p></main><footer>Knives, Second Street</footer>`,
    'a wide photograph of one flat colour': `<main><h1>Knives</h1>${WORDS_(3)}<img src="data:image/png;base64,${GREY.toString('base64')}" alt="A blade" style="display:block;width:100%;height:70vh">${WORDS_(30)}</main>`,
    'a photograph of one flat colour behind a section': `<main><h1>Knives</h1>${WORDS_(3)}<div style="height:70vh;background:url(${FLAT}) 0 0/cover"></div>${WORDS_(30)}</main>`,
    'one a style puts behind it': `<style>.b{position:relative;height:70vh}.b::before{content:"";${WHOLE};background:url(${FLAT}) 0 0/cover}</style><main><h1>Knives</h1>${WORDS_(3)}<div class="b"></div>${WORDS_(30)}</main>`,
    'a night sky that stays put': PART(`<img src="${FLAT}" alt="The bay at night" style="${WHOLE}">`), 'the same, behind it': PART(`<div style="${WHOLE};background:url(${FLAT}) 0 0/cover"></div>`),
    'a video that has not started': PART(`<video style="${WHOLE};background:#000"></video>`), 'a map that has not loaded': PART(`<iframe title="Where we are" srcdoc="<p></p>" style="${WHOLE};border:0"></iframe>`), 'a scene drawn on a canvas': PART(`<canvas style="${WHOLE}"></canvas>`),
    'words that come in as they are reached': `<style>.r{opacity:0;transition:opacity .9s}.r.on{opacity:1}</style><main><h1>Knives</h1>${WORDS_(20)}<div class="r">${WORDS_(20)}</div>${WORDS_(20)}</main><script>new IntersectionObserver(([one],o)=>{if(one.isIntersecting)setTimeout(()=>one.target.classList.add('on'),300)}).observe(document.querySelector('.r'))</script>`,
    'a part that stays put with plenty on it': PART(`<div style="width:90%;height:80vh;overflow:hidden">${WORDS_(12)}</div>`),
  })) { const result = await look(site(t, { 'index.html': body })), found = result.unsure?.filter(item => /^(?:bare-band|thin-part)$/.test(item.code)) || []; assert.deepEqual(found, [], `${name}: ${JSON.stringify(found)}`); }
});
test('a question the critic called fine is not asked again, and look passes', { skip }, async t => {
  const project = site(t, { 'index.html': `<main><h1>Knives</h1>${JOBS('ul')}<p>We come to you.</p>${JOBS('ul')}</main>` }), first = await look(project); assert.equal(first.ok, null); const answer = (id, verdict) => { fs.mkdirSync(path.join(project, '.palate/critique'), { recursive: true }); fs.writeFileSync(path.join(project, '.palate/critique/answers.json'), JSON.stringify({ by: 'palate-critic', answers: [{ id, verdict, why: 'The second one is the price list.' }] })); };
  answer(first.unsure[0].id, 'fault'); assert.equal((await look(project)).ok, null); answer(first.unsure[0].id, 'fine'); const then = await look(project); assert.deepEqual([then.ok, then.unsure], [true, undefined]);
  assert.ok(JSON.parse(fs.readFileSync(path.join(project, '.palate/checks/look.json'), 'utf8')).found.some(item => item.code === 'list-twice'), 'and it stays on the record');
});
test('something shown twice for an ordinary reason is not asked about', { skip }, async t => {
  for (const [name, body] of Object.entries({
    'two photographs with a number at the end': shot('/van_2.jpg', 'The van') + '<p>Every Tuesday.</p>' + shot('/van_3.jpg', 'The van at the market'),
    'a band that goes round': `<div style="display:flex;overflow:hidden">${['a', 'b', 'c', 'a', 'b', 'c'].map(n => shot(`/band-${n}.jpg`, n)).join('')}</div>`,
    'a picture laid over itself, sharp over soft': `<div style="position:relative">${shot('/one.jpg', '', 'style="filter:blur(8px)"')}${shot('/one.jpg', 'A blade', 'style="position:absolute;left:0;top:0"')}</div>`,
    'a small one beside a name, and a large one': `${shot('/nell.jpg', 'Nell').replace('400', '64').replace('300', '64')}<p>Nell</p>${shot('/nell.jpg', 'Nell at the stone')}`,
    'a menu, a footer and the choices in a form': `<nav>${JOBS('ul')}</nav>${JOBS('ul')}<form><fieldset>${JOBS('ul')}</fieldset></form><footer>${JOBS('ul')}</footer>`,
    'links down the page to each part': `<ul><li><a href="#a">Kitchen knives</a></li><li><a href="#b">Garden shears</a></li><li><a href="#c">Scissors</a></li></ul><ul><li>Kitchen knives</li><li>Garden shears</li><li>Scissors</li></ul>`,
    'two lists with one thing in common': `${JOBS('ul')}<ul><li>Kitchen knives</li><li>By post</li><li>At the market</li><li>At your door</li></ul>`,
    'a short list from a long one': `<ul>${['Kitchen knives', 'Garden shears', 'Scissors'].map(one => `<li>${one}</li>`).join('')}</ul><ul>${['Kitchen knives', 'Garden shears', 'Scissors', 'Chisels', 'Planes', 'Axes', 'Clippers'].map(one => `<li>${one}</li>`).join('')}</ul>`,
    'the hours of two branches': ['9 to 5', '10 to 4'].map(hours => `<h2>Open ${hours}</h2><ul>${['Monday', 'Tuesday', 'Wednesday', 'Thursday'].map(day => `<li><strong>${day}</strong> ${hours}</li>`).join('')}</ul>`).join(''),
    'the hours of two branches, in a dl': `<h2>In town</h2>${HOURS(['9 to 5'])}<h2>By the river</h2>${HOURS(['10 to 4'])}`,
    'two branches that swap their hours round': `<h2>In town</h2>${HOURS(['9 to 5', '10 to 4'])}<h2>By the river</h2>${HOURS(['10 to 4', '9 to 5'])}`,
    'plans that build on each other': [['Pickup', 'Sharpening', 'Return'], ['Pickup', 'Sharpening', 'Return', 'Oiling']].map(plan => `<ul>${plan.map(one => `<li>${one}</li>`).join('')}</ul>`).join(''),
    'a slider that copies its first and last picture': `<div style="overflow:hidden;width:400px"><div style="display:flex;width:2000px">${['c', 'a', 'b', 'c', 'a'].map(n => shot(`/slide-${n}.jpg`, n)).join('')}</div></div>`,
    'a band of words that goes round': `<div style="overflow:hidden;width:300px"><div style="display:flex;width:1600px">${JOBS('ul')}${JOBS('ul')}</div></div>`,
    'a large picture that is one of its own thumbnails': `${shot('/drawer-1.jpg', 'A drawer of knives').replace('400', '900').replace('300', '600')}<div>${[1, 2, 3].map(n => shot(`/drawer-${n}.jpg`, `Drawer ${n}`).replace('400', '200').replace('300', '140')).join('')}</div>`,
    'one copy that only a screen reader gets': `${JOBS('ul')}<div aria-hidden="true">${JOBS('ul')}</div>`,
  })) { const result = await asked(t, body); assert.equal(result.unsure, undefined, `${name}: ${JSON.stringify(result.unsure)}`); }
});
// The open phone menu. Whoever builds or reviews the site has to have seen it, and says how it looks.
const links = '<a href="/a/">Repairs</a><a href="/b/">Prices</a><a href="/c/">Find us</a>', shown = 'nav a{display:block;padding:1rem;color:#222}button,summary{min-width:48px;min-height:48px}';
const MENUS = {
  'a details': `<header><details><summary>Menu</summary><nav style="background:#ff0">${links}</nav></details></header>`,
  'a button with a popover': `<header><button popovertarget="m">Menu</button><nav id="m" popover style="background:#ff0;inset:0;width:100%;height:60%;border:0">${links}</nav></header>`,
  'a dialog a script opens over the whole screen': `<header><nav>${links}</nav><button aria-label="Open menu" onclick="document.querySelector('dialog').showModal()">=</button><dialog style="inset:0;width:100%;height:100%;max-width:none;max-height:none;background:#ff0;border:0"><nav>${links.replaceAll('/"', '/in/"')}</nav><button onclick="this.closest('dialog').close()">Close</button></dialog></header>`,
};
for (const [name, menu] of Object.entries(MENUS)) test(`the open phone menu is photographed: ${name}`, { skip }, async t => {
  const project = site(t, { 'index.html': `<style>${shown}</style>${menu}<main>${band('#00f', '150vh')}</main>`, 'about/index.html': 'About' }), result = await look(project);
  assert.deepEqual({ ...result.menu, path: undefined }, { page: '/', sizes: [390, 320], path: undefined }); assert.match(result.next, /menu.*say.*how it looks/i);
  const { width, height, channels, data } = decode(fs.readFileSync(path.join(project, result.menu.path))); let yellow = 0, blue = 0; for (let i = 0; i < width * height; i++) { const [r, g, b] = data.subarray(i * channels, i * channels + 3); yellow += r > 240 && g > 240 && b < 20 ? 1 : 0; blue += r < 20 && g < 20 && b > 240 ? 1 : 0; }
  assert.ok(yellow > 4000, `the menu is open in it: ${yellow}`); if (!/whole screen/.test(name)) assert.ok(blue > 4000, `and so is whatever shows behind it: ${blue}`);
  assert.deepEqual(result.problems, [], 'how a menu is laid out is for a person to judge');
});
test('a site with no phone menu passes, and it says there was none', { skip }, async t => {
  const result = await look(site(t, { 'index.html': `<style>${shown}</style><header><nav>${links}</nav><button type="button">Dark</button></header><main><h1>Knives</h1></main>` })); assert.equal(result.ok, true); assert.match(result.menu, /no phone menu/); assert.doesNotMatch(result.next, /menu/);
});
test('a menu that takes its time is photographed once it has stopped, and one that never stops says so', { skip }, async t => {
  const slides = more => `<style>${shown}#m{position:fixed;inset:0;background:#ff0;transform:translateX(100%);transition:transform 1.4s}#m.on{transform:none}#m a{opacity:0;transition:opacity .3s}#m.on a{opacity:1}#m.on a:nth-child(2){transition-delay:1.2s}#m.on a:nth-child(3){transition-delay:1.8s;margin-top:40vh;font-size:60px}${more}</style><header style="position:relative;z-index:3"><button type="button" onclick="document.querySelector('#m').classList.toggle('on')">Menu</button></header><nav id="m">${links}</nav><main>${band('#00f', '150vh')}</main>`;
  const project = site(t, { 'index.html': slides('') }), { menu } = await look(project), { width, height, channels, data } = decode(fs.readFileSync(path.join(project, menu.path))); let blue = 0, dark = 0; for (let i = 0; i < width * height; i++) { const [r, g, b] = data.subarray(i * channels, i * channels + 3); blue += r < 20 && g < 20 && b > 240 ? 1 : 0; dark += i > width * height * 0.4 && r < 90 && g < 90 && b < 90 ? 1 : 0; }
  assert.equal(blue, 0, 'the page has gone from behind it'); assert.ok(dark > 300, `and its last link has arrived: ${dark}`); assert.equal(menu.moving, undefined);
  const never = await look(site(t, { 'index.html': slides('@keyframes sway{to{margin-left:80px}}#m.on a{animation:sway .4s infinite alternate;opacity:1;transition:none}') })); assert.match(never.menu.moving, /still moving/);
});
test('a menu with one link, or with only words, is a menu, and a button that changes the colours is not', { skip }, async t => {
  for (const inside of ['<a href="/a/">Repairs</a>', '<p style="color:#222">Closed until Monday, back at eight.</p>']) { const { menu } = await look(site(t, { 'index.html': `<style>${shown}</style><header><details><summary>Menu</summary><nav style="background:#ff0">${inside}</nav></details></header><main><h1>Knives</h1></main>` })); assert.deepEqual(menu.sizes, [390, 320], inside); }
  assert.match((await look(site(t, { 'index.html': `<style>${shown}.d{background:#111;color:#fff}</style><header><button type="button" onclick="document.body.classList.toggle('d')">Dark</button></header><main><h1>Knives</h1></main>` }))).menu, /no phone menu/);
});
// A part of the page that stays put while somebody scrolls through several screens. Whoever builds or reviews the
// site sees every stop of it. Whether it's worth the scrolling is theirs to say, so nothing here passes or fails on it.
const HELD = (screens, more = '') => `<style>.s{height:${screens * 100}vh}.s>div{position:sticky;top:0;height:100vh}</style><main>${band('#ddd', '60vh')}<section class="s" ${more}><div></div></section>${band('#ddd', '120vh')}</main><script>const s=document.querySelector('.s');addEventListener('scroll',()=>{const b=s.getBoundingClientRect(),p=Math.min(1,Math.max(0,-b.top/(b.height-innerHeight)));s.firstElementChild.style.background=\`rgb(\${Math.round(255*(1-p))},0,\${Math.round(255*p)})\`})</script>`;
test('every stop of a part that stays put is photographed, on a computer and a phone, with how long it is', { skip }, async t => {
  const project = site(t, { 'index.html': HELD(3.5, 'data-signature="the tide coming in"'), 'about/index.html': '<h1>About</h1>' }), result = await look(project); assert.deepEqual(result.problems, []); assert.equal(result.scenes.length, 1);
  const [{ path: file, ...scene }] = result.scenes; assert.deepEqual(scene, { page: '/', name: 'the tide coming in', screens: { computer: 3.5, phone: 3.5 }, stops: { computer: 6, phone: 6 } }); assert.match(result.next, /stays put.*what each stop adds/s);
  // The first stop is red and the last is blue, on both.
  const { width, height, channels, data } = decode(fs.readFileSync(path.join(project, file))); let red = 0, blue = 0; for (let i = 0; i < width * height; i++) { const [r, , b] = data.subarray(i * channels, i * channels + 3); red += r > 245 && b < 12 ? 1 : 0; blue += b > 245 && r < 12 ? 1 : 0; } assert.ok(red > 20000 && blue > 20000, `${red} red, ${blue} blue`);
  // Six across, each 270 wide with 8 between, the phone's under the computer's. The phone's first stop is red well past the 190 it used to be.
  assert.equal(width, 6 * 278 + 8); const top = 8 + Math.round((270 * 900) / 1440) + 8, tall = Math.round((270 * 844) / 390), at = (x, y) => [...data.subarray((y * width + x) * channels, (y * width + x) * channels + 3)];
  for (const [x, y] of [[12, top + 4], [250, top + 4], [12, top + tall - 5], [250, top + tall - 5]]) { const [r, , b] = at(x, y); assert.ok(r > 245 && b < 12, `${x}, ${y}: ${at(x, y)}`); }
  assert.ok(height <= 8 + 177 + 593 + 4, `${height} high`);
});
const STORY = '<p style="padding:2rem">We put an edge on it while you wait, and tell you how to keep it.</p>'.repeat(40);
test('a picture that stays put on part of the screen while the words go past is a part that stays put', { skip }, async t => {
  const half = await look(site(t, { 'index.html': `<style>@media(max-width:600px){.two{display:block !important}.pic{height:38vh !important}}</style><main><section class="two" style="display:grid;grid-template-columns:1fr 1fr"><div style="height:100%"><div class="pic" style="position:sticky;top:0;height:100vh;background:#345"></div></div><div>${STORY}</div></section></main>` })); assert.equal(half.scenes.length, 1); assert.ok(half.scenes[0].screens.computer > 2, JSON.stringify(half.scenes)); assert.ok(half.scenes[0].stops.computer >= 4);
  const over = await look(site(t, { 'index.html': `<main><section><div style="position:sticky;top:0;height:44vh;background:#345"></div>${STORY}</section></main>` })); assert.deepEqual(Object.keys(over.scenes[0].screens), ['computer', 'phone']);
});
test('steps that each stay put inside one part are one part, from the first to the last', { skip }, async t => {
  const steps = ['Wash it', 'Grind it', 'Hone it', 'Test it'].map((name, i) => `<div style="height:110vh"><div style="position:sticky;top:0;height:70vh;background:rgb(${60 * i},80,90)"><h3>${name}</h3></div></div>`).join('');
  const { scenes } = await look(site(t, { 'index.html': `<main>${band('#ddd', '60vh')}<section><h2>How a knife gets sharp</h2>${steps}</section>${band('#ddd', '120vh')}</main>` })); assert.equal(scenes.length, 1, JSON.stringify(scenes)); assert.equal(scenes[0].name, 'How a knife gets sharp'); assert.ok(scenes[0].screens.computer >= 4.3 && scenes[0].screens.computer <= 4.7, JSON.stringify(scenes[0].screens)); assert.ok(scenes[0].stops.phone >= 8);
});
test('a bar, a list of links beside a page and a heading that sticks are not parts that stay put, and with none nothing is said', { skip }, async t => {
  const result = await look(site(t, { 'index.html': `<header style="position:sticky;top:0;height:60px;background:#eee">Knives</header><main><div style="display:grid;grid-template-columns:1fr 3fr"><div><nav style="position:sticky;top:60px;height:50vh"><a href="/" style="display:block;padding:1rem">Home</a></nav></div><div>${STORY}</div></div><section><h2 style="position:sticky;top:60px;background:#fff">Prices</h2>${'<p>Eight dollars a knife.</p>'.repeat(40)}</section></main>` })); assert.equal(result.scenes, undefined); assert.doesNotMatch(result.next, /stays put/);
});
test('one that only a computer has is shown for the computer', { skip }, async t => {
  const project = site(t, { 'index.html': HELD(4).replace('</style>', '@media(max-width:600px){.s{height:auto}.s>div{position:static}}</style>') }), [scene] = (await look(project)).scenes; assert.equal(decode(fs.readFileSync(path.join(project, scene.path))).width, 6 * 338 + 8, 'a computer by itself is drawn wider'); assert.deepEqual([scene.screens, scene.stops], [{ computer: 4 }, { computer: 7 }]); assert.equal(scene.name, 'the 2nd part of the page');
});
test('one that only a phone has is shown for the phone, as wide as beside a computer\'s', { skip }, async t => {
  const project = site(t, { 'index.html': HELD(4).replace('</style>', '@media(min-width:601px){.s{height:auto}.s>div{position:static}}</style>') }), [scene] = (await look(project)).scenes; assert.deepEqual([scene.screens, scene.stops], [{ phone: 4 }, { phone: 7 }]);
  assert.equal(decode(fs.readFileSync(path.join(project, scene.path))).width, 6 * 278 + 8);
});
test('a button that says menu and opens nothing is said', { skip }, async t => {
  const result = await look(site(t, { 'index.html': `<header><button type="button">Menu</button></header><main><h1>Knives</h1></main>` })); assert.match(result.menu, /"Menu".*nothing opened/);
});
// macOS refuses a sandbox inside a sandbox, and Chrome tries to make its own. So a session that was itself
// sandboxed got "the browser closed" from every look and motion check.
const seatbelt = process.platform !== 'darwin' || !fs.existsSync('/usr/bin/sandbox-exec') ? 'only macOS has this kind of sandbox' : alreadyContained() ? 'already inside a sandbox, so a second one cannot be made' : skip;
const run = (script, { inside, env = {} }) => { const node = [process.execPath, '--input-type=module', '-e', script], [command, ...args] = inside ? ['/usr/bin/sandbox-exec', '-p', '(version 1)(allow default)(allow process-exec (literal "/bin/ps") (with no-sandbox))', ...node] : node; return new Promise(resolve => { const child = spawn(command, args, { env: { ...process.env, ...env } }); let out = '', err = ''; child.stdout.on('data', data => { out += data; }); child.stderr.on('data', data => { err += data; }); child.on('close', () => resolve({ out: out.trim(), err })); }); };
const from = name => JSON.stringify(new URL(name, import.meta.url).href);
test('the browser is asked to drop its guard only where macOS has refused a second sandbox', { skip: seatbelt }, async t => {
  // A stand-in browser that writes down how it was started, and stops.
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'palate-args-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true })); const stub = path.join(folder, 'browser'), said = path.join(folder, 'args');
  fs.writeFileSync(stub, `#!/bin/sh\nprintf '%s\\n' "$@" > '${said}'\nexit 1\n`, { mode: 0o755 });
  const script = `import { openBrowser } from ${from('../live/motion/browser.mjs')}; await openBrowser().catch(() => {});`;
  await run(script, { inside: false, env: { PALATE_BROWSER: stub } }); const outside = fs.readFileSync(said, 'utf8'); assert.match(outside, /^--headless=new$/m); assert.doesNotMatch(outside, /sandbox|host-resolver/);
  await run(script, { inside: true, env: { PALATE_BROWSER: stub } }); const within = fs.readFileSync(said, 'utf8'); assert.match(within, /^--no-sandbox$/m); assert.match(within, /^--host-resolver-rules=MAP \* ~NOTFOUND/m, 'never one without the other');
});
test('without its guard, the browser can reach nothing but this computer', { skip: seatbelt }, async t => {
  const mine = Object.values(os.networkInterfaces()).flat().find(one => one.family === 'IPv4' && !one.internal)?.address; if (!mine) return t.skip('this computer has no address but its own');
  let asked = 0; const other = http.createServer((request, response) => { asked++; response.end(''); }); await new Promise(resolve => other.listen(0, '0.0.0.0', resolve)); t.after(() => other.close());
  const project = site(t, { 'index.html': `<img src="http://${mine}:${other.address().port}/a.png" width="9" height="9" alt=""><script src="http://${mine}:${other.address().port}/a.js"></script>Home` }), script = `import { look } from ${from('../live/look.mjs')}; const r = await look(${JSON.stringify(project)}); console.log(r.ok, Boolean(r.leftOut));`;
  assert.equal((await run(script, { inside: false })).out, 'true false'); assert.ok(asked > 0, 'an ordinary look loads it, so this test can tell'); asked = 0;
  const { out, err } = await run(script, { inside: true }); assert.equal(out, 'true true', err); assert.equal(asked, 0);
});
test('it works from inside a sandboxed session, and keeps the browser\'s own guard everywhere else', { skip: seatbelt }, t => {
  const project = site(t, { 'index.html': band('#f00', '100vh') + band('#00f', '100vh') });
  const script = `import { look } from ${JSON.stringify(new URL('../live/look.mjs', import.meta.url).href)}; import { alreadyContained } from ${JSON.stringify(new URL('../live/motion/browser.mjs', import.meta.url).href)}; const r = await look(${JSON.stringify(project)}); console.log(alreadyContained(), r.ok, r.pictures.length);`;
  const inside = spawnSync('/usr/bin/sandbox-exec', ['-p', '(version 1)(allow default)(allow process-exec (literal "/bin/ps") (with no-sandbox))', process.execPath, '--input-type=module', '-e', script], { encoding: 'utf8' });
  assert.equal(inside.stdout.trim(), 'true true 2', inside.stderr); assert.equal(alreadyContained(), false);
});
test('a site built again while the browser was starting is not looked at under the old build', { skip: skip || (process.platform === 'win32' && 'needs a shell script') }, async t => {
  const { motionCheck } = await import('../live/motion/check.mjs'), project = site(t, { 'index.html': band('#f00', '100vh') }), real = findBrowser(), was = process.env.PALATE_BROWSER, slow = path.join(project, 'browser.sh');
  // The browser, except that somebody builds the site as it opens.
  fs.writeFileSync(slow, `#!/bin/sh\nprintf '<p>Built again</p>' >> ${JSON.stringify(path.join(project, 'dist/index.html'))}\nexec ${JSON.stringify(real)} "$@"\n`, { mode: 0o755 });
  process.env.PALATE_BROWSER = slow; t.after(() => { if (was === undefined) delete process.env.PALATE_BROWSER; else process.env.PALATE_BROWSER = was; });
  for (const [name, check] of Object.entries({ look, motion: motionCheck })) { await assert.rejects(check(project), /built again while this was starting/, name); assert.equal(fs.existsSync(path.join(project, `.palate/checks/${name}.json`)), false, name); }
});
for (const name of ['look', 'motion']) test(`the record ${name === 'look' ? 'look' : 'motion check'} leaves says whether everything on the pages was the site's own`, { skip }, async t => {
  const check = name === 'look' ? look : (await import('../live/motion/check.mjs')).motionCheck, alone = async body => { const project = site(t, { 'index.html': body }); await check(project); return JSON.parse(fs.readFileSync(path.join(project, `.palate/checks/${name}.json`), 'utf8')).alone; };
  assert.equal(await alone(band('#f00', '100vh')), !alreadyContained()); assert.equal(await alone('<img src="https://pictures.invalid/a.png" alt="A knife" width="10" height="10">'), false);
});
test('a look or a motion check that ran out of time leaves no record for verify', { skip }, async t => {
  const { motionCheck } = await import('../live/motion/check.mjs'), project = site(t, { 'index.html': band('#f00', '100vh') });
  for (const [name, check] of Object.entries({ look, motion: motionCheck })) { await check(project, { over: () => true }); assert.equal(fs.existsSync(path.join(project, `.palate/checks/${name}.json`)), false, name); await check(project, { over: () => false }); assert.equal(fs.existsSync(path.join(project, `.palate/checks/${name}.json`)), true, name); }
});
