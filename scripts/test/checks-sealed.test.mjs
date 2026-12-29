// `look` and `motion check` press things: menus, tabs, forms, the signature moment. Nothing any of that does may
// reach anybody. And a page that's only being looked at may fetch what it shows, and not send or count a visit.
// A listener stands where every address here leads, and writes down what arrives.
import test from './lib/counted.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { look } from '../live/look.mjs';
import { motionCheck } from '../live/motion/check.mjs';
import { findBrowser } from '../live/motion/browser.mjs';

const skip = findBrowser() ? false : 'no Chrome, Edge or Brave on this computer';
/** Counts every line opened to it, whatever is said on it, so https needs no certificate to be caught. */
async function listener(t) {
  let lines = 0; const server = net.createServer(socket => { lines += 1; socket.on('error', () => {}); socket.destroy(); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); t.after(() => server.close());
  const { port } = server.address(); return { at: ['http://127.0.0.1', 'https://127.0.0.1', 'http://shop.localhost', 'https://shop.localhost'].map(host => `${host}:${port}`), count: () => lines };
}
const WAYS = {
  'a new frame': "const f = document.createElement('iframe'); f.src = at + '/new'; document.body.append(f)",
  'a worker': "new Worker(URL.createObjectURL(new Blob([`fetch('${at}/new', { method: 'POST', mode: 'no-cors', body: 'x' })`])))",
  'a picture': "new Image().src = at + '/dot.gif'",
  'a script': "const s = document.createElement('script'); s.src = at + '/save.js'; document.head.append(s)",
  'a websocket': "new WebSocket(at.replace(/^http/, 'ws') + '/new')",
  'a fetch and a beacon': "fetch(at + '/new', { method: 'POST', mode: 'no-cors', body: 'x' }); navigator.sendBeacon(at + '/new', 'x')",
  'the page moving away': "location.href = at + '/new'",
};
const go = (list, script) => `(() => { for (const at of ${JSON.stringify(list)}) { ${script} } })()`;
/** One page with everything on it that gets pressed. `out` runs on each press, and never as the page opens. */
const PRESSED = out => `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Pell Bikes</title><style>body{margin:0;font:20px/1.5 Georgia;color:#222}button,input,a{min-height:48px;min-width:48px;font:inherit}nav a{display:block;padding:1rem}section{padding:3rem 1rem}#s{height:70vh;background:#1d3a2f;color:#fff}#s.on{background:#e9b44c}</style></head><body>
<header><button type="button" aria-expanded="false" aria-controls="m" onclick="const m=document.querySelector('#m');m.hidden=!m.hidden;out()">Menu</button><nav id="m" hidden><a href="/a/">Repairs</a><a href="/b/">Hire</a></nav></header>
<main><h1>Bikes put right by Friday</h1><section id="s" data-signature="the wheel turning"><button type="button" onclick="document.querySelector('#s').classList.toggle('on');out()">Turn the wheel</button></section>
<section><button type="button" onclick="document.querySelector('#h').hidden=false;out()">Opening hours</button><p id="h" hidden>Eight until four, Monday to Friday.</p></section>
<form novalidate><label>Your name <input name="name"></label><p role="status"></p><button>Send it</button></form></main>
<script>const out = () => { ${out} }; document.querySelector('form').addEventListener('submit', event => { event.preventDefault(); document.querySelector('[role="status"]').textContent = 'Add your name.'; out(); });</script></body></html>`;
function site(t, html) { const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'palate-checks-'))); t.after(() => fs.rmSync(project, { recursive: true, force: true })); fs.mkdirSync(path.join(project, 'dist')); fs.writeFileSync(path.join(project, 'dist/index.html'), html); return project; }

for (const [name, script] of Object.entries(WAYS)) {
  test(`look presses menus and forms, and nothing gets out by ${name}`, { skip }, async t => {
    const { at, count } = await listener(t), result = await look(site(t, PRESSED(go(at, script)))); assert.equal(count(), 0);
    if (!/moving/.test(name)) assert.deepEqual(result.accessibility.with, ['the menu open', "the form's mistakes showing"], 'and it did press them');
  });
  test(`motion check presses buttons and the signature, and nothing gets out by ${name}`, { skip }, async t => {
    const { at, count } = await listener(t), result = await motionCheck(site(t, PRESSED(go(at, script))), { parts: ['words', 'moment'] }); assert.equal(count(), 0);
    if (!/moving/.test(name)) { assert.ok(result.measured.signature.computer.tap > 0, 'and it did press the signature'); assert.ok(![...result.problems, ...result.unsure].some(item => item.code !== 'hidden-without-script' && /Eight until four/.test(item.says)), 'and the button that shows the hours'); }
  });
}

