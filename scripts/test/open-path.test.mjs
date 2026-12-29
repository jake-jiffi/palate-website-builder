// From "not open yet" to "you're open", with a stand-in host and a stand-in inbox. The site, its form and
// the file that answers it are the real ones, in a real browser. Nothing leaves this computer.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execute } from '../live/cli.mjs';
import { findBrowser } from '../live/motion/browser.mjs';
import { standInHost, standInInbox } from './lib/stand-in-host.mjs';
import { finished, build, link, read, write, edit } from './lib/keep-site.mjs';

const INBOX = 'nell@wattlestreet.example', root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'palate-open-')); let turn = 0, project, inbox, host;
const run = (command, action, input) => { const args = { command, action, project }; if (input) { args.input = path.join(root, `in-${turn++}.json`); fs.writeFileSync(args.input, JSON.stringify(input)); } return execute(args); };
const UP = 'https://wattle.vercel.app', LIVE = 'https://wattlestreet.example', wordIn = mail => /The words are ([A-Z]+ [A-Z]+)\./.exec(mail.text)[1];
/** Publishes to a stand-in on this computer, which the test opens in place of the live address. */
const publish = async (env = {}, at = project) => { await host?.close(); host = await standInHost(at, { env }); process.env.PALATE_STAND_IN = host.origin; }, KEY = { RESEND_API_KEY: 're_stand_in' };
const state = change => { const file = path.join(project, 'palate.project.json'); fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), ...change })); };
test.before(async () => {
  project = await finished(root); edit(project, 'src/site.ts', "state: ''", "state: 'NSW'"); edit(project, 'src/pages/index.astro', 'import Enquire', "import Enquiry from '../launch/Enquiry.astro';\nimport Enquire");
  edit(project, 'src/pages/index.astro', '</main>', '<Enquiry class="ask"><label>Your name <input name="name" autocomplete="name" required /></label><label>Email <input type="email" name="email" autocomplete="email" required /></label><label>What needs doing? <textarea name="message" required></textarea></label><button class="button">Send it</button></Enquiry></main>');
  link(project); build(project); inbox = standInInbox(INBOX); process.env.PALATE_STAND_IN = '1';
});
test.after(async () => { await host?.close(); inbox?.restore(); delete process.env.PALATE_STAND_IN; fs.rmSync(root, { recursive: true, force: true }); });

