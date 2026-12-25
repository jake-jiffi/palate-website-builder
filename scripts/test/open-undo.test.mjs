// "Put it back how it was": in the same folder, with nothing lost on the way.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { remember, undo, points } from '../live/open/undo.mjs';
import { execute } from '../live/cli.mjs';
import { fingerprint } from '../live/project.mjs';
import { finished, room, edit, read, write } from './lib/keep-site.mjs';
const about = 'src/pages/about/index.astro';

test('a page added by mistake goes, a page changed comes back, and undoing can be undone', async t => {
  const project = await finished(room(t)); assert.match(undo(project).say[0], /nothing to undo/); const first = read(project, about); remember(project);
  write(project, 'src/pages/weddings/index.astro', '<h1>Weddings</h1>'); edit(project, about, 'Nell cuts', 'Nobody cuts'); write(project, '.env', 'KEY=1'); remember(project); assert.match(points(project)[0].before, /about page changed, the weddings page was added/);
  const done = undo(project); assert.equal(done.ok, true); assert.equal(read(project, about), first); assert.equal(fs.existsSync(path.join(project, 'src/pages/weddings/index.astro')), false); assert.equal(read(project, '.env'), 'KEY=1', 'a settings file is never touched');
  assert.equal(JSON.stringify(read(project, '.palate/undo/list.json')).includes('.env'), false);
  undo(project); assert.match(read(project, about), /Nobody cuts/); assert.equal(fs.existsSync(path.join(project, 'src/pages/weddings/index.astro')), true);
});
test('work nobody kept yet is kept before it is undone, and each step back can be chosen', async t => {
  const project = await finished(room(t)); remember(project); for (const n of [1, 2, 3]) { edit(project, about, n === 1 ? 'Nell cuts' : `v${n - 1} cuts`, `v${n} cuts`); if (n < 3) remember(project); }
  undo(project); assert.match(read(project, about), /v2 cuts/); const list = undo(project, { look: true }).points; assert.equal(list.length, 3);
  undo(project, { to: list.at(-1).id }); assert.match(read(project, about), /Nell cuts/); assert.throws(() => undo(project, { to: 'nope' }), /no kept version/);
});
test('two things changed since the last copy are never undone as one without asking', async t => {
  const project = await finished(room(t)); remember(project); edit(project, about, 'Nell cuts', 'Nobody cuts'); write(project, 'public/img/new.jpg', 'x');
  const asks = undo(project); assert.equal(asks.ok, false); assert.match(asks.say[0], /Two things have changed since the last copy I kept: the about page changed, and a picture or file changed\. Shall I undo both, or just one\?/); assert.match(read(project, about), /Nobody cuts/); assert.deepEqual(asks.changed, ['public/img/new.jpg', about]);
  const one = undo(project, { only: [about] }); assert.equal(one.ok, true); assert.match(one.say[0], /before the about page changed\./); assert.match(read(project, about), /Nell cuts/); assert.equal(fs.existsSync(path.join(project, 'public/img/new.jpg')), true, 'the photo stays'); assert.throws(() => undo(project, { only: ['src/nope.astro'] }), /hasn't changed/);
  undo(project); assert.match(read(project, about), /Nobody cuts/, 'and that can be undone'); assert.equal(undo(project, { all: true }).ok, true);
});
test('a change after an undo is measured from where the undo left things', async t => {
  const project = await finished(room(t)); remember(project); edit(project, about, 'Nell cuts', 'Nobody cuts'); remember(project); undo(project); assert.match(read(project, about), /Nell cuts/); write(project, 'public/img/new.jpg', 'x');
  const done = undo(project); assert.equal(done.ok, true); assert.match(done.say[0], /before a picture or file changed\./); assert.match(read(project, about), /Nell cuts/, 'what was undone stays undone'); assert.equal(fs.existsSync(path.join(project, 'public/img/new.jpg')), false);
});
test('it says the live site still has a change only when it does', async t => {
  const project = await finished(room(t)), file = path.join(project, 'palate.project.json'), publish = () => { const state = JSON.parse(fs.readFileSync(file, 'utf8')); fs.writeFileSync(file, JSON.stringify({ ...state, release: { url: 'https://wattlestreet.example/', host: 'vercel', production: true, at: new Date().toISOString(), sourceFingerprint: fingerprint(project) } })); };
  remember(project); publish(); edit(project, about, 'Nell cuts', 'Nobody cuts'); assert.doesNotMatch(undo(project).say.join(' '), /still has/); assert.match(read(project, about), /Nell cuts/);
  edit(project, about, 'Nell cuts', 'Everybody cuts'); publish(); assert.match(undo(project, { all: true }).say.join(' '), /The live site still has the change until this is published/);
});
test('a damaged copy changes nothing, and old copies are cleared away', async t => {
  const project = await finished(room(t)); remember(project); edit(project, about, 'Nell cuts', 'x1 cuts'); const before = read(project, about);
  const list = JSON.parse(read(project, '.palate/undo/list.json')), hash = list[0].files[about]; write(project, `.palate/undo/files/${hash}`, 'broken'); assert.throws(() => undo(project), /damaged/); assert.equal(read(project, about), before);
  for (let n = 0; n < 45; n++) { write(project, 'public/note.txt', `n${n}`); remember(project); } assert.equal(JSON.parse(read(project, '.palate/undo/list.json')).length, 40); assert.equal(fs.existsSync(path.join(project, '.palate/undo/files', hash)), false);
});
test('each finished edit is kept, a typed fact reads the record, and the owner\'s guide follows', async t => {
  const project = await finished(room(t)); write(project, 'dist/index.html', '<!doctype html><html lang="en"><head><title>Wattle</title></head><body><main><h1>x</h1></main></body></html>'); const keep = () => execute({ command: 'keep', event: 'edit', project });
  await keep(); edit(project, about, 'Nell cuts', 'Ring 02 5550 0120. Nell cuts'); await keep(); assert.match(read(project, about), /Ring \{facts\.phone\.text\}/); assert.match(read(project, 'GUIDE.md'), /Wattle Street Upholstery/); assert.equal(read(project, '.palate/undo/.gitignore'), '*\n');
  edit(project, about, 'Nell cuts', 'Nobody cuts'); await keep(); const back = await execute({ command: 'undo', project }); assert.equal(back.ok, true); assert.match(read(project, about), /\. Nell cuts/); assert.match(read(project, about), /facts\.phone\.text/, 'only the last edit went');
});
test('undoing a page never takes the inbox or the old addresses back with it', async t => {
  const project = await finished(room(t)); write(project, 'dist/index.html', '<!doctype html><html lang="en"><head><title>Wattle</title></head><body><main><h1>x</h1></main></body></html>'); const run = (command, action, input, more = {}) => { const file = path.join(path.dirname(project), 'in.json'); fs.writeFileSync(file, JSON.stringify(input || {})); return execute({ command, action, project, input: file, ...more }); };
  await run('keep', undefined, {}, { event: 'edit' }); await run('open', 'inbox', { to: 'nell@wattlestreet.example' }); await run('old-site', undefined, { url: 'https://old.example', pages: ['/our-story/'], send: { '/our-story/': '/about/' } }).catch(() => {});
  await run('old-site', undefined, { pages: ['/our-story/'] }); await run('old-site', undefined, { send: { '/our-story/': '/about/' } }); edit(project, about, 'Nell cuts', 'Nobody cuts'); await run('keep', undefined, {}, { event: 'edit' });
  await run('undo'); assert.match(read(project, about), /Nell cuts/); assert.match(read(project, 'enquiries.json'), /nell@wattlestreet/); assert.match(read(project, 'src/redirects.json'), /our-story/);
  await run('undo', undefined, { to: JSON.parse(read(project, '.palate/undo/list.json'))[0].id }); assert.match(read(project, 'enquiries.json'), /nell@wattlestreet/, 'however far back it goes');
});
test('the hook rewrites a page\'s source only on a finished site, and says so', async t => {
  const project = await finished(room(t)), file = path.join(project, 'palate.project.json'), state = JSON.parse(fs.readFileSync(file, 'utf8')); fs.writeFileSync(file, JSON.stringify({ ...state, stage: 'building' })); write(project, 'dist/index.html', '<!doctype html><title>x</title>');
  edit(project, about, 'Nell cuts', 'Ring 02 5550 0120. Nell cuts'); await execute({ command: 'keep', event: 'edit', project }); assert.match(read(project, about), /Ring 02 5550 0120/, 'still being built, so nobody rewrites it unasked');
  fs.writeFileSync(file, JSON.stringify(state)); edit(project, about, 'Ring', 'Call'); const answer = await execute({ command: 'keep', event: 'edit', project }); assert.ok(answer.nowReads.some(item => item.text === '02 5550 0120'));
});
