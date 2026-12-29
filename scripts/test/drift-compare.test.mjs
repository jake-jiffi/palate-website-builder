// A new page is held to the middle of the pages it joins: counted from the built site, then judged on
// its finish. A page that keeps up brings nothing. (page-finish.test.mjs opens the same rules in a browser.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execute } from '../live/cli.mjs';
import { keep } from '../live/drift/keep.mjs';
import { comparePage, holdUp, siblingsOf } from '../live/drift/compare.mjs';
import { judgeFinish } from '../live/drift/finish.mjs';
import { readSystem } from '../live/drift/tokens.mjs';
import { finished, room, write, read } from './lib/keep-site.mjs';
// These builds are stand-ins, a few lines long. The site audit has tests of its own (older-audit).
const inspect = async () => ({ stops: [], newer: [] });
const readFile = read;

const art = seed => `<svg viewBox="0 0 90 90">${[1, 2, 3, 4, 5].map(n => `<path d="M${seed} ${n}h${n + seed}v9z"/>`).join('')}</svg>`;
const KIT = art(1000), FORM = extra => `<section class="ask background-color-ink"><h2>Send us a photo</h2><form><label class="field">Name<input class="line"></label>${extra || ''}<button class="button">Send</button></form></section>`;
const CSS = '<style>.background-color-chalk{background:var(--color-chalk)}.background-color-moss{background:var(--color-moss)}.background-color-brick{background:var(--color-brick)}.background-color-ink{background:var(--color-ink)}</style>';
const band = (ground, heading, body = '', own = 'new') => `<section class="${own}-${ground} background-color-${ground}"><h2>${heading}</h2>${body}</section>`;
const page = (route, bands) => [`dist${route}index.html`, `<html><head><title>${route}</title>${CSS}<meta property="og:image" content="/img/share.png"></head><body><nav><a href="/">Home</a><a href="/a/">a</a><a href="/b/">b</a><a href="/c/">c</a><a href="/new/">n</a></nav><main data-motion="arrive"><h1>${route}</h1>${bands}</main></body></html>`];
const full = (seed, form = FORM()) => band('chalk', 'Every chair has a story in it', art(seed) + KIT, `p${seed}`) + band('moss', 'We strip it back to the frame', '<button>Show me</button>', `p${seed}`) + band('brick', 'Then the fun part starts', '', `p${seed}`) + form;
async function site(t, bands) {
  const project = await finished(room(t)); for (const [i, route] of ['/', '/a/', '/b/', '/c/'].entries()) write(project, ...page(route, full(10 * (i + 1))));
  write(project, 'dist/img/share.png', 'x'); if (bands) write(project, ...page('/new/', bands)); return project;
}
const short = async (t, bands) => { const project = await site(t, bands); return comparePage(project, readSystem(project), '/new/').short.map(item => item.rule); };

test('a page as full as its siblings, with a scene of its own, brings nothing', async t => { assert.deepEqual(await short(t, full(77)), []); });
test('a thin page is told what the middle of its siblings has', async t => {
  assert.deepEqual(await short(t, band('chalk', 'Nothing much to say here', KIT) + FORM()), ['few-sections', 'no-art-of-its-own', 'nothing-to-do']);
});
test('sections all on one ground stand out where the others change it', async t => { assert.deepEqual(await short(t, full(77).replaceAll(/background-color-(?:moss|brick)/g, 'background-color-chalk')), ['few-grounds']); });
test('old drawings in new colours are still old drawings', async t => { assert.deepEqual(await short(t, full(77).replace(art(77), KIT.replaceAll('<path', '<path fill="var(--color-moss)"'))), ['no-art-of-its-own']); });
test('a long text cut into a dozen small sections is asked for a few roomy ones', async t => { assert.deepEqual(await short(t, full(77).replace(FORM(), '') + Array.from({ length: 9 }, () => band('chalk', 'Another small part of it')).join('') + FORM()), ['many-small-sections']); });
test('bare labels for headings stand out where the others write lines', async t => {
  assert.deepEqual(await short(t, full(77).replace('Every chair has a story in it', 'Food').replace('We strip it back to the frame', 'Biting')), ['label-headings']);
});
test('the shared form is used as it is, and only its heading may change', async t => {
  assert.deepEqual(await short(t, full(77, FORM('<label class="field big">Dog<input class="line"></label>'))), ['changed-shared-form']);
  assert.deepEqual(await short(t, full(77, FORM().replace('Send us a photo', 'Not sure? Ask us'))), []);
  assert.deepEqual(await short(t, full(77, band('ink', 'That is the lot from us'))), ['no-shared-section']);
});
test('with fewer than three siblings there is no middle to match', async t => { const project = await finished(room(t)); write(project, ...page('/', full(1))); write(project, ...page('/new/', '<p>Hi</p>')); assert.deepEqual(comparePage(project, readSystem(project), '/new/').short, []); });

