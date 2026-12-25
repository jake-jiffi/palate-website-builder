// What an owner asked for is theirs. The check may match a near miss, never undo a wish, never touch
// a word people read, and never name a thing the way the code does.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execute } from '../live/cli.mjs';
import { keep } from '../live/drift/keep.mjs';
import { scanSource, applyEdits } from '../live/drift/source.mjs';
import { comparePage } from '../live/drift/compare.mjs';
import { judgeFinish } from '../live/drift/finish.mjs';
import { readSystem } from '../live/drift/tokens.mjs';
import { finished, room, edit, read, write } from './lib/keep-site.mjs';

const run = (project, command, extra = {}) => execute({ command, project, ...extra }), editDone = project => run(project, 'keep', { event: 'edit' });
const give = (project, value) => { const file = path.join(path.dirname(project), `v-${crypto.randomUUID()}.json`); fs.writeFileSync(file, JSON.stringify(value)); return file; };
const NAV = '<header><a href="/">Home</a><a href="/about/">About us</a><a href="/privacy/">Privacy</a><a href="/thanks/">t</a><a href="/offer/">Offer</a></header>';
const html = (title, main, head = '') => `<!doctype html><html><head><title>${title}</title><meta property="og:image" content="/img/share.png">${head}</head><body>${NAV}<main data-motion="arrive">${main}</main></body></html>`;
async function site(t) { const project = await finished(room(t)); write(project, 'dist/index.html', html('Wattle Street Upholstery', '<h1>Hi</h1>')); write(project, 'dist/about/index.html', html('Nell and Arlo | Wattle Street', '<h1>Us</h1>')); write(project, 'dist/img/share.png', 'x'); return project; }
const about = 'src/pages/about/index.astro', style = (project, css) => edit(project, about, '</BaseLayout>', `</BaseLayout>\n<style>${css}</style>`), rules = project => scanSource(project, { chosen: 'a' }).findings.map(item => item.rule);

