// What a finished site has to have been through: `look` and `motion check` on the very build that's being
// handed over, their faults put right, and the critic's answer to whatever they couldn't tell. A site
// that's already live answers only for what changed. The records here are made up; no browser is needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { calledFine, keepRecord, handover, idOf } from '../live/handover.mjs';
import { buildFingerprint } from '../live/project.mjs';

const page = (words, more = '') => `<!doctype html><html lang="en"><head><title>x</title><link rel="stylesheet" href="/_astro/site.AbCd1234.css"></head><body>${words}${more}</body></html>`;
function site(t, pages = { '/': 'Home', '/about/': 'About' }) {
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'palate-handover-'))); t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  write(project, 'dist/_astro/site.AbCd1234.css', 'body{color:#222}'); for (const [at, words] of Object.entries(pages)) write(project, `dist${at}index.html`, page(words)); return project;
}
const write = (project, name, text) => { const file = path.join(project, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof text === 'string' ? text : JSON.stringify(text)); };
const fault = (code, at, says, more = {}) => ({ code, pages: [at], says, sure: true, ...more }), ask = (code, at, says) => fault(code, at, says, { sure: false });
const ran = (project, { look = [], motion = [], menu = null } = {}) => { keepRecord(project, 'look', buildFingerprint(project), { found: look, menu, tell: ['A tool found nothing wrong.'] }); keepRecord(project, 'motion', buildFingerprint(project), { found: motion }); };
const answer = (project, value) => write(project, '.palate/critique/answers.json', { by: 'Final-site critic', ...value });
const asked = (project, state = {}) => { const { checks, why, tell } = handover(project, { verification: [], stage: 'building', ...state }, buildFingerprint(project)); return { ok: checks.every(check => check.result === 'passed'), why: why.join(' '), tell: tell.join(' '), checks }; };

