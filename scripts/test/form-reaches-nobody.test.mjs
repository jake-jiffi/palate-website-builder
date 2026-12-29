// A form can post to the starter's receiver, look finished and still reach nobody: when its own script leaves out what the
// receiver asks for, and when no inbox is set. What's decided once a form has been pressed is decided here from what the
// press would have left behind, so nothing opens a browser. form-turned-away.test.mjs does the pressing.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { audit } from '../live/audit/index.mjs';
import { enquiries, formsOf, sendsBy, stamp, toTheOwner, turnedAway } from '../live/audit/enquiries.mjs';
import { readSite } from '../live/audit/site.mjs';
import { standIn } from '../live/audit/stand-in.mjs';
import { reaching } from '../live/open/enquiry.mjs';
import { reach } from '../live/open/index.mjs';
import { form, INBOX, LIVE, NOT_OURS, OURS, script, sender, STARTER, starterSite as site, write } from './lib/starter-site.mjs';

const NOBODY = "Enquiries aren't reaching anyone yet.", UNSET = `${NOBODY} The form on the home page sends to /api/enquiry, and no inbox is set for it. Want me to connect it to your inbox?`;
const read = project => audit(project, { browse: false }), plain = async (t, more) => readSite(site(t, form(), more));

/** What the stand-in keeps of a message, sent to it as a browser sends one. */
const TYPED = { name: 'palatecheck', email: 'palatecheck@example.com', message: 'palatecheck is trying this form, and this is its message' }, pack = (kind, given) => { const all = { ...TYPED, ...given }, data = kind === 'multipart' ? new FormData() : new URLSearchParams(); if (kind === 'json') return new Response(JSON.stringify(all), { headers: { 'content-type': 'application/json' } }); for (const [name, value] of Object.entries(all)) data.set(name, value); return new Response(data); };
async function kept(t, kind, given = {}, { dest = 'empty', at = '/api/enquiry', method = 'POST' } = {}) {
  const stand = await standIn(site(t, '')); t.after(() => stand.close()); const body = pack(kind, given), bytes = Buffer.from(await body.arrayBuffer());
  await new Promise((resolve, reject) => { const request = http.request(stand.origin + at, { method, headers: { 'content-type': body.headers.get('content-type'), 'sec-fetch-dest': dest, 'sec-fetch-mode': dest === 'empty' ? 'cors' : 'navigate' } }, reply => reply.resume().on('end', resolve)); request.on('error', reject); request.end(bytes); }); return stand.got[0];
}
test('a message is judged by what was in it and who sent it', async t => {
  const now = await plain(t), judged = async (...given) => turnedAway(now, [await kept(t, ...given)]);
  for (const kind of ['multipart', 'urlencoded', 'json']) {
    assert.equal(await judged(kind, { _took: '5000' }), false, `${kind}, with the time`); assert.equal(await judged(kind, { page: 'home', _took: '5000', last: '' }), false, `${kind}, with the time among others`);
    assert.equal(await judged(kind), true, `${kind}, without it`); assert.equal(await judged(kind, { _took: '' }), true, `${kind}, with an empty box for it`); assert.equal(await judged(kind, { _took: '', last: 'x' }), true, `${kind}, with an empty box and one after it`);
  }
  assert.equal(await judged('json', { _took: 5000 }), false); assert.equal(await judged('json', { _took: null }), true);
  assert.equal(await judged('urlencoded', {}, { dest: 'document' }), false, 'the browser sent it, so it gets its one more press'); assert.equal(await judged('urlencoded', {}, { dest: 'iframe' }), false); assert.equal(await judged('multipart', {}, { dest: '' }), false, "and one that can't be told isn't stopped");
  assert.equal(await judged('multipart', {}, { at: '/api/enquiry/' }), true, 'a last slash is the same address'); assert.equal(await judged('multipart', {}, { at: '/api/enquiry?from=home' }), true, 'and so is one with something after it');
  assert.equal(await judged('multipart', {}, { at: '/api/other' }), false); assert.equal(await judged('urlencoded', {}, { at: '/api/enquiry?_took=5000' }), false, 'said somewhere it may not be read, so it is left alone'); assert.equal(turnedAway(now, []), false); assert.equal(turnedAway(now), false, 'it was never pressed');
  const [silent, timed, browser] = [await kept(t, 'multipart'), await kept(t, 'multipart', { _took: '9000' }), await kept(t, 'urlencoded', {}, { dest: 'document' })];
  assert.equal(turnedAway(now, [silent, silent]), true); assert.equal(turnedAway(now, [silent, browser]), false, 'the browser sent it in the end'); assert.equal(turnedAway(now, [silent, timed]), false, 'it said so the second time');
  assert.equal(turnedAway(now, [silent, { ...silent, url: 'https://crm.example/leads' }]), false, 'somebody else had it as well'); assert.equal(turnedAway(now, [silent, { ...browser, url: '/book' }]), false, 'the second press took it somewhere else');
  assert.equal(turnedAway(now, [{ ...silent, url: `${LIVE}/api/enquiry` }]), true, 'written out in full'); assert.equal(turnedAway(now, [{ ...silent, url: 'https://crm.example/api/enquiry' }]), false, "another company's address of the same name");
});
test('a message refused for something else is not put down to the time', async t => {
  const now = await plain(t), only = async (kind, change) => { const one = await kept(t, kind, {}); return turnedAway(now, [{ ...one, said: change(one.said) }]); };
  for (const kind of ['multipart', 'urlencoded', 'json']) { assert.equal(await only(kind, said => said.replace(/(name="|[\s&]|[{,]")email/, '$1reply')), false, `${kind}, with no name for an email address or a phone number`); assert.equal(await only(kind, said => said.replace(/(name="|[\s&]|[{,]")email/, '$1phone or email')), true, kind); }
  assert.equal(await only('multipart', said => said.replace('name="name"', 'name="photo"; filename="x.jpg"')), false, 'a file it can\'t take'); assert.equal(await only('multipart', said => said.replace('name="name"', 'name="photo"; filename=""')), true, 'and a box for one left empty');
  for (const address of ['/api/enquiry', '/api/enquiry/']) { const site_ = await readSite(site(t, form(`action="${address}" method="post"`).replace('name="email"', 'name="reply"').replace('type="email"', 'type="text"'))), page = site_.keys.get('/'), found = enquiries(site_, { sent: [{ page, form: page.of('form')[0], to: address, turned: true }] }); assert.deepEqual(found.refused.map(one => one.code), ['form_goes_nowhere'], address); assert.match(found.refused[0].detail, /no box for an email address or a phone number/); }
});
test('what stands in for the receiver refuses in the words the receiver does', async t => {
  const project = site(t, ''); write(project, 'package.json', '{"type":"module"}'); const { enquiry } = await import(pathToFileURL(path.join(project, 'src/launch/enquiry.mjs')).href), stand = await standIn(project, { refuse: 'untimed' }); t.after(() => stand.close());
  const seen = async reply => { const text = await reply.text(); return [reply.status, /json/.test(reply.headers.get('content-type')) ? JSON.parse(text) : [text.match(/<h1[^>]*>([^<]*)/)[1], text.match(/<form[^>]*>/)[0], [...text.matchAll(/<input type="hidden" name="([^"]*)" value="([^"]*)">/g)].map(([, name, value]) => [name, value]), text.match(/<button[^>]*>([^<]*)/)[1]]]; };
  for (const accept of ['application/json', '*/*']) for (const kind of ['multipart', 'urlencoded', 'json']) { const ask = () => { const body = pack(kind, {}); return body.arrayBuffer().then(bytes => ({ method: 'POST', body: bytes, headers: { accept, 'content-type': body.headers.get('content-type') } })); }; assert.deepEqual(await seen(await fetch(`${stand.origin}/api/enquiry`, await ask())), await seen(await enquiry(new Request('https://x.example/api/enquiry', await ask()), { key: '' })), `${kind}, ${accept}`); }
});
test('with no browser on the computer it says it could not tell, and stops nothing', async t => {
  // The same code, on a computer where no browser is found.
  const copy = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'palate-no-browser-')); t.after(() => fs.rmSync(copy, { recursive: true, force: true })); fs.cpSync(path.resolve(import.meta.dirname, '../live'), path.join(copy, 'live'), { recursive: true }); fs.writeFileSync(path.join(copy, 'package.json'), '{"type":"module"}');
  const file = path.join(copy, 'live/motion/browser.mjs'), code = fs.readFileSync(file, 'utf8'), blind = code.replace('export function findBrowser() {', 'export function findBrowser() { return null;'); assert.notEqual(blind, code); fs.writeFileSync(file, blind);
  const { audit: look } = await import(pathToFileURL(path.join(copy, 'live/audit/index.mjs')).href), result = await look(site(t, form() + script(sender()))); assert.deepEqual([result.ok, result.findings], [true, []], result.output); assert.doesNotMatch(result.output, /Site audit passed/);
  assert.deepEqual(result.tell, ['I couldn\'t press the "Ask us" form on the home page, because there is no Chrome, Edge or Brave on this computer to try it in, so nobody has seen whether it sends, or what it tells people. Can you press it once the site is live, and see your message arrive?']);
});
for (const [name, files] of Object.entries(NOT_OURS)) test(`somebody else's receiver is left alone: ${name}`, async t => {
  const now = await plain(t, { files }); assert.equal(turnedAway(now, [await kept(t, 'multipart')]), false); assert.deepEqual((await read(site(t, form(), { to: '', files }))).tell.filter(line => line.startsWith(NOBODY)), [], 'its inbox is its own as well');
});
for (const [name, files] of Object.entries(OURS)) test(`the starter's receiver is known, and an inbox left blank is asked about: ${name}`, async t => {
  assert.equal(turnedAway(await plain(t, { files }), [await kept(t, 'multipart')]), true); const result = await read(site(t, form(), { to: '', files })); assert.deepEqual([result.findings, result.enquiries, result.tell], [[], 'no', [UNSET]], result.output);
  assert.deepEqual((await read(site(t, form(), { files }))).tell, [], 'and with one set, nothing is');
});
test('the starter\'s receiver with its inbox kept somewhere else is not asked about', async t => {
  const project = site(t, form(), { to: '' }), name = 'src/launch/enquiry.mjs', code = fs.readFileSync(path.join(project, name), 'utf8'), other = code.replace("import settings from '../../enquiries.json' with { type: 'json' };", "const settings = { to: process.env.ENQUIRY_TO, from: '' };"); assert.notEqual(other, code); write(project, name, other); assert.deepEqual((await read(project)).tell, []);
});

