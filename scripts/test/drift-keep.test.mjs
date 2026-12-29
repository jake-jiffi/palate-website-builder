// What an owner's later edits meet: fixes with one right answer, plain words, nothing twice, an
// older site's history left alone, and never a pass for something that was not checked.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execute } from '../live/cli.mjs';
import { keep } from '../live/drift/keep.mjs';
import { readSource } from '../live/drift/parse.mjs';
import { readState } from '../live/project.mjs';
import { scanSource } from '../live/drift/source.mjs';
import { spoken } from '../live/drift/values.mjs';
import { imageSize } from '../live/drift/images.mjs';
import { finished, room, edit, read, write } from './lib/keep-site.mjs';

const run = (project, command, extra = {}) => execute({ command, project, ...extra });
const give = (project, value) => { const file = path.join(path.dirname(project), `v-${crypto.randomUUID()}.json`); fs.writeFileSync(file, JSON.stringify(value)); return file; };
const HTML = (title, body, link = '') => `<!doctype html><html><head><title>${title}</title><meta property="og:image" content="/img/share.png"></head><body><a href="/about/">About</a>${link}<main>${body}</main></body></html>`;
/** A stand-in for a finished build, so these run without installing anything. */
const fakeBuild = project => { write(project, 'dist/index.html', HTML('Wattle Street Upholstery', '<h1 data-motion="arrive">Hi</h1>')); write(project, 'dist/about/index.html', HTML('About us | Wattle Street', '<h1 data-motion="arrive">Us</h1>', '<a href="/">Home</a>')); write(project, 'dist/img/share.png', 'x'); return null; };
const older = project => { const file = path.join(project, '.palate/runtime/digest.json'), value = JSON.parse(fs.readFileSync(file)); value.files = value.files.filter(item => !item.path.startsWith('live/drift/')); fs.writeFileSync(file, JSON.stringify(value)); };
const JARGON = /\btoken|\bvar\(|--[a-z]|\.astro|\.css|\bsrc\/|exit code|\bgate\b|\blint|literal|\bCSS\b|component/i;

test('a site still being designed is left alone', async t => {
  const project = await finished(room(t));
  for (const event of ['start', 'edit']) assert.deepEqual([(await run(project, 'keep', { event })).active, (await run(project, 'keep', { event })).say], [false, []]);
});

test('a stray colour is matched, said once in plain words, and not mentioned again', async t => {
  const project = await finished(room(t)); fakeBuild(project);
  edit(project, 'src/components/JobCard.astro', 'color: var(--color-brick)', 'color: #c04a2e');
  const first = await run(project, 'keep', { event: 'edit' });
  assert.equal(read(project, 'src/components/JobCard.astro').includes('color: var(--color-brick);'), true);
  assert.deepEqual(first.say, ["That red isn't one of your colours. The closest is Brick, so I used that. Want a new red added everywhere?"]);
  assert.equal(first.ok, false, 'the owner has to hear about it'); assert.equal(first.repeat, false); assert.match(first.do, /If the owner chose the old one, say this/);
  const second = await run(project, 'keep', { event: 'edit' });
  assert.deepEqual([second.ok, second.say, second.do], [true, [], '']);
});

test('what cannot be settled is put once, then stops blocking', async t => {
  // Still being built, so an open question is still owed. On a finished site it waits for the owner.
  const project = await finished(room(t)); fakeBuild(project); edit(project, 'palate.project.json', '"stage":"verified"', '"stage":"selected"');
  edit(project, 'src/components/JobCard.astro', 'color: var(--color-brick)', 'color: #ff00ff');
  const first = await run(project, 'keep', { event: 'edit' });
  assert.deepEqual([first.ok, first.repeat, first.left.length], [false, false, 1]); assert.match(first.left[0].say, /^That \w+ isn't one of your colours\. The closest is .*Keep the new/); assert.doesNotMatch(first.left[0].say, JARGON); assert.deepEqual(first.say, []);
  edit(project, 'src/pages/about/index.astro', 'Nell cuts', 'Nell also cuts');
  const second = await run(project, 'keep', { event: 'edit' });
  assert.deepEqual([second.ok, second.repeat, second.do], [false, true, '']);
});

test('a near miss in size, spacing or weight is matched, and a heading keeps its size until somebody says', async t => {
  const project = await finished(room(t));
  edit(project, 'src/components/JobCard.astro', '</style>', '  .job-card p { font-size: 17.5px; line-height: 1.55; font-weight: bold; letter-spacing: 1px; }\n  .job-card h3 { font-size: 30px; color: rgba(29, 42, 38, .5); }\n</style>');
  const result = await run(project, 'system', { action: 'fix' });
  assert.match(read(project, 'src/components/JobCard.astro'), /\.job-card p \{ font-size: var\(--text-size-regular\); line-height: var\(--line-copy\); font-weight: var\(--weight-strong\); letter-spacing: 1px; \}\n  \.job-card h3 \{ font-size: 30px; color: color-mix\(in srgb, var\(--text-color-primary\) 50%, transparent\); \}/);
  assert.deepEqual(result.failures.map(item => [item.rule, item.ask]), [['type-literal', true], ['heading-size-outside-system', true]]);
});

test('styles written from script are found, and left for Claude to change', async t => {
  const project = await finished(room(t));
  edit(project, 'src/pages/about/index.astro', '<p class="rise">', "<p class=\"rise\" style={{ color: '#b5452c', fontSize: 17 }}>");
  edit(project, 'src/pages/about/index.astro', '</BaseLayout>', "</BaseLayout>\n<script>const p = document.querySelector('p')!; p.style.color = '#1d2a26'; p.style.setProperty('background', 'rgb(245 241 230)'); p.style.cssText = 'color: hotpink';</script>");
  const before = read(project, 'src/pages/about/index.astro'), result = await run(project, 'system', { action: 'fix' }); assert.equal(read(project, 'src/pages/about/index.astro'), before);
  assert.deepEqual(result.failures.map(item => [item.rule, item.value, Boolean(item.ask)]), [['colour-literal', '#b5452c', false], ['type-literal', '17px', false], ['colour-literal', '#1d2a26', false], ['colour-literal', 'rgb(245 241 230)', false], ['colour-literal', 'hotpink', true]]);
  assert.match(result.failures[0].todo, /^Use var\(--color-brick\) in place of #b5452c\./);
});

test('ways round the system are closed: local custom properties, imported style objects, unknown names, joined classes', async t => {
  const project = await finished(room(t));
  write(project, 'src/looks.ts', "export const looks = { loud: { color: '#ff00ff' } };\nexport const chart = { color: '#ff00ff', width: 4 };");
  edit(project, 'src/pages/about/index.astro', 'import Enquire', "import { looks } from '../../looks';\nconst size = 19;\nimport Enquire");
  edit(project, 'src/pages/about/index.astro', '<p class="rise">', '<p class={`rise text-[${size}px]`} style={looks.loud}>');
  edit(project, 'src/pages/about/index.astro', '</BaseLayout>', '</BaseLayout>\n<style>.a { --mine: #ff00ff; color: var(--mine); } .b { color: var(--color-bricks); } .c { color: var(--maybe, var(--color-ink)); }</style>');
  const found = (await run(project, 'system', { action: 'check' })).failures.map(item => `${item.rule} ${item.file.split('/').at(-1)} ${item.value}`).sort();
  assert.deepEqual(found, ['arbitrary-class index.astro text-[', 'colour-literal index.astro #ff00ff', 'colour-literal looks.ts #ff00ff', 'unknown-token index.astro var(--color-bricks)'].sort());
});

test('a part new to the guide is added to it from the page that uses it', async t => {
  const project = await finished(room(t)); fakeBuild(project);
  write(project, 'src/components/Review.astro', '<blockquote class="review"><p>They saved my chair.</p></blockquote>');
  edit(project, 'src/pages/about/index.astro', 'import Enquire', "import Review from '../../components/Review.astro';\nimport Enquire"); edit(project, 'src/pages/about/index.astro', '</section>', '<Review /></section>');
  const result = await run(project, 'keep', { event: 'edit' });
  assert.deepEqual([result.ok, result.say], [true, []], JSON.stringify(result)); const guide = read(project, 'src/style-guide/index.astro');
  assert.match(guide, /<InUse part="Review" on="\/about\/" find="blockquote\.review" \/>\n  <\/SystemSpecimen>/); assert.equal(guide.match(/import InUse/g).length, 1);
  assert.deepEqual((await run(project, 'system', { action: 'check' })).failures, []);
});

test('the guide follows a part that is renamed, moved or taken away', async t => {
  const project = await finished(room(t)); fakeBuild(project);
  write(project, 'src/components/Review.astro', '<blockquote class="review"><p>x</p></blockquote>'); const about = read(project, 'src/pages/about/index.astro');
  const use = page => { edit(project, page, 'import Enquire', "import Review from '../../components/Review.astro';\nimport Enquire"); edit(project, page, '</section>', '<Review /></section>'); };
  use('src/pages/about/index.astro'); await run(project, 'keep', { event: 'edit' });
  write(project, 'src/components/Review.astro', '<blockquote class="praise"><p>x</p></blockquote>'); write(project, 'src/pages/about/index.astro', about); use('src/pages/sofas/index.astro');
  assert.deepEqual((await run(project, 'keep', { event: 'edit' })).say, []); assert.match(read(project, 'src/style-guide/index.astro'), /<InUse part="Review" on="\/sofas\/" find="blockquote\.praise" \/>/);
  write(project, 'src/pages/sofas/index.astro', read(project, 'src/pages/sofas/index.astro').replace("import Review from '../../components/Review.astro';\n", '').replace('<Review />', '')); fs.rmSync(path.join(project, 'src/components/Review.astro'));
  await run(project, 'keep', { event: 'edit' }); assert.doesNotMatch(read(project, 'src/style-guide/index.astro'), /Review/); assert.match(read(project, 'src/style-guide/index.astro'), /<SiteFooter \/>\n  <\/SystemSpecimen>/);
});

test('a helper that lists every page does not count as showing every part', async t => {
  const project = await finished(room(t));
  write(project, 'src/pagelist.ts', "export const pages = Object.keys(import.meta.glob('./pages/**/*.astro'));\nexport const texts = import.meta.glob('./components/*.astro', { query: '?raw', eager: true });");
  edit(project, 'src/layouts/BaseLayout.astro', "import { site } from '../site';", "import { site } from '../site';\nimport { pages, texts } from '../pagelist';\nconst count = pages.length + Object.keys(texts).length;"); edit(project, 'src/layouts/BaseLayout.astro', '<html lang={lang}>', '<html lang={lang} data-pages={count}>');
  write(project, 'src/components/Review.astro', '<blockquote class="review"><p>They saved my chair.</p></blockquote>'); edit(project, 'src/pages/about/index.astro', 'import Enquire', "import Review from '../../components/Review.astro';\nimport Enquire"); edit(project, 'src/pages/about/index.astro', '</section>', '<Review /></section>');
  write(project, 'src/components/Lost.astro', '<p>Lost</p>');
  const { findings } = scanSource(project, { chosen: 'a' }); assert.deepEqual(findings.map(item => [item.rule, item.name, item.on]), [['unused-part', 'Lost', undefined], ['part-not-in-guide', 'Review', ['/about/']]]);
});

test('an older site is met as it is: its history is on record, a new slip still counts, and the record cannot be rewritten', async t => {
  const project = await finished(room(t)); older(project);
  edit(project, 'src/components/Enquire.astro', '</style>', '  .enquire p { color: #123456; font-size: 5rem; }\n</style>'); fakeBuild(project);
  const start = await run(project, 'keep', { event: 'start' }); assert.equal(start.active, true); assert.ok(readState(project).keep.before);
  edit(project, 'src/pages/about/index.astro', 'Nell cuts', 'Nell also cuts');
  assert.deepEqual([(await run(project, 'keep', { event: 'edit' })).say], [[]]); assert.match(read(project, 'src/components/Enquire.astro'), /#123456/, 'old work is not touched');
  edit(project, 'src/components/JobCard.astro', 'color: var(--color-brick)', 'color: #ff00ff');
  assert.equal((await run(project, 'keep', { event: 'edit' })).left.length, 1);
  const file = path.join(project, '.palate/keep/before.json'), record = JSON.parse(fs.readFileSync(file)); record.keys.push('colour-literal|src/components/JobCard.astro|.job-card_price|color|#ff00ff|'); fs.writeFileSync(file, JSON.stringify(record));
  assert.equal((await run(project, 'system', { action: 'check' })).summary.fromBefore, 0, 'a tampered record excuses nothing');
});

test('publishing builds afresh, a build that fails stops it, and one that cannot run is said', async t => {
  const project = await finished(room(t)); fakeBuild(project); edit(project, 'src/pages/about/index.astro', 'Nell cuts', 'Nell also cuts');
  const broken = await keep(project, 'publish', { build: async () => 'The site did not build: Unexpected token' });
  assert.equal(broken.ok, false); assert.match(broken.do, /Not checked, so not passed/);
  // Nobody knows anything is wrong, so it goes, and the person hears it wasn't checked.
  const none = await keep(project, 'publish'); assert.equal(none.ok, true); assert.match(none.notRun[0], /packages are not installed/); assert.match(none.live, /^I couldn't check this site before it went live, because the site's packages are not installed\. /);
  let builds = 0; const fine = await keep(project, 'publish', { build: async () => { builds++; return fakeBuild(project); }, inspect: async () => ({ stops: [], newer: [] }) });
  assert.deepEqual([fine.ok, builds], [true, 1], JSON.stringify(fine));
});

test('the guide tells whoever adds a page what to match: colours, parts, movement, words and how full its siblings are', async t => {
  const project = await finished(room(t)); fakeBuild(project); write(project, 'dist/about/index.html', HTML('About us', '<section><h1>Us</h1><p>Two people and a long bench.</p></section><section><h2>Nell</h2><a class="button" href="tel:1">Call Nell</a></section>'));
  edit(project, 'src/pages/about/index.astro', "import Enquire", "import Bench from '../../components/Bench.astro';\nimport Enquire"); edit(project, 'src/pages/about/index.astro', '</section>', '<Bench /></section>'); write(project, 'src/components/Bench.astro', '<div class="bench rise">Bench</div>');
  const guide = await run(project, 'system', { action: 'guide' }), about = guide.pages.find(page => page.route === '/about/');
  assert.ok(guide.colours.includes('--color-brick: #b5452c')); assert.deepEqual(guide.motion.animations, ['rise (src/styles/system.css)']); assert.deepEqual([about.sections, about.own], [2, ['Bench']]);
  assert.deepEqual(guide.voice.actions, ['Call Nell']); assert.match(guide.aNewPage, /never invent one/); assert.match(guide.beforeYouFinish[0], /system compare --page/); assert.equal(guide.parts.find(part => part.part === 'job card').props, 'name: string; price: string; featured?: boolean');
});

test('the guide says what the pages share, measured from the pages', async t => {
  const project = await finished(room(t)), css = '<style>.hero { background: var(--background-color-page); } .ask { background: var(--color-moss); } .note { text-align: center; }</style>';
  const page = (route, body) => write(project, `dist${route}index.html`, `<html><head><title>${route}</title>${css}</head><body><main><section class="hero"><h1>x</h1><svg></svg></section>${body}<section class="ask"><h2>Ask</h2></section></main></body></html>`);
  page('/', '<p>He’s quick. It’s $95 or $120. You’ll wait. They’re fine. He’s kind. We’d know.</p>'); page('/chairs/', '<p>x</p>'); page('/sofas/', '<p class="note">x</p>'); page('/privacy/', '<p>I I I I I I I I</p>');
  const { everyPage } = await run(project, 'system', { action: 'guide' });
  assert.match(everyPage[0], /^3 of 3 pages close with the same section \(\.ask\)/); const said = everyPage.join('\n');
  assert.match(said, /Whole sections stand on --color-chalk and --color-moss\. --color-brick is for details/); assert.match(said, /None is centred/); assert.match(said, /by name, not as "I" or "we"\. It uses contractions/); assert.match(said, /no photographs/); assert.match(said, /Prices are listed on \/\. Something new/);
});

test('a preview build hides every page from search, and that excuses none of them', async t => {
  const project = await finished(room(t)), hide = '<meta name="robots" content="noindex"></head>'; fakeBuild(project);
  for (const name of ['index', 'about/index']) edit(project, `dist/${name}.html`, '</head>', hide);
  write(project, 'src/pages/thanks/index.astro', read(project, 'src/pages/privacy/index.astro').replace('<BaseLayout', '<BaseLayout noindex')); write(project, 'dist/thanks/index.html', HTML('Thanks', '<h1>Thanks</h1>').replace('</head>', hide));
  write(project, 'dist/prices/index.html', HTML('Prices', '<h1 data-motion="arrive">Prices</h1>').replace('</head>', hide)); write(project, 'dist/index.html', read(project, 'dist/index.html'));
  assert.deepEqual((await run(project, 'system', { action: 'check' })).failures.map(item => `${item.rule} ${item.route}`), ['unlinked-page /prices/']);
  assert.match((await run(project, 'keep', { event: 'start' })).say[0], /has 3 pages/);
});

test('finished means verified or released, and nothing else', async t => {
  const project = await finished(room(t)); fakeBuild(project); const file = path.join(project, 'palate.project.json');
  const as = value => { const state = JSON.parse(fs.readFileSync(file)); for (const key of ['release', 'keep']) delete state[key]; fs.writeFileSync(file, JSON.stringify({ ...state, stage: 'selected', verification: [], ...value })); };
  const status = async () => (await run(project, 'status')).finished, passed = { id: 'v', at: new Date().toISOString(), result: 'passed', required: [], checks: [] };
  // Chosen and built, and nobody has checked it. An edit makes the plugin's own folder, which says nothing.
  as({}); await run(project, 'keep', { event: 'edit' }); assert.ok(fs.existsSync(path.join(project, '.palate/keep')), 'the folder is there');
  assert.equal(await status(), false);
  const back = await run(project, 'keep', { event: 'start' });
  assert.doesNotMatch(back.say.join(' '), /It's finished|put it online/); assert.match(back.say.join(' '), /isn't finished/); assert.match(back.do, /live-build\.md/); assert.match(back.do, /where its `next` says/); assert.doesNotMatch(back.do, /step 4/, 'status says where, and this must not say otherwise'); assert.match(back.do, /critic/); assert.match(back.do, /`verify`/); assert.doesNotMatch(back.do, /This is a finished Palate site/);
  as({ stage: 'building' }); assert.equal(await status(), false); as({ keep: { before: 'x', at: 'y' } }); assert.equal(await status(), false, 'an older site met half way');
  as({ verification: [{ ...passed, result: 'failed' }] }); assert.equal(await status(), false);
  as({ stage: 'verified' }); assert.equal(await status(), true); as({ stage: 'building', verification: [passed] }); assert.equal(await status(), true, 'edited since it was verified');
  const release = { url: 'https://wattlestreet.example/', at: new Date().toISOString() };
  as({ stage: 'released', release }); assert.equal(await status(), true); as({ release: { ...release, production: false } }); assert.equal(await status(), false, 'a preview is not a release');
  as({ release: { ...release, waitingFor: 'https://x.example' } }); assert.equal(await status(), false, 'nor is an address nobody has connected');
});
test('coming back: two lines on the site, then a few things worth doing', async t => {
  const project = await finished(room(t)); fakeBuild(project);
  let result = await run(project, 'keep', { event: 'start' });
  assert.deepEqual(result.say, ['Wattle Street Upholstery has 2 pages: home, About.', "It's finished here, and I have no record of it being published.", 'Worth doing next: put it online; add answers to the questions customers ask you most; add a page showing recent work.']);
  assert.match(result.do, /system guide/);
  const file = path.join(project, 'palate.project.json'), state = JSON.parse(fs.readFileSync(file)); state.release = { url: 'https://wattlestreet.example/', at: new Date(Date.now() + 60000).toISOString() }; fs.writeFileSync(file, JSON.stringify(state));
  result = await run(project, 'keep', { event: 'start' }); assert.match(result.say[1], /^It's live at wattlestreet\.example, last published \d+ \w+ \d{4}\. Everything you've done is online\.$/);
  for (const line of result.say) assert.doesNotMatch(line, JARGON);
  state.release.production = false; fs.writeFileSync(file, JSON.stringify(state)); assert.match((await run(project, 'keep', { event: 'start' })).say[1], /no record of it being published/, 'a preview is not a live site');
});

test('a new colour is added by name, checked for legibility, and a near twin is refused', async t => {
  const project = await finished(room(t)); const add = value => run(project, 'system', { action: 'add', input: give(project, value) });
  const red = await add({ name: 'Pillar Red', colour: '#c8102e' }); assert.equal(red.use, 'var(--color-pillar-red)'); assert.match(read(project, 'src/styles/system.css'), /--color-moss: #5d7050;\n  --color-pillar-red: #c8102e;/);
  const twin = await add({ name: 'Rust', colour: '#b6462d' }); assert.deepEqual([twin.ok, twin.use], [false, 'var(--color-brick)']);
  assert.match((await add({ name: 'Butter', colour: '#f3d36b' })).say.join(' '), /small words in it would be hard to read/);
  await assert.rejects(add({ name: 'Pillar red', colour: '#00aa55' }), /already in the style guide/); await assert.rejects(add({ colour: '#00aa55' }), /name/);
});

test('names and sizes are the ones a person would pick', async t => {
  assert.deepEqual(['--c-tomato', '--color-brick-dark', '--ink', '--cl-navy', '--color-c'].map(spoken), ['Tomato', 'Brick dark', 'Ink', 'Navy', 'C']);
  const project = await finished(room(t)); edit(project, 'src/styles/system.css', '--text-size-large', '--heading-h6: 1.15rem;\n  --text-size-large');
  edit(project, 'src/pages/about/index.astro', '<p class="rise">', '<p class="rise" style="font-size: 17.5px">'); await run(project, 'system', { action: 'fix' });
  assert.match(read(project, 'src/pages/about/index.astro'), /font-size: var\(--text-size-regular\)/);
});

test('a system split into files takes a new colour beside its others, and imports stay first', async t => {
  const project = await finished(room(t)), css = read(project, 'src/styles/system.css'), at = css.indexOf('body {');
  write(project, 'src/styles/system/tokens.css', css.slice(0, at)); write(project, 'src/styles/system.css', `@import './system/tokens.css';\n${css.slice(at)}`);
  await run(project, 'system', { action: 'add', input: give(project, { name: 'Pillar red', colour: '#c8102e' }) });
  assert.match(read(project, 'src/styles/system/tokens.css'), /--color-moss: #5d7050;\n  --color-pillar-red: #c8102e;/); assert.match(read(project, 'src/styles/system.css'), /^@import/);
});

test('a bright colour is never swapped for a pale one that only matches it in lightness', async t => {
  const project = await finished(room(t)); fakeBuild(project); edit(project, 'src/components/JobCard.astro', 'color: var(--color-brick)', 'color: #00ffff');
  const result = await run(project, 'keep', { event: 'edit' }); assert.match(read(project, 'src/components/JobCard.astro'), /#00ffff/); assert.match(result.left[0].say, /^That teal isn't one of your colours\..*Keep the new teal/);
});

test('the guide finds parts made of other parts and parts on patterned pages, and never says it added what it could not', async t => {
  const project = await finished(room(t)); fakeBuild(project);
  write(project, 'src/components/Pair.astro', "---\nimport JobCard from './JobCard.astro';\n---\n<JobCard name=\"a\" price=\"b\" /><JobCard name=\"c\" price=\"d\" />"); edit(project, 'src/pages/about/index.astro', 'import Enquire', "import Pair from '../../components/Pair.astro';\nimport Enquire"); edit(project, 'src/pages/about/index.astro', '</section>', '<Pair /></section>');
  write(project, 'src/components/Story.astro', '<article class="story"><p>x</p></article>'); write(project, 'src/pages/news/[slug].astro', "---\nimport Story from '../../components/Story.astro';\n---\n<Story />");
  let result = await run(project, 'keep', { event: 'edit' }); assert.match(read(project, 'src/style-guide/index.astro'), /part="Pair" on="\/about\/" find="article\.job-card"/);
  assert.deepEqual(result.say, []); assert.match(result.do, /Story\.astro is on/);
  write(project, 'dist/news/open-day/index.html', HTML('Open day', '<h1>x</h1>')); await run(project, 'system', { action: 'fix' }); assert.match(read(project, 'src/style-guide/index.astro'), /part="Story" on="\/news\/open-day\/" find="article\.story"/);
});

test('one fact changes everywhere it is written once the owner says so, in the form each place needs', async t => {
  const project = await finished(room(t)); write(project, 'public/card.vcf', 'TEL:+61 2 5550 0120\n');
  edit(project, 'src/pages/about/index.astro', 'Nell cuts', 'Ring (02) 5550 0120 or 0255500120. Order 902555001204. Text us (02 5550 0120). Nell cuts');
  const look = await run(project, 'fact', { input: give(project, { from: '02 5550 0120' }) }); assert.equal(look.changed.length, 0); assert.equal(look.places.length, 7);
  const done = await run(project, 'fact', { input: give(project, { from: '02 5550 0120', to: '02 5550 0199' }) });
  assert.match(read(project, 'src/site.ts'), /telephone: '02 5550 0199'/); assert.match(read(project, 'public/card.vcf'), /0120/, 'typed, so it waits for the owner'); assert.ok(done.ask.length >= 5); await run(project, 'fact', { input: give(project, { lines: 'all', said: 'yes, all of them' }) });
  assert.match(read(project, 'src/components/SiteFooter.astro'), /tel:\+61255500199/); assert.match(read(project, 'public/card.vcf'), /TEL:\+61 2 5550 0199/);
  assert.match(read(project, 'src/pages/about/index.astro'), /Ring \{facts\.phone\.text\} or 0255500199\. Order 902555001204\. Text us \(\{facts\.phone\.text\}\)\./);
  await assert.rejects(run(project, 'fact', { input: give(project, { from: '02 5550 0199', to: 'ask in store' }) }), /No change was made/); const bare = await run(project, 'fact', { input: give(project, { from: '9am', to: '8am' }) }); assert.equal(bare.ok, false); assert.match(bare.say.join(' '), /"9am" isn't written anywhere/);
});

test('the reader keeps its place through awkward markup and script', () => {
  const names = text => readSource('x.astro', text).elements.map(item => item.name);
  assert.deepEqual(names('---\nconst a = 1 < 2, r = /[/}]"/, s = `}${`<b>`}`;\n---\n<ul>{[1, 2].map(n => n > 1 && <li title={`${n}`}>{n < 2 ? <b>x</b> : "</li>"}</li>)}</ul><!-- <i> --><p>5 < 6</p>'), ['ul', 'li', 'b', 'p']);
  assert.deepEqual(names('<input disabled><br/><Card {...a} {b} on:click={() => { if (a < b) c(); }} /><style>p > a { }</style><p>'), ['input', 'br', 'Card', 'style', 'p']);
  assert.throws(() => readSource('x.astro', '<p class="a>x</p>'), { code: 'UNREADABLE' });
});
test('a picture gives its own size', () => { assert.deepEqual(imageSize(new URL('./fixtures/keep-site/public/img/stool.png', import.meta.url).pathname), { width: 500, height: 300 }); assert.equal(imageSize('/nope.png'), null); });

test('every command an owner might use has a route for a 2.x site before the older instructions', () => {
  const folder = new URL('../../commands/', import.meta.url).pathname;
  for (const name of ['adopt', 'ask', 'campaign', 'check', 'drift', 'edit', 'fact', 'handover', 'image', 'page', 'pick', 'post', 'preview', 'publish', 'remember', 'report', 'rollback', 'schedule', 'status', 'sweep', 'unpublish', 'why']) {
    const text = fs.readFileSync(path.join(folder, `${name}.md`), 'utf8'), route = text.indexOf('palate.project.json');
    assert.ok(route > 0 && route < 900, `${name} sends a 2.x site straight into the older instructions`);
  }
});

// [code, how many findings it should bring]. Zero means a good site may write it.
const SHAPES = {
 'scss top level variable': ['<style lang="scss">$loud: #ff00ff;\n.a { // it\'s\n color: #00ffff; }</style>', 2],
 'top level scss var':['<style lang="scss">.a { $x: #ff00ff; color: $x; }</style>',1],
 'scss comment apostrophe':['<style lang="scss">\n// don\'t change\n.a { color: #ff00ff; }\n</style>',1],
 'scss variable':['<style lang="scss">$loud: #ff00ff;\n.a { color: $loud; }</style>',1],
 'nested css':['<style>.a { &:hover h2 { font-size: 40px; } }</style>',1],
 'uppercase hex and !important':['<style>.a { COLOR: #FF00FF !IMPORTANT; }</style>',1],
 'data url':['<style>.a { background: url(data:image/svg+xml;utf8,<svg fill="#f00"/>); }</style>',0],
 'word in a url or name':['<style>.a { background: url(/img/red.png); animation: red-in 1s; font-family: var(--font-body), "Red Hat"; }</style>',1],
 'grid area named tan':['<style>.a { grid-area: tan; view-transition-name: gold; }</style>',0],
 'gradient literal':['<style>.a { background: linear-gradient(90deg, #ff00ff, var(--color-ink)); }</style>',1],
 'relative colour from system':['<style>.a { color: rgb(from var(--color-ink) r g b / 50%); background: color-mix(in oklab, var(--color-ink), transparent 40%); }</style>',0],
 'system colour keywords':['<style>.a { color: CanvasText; background: Canvas; fill: currentColor; }</style>',0],
 'crlf':['<style>\r\n.a {\r\n  color: #ff00ff;\r\n}\r\n</style>',1],
 'ternary style in script':['<script>const on = true; const el = document.body; el.style.color = on ? "#ff00ff" : "#00ffff"; if (el.style.color === "red") el.style.display = "none";</script>',2],
 'template style':['<p style={`color: ${"x"}; font-size: 19px`}>a</p>',1],
 'canvas is allowed':['<script>const c = document.createElement("canvas").getContext("2d")!; c.fillStyle = "#ff00ff"; c.font = "20px sans-serif"; const palette = { color: "#ff00ff" }; console.log(palette);</script>',0],
 'transform from script is allowed':['<script>const e = document.body; e.style.transform = `translate(${1}px)`; e.style.width = "20px"; e.style.cssText += "opacity:0";</script>',0],
 'print sheet':['<style>@media print { .a { color: #000; } }</style>', 0],
 'forced colours':['<style>@media (forced-colors: active) { .a { color: red; } }</style>', 0],
 'text about code':['<p>Use text-[17px] and color: #ff0000 in class="bg-[#fff]"</p>',0],
 'class map':['<p class:list={{ "text-[19px]": true, ok: false }}>a</p>',1],
 'stock palette class':['<p class="text-red-500 md:hover:bg-blue-600/50">a</p>',2],
 'svg fill':['<svg viewBox="0 0 9 9"><path fill="#ff00ff" d="M0 0h9v9z"/></svg>',1],
 'clamp size':['<style>.a { font-size: clamp(1rem, 2vw, 1.4rem); }</style>',1],
 'zero and one':['<style>.a { line-height: 1; letter-spacing: 0; }</style>',0],
};
test('awkward shapes: each is read for what it does, not how it looks', async t => {
  const project = await finished(room(t)), page = read(project, 'src/pages/about/index.astro');
  for (const [name, [code, want]] of Object.entries(SHAPES)) {
    const after = /^<(?:style|script)/.test(code);
    write(project, 'src/pages/about/index.astro', after ? `${page}\n${code}` : page.replace('</main>', `${code}</main>`));
    const { findings, unreadable } = scanSource(project, { chosen: 'a' });
    assert.equal(findings.length + unreadable.length, want, `${name}: ${JSON.stringify([...findings.map(item => [item.rule, item.property, item.value]), ...unreadable])}`);
  }
});
