// What an old site said goes into the project's record through `source`, which keeps what isn't sent and stops when the
// same words hold another number. An old site often has two, and the owner says which is right.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execute } from '../live/cli.mjs';
import { emailsIn } from '../live/profile.mjs';
import { readState } from '../live/project.mjs';
import { oldSite } from '../live/open/old-site.mjs';
import { finished, mutate, room, read, write } from './lib/keep-site.mjs';
import { answering } from './lib/old-sites.mjs';

const OLD = 'https://harbourglass.example', page = (title, body, phone) => `<!doctype html><html lang="en-AU"><head><title>${title} | Harbour Glass</title><meta name="description" content="x"></head><body><header><nav><a href="/">Home</a><a href="/about">About</a><a href="/contact">Contact</a></nav></header><main>${body}</main><footer><p>Phone: ${phone}</p><p>hello@harbourglass.example</p><p><a href="https://www.tiktok.com/@harbour.glass">TikTok</a></p></footer></body></html>`;
const HOME = '<h1>Glass, cut to fit</h1><p>We cut and fit windows.</p>', ABOUT = '<h1>About us</h1><p>A small workshop by the water.</p>', REST = '<p>Fax: 02 5550 0177</p><p>For repairs, ring Jo on 0491 570 156.</p>';
const SITE = { '/': page('Home', HOME, '02 5550 0142'), '/about': page('About', ABOUT, '02 5550 0142'), '/contact': page('Contact', `<h1>Contact</h1><p>Phone: 02.5550.0199</p>${REST}`, '02 5550 0142') };
const values = list => list.map(one => (typeof one === 'string' ? one : one.value));
/** A project with a record of its own, and that old site read into it. */
async function collected(t, files = SITE) {
  const project = await finished(room(t)), { get } = answering({ origin: OLD, robots: '', files }), run = input => oldSite(project, input, { get, browser: false, pause: 0 }), done = await run({ url: OLD, owner: 'yes, it is mine' });
  return { project, run, done, given: () => JSON.parse(read(project, '.palate/old-site/source.json')), send: input => mutate(project, 'source', input), saved: () => readState(project).profile };
}
const copies = (said, how) => [...said.matchAll(new RegExp(`${how}: (\\{.*?\\})(?= If |$)`, 'g'))].map(([, copy]) => JSON.parse(copy));
async function refused(send, input) { let said = ''; await assert.rejects(send(input), error => { assert.equal(error.code, 'WHICH_IS_RIGHT', error.message); said = error.message; return true; }); return said; }