for (const [name, change] of [
  ['in the page\'s styles', p => style(p, '.head h1 { font-size: clamp(5rem, 14vw, 13rem); }')], ['on a phone only', p => style(p, '@media (max-width: 40rem) { h1 { font-size: 5rem; } }')],
  ['with one of the site\'s own sizes', p => style(p, 'h1 { font-size: var(--text-size-large); }')], ['on the heading itself', p => edit(p, about, '<h1>', '<h1 style="font-size: 12rem">')],
]) test(`a heading made bigger on purpose is left as it is, ${name}, and the owner is asked`, async t => {
  const project = await site(t); change(project); const before = read(project, about), answer = await editDone(project);
  assert.equal(read(project, about), before); assert.equal(answer.ok, false); assert.match(answer.say[0], /heading.*than your others\. Keep it (?:big|small|that way) here\?$/); assert.doesNotMatch(answer.say.join(' '), /now matches/);
  assert.match(answer.do, /"once"/); assert.match(answer.do, /If the owner asked for it/);
});
test('both ways of keeping a big heading work', async t => {
  const project = await site(t); edit(project, 'src/styles/system.css', 'h1, .heading-style-h1', '.heading-style-display { font-size: var(--size-display); }\nh1, .heading-style-h1'); edit(project, 'src/styles/system.css', '--text-size-large', '--size-display: 9rem;\n  --text-size-large');
  style(project, 'h1 { font-size: 9rem; }'); assert.match((await editDone(project)).do, /heading-style-display/);
  const twin = await run(project, 'system', { action: 'add', input: give(project, { name: 'Huge', size: '9rem' }) }); assert.equal(twin.class, 'heading-style-display', 'a size that is already a heading style is offered as that style');
  edit(project, about, '<style>h1 { font-size: 9rem; }</style>', ''); edit(project, about, '<h1>', '<h1 class="heading-style-display">'); assert.deepEqual(rules(project), []);
  const once = await run(project, 'system', { action: 'add', input: give(project, { name: 'Shout', size: 'clamp(5rem, 14vw, 13rem)', once: 'the owner wants this page noticed' }) });
  style(project, `h1 { font-size: ${once.use}; }`); assert.deepEqual(rules(project), []);
});
test('a colour, size or font of its own is kept until the owner has answered; only a near miss is matched', async t => {
  const project = await site(t); style(project, '.a { color: #e02020; } .b { font-size: 2.4rem; } .c { font-family: "Caveat", cursive; } .near { color: #b7472e; font-size: 1.08rem; }'); const answer = await editDone(project), text = read(project, about);
  for (const kept of ['#e02020', '2.4rem', '"Caveat"']) assert.ok(text.includes(kept), `${kept} was asked for`);
  assert.match(text, /\.near \{ color: var\(--color-brick\); font-size: var\(--text-size-regular\); \}/);
  assert.equal(answer.say.filter(line => /\?$/.test(line)).length, 3, answer.say.join('\n'));
});
for (const [ask, css, kept] of [
  ['make the background white', '.x { background: #fff; }', '#fff'], ['make the words a bit bigger', '.x { font-size: 1.12rem; }', '1.12rem'], ['more room between the lines', '.x { line-height: 2.1; }', '2.1'],
  ['spread the letters out', '.x { letter-spacing: 3px; }', '3px'], ['make it thinner', '.x { font-weight: 300; }', '300'], ['a slightly darker red', '.x { color: #9c3a25; }', '#9c3a25'],
]) test(`"${ask}" is not quietly put back`, async t => {
  const project = await site(t); style(project, css); const answer = await editDone(project);
  assert.ok(read(project, about).includes(kept), read(project, about).split('<style>')[1]); assert.match(answer.say.join(' '), /[Kk]eep .*\?/);
});
test('bold stays bold, and a soft black shadow is a shadow', async t => {
  const project = await site(t); style(project, 'strong { font-weight: 900; } .card { box-shadow: 0 2px 8px rgba(0,0,0,.2); }'); const answer = await editDone(project);
  assert.match(read(project, about), /strong \{ font-weight: var\(--weight-strong\); \}.*rgba|strong \{ font-weight: var\(--weight-strong\); \} \.card \{ box-shadow: 0 2px 8px color-mix/s); assert.deepEqual(answer.say, []);
});
test('print, high contrast and system colours are left to the people who need them', async t => {
  const project = await site(t); style(project, '@media print { body { background: #fff; color: #000; font-size: 11pt; } h1 { font-size: 16pt; } } @media (prefers-contrast: more) { p { color: #000; background: #fff; } } @media (forced-colors: active) { a { color: red; } }');
  const before = read(project, about); assert.deepEqual((await editDone(project)).say, []); assert.equal(read(project, about), before);
});

test('a fix never changes a word people read', async t => {
  const project = await site(t); edit(project, about, 'import Enquire', "const product = { name: 'Letterbox', color: 'Red', width: 220 };\nconst swatch = { color: '#b5452c' };\nconst only = { color: '#b5452c' };\nimport Enquire");
  edit(project, about, '<p class="rise">', '<p style={{ order: product.width }}>{product.name}, colour: {product.color}</p><p style={swatch}>We call this {swatch.color}</p><p style={only}>Plain</p><p class="rise" title="#b5452c">'); await run(project, 'system', { action: 'fix' });
  const text = read(project, about); assert.match(text, /color: 'Red'/); assert.match(text, /const swatch = \{ color: '#b5452c' \}/, 'printed as well as painted, so it is reported and not rewritten'); assert.match(text, /const only = \{ color: 'var\(--color-brick\)' \}/); assert.match(text, /title="#b5452c"/);
});

test('whatever asks for it, a fix that would change readable words is put back', async t => {
  const project = await site(t); edit(project, about, 'import Enquire', "const paint = '#b5452c';\nimport Enquire"); edit(project, about, '<p class="rise">', '<img src="/img/a.png" alt="Red #b5452c" /><p class="rise" style="color: #b5452c">Colour #b5452c. '); const before = read(project, about);
  const where = (find, more = {}) => { const start = before.indexOf(find) + find.indexOf('#b5452c'); return { file: about, start, end: start + 7, text: 'var(--color-brick)', ...more }; };
  for (const [name, bad] of [['words', where('Colour #b5452c')], ['a picture\'s description', where('alt="Red #b5452c')], ['a value nobody said was a style', where("paint = '#b5452c")]]) { assert.deepEqual(applyEdits(project, [bad, where('style="color: #b5452c')]), [about], name); assert.equal(read(project, about), before, name); }
  assert.deepEqual(applyEdits(project, [where('style="color: #b5452c')]), []); assert.match(read(project, about), /style="color: var\(--color-brick\)">Colour #b5452c\./);
});

test('colours and sizes that reach the page through code are seen on the built page', async t => {
  const project = await site(t); write(project, 'dist/offer/index.html', html('Offer', '<h2 style="color:#00aaff;font-size:70px">Cards</h2><div style="--tint:#8800ff;order:2">x</div><p style="color:var(--color-ink);aspect-ratio:3/2">fine</p><label class="swatch" style="background:#00aaff">Sky</label>')); write(project, 'src/pages/offer.astro', '<p>x</p>'); write(project, 'dist/index.html', read(project, 'dist/index.html')); fs.utimesSync(path.join(project, 'dist/index.html'), new Date(Date.now() + 5000), new Date(Date.now() + 5000));
  const found = (await run(project, 'system', { action: 'check' })).failures.filter(item => item.route === '/offer/'); assert.deepEqual(found.map(item => [item.rule, item.value]).sort(), [['colour-literal', '#00aaff'], ['colour-literal', '#8800ff'], ['type-literal', '70px']]);
  assert.match(found[0].file, /offer/);
});

test('a page that should be short is not measured against a page that sells', async t => {
  const project = await site(t); const band = n => `<section class="a${n} background-color-x"><h2>A line that says something</h2><button>Go</button></section>`; for (const [i, route] of ['a', 'b', 'c'].entries()) write(project, `dist/${route}/index.html`, html(route, band(`${i}1`) + band(`${i}2`) + band(`${i}3`)));
  await run(project, 'keep', { event: 'start' }); const look = async () => ({ faults: [] }), short = ['privacy', 'privacy-policy', 'terms-and-conditions', 'refund-policy', 'returns', 'thank-you'], redo = async () => { for (const name of fs.readdirSync(path.join(project, 'dist'))) if (/index\.html$/.test(name)) write(project, `dist/${name}`, read(project, `dist/${name}`)); return null; };
  for (const name of short) write(project, `dist/${name}/index.html`, html(name, '<h1>x</h1><p>Short.</p>')); write(project, 'dist/about/index.html', html('Us', `<h1>Us</h1>${[...short, 'a', 'b', 'c'].map(name => `<a href="/${name}/">${name}</a>`).join('')}`)); write(project, 'dist/index.html', read(project, 'dist/index.html'));
  write(project, 'src/pages/privacy.astro', read(project, 'src/pages/privacy/index.astro').replaceAll('../../', '../')); fs.rmSync(path.join(project, 'src/pages/privacy'), { recursive: true });
  const answer = await keep(project, 'publish', { build: redo, look }); assert.equal(answer.ok, true, JSON.stringify([answer.do, answer.notRun]));
  write(project, 'dist/privacy-doors/index.html', html('Privacy doors', '<h1>Doors</h1>')); assert.ok(comparePage(project, readSystem(project), '/privacy-doors/').short.length, 'a sales page about privacy doors still counts');
});
test('no margin to speak of is not a margin of its own', () => { const good = { margin: 58, over: [], loose: [], bands: [], under: 0, heading: '', labels: [], rules: [] }; assert.deepEqual(judgeFinish({ ...good, margin: 0 }, [good, good, good]), []); });

test('building today and publishing tomorrow does not lose the hold', async t => {
  const project = await site(t); const band = n => `<section class="a${n} background-color-x"><h2>A line that says something</h2><button>Go</button></section>`; for (const [i, route] of ['a', 'b', 'c'].entries()) write(project, `dist/${route}/index.html`, html(route, band(`${i}1`) + band(`${i}2`) + band(`${i}3`)));
  await run(project, 'keep', { event: 'start' }); write(project, 'dist/offer/index.html', html('Offer', '<h1>Offer</h1>')); await run(project, 'keep', { event: 'start' });
  const known = JSON.parse(read(project, '.palate/keep/last.json')).known; assert.ok(!known.includes('/offer/'));
});
test('after a failed build an edit is still checked, and the pages are said to be unchecked', async t => {
  const project = await site(t); await run(project, 'keep', { event: 'start' }); fs.rmSync(path.join(project, 'dist'), { recursive: true });
  edit(project, about, 'Nell cuts', 'Nell still cuts'); const clean = await editDone(project); assert.equal(clean.ok, false); assert.equal(clean.repeat, false); assert.match(clean.say.join(), /didn't finish building/); assert.equal(clean.notRun.length, 1);
  const still = await editDone(project); assert.equal(still.ok, false, 'asking twice is not passing'); assert.equal(still.repeat, true);
  style(project, '.a { color: #00aaff; }'); const answer = await editDone(project); assert.equal(answer.ok, false); assert.equal(answer.left[0].rule, 'colour-literal');
});
test('a colour that does not exist is reported, even where the fonts come from a package', async t => {
  const project = await site(t); edit(project, about, 'import Enquire', "import '@fontsource/oxanium/700.css';\nimport Enquire"); style(project, '.a { color: var(--color-blue); }'); assert.deepEqual(rules(project), ['unknown-token']);
  edit(project, about, "import '@fontsource/oxanium/700.css';", "import '@acme/theme/tokens.css';"); assert.deepEqual(rules(project), [], 'another package may well define it');
});

test('things are named the way they look, not the way the code names them', async t => {
  const project = await site(t); edit(project, 'src/styles/system.css', '--color-moss: #5d7050;', '--color-moss: #5d7050;\n  --color-line-soft: #9fb0a0;\n  --color-line-inverse: #c98b86;\n  --color-nil-deep: #2c5f8a;'); edit(project, 'src/styles/system.css', 'h4, .heading-style-h4 { font-size: 1.375rem; }', 'h4, .heading-style-h4 { font-size: var(--heading-size-h4); }'); edit(project, 'src/styles/system.css', '--text-size-large', '--heading-size-h4: 2.2rem;\n  --text-size-large');
  style(project, '.a { border-color: #8fa895; } .b { font-size: 2.5rem; } .c { color: #e02020; } .e { background: #00aaff; } .d { font: italic 700 20px/1 Impact; }'); const say = (await editDone(project)).say.join('\n');
  assert.doesNotMatch(say, /Line soft|Line inverse|Nil|\bH4\b|text style isn't one of your site's\.$/m, say); assert.match(say, /you use for lines/); assert.match(say, /closest is Brick/); assert.match(say, /heading size/);
  for (const line of say.split('\n')) assert.match(line, /\?$|I used that\.$|now follows/, `"${line}" says what happens next`);
});
test('a page is called what the menu calls it, once', async t => {
  const project = await site(t); write(project, 'dist/about/index.html', html('Nell Marsh and Arlo Finn | Wattle Street', '<h1>Us</h1>').replace(' data-motion="arrive"', '').replace('<title>', '<title>')); write(project, 'dist/index.html', html('Wattle Street Upholstery', '<h1>Hi</h1>').replace('<a href="/about/">About us</a>', '<a href="/about/"><span>How we work</span><span>Work</span></a>')); write(project, 'dist/a/index.html', html('A', '<h1>a</h1>').replace('<header>', '<header><a href="/a/">Chairs</a>'));
  assert.match((await run(project, 'keep', { event: 'start' })).say[0], /How we work/); assert.doesNotMatch((await run(project, 'keep', { event: 'start' })).say[0], /How we work Work/);
  const say = (await run(project, 'system', { action: 'check' })).say.join('\n'); assert.doesNotMatch(say, /Nell Marsh/); assert.match(say, /How we work/);
});
test('a one-off size that was not changed does not claim it was', async t => {
  const project = await site(t); edit(project, about, '<h1>', "<h1 class:list={['text-[17px]', 'lead']}>"); const answer = await run(project, 'system', { action: 'fix' }); assert.match(read(project, about), /text-\[17px\]/); assert.doesNotMatch(answer.say.join(' '), /I used that/);
});
test('a fact is changed in what people read, and a common word is not hunted through the code', async t => {
  const project = await site(t); edit(project, about, 'Nell cuts', 'Re-webbing from $45. Nell cuts'); const done = await run(project, 'fact', { input: give(project, { from: '$45', to: '$50' }) }); assert.match(read(project, about), /from \$50\./); assert.equal(done.ok, true);
  await assert.rejects(run(project, 'fact', { input: give(project, { from: 'bench', to: 'table' }) }), /words around it/);
  assert.doesNotMatch(done.say.join(' '), /Nothing on the site says/);
});
test('a colour typed into the style guide without a name is reported', async t => {
  const project = await site(t); edit(project, 'src/styles/system.css', '.button:hover { background: var(--color-ink); }', '.button:hover { background: #00aaff; }'); assert.deepEqual(scanSource(project, { chosen: 'a' }).findings.map(item => [item.rule, item.file]), [['colour-literal', 'src/styles/system.css']]);
});