const pressed = (now, more = {}) => { const page = now.keys.get('/'), [one] = page.of('form'); return enquiries(now, { sent: [{ page, form: one, to: '/api/enquiry', turned: true }], ...more }); };
test('a form seen to be turned away is stopped, and one nobody pressed is not', async t => {
  const now = await plain(t), found = pressed(now); assert.equal(found.answer, 'no'); assert.deepEqual(found.refused.map(({ page, code }) => [page.address, code]), [['/', 'form_turned_away']]); assert.match(found.refused[0].detail, /how long it took to fill in.*`_took`/);
  assert.equal(enquiries(now).refused, undefined); assert.deepEqual((await read(site(t, form() + script(sender())))).findings, [], 'nobody pressed it');
});
test('it is still named when another form has a stand-in address', async t => {
  const now = await readSite(site(t, `${form()}<form action="https://formspree.io/f/your-form-id" method="post"><input name="email"><textarea name="message"></textarea></form>`)), found = pressed(now); assert.equal(found.why, 'nowhere'); assert.match(found.say, /still sends to a stand-in address/); assert.deepEqual(found.refused.map(one => one.code), ['form_turned_away']);
});
test('a message the email service took is believed over the press', async t => {
  for (const [given, stops] of [[{ accepted: true, seen: null }, false], [{ accepted: true, seen: false }, false], [{ accepted: true, seen: true }, false], [{ accepted: false, seen: true }, false], [{ accepted: false, seen: null }, true]]) {
    const project = site(t, form()), now = await readSite(project); write(project, 'palate.project.json', JSON.stringify({ release: { url: `${LIVE}/`, host: 'vercel', production: true } })); write(project, '.palate/open.json', JSON.stringify({ enquiries: [{ ...stamp(now, formsOf(now)[0]), address: LIVE, host: 'vercel', production: true, at: '2026-12-25', ...given }] }));
    assert.equal(Boolean(pressed(await readSite(project)).refused), stops, JSON.stringify(given));
  }
});

