// What receives an enquiry: a person gets through, a robot doesn't, and nobody is told it was sent
// when it wasn't. The inbox is a stand-in; no email leaves this computer.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { standInInbox } from './lib/stand-in-host.mjs';

const template = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../templates/live-astro-project'), INBOX = 'owner@brindle.example';
const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'palate-enquiry-')); test.after(() => fs.rmSync(root, { recursive: true, force: true }));
let copies = 0;
/** The site's own handler, with an inbox set. Each copy starts with nobody counted. */
async function handler(settings = { to: INBOX, from: '' }, file = 'src/launch/enquiry.mjs') {
  const at = path.join(root, String(copies++)); for (const folder of ['src/launch', 'api', 'functions', 'netlify']) fs.cpSync(path.join(template, folder), path.join(at, folder), { recursive: true });
  fs.writeFileSync(path.join(at, 'package.json'), '{"type":"module"}'); fs.writeFileSync(path.join(at, 'enquiries.json'), JSON.stringify(settings));
  return import(pathToFileURL(path.join(at, file)).href);
}
const person = { name: 'Priya Nair', email: 'priya@example.com', message: 'Can you re-string a viola?', leave_this_empty: '', _took: '9000' };
const ask = (body, { accept = 'application/json', headers = {}, method = 'POST' } = {}) => new Request('https://brindle.example/api/enquiry', { method, headers: { accept, host: 'brindle.example', ...headers }, ...(method === 'POST' && { body: typeof body === 'string' ? body : new URLSearchParams(body) }) });
const HOST = { key: 're_test', who: '203.0.113.7' };
const inbox = standInInbox(INBOX); test.after(() => inbox.restore()); test.beforeEach(() => inbox.empty());

test('a person\'s message arrives, and answering the email answers them', async () => {
  const { enquiry } = await handler(), reply = await enquiry(ask(person), HOST);
  assert.equal(reply.status, 200); assert.equal((await reply.json()).ok, true); assert.equal(inbox.length, 1);
  assert.deepEqual(inbox[0].to, [INBOX]); assert.equal(inbox[0].reply_to, 'priya@example.com'); assert.equal(inbox[0].subject, 'New enquiry from Priya Nair');
  assert.match(inbox[0].text, /^Name: Priya Nair\nEmail: priya@example\.com\nMessage: Can you re-string a viola\?\n/); assert.doesNotMatch(inbox[0].text, /took|leave this empty/i);
});

test('a phone number is enough, and any field the site adds is in the email under a readable name', async () => {
  const { enquiry } = await handler(), reply = await enquiry(ask({ yourName: 'Tom', mobile: '0400 000 142', 'preferred-day': 'Friday', _took: '4000' }), HOST);
  assert.equal(reply.status, 200); assert.match(inbox[0].text, /Your name: Tom\nMobile: 0400 000 142\nPreferred day: Friday/); assert.equal('reply_to' in inbox[0], false);
});

