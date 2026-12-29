// What a slow phone shows while the page is still arriving: a hole where the main picture goes, and the
// main content coming too late. Every page that should be caught has a twin that shouldn't.
import test from './lib/counted.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { motionCheck } from '../live/motion/check.mjs';
import { findBrowser } from '../live/motion/browser.mjs';

const skip = findBrowser() ? false : 'there is no browser on this computer';
/** A picture that weighs what it says: coloured noise doesn't pack down, and the flat rest of it weighs nothing. */
function picture(kb) {
  const width = 600, height = 800, rows = Math.min(height, Math.round((kb * 1000) / (width * 3))), noise = crypto.createHash('shake256', { outputLength: rows * width * 3 }).update(String(kb)).digest(), lines = [];
  for (let y = 0; y < height; y++) { const line = Buffer.alloc(1 + width * 3); for (let x = 0; x < width * 3; x++) line[1 + x] = y % Math.ceil(height / rows) ? (x % 3 ? 90 + ((y * 7) % 60) : 160 - (y % 50)) : noise[(Math.floor(y / Math.ceil(height / rows)) * width * 3 + x) % noise.length]; lines.push(line); }
  const chunk = (type, body) => { const head = Buffer.alloc(8), all = Buffer.concat([Buffer.from(type), body]), end = Buffer.alloc(4); head.writeUInt32BE(body.length); head.write(type, 4, 'latin1'); end.writeUInt32BE(zlib.crc32(all)); return Buffer.concat([head, body, end]); }, size = Buffer.alloc(13); size.writeUInt32BE(width); size.writeUInt32BE(height, 4); size[8] = 8; size[9] = 2;
  // A chunk every reader skips, to bring it up to the weight.
  const packed = zlib.deflateSync(Buffer.concat(lines)), rest = Math.max(0, kb * 1000 - packed.length), fill = crypto.createHash('shake256', { outputLength: rest || 1 }).update('fill').digest();
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', size), ...(rest ? [chunk('fiLl', fill)] : []), chunk('IDAT', packed), chunk('IEND', Buffer.alloc(0))]);
}
const HEAVY = picture(900), SMALL = picture(90), MIDDLING = picture(300), CLOSE = picture(430);
const page = (body, css = '') => `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Marsh Kayaks</title><style>body{margin:0;font:18px/1.5 sans-serif;color:#222;background:#fbf8f1}h1{font-size:2.4rem;line-height:1.05;margin:1.5rem}p{margin:1.5rem;font-size:1.2rem}img{display:block;width:100%;height:auto}${css}</style></head><body><main>${body}<p>We launch at the boat ramp, an hour before the tide turns.</p><div style="height:900px"></div></main></body></html>`;
const WORDS = '<h1>Paddle the marsh at first light</h1>', IMG = (more = '') => `<img src="/marsh.png" width="600" height="800" alt="A kayak among reeds" ${more}>`;
/** What a small blurred copy of that picture looks like: the average colour of each part of it. */
const TINY = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 6 8" preserveAspectRatio="none"><rect width="6" height="4" fill="#8c7d7d"/><rect y="4" width="6" height="4" fill="#7f7474"/></svg>')}`;
async function load(t, html, image, more = {}, options = {}) {
  const project = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'palate-load-')); t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  for (const [name, data] of Object.entries({ 'index.html': html, 'marsh.png': image, ...more })) { fs.mkdirSync(path.dirname(path.join(project, 'dist', name)), { recursive: true }); fs.writeFileSync(path.join(project, 'dist', name), data); }
  const { problems, unsure, measured } = await motionCheck(project, { parts: ['load'], ...options }), codes = list => list.map(item => item.code).filter(code => code !== 'no-signature');
  return { fails: codes(problems), asks: codes(unsure), items: [...problems, ...unsure], measured: measured.pages['/'], project };
}

