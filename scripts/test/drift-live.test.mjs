// The last step before a finished site goes live: what it may change by itself, what it has to tell
// the owner, and that a site which builds slowly still gets there.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execute } from '../live/cli.mjs';
import { keep } from '../live/drift/keep.mjs';
import { scanSource } from '../live/drift/source.mjs';
import { finished, room, edit, read, write } from './lib/keep-site.mjs';

const about = 'src/pages/about/index.astro', system = 'src/styles/system.css';
const style = (project, css) => edit(project, about, '</BaseLayout>', `</BaseLayout>\n<style>${css}</style>`);
const page = (title, body) => `<!doctype html><html><head><title>${title}</title><meta property="og:image" content="/img/share.png"></head><body><nav><a href="/">Home</a><a href="/about/">Our bench</a></nav><main data-motion="arrive"><h1>${body}</h1></main></body></html>`;
const fakeBuild = project => { write(project, 'dist/index.html', page('Wattle Street Upholstery', 'Hi')); write(project, 'dist/about/index.html', page('About us | Wattle Street', 'Us')); write(project, 'dist/img/share.png', 'x'); return null; };
/** A site that has been finished once, so what is different on it may be what its owner wants. */
async function site(t) {
  const project = await finished(room(t)); fakeBuild(project);
  const file = path.join(project, 'palate.project.json'), state = JSON.parse(fs.readFileSync(file, 'utf8')); fs.writeFileSync(file, JSON.stringify({ ...state, stage: 'verified' })); return project;
}
const publish = project => keep(project, 'publish', { build: async () => fakeBuild(project), look: async () => ({ faults: [] }), inspect: async () => ({ stops: [], newer: [] }) });
const found = project => scanSource(project, { chosen: 'a' }).findings;

test('a see-through grey is only ever matched to a grey, or to what looks the same', async t => {
  const project = await site(t); edit(project, system, '--color-moss: #5d7050;', '--color-moss: #5d7050;\n  --color-brass-deep: #7f5f22;');
  style(project, '.a { background: rgba(128,128,128,.5); } .b { background: rgba(134,134,134,.4); } .c { box-shadow: 0 2px 8px rgba(0,0,0,.2); }');
  const answer = await execute({ command: 'keep', project, event: 'edit' }), text = read(project, about);
  assert.doesNotMatch(text, /brass/); assert.match(text, /rgba\(128,128,128,\.5\)/); assert.match(text, /rgba\(134,134,134,\.4\)/);
  assert.equal(answer.left.filter(item => item.ask && /grey/.test(item.say)).length, 2, JSON.stringify(answer.left));
  assert.match(text, /\.c \{ box-shadow: 0 2px 8px color-mix/, 'a black shadow is still a shadow');
});

test('what goes live unanswered is told to the owner once, in one sentence', async t => {
  const project = await site(t); style(project, '.a { background: #ff69b4; } .b { font-family: "Comic Sans MS"; } .c { color: #00c853; }');
  const first = await publish(project); assert.equal(first.ok, false); assert.equal(first.live, undefined);
  const second = await publish(project); assert.equal(second.ok, true, second.do);
  assert.equal(second.live, "The \"Our bench\" page has a pink, a font and a green the rest of your site doesn't use. I've left them as they are. Want them matched?");
  assert.ok(second.say.includes(second.live), 'said by the command as well, where there is no hook');
  const third = await publish(project); assert.deepEqual([third.ok, third.live, third.say], [true, undefined, []], 'and never again');
});
test('one thing, and things in several places, read like a person wrote them', async t => {
  const one = await site(t); style(one, '.a { background: #ff8800; }'); await publish(one);
  assert.equal((await publish(one)).live, "The \"Our bench\" page has an orange the rest of your site doesn't use. I've left it as it is. Want it matched?");
  const two = await site(t); style(two, '.a { background: #ff69b4; }'); edit(two, 'src/components/JobCard.astro', 'color: var(--color-brick)', 'color: #ff00ff'); await publish(two);
  const said = (await publish(two)).live; assert.match(said, /^Two parts of your site have colours the rest of it doesn't use\. I've left them as they are\. Want them matched\?$/); assert.doesNotMatch(said, /\.astro|--|token|css/i);
});
test('an answered question is not raised again when the site goes live', async t => {
  const project = await site(t); style(project, '.a { background: #ff69b4; }'); await publish(project); edit(project, about, '#ff69b4', 'var(--color-brick)');
  const answer = await publish(project); assert.deepEqual([answer.ok, answer.live], [true, undefined]);
});

test('a size or font typed into the style guide for one part has to have a name', async t => {
  const project = await site(t); assert.deepEqual(found(project), [], 'the finished site starts clean');
  edit(project, system, '.button:hover', '.promo-title { font-size: 9rem; font-family: "Comic Sans MS"; }\n.promo-note { font: 700 40px/1 Impact; }\n.button:hover');
  assert.deepEqual(found(project).map(item => [item.rule, item.file, item.property, Boolean(item.ask)]), [['type-literal', system, 'font-size', false], ['type-literal', system, 'font-family', false], ['type-literal', system, 'font', false]]);
  assert.doesNotMatch(found(project)[0].say, /token|css|var\(/i);
});
test('the style guide\'s own scale can hold plain numbers, and so can what is not on screen', async t => {
  const project = await site(t);
  edit(project, system, '.button:hover', 'small, figcaption { font-size: 0.875rem; }\n.text-size-tiny, .heading-style-display { font-size: 5rem; }\n.button.is-large { font-size: 1.2rem; }\n.card-title { font-size: var(--text-size-large); }\n.lead { font-size: 1.2em; }\n@media print { .promo-title { font-size: 12pt; } }\n.button:hover');
  assert.deepEqual(found(project).map(item => [item.rule, item.selector, item.value]), []);
});

test('a slow site that was cut off builds once on the next try, not twice', async t => {
  const project = await site(t); style(project, '.near { color: #b7472e; }'); let builds = 0, dies = true;
  const build = async () => { builds++; if (dies && builds === 2) throw new Error('cut off'); return fakeBuild(project); }, look = async () => ({ faults: [] }), inspect = async () => ({ stops: [], newer: [] });
  await assert.rejects(keep(project, 'publish', { build, look, inspect }), /cut off/); assert.equal(builds, 2);
  dies = false; const answer = await keep(project, 'publish', { build, look, inspect });
  assert.deepEqual([answer.ok, builds], [true, 3], answer.do); assert.match(read(project, about), /var\(--color-brick\)/);
});
test('words kept from the first build are not trusted once the site has changed', async t => {
  const project = await site(t); style(project, '.near { color: #b7472e; }'); let builds = 0;
  const build = async () => { builds++; if (builds === 2) throw new Error('cut off'); return fakeBuild(project); }, look = async () => ({ faults: [] }), inspect = async () => ({ stops: [], newer: [] });
  await assert.rejects(keep(project, 'publish', { build, look, inspect })); edit(project, about, 'Nell cuts', 'Nell also cuts');
  await keep(project, 'publish', { build, look, inspect }); assert.equal(builds, 4, 'the page has other words now, so they are read again');
});