test('a new site says enquiries reach nobody, and what to do first', async () => {
  const told = await run('open'); assert.equal(told.open, false); assert.match(told.say.join(' '), /Not open yet\. Four things are left.*Enquiries aren't reaching anyone yet\..*Next: put it online\./);
  assert.match(read(project, 'GUIDE.md'), /Enquiries aren't reaching anyone yet/); assert.match(read(project, 'GUIDE.html'), /Not open yet/); assert.equal(read(project, 'CLAUDE.md'), '@GUIDE.md\n');
  assert.equal(JSON.stringify(told).includes('undefined'), false);
});
test('everything only the owner knows is asked once, together, and what they already said is not asked again', async () => {
  const told = await run('open'); assert.deepEqual(told.questions, ['What was the address of your old site? Its old links can be kept working.', 'Which inbox should enquiries go to?']); assert.match(told.do, /^Ask everything in "questions" in one message/); assert.equal('asked' in told, false);
  const file = path.join(project, 'palate.project.json'), before = read(project, 'palate.project.json'), known = JSON.parse(before); known.profile.integrations = [{ enquiries: 'emailed to nell@wattlestreet.example' }]; fs.writeFileSync(file, JSON.stringify(known)); assert.equal((await run('open')).questions[1], 'Should enquiries go to nell@wattlestreet.example?'); fs.writeFileSync(file, before);
  // Told one inbox, then another: the owner is asked about the one that's right now, and never about something that's settled.
  const { standing } = await import('../live/open/state.mjs'), save = async input => { const at = path.join(root, `in-${turn++}.json`); fs.writeFileSync(at, JSON.stringify(input)); return execute({ command: 'source', project, input: at, expect: String(JSON.parse(read(project, 'palate.project.json')).revision), op: `save-${turn}` }); };
  await save({ integrations: ['Enquiries: old@wattlestreet.example'], unresolved: ['Who answers the phone?'] }); assert.ok((await standing(project)).asked.includes('Who answers the phone?'));
  await save({ change: [{ in: 'integrations', from: 'Enquiries: old@wattlestreet.example', to: 'Enquiries: nell@wattlestreet.example' }, { in: 'unresolved', from: 'Who answers the phone?' }] }); assert.equal((await run('open')).questions[1], 'Should enquiries go to nell@wattlestreet.example?'); assert.ok(!(await standing(project)).asked.includes('Who answers the phone?'));
  await save({ facts: ['Write to sam@wattlestreet.example'] }); assert.equal((await run('open')).questions[1], 'Which inbox should enquiries go to: sam@wattlestreet.example, nell@wattlestreet.example, or another one?', 'never just the first');
  await save({ facts: ['Dan: dan@wattlestreet.example', 'Kim: kim@wattlestreet.example', 'Lou: lou@wattlestreet.example'] }); assert.match((await run('open')).questions[1], /: nell@\S+, sam@\S+, dan@\S+, kim@\S+, or another one\?$/, 'four at most, and the one said to be for enquiries is always there'); fs.writeFileSync(file, before);
  const old = await run('old-site', undefined, { none: 'a single page on Facebook' }); assert.equal(old.ok, true); assert.deepEqual((await run('open')).questions, ['Which inbox should enquiries go to?']); assert.match((await run('open')).say[0], /Three things are left/);
});
test('no test leaves before the owner says yes, or before there is a live site', async () => {
  await assert.rejects(run('open', 'test', {}), /Ask the owner first/); assert.match((await run('open', 'test', { agreed: 'yes' })).say[0], /isn't online yet/); assert.equal(inbox.length, 0);
  delete process.env.PALATE_STAND_IN; await assert.rejects(run('open', 'test', { agreed: 'yes', url: 'http://127.0.0.1:9' }), /only opens on this computer/); process.env.PALATE_STAND_IN = '1';
});
test('a form with no key behind it is never called proven', { skip: !findBrowser() && 'no browser on this computer' }, async () => {
  await assert.rejects(run('open', 'inbox', { to: 'nell' }), /isn't an email address/); await run('open', 'inbox', { to: INBOX });
  await publish(); state({ release: { url: UP, host: 'vercel', production: true, waitingFor: LIVE, at: new Date().toISOString() } });
  const none = await run('open', 'test', { agreed: 'yes, go on' }); assert.equal(none.ok, false); assert.match(none.say.join(' '), /Enquiries aren't reaching anyone yet\..*isn't connected to an inbox yet/); assert.match(none.next, /the key/); assert.equal(inbox.length, 0);
});
test('the test goes through the live form, and only the word in the email proves it', { skip: !findBrowser() && 'no browser on this computer' }, async () => {
  await publish(KEY); const typed = 'src/pages/typed.astro', line = "This form isn't connected yet, so we won't see your message."; write(project, typed, `<main><h1>Ask</h1><p>${line}</p></main>\n`);
  const sent = await run('open', 'test', { agreed: 'yes, go on' }); assert.equal(sent.ok, true, JSON.stringify(sent));
  // It went, so a line somebody typed saying the form isn't connected is put to them there and then, and not changed.
  assert.deepEqual(sent.ask.map(one => [one.file, one.says]), [[typed, line]]); assert.match(sent.say[0], /I've sent a test/); assert.match(sent.say.join(' '), /isn't connected yet, so we won't see your message\." would come out/); assert.match(read(project, typed), /isn't connected/); fs.rmSync(path.join(project, typed));
 assert.equal(inbox.length, 1); assert.deepEqual(inbox[0].to, [INBOX]);
  const word = wordIn(inbox[0]); assert.equal(JSON.stringify(sent).includes(word) || read(project, '.palate/open.json').includes(word), false, 'whoever ran it can\'t read the word');
  assert.equal((await run('open')).open, false); assert.match(read(project, 'GUIDE.md'), /Read out the two words in it/);
  assert.equal((await run('open', 'arrived', { word: 'yes' })).ok, false); assert.match((await run('open', 'arrived', { arrived: false })).say[0], /Enquiries aren't reaching anyone yet/);
  await assert.rejects(run('open', 'arrived', {}), /Give the two words/);
  await run('open', 'test', { agreed: 'yes, try again' }); const again = wordIn(inbox.at(-1)), done = await run('open', 'arrived', { word: ` ${again.toLowerCase()} ` }); assert.equal(done.ok, true); assert.match(done.say.join(' '), /A test enquiry reached you at nell@.*Next: use your own web address/);
});
test('with the address connected, one more test comes through it, and then you\'re open', { skip: !findBrowser() && 'no browser on this computer' }, async () => {
  state({ stage: 'released', release: { url: `${LIVE}/`, host: 'vercel', production: true, at: new Date().toISOString() } });
  // The last test came in by the host's address. Customers come in by this one.
  const asks = await run('open'); assert.equal(asks.open, false); assert.match(asks.say.join(' '), /The last test was at wattle\.vercel\.app, and your site is at wattlestreet\.example now, so it needs one more test.*See one more enquiry arrive|Next: see one more enquiry arrive/); assert.doesNotMatch(read(project, 'GUIDE.html'), /You’re open/);
  await run('open', 'test', { agreed: 'yes, once more' }); const last = await run('open', 'arrived', { word: wordIn(inbox.at(-1)) }); assert.match(last.say.join(' '), /A test enquiry reached you.*You're open\./);
  const told = await run('open'); assert.equal(told.open, true); assert.match(told.say[0], /You're open\. Wattle Street Upholstery is at wattlestreet\.example\. A test enquiry reached you on /); assert.match(told.say.join(' '), /An enquiry reached nell@/);
  assert.doesNotMatch(read(project, 'GUIDE.md'), /Enquiries aren't reaching/); await assert.rejects(run('open', 'done', { step: 'google' }), /owner's words/); await assert.rejects(run('open', 'done', { step: 'inbox', said: 'done' }), /proven by the site itself/);
  await run('open', 'done', { step: 'google', said: 'all done' }); assert.match(read(project, 'GUIDE.md'), /You told Google on/);
  // A new inbox has proven nothing.
  await run('open', 'inbox', { to: 'arlo@wattlestreet.example' }); assert.equal((await run('open')).open, false); assert.match(read(project, 'GUIDE.md'), /The inbox has changed since the last test, so it needs one more test/);
});
test('a preview proves nothing about the live site, and neither does a form that has changed', { skip: !findBrowser() && 'no browser on this computer' }, async () => {
  const fresh = await finished(fs.mkdtempSync(path.join(root, 'p-'))), was = project; try {
    fs.cpSync(was, fresh, { recursive: true, force: true, verbatimSymlinks: true }); project = fresh; await run('open', 'inbox', { to: INBOX }); fs.rmSync(path.join(project, '.palate/open.json'), { force: true });
    // Proven on a preview with the key. Then released to a live site without it.
    await publish(KEY, fresh); state({ release: { url: 'https://wattle-git-draft.vercel.app', host: 'vercel', production: false, at: new Date().toISOString() } }); await run('open', 'test', { agreed: 'yes' }); const seen = await run('open', 'arrived', { word: wordIn(inbox.at(-1)) }); assert.equal(seen.open, false); assert.doesNotMatch(seen.say.join(' '), /test enquiry reached you/);
    await publish({}, fresh); state({ stage: 'released', release: { url: `${LIVE}/`, host: 'vercel', production: true, at: new Date().toISOString() } }); const told = await run('open'); assert.equal(told.open, false); assert.match(told.say.join(' '), /through a preview and not your live site/); const none = await run('open', 'test', { agreed: 'yes' }); assert.equal(none.ok, false); assert.match(none.say.join(' '), /isn't connected to an inbox yet/);
    // Proven live, then the box for a phone or an email is taken out.
    await publish(KEY, fresh); await run('open', 'test', { agreed: 'yes' }); assert.match((await run('open', 'arrived', { word: wordIn(inbox.at(-1)) })).say.join(' '), /test enquiry reached you/); assert.equal((await run('open')).open, true);
    edit(project, 'src/pages/index.astro', '<label>Email <input type="email" name="email" autocomplete="email" required /></label>', ''); build(project); const after = await run('open'); assert.equal(after.open, false); assert.match(after.say.join(' '), /no box for an email address or a phone number, so it turns every message away/); assert.match((await execute({ command: 'audit', project })).output, /no box for an email address or a phone number/);
  } finally { project = was; }
});
test('a test is only called sent when the email service took it, however the page sends it', { skip: !findBrowser() && 'no browser on this computer' }, async () => {
  const kept = ['dist/index.html', 'enquiries.json', '.palate/open.json'].map(name => [name, read(project, name)]); write(project, 'enquiries.json', JSON.stringify({ to: INBOX, from: '' }));
  const was = read(project, 'dist/index.html'), boxes = '<label>Email <input type="email" name="email" required></label><label>Message <textarea name="message" required></textarea></label><button>Send</button>', form = '<form id="own" action="/api/enquiry" method="post">' + boxes + '</form>', page = body => was.replace(/<form [^]*?<\/form>/, body).replace(/<script type="module"[^]*?<\/script>/g, '');
  const own = extra => `${form}<script>document.querySelector('#own').addEventListener('submit', async event => { event.preventDefault(); const body = new FormData(event.target); ${extra}; const reply = await fetch('/api/enquiry', { method: 'POST', body }); event.target.replaceWith(reply.ok ? 'Thanks, your message was sent.' : 'Sorry.'); })</script>`;
  const attempt = async (body, env = KEY) => { write(project, 'dist/index.html', page(body)); fs.rmSync(path.join(project, '.palate/open.json'), { force: true }); inbox.empty(); await publish(env); const answer = await run('open', 'test', { agreed: 'yes' }); return { answer, said: answer.say.join(' '), left: inbox.length, waiting: fs.existsSync(path.join(project, '.palate/open.json')) && /"word":\s*"[^"]/.test(read(project, '.palate/open.json')) }; };
  try {
    state({ stage: 'released', release: { url: `${LIVE}/`, host: 'vercel', production: true, at: new Date().toISOString() } });
    // A sender of its own that never says how long it took: turned away, and no email leaves.
    const turned = await attempt(own('')); assert.equal(turned.left, 0); assert.equal(turned.answer.ok, false, turned.said); assert.doesNotMatch(turned.said, /I've sent|filled in and sent|should be (?:at|in)/); assert.match(turned.said, /One more press/); assert.equal(turned.waiting, false, 'there is no word to wait for');
    // The email service is down, and the page says nothing either way.
    inbox.down = 500; const log = console.error; console.error = () => {}; write(project, 'dist/index.html', page(own("body.set('_took', '9000')"))); fs.rmSync(path.join(project, '.palate/open.json'), { force: true }); await publish(KEY); const down = await run('open', 'test', { agreed: 'yes' }); console.error = log; assert.equal(down.ok, false, down.say.join(' ')); assert.match(down.say.join(' '), /wasn't sent/); inbox.empty();
    // The same sender, done properly.
    const right = await attempt(own("body.set('_took', '9000')")); assert.equal(right.left, 1); assert.equal(right.answer.ok, true, right.said); assert.match(right.said, /I've sent a test/); assert.equal(right.waiting, true);
    // No script at all: the page asks for one more press, and a person would give it.
    const plain = await attempt(form); assert.equal(plain.left, 1, plain.said); assert.match(plain.said, /I've sent a test/); const refused = await attempt(form, {}); assert.equal(refused.left, 0); assert.equal(refused.answer.ok, false); assert.match(refused.said, /isn't connected to an inbox yet/);
  } finally { for (const [name, text] of kept) write(project, name, text); inbox.empty(); }
});
test('a form that sends by script alone is never read as no form at all, and coming back says nobody has checked', async () => {
  const { reaching } = await import('../live/open/enquiry.mjs'), page = read(project, 'dist/index.html'); write(project, 'dist/index.html', page.replace(/<form action="[^"]*" method="post"/, '<form')); const found = await reaching(project); write(project, 'dist/index.html', page);
  assert.deepEqual([found.answer, found.say, found.own], ['not proven', 'Nobody has checked that enquiries reach you.', false]);
  const status = await run('status'); assert.match(status.enquiries, /The inbox has changed since the last test/); const back = await execute({ command: 'keep', event: 'start', project }); assert.match(back.say.join(' '), /It's live at.*The inbox has changed since the last test/);
});
test('a CLAUDE.md somebody wrote is left alone', async () => { write(project, 'CLAUDE.md', 'mine'); await run('open', 'guide'); assert.equal(read(project, 'CLAUDE.md'), 'mine'); });
test('the owner\'s page can be read in any site\'s colours', async () => {
  const { colours } = await import('../live/open/guide.mjs'), { contrast, parseColour } = await import('../live/drift/values.mjs'), ratio = (a, b) => contrast(parseColour(a), parseColour(b));
  for (const design of [null, {}, { background: '#ffffff', text: '#888', accent: '#ffe600', onAccent: '#fff' }, { background: '#0b0b0c', text: '#eee', accent: '#111' }, { background: 'oklch(0.97 0.02 90)', text: '#222', accent: 'hsl(12 60% 45%)', onAccent: 'white' }, { background: '#f00', text: '#0f0', accent: '#f00' }, { background: 'nonsense', text: 'var(--x)', accent: 'rgba(0,0,0,.02)' }]) { const c = colours(design); assert.ok(ratio(c.ink, c.ground) >= 4.5, JSON.stringify([design, c])); assert.ok(ratio(c.onBand, c.band) >= 4.5, JSON.stringify([design, c])); }
});
