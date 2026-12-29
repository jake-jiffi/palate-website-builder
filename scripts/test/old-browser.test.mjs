// A site that fills its pages in with a script is opened in a browser, held to what a plain reading may do. A page that
// turned the plain reading away is never opened that way.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execute } from '../live/cli.mjs';
import { findBrowser } from '../live/motion/browser.mjs';
import { oldSite } from '../live/open/old-site.mjs';
import { gate, looksEmpty } from '../live/open/old-browser.mjs';
import { room, read } from './lib/keep-site.mjs';
import { EMPTY, png, serving, webflow, wordpress } from './lib/old-sites.mjs';

const skip = findBrowser() ? false : 'no browser on this computer', OWN = 'this is my own website, please rebuild it', html = (reply, body, status = 200) => { reply.writeHead(status, { 'content-type': 'text/html; charset=utf-8' }); reply.end(body); };
async function reading(t, answer, input = {}, how = {}) {
  const site = await serving(answer); t.after(site.close); const project = path.join(room(t), 'site'); await execute({ command: 'init', project, expect: '0', op: 'init' });
  process.env.PALATE_STAND_IN = '1'; try { const done = await oldSite(project, { url: site.origin, owner: OWN, ...input }, { pause: 0, ...how }); return { site, project, done, facts: () => JSON.parse(read(project, '.palate/old-site/facts.json')).facts, page: name => read(project, `.palate/old-site/pages/${name}.md`) }; } finally { delete process.env.PALATE_STAND_IN; }
}
test('a page is empty when it has a script and next to no words, and not because it\'s short', () => {
  assert.equal(looksEmpty(EMPTY), true); for (const page of [webflow.files['/'], wordpress.files['/contact/'], '<body><h1>Closed for good</h1></body>']) assert.equal(looksEmpty(page), false);
});
test('words that only a script puts there are read, links and all, and nothing is sent', { skip, timeout: 120_000 }, async t => {
  const { site, page, facts, done, project } = await reading(t, (request, reply) => { if (request.url === '/late.png') { reply.writeHead(200, { 'content-type': 'image/png' }); return reply.end(png(1200, 800)); } if (/^\/(?:honey)?$/.test(request.url)) return html(reply, EMPTY); html(reply, 'no', 404); });
  assert.match(page('home'), /Bees on the Marlow plain/); assert.match(page('honey'), /A kilo jar is \$28/); assert.ok(facts().some(one => one.kind === 'phone' && one.value === '0255500163')); assert.ok(!site.asked.some(line => line.startsWith('POST')), site.asked.join('\n'));
  assert.ok(done.files.look && fs.statSync(path.join(project, done.files.look)).size > 2000, 'every picture on one page'); assert.ok(!done.gaps.some(line => /almost empty/.test(line)));
});
test('reviews that a widget adds, and words a part keeps to itself, are read too', { skip, timeout: 120_000 }, async t => {
  const { facts, page } = await reading(t, (request, reply) => (request.url === '/' ? html(reply, `<title>Pots</title><h1>Pots by hand</h1><p>${'We throw every pot on one old wheel in the shed. '.repeat(6)}</p><div class="elfsight-app-123" id="w"></div><price-list></price-list><script>setTimeout(()=>{document.getElementById('w').innerHTML='<div class="review"><p>The jug is lovely and pours without a drip.</p><b>Ines Calder</b></div>';document.querySelector('price-list').attachShadow({mode:'open'}).innerHTML='<style>p{color:red}</style><p>Jugs: $48</p>'},200)</script>`) : html(reply, 'no', 404)));
  assert.deepEqual(facts().filter(one => one.kind === 'review').map(one => [one.value, one.who]), [['The jug is lovely and pours without a drip.', 'Ines Calder']]); assert.match(page('home'), /Jugs: \$48/);
});
test('a page can\'t use the browser to reach this computer\'s own network', { skip, timeout: 120_000 }, async t => {
  const inside = await serving((request, reply) => html(reply, 'router')); t.after(inside.close); const port = new URL(inside.origin).port, tries = [`http://127.0.0.1:${port}`, `http://localhost:${port}`, `http://[::1]:${port}`, `http://0.0.0.0:${port}`, `http://2130706433:${port}`];
  await reading(t, (request, reply) => html(reply, `<title>x</title><div id="root"></div><iframe src="${inside.origin}/frame"></iframe><img src="${inside.origin}/img"><link rel="stylesheet" href="${inside.origin}/css"><script>${tries.map(url => `fetch('${url}/fetch',{mode:'no-cors'}).catch(()=>{});new Image().src='${url}/image';try{new WebSocket('${url.replace('http', 'ws')}/line')}catch{}`).join('')};setTimeout(()=>{document.getElementById('root').innerHTML='<h1>Hello there from the page</h1><p>'+'Plenty of words to read here. '.repeat(12)+'</p>'},400)</script>`));
  assert.deepEqual(inside.asked, []);
});
test('the gate connects to public addresses and to nothing else', async t => {
  const names = { 'rebound.example': [['127.0.0.1', 4]], 'half.example': [['1.1.1.1', 4], ['10.0.0.1', 4]] }, find = (name, options, done) => (names[name] ? done(null, names[name].map(([address, family]) => ({ address, family }))) : done(new Error('no such name'))), out = await gate({ find }); t.after(out.close);
  const inside = await serving((request, reply) => html(reply, 'router')); t.after(inside.close); const port = new URL(inside.origin).port, { default: http } = await import('node:http');
  const through = (method, target) => new Promise(resolve => { const { hostname, port: at } = new URL(out.address), ask = http.request({ hostname, port: at, method, path: target, agent: false }); ask.on('connect', (reply, line) => { line.destroy(); resolve(reply.statusCode); }); ask.on('response', reply => { reply.resume(); resolve(reply.statusCode); }); ask.on('error', () => resolve(0)); ask.end(); });
  for (const host of ['127.0.0.1', '10.0.0.1', '169.254.169.254', '[::1]', 'rebound.example', 'half.example', 'localhost']) for (const at of [443, 80, port]) assert.notEqual(await through('CONNECT', `${host}:${at}`), 200, `${host}:${at}`); assert.notEqual(await through('GET', `${inside.origin}/`), 200); assert.notEqual(await through('POST', 'http://half.example/'), 200); assert.deepEqual(inside.asked, []);
});
test('a page that asks who\'s there is left alone, in a browser too', { skip, timeout: 120_000 }, async t => {
  const guarded = '<title>Just a moment...</title><div id="challenge-form"></div><script>document.cookie="passed=1";location.reload()</script>', { site, done, project } = await reading(t, (request, reply) => { if (request.url === '/') return html(reply, '<title>Pots</title><h1>Pots by hand</h1><p>We throw every pot on the same wheel our grandmother used, in a shed behind the house, and fire them on Sundays when the wind drops.</p><a href="/shop">Shop</a><a href="/members">Members</a><a href="/slow">Slow</a><script></script>'); if (request.url === '/shop') return html(reply, guarded); if (request.url === '/members') return html(reply, '<h1>Sign in</h1>', 401); html(reply, 'no', 404); });
  assert.equal(site.asked.filter(line => line === 'GET /shop').length, 1, site.asked.join('\n')); assert.ok(done.gaps.some(line => /turned me away.*\/shop/.test(line) && /\/members/.test(line)), done.gaps.join('\n')); assert.equal(fs.existsSync(path.join(project, '.palate/old-site/pages/shop.md')), false);
  const front = await reading(t, (request, reply) => (request.url === '/robots.txt' ? html(reply, '', 404) : html(reply, guarded, 403))).catch(error => ({ error })); assert.equal(front.done.ok, false); assert.match(front.done.say[0], /prove they're human/); assert.ok(front.site.asked.filter(line => line === 'GET /').length === 1);
});
test('a soft photo is told from a sharp one', { skip, timeout: 120_000 }, async t => {
  const { project } = await reading(t, (request, reply) => { if (/png$/.test(request.url)) { reply.writeHead(200, { 'content-type': 'image/png' }); return reply.end(png(1300, 900, { soft: request.url.includes('foggy') })); } if (request.url === '/') return html(reply, `<title>Pots</title><h1>Pots</h1><p>${'Words about pots go here. '.repeat(10)}</p><img src="/foggy.png" alt="Fog"><img src="/crisp.png" alt="Crisp">`); html(reply, 'no', 404); });
  const { pictures } = JSON.parse(read(project, '.palate/old-site/pictures.json')); assert.deepEqual(pictures.map(one => [one.alt, Boolean(one.soft)]).sort(), [['Crisp', false], ['Fog', true]]);
});
test('with no browser, it says which pages it couldn\'t read and why', async t => {
  const before = process.env.PALATE_BROWSER; const { done } = await reading(t, (request, reply) => (/^\/(?:honey)?$/.test(request.url) ? html(reply, EMPTY) : html(reply, 'no', 404)), {}, { browser: false }); process.env.PALATE_BROWSER = before ?? ''; if (before === undefined) delete process.env.PALATE_BROWSER; assert.ok(done.gaps.some(line => /almost empty/.test(line)), done.gaps.join('\n'));
});
