// Does a form send what people type? Tried in a real browser, against a stand-in on this computer.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { tryForms } from '../live/audit/forms.mjs';
import { readSite } from '../live/audit/site.mjs';
import { findBrowser } from '../live/motion/browser.mjs';

const skip = findBrowser() ? false : 'no Chrome, Edge or Brave on this computer';
const BOXES = '<label>Name <input name="name" required></label><label>Email <input type="email" name="email" required></label><label>Message <textarea name="message" required></textarea></label><button>Send</button>';
const MOTION = '<script>addEventListener("scroll",()=>document.body.classList.toggle("moved"))</script>';
const on = (then, last = 'event.target.reset()') => `<script>document.querySelector('form').addEventListener('submit', async event => { event.preventDefault(); const data = new FormData(event.target); ${then}; ${last} })</script>`;
async function run(t, bodies, options, more = {}) {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'palate-forms-')); t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  for (const [route, body] of Object.entries({ '/': '<p>Home</p>', '/thanks/': '<p>Thanks</p>', ...bodies })) { const file = path.join(project, 'dist', route, 'index.html'); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, `<!doctype html><html lang="en"><head><title>x</title></head><body><main><h1>x</h1>${body}</main></body></html>`); }
  for (const [name, text] of Object.entries(more)) { fs.mkdirSync(path.dirname(path.join(project, name)), { recursive: true }); fs.writeFileSync(path.join(project, name), text); }
  const { dead, unproven } = await tryForms(await readSite(project), options); return { dead: dead.map(([page]) => page.address), unproven: unproven.map(([page, why]) => `${page.address} ${why}`) };
}
const form = (attributes = '', boxes = BOXES) => `<form ${attributes}>${boxes}</form>`;
const DEAD = {
  'no address and no script': form(),
  'no address, beside a script that has nothing to do with it': form() + MOTION,
  'a script that thanks people and sends nothing': form() + on("document.querySelector('h1').textContent = 'Thanks, we have it'"),
  'an address, and a script that stops it getting there': form('action="/api/enquiry" method="post"') + on(''),
  'only a visitor count leaves': form() + on("navigator.sendBeacon('https://www.google-analytics.com/g/collect?en=lead', 'x'); fetch('/_vercel/insights/event', { method: 'POST', body: '{}' })"),
  'handed to a thank-you page by its address': form('action="/thanks/"') + MOTION,
  'posted to its own finished page': form('method="post"') + MOTION,
};
for (const [name, body] of Object.entries(DEAD)) test(`dead: ${name}`, { skip }, async t => assert.deepEqual(await run(t, { '/ask/': body }), { dead: ['/ask/'], unproven: [] }));
const SENDS = {
  'posted by the browser': form('action="/api/enquiry" method="post"') + MOTION,
  'sent by a script': form() + on("await fetch('/api/enquiry', { method: 'POST', body: data })"),
  'sent as JSON': form() + on("await fetch('/api/enquiry', { method: 'POST', body: JSON.stringify(Object.fromEntries(data)) })"),
  'sent to another company': form() + on("await fetch('https://forms.other.example/f/1', { method: 'POST', body: data })"),
  'sent to another company the old way': form() + on("const x = new XMLHttpRequest(); x.open('POST', 'https://forms.other.example/f/1'); x.send(new URLSearchParams(data))"),
  'posted straight to another company': form('action="https://forms.other.example/f/1" method="post"') + MOTION,
  'sent when a plain button is pressed': form('', BOXES.replace('<button>', '<button type="button">')) + "<script>document.querySelector('button').onclick = () => fetch('/api/e', { method: 'POST', body: new FormData(document.querySelector('form')) })</script>",
  'inside a window that opens': `<dialog>${form('action="/api/enquiry" method="post"')}</dialog>` + MOTION,
  'with a trap for robots, and patience': form('', `${BOXES}<input name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-999em">`) + `<script>const began = Date.now(); document.querySelector('form').onsubmit = event => { event.preventDefault(); const data = new FormData(event.target); if (data.get('website') || Date.now() - began < 3000) return; fetch('/api/e', { method: 'POST', body: data }) }</script>`,
  'with a choice, a date, a tick and a photo it needs': form('', `${BOXES}<select name="kind" required><option value="">Choose</option><option>Repair</option></select><input type="date" name="day" required><input type="checkbox" name="ok" required><input type="radio" name="r" value="1" required><input type="file" name="photo" accept="image/*" required>`) + on("await fetch('/api/enquiry', { method: 'POST', body: data })"),
  'sent a moment later': form() + on("setTimeout(() => fetch('/api/enquiry', { method: 'POST', body: data }), 1500)"),
};
for (const [name, body] of Object.entries(SENDS)) test(`sends: ${name}`, { skip }, async t => assert.deepEqual(await run(t, { '/ask/': body }), { dead: [], unproven: [] }));
test('what it cannot tell, it says, and does not call dead', { skip }, async t => {
  const guard = await run(t, { '/ask/': form() + on("await fetch('https://challenge.other.example/token')", '') }); assert.deepEqual(guard.dead, []); assert.match(guard.unproven[0], /something else first/);
  const picky = await run(t, { '/ask/': form() + on("event.target.name.setCustomValidity('No'); event.target.name.setAttribute('aria-invalid', 'true')", '') }); assert.deepEqual(picky.dead, []); assert.match(picky.unproven[0], /wouldn't take/);
  const leaning = await run(t, { '/ask/': form() + on('window.partner?.send(data)', '') + '<script src="https://forms.other.example/embed.js"></script>' }); assert.deepEqual(leaning.dead, []); assert.match(leaning.unproven[0], /another company's script/);
});
test('without a browser it says so, and only calls dead what it can read', async t => {
  const saved = process.env.PALATE_BROWSER, home = process.env.HOME; process.env.PALATE_BROWSER = '/usr/bin/false'; t.after(() => { if (saved === undefined) delete process.env.PALATE_BROWSER; else process.env.PALATE_BROWSER = saved; process.env.HOME = home; });
  const result = await run(t, { '/ask/': form(), '/book/': form('id="b"') + MOTION, '/fine/': form('id="c" action="/api/x" method="post"') + MOTION }); assert.deepEqual(result.dead, ['/ask/']); assert.equal(result.unproven.length, 1); assert.match(result.unproven[0], /^\/book\//);
});
test('a working part of the page is not a way to write to the owner', { skip }, async t => {
  const tool = '<form><label>Kind <select name="kind"><option value="2">Fern</option></select></label><label>How many <input type="number" name="many" value="6" required></label><button>Work it out</button><p role="status"></p></form>';
  assert.deepEqual(await run(t, { '/a/': tool + on("document.querySelector('p').textContent = 'Six'") }), { dead: [], unproven: [] });
  assert.deepEqual((await run(t, { '/a/': form('', '<label>Email <input name="where" type="email"></label><button>Keep me posted</button>') + on('') })).dead, ['/a/'], 'a newsletter box is one');
  assert.deepEqual((await run(t, { '/a/': form('', '<label for="n">Your name</label><input id="n" name="f1"><label>Day <input type="date" name="f2"></label><button>Ask for it</button>') + on('') })).dead, ['/a/'], 'known by its label');
});
test('a search box, an email address, a host that collects forms and a page a server answers are left alone', async t => {
  assert.deepEqual(await run(t, { '/a/': '<form role="search"><input name="x"></form>', '/b/': '<form action="/find/"><input type="search" name="q"></form>', '/c/': form('action="mailto:hello@x.example"'), '/d/': form('data-netlify="true"') }), { dead: [], unproven: [] });
  assert.deepEqual((await run(t, { '/ask/': form('method="post"') }, {}, { 'src/pages/ask/index.astro': '---\nexport const prerender = false;\n---\n' })).dead, []);
});
