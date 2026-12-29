// "A test enquiry reached you" is about one live site, one form and one inbox. When any of them changes, the proof
// ends and one more test is asked for. The audit and the owner's page give the same answer.
import test from './lib/counted.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { execute } from '../live/cli.mjs';
import { audit } from '../live/audit/index.mjs';
import { readSite } from '../live/audit/site.mjs';
import { formsOf, sendsBy, stamp, toTheOwner } from '../live/audit/enquiries.mjs';
import { arrived, reaching, sendTest, setInbox, saveOpen, readOpen } from '../live/open/enquiry.mjs';
import { findBrowser, openBrowser } from '../live/motion/browser.mjs';
import { press } from '../live/audit/press.mjs';
import { finished, room, edit, read, write } from './lib/keep-site.mjs';

const LIVE = 'https://wattlestreet.example', UP = 'https://wattle.vercel.app', INBOX = 'nell@wattlestreet.example', AT = '2026-12-20T02:00:00.000Z';
const form = (more = '', attributes = 'action="/api/enquiry" method="post" data-enquiry') => `<form ${attributes}><label>Name <input name="name" required></label><label>Phone or email <input name="phone or email" required></label>${more}<label>Message <textarea name="message" required></textarea></label><select name="when"><option>Before 5pm</option></select><button>Send</button></form>`;
const html = body => `<!doctype html><html lang="en"><head><title>Wattle</title></head><body><main><h1>x</h1>${body}</main></body></html>`;
async function site(t, pages = { '/': form() }) {
  const project = await finished(room(t)); edit(project, 'src/site.ts', "state: ''", "state: 'NSW'"); write(project, 'enquiries.json', JSON.stringify({ to: INBOX, from: '' }));
  for (const [route, body] of Object.entries(pages)) write(project, `dist${route}index.html`, html(body)); return project;
}
const state = (project, change) => { const file = path.join(project, 'palate.project.json'); fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), ...change })); };
const release = (project, url, more = {}) => state(project, { release: { url: `${url}/`, host: 'vercel', production: true, at: AT, ...more } });
/** A test somebody saw arrive, through the live form as it is now. */
async function prove(project, { address = LIVE, host = 'vercel', production = true, on = 0, seen = true } = {}) { const now = await readSite(project), form = formsOf(now)[on].form, one = toTheOwner(now).find(kind => kind.all.some(each => each.form === form)); const open = readOpen(project); saveOpen(project, { ...open, enquiries: [...(open.enquiries || []), { ...stamp(now, one), sent: AT, at: AT, to: INBOX, address, host, production, seen }] }); }
const both = async project => [(await reaching(project)).answer, (await audit(project, { browse: false })).enquiries], says = async project => (await reaching(project)).say;
const guide = async project => { const told = await execute({ command: 'open', project }); return [told.open, told.enquiries]; };