test('a hole where the main picture goes, while the words are already up', { skip }, async t => {
  const seen = await load(t, page(WORDS + IMG()), MIDDLING); assert.deepEqual(seen.asks, ['picture-hole'], JSON.stringify(seen.measured));
  const [item] = seen.items.filter(one => one.code === 'picture-hole'); assert.match(item.says, /slow phone.*hole.*\d\.\d seconds/); assert.match(item.fix, /colour|small/);
  assert.ok(fs.statSync(path.join(seen.project, item.look[0])).size > 500, 'with a picture of the hole');
});
test('no hole and no question with a small preview there while it loads', { skip }, async t => { const seen = await load(t, page(WORDS + IMG(), `img{background:url("${TINY}") center/cover}`), MIDDLING); assert.deepEqual([seen.fails, seen.asks], [[], []], JSON.stringify(seen.measured)); });
// A colour in its place isn't a hole. It's still a blank block for as long as it lasts, so somebody decides whether that's good enough.
for (const [name, html] of [
  ['a colour of its own', page(WORDS + IMG(), 'img{background:#6f7f70}')], ['a pale tint only a little darker than the page', page(WORDS + IMG(), 'img{background:#e9e2d2}')],
  ['a shaded panel, with a smaller picture and a line of words on it', page(`${WORDS}<div style="position:relative;background:linear-gradient(160deg,#c9d2c0,#6f8a72 60%,#39503f)">${IMG()}<img src="/logo.png" width="60" height="80" alt="A paddle" style="position:absolute;left:34%;top:30%;width:120px"><p style="position:absolute;left:0;bottom:0;color:#fff">Loading the marsh</p></div>`)],
  ['a panel round it, with a smaller picture in the middle that comes at once', page(`${WORDS}<div style="position:relative;background:#c9d2c0">${IMG()}<img src="/logo.png" width="60" height="80" alt="A paddle" style="position:absolute;left:40%;top:40%;width:70px"></div>`)],
]) test(`a picture that comes late behind ${name} is a question, and not a hole`, { skip }, async t => {
  const seen = await load(t, html, MIDDLING, { 'logo.png': picture(2) }); assert.deepEqual([seen.fails, seen.asks], [[], ['late-picture']], JSON.stringify(seen.measured)); const [item] = seen.items.filter(one => one.code === 'late-picture'); assert.match(item.says, /words are up after 0\.\d seconds.*marsh\.png, after 1\.\d.*plain panel in its place/); assert.doesNotMatch(item.says, /hole/); assert.ok(item.look[0]);
});
test('a colour that holds the place only for a moment is no question', { skip }, async t => { const seen = await load(t, page(WORDS + IMG(), 'img{background:#6f7f70}'), SMALL); assert.deepEqual([seen.fails, seen.asks], [[], []], JSON.stringify(seen.measured)); });
test('a picture that comes soon after the words is no hole', { skip }, async t => { const seen = await load(t, page(WORDS + IMG()), SMALL); assert.deepEqual([seen.fails, seen.asks], [[], []], JSON.stringify(seen.measured)); });
test('a picture behind the words, over a section with its own colour, is no hole, and over nothing it is', { skip }, async t => {
  const hero = css => page(`<section class="hero">${IMG()}<h1>Paddle the marsh at first light</h1></section>`, `.hero{position:relative;height:100vh;${css}}.hero img{position:absolute;inset:0;height:100%;object-fit:cover}.hero h1{position:relative;color:#fff;padding-top:55vh}`);
  assert.deepEqual((await load(t, hero('background:#2f3d35'), MIDDLING)).asks, ['late-picture']);
  assert.deepEqual((await load(t, hero('').replace('background:#fbf8f1', ''), MIDDLING)).asks, ['picture-hole']);
});
test('a background picture leaves a hole as well', { skip }, async t => {
  assert.deepEqual((await load(t, page(`${WORDS}<div class="photo"></div>`, '.photo{height:60vh;background:url(/marsh.png) center/cover}'), MIDDLING)).asks, ['picture-hole']);
});
test('a drawing that a script starts late leaves a hole, even after everything has loaded, and one that is quick does not', { skip }, async t => {
  const scene = after => page(`${WORDS}<canvas width="390" height="500" style="display:block;width:100%"></canvas><script>addEventListener('load',()=>setTimeout(()=>{const c=document.querySelector('canvas').getContext('2d');c.fillStyle='#246';c.fillRect(0,0,390,500)},${after}))</script>`);
  assert.deepEqual((await load(t, scene(2600), SMALL)).asks, ['picture-hole']); assert.deepEqual((await load(t, scene(50), SMALL)).asks, []);
});
test('the starter\'s own way of uncovering a picture leaves no hole, and one that takes long is a question', { skip }, async t => {
  const from = name => fs.readFileSync(new URL(`../../templates/live-astro-project/src/motion/${name}`, import.meta.url), 'utf8');
  const html = page(`${WORDS}<div data-motion="uncover">${IMG()}</div>`).replace('</title>', '</title><link rel="stylesheet" href="/motion.css">').replace('</body>', `<script>${from('cover.js')}</script></body>`);
  assert.deepEqual((await load(t, html, MIDDLING, { 'motion.css': from('motion.css') })).asks, ['late-picture']); assert.deepEqual((await load(t, html, SMALL, { 'motion.css': from('motion.css') })).asks, []);
});
test('a white thing photographed on white, on a white page, is no hole', { skip }, async t => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 80"><rect width="60" height="80" fill="#fff"/><circle cx="30" cy="40" r="9" fill="#a33"/></svg>';
  assert.deepEqual((await load(t, page(`${WORDS}<img src="/cup.svg" width="600" height="800" alt="A cup">`).replace('background:#fbf8f1', 'background:#fff'), SMALL, { 'cup.svg': svg })).asks, []);
});
// Pages like real ones: more than one picture, a ground that isn't flat, and a gap that isn't obvious. The length
// is held to what the browser itself says: when the first words were painted, and when the picture was.
const PATTERN = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><path d="M0 12H24M12 0V24" stroke="#9fb4a4" stroke-width="3"/></svg>')}`, WEAVE = `background:#eef0e4 url("${PATTERN}")`, seconds = text => parseFloat(text);
const honest = ({ measured }) => assert.ok(Math.abs(seconds(measured.hole) - (seconds(measured.mainContent) - seconds(measured.firstWords))) <= 0.2, JSON.stringify(measured));
for (const [name, html] of [
  ['a pattern over the whole page', page(WORDS + IMG()).replace('background:#fbf8f1', WEAVE)],
  ['a pattern on the opening section, and the picture smaller than it', page(`<section class="top">${WORDS}<div style="padding:0 1.5rem">${IMG()}</div></section>`, `.top{${WEAVE};min-height:100vh}`)],
  ['a pattern drawn by the page itself', page(WORDS + IMG(), `body{position:relative}body::before{content:"";position:absolute;inset:0;z-index:-1;${WEAVE}}`).replace(';background:#fbf8f1', '')],
  ['a tinted section bigger than the picture', page(`<section style="background:#dfe6d8;padding:1rem 1.5rem 6rem">${WORDS}${IMG()}</section>`)],
  ['a quick logo and a quick small picture as well', page(`<img src="/logo.png" width="60" height="80" alt="Marsh Kayaks" style="width:48px;margin:1rem">${WORDS}${IMG()}<img src="/logo.png" width="60" height="80" alt="A paddle" style="width:90px">`)],
  ['the picture made by the styles of a box with nothing in it', page(`${WORDS}<div class="photo"></div>`, '.photo{position:relative;height:60vh}.photo::before{content:"";position:absolute;inset:0;background:url(/marsh.png) center/cover}')],
]) test(`the main picture is the one that's missing, with ${name}, and the hole is as long as it was`, { skip }, async t => { const seen = await load(t, html, MIDDLING, { 'logo.png': picture(2) }); assert.deepEqual([seen.fails, seen.asks], [[], ['picture-hole']], JSON.stringify(seen.measured)); if (!/styles of a box/.test(name)) honest(seen); });
for (const [name, html] of [
  ['only a pattern, and no picture at all', page(WORDS).replace('background:#fbf8f1', WEAVE)],
]) test(`no hole with ${name}`, { skip }, async t => { const seen = await load(t, html, MIDDLING); assert.deepEqual([seen.fails, seen.asks], [[], []], JSON.stringify(seen.measured)); });
test('a picture that fades in has arrived when it can be seen, and not at its first trace', { skip }, async t => {
  // 0.9 of a second to fade in, from when the file has come. Two thirds of the way is when it reads as a picture.
  const fades = page(WORDS + IMG(`onload="this.classList.add('in')"`), 'img{opacity:0;transition:opacity .9s linear}img.in{opacity:1}'), quick = await load(t, page(WORDS + IMG()), picture(150)), slow = await load(t, fades, picture(150)); assert.deepEqual(slow.asks, ['picture-hole'], JSON.stringify(slow.measured));
  const more = seconds(slow.measured.hole) - seconds(quick.measured.hole); assert.ok(more >= 0.4 && more <= 0.9, `${more} longer: ${JSON.stringify([quick.measured, slow.measured])}`);
});
test('a picture that settles into its size as it arrives is there from the start', { skip }, async t => {
  const zooms = page(`${WORDS}<div style="overflow:hidden">${IMG(`onload="this.classList.add('in')"`)}</div>`, 'img{transform:scale(1.06);transition:transform 1.6s ease-out}img.in{transform:none}'); honest(await load(t, zooms, MIDDLING));
});
// Pictures a script makes. What they show is in a file the script asks for once it's running, so the page has loaded, and
// the screen may be holding still, long before the picture is there.
const DATA = kb => crypto.createHash('shake256', { outputLength: kb * 1000 }).update('reeds').digest(), LIBRARY = kb => `/*${DATA(kb).toString('base64').slice(0, kb * 1000)}*/\n`;
const PIECES = `const pieces = (d, w, h) => Array.from({ length: 700 }, (_, i) => { const a = d[i + 1400] / 40.6, r = Math.sqrt(d[i + 2100] / 256); return { x: w * (.5 + Math.cos(a) * r * .42), y: h * (.5 + Math.sin(a) * r * .42), colour: 'hsl(' + (110 + d[i] / 2) + ' 50% ' + (10 + d[i + 700] / 6) + '%)' }; });
const come = async () => new Uint8Array(await fetch('/scene.bin').then(answer => answer.arrayBuffer()));`;
const CANVAS = (size = 1, stand = '#c9b98f') => `${PIECES} const el = document.querySelector('canvas'), c = el.getContext('2d'), w = el.width = 780, h = el.height = 1000, S = ${size};
const flat = () => { c.clearRect(0, 0, w, h); c.fillStyle = '${stand}'; c.beginPath(); c.ellipse(w / 2, h / 2, w * .46 * S, h * .46 * S, 0, 0, 7); c.fill(); }, full = d => { flat(); for (const { x, y, colour } of pieces(d, w * S, h * S)) { c.fillStyle = colour; c.fillRect(x + w * (1 - S) / 2 - 20, y + h * (1 - S) / 2 - 20, 40, 40); } };`;
const SCENE = '.scene{position:relative;height:60vh;overflow:hidden}.scene>*{position:absolute;inset:0;width:100%;height:100%}';
const scene = (inside, css = '') => page(`${WORDS}<div class="scene">${inside}</div>`, SCENE + css).replace('</body>', '<script type="module" src="/scene.js"></script></body>');
const REEDS = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 390 500" preserveAspectRatio="none"><rect width="390" height="500" fill="#8a9a70"/>${Array.from({ length: 160 }, (_, i) => `<rect x="${(i * 73) % 390}" y="${(i * 131) % 500}" width="44" height="44" fill="hsl(${110 + ((i * 7) % 90)} 50% ${10 + ((i * 13) % 42)}%)"/>`).join('')}</svg>`)}`, PHOTO = `<img src="${REEDS}" alt="Reeds">`;
const drawn = (t, html, js, { kb = 300, library = 60 } = {}) => load(t, html, SMALL, { 'late.woff2': fs.readFileSync(new URL('../../templates/live-astro-project/src/launch/fallback.woff2', import.meta.url)), 'first.svg': decodeURIComponent(REEDS.split(',')[1]).replace(/<rect width="390"[^>]*>/, '').replace(/hsl\(\d+ 50% (\d+)%/g, (_, light) => `hsl(20 90% ${30 + light / 2}%`).replace('</svg>', `<!--${DATA(60).toString('base64').replace(/-/g, '')}--></svg>`), 'scene.js': LIBRARY(library) + js, 'scene.bin': DATA(kb) });
const LATER = 'const d = await come(); full(d);';
for (const [name, html, js, more] of [
  ['draws on a canvas, with a flat shape there first', scene('<canvas></canvas>'), `${CANVAS()} flat(); ${LATER}`],
  ['draws on a canvas, with a flat shape there first in much the same colour', scene('<canvas></canvas>'), `${CANVAS(1, '#2f6f66')} flat(); ${LATER}`],
  ['draws in the middle of a canvas, with the page showing round it', scene('<canvas></canvas>'), `${CANVAS(0.6)} flat(); ${LATER}`],
  ['adds to the page, canvas and all', scene(''), `document.querySelector('.scene').append(document.createElement('canvas')); ${CANVAS()} ${LATER}`],
  ['draws as an svg', scene('<svg viewBox="0 0 390 500"></svg>'), `${PIECES} const d = await come(); for (const { x, y, colour } of pieces(d, 390, 500)) { const one = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); for (const [name, value] of Object.entries({ x: x - 12, y: y - 12, width: 24, height: 24, fill: colour })) one.setAttribute(name, value); document.querySelector('svg').append(one); }`],
  ['builds out of ordinary boxes', scene(''), `${PIECES} const d = await come(); for (const { x, y, colour } of pieces(d, 100, 100)) { const one = document.createElement('i'); one.style.cssText = 'position:absolute;width:28px;height:28px;left:' + (x - 3) + '%;top:' + (y - 3) + '%;background:' + colour; document.querySelector('.scene').append(one); }`],
]) test(`nothing where the main picture goes, for a long while, when a script ${name}`, { skip }, async t => {
  const seen = await drawn(t, html, js, more); assert.deepEqual([seen.fails, seen.asks], [[], ['picture-hole']], JSON.stringify(seen.measured));
  const wait = seconds(seen.measured.hole); assert.ok(wait > 1.6 && wait < 3.4, `${wait}, until the picture itself and not the first thing drawn`); assert.doesNotMatch(seen.items.find(one => one.code === 'picture-hole').says, /more than/, 'it was seen to arrive'); assert.ok(seen.items.find(one => one.code === 'picture-hole').look[0]);
});
for (const [name, html, js] of [
  ['with a small preview of it there from the start', scene('<canvas></canvas>', `.scene{background:url("${REEDS}") center/100% 100%}`), `${CANVAS()} ${LATER}`],
  ['that never stops moving, and is there from the start', scene('<canvas></canvas>'), `${CANVAS()} const d = DATA_; (function turn(at) { c.save(); c.translate(Math.sin(at / 500) * 12, 0); full(d); c.restore(); requestAnimationFrame(turn); })(0);`.replace('DATA_', `Uint8Array.from({ length: 2800 }, (_, i) => (i * 7919 + (i * i) % 251) % 256)`)],
]) test(`no question about a picture a script draws, ${name}`, { skip }, async t => { const seen = await drawn(t, html, js, { library: 20 }); assert.deepEqual([seen.fails, seen.asks], [[], []], JSON.stringify(seen.measured)); });
const INLINE = `<svg viewBox="0 0 390 500" preserveAspectRatio="none">${decodeURIComponent(REEDS.split(',')[1]).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>`;
for (const [name, first, swap] of [
  ['when a drawing takes its place too soon', `${PHOTO}<canvas style="opacity:0"></canvas>`, `${CANVAS()} flat(); el.style.opacity = 1; document.querySelector('.scene img').remove(); ${LATER}`],
  ['when its own shapes are taken out and put back', INLINE, `const s = document.querySelector('svg'), all = s.innerHTML; s.innerHTML = '<ellipse cx="195" cy="250" rx="180" ry="230" fill="#c9b98f"/>'; await fetch('/scene.bin').then(answer => answer.arrayBuffer()); s.innerHTML = all;`],
]) test(`a picture that shows, turns flat while a file loads, and comes back is a question, ${name}`, { skip }, async t => {
  const seen = await drawn(t, scene(first), swap, { library: 160 });
  assert.deepEqual([seen.fails, seen.asks], [[], ['picture-lost']], JSON.stringify(seen.measured)); const [item] = seen.items.filter(one => one.code === 'picture-lost'), [, up, lost, back] = /up after (\d\.\d) seconds.*at (\d\.\d).*comes back at (\d\.\d)/.exec(item.says).map(Number);
  assert.ok(up < 0.8 && lost > up && back - lost > 1 && back - lost < 2.4, item.says); assert.match(item.fix, /until/); assert.ok(item.look[0], 'with a picture of it lost');
});
for (const [name, html, js] of [
  ['until the one that takes its place is ready', scene(`${PHOTO}<canvas style="opacity:0;transition:opacity .4s"></canvas>`), `${CANVAS()} ${LATER} el.style.opacity = 1;`],
  ['until the one that takes its place is ready, though it has gaps the page shows through', scene('<img src="/first.svg" alt="Reeds"><canvas style="opacity:0"></canvas>'), `${CANVAS()} ${LATER} el.style.opacity = 1;`],
  ['with the next one drawn over it, and it still there underneath', scene('<img src="/first.svg" alt="Reeds"><canvas></canvas>'), `${CANVAS()} ${LATER}`],
  ['while others fade in over it, one after another', scene(`${PHOTO}<img class="two" src="${REEDS.replaceAll('hsl(1', 'hsl(2')}" alt="The ramp">`, '.two{animation:turn 4s infinite}@keyframes turn{0%,40%{opacity:0}55%,85%{opacity:1}100%{opacity:0}}'), 'await fetch("/scene.bin")'],
]) test(`no question about a picture that stays up ${name}`, { skip }, async t => { const seen = await drawn(t, html, js, { library: 160 }); assert.deepEqual([seen.fails, seen.asks], [[], []], JSON.stringify(seen.measured)); });
test('a file so big it is still coming when the check has to stop is said to take more than that, and holds nothing up', { skip }, async t => {
  const from = Date.now(), seen = await drawn(t, scene('<canvas></canvas>'), `${CANVAS()} flat(); ${LATER}`, { kb: 6000 }); assert.deepEqual([seen.fails, seen.asks], [[], ['picture-hole']], JSON.stringify(seen.measured));
  assert.match(seen.items.find(one => one.code === 'picture-hole').says, /for more than \d+\.\d seconds/); assert.ok(Date.now() - from < 45000, `${Date.now() - from} ms`);
  const held = await drawn(t, scene('<canvas></canvas>', '.scene{background:#6f7f70}'), `${CANVAS()} ${LATER}`, { kb: 6000 }); assert.deepEqual([held.fails, held.asks], [[], ['late-picture']], JSON.stringify(held.measured)); assert.match(held.items.find(one => one.code === 'late-picture').says, /after more than \d+\.\d\./);
});
// Something big that a script brings in late and that isn't a picture.
const PANEL = (style, words) => `const box = document.createElement('div'); box.style.cssText = '${style}'; box.innerHTML = '${words}';`, ASKS = '<p style="margin:0 0 12px;font-size:16px;max-width:30ch">We count visits so we know which trips people read about. Is that all right?</p><button>That is fine</button> <button>No thanks</button>';
for (const [name, html, js] of [
  ['a box about cookies over the foot of the screen', page(WORDS), `await come(); ${PANEL('position:fixed;left:0;right:0;bottom:0;height:30vh;box-sizing:border-box;padding:20px;background:#22362c;color:#fff', ASKS)} document.body.append(box);`],
  ['a panel of its words', page(`${WORDS}<div class="put" style="height:55vh"></div>`), `await come(); ${PANEL('height:100%;box-sizing:border-box;padding:24px;background:#d9c7a0', '<h2 style="margin:0">High water is at six</h2><p style="margin:12px 0">Be at the ramp by five.</p>')} document.querySelector('.put').append(box);`],
  ['another typeface', page(`${WORDS}<div class="scene">${PHOTO}</div>`, SCENE), `await come(); const face = new FontFace('Late', 'url(/late.woff2)'); document.fonts.add(await face.load()); document.body.style.fontFamily = 'Late';`],
  ['a wash of colour', page(`${WORDS}<div class="put" style="height:55vh"></div>`), "await come(); document.querySelector('.put').style.background = 'linear-gradient(160deg,#c9d2c0,#39503f)';"],
]) test(`no question about ${name} that a script brings in late`, { skip }, async t => { const seen = await drawn(t, html.replace('</body>', '<script type="module" src="/scene.js"></script></body>'), `${PIECES} ${js}`); assert.deepEqual([seen.fails, seen.asks], [[], []], JSON.stringify(seen.measured)); });
test('a file a script asks for that has nothing to do with the picture is no question', { skip }, async t => { const seen = await drawn(t, scene(PHOTO), 'await fetch("/scene.bin")'); assert.deepEqual([seen.fails, seen.asks], [[], []], JSON.stringify(seen.measured)); });
// Several drawings, none of them big enough to be the main picture, and far enough apart not to be taken for one.
// Together they are what the first screen shows.
const FOUR = each => page(`<h1>Paddle the marsh</h1>${[0, 1, 2, 3].map(n => `<figure>${each(n)}<figcaption>Trip ${n + 1}</figcaption></figure>`).join('')}`, 'figure{margin:0 1.5rem 34px;display:flex;gap:14px;align-items:center}figure>:first-child{flex:none;width:150px;height:110px;display:block;position:relative}figure div>*{position:absolute;inset:0;width:100%;height:100%}').replace('</body>', '<script type="module" src="/scene.js"></script></body>');
const FOURS = `${PIECES} const all = [...document.querySelectorAll('canvas')].map(el => { el.width = 300; el.height = 220; return el.getContext('2d'); });
const flat = () => all.forEach(c => { c.fillStyle = '#c9b98f'; c.beginPath(); c.ellipse(150, 110, 130, 95, 0, 0, 7); c.fill(); }), full = (d, by = 0) => all.forEach((c, n) => { for (const { x, y, colour } of pieces(d, 300, 220).filter((_, i) => i % 4 === n)) { c.fillStyle = colour; c.fillRect(x - 14 + by, y - 14, 28, 28); } });`;
const SKETCH = n => `<svg viewBox="0 0 150 110" aria-hidden="true">${Array.from({ length: 40 }, (_, i) => `<rect x="${(i * 41 + n * 13) % 136}" y="${(i * 29 + n * 7) % 96}" width="14" height="14" fill="hsl(${110 + ((i * 17) % 110)} 50% ${14 + ((i * 11) % 34)}%)"/>`).join('')}</svg>`;
// Two plainer ones that are finished all the same.
const KAYAK = '<svg viewBox="0 0 150 110" aria-hidden="true"><path d="M5 60L40 48H110L145 60L110 72H40Z" fill="#b43c28" stroke="#281e1e" stroke-width="1.5"/><ellipse cx="77.5" cy="60" rx="12.5" ry="7" fill="#281e1e"/><path d="M50 20L105 100" stroke="#785028" stroke-width="3"/><ellipse cx="49" cy="19" rx="7" ry="9" fill="#785028"/><ellipse cx="106" cy="100" rx="7" ry="8" fill="#785028"/></svg>';
const BOLD = `<svg viewBox="0 0 150 110" aria-hidden="true"><g fill="none" stroke="#20463a" stroke-width="3">${[20, 55, 90].map(y => `<path d="M4 ${y}Q22 ${y - 9} 40 ${y}T76 ${y}T112 ${y}T148 ${y}"/>`).join('')}</g></svg>`;
// The same every time, with no file to wait for.
const KNOWN = 'const d = Uint8Array.from({ length: 2800 }, (_, i) => (i * 7919 + (i * i) % 251) % 256);', PALE = n => `<svg viewBox="0 0 150 110" aria-hidden="true"><g fill="none" stroke="#e2d9c4" stroke-width="3">${[0, 1, 2, 3, 4, 5, 6].map(i => `<path d="M4 ${8 + i * 15}Q40 ${i * 15 - 6 + n} 75 ${8 + i * 15}T146 ${8 + i * 15}"/>`).join('')}</g></svg>`;
const ROUND = page(`<h1>Paddle the marsh</h1><div class="round">${'<canvas></canvas>'.repeat(9)}</div>`, '.round{display:grid;grid-template-columns:repeat(3,80px);gap:34px;margin:0 24px}canvas{width:80px;height:80px}').replace('</body>', '<script type="module" src="/scene.js"></script></body>');
const LINES = `const el = document.querySelector('canvas'), c = el.getContext('2d'); el.width = 684; el.height = 880;
const draw = () => { c.lineWidth = 6; c.strokeStyle = '#20463a'; for (let n = 0; n < 8; n++) { c.beginPath(); for (let x = 0; x <= 684; x += 12) c.lineTo(x, 60 + n * 105 + Math.sin(x / 50 + n) * 30); c.stroke(); } };`;
for (const [name, html, js, more] of [
  ['four small ones, empty at first and then flat shapes', FOUR(() => '<canvas></canvas>'), `${FOURS} flat(); full(await come());`, { kb: 260, library: 160 }],
  ['nine small round ones, flat shapes first', ROUND, `${PIECES} const all = [...document.querySelectorAll('canvas')].map(el => { el.width = el.height = 160; const c = el.getContext('2d'); c.fillStyle = '#c9b98f'; c.beginPath(); c.arc(80, 80, 74, 0, 7); c.fill(); return c; }); const d = await come(); all.forEach((c, n) => { for (const { x, y, colour } of pieces(d, 160, 160).filter((_, i) => i % 9 === n)) { c.fillStyle = colour; c.fillRect(x - 9, y - 9, 18, 18); } });`, { kb: 260, library: 160 }],
  ['four small ones already in the page, that a script holds still before it fills, with no file and no timer', FOUR(() => '<canvas></canvas>'), `${FOURS} ${KNOWN} const from = performance.now(); (function turn() { if (performance.now() - from < 1900) requestAnimationFrame(turn); else full(d); })();`, { library: 1 }],
  ['four small ones a script adds on a timer, where there was nothing', FOUR(() => '<div></div>'), `const made = ${JSON.stringify([0, 1, 2, 3].map(n => SKETCH(n)))}; setTimeout(() => document.querySelectorAll('figure div').forEach((box, n) => { box.innerHTML = made[n]; }), 1900);`, { library: 1 }],
  ['thin lines across one big canvas, two seconds after its script starts, with no file to wait for', page(`${WORDS}<canvas style="display:block;width:342px;height:440px;margin:0 24px"></canvas>`).replace('</body>', '<script type="module" src="/scene.js"></script></body>'), `${LINES} setTimeout(draw, 2000);`, { library: 1 }],
  ['four small ones the script makes, which never hold still', FOUR(() => '<div></div>'), `${PIECES} const d = await come(), all = [...document.querySelectorAll('figure div')].map((box, n) => { box.innerHTML = '<svg viewBox="0 0 150 110"><g>' + pieces(d, 150, 110).filter((_, i) => i % 4 === n).map(({ x, y, colour }) => '<rect x="' + (x - 7) + '" y="' + (y - 7) + '" width="14" height="14" fill="' + colour + '"/>').join('') + '</g></svg>'; return box.querySelector('g'); }); (function turn(at) { for (const g of all) g.setAttribute('transform', 'translate(' + Math.sin(at / 400) * 12 + ' 0)'); requestAnimationFrame(turn); })(0);`, { kb: 260, library: 60 }],
]) test(`drawings that come long after the words are a question: ${name}`, { skip }, async t => {
  const seen = await drawn(t, html, js, more); assert.deepEqual([seen.fails, seen.asks], [[], ['late-drawings']], JSON.stringify(seen.measured));
  const [item] = seen.items.filter(one => one.code === 'late-drawings'), [, words, came] = /words are up after (\d\.\d) seconds, and most of the detail in the first screen's drawings only after (\d\.\d)\. Look at the picture from before then: is it already a finished first frame\?/.exec(item.says).map(Number); assert.ok(came - words > 1 && came < 4, item.says); assert.match(item.fix, /^If it is, say so and leave it\. .*finished first frame in the page itself/); assert.ok(item.look[0], 'with a picture of it');
});
for (const [name, html, js, more] of [
  ['with a finished first frame in the page, which the script takes over from', FOUR(n => `<div>${SKETCH(n)}<canvas></canvas></div>`), `${FOURS} full(await come());`, { kb: 260, library: 160 }],
  ...Object.entries({ 'a kayak': KAYAK, 'three bold lines': BOLD }).map(([what, first]) => [`with ${what} in the page first, under something much busier`, FOUR(() => `<div>${first}<canvas></canvas></div>`), `${FOURS} full(await come());`, { kb: 260, library: 160 }]),
  ['that are there from the start and never hold still', FOUR(() => '<canvas></canvas>'), `${FOURS} const d = Uint8Array.from({ length: 2800 }, (_, i) => (i * 7919 + (i * i) % 251) % 256); (function turn(at) { all.forEach(c => c.clearRect(0, 0, 300, 220)); full(d, Math.sin(at / 400) * 20); requestAnimationFrame(turn); })(0);`, { library: 1 }],
  ['that are there from the start and travel a long way', FOUR(SKETCH).replace('</style>', 'figure svg{animation:go 3s linear infinite alternate}@keyframes go{to{transform:translateX(150px)}}</style>'), '', { library: 1 }],
  ['that are pale in the page, and that a script makes dark', FOUR(PALE), `${PIECES} await come(); for (const one of document.querySelectorAll('figure g')) one.setAttribute('stroke', '#20463a');`, { kb: 260, library: 160 }],
  ['with a blurred copy of them in the page', FOUR(n => `<div><div style="filter:blur(7px)">${SKETCH(n)}</div><span></span></div>`), `${PIECES} await come(); document.querySelectorAll('figure>div>div').forEach(box => { box.style.filter = 'none'; });`, { kb: 260, library: 160 }],
  ['that move down when another typeface comes', FOUR(SKETCH), `${PIECES} await come(); const face = new FontFace('Late', 'url(/late.woff2)'); document.fonts.add(await face.load()); document.body.style.fontFamily = 'Late'; document.querySelector('h1').style.paddingTop = '40px';`, { kb: 260 }],
  ['that are only a few small signs', page(`${WORDS}<p class="put"></p>`).replace('</body>', '<script type="module" src="/scene.js"></script></body>'), `${PIECES} await come(); document.querySelector('.put').innerHTML = Array.from({ length: 6 }, (_, n) => '<svg width="26" height="26" viewBox="0 0 26 26"><path d="M3 13h20M13 3v20" stroke="#20463a" stroke-width="' + (2 + n % 3) + '"/></svg>').join(' ');`, { kb: 260 }],
]) test(`no question about drawings ${name}`, { skip }, async t => { const seen = await drawn(t, html, js, more); assert.deepEqual([seen.fails, seen.asks], [[], []], JSON.stringify(seen.measured)); });
for (const [name, copy] of [['with a faint copy under it', true], ['with nothing under it, on a site that takes its time', false]]) test(`the starter's own way of drawing a line at the top of a page is no question, whether or not anything is under it: ${name}`, { skip }, async t => {
  const from = name => fs.readFileSync(new URL(`../../templates/live-astro-project/src/motion/${name}`, import.meta.url), 'utf8'), line = 'M20 20L330 60L300 190L180 210L210 330L40 310Z';
  const html = page(`${WORDS}<div data-motion="draw" style="--motion-slow:1.5s"><svg viewBox="0 0 350 350" width="342" height="342" style="margin:0 24px"><path pathLength="1" d="${line}" fill="none" stroke="#c8102e" stroke-width="16"/>${copy ? `<path d="${line}" fill="none" stroke="#c8102e" stroke-width="3"/>` : ''}</svg></div>`).replace('</title>', '</title><link rel="stylesheet" href="/motion.css">').replace('</body>', `<script>${from('cover.js')}</script></body>`);
  const seen = await load(t, html, SMALL, { 'motion.css': from('motion.css') }); assert.deepEqual([seen.fails, seen.asks], [[], []], JSON.stringify(seen.measured));
});
// What a phone's own processor adds. The work is counted in turns and not in time, so that a slower processor takes longer over it.
const TOIL = turns => `let x = 7; for (let i = 0; i < ${turns}; i++) x = (x * 1103515245 + 12345) % 2147483648;`;
test('a picture that is only slow to work out is as late as it would be on a phone', { skip }, async t => {
  const seen = await drawn(t, scene('<canvas></canvas>'), `${CANVAS()} ${TOIL(4.5e7)} full(Uint8Array.from({ length: 2800 }, (_, i) => (i * 7919 + (i * i) % 251 + (x % 2)) % 256));`, { library: 1 });
  assert.deepEqual([seen.fails, seen.asks], [[], ['picture-hole']], JSON.stringify(seen.measured));
});
test('a slowed processor alone never puts a page past the public mark', { skip }, async t => {
  const seen = await drawn(t, page('<div id="put"></div>').replace(/<p>We launch.*?<\/p>/, '').replace('</body>', '<script type="module" src="/scene.js"></script></body>'), `${TOIL(1.2e8)} document.querySelector('#put').innerHTML = '${WORDS}<p>We launch at the boat ramp, an hour before the tide turns, ' + (x % 2 ? 'and' : 'then') + ' we are back in time for breakfast.</p>';`, { library: 1 });
  assert.deepEqual([seen.fails, seen.asks], [[], []], JSON.stringify(seen.measured));
});
test('one slow picture is one thing to answer for, however many ways it is late', { skip }, async t => {
  const close = await load(t, page(WORDS + IMG()), CLOSE); assert.deepEqual([close.fails, close.asks], [[], ['late-opening']], JSON.stringify(close.measured)); assert.match(close.items.find(one => one.code === 'late-opening').says, /its place is empty/);
  const far = await load(t, page(WORDS + IMG('style="background:#6f7f70"')), HEAVY); assert.deepEqual([far.fails, far.asks], [['late-opening'], []], JSON.stringify(far.measured)); assert.match(far.items.find(one => one.code === 'late-opening').says, /plain panel holds its place/);
});
// Proved once with 140 busy programs running, and too slow and too hard on everything else to do in every run.
test('on a computer too busy to time anything, a slow page is a question that says so, and not a fail', { skip }, async t => {
  const seen = await load(t, page(WORDS + IMG('style="background:#6f7f70"')), HEAVY, {}, { busy: true }); assert.deepEqual([seen.fails, seen.asks], [[], ['late-opening']], JSON.stringify(seen.measured)); assert.match(seen.items.find(one => one.code === 'late-opening').says, /too busy to time it well.*when it's quiet/);
});
test('a page close to the public mark is called too close to call, whichever side it lands on', { skip }, async t => {
  for (let run = 0; run < 3; run++) { const seen = await load(t, page(WORDS + IMG('style="background:#6f7f70"')), CLOSE); assert.deepEqual([seen.fails, seen.asks], [[], ['late-opening']], JSON.stringify(seen.measured)); const { says, fix } = seen.items.find(one => one.code === 'late-opening'); assert.match(says, /^This page may open too slowly on a real phone\. .*marsh\.png, 430 KB.*2\.5/); assert.match(fix, /smaller/); }
});
test('a page of words, and a small picture among them, have nothing to report', { skip }, async t => {
  assert.deepEqual((await load(t, page(WORDS), SMALL)).items.filter(item => item.code !== 'no-signature'), []);
  assert.deepEqual((await load(t, page(`${WORDS}<img src="/marsh.png" width="60" height="80" alt="" style="width:60px">`), HEAVY)).asks, []);
});

test('main content that comes well after the public mark fails, and says what it was', { skip }, async t => {
  const seen = await load(t, page(WORDS + IMG('style="background:#6f7f70"')), HEAVY); assert.deepEqual(seen.fails, ['late-opening'], JSON.stringify(seen.measured));
  const [item] = seen.items.filter(one => one.code === 'late-opening'); assert.match(item.says, /marsh\.png/); assert.match(item.says, /900 KB/); assert.match(item.says, /2\.5/);
});
test('main content well inside it passes, and the time is given', { skip }, async t => {
  const seen = await load(t, page(WORDS + IMG('style="background:#6f7f70"')), SMALL); assert.deepEqual(seen.fails, []); assert.match(String(seen.measured.mainContent), /^[01]\.\d s$/);
});
test('the copy a phone really takes is the one that is weighed', { skip }, async t => {
  const img = '<img srcset="/little.png 400w, /marsh.png 700w" sizes="100vw" src="/little.png" width="600" height="800" alt="A kayak among reeds" style="background:#6f7f70">';
  const seen = await load(t, page(WORDS + img), HEAVY, { 'little.png': SMALL }); assert.deepEqual(seen.fails, ['late-opening'], JSON.stringify(seen.measured)); assert.match(seen.items.find(one => one.code === 'late-opening').says, /marsh\.png/);
});
test('words that wait for a slow script are late too', { skip }, async t => {
  const seen = await load(t, page('<div id="put"></div><script src="/slow.js"></script>').replace(/<p>We launch.*?<\/p>/, ''), SMALL, { 'slow.js': `/*${crypto.createHash('shake256', { outputLength: 640000 }).update('x').digest('base64')}*/document.querySelector('#put').innerHTML='${WORDS}<p>We launch at the boat ramp, an hour before the tide turns, and we are back in time for breakfast.</p>'` }); assert.deepEqual(seen.fails, ['late-opening'], JSON.stringify(seen.measured));
});
test('a big style sheet counts at the size a host sends it, packed', { skip }, async t => {
  const css = '.a{color:#123456;padding:1px 2px 3px 4px}\n'.repeat(26000); // a megabyte that packs to almost nothing
  const seen = await load(t, page(WORDS).replace('</title>', '</title><link rel="stylesheet" href="/big.css">'), SMALL, { 'big.css': css }); assert.deepEqual(seen.fails, [], JSON.stringify(seen.measured));
});