/** Another site that answers, and writes down what it was asked. */
async function other(t) { const got = []; const server = http.createServer((request, response) => { got.push(`${request.method} ${request.url}`); response.setHeader('access-control-allow-origin', '*'); response.setHeader('access-control-allow-headers', '*'); response.setHeader('content-type', /svg/.test(request.url) ? 'image/svg+xml' : 'text/plain'); response.end(/svg/.test(request.url) ? '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#1d3a2f"/></svg>' : ''); }); server.on('upgrade', (request, socket) => { got.push(`SOCKET ${request.url}`); socket.destroy(); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); t.after(() => { server.closeAllConnections(); server.close(); }); return { at: `http://localhost:${server.address().port}`, got }; }
const OPENS = (at, more = '') => `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Pell Bikes</title></head><body><main><h1>Bikes put right by Friday</h1><img alt="A bike" width="300" height="200" src="${at}/bike.svg">${more}</main><script>
fetch('${at}/fetch', { method: 'POST', mode: 'no-cors', body: 'x' }); navigator.sendBeacon('${at}/beacon', 'x'); const x = new XMLHttpRequest(); x.open('POST', '${at}/xhr'); x.send('x'); new WebSocket('${at.replace('http', 'ws')}/socket');
new Worker(URL.createObjectURL(new Blob(["fetch('${at}/worker', { method: 'POST', mode: 'no-cors', body: 'x' })"])));
const h = document.createElement('iframe'); h.name = 'h'; h.hidden = true; const g = document.createElement('form'); g.hidden = true; g.method = 'post'; g.action = '${at}/form'; g.target = 'h'; document.body.append(h, g); g.submit(); new Image().src = '${at}/google-analytics/collect?v=2';</script></body></html>`;
for (const [name, act] of Object.entries({ look: look, 'motion check': project => motionCheck(project, { parts: ['words', 'rest', 'load', 'speed'] }) })) test(`a page that is only looked at shows its pictures and sends nothing, in ${name}`, { skip }, async t => {
  const { at, got } = await other(t), result = await act(site(t, OPENS(at))); assert.deepEqual([...new Set(got)], ['GET /bike.svg'], 'only what it shows'); assert.match(result.held, /localhost.*Palate/s); assert.match(result.held, /not the site's/);
});
test('a page with nothing to hold back says nothing about it', { skip }, async t => { assert.equal((await look(site(t, OPENS('http://x').replace(/<script>[^]*<\/script>/, '').replace(/<img[^>]*>/, '')))).held, undefined); });

const PRIVACY = at => PRESSED('').replace('</main>', `</main><button type="button" class="privacy-again" onclick="document.querySelector('#p').hidden=false">Privacy choices</button><section id="p" class="privacy" aria-label="Privacy choices"><p>Can we count your visit?</p><button type="button" onclick="new Image().src='${at}/said-yes';document.body.dataset.said='yes'">Yes, that's fine</button><button type="button" onclick="document.body.dataset.said='no';this.parentElement.hidden=true">No, thanks</button></section><div id="cookie-bar"><button type="button" onclick="document.body.dataset.said='yes';document.querySelector('main').remove()">Accept all</button></div>`);
test('privacy and cookie choices are the visitor\'s, so neither check answers one', { skip }, async t => {
  const { at, got } = await other(t), project = site(t, PRIVACY(at)), seen = await look(project), moved = await motionCheck(project, { parts: ['words'] }); assert.deepEqual(got, []);
  // "Accept all" takes the page away here, so words lost after it was pressed would say so.
  assert.deepEqual(moved.problems.filter(item => /Bikes put right|Send it/.test(item.says)), []); assert.ok(seen.accessibility.with.includes('the menu open'));
});
test('a button that needs somewhere else is not called broken: it says where it goes, and to try it by hand', { skip }, async t => {
  const book = PRESSED('').replace('<h1>', "<button type=\"button\" aria-expanded=\"false\" aria-controls=\"w\" onclick=\"fetch('https://times.example/api').then(r=>r.json()).then(d=>{if(d.times)document.querySelector('#w').hidden=false})\">Pick a time</button><div id=\"w\" hidden><p>Choose a morning or an afternoon with us.</p></div><h1>").replace("onclick=\"document.querySelector('#s').classList.toggle('on');out()\"", "onclick=\"fetch('https://wheel.example/turn').then(r=>r.json()).then(d=>{if(d.angle)document.querySelector('#s').classList.toggle('on')})\"");
  const result = await motionCheck(site(t, book), { parts: ['words', 'moment'] }), all = [...result.problems, ...result.unsure, ...result.notes]; assert.ok(!result.problems.some(item => /signature|keyboard|mouse|Choose a morning/.test(`${item.code} ${item.says}`)), JSON.stringify(result.problems.map(item => item.says)));
  const said = all.filter(item => item.code === 'reaches-outside').map(item => item.says).join(' '); assert.match(said, /times\.example/); assert.match(said, /wheel\.example/); assert.match(said, /Try it by hand|try it by hand/);
});