const good = { margin: 58, over: [], loose: [], bands: [{ section: 'a', empty: 0.4 }], under: 6, heading: '"Hi"', labels: [{ face: 'plain', name: '"Name"' }], rules: [2] }, rules = (change, others = [good, good, good]) => judgeFinish({ ...good, ...change }, others).map(item => item.rule);
test('each finish fault is one the siblings do not have', () => {
  assert.deepEqual(rules({}), []);
  for (const [change, rule] of [[{ margin: 192 }, 'own-margin'], [{ over: ['"Open day"'] }, 'over-the-margin'], [{ loose: ['M1 2'] }, 'nearly-joined'], [{ bands: [{ section: '"Hi"', empty: 0.7 }] }, 'empty-stretch'], [{ under: 60 }, 'under-the-menu'], [{ labels: [{ face: 'loud', name: '"Name"' }] }, 'label-face'], [{ rules: [2, 1] }, 'own-rule-weight']]) assert.deepEqual(rules(change), [rule]);
  const quirky = { ...good, over: ['x'], loose: ['M1 2'], bands: [{ section: 'b', empty: 0.7 }], under: 60, labels: [{ face: 'loud', name: 'n' }], rules: [1, 2] };
  assert.deepEqual(rules({ ...quirky }, [quirky, quirky, quirky]), [], 'what the whole site does is the site');
  assert.deepEqual(rules({ margin: 192 }, [good, { ...good, margin: 192 }, good]), [], 'a margin that already varies is not a rule');
});

test('publishing holds a thin new page once, and never an old one', async t => {
  const project = await site(t); await execute({ command: 'keep', event: 'start', project });
  write(project, 'src/pages/new/index.astro', read(project, 'src/pages/privacy/index.astro')); const build = async () => { for (const [i, route] of ['/', '/a/', '/b/', '/c/'].entries()) write(project, ...page(route, full(10 * (i + 1)))); write(project, ...page('/new/', band('chalk', 'Nothing much to say here'))); return null; };
  const looked = [], look = async (_, route) => { looked.push(route); return { faults: [{ rule: 'nearly-joined', todo: 'Join the lead.' }] }; };
  const first = await keep(project, 'publish', { build, look, inspect }); assert.equal(first.ok, false, JSON.stringify(first)); assert.match(first.do, /\/new\/ doesn't hold up.*Draw at least one new scene.*Join the lead\..*won't be held for this twice/s); assert.deepEqual(looked, ['/new/']);
  assert.equal((await keep(project, 'publish', { build, look, inspect })).ok, true); assert.deepEqual(looked, ['/new/']);
});
test('before a page is added, what the finished ones have is written down', async t => {
  const project = await site(t), read = async (_, routes) => routes.map(() => ({ ...good, type: { h1: '80px plain' } }));
  const answer = await siblingsOf(project, readSystem(project), read), saved = JSON.parse(readFile(project, '.palate/keep/siblings.json'));
  assert.deepEqual(saved.pages.find(item => item.route === '/'), { route: '/', sections: 4, grounds: ['--color-chalk', '--color-moss', '--color-brick', '--color-ink'], drawnForIt: true, toDo: 1, headings: 'lines', margin: '58px', rules: ['2px'], type: { h1: '80px plain' }, labelFace: ['plain'] });
  assert.deepEqual([answer.ok, saved.shared, saved.sharedForm], [true, ['.ask'], ['label.field', 'input.line', 'button.button']]);
  const blind = await siblingsOf(project, readSystem(project), async () => { throw new Error('No Chrome'); }); assert.match(blind.notRun[0], /were not read/); assert.equal(blind.pages[0].sections, 4);
});
test('no browser is said, not passed', async t => {
  const project = await site(t, full(77)), answer = await holdUp(project, readSystem(project), '/new/', async () => { throw new Error('No Chrome or Edge was found on this computer, so the page could not be looked at.'); });
  assert.equal(answer.ok, false); assert.match(answer.notRun[0], /measured but not looked at/);
  assert.equal((await holdUp(project, readSystem(project), '/nope/', async () => ({ faults: [] }))).ok, false);
});
test('two hundred pages from one template count as one design, and quickly', async t => {
  const project = await site(t, full(77)); write(project, 'src/pages/news/[slug].astro', '<p></p>'); for (let i = 0; i < 200; i++) write(project, ...page(`/news/n${i}/`, '<section class="post"><h2>Note</h2></section>'));
  const began = Date.now(), { range, short } = comparePage(project, readSystem(project), '/new/'); assert.equal(range.sections, 4); assert.deepEqual(short, []); assert.ok(Date.now() - began < 3000);
});
test('a page that could not be looked at says so once when it goes live', async t => {
  const project = await site(t); await execute({ command: 'keep', event: 'start', project }); const build = async () => { for (const [i, route] of ['/', '/a/', '/b/', '/c/'].entries()) write(project, ...page(route, full(10 * (i + 1)))); write(project, ...page('/new/', full(77))); return null; };
  write(project, 'src/pages/new/index.astro', read(project, 'src/pages/privacy/index.astro')); const look = async () => { throw new Error('No Chrome or Edge was found on this computer, so the page could not be looked at.'); };
  const first = await keep(project, 'publish', { build, look, inspect }); assert.equal(first.ok, false); assert.match(first.do, /measured but not looked at.*Look at it yourself/s); assert.equal((await keep(project, 'publish', { build, look, inspect })).ok, true);
});
