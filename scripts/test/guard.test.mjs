// The rule for anything that could stop somebody: certain and serious stops, not certain is said, every stop
// but a private key has a way past, and nothing hangs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { couldnt, decide, reasonGiven, within } from '../live/guard.mjs';
import { execute } from '../live/cli.mjs';
import { keep } from '../live/drift/keep.mjs';
import { WORDS } from '../live/audit/words.mjs';
import { findBrowser } from '../live/motion/browser.mjs';
import { readState } from '../live/project.mjs';
import { finished, room, read, write } from './lib/keep-site.mjs';
import { HEALTHY } from './lib/healthy-sites.mjs';

const pack = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
test('the rule itself', async () => {
  assert.deepEqual(decide({}), { go: true, past: false, tell: [] });
  assert.deepEqual(decide({ unsure: ['a'] }), { go: true, past: false, tell: ['a'] }, 'not certain never stops');
  assert.deepEqual(decide({ stops: ['a'], unsure: ['b'] }), { go: false, past: true, tell: [] });
  const past = decide({ stops: ['The form is dead.'], unsure: ['b'], reason: 'We take calls only' }); assert.equal(past.go, true); assert.match(past.tell[0], /as you asked \("We take calls only"\).*The form is dead\./); assert.equal(past.tell[1], 'b');
  assert.deepEqual(decide({ locked: true, reason: 'Do it anyway please' }), { go: false, past: false, tell: [] });
  assert.equal(reasonGiven('yes'), ''); assert.equal(reasonGiven(' they only take calls '), 'they only take calls'); assert.match(couldnt('the form', 'Send one.'), /^I couldn't check the form\. Send one\.$/);
  assert.equal(await within(1000, async () => 'done', () => 'late'), 'done'); assert.equal(await within(30, () => new Promise(() => {}), () => 'late'), 'late'); let over; await within(1000, async is => { over = is; }, () => 'late'); assert.equal(over(), false); await within(30, is => { over = is; return new Promise(() => {}); }, () => 'late'); assert.equal(over(), true, 'a check can tell it was given up on'); await assert.rejects(within(1000, async () => { throw new Error('x'); }, () => 'late'), /x/);
});
test('only a private key is beyond an exception', () => {
  // The rest of these say that nothing was read, or that an exception itself is wrong.
  const beyond = Object.keys(WORDS).filter(code => WORDS[code].locked); assert.deepEqual(beyond.sort(), ['exception_expired', 'exception_invalid', 'exception_refused', 'no_build', 'no_pages', 'secret_published']);
});

const AT = 'https://wattlestreet.example', shell = (title, body, head = '') => `<!doctype html><html lang="en-AU"><head><title>${title} | Wattle Street</title><meta name="viewport" content="width=device-width"><meta name="description" content="About ${title}."><meta property="og:image" content="${AT}/img/share.png">${head}</head><body><nav><a href="/">Home</a>${'LINKS'}</nav><main data-motion="arrive"><h1>${title}</h1>${body}</main></body></html>`;
const put = (project, pages, extra = {}) => { fs.rmSync(path.join(project, 'dist'), { recursive: true, force: true }); const links = Object.keys(pages).filter(route => route !== '/').map(route => `<a href="${route}">${route.replaceAll('/', '') || 'Home'}</a>`).join(''); for (const [route, body] of Object.entries(pages)) write(project, `dist${route}index.html`, shell(route === '/' ? 'Chairs' : route.replaceAll('/', ''), body, `<link rel="canonical" href="${AT}${route}">`).replace('LINKS', links)); write(project, 'dist/robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${AT}/sitemap-index.xml\n`); write(project, 'dist/img/share.png', 'x'); for (const [name, text] of Object.entries(extra)) write(project, name, text); return null; };
/** Made with a copy that had no audit, live, and published before. */
async function older(t, state = {}) {
  const project = await finished(room(t)), at = path.join(project, '.palate/runtime/digest.json'), digest = JSON.parse(fs.readFileSync(at, 'utf8')), { sha256, stable } = await import('../live/project.mjs');
  for (const name of ['live/audit', 'live/drift']) fs.rmSync(path.join(project, '.palate/runtime', name), { recursive: true }); for (const name of ['src/launch', 'vercel.json', 'public/_headers']) fs.rmSync(path.join(project, name), { recursive: true, force: true });
  digest.files = digest.files.filter(item => !/^live\/(?:audit|drift)\//.test(item.path)); fs.writeFileSync(at, JSON.stringify(digest));
  const file = path.join(project, 'palate.project.json'), had = JSON.parse(fs.readFileSync(file, 'utf8')); fs.writeFileSync(file, JSON.stringify({ ...had, runtime: { ...had.runtime, digest: sha256(stable(digest.files)) }, stage: 'released', release: { url: `${AT}/`, host: 'vercel', production: true, at: new Date(Date.now() - 864e5).toISOString() }, ...state })); return project;
}
const HOME = '<p>Chairs mended by hand.</p>', DEAD = '<form><label>Email <input type="email" name="email"></label><button>Send</button></form>';
const go = (project, pages, extra, options = {}) => { put(project, pages, extra); return keep(project, 'publish', { build: async () => put(project, pages, extra), look: async () => ({ faults: [] }), ...options }); };
const settle = async (project, pages, extra) => { for (let i = 0; i < 5; i++) { const answer = await go(project, pages, extra); if (answer.ok && !answer.live) return answer; } assert.fail('never settled'); };

// Without a browser nobody presses a form, so a site with one isn't tried, and that's said. The rest need no pressing.
const pressed = pages => (findBrowser() || !Object.values(pages).join('').includes('<form') ? false : 'no Chrome, Edge or Brave on this computer, so its form was not pressed');
for (const [name, { pages, files }] of Object.entries(HEALTHY)) test(`an old site goes out with nothing said: ${name}`, { skip: pressed(pages) }, async t => {
  const project = await older(t, { release: { url: `${AT}/`, host: files?.['netlify.toml'] ? 'netlify' : 'vercel', production: true, at: new Date(Date.now() - 864e5).toISOString() } });
  let said = ''; for (let i = 0; i < 4; i++) { const answer = await go(project, { '/': HOME, ...pages }, files || {}); assert.equal(answer.ok, true, answer.do); said += answer.live || ''; if (!answer.live) break; }
  assert.doesNotMatch(said, /couldn't (?:check|press|try)|ran out of time|Enquiries aren't|looks like|private key|nowhere to send/, said);
});
test('a stop says how the owner can go ahead, keeps their reason, and lasts until the site changes', async t => {
  const project = await older(t); await settle(project, { '/': HOME }); const pages = { '/': HOME, '/ask/': DEAD };
  const no = await go(project, pages); assert.equal(no.ok, false); assert.match(no.do, /nowhere to send/); assert.match(no.do, /theirs to choose/); assert.match(no.do, /--anyway/);
  assert.equal((await go(project, pages, {}, { anyway: 'yes' })).ok, false, 'a yes is not a reason');
  const yes = await go(project, pages, {}, { anyway: 'They only take phone calls for now' }); assert.equal(yes.ok, true, yes.do); assert.match(yes.live, /as you asked \("They only take phone calls for now"\)/); assert.match(yes.live, /nowhere to send/);
  assert.match(read(project, '.palate/keep/anyway.json'), /They only take phone calls for now/); const again = await go(project, pages); assert.equal(again.ok, true, 'the real command that follows goes through');
  write(project, 'src/changed.txt', 'x'); assert.equal((await go(project, pages)).ok, false, 'and a change asks again');
});
test('nobody can choose past a private key', async t => {
  const project = await older(t), key = ['shp', 'at_', '9f3a71c04be85d26'.repeat(2)].join(''); await settle(project, { '/': HOME });
  const answer = await go(project, { '/': HOME }, { 'dist/app.js': `k="${key}"` }, { anyway: 'The owner says it is fine' }); assert.equal(answer.ok, false); assert.doesNotMatch(answer.do, /--anyway/); assert.ok(!JSON.stringify(answer).includes('9f3a71c04be85d26'));
  const file = await go(project, { '/': HOME }, { 'dist/.env': 'COLOUR=blue\n' }); assert.equal(file.ok, false); assert.match(file.do, /--anyway/, 'a settings file with no key in it is theirs to choose');
});
test("what couldn't be checked never stops it, and the person hears", async t => {
  const project = await older(t); await settle(project, { '/': HOME });
  put(project, { '/': HOME }); write(project, 'src/pages/about/index.astro', `${read(project, 'src/pages/about/index.astro')}\n<!-- later -->`);
  const answer = await keep(project, 'publish', { build: async () => "Couldn't build: the site's packages are not installed.", look: async () => ({ faults: [] }) }); assert.equal(answer.ok, true, answer.do); assert.match(answer.live, /^I couldn't check/);
  const broken = await keep(project, 'publish', { build: async () => 'The site did not build: Unexpected token', look: async () => ({ faults: [] }) }); assert.equal(broken.ok, false, 'a build that fails is certain'); assert.match(broken.do, /--anyway/);
});
test('a look-over that never ends is given up on, said, and leaves the finished copy where it was', async t => {
  const project = await older(t); await settle(project, { '/': HOME }); write(project, 'src/later.txt', 'x'); put(project, { '/': HOME }); write(project, 'dist/mark.txt', 'verified');
  const aside = () => { fs.renameSync(path.join(project, 'dist'), path.join(project, '.palate/keep/dist')); return new Promise(() => {}); }, began = Date.now();
  const answer = await keep(project, 'publish', { build: async () => null, look: async () => ({ faults: [] }), inspect: aside, limit: 1500 });
  assert.ok(Date.now() - began < 20000); assert.equal(answer.ok, true, answer.do); assert.match(answer.live, /^I couldn't check this site before it went live, because it took too long\. /); assert.equal(read(project, 'dist/mark.txt'), 'verified'); assert.equal(answer.gaveUp, true);
});
test('the forms are given less time than publishing has', async t => {
  const project = await older(t); await settle(project, { '/': HOME }); let given; const began = Date.now(); await go(project, { '/': HOME }, {}, { limit: 60_000, inspect: async (_, { until }) => { given = until - began; return { stops: [], newer: [], tell: [] }; } });
  assert.ok(given > 30_000 && given < 55_000, `${given} ms`);
});
test('slow forms run out of time, and a fault already found is still named', { skip: findBrowser() ? false : 'no browser' }, async t => {
  const project = await older(t); await settle(project, { '/': HOME }); const slow = `${DEAD}<p role="status"></p><script>document.querySelector('form').onsubmit = event => { event.preventDefault(); const say = text => { document.querySelector('[role=status]').textContent = text; }; say('Sending...'); setTimeout(() => say('Still sending...'), 60000); }</script>`;
  const began = Date.now(), answer = await go(project, { '/': HOME, '/ask/': DEAD, '/one/': slow.replace('<form>', '<form id="a">'), '/two/': slow.replace('<form>', '<form id="b">'), '/six/': slow.replace('<form>', '<form id="c">') }, {}, { limit: 45_000 });
  assert.equal(answer.gaveUp, undefined); assert.ok(Date.now() - began < 45_000); assert.equal(answer.ok, false); assert.deepEqual(answer.stops.map(item => [item.code, item.page]), [['form_goes_nowhere', '/ask/']]); assert.match(answer.do, /nowhere to send/);
});
test('a look at a new page that never ends loses nothing already found', async t => {
  const project = await older(t); const had = { '/': HOME, '/chairs/': '<p>Seats rewoven.</p>', '/tables/': '<p>Tops relaid.</p>', '/stools/': '<p>Legs reset.</p>' }; put(project, had); await keep(project, 'start'); const tell = ['The form on /book/ needs a look.'];
  const answer = await go(project, { ...had, '/repairs/': '<p>Seats, legs and backs.</p>' }, {}, { limit: 4000, inspect: async () => ({ stops: [], newer: [], tell }), look: () => new Promise(() => {}) });
  assert.equal(answer.ok, true, answer.do); assert.match(answer.live, /The form on \/book\/ needs a look\./); assert.match(answer.context, /wasn't time to hold the new pages up/);
});
test('enquiries that reach nobody are said to the person, and stop nothing', async t => {
  const project = await older(t); await settle(project, { '/': HOME }); const answer = await go(project, { '/': HOME, '/ask/': DEAD.replace('<form>', '<form action="/api/ask" method="post">') });
  assert.equal(answer.ok, true, answer.do); assert.match(answer.live, /Enquiries aren't reaching anyone yet\. The form on \/ask\/ sends to \/api\/ask/);
});

test('a command that gave up on something ends by itself, soon after it answers', { skip: findBrowser() ? false : 'no browser' }, async t => {
  const project = await older(t); put(project, { '/': HOME, '/ask/': `${DEAD}<script>document.querySelector('form').onsubmit = event => { event.preventDefault(); while (true) {} }</script>` });
  const began = Date.now(), run = spawnSync(process.execPath, [path.join(pack, 'scripts/palate.mjs'), 'audit', '--project', project], { encoding: 'utf8', timeout: 90_000 });
  assert.equal(run.error, undefined, 'it had to be stopped'); assert.ok(Date.now() - began < 60_000, `${Date.now() - began} ms`); assert.match(run.stdout, /I couldn't check that the form on \/ask\/ reaches you, because it took too long/);
});
// ---- the publish hook
function hook(project, script) {
  const root = path.join(room({ after: fn => cleanups.push(fn) }), 'plugin'); for (const name of ['hooks', 'scripts/lib', 'scripts/live']) fs.cpSync(path.join(pack, name), path.join(root, name), { recursive: true }); fs.writeFileSync(path.join(root, 'package.json'), '{"type":"module"}'); if (script) fs.writeFileSync(path.join(root, 'scripts/palate.mjs'), script);
  const run = spawnSync(process.execPath, [path.join(root, 'hooks/palate-keep.mjs')], { input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'npm run deploy' }, cwd: project }), encoding: 'utf8' }); return run.stdout ? JSON.parse(run.stdout) : {};
}
const cleanups = []; test.after(() => { for (const fn of cleanups) fn(); });
test('a check that gives no answer lets the site out, says so to the person, and still looks for a key', async t => {
  const project = await older(t); put(project, { '/': HOME });
  const quiet = hook(project, 'process.exit(1)'); assert.equal(quiet.hookSpecificOutput?.permissionDecision, undefined); assert.match(quiet.systemMessage, /couldn't check/i); assert.match(quiet.systemMessage, /check/);
  write(project, 'dist/app.js', `k="${['shp', 'at_', '9f3a71c04be85d26'.repeat(2)].join('')}"`); const key = hook(project, 'process.exit(1)'); assert.equal(key.hookSpecificOutput.permissionDecision, 'deny'); assert.match(key.hookSpecificOutput.permissionDecisionReason, /private key/); assert.ok(!JSON.stringify(key).includes('9f3a71c04be85d26'));
});

// ---- a site from an older copy that nobody recorded as live
test('a live site from an older copy is asked about once, and is finished until somebody says otherwise', async t => {
  const project = await older(t, { stage: 'building', release: undefined, verification: [] }); put(project, { '/': HOME }); const status = () => execute({ command: 'status', project });
  let now = await status(); assert.equal(now.finished, true); assert.match(now.next, /already online/); assert.match(now.next, /online yes/);
  const first = await keep(project, 'start'); assert.match(first.say.join(' '), /can't tell whether it's already online\. Is it\?/); assert.doesNotMatch(first.say.join(' '), /isn't finished|no record|put it online/); assert.match(first.do, /online yes/);
  const second = await keep(project, 'start'); assert.doesNotMatch(second.say.join(' '), /Is it\?/, 'once');
  const check = await execute({ command: 'audit', project }); assert.match(check.output, /Nothing here stops this site going live|Site audit passed/);
  await execute({ command: 'online', action: 'no', project }); now = await status(); assert.equal(now.finished, false); assert.match(now.next, /live-build\.md/); assert.match((await keep(project, 'start')).say.join(' '), /isn't finished/);
  await execute({ command: 'online', action: 'yes', project }); now = await status(); assert.equal(now.finished, true); assert.match(now.next, /site-system\.md/); assert.doesNotMatch(now.next, /already online/); assert.equal(readState(project).online.yes, true);
  await assert.rejects(execute({ command: 'online', action: 'perhaps', project }), /yes or no/);
});
test('a new build nobody has verified is unfinished, and is not asked', async t => {
  const project = await finished(room(t)), file = path.join(project, 'palate.project.json'); fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), stage: 'selected' })); put(project, { '/': HOME });
  const now = await execute({ command: 'status', project }); assert.equal(now.finished, false); assert.match(now.next, /Unfinished.*live-build\.md/); assert.doesNotMatch((await keep(project, 'start')).say.join(' '), /Is it\?/);
});
test('the line after compaction points to a status that can say "finished"', async t => {
  const project = await older(t); const run = spawnSync(process.execPath, [path.join(pack, 'hooks/palate-sessionstart.mjs')], { input: JSON.stringify({ hook_event_name: 'SessionStart', source: 'compact', cwd: project }), encoding: 'utf8' });
  const line = run.stdout, command = /node "([^"]+palate\.mjs)" status --project "([^"]+)"/.exec(line); assert.ok(command, line);
  const answer = JSON.parse(spawnSync(process.execPath, [command[1], 'status', '--project', command[2]], { encoding: 'utf8' }).stdout); assert.equal(answer.finished, true);
});
test('a site that went out ungraded says so once to whoever comes back', async t => {
  const project = await older(t, { release: { url: `${AT}/`, host: 'vercel', production: true, ungraded: 'The library was unreachable.', at: new Date().toISOString() } }); put(project, { '/': HOME });
  assert.match((await keep(project, 'start')).say.join(' '), /wasn't graded.*Want me to/); assert.doesNotMatch((await keep(project, 'start')).say.join(' '), /graded/);
});
