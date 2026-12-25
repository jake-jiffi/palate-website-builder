// The check stays out of the way: it writes only in CSS, never changes a word, asks a question once,
// and leaves the ordinary ways of writing a part alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execute } from '../live/cli.mjs';
import { keep } from '../live/drift/keep.mjs';
import { scanSource } from '../live/drift/source.mjs';
import { finished, room, edit, read, write } from './lib/keep-site.mjs';
// These builds are stand-ins, a few lines long. The site audit has tests of its own (older-audit).
const inspect = async () => ({ stops: [], newer: [] });

const run = (project, command, extra = {}) => execute({ command, project, ...extra }), editDone = project => run(project, 'keep', { event: 'edit' });
const give = (project, value) => { const file = path.join(path.dirname(project), `v-${crypto.randomUUID()}.json`); fs.writeFileSync(file, JSON.stringify(value)); return file; };
const page = (title, main) => `<!doctype html><html><head><title>${title}</title><meta property="og:image" content="/img/share.png"></head><body><a href="/">Home</a><a href="/about/">About us</a><main data-motion="arrive">${main}</main></body></html>`;
const about = 'src/pages/about/index.astro', style = (project, css) => edit(project, about, '</BaseLayout>', `</BaseLayout>\n<style>${css}</style>`);
/** A stand-in for a build whose words come from `words(project)`, and which counts itself. */
const builder = (words = () => 'Us') => { const build = async project => { build.count++; for (const [file, text] of [['dist/about/index.html', page('About', `<h1>${words(project)}</h1>`)], ['dist/img/share.png', 'x'], ['dist/index.html', page('Wattle Street Upholstery', '<h1>Hi</h1>')]]) write(project, file, text); return null; }; build.count = 0; return build; };
async function site(t) { const project = await finished(room(t)), file = path.join(project, 'palate.project.json'); fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file)), stage: 'verified' })); await builder()(project); return project; }
const rules = project => scanSource(project, { chosen: 'a' }).findings.map(item => item.rule).filter(rule => !/guide|unused/.test(rule));
const look = async () => ({ faults: [] });

const part = (vars, props = "const { tint = 'var(--color-brick)', edge = 'var(--color-moss)' } = Astro.props; const looks = { tint, edge };") => `---\n${props}\n---\n<p class="chip"><slot /></p>\n<style define:vars={${vars}}>.chip { background: var(--tint); }</style>`;
for (const vars of ['{ tint }', '{ tint: tint }', "{ 'tint': tint }", '{ tint, edge }', '{ edge, tint: edge ? tint : edge }', 'looks', '{ ...looks }', 'Astro.props.looks']) test(`a part coloured with define:vars={${vars}} is left alone`, async t => {
  const project = await site(t); write(project, 'src/components/Chip.astro', part(vars)); assert.deepEqual(rules(project), []);
});
test('a name handed over in a style attribute counts as defined, and one nobody hands over does not', async t => {
  const project = await site(t); write(project, 'src/components/Chip.astro', "---\nconst { tint } = Astro.props;\n---\n<p class=\"a\" style={{ '--tint': tint }}><i class=\"b\" style={`--glow: ${tint}`}>x</i></p>\n<style>.a { color: var(--tint); } .b { color: var(--glow); }</style>"); assert.deepEqual(rules(project), []);
  write(project, 'src/components/Chip.astro', part('{ edge }')); assert.deepEqual(rules(project), ['unknown-token']);
});