test('nobody is told it was sent when it wasn\'t', async () => {
  const cases = [['no key on the host', {}, { ...HOST, key: '' }, 503], ['no inbox set', { to: '', from: '' }, HOST, 503], ['the email service is down', null, HOST, 502, 500], ['the email service is busy', null, HOST, 502, 429], ['a key that has been cancelled', null, { ...HOST, key: 'old' }, 502], ['an inbox the shared sender can\'t reach', { to: 'someone@else.example', from: '' }, HOST, 502]];
  for (const [name, settings, host, status, down = 0] of cases) {
    inbox.down = down; const { enquiry } = await handler(settings?.to === undefined ? undefined : settings), log = console.error; console.error = () => {};
    const reply = await enquiry(ask(person), host), said = await reply.json(); console.error = log;
    assert.equal(reply.status, status, name); assert.equal(said.ok, false, name); assert.match(said.say, /wasn't sent/, name); assert.equal(inbox.length, 0, name);
  }
});

test('robots are turned away, and told the truth in case it was a person', async () => {
  const { enquiry } = await handler();
  for (const [name, change, say] of [['fills in the hidden box', { leave_this_empty: 'https://spam.example' }, /couldn't tell that a person/], ['sends at once', { _took: '300' }, /Press send once more/], ['no time at all', { _took: '' }, /has a fault, so your message wasn't sent/], ['a made-up time', { _took: 'NaN' }, /Press send once more/]]) {
    const reply = await enquiry(ask({ ...person, ...change }), HOST); assert.notEqual(reply.status, 200, name); assert.match((await reply.json()).say, say, name);
  }
  assert.equal((await enquiry(ask(person, { headers: { origin: 'https://elsewhere.example' } }), HOST)).status, 403);
  assert.equal((await enquiry(ask(person, { headers: { origin: 'nonsense' } }), HOST)).status, 403);
  assert.equal(inbox.length, 0);
});

test('a flood from one place is slowed, and other people still get through', async () => {
  const { enquiry } = await handler(), send = (n, host = HOST) => enquiry(ask({ ...person, message: `Number ${n}` }), { ...host, now: 1000 + n });
  for (let n = 0; n < 5; n++) assert.equal((await send(n)).status, 200); assert.equal((await send(5)).status, 429); assert.equal((await send(6, { ...HOST, who: '203.0.113.9' })).status, 200);
  assert.equal((await enquiry(ask(person), { ...HOST, now: 1000 + 11 * 60_000 })).status, 200, 'and it wears off');
});

test('senders with no address share one limit, a page that hides where it is has to be this site\'s, and a huge message is never read whole', async () => {
  const { enquiry } = await handler(), nobody = { key: HOST.key, who: '' }; let through = 0; for (let n = 0; n < 40; n++) if ((await enquiry(ask({ ...person, message: `Number ${n}` }), { ...nobody, now: 1000 + n })).status === 200) through++; assert.equal(through, 20); assert.equal((await enquiry(ask(person), { ...HOST, now: 1050 })).status, 200, 'somebody with an address still gets through'); inbox.empty();
  assert.equal((await enquiry(ask(person, { headers: { origin: 'null' } }), HOST)).status, 403); assert.equal((await enquiry(ask(person, { headers: { origin: 'null', 'sec-fetch-site': 'cross-site' } }), HOST)).status, 403); assert.equal((await enquiry(ask({ ...person, message: 'mine' }, { headers: { origin: 'null', 'sec-fetch-site': 'same-origin' } }), HOST)).status, 200, 'a browser told to say nothing about where it is'); inbox.empty();
  for (const type of ['application/json', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x']) { let read = 0; const body = new ReadableStream({ pull(stream) { read += 65536; if (read > 60_000_000) stream.close(); else stream.enqueue(new Uint8Array(65536).fill(97)); } }), reply = await enquiry(new Request('https://brindle.example/api/enquiry', { method: 'POST', duplex: 'half', body, headers: { accept: 'application/json', host: 'brindle.example', 'content-type': type } }), HOST); assert.equal(reply.status, 400, type); assert.ok(read < 1_000_000, `${type} read ${read}`); }
  assert.equal(inbox.length, 0);
});

test('the same message pressed twice arrives once', async () => {
  const { enquiry } = await handler(); await enquiry(ask(person), HOST); assert.equal((await enquiry(ask(person), HOST)).status, 200); assert.equal(inbox.length, 1);
});

test('with no JavaScript it takes one more press, and still arrives', async () => {
  const { enquiry } = await handler(), { _took, ...bare } = person, nasty = { ...bare, message: '"><script>alert(1)</script>' };
  const first = await enquiry(ask(nasty, { accept: 'text/html' }), HOST), page = await first.text(); assert.equal(first.ok, false, 'nothing has been sent yet'); assert.equal(first.status, 428); assert.match(page, /One more press/); assert.doesNotMatch(page, /<script>/); assert.equal(inbox.length, 0);
  const again = Object.fromEntries([...page.matchAll(/name="([^"]+)" value="([^"]*)"/g)].map(([, name, value]) => [name, value.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')]));
  const done = await enquiry(ask(again, { accept: 'text/html' }), HOST); assert.equal(done.status, 200); assert.match(await done.text(), /has been sent/); assert.match(inbox[0].text, /<script>alert/);
});

test('a page with a sender of its own is never told yes before the email service has it', async () => {
  const { enquiry } = await handler(), { _took, ...bare } = person;
  // fetch() sends "*/*" and a page's own code asks only whether the answer was ok.
  for (const accept of ['*/*', 'text/html', 'application/json', '']) for (const body of [bare, { ...bare, _took: 'soon' }, { ...bare, message: '' , name: '', email: '' }, JSON.stringify(bare)]) {
    const reply = await enquiry(ask(body, { accept, ...(typeof body === 'string' && { headers: { 'content-type': 'application/json' } }) }), HOST); assert.equal(reply.ok, false, `${accept} ${JSON.stringify(body)}`); assert.equal(inbox.length, 0);
  }
});

test('hostile and broken messages are refused in plain words, never with a crash', async () => {
  const { enquiry } = await handler(), form = new FormData(); form.set('email', 'a@example.com'); form.set('_took', '5000'); form.set('photo', new File(['x'], 'x.jpg'));
  for (const [body, headers] of [['{', { 'content-type': 'application/json' }], ['[]', { 'content-type': 'application/json' }], ['x', { 'content-type': 'text/plain' }], [{ _took: '9000' }], [{ ...person, email: 'nope' }], [{ ...person, message: 'x'.repeat(5001) }], [Object.fromEntries(Array.from({ length: 60 }, (_, n) => [`f${n}`, 'x']))]]) {
    const reply = await enquiry(ask(body, { headers }), HOST); assert.equal(reply.status, 400, JSON.stringify(body).slice(0, 60)); assert.equal((await reply.json()).ok, false);
  }
  const file = await enquiry(new Request('https://brindle.example/api/enquiry', { method: 'POST', body: form, headers: { accept: 'application/json', host: 'brindle.example' } }), HOST); assert.match((await file.json()).say, /can't take files/);
  await enquiry(ask({ ...person, name: 'Sam\r\nBcc: all@example.com' }), HOST); assert.equal(inbox[0].subject, 'New enquiry from Sam Bcc: all@example.com');
});

test('asked whether it\'s connected, it says only that, and only to a page that asks for JSON', async () => {
  for (const [name, settings, key, connected] of [['an inbox and a key', undefined, HOST.key, true], ['no key', undefined, '', false], ['no inbox', { to: '', from: '' }, HOST.key, false], ['neither', { to: '', from: '' }, '', false]]) {
    const { enquiry } = await handler(settings), reply = await enquiry(ask(null, { method: 'GET' }), { ...HOST, key });
    // The whole answer: an address, a key or a reason would show up here.
    assert.equal(reply.status, 200, name); assert.equal(await reply.text(), JSON.stringify({ connected }), name); assert.equal(reply.headers.get('cache-control'), 'no-store', name);
    // Somebody who opens the address in a browser.
    for (const accept of ['text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', '*/*', '']) assert.equal((await enquiry(ask(null, { method: 'GET', accept }), { ...HOST, key })).status, 405, `${name}, ${accept}`);
  }
  assert.equal(inbox.length, 0);
});

test('each host\'s own file answers with the key from its settings', async () => {
  process.env.RESEND_API_KEY = 're_test'; test.after(() => { delete process.env.RESEND_API_KEY; });
  const vercel = await handler(undefined, 'api/enquiry.js'), cloudflare = await handler(undefined, 'functions/api/enquiry.js'), netlify = await handler(undefined, 'netlify/functions/enquiry.mjs');
  assert.equal((await vercel.POST(ask(person))).status, 200);
  assert.equal((await cloudflare.onRequest({ request: ask({ ...person, message: 'two' }), env: { RESEND_API_KEY: 're_test' } })).status, 200); assert.equal((await cloudflare.onRequest({ request: ask(person), env: {} })).status, 503);
  assert.equal((await netlify.default(ask({ ...person, message: 'three' }), { ip: '203.0.113.7' })).status, 200); assert.equal(netlify.config.path, '/api/enquiry'); assert.equal(inbox.length, 3);
  const hosts = { vercel: request => vercel.GET(request), cloudflare: request => cloudflare.onRequest({ request, env: process.env.RESEND_API_KEY ? { RESEND_API_KEY: process.env.RESEND_API_KEY } : {} }), netlify: request => netlify.default(request, { ip: '203.0.113.7' }) };
  for (const connected of [true, false]) {
    if (!connected) delete process.env.RESEND_API_KEY;
    for (const [name, get] of Object.entries(hosts)) {
      const reply = await get(ask(null, { method: 'GET' })); assert.equal(reply.status, 200, name); assert.equal(await reply.text(), JSON.stringify({ connected }), name);
      assert.equal((await get(ask(null, { method: 'GET', accept: 'text/html' }))).status, 405, name);
    }
  }
});