test('two phone numbers, a fax and somebody\'s own go in as what they are, and only the doubtful one waits for the owner', async t => {
  const { given, send, saved, done } = await collected(t), source = given(), phones = values(source.facts).filter(one => /^(?:Phone|Fax)/.test(one)).sort();
  assert.deepEqual(phones, ['Fax: 02 5550 0177', 'Phone (Jo): 0491 570 156', 'Phone: 02 5550 0142']); assert.ok(source.unresolved.some(one => /0142/.test(one) && /0199/.test(one)), 'both are in the question'); assert.equal(source.productKind, 'service', 'what the record already says it is'); assert.match(done.next, /"change"/);
  await send(source); assert.ok(values(saved().facts).includes('Phone: 02 5550 0142')); assert.deepEqual(emailsIn(saved()), ['hello@harbourglass.example'], 'a profile\'s address with an @ in it is no inbox');
});
test('the owner says it\'s the other number: `source` asks about that one alone, and the check doesn\'t miss the first', async t => {
  const { project, run, given, send, saved } = await collected(t); await send(given()); const theirs = { value: 'Phone: 02 5550 0199', source: 'Nell, in the chat', status: 'observed' };
  const said = await refused(send, { facts: [theirs] }); assert.match(said, /0142/); assert.doesNotMatch(said, /0177|0491/, 'a fax and Jo\'s own are no rivals'); const [, replaces] = copies(said, 'send this'), [question] = saved().unresolved;
  await send({ ...replaces, change: [...replaces.change, { in: 'unresolved', from: question }] }); const phones = values(saved().facts).filter(one => /^Phone:/.test(one)); assert.deepEqual(phones, ['Phone: 02 5550 0199']); assert.ok(!saved().unresolved.includes(question)); assert.ok(values(saved().facts).includes('Fax: 02 5550 0177'), 'what wasn\'t sent stays');
  fs.rmSync(path.join(project, 'dist'), { recursive: true, force: true }); for (const [name, body] of [['', HOME], ['about/', ABOUT], ['contact/', `<h1>Contact</h1>${REST}`]]) write(project, `dist/${name}index.html`, page('New', body, '02 5550 0199'));
  const done = await run({}); assert.deepEqual([done.lost, done.changed, done.added].map(list => list.filter(line => /5550|phone/i.test(line))), [[], [], []], JSON.stringify(done)); assert.ok(done.settled.some(line => /0142.*owner chose.*0199/.test(line)), done.settled.join('\n'));
  // Read again, it hands over only what's new. What was corrected or taken out since doesn't come back, and a settled question isn't asked twice.
  const [other] = saved().facts.filter(one => /^Fax/.test(one.value)); await send({ change: [{ in: 'facts', from: other }] });
  const again = await run({ url: OLD, owner: 'yes, it is mine', again: true }); assert.match(again.next, /only what's new since the last reading/); assert.deepEqual([given().facts, given().unresolved.filter(one => /number/.test(one)), again.ask.filter(one => /number/.test(one.question))], [[], [], []]); await run({ url: OLD, owner: 'yes, it is mine', again: true }); assert.deepEqual(given().facts, [], 'nor the time after');
});
test('what the owner chose has to be on the new site, and the numbers they turned down have to be gone', async t => {
  const third = { ...SITE, '/about': SITE['/about'].replace('A small workshop', 'Ring 02 5550 0155. A small workshop') }, { project, run, send } = await collected(t, third), sites = phone => { fs.rmSync(path.join(project, 'dist'), { recursive: true, force: true }); for (const [name, body] of [['', HOME], ['about/', ABOUT], ['contact/', `<h1>Contact</h1>${REST}`]]) write(project, `dist/${name}index.html`, page('New', body, phone)); return run({}); };
  await send({ facts: [{ value: 'Phone: 02 5550 0199', source: 'Nell, in the chat', status: 'observed' }] });
  const wrong = await sites('02 5550 0142'); assert.equal(wrong.ok, false); assert.match(wrong.changed.join('\n'), /has 02 5550 0142, but you chose 02\D5550\D0199/); assert.doesNotMatch(wrong.settled.join('\n'), /0199[^,]* isn't used/);
  const gone = await sites('hello'); assert.equal(gone.ok, false); assert.match(gone.lost.join('\n'), /The phone number you chose, 02\D5550\D0199 \(from \/contact\), isn't on the new site\./); assert.match((await sites('02 5550 0155')).changed.join('\n'), /has 02 5550 0155, but you chose/);
  const right = await sites('02 5550 0199'), lines = right.settled.filter(line => /isn't used/.test(line) && /5550/.test(line)); assert.deepEqual([...right.lost, ...right.changed].filter(line => /5550/.test(line)), []); assert.equal(lines.length, 2, lines.join('\n')); for (const line of lines) assert.match(line, /because the owner chose 02\D5550\D0199/);
});
test('when the owner says both are right, both can stay, and one that isn\'t used is only asked about', async t => {
  const { project, run, given, send } = await collected(t), sites = phones => { fs.rmSync(path.join(project, 'dist'), { recursive: true, force: true }); for (const [name, body] of [['', HOME], ['about/', ABOUT], ['contact/', `<h1>Contact</h1>${REST}`]]) write(project, `dist/${name}index.html`, page('New', body, phones)); return run({}); }, about = done => [...done.lost, ...done.changed, ...done.added].filter(line => /5550/.test(line));
  await send(given()); const second = { value: 'Phone: 02 5550 0199', source: 'Nell, in the chat', status: 'observed' }; await send({ facts: [second], both: [second] });
  const both = await sites('02 5550 0142 or 02 5550 0199'); assert.deepEqual(about(both), []); assert.doesNotMatch(both.settled.join('\n'), /5550/); assert.doesNotMatch((both.ask || []).map(one => one.question).join(), /5550/);
  const one = await sites('02 5550 0199'); assert.deepEqual(about(one), []); assert.match(one.ask.map(item => item.question).join(), /0199.*0142.*Is that all right\?/);
});
test('when the owner says the usual number is right, the other one can\'t stay', async t => {
  const { project, run, given, send } = await collected(t), source = given(), usual = source.facts.find(one => /0142/.test(one.value)); await send(source); await send({ change: [{ in: 'facts', from: usual, to: { ...usual, source: 'Nell, in the chat' } }] });
  const sites = phones => { fs.rmSync(path.join(project, 'dist'), { recursive: true, force: true }); for (const [name, body] of [['', HOME], ['about/', ABOUT], ['contact/', `<h1>Contact</h1>${REST}`]]) write(project, `dist/${name}index.html`, page('New', body, phones)); return run({}); };
  assert.match((await sites('02 5550 0142 or 02 5550 0199')).changed.join('\n'), /has 02\D5550\D0199, but you chose 02 5550 0142/); const right = await sites('02 5550 0142'); assert.deepEqual([...right.lost, ...right.changed].filter(line => /5550/.test(line)), []); assert.match(right.settled.join('\n'), /0199.*because the owner chose 02 5550 0142/);
});
test('a build that lost its place is told the old site has been read, and where it is', async t => {
  const project = path.join(room(t), 'site'), next = async () => (await execute({ command: 'status', project })).next; await execute({ command: 'init', project, expect: '0', op: 'init' }); assert.doesNotMatch(await next(), /old website|old-site/); const { get } = answering({ origin: OLD, robots: '', files: SITE });
  await oldSite(project, { url: OLD, owner: 'yes, it is mine' }, { get, browser: false, pause: 0 }); assert.match(await next(), /Done: their old website is read\. Next, check \.palate\/old-site\/source\.json, then save .*read START\.md before you write anything.*the record is right.*run `old-site` again.*critic.*clearly better/);
  await mutate(project, 'source', JSON.parse(read(project, '.palate/old-site/source.json'))); assert.match(await next(), /Done: their old website is read and what you found is saved\. Next, find the direction\..*START\.md/); assert.ok((await next()).split(/\s+/).length < 300);
});
test('a long save that\'s stopped is told what to add, and isn\'t printed back', async t => {
  const { send, saved } = await collected(t); await send({ facts: ['Phone: 02 5550 0100'] }); const input = { facts: ['Phone: 02 5550 0199', ...Array.from({ length: 60 }, (_, n) => `Says: line ${n} from a long page about glass, and how it is cut and fitted`)] };
  const said = await refused(send, input), [both] = copies(said, 'send it all again'); assert.ok(said.length < 1200, `${said.length} letters`); assert.deepEqual(both, { both: ['Phone: 02 5550 0199'] }); await send({ ...input, ...both }); assert.ok(saved().facts.includes('Phone: 02 5550 0100') && saved().facts.includes('Phone: 02 5550 0199')); assert.equal(saved().facts.length, 62);
});