test('a fix is only ever made in CSS; anything in code is listed for Claude to do', async t => {
  const project = await site(t); edit(project, about, 'import Enquire', "const load = 690;\nconst paint = '#b5452c';\nconst looks = { color: '#b5452c' };\nimport Enquire");
  edit(project, about, '<p class="rise">', '<p style={{ fontWeight: load }}>{`Holds ${load} kg`}</p><p style={{ color: paint }} title={`Paint ${paint}`}>{`Paint ${paint}`}</p><p style={looks}>x</p><p class="text-[17px]" style="color: #b7472e">y</p><p class="rise">');
  edit(project, about, '</BaseLayout>', "</BaseLayout>\n<style>.z { color: #b7472e; }</style>\n<script>document.body.style.color = '#1d2a26';</script>");
  const before = read(project, about), answer = await editDone(project), after = read(project, about);
  assert.equal(after, before.replace('style="color: #b7472e"', 'style="color: var(--color-brick)"').replace('.z { color: #b7472e; }', '.z { color: var(--color-brick); }'));
  assert.match(answer.do, /var\(--color-brick\) in place of #b5452c/); assert.doesNotMatch(answer.say.join(' '), /now follows/, 'nothing is said to be done that was not');
});
test('a picture is not sized by the check, but Claude is handed the numbers', async t => {
  const project = await site(t); edit(project, about, '<p class="rise">', '<img src="/img/stool.png" alt="A stool" /><p class="rise">'); const before = read(project, about); await builder(() => 'Us<img src="/img/stool.png" alt="A stool">')(project);
  const result = await run(project, 'system', { action: 'fix' }); assert.equal(read(project, about), before); assert.match(result.failures.find(item => item.rule === 'image-no-size').todo, /width="\d+" height="\d+"/);
});

test('publishing compares the words before and after, and puts back a fix that changed one', async t => {
  const project = await site(t); await run(project, 'keep', { event: 'start' }); style(project, '.near { color: #b7472e; }');
  // A page that prints its own stylesheet: the one way a change in CSS can reach the words.
  const build = builder(p => /\.near \{ color: ([^;]*);/.exec(read(p, about))[1]), answer = await keep(project, 'publish', { build, look, inspect });
  assert.match(read(project, about), /\.near \{ color: #b7472e; \}/, 'put back'); assert.equal(answer.ok, false); assert.match(answer.do, /changed words on a page, so it was put back/);
  assert.match(read(project, 'dist/about/index.html'), /<h1>#b7472e<\/h1>/, 'the built pages match the source'); await editDone(project); assert.match(read(project, about), /#b7472e/, 'and it is not tried again');
});
test('a fix that changes no words costs one more build, once, and a page that shows the time is not blamed on it', async t => {
  const project = await site(t); await run(project, 'keep', { event: 'start' }); style(project, '.near { color: #b7472e; }'); await editDone(project); let tick = 0; const build = builder(() => `Built at 12:0${tick++}`);
  const answer = await keep(project, 'publish', { build, look, inspect }); assert.equal(answer.ok, true, answer.do); assert.equal(build.count, 2); assert.match(read(project, about), /\.near \{ color: var\(--color-brick\); \}/);
  edit(project, about, 'Nell cuts', 'Nell always cuts'); await keep(project, 'publish', { build, look, inspect }); assert.equal(build.count, 3);
});

for (const [name, value] of [['a pale blue', 'rgba(0, 120, 255, .1)'], ['a pale blue', 'rgb(0 120 255 / 20%)'], ['a pale green', 'rgba(0, 160, 60, .15)'], ['a pale yellow', 'rgba(255, 220, 0, .2)'], ['a pale pink', 'rgba(255, 80, 160, .15)'], ['a pale purple', '#7a3cff33'], ['a stronger blue', 'rgba(0, 120, 255, .25)']]) test(`${name} box stays ${name.replace(/^a /, '')}: ${value}`, async t => {
  const project = await site(t); style(project, `.box { background: ${value}; }`); const answer = await editDone(project); assert.ok(read(project, about).includes(value)); assert.equal(answer.left.length, 1); assert.match(answer.do, /isn't one of your colours/);
});
test('see-through colours that look the same are still matched', async t => {
  const project = await site(t); style(project, '.a { box-shadow: 0 1px 4px rgba(0,0,0,.2); } .b { background: rgba(255,255,255,.4); } .c { background: rgba(181, 69, 44, .15); }'); const answer = await editDone(project);
  assert.doesNotMatch(read(project, about), /rgba/); assert.deepEqual([answer.say, answer.left], [[], []]);
});

const HABIT = '.quote { font-size: 1.3rem; color: #3355aa; line-height: 1.9; } h2 { font-size: 3.4rem; }';
test('a question is put once, and later edits are quiet', async t => {
  const project = await site(t); style(project, HABIT); const first = await editDone(project);
  assert.equal(first.left.length, 4); assert.deepEqual(first.say, [], 'questions go to Claude, who knows what was asked for'); assert.equal(first.repeat, false);
  assert.match(first.do, /you chose it yourself: match it now and say nothing/i); assert.match(first.do, /the owner asked for it: keep it/i); assert.match(first.do, /can't tell: leave it and ask/i); const still = await editDone(project); assert.deepEqual([still.ok, still.say, still.do], [true, [], ''], 'asking again without changing anything is quiet too');
  for (const words of ['Nell always cuts', 'Nell always cuts well']) { edit(project, about, /Nell[\w ]*cuts(?: well)?/.exec(read(project, about))[0], words); const next = await editDone(project); assert.deepEqual([next.ok, next.say, next.do, next.left], [true, [], '', []]); assert.equal(next.asked.length, 4); }
  edit(project, about, '.quote {', '.new { color: #00aa55; } .quote {'); const more = await editDone(project); assert.equal(more.left.length, 1); assert.match(more.do, /green/); assert.doesNotMatch(more.do, /blue/);
});
test('open questions are recorded by the site check, and hold publishing once', async t => {
  const project = await site(t); await run(project, 'keep', { event: 'start' }); style(project, HABIT); await editDone(project); const build = builder(); await build(project);
  const check = await run(project, 'system', { action: 'check' }); assert.equal(check.ok, true, JSON.stringify(check.failures)); assert.equal(check.asked.length, 4);
  const first = await keep(project, 'publish', { build, look, inspect }); assert.equal(first.ok, false); assert.match(first.do, /blue/); assert.deepEqual(first.say, []);
  const second = await keep(project, 'publish', { build, look, inspect }); assert.equal(second.ok, true, second.do); assert.equal(second.asked.length, 4);
});
test('a question that was settled can be put again if it comes back', async t => {
  const project = await site(t); style(project, '.a { color: #3355aa; }'); await editDone(project); edit(project, about, 'color: #3355aa', 'color: var(--color-moss)'); await editDone(project); edit(project, about, 'color: var(--color-moss)', 'color: #3355aa'); assert.equal((await editDone(project)).left.length, 1);
});
test('a site still being built has nothing to ask: everything outside the system fails it', async t => {
  const project = await site(t), file = path.join(project, 'palate.project.json'), state = JSON.parse(fs.readFileSync(file)); state.stage = 'building'; fs.writeFileSync(file, JSON.stringify(state)); style(project, HABIT); await editDone(project); await builder()(project);
  const check = await run(project, 'system', { action: 'check' }); assert.equal(check.ok, false); assert.equal(check.failures.length, 4);
});
test('a mistake that is nobody\'s wish is never waved through', async t => {
  const project = await site(t); await run(project, 'keep', { event: 'start' }); style(project, '.a { color: var(--color-blue); }'); const build = builder(); await editDone(project);
  for (let i = 0; i < 3; i++) assert.equal((await keep(project, 'publish', { build, look, inspect })).ok, false);
});

test('only styles that are for paper alone are left out', async t => {
  const project = await site(t); for (const [media, count] of [['print', 0], ['only print and (color)', 0], ['(prefers-contrast: more)', 0], ['(forced-colors: active)', 0], ['print, screen', 1], ['not print', 1], ['screen', 1]]) { style(project, `@media ${media} { .m { color: #00aaff; } }`); assert.equal(rules(project).length, count, media); edit(project, about, `<style>@media ${media} { .m { color: #00aaff; } }</style>`, ''); }
});
test('a heading sized against the words around it is not called bigger or smaller', async t => { const project = await site(t); style(project, 'h1 { font-size: 3em; }'); assert.match((await editDone(project)).do, /set differently than/); });