test('neither has run, one has, or both ran before the site was built again', t => {
  const project = site(t); let now = asked(project); assert.equal(now.ok, false); assert.match(now.why, /`look` hasn't run on this build/); assert.match(now.why, /`motion check` hasn't run on this build/);
  keepRecord(project, 'look', buildFingerprint(project), { found: [], menu: null }); now = asked(project); assert.equal(now.ok, false); assert.doesNotMatch(now.why, /`look`/); assert.match(now.why, /`motion check`/);
  ran(project); now = asked(project); assert.equal(now.ok, true, now.why); assert.deepEqual(now.checks.map(check => [check.scope, check.result]), [['look', 'passed'], ['motion', 'passed']]); assert.match(now.tell, /A tool found nothing wrong/);
  write(project, 'dist/index.html', page('Home, changed')); now = asked(project); assert.equal(now.ok, false); assert.match(now.why, /`look` ran on an older build.*`motion check` ran on an older build/s);
});
test('a record nobody can read is not a pass', t => { const project = site(t); ran(project); write(project, '.palate/checks/motion.json', '{'); const now = asked(project); assert.equal(now.ok, false); assert.match(now.why, /`motion check` hasn't run/); });

test('a fault stops it, a builder cannot wave it through, and the critic can, by name and with a reason, out loud', t => {
  const project = site(t), stutter = fault('stutters', '/', 'On an ordinary phone this page stutters: 14% of frames are late.'), id = idOf(stutter); ran(project, { motion: [stutter] });
  let now = asked(project); assert.equal(now.ok, false); assert.match(now.why, /stutters/); assert.match(now.why, new RegExp(id));
  for (const bad of [{ by: 'the builder' }, { by: '' }, { by: undefined }, { by: 'Coordinator' }]) { answer(project, { ...bad, answers: [{ id, verdict: 'false alarm', why: 'The computer was busy compiling something else.' }] }); assert.equal(asked(project).ok, false, JSON.stringify(bad)); }
  for (const bad of [{ why: '' }, { why: 'fine' }, { why: undefined }, { verdict: 'fine' }, { id: 'nope' }]) { answer(project, { answers: [{ id, verdict: 'false alarm', why: 'The computer was busy compiling something else.', ...bad }] }); assert.equal(asked(project).ok, false, JSON.stringify(bad)); }
  answer(project, { answers: [{ id, verdict: 'false alarm', why: 'The computer was busy compiling something else.' }] }); now = asked(project); assert.equal(now.ok, true, now.why); assert.match(now.tell, /stutters.*Final-site critic.*false alarm.*busy compiling/s);
});
test('what it could not tell never stops it by itself, and each has to be answered by the critic', t => {
  const project = site(t), a = ask('half-drawn', '/', 'Someone who stops here sees a drawing left part done (path, 40% done here), on a phone, 812 pixels down.'), b = ask('empty-column', '/about/', 'The other column is nearly empty.'); ran(project, { motion: [a, b] });
  let now = asked(project); assert.equal(now.ok, false); assert.match(now.why, /critic hasn't answered 2/); assert.match(now.why, new RegExp(`${idOf(a)}.*${idOf(b)}`, 's'));
  answer(project, { answers: [{ id: idOf(a), verdict: 'fine', why: 'It is the tide line, and half in is where the tide is.' }] }); now = asked(project); assert.match(now.why, /hasn't answered 1/); assert.doesNotMatch(now.why, new RegExp(idOf(a)));
  answer(project, { answers: [{ id: idOf(a), verdict: 'fine', why: 'It is the tide line, and half in is where the tide is.' }, { id: idOf(b), verdict: 'fault', why: 'There is nothing to read for a whole screen.' }] }); now = asked(project); assert.equal(now.ok, false); assert.match(now.why, /critic calls this a fault/i);
  answer(project, { answers: [a, b].map(item => ({ id: idOf(item), verdict: 'fine', why: 'The space is the design here.' })) }); assert.equal(asked(project).ok, true);
});
test('`look` stops asking a question exactly when the hand-over does, whoever answered it', t => {
  const why = 'The second one is the price list.', twice = ask('list-twice', '/', 'The same list is on this page twice.'), id = idOf(twice), looks = n => ({ looks: Array.from({ length: n }, () => ({ by: 'Final-site critic', pages: {}, serious: [], fixed: [] })) });
  for (const [name, critic, build, count, settled] of [
    ['nobody', null, null, 0, false], ['the critic, fine', { verdict: 'fine' }, null, 1, true], ['the critic, a fault', { verdict: 'fault' }, null, 1, false],
    ['the builder, signing as the critic', { by: 'the builder', verdict: 'fine' }, null, 1, false], ['nobody by name', { by: '', verdict: 'fine' }, null, 1, false], ['no reason', { verdict: 'fine', why: 'ok' }, null, 1, false],
    ['the build, before the two looks are done', null, 'fine', 1, false], ['the build, after them', null, 'fine', 2, true], ['the build, over a fault the critic found', { verdict: 'fault' }, 'fine', 2, false], ['the build, once it repaired one', { verdict: 'fault' }, 'fixed', 2, true],
  ]) {
    const project = site(t); ran(project, { look: [twice] }); write(project, '.palate/critique/looks.json', looks(count));
    if (critic) { const { by = 'Final-site critic', ...said } = critic; answer(project, { by, answers: [{ id, why, ...said }] }); } if (build) write(project, '.palate/critique/after.json', { answers: [{ id, verdict: build, why }] });
    assert.equal(calledFine(project).has(id), settled, name); const now = asked(project); assert.equal(now.ok, settled, `${name}: ${now.why}`);
  }
});
test('the same thing keeps its number when the page moves a little, and a different one gets its own', () => {
  const at = (says, code = 'cut-words', pages = ['/']) => idOf({ code, pages, says }); assert.equal(at('Words are cut off: "Fees", on a phone, 556 pixels down.'), at('Words are cut off: "Fees", on a phone, 1204 pixels down, and 3 more like it.'));
  assert.notEqual(at('Words are cut off: "Fees", on a phone, 556 pixels down.'), at('Words are cut off: "Teeth", on a phone, 556 pixels down.')); assert.notEqual(at('x y'), at('x y', 'covered-words')); assert.notEqual(at('x y'), at('x y', 'cut-words', ['/about/']));
});
test('a failed accessibility rule has no way round, whoever says so', t => {
  const project = site(t), faint = fault('color-contrast', '/', '"Corrie" is 1.25 to 1.', { rule: true }); ran(project, { look: [faint] });
  answer(project, { answers: [{ id: idOf(faint), verdict: 'false alarm', why: 'It is only there for looks.' }] }); const now = asked(project); assert.equal(now.ok, false); assert.match(now.why, /Corrie/); assert.match(now.why, /accessibility rules/i);
  const small = fault('look', '/', 'One piece of text is under 14 pixels: "Photo by Ines".'); ran(project, { look: [small] }); assert.equal(asked(project).ok, false); answer(project, { answers: [{ id: idOf(small), verdict: 'false alarm', why: 'It is lettering inside a photograph.' }] }); assert.equal(asked(project).ok, true);
});
test('words nobody could judge do not stop it, and the critic answers for them', t => {
  const project = site(t), odd = { ...ask('unjudged-words', '/', 'It couldn\'t judge how clearly "Mirrors" stands out from what\'s behind it.') }; ran(project, { look: [odd] }); assert.match(asked(project).why, /hasn't answered 1 thing `look` couldn't tell/);
  answer(project, { answers: [{ id: idOf(odd), verdict: 'fine', why: 'It is black on pale the whole way across.' }] }); assert.equal(asked(project).ok, true);
});
test('the critic says what it thinks of a part that stays put, and a site without one owes nothing', t => {
  const project = site(t), scene = { page: '/', name: 'the tide coming in', screens: { computer: 5.5, phone: 2.7 }, path: '.palate/look/home-scene-1.png' }, seen = scenes => { keepRecord(project, 'look', buildFingerprint(project), { found: [], menu: null, scenes }); keepRecord(project, 'motion', buildFingerprint(project), { found: [] }); };
  seen([scene]); assert.match(asked(project).why, /what it thinks of the part that stays put.*the tide coming in.*5\.5 screens on a computer and 2\.7 screens on a phone/s); answer(project, { scenes: 'long' }); assert.equal(asked(project).ok, false);
  answer(project, { scenes: 'Too long by half on a computer: stops three to six add one word each.' }); assert.equal(asked(project).ok, true); seen([]); fs.rmSync(path.join(project, '.palate/critique'), { recursive: true }); assert.equal(asked(project).ok, true);
});
test('the open phone menu has been seen by the critic, who says how it looks, and a site without one owes nothing', t => {
  const project = site(t); ran(project, { menu: { page: '/', path: '.palate/look/menu.png' } }); assert.match(asked(project).why, /how the open phone menu looks/);
  answer(project, { menu: 'ok' }); assert.equal(asked(project).ok, false); answer(project, { menu: 'It fills the screen, and the links are large and sit by the thumb.' }); assert.equal(asked(project).ok, true); ran(project, { menu: 'There is no phone menu to see.' }); fs.rmSync(path.join(project, '.palate/critique'), { recursive: true }); assert.equal(asked(project).ok, true);
});

/** A live site: verified once with these findings on it. Each check on the record is a copy, sealed by its sum. */
const live = (project, more = {}) => { const { checks } = handover(project, { verification: [], stage: 'building' }, buildFingerprint(project)); return { stage: 'released', release: { production: true, at: new Date().toISOString(), verificationId: 'v1', buildFingerprint: buildFingerprint(project) }, verification: [{ id: 'v1', result: 'passed', buildFingerprint: buildFingerprint(project), required: [], checks }], ...more }; };
test('on a live site an old page\'s faults are told and only what changed stops it', t => {
  const project = site(t), old = fault('covered-words', '/about/', 'Words sit underneath something: "Since 1990".'), odd = ask('half-drawn', '/', 'A drawing left part done (path).'); ran(project, { motion: [old, odd] }); const state = live(project);
  write(project, 'dist/new/index.html', page('New')); ran(project, { motion: [old, odd] }); let now = asked(project, state); assert.equal(now.ok, true, now.why); assert.match(now.tell, /already on the site.*Since 1990/s);
  // Found for the first time, on a page nobody touched: the check has learned something, and the edit hasn't done it.
  const learned = fault('late-opening', '/about/', 'The main thing takes 3.1 seconds.'); ran(project, { motion: [old, odd, learned] }); assert.equal(asked(project, state).ok, true);
  for (const [name, mine] of [['a fault on the new page', { motion: [old, odd, fault('cut-words', '/new/', 'Words are cut off: "New".')] }], ['a question about the new page', { motion: [old, odd, ask('empty-column', '/new/', 'Nearly empty.')] }], ['a rule broken on the new page', { motion: [old, odd], look: [fault('color-contrast', '/new/', '"New" is 1.3 to 1.', { rule: true })] }]]) { ran(project, mine); now = asked(project, state); assert.equal(now.ok, false, name); assert.doesNotMatch(now.why, /Since 1990/, name); }
});
test('a page they changed answers for itself, and one with only a new file name for its styles has not changed', t => {
  const project = site(t); ran(project); const state = live(project), fresh = fault('cut-words', '/about/', 'Words are cut off: "About".');
  fs.renameSync(path.join(project, 'dist/_astro/site.AbCd1234.css'), path.join(project, 'dist/_astro/site.Zz998877.css')); for (const [at, words] of [['/', 'Home'], ['/about/', 'About']]) write(project, `dist${at}index.html`, page(words).replace('AbCd1234', 'Zz998877')); ran(project, { motion: [fresh] }); assert.equal(asked(project, state).ok, true, asked(project, state).why);
  write(project, 'dist/_astro/site.Zz998877.css', 'body{color:#222}h1{white-space:nowrap}'); ran(project, { motion: [fresh] }); assert.equal(asked(project, state).ok, false, 'the styles it uses did change');
  write(project, 'dist/_astro/site.Zz998877.css', 'body{color:#222}'); write(project, 'dist/about/index.html', page('About us now').replace('AbCd1234', 'Zz998877')); ran(project, { motion: [fresh] }); assert.equal(asked(project, state).ok, false);
});
test('a changed or missing record of what was there excuses nothing', t => {
  const project = site(t), old = fault('covered-words', '/about/', 'Words sit underneath something: "Since 1990".'); ran(project, { motion: [old] }); const state = live(project), kept = state.verification[0].checks.find(check => check.scope === 'motion').path;
  write(project, 'dist/new/index.html', page('New')); ran(project, { motion: [old] }); assert.equal(asked(project, state).ok, true); fs.appendFileSync(path.join(project, kept), ' '); assert.equal(asked(project, state).ok, false);
});
test('a site that was live before any of this was recorded answers for the pages edited since', t => {
  const project = site(t), about = fault('covered-words', '/about/', 'Words sit underneath something: "Since 1990".'), fresh = fault('cut-words', '/new/', 'Words are cut off: "New".'), then = new Date(Date.now() - 864e5 * 30), state = { stage: 'released', release: { production: true, at: new Date(Date.now() - 864e5).toISOString() }, verification: [] };
  write(project, 'dist/new/index.html', page('New')); write(project, 'src/pages/index.astro', 'x'); write(project, 'src/pages/about.astro', 'x'); for (const name of ['index.astro', 'about.astro']) fs.utimesSync(path.join(project, 'src/pages', name), then, then); write(project, 'src/pages/new/index.astro', 'x');
  ran(project, { motion: [about] }); assert.equal(asked(project, state).ok, true); ran(project, { motion: [about, fresh] }); const now = asked(project, state); assert.equal(now.ok, false); assert.doesNotMatch(now.why, /Since 1990/);
  // Copied to another computer, every file looks new, and nothing says which was edited. Nobody is trapped by that.
  for (const name of ['index.astro', 'about.astro']) fs.utimesSync(path.join(project, 'src/pages', name), new Date(), new Date()); const moved = asked(project, state); assert.equal(moved.ok, true); assert.match(moved.tell, /couldn't tell which pages were edited/);
});
test('a site that has passed and isn\'t online yet has nothing to excuse, nor has one put up only as a preview', t => {
  const project = site(t), old = fault('covered-words', '/about/', 'Words sit underneath something: "Since 1990".'); ran(project, { motion: [old] }); const { checks } = handover(project, { verification: [], stage: 'building' }, buildFingerprint(project));
  const verification = [{ id: 'v0', result: 'passed', buildFingerprint: buildFingerprint(project), required: [], checks }]; for (const state of [{ stage: 'verified' }, { stage: 'verified', release: { production: false, verificationId: 'v0' } }, { stage: 'verified', release: { production: true, waitingFor: 'the domain', verificationId: 'v0' } }]) assert.equal(asked(project, { ...state, verification }).ok, false, JSON.stringify(state));
  assert.equal(asked(project, { stage: 'verified', online: { yes: true, at: new Date().toISOString() }, verification }).ok, true, 'the owner says it is online');
});