test('what the receiver says to one that leaves the time out is true however often it is pressed', async t => {
  const project = site(t, ''); write(project, 'package.json', '{"type":"module"}'); const { enquiry } = await import(pathToFileURL(path.join(project, 'src/launch/enquiry.mjs')).href);
  const send = async more => { const reply = await enquiry(new Request('https://x.example/api/enquiry', { method: 'POST', body: new URLSearchParams({ email: 'a@example.com', message: 'Hello', ...more }), headers: { accept: 'application/json' } }), { key: '' }); return [reply.status, (await reply.json()).say]; };
  for (let press = 0; press < 2; press++) assert.deepEqual(await send({}), [400, "This form has a fault, so your message wasn't sent."]);
  assert.match((await send({ _took: '300' }))[1], /Press send once more/, 'one that says, and was quick, is asked to press again'); assert.equal((await send({ _took: '5000' }))[0], 503, 'and one that says gets as far as the inbox');
});

test("an inbox left blank can't pass, however the form writes the address", async t => {
  const WATER = '<label><input type="checkbox" name="water"> My house is not connected to town water</label>';
  for (const [name, [body, more]] of Object.entries({ blank: [form(), { to: '' }], 'not an address': [form(), { to: 'the shop' }], 'space round it': [form(), { to: ` ${INBOX} ` }], 'no settings at all': [form(), { files: { 'enquiries.json': null } }], 'a last slash': [form('action="/api/enquiry/" method="post"', WATER), { to: '' }], 'written out in full': [form(`action="${LIVE}/api/enquiry" method="post"`), { to: '' }], 'set for another place': [form(), { to: '', at: 'https://crm.example/form', said: 'about.md' }], 'one form of two goes elsewhere': [`${form()}<form action="https://formspree.io/f/abcdwxyz" method="post"><label>Your email <input type="email" name="email"></label><label>Message <textarea name="message"></textarea></label><button>Go</button></form>`, { to: '' }] })) {
    const result = await read(site(t, body, more)); assert.deepEqual([result.ok, result.findings, result.enquiries, result.tell], [true, [], 'no', [UNSET]], `${name}: it stops nothing`); assert.match(result.output, /^Site audit: nothing to fix on 1 page, and 1 thing for the owner to settle, below\./, name);
  }
});
const NOTE = "This form isn't connected yet, so a message sent from it won't arrive.";
test("the starter's own form with no inbox tells visitors, and the owner is asked too", async t => {
  const project = site(t, form('action="/api/enquiry" method="post" data-enquiry', `<p class="enquiry_yet">${NOTE}</p>`) + STARTER, { to: '' }), result = await read(project);
  assert.deepEqual([result.ok, result.findings, result.tell], [true, [], [UNSET]], 'it stops nothing'); assert.doesNotMatch(result.output, /Site audit passed/);
  // Pressed, it's counted as sending, because what stands in for the receiver takes everything.
  const now = await readSite(project), page = now.keys.get('/'), [one] = page.of('form'); assert.equal(enquiries(now, { sent: [{ page, form: one, to: '/api/enquiry' }] }).say, UNSET);
});
test("one that sends nothing, and was heard to say it isn't connected, is not told on twice", async t => {
  const now = await readSite(site(t, `<p>${NOTE}</p>${form()}`, { to: '' })); assert.equal(enquiries(now, { unproven: [[now.keys.get('/'), "it says it isn't connected yet"]] }).say, '');
});
test("a form only its script can send is asked about once it's seen where it goes", async t => {
  const now = await readSite(site(t, form(''), { to: '' })), page = now.keys.get('/'), [one] = page.of('form'); assert.equal(enquiries(now, { sent: [{ page, form: one, to: '/api/enquiry' }] }).say, UNSET);
});
test('a form that needs a press or another test is still said beside one with no inbox, whichever comes first', async t => {
  const other = '<form action="https://formspree.io/f/abcdwxyz" method="post"><label>Your email <input type="email" name="email"></label><label>Message <textarea name="message"></textarea></label><button>Go</button></form>';
  for (const [name, body] of [['ours first', form() + other], ['theirs first', other + form()]]) {
    const project = site(t, body, { to: '' }), now = await readSite(project), item = toTheOwner(now).find(one => /formspree/.test(one.to)); write(project, 'palate.project.json', JSON.stringify({ release: { url: `${LIVE}/`, host: 'vercel', production: true } }));
    write(project, '.palate/open.json', JSON.stringify({ enquiries: [{ ...stamp(now, item), sends: ['as it was'], address: LIVE, host: 'vercel', production: true, seen: true, accepted: true, at: '2026-12-25' }] })); const found = enquiries(await readSite(project)); assert.deepEqual([found.answer, found.why, found.press.length], ['not proven', 'unpressed', 1], name); assert.match(found.say, /nobody has pressed its button/, name); assert.deepEqual(await reach(project, { press: false }), {}, `${name}: status waits for the press, as it did`);
    // Pressed and still sending, there's only the inbox left to say.
    assert.equal(enquiries(await readSite(project), { pressed: Object.fromEntries(found.press.map(one => [sendsBy(now, one), ''])) }).say, UNSET, name);
  }
});
test("the owner's page knows the starter's address however it's written", async t => {
  for (const action of ['/api/enquiry', '/api/enquiry/', `${LIVE}/api/enquiry`]) { const told = await reaching(site(t, form(`action="${action}" method="post"`), { to: '' }), { press: false }); assert.deepEqual([told.own, told.answer, told.say], [true, 'no', NOBODY], action); }
  assert.equal((await reaching(site(t, form('action="https://formspree.io/f/abcdwxyz" method="post"'), { to: '' }), { press: false })).own, false);
});
for (const [name, [body, more]] of Object.entries({ "the starter's own form": [form('action="/api/enquiry" method="post" data-enquiry') + STARTER, {}], 'a plain form with no script': [form(), {}], 'a form that sends to another service': [form('action="https://formspree.io/f/abcdwxyz" method="post"'), { to: '' }] })) test(`it works, and passes in the usual words: ${name}`, async t => {
  const result = await read(site(t, body, more)); assert.deepEqual([result.findings, result.tell], [[], []], result.output); assert.match(result.output, /^Site audit passed\./);
});
