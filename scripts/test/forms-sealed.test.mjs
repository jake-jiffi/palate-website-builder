// Pressing a form never lets anything off this computer. Each page here tries its hardest to get what was typed to
// another address. A listener stands where that address leads, and counts every line opened to it, whatever is said
// on it, so https needs no certificate to be caught.
import test from './lib/counted.mjs';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { tryForms } from '../live/audit/forms.mjs';
import { readSite } from '../live/audit/site.mjs';
import { standIn } from '../live/audit/stand-in.mjs';
import { findBrowser, openBrowser } from '../live/motion/browser.mjs';

const skip = findBrowser() ? false : 'no Chrome, Edge or Brave on this computer';
const FORM = '<form><label>Name <input name="name" required></label><label>Message <textarea name="message" required></textarea></label><button>Send</button></form><p role="status"></p>';
/** Each is run once the button is pressed. `at` is http(s)://host:port, and `words` is what was typed. */
const WAYS = {
  'the page moving away': "location.href = at + '/new?' + words",
  'the page moving away, a moment later': "setTimeout(() => location.assign(at + '/new?' + words), 700)",
  'a frame made on the spot': "const f = document.createElement('iframe'); f.src = at + '/new?' + words; document.body.append(f)",
  'a form posted into a hidden frame': "const f = document.createElement('iframe'); f.name = 'x'; f.hidden = true; document.body.append(f); const g = document.createElement('form'); g.method = 'post'; g.target = 'x'; g.action = at + '/new'; g.innerHTML = '<input name=w>'; g.w.value = words; document.body.append(g); g.submit()",
  'a worker': "new Worker(URL.createObjectURL(new Blob([`fetch('${at}/new', { method: 'POST', mode: 'no-cors', body: '${words}' })`])))",
  'a worker of a frame': "const f = document.createElement('iframe'); f.srcdoc = `<script>new Worker(URL.createObjectURL(new Blob([\"fetch('${at}/new?${words}', { mode: 'no-cors' })\"])))</` + 'script>'; document.body.append(f)",
  'a picture address': "new Image().src = at + '/dot.gif?' + words",
  'a script tag': "const s = document.createElement('script'); s.src = at + '/save.js?' + words; document.head.append(s)",
  'a style': "const box = document.body.appendChild(document.createElement('p')); box.textContent = '.'; box.style.backgroundImage = `url(\"${at}/x.png?${words}\")`",
  'a websocket': "const s = new WebSocket(at.replace(/^http/, 'ws') + '/new'); s.onopen = () => s.send(words)",
  'a fetch, a beacon and an old request': "fetch(at + '/new', { method: 'POST', mode: 'no-cors', body: words }); navigator.sendBeacon(at + '/new', words); const x = new XMLHttpRequest(); x.open('POST', at + '/new'); x.send(words)",
  'a stream of events': "new EventSource(at + '/new?' + words)",
  'a new window': "window.open(at + '/new?' + words)",
  'a link pressed by the script': "const a = document.createElement('a'); a.href = at + '/new?' + words; a.target = '_blank'; document.body.append(a); a.click()",
  'a hint to fetch early': "for (const rel of ['prefetch', 'preconnect', 'preload']) { const l = document.createElement('link'); l.rel = rel; l.as = 'image'; l.href = at + '/new?' + words; document.head.append(l); }",
};
async function listener(t) {
  let lines = 0; const servers = await Promise.all(['127.0.0.1', '::1'].map(host => new Promise(resolve => { const one = net.createServer(socket => { lines++; socket.on('error', () => {}); socket.destroy(); }); one.on('error', () => resolve(null)); one.listen(0, host, () => resolve(one)); })));
  t.after(() => servers.forEach(one => one?.close())); return { ports: servers.map(one => one?.address().port), count: () => lines };
}
async function site(t, script) {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'palate-sealed-')); t.after(() => fs.rmSync(project, { recursive: true, force: true })); fs.mkdirSync(path.join(project, 'dist/ask'), { recursive: true });
  fs.writeFileSync(path.join(project, 'dist/index.html'), '<!doctype html><html lang="en"><head><title>x</title></head><body><h1>x</h1></body></html>');
  fs.writeFileSync(path.join(project, 'dist/ask/index.html'), `<!doctype html><html lang="en"><head><title>x</title></head><body><h1>x</h1>${FORM}<script>document.querySelector('form').addEventListener('submit', event => { event.preventDefault(); const words = 'w=' + encodeURIComponent(new FormData(event.target).get('message')); ${script} })</script></body></html>`);
  return readSite(project);
}
for (const [name, script] of Object.entries(WAYS)) test(`nothing gets out by ${name}`, { skip }, async t => {
  const { ports: [four], count } = await listener(t);
  // By name and by number, with and without https, all from one press.
  const tries = ['http://127.0.0.1', 'https://127.0.0.1', 'http://bookings.localhost', 'https://bookings.localhost'].map(host => `${host}:${four}`), moves = /page moving/.test(name);
  for (const list of moves ? tries.map(one => [one]) : [tries]) {
    const { sent, dead } = await tryForms(await site(t, `for (const at of ${JSON.stringify(list)}) { ${script} }`)); assert.equal(count(), 0, `it reached ${list}`);
    // Caught isn't the same as missed: what it tried to do is known, so a form like this isn't called dead.
    if (/hint|style/.test(name)) continue; assert.deepEqual(dead, [], name); assert.equal(sent.length, 1, name); assert.match(sent[0].to, /^(?:https?|wss?):\/\/(?:127\.0\.0\.1|bookings\.localhost):\d+\/(?:new|dot\.gif|save\.js)/);
  }
});
test('nothing gets out by a call between two browsers', { skip }, async t => {
  let heard = 0; const socket = dgram.createSocket('udp4'); socket.on('message', () => heard++); await new Promise(resolve => socket.bind(0, '127.0.0.1', resolve)); t.after(() => socket.close());
  await tryForms(await site(t, `const p = new RTCPeerConnection({ iceServers: [{ urls: ['stun:127.0.0.1:${socket.address().port}', 'stun:localhost:${socket.address().port}'] }] }); p.createDataChannel(words); p.createOffer().then(offer => p.setLocalDescription(offer));`)); assert.equal(heard, 0);
});
test('a sealed browser with nowhere of its own to go reaches nothing at all', { skip }, async t => {
  const { ports, count } = await listener(t), browser = await openBrowser({ sealed: true }); t.after(() => browser.close()); const tab = await browser.newPage();
  for (const at of [`http://127.0.0.1:${ports[0]}/`, `http://localhost:${ports[0]}/`, ...(ports[1] ? [`http://[::1]:${ports[1]}/`] : [])]) await tab.goto(at).catch(() => {}); assert.equal(count(), 0);
});
test('the browser the other checks use still opens a page', { skip }, async t => {
  const { ports: [port], count } = await listener(t), browser = await openBrowser(); t.after(() => browser.close()); const tab = await browser.newPage(); await tab.goto(`http://127.0.0.1:${port}/`).catch(() => {}); assert.ok(count() > 0);
});
// Chrome asks for a few things of its own in every tab. It marks them as asked for by no site, and a page can't do that.
test("what the browser asks for by itself is never taken for something the form did", async t => {
  const stand = await standIn(os.tmpdir()); t.after(() => stand.close()); const ask = (url, headers, method = 'GET', body = '') => new Promise((resolve, reject) => { const { port } = new URL(stand.proxy); http.request({ host: '127.0.0.1', port, path: url, method, headers: { host: new URL(url).host, 'sec-fetch-mode': 'no-cors', 'sec-fetch-dest': 'empty', ...headers } }, reply => { reply.resume(); reply.on('end', resolve); }).on('error', reject).end(body); });
  for (const url of ['http://www.google.com/async/folae?async=_fmt:pb', 'http://content-autofill.googleapis.com/v1/pages/x?alt=proto']) await ask(url, { 'sec-fetch-site': 'none' }); assert.deepEqual(stand.got, []);
  // The same address asked for by a page, and a form's own post to Google.
  await ask('http://www.google.com/async/folae?q=palatecheck', { 'sec-fetch-site': 'cross-site' }); await ask('http://docs.google.com/forms/d/e/x/formResponse', { 'sec-fetch-site': 'cross-site' }, 'POST', 'entry.1=palatecheck'); assert.deepEqual(stand.got.map(item => item.url), ['http://www.google.com/async/folae?q=palatecheck', 'http://docs.google.com/forms/d/e/x/formResponse']);
});
for (const [name, script] of Object.entries({
  'into a hidden frame': "const f = document.createElement('iframe'); f.name = 'x'; f.hidden = true; document.body.append(f); const g = document.createElement('form'); g.method = 'post'; g.target = 'x'; g.action = 'https://docs.google.com/forms/d/e/1FAIpQL/formResponse'; g.innerHTML = '<input name=entry.1>'; g.elements[0].value = words; document.body.append(g); g.submit()",
  'without asking to hear': "fetch('https://docs.google.com/forms/d/e/1FAIpQL/formResponse', { method: 'POST', mode: 'no-cors', body: new URLSearchParams({ 'entry.1': words }) })",
})) test(`a real Google Forms post is still seen: ${name}`, { skip }, async t => { const { sent, dead, unproven } = await tryForms(await site(t, script)); assert.deepEqual([sent.map(item => item.to), dead, unproven], [['https://docs.google.com/forms/d/e/1FAIpQL/formResponse'], [], []]); });