test('proven through the live form, and still the same site, form and inbox: yes', async t => {
  const project = await site(t); release(project, LIVE); assert.deepEqual(await both(project), ['not proven', 'not proven']); assert.equal(await says(project), "Enquiries aren't reaching anyone yet.");
  await prove(project); assert.deepEqual(await both(project), ['yes', 'yes']);
  write(project, 'dist/index.html', html(form().replace('Before 5pm', 'Before 4pm').replace('Phone or email', 'Your phone or email'))); assert.deepEqual(await both(project), ['yes', 'yes'], 'new words in the form are not a new form');
});
const ENDS = {
  'a preview, then released': [{ address: UP, production: false }, project => release(project, LIVE), /The last test went through a preview/],
  'a preview at the address that went live': [{ production: false }, () => {}, /The last test went through a preview/],
  'the host\'s address, then the owner\'s own': [{ address: UP }, () => {}, /The last test was at wattle\.vercel\.app, and your site is at wattlestreet\.example now/],
  'www, then without': [{ address: 'https://www.wattlestreet.example' }, () => {}, /The last test was at www\.wattlestreet\.example/],
  'one host, then another': [{}, project => release(project, LIVE, { host: 'Netlify' }), /Your site has moved to Netlify since the last test/],
  'the box for a phone or email taken out': [{}, project => write(project, 'dist/index.html', html(form().replace('<label>Phone or email <input name="phone or email" required></label>', ''))), /no box for an email address or a phone number/],
  'a box added': [{}, project => write(project, 'dist/index.html', html(form('<input name="company" required>'))), /That form has changed since the last test/],
  'a box that has to be filled in now': [{}, project => write(project, 'dist/index.html', html(form().replace('<select name="when">', '<select name="when" required>'))), /That form has changed/],
  'a form that sends another way': [{}, project => write(project, 'dist/index.html', html(form('', 'action="/api/enquiry" method="post"') + '<script>document.forms[0].onsubmit = send</script>')), /That form has changed/],
  'another inbox': [{}, project => setInbox(project, { to: 'arlo@wattlestreet.example' }), /The inbox has changed since the last test/],
  'a changed receiver': [{}, project => edit(project, 'src/launch/enquiry.mjs', 'const QUICKEST = 2000', 'const QUICKEST = 3000'), /What receives your form has changed since the last test/],
  'taken offline': [{}, project => state(project, { release: null }), null],
};
for (const [name, [how, then, why]] of Object.entries(ENDS)) test(`the proof ends: ${name}`, async t => {
  const project = await site(t); release(project, LIVE); await prove(project, how); await then(project);
  const [reached, audited] = await both(project); assert.notEqual(reached, 'yes'); assert.notEqual(audited, 'yes'); const [open, said] = await guide(project); assert.equal(open, false); assert.notEqual(said, 'yes'); assert.doesNotMatch(read(project, 'GUIDE.md'), /You're open|A test enquiry reached|An enquiry reached/);
  if (why) { assert.match(await says(project), why); assert.match(read(project, 'GUIDE.md'), why); const told = (await audit(project, { browse: false })); assert.match([...told.tell, ...told.findings.map(item => item.detail)].join(' '), why, 'the audit says so too'); }
});
/** Our starter's form as a page has it: its own script sends it, and the page has styles and a script of its own. */
const SENDER = `<script>for (const one of document.querySelectorAll('[data-enquiry]')) one.addEventListener('submit', async event => { event.preventDefault(); await fetch('/api/enquiry', { method: 'POST', body: new FormData(one) }); one.dataset.result = 'sent'; one.reset(); });</script>`;
const MOVES = {
  'a send button that does nothing': [body => body.replace('<button>', '<button type="button">'), false], 'no button left to press': [body => body.replace('<button>Send</button>', ''), false], 'a button switched off': [body => body.replace('<button>', '<button disabled>'), false],
  'the form hidden by a style': [body => `<style>form { display: none }</style>${body}`, false], 'a script that swallows it': [body => `<script>addEventListener('submit', event => { event.preventDefault(); event.stopImmediatePropagation(); }, true)</script>${body}`, false], 'a sender that sends somewhere else': [body => body.replace("fetch('/api/enquiry'", "fetch('/api/other'"), false],
  'a new colour': [body => `<style>form { color: red }</style>${body}`, true], 'a script about something else': [body => `<script>document.body.classList.add('moved')</script>${body}`, true], 'new words on the button': [body => body.replace('>Send<', '>Ask us<'), true],
};
for (const [name, [turn, sends]] of Object.entries(MOVES)) test(`pressing the button decides: ${name}`, { skip: !findBrowser() && 'no browser on this computer' }, async t => {
  const body = form() + SENDER, project = await site(t, { '/': body }); release(project, LIVE); await prove(project); assert.equal((await reaching(project)).answer, 'yes');
  write(project, 'dist/index.html', html(turn(body))); const now = await reaching(project), audited = await audit(project); assert.equal(now.answer === 'yes', sends, now.say); assert.equal(audited.enquiries === 'yes', sends, 'the audit agrees');
  if (sends) return; assert.match(now.say, /the form on the home page.*then one more test/); assert.match([...audited.tell, ...audited.findings.map(item => item.code)].join(' '), /then one more test|form_goes_nowhere|nothing in this project answers there/); const [open] = await guide(project); assert.equal(open, false); assert.doesNotMatch(read(project, 'GUIDE.md'), /You're open|A test enquiry reached/);
  const began = Date.now(); assert.notEqual((await reaching(project)).answer, 'yes'); assert.ok(Date.now() - began < 1500, 'pressed once, and remembered'); write(project, 'dist/index.html', html(body)); assert.equal((await reaching(project)).answer, 'yes', 'put back, it is the form that was proven');
});
// The form still sends. Nobody can reach it.
const COVERS = {
  'a cover over the whole screen': body => `<style>.cover { position: fixed; inset: 0; z-index: 9; background: white }</style>${body}<div class="cover"></div>`, 'a cover written on the element': body => `${body}<div style="position:fixed;inset:0;z-index:9"></div>`, 'a sticky bar that fills the screen': body => `${body}<nav style="position:sticky;bottom:0;height:100vh;margin-top:-100vh;z-index:9;background:white">Menu</nav>`,
  'a button that ignores the pointer': body => `<style>button { pointer-events: none }</style>${body}`, 'a page that takes no input': body => body.replace('<form', '<form inert'),
};
for (const [name, turn] of Object.entries(COVERS)) test(`a real press is where the button is: ${name}`, { skip: !findBrowser() && 'no browser on this computer' }, async t => {
  const body = form() + SENDER, project = await site(t, { '/': body }); release(project, LIVE); await prove(project); assert.equal((await reaching(project)).answer, 'yes'); write(project, 'dist/index.html', html(turn(body)));
  const now = await reaching(project), audited = await audit(project); assert.equal(now.answer, 'not proven', now.say); assert.match(now.say, /something is in the way of its button|none of its boxes can be seen/); assert.notEqual(audited.enquiries, 'yes');
});
// Each pop-up opens with the page and covers the form. Anything pressed on one that isn't its way out is written down,
// and so is any form that's sent but ours. Closing it is all the test may do: it never answers for a visitor.
const over = (inside, more = '') => `<div role="dialog" id="pop" style="position:fixed;inset:0;z-index:9;background:white">${inside}</div>${more}`, shuts = 'onclick="this.closest(\'[role=dialog]\').remove()"', wrong = 'onclick="fetch(\'/pressed\'); this.closest(\'[role=dialog]\').remove()"';
const POPS = {
  'a close button': [over(`<p>Ten per cent off</p><button type="button" aria-label="Close" ${shuts}>×</button>`), true],
  'one that closes on Escape': [over('<p>Ten per cent off</p>') + "<script>addEventListener('keydown', event => event.key === 'Escape' && document.querySelector('#pop')?.remove())</script>", true],
  'a dialog with nothing to press': ['<dialog><p>Ten per cent off</p></dialog><script>document.querySelector(\'dialog\').showModal()</script>', true],
  'two of them': [over(`<p>One</p><button type="button" ${shuts}>Close</button>`) + over(`<p>Two</p><button type="button" ${shuts}>Close</button>`), true],
  'no way out': [over('<p>Ten per cent off</p>'), false],
  'a cookie notice': [over(`<p>We use cookies.</p><button type="button" ${wrong}>Accept cookies</button><button type="button" ${wrong}>Decline</button><button type="button" ${wrong}>×</button>`), false],
  'a choice that doesn\'t say cookies': [over(`<p>We measure visits.</p><button type="button" ${wrong}>Agree</button><button type="button" ${wrong}>Close</button>`), false],
  'an "Accept" labelled as the close button': [over(`<p>Hello</p><button type="button" aria-label="Close" ${wrong}>Accept all</button>`), false],
  'a notice with only "Got it" and a close button': [over(`<p>We count visits.</p><button type="button" ${wrong}>Got it</button><button type="button" ${wrong}>×</button>`), false],
  'a cookie bar over its close button': [over(`<button type="button" style="position:absolute;bottom:10px;left:10px" ${shuts}>Close</button>`, `<div style="position:fixed;bottom:0;left:0;right:0;height:80px;z-index:10"><button type="button" style="width:100%;height:100%" onclick="fetch('/pressed')">Accept cookies</button></div>`), false],
  'a "No thanks" that sends its form': [over('<form action="/pressed" method="post"><input name="email"><button>Join</button><button>No thanks</button></form>'), false],
  'a "Close" that sends its form': [over('<form action="/pressed" method="post"><input name="email"><button>Close</button></form>'), false],
  'a "Close" that sends a form elsewhere on the page': [over('<button form="join">Close</button>', '<form id="join" action="/pressed" method="post"></form>'), false],
  'a "Close" that goes somewhere': [over('<a href="/pressed">Close</a><a href="/pressed"><span role="button">Close</span></a>'), false],
};
test('a pop-up is closed and nothing else, or said to be in the way', { skip: !findBrowser() && 'no browser on this computer' }, async t => {
  let shown = '', got = []; const server = http.createServer((request, response) => { if (request.url === '/') { response.setHeader('content-type', 'text/html; charset=utf-8'); response.end(shown); } else { got.push(request.url); response.end('ok'); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); t.after(() => server.close());
  const browser = await openBrowser(); t.after(() => browser.close());
  for (const [name, [pop, closes]] of Object.entries(POPS)) await t.test(name, async () => {
    shown = html(`<form action="/sent" method="post"><input name="name"><button id="send">Send</button></form>${pop}`); const tab = await browser.newPage(); await tab.goto(`http://127.0.0.1:${server.address().port}/`); got = []; await tab.run(() => { window.__palateButton = document.querySelector('#send'); });
    const said = await press(tab); await new Promise(resolve => setTimeout(resolve, 300)); const reached = got.filter(url => url !== '/favicon.ico'); await tab.close(); assert.deepEqual([said, reached], closes ? ['', ['/sent']] : ['a pop-up is in the way of its button', []]);
  });
  // And the answer the owner gets.
  const body = form() + SENDER, project = await site(t, { '/': body }); release(project, LIVE); await prove(project);
  for (const [name, answer] of [['a close button', 'yes'], ['no way out', 'not proven']]) { write(project, 'dist/index.html', html(body + POPS[name][0])); const now = await reaching(project); assert.equal(now.answer, answer, now.say); if (answer !== 'yes') assert.match(now.say, /a pop-up is in the way of its button/); }
});
test('a browser that starts and never answers is given up on, and never counts as a pass', async t => {
  const body = form() + SENDER, project = await site(t, { '/': body }); release(project, LIVE); await prove(project); write(project, 'dist/index.html', html(`<style>form { color: red }</style>${body}`));
  const dead = path.join(path.dirname(project), 'browser.mjs'); fs.writeFileSync(dead, `#!${process.execPath}\nimport net from 'node:net'; const server = net.createServer(() => {}); server.listen(0, '127.0.0.1', () => process.stderr.write('DevTools listening on ws://127.0.0.1:' + server.address().port + '/x\\n')); setTimeout(() => process.exit(), 120000);\n`, { mode: 0o755 });
  const palate = path.resolve(import.meta.dirname, '../palate.mjs'), cli = (...args) => { const began = Date.now(), run = spawnSync(process.execPath, [palate, ...args, '--project', project], { encoding: 'utf8', timeout: 100_000, env: { ...process.env, PALATE_BROWSER: dead } }); return { said: run.stdout, took: Date.now() - began, signal: run.signal }; };
  const open = cli('open'); assert.equal(open.signal, null); assert.ok(open.took < 34_000, `${open.took}ms`); const told = JSON.parse(open.said); assert.equal(told.open, false); assert.match(told.enquiries, /I couldn't check that .* still sends, because the browser on this computer didn't answer/); assert.match(read(project, 'GUIDE.md'), /couldn't check/); assert.doesNotMatch(read(project, 'GUIDE.md'), /You're open/);
  const audited = cli('audit'); assert.equal(audited.signal, null); assert.ok(audited.took < 34_000, `${audited.took}ms`); assert.match(audited.said, /couldn't check|didn't answer/);
});
test('a form hidden on one page only is found, and one nobody could press isn\'t called proven', { skip: !findBrowser() && 'no browser on this computer' }, async t => {
  const body = form() + SENDER, project = await site(t, { '/': body, '/contact/': body }); release(project, LIVE); await prove(project); assert.equal((await reaching(project)).answer, 'yes'); write(project, 'dist/contact/index.html', html(`<style>main { visibility: hidden }</style>${body}`)); const now = await reaching(project, { press: false }); assert.equal(now.answer, 'not proven'); assert.match(now.say, /has changed since the last test, and nobody has pressed its button/);
  const pressed = await reaching(project); assert.equal(pressed.answer, 'not proven'); assert.match(pressed.say, /the form on \/contact\//);
});
test('a form on many pages is one proof, and a new colour everywhere doesn\'t close the business', { skip: !findBrowser() && 'no browser on this computer' }, async t => {
  const body = form() + SENDER, routes = ['/', ...Array.from({ length: 8 }, (_, n) => `/p${n}/`)], paint = (project, style) => { for (const route of routes) write(project, `dist${route}index.html`, html(`<style>.${route.replace(/\W/g, 'x')} { color: red }</style>${style}${body}`)); }, project = await site(t); paint(project, ''); state(project, { profile: { ...JSON.parse(read(project, 'palate.project.json')).profile, platform: 'none' } }); release(project, LIVE); await prove(project);
  let began = Date.now(); assert.equal((await reaching(project)).answer, 'yes'); assert.ok(Date.now() - began < 1500, 'nothing has changed, so nothing is pressed'); await execute({ command: 'open', project }); const before = read(project, 'GUIDE.md'); assert.match(before, /You're open/);
  paint(project, '<style>form { color: blue }</style>'); await execute({ command: 'keep', event: 'edit', project }); assert.equal(read(project, 'GUIDE.md'), before, 'an edit doesn\'t take the page down before anybody has pressed'); began = Date.now(); assert.equal((await reaching(project)).answer, 'yes'); assert.ok(Date.now() - began < 45_000, `${Date.now() - began}ms`);
});
test('what was pressed is remembered for every page there is, however many', { skip: !findBrowser() && 'no browser on this computer' }, async t => {
  const body = form() + SENDER, routes = Array.from({ length: 45 }, (_, n) => (n ? `/p${n}/` : '/')), draw = (project, more) => { for (const [n, route] of routes.entries()) write(project, `dist${route}index.html`, html(`${'<i></i>'.repeat(n)}${more}${body}`)); }, project = await site(t); draw(project, ''); release(project, LIVE); await prove(project); assert.equal((await reaching(project)).answer, 'yes');
  draw(project, '<div data-hours-day="2026-12-31"><dt>Thursday</dt><dd>closed</dd></div>'); const began = Date.now(); assert.equal((await reaching(project)).answer, 'yes'); assert.ok(Date.now() - began < 3000, 'a one-off day in the hours is no reason to press anything');
  draw(project, '<p>New.</p>'); const now = await readSite(project), all = formsOf(now).map(one => sendsBy(now, one)); assert.equal(new Set(all).size, 45); saveOpen(project, { ...readOpen(project), pressed: { ...Object.fromEntries(all.slice(1).map(by => [by, ''])), 'a page long gone': '' } });
  assert.equal((await reaching(project)).answer, 'yes', 'one left to press'); const kept = readOpen(project).pressed; assert.deepEqual(Object.keys(kept).sort(), [...all].sort(), 'every page there is, and no other');
});
test('a form that can never send is something to fix, not something to test', async t => {
  const project = await site(t, { '/': form().replace('name="phone or email"', 'name="reach"') }); release(project, LIVE); const { findings, enquiries } = await audit(project, { browse: false }); assert.equal(enquiries, 'no'); assert.ok(findings.some(item => item.code === 'form_goes_nowhere' && /no box for an email address or a phone number/.test(item.detail)));
});
test('however a form is sent, the audit and the owner\'s page read the same proof', { skip: !findBrowser() && 'no browser on this computer' }, async t => {
  const own = `<script>document.forms[0].addEventListener('submit', async event => { event.preventDefault(); await fetch('/api/enquiry', { method: 'POST', body: new FormData(event.target) }); event.target.reset(); })</script>`;
  for (const [name, body, host] of [['collected by the host', form('', 'method="post" data-netlify="true" name="ask"'), 'netlify'], ['collected by the host, with a thank-you page', form('', 'method="post" netlify action="/thanks/"'), 'netlify'], ['sent by the page\'s own script', form('', '') + own, 'vercel'], ['ours', form() + own, 'vercel']]) {
    const project = await site(t, { '/': body, '/thanks/': '<p>Thanks</p>' }); release(project, LIVE, { host }); await prove(project, { host }); assert.deepEqual([(await reaching(project)).answer, (await audit(project)).enquiries], ['yes', 'yes'], name);
  }
});
test('each form needs its own proof, and a sign-up to a newsletter isn\'t an enquiry', async t => {
  const project = await site(t, { '/': form(), '/classes/': `${form('<input name="class" required>')}<form action="https://news.example/join" method="post"><input type="email" name="email"></form>` }); release(project, LIVE); await prove(project);
  const now = await reaching(project); assert.equal(now.answer, 'not proven'); assert.match(now.say, /Nobody has seen an enquiry arrive from the form on \/classes\/ yet/); await prove(project, { on: 1 }); assert.deepEqual(await both(project), ['yes', 'yes']);
});
test('a form that only its script can send is never left out beside one that works', async t => {
  const project = await site(t, { '/': form(), '/classes/': form('', '') + '<script>document.forms[0].onsubmit = own</script>' }); release(project, LIVE); await prove(project); assert.equal((await reaching(project)).answer, 'not proven'); assert.match(await says(project), /the form on \/classes\//); await prove(project, { on: 1 }); assert.equal((await reaching(project)).answer, 'yes');
});

/** A browser that isn't one: it hands back the live page and says what the form said. */
const browserFor = (live, { said = { sent: true, text: '' }, heard = { status: 200, text: '{"ok":true}' }, lands = null, log = [] } = {}) => async () => ({ close() {}, newPage: async () => { let at = ''; return { goto: async url => { at = url; log.push(url); }, close() {}, run: async (work, ...given) => { const text = String(work); if (/outside\.open|fetch\(location/.test(text)) return { html: live(new URL(at).pathname), origin: lands || new URL(at).origin }; if (/dataset\.result/.test(text)) return { said, heard }; if (/window\.fetch = |__palateButton; window/.test(text)) return null; log.push(given[1].words); return {}; } }; } });
const wordIn = log => /The words are ([A-Z ]+)\./.exec(log.findLast(line => /The words are/.test(line)))[1];
test('one test goes through one form, and never to another company unasked', async t => {
  const news = '<form action="https://news.example/join" method="post"><input type="email" name="email"></form>', project = await site(t, { '/': news + form() }), log = []; release(project, LIVE);
  const sent = await sendTest(project, { agreed: 'yes' }, { browse: browserFor(() => read(project, 'dist/index.html'), { log }), patience: 4 }); assert.equal(sent.ok, true); assert.equal(log.filter(line => /The words are/.test(line)).length, 1); assert.deepEqual(readOpen(project).enquiries.map(one => one.form), ['/api/enquiry']);
  const only = await site(t, { '/': '<form action="https://forms.example/f/abc123" method="post"><input type="email" name="email"><textarea name="message"></textarea></form>' }), more = []; release(only, LIVE);
  const asks = await sendTest(only, { agreed: 'yes' }, { browse: browserFor(() => read(only, 'dist/index.html'), { log: more }), patience: 4 }); assert.equal(asks.ok, false); assert.match(asks.say[0], /sends to forms\.example, another company.*Can I send one test/); assert.equal(more.length, 0, 'nothing was even opened');
  assert.equal((await sendTest(only, { agreed: 'yes, to them', form: 'https://forms.example/f/abc123' }, { browse: browserFor(() => read(only, 'dist/index.html'), { said: null, heard: { status: 200, text: '{"ok":true}' }, log: more }), patience: 4 })).sent, false, 'what another company does with it is out of sight'); assert.equal(more.length, 2);
});
test('a test proves the page that is live, not the one here', async t => {
  const project = await site(t), log = []; release(project, LIVE); const old = html(form('<input name="old">')), stale = await sendTest(project, { agreed: 'yes' }, { browse: browserFor(() => old, { log }), patience: 4 });
  assert.equal(stale.ok, false); assert.match(stale.say.join(' '), /isn't the one here/); assert.equal(log.filter(line => /The words are/.test(line)).length, 0, 'nothing was sent'); assert.equal(readOpen(project).enquiries, undefined);
  const away = await sendTest(project, { agreed: 'yes' }, { browse: browserFor(() => read(project, 'dist/index.html'), { lands: 'https://parked.example', log }), patience: 4 }); assert.equal(away.ok, false); assert.match(away.say.join(' '), /parked\.example/);
  const quiet = await sendTest(project, { agreed: 'yes' }, { browse: browserFor(() => read(project, 'dist/index.html'), { said: null, heard: null, log }), patience: 4 }); assert.doesNotMatch(quiet.say.join(' '), /I've sent|and sent/); assert.match(quiet.say[0], /pressed send.*I can't tell whether it was sent/); assert.equal(quiet.sent, false);
  assert.equal((await reaching(project)).answer, 'not proven'); await execute({ command: 'open', project }); assert.doesNotMatch(read(project, 'GUIDE.md'), /A test (?:is in|was sent)/);
  const claims = await sendTest(project, { agreed: 'yes' }, { browse: browserFor(() => read(project, 'dist/index.html'), { said: { sent: true, text: 'Thanks!' }, heard: null, log }), patience: 4 }); assert.doesNotMatch(claims.say.join(' '), /I've sent/, 'the page saying so is not the email service saying so');
  for (const heard of [{ status: 200, text: '<h1>One more press to send your message</h1>' }, { status: 200, text: '{"ok":false,"say":"no"}' }, { status: 200, text: '' }, { status: 502, text: '{"ok":false,"say":"Something went wrong"}' }]) { const none = await sendTest(project, { agreed: 'yes' }, { browse: browserFor(() => read(project, 'dist/index.html'), { said: { sent: true, text: '' }, heard, log }), patience: 4 }); assert.equal(none.ok, false, JSON.stringify(heard)); assert.doesNotMatch(none.say.join(' '), /I've sent/); }
});
test('a test at a preview is worth having, and never counts for the live site', async t => {
  const project = await site(t), log = []; release(project, LIVE); const sent = await sendTest(project, { agreed: 'yes', url: 'https://wattle-git-x.vercel.app' }, { browse: browserFor(() => read(project, 'dist/index.html'), { log }), patience: 4 }); assert.equal(sent.ok, true);
  const done = await arrived(project, { word: wordIn(log) }); assert.equal(done.ok, true); assert.doesNotMatch(done.say.join(' '), /test enquiry reached you/); assert.match(done.say.join(' '), /one more test/); assert.equal((await reaching(project)).answer, 'not proven');
});
test('the word can\'t be guessed', async t => {
  const project = await site(t), log = []; release(project, LIVE); const open = { browse: browserFor(() => read(project, 'dist/index.html'), { log }), patience: 4 }; await sendTest(project, { agreed: 'yes' }, open); const word = wordIn(log); assert.match(word, /^[A-Z]+ [A-Z]+$/); assert.ok(!read(project, '.palate/open.json').includes(word));
  for (let n = 0; n < 4; n++) assert.match((await arrived(project, { word: 'ANCHOR BANJO' })).say[0], /aren't the words/); assert.match((await arrived(project, { word: 'ANCHOR BANJO' })).say[0], /That's five/); assert.equal((await arrived(project, { word })).ok, false, 'and now the right one is no use either');
  await sendTest(project, { agreed: 'yes' }, open); assert.equal((await arrived(project, { word: ` ${wordIn(log).toLowerCase().replace(' ', '  ')}. ` })).ok, true); assert.equal((await reaching(project)).answer, 'yes');
});
test('changing the inbox keeps the owner\'s own sender, and a borrowed one is never called theirs', async t => {
  const project = await site(t); setInbox(project, { to: INBOX, from: 'enquiries@mail.wattlestreet.example' }); const done = setInbox(project, { to: 'arlo@wattlestreet.example' }); assert.equal(JSON.parse(read(project, 'enquiries.json')).from, 'enquiries@mail.wattlestreet.example'); assert.match(done.say[0], /arlo@wattlestreet\.example, from enquiries@mail/);
  assert.match(setInbox(project, { to: INBOX, from: '' }).say[0], /Resend's shared address/); assert.equal(JSON.parse(read(project, 'enquiries.json')).from, ''); assert.throws(() => setInbox(project, { to: INBOX, from: 'onboarding@resend.dev' }), /Resend's own shared address/); assert.throws(() => setInbox(project, { to: INBOX, from: 'x@RESEND.DEV' }), /shared address/);
  write(project, 'enquiries.json', JSON.stringify({ to: INBOX, from: 'onboarding@resend.dev' })); assert.match((await execute({ command: 'open', project })).steps.join(), /to do: Send enquiries from your own address/);
});
