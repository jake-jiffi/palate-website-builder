// The old site is somebody else's computer. It can be slow, endless or hostile, and none of that may cost the
// owner the rest of the reading, or make this computer ask its own network for anything.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import zlib from 'node:zlib';

import { isPublic, outside } from '../live/open/outside.mjs';
import { oldSite, readOld, LIST } from '../live/open/old-site.mjs';
import { finished, room, read, write } from './lib/keep-site.mjs';

const servers = []; test.after(() => { for (const one of servers) { one.closeAllConnections(); one.close(); } });
async function serve(answer) { const asked = [], server = http.createServer((request, reply) => { asked.push(request.url); answer(request, reply); }); servers.push(server); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); return { origin: `http://127.0.0.1:${server.address().port}`, asked }; }
const page = (title, links = '') => `<title>${title}</title><h1>${title}</h1>${links}`, html = (reply, body, status = 200, more = {}) => { reply.writeHead(status, { 'content-type': 'text/html', ...more }); reply.end(body); };
/** Reading a stand-in on this computer: only its own address is let through, as it would be for a public one. */
const bench = async work => { process.env.PALATE_STAND_IN = '1'; try { return await work(); } finally { delete process.env.PALATE_STAND_IN; } };

test('an address on this computer or its network is never public', () => {
  for (const ip of ['127.0.0.1', '127.9.9.9', '0.0.0.0', '10.0.0.1', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '192.0.0.1', '198.18.0.1', '224.0.0.1', '240.0.0.1', '255.255.255.255', '::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:a00:1', '::7f00:1', '64:ff9b::7f00:1', '64:ff9b::a9fe:a9fe', '2002:7f00:1::', '2001:0:1::1', '2001:db8::1', 'nonsense', '']) assert.equal(isPublic(ip), false, ip);
  for (const ip of ['1.1.1.1', '172.15.0.1', '172.32.0.1', '100.63.0.1', '100.128.0.1', '169.253.0.1', '192.167.1.1', '203.0.114.1', '2606:4700::1111', '64:ff9b::101:101']) assert.equal(isPublic(ip), true, ip);
});
test('a private address is refused before anything is asked, however it is written', async () => {
  const inside = await serve((request, reply) => html(reply, page('Router'))), port = new URL(inside.origin).port;
  for (const url of [inside.origin, `http://localhost:${port}/`, `http://2130706433:${port}/`, `http://0x7f.1:${port}/`, `http://[::1]:${port}/`, `http://[::ffff:127.0.0.1]:${port}/`, `http://127.1:${port}/`]) { await assert.rejects(outside(url), { code: 'PRIVATE' }, url); const { pages, why } = await readOld(url); assert.deepEqual(pages, []); assert.match(why, /private/); }
  assert.deepEqual(inside.asked, []);
});
test('a name that leads to a private address is refused when it is looked up, and again on every hop', async () => {
  const inside = await serve((request, reply) => html(reply, page('Router'))), port = new URL(inside.origin).port, names = { 'rebound.example': [['127.0.0.1', 4]], 'half.example': [['1.1.1.1', 4], ['10.0.0.1', 4]], 'six.example': [['fe80::1', 6]] }, find = (name, options, done) => done(null, names[name].map(([address, family]) => ({ address, family })));
  for (const name of Object.keys(names)) await assert.rejects(outside(`http://${name}:${port}/`, { find }), { code: 'PRIVATE' }, name); assert.deepEqual(inside.asked, []);
  const outer = await serve((request, reply) => { reply.writeHead(302, { location: request.url === '/file' ? 'file:///etc/passwd' : request.url === '/user' ? 'http://a:b@old.example/' : `${inside.origin}/admin` }); reply.end(); });
  await assert.rejects(outside(`${outer.origin}/`, { bench: outer.origin }), { code: 'PRIVATE' }); await assert.rejects(outside(`${outer.origin}/file`, { bench: outer.origin }), /isn't a web address/); await assert.rejects(outside(`${outer.origin}/user`, { bench: outer.origin }), /isn't a web address/); assert.deepEqual(inside.asked, []);
  const round = await serve((request, reply) => { reply.writeHead(302, { location: '/again' }); reply.end(); }); await assert.rejects(outside(round.origin, { bench: round.origin }), /sends people round/); assert.ok(round.asked.length < 10);
});
test('an old site that points at this computer\'s network gets no request sent there', async () => {
  const inside = await serve((request, reply) => html(reply, page('Router'))), old = await serve((request, reply) => {
    if (request.url === '/robots.txt') return html(reply, `Sitemap: ${inside.origin}/robots-map.xml\nSitemap: ${old.origin}/map.xml`); if (request.url === '/map.xml') return html(reply, `<?xml version="1.0"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${inside.origin}/inner.xml</loc></sitemap></sitemapindex>`);
    if (request.url === '/moved') { reply.writeHead(301, { location: `${inside.origin}/admin` }); return reply.end(); } html(reply, page('Old', `<a href="/moved">x</a><a href="${inside.origin}/link">y</a>`));
  });
  const { pages } = await bench(() => readOld(old.origin)); assert.deepEqual(inside.asked, []); assert.ok(pages.some(one => one.from === '/moved'), 'its address is still kept');
});
test('one stalled page and one that never ends cost nothing but their own titles', async t => {
  const old = await serve((request, reply) => {
    if (request.url === '/') return html(reply, page('Old', '<a href="/slow">s</a><a href="/endless">e</a><a href="/bomb">b</a><a href="/good">g</a><a href="/cut">c</a>')); if (request.url === '/good') return html(reply, page('Good')); if (request.url === '/cut') { reply.writeHead(200, { 'content-type': 'text/html', 'content-length': '900' }); reply.write('<title>Cut'); return setTimeout(() => reply.destroy(), 30); }
    if (request.url === '/slow') { reply.writeHead(200, { 'content-type': 'text/html' }); return reply.write('<title>'); } if (request.url === '/bomb') return html(reply, zlib.gzipSync(Buffer.alloc(60_000_000, 32)), 200, { 'content-encoding': 'gzip' });
    if (request.url === '/endless') { reply.writeHead(200, { 'content-type': 'text/html' }); reply.write(page('Endless')); const more = () => { while (!reply.destroyed && reply.write(' '.repeat(65536))); }; reply.on('drain', more); return more(); } reply.writeHead(404); reply.end();
  });
  const project = await finished(room(t)), held = process.memoryUsage().rss, began = Date.now(), done = await bench(() => oldSite(project, { url: old.origin }, { each: 1500 })); assert.ok(Date.now() - began < 15000); assert.ok(process.memoryUsage().rss - held < 200_000_000, 'nothing is held past the limit');
  const list = JSON.parse(read(project, LIST)); assert.deepEqual(list.pages.map(one => one.from).sort(), ['/', '/bomb', '/cut', '/endless', '/good', '/slow']); assert.equal(list.pages.find(one => one.from === '/good').title, 'Good'); assert.equal(list.pages.find(one => one.from === '/endless').title, 'Endless'); assert.match(done.say.join(' '), /2 pages didn't open, so I went by their addresses: \/(?:slow|cut), \/(?:slow|cut)\./);
});
test('a home page that stalls is said in plain words, and time runs out for the whole reading too', async () => {
  const slow = await serve((request, reply) => { reply.writeHead(200, { 'content-type': 'text/html' }); reply.write('<title>'); }); assert.match((await bench(() => readOld(slow.origin, { each: 300 }))).why, /took too long/);
  const away = await serve((request, reply) => { reply.writeHead(301, { location: 'https://somewhere-else.example/' }); reply.end(); }); assert.match((await bench(() => readOld(away.origin))).why, /sends people on to somewhere-else\.example/);
  const many = await serve((request, reply) => (request.url === '/' ? html(reply, page('Old', Array.from({ length: 40 }, (_, n) => `<a href="/p${n}">x</a>`).join(''))) : request.url.startsWith('/p') ? setTimeout(() => html(reply, page(request.url)), 300) : html(reply, '', 404)));
  const began = Date.now(), read = await bench(() => readOld(many.origin, { all: 1000 })); assert.ok(Date.now() - began < 3000); assert.equal(read.pages.length, 41); assert.equal(read.short, true);
});
test('addresses told apart by a number are kept, named and not called forwarded', async t => {
  const pages = { '/': page('Home', '<a href="/?page_id=12">About</a><a href="/?page_id=14&utm_source=x">P</a><a href="/?p=9">n</a><a href="/?s=find">s</a><a href="/item.php?id=3&ref=nav">i</a><a href="/item.php?id=4">i</a><a href="/news/?page=2">2</a><a href="/news/?replytocom=5#respond">r</a>'), '/?page_id=12': page('About us'), '/?page_id=14': page('Prices'), '/item.php?id=3': page('Wing chair'), '/item.php?id=4': page('Stool'), '/item.php': page('Items'), '/news': page('News') };
  const old = await serve((request, reply) => { if (request.url === '/?p=9') { reply.writeHead(301, { location: '/a-new-bench/' }); return reply.end(); } if (request.url === '/a-new-bench/') return html(reply, page('A new bench')); const body = pages[request.url]; html(reply, body || 'no', body ? 200 : 404); });
  const project = await finished(room(t)), done = await bench(() => oldSite(project, { url: old.origin })), list = JSON.parse(read(project, LIST)).pages.map(one => `${one.from} ${one.title}`).sort();
  assert.deepEqual(list, ['/ Home', '/?page_id=12 About us', '/?page_id=14 Prices', '/a-new-bench A new bench', '/item.php Items', '/item.php?id=3 Wing chair', '/item.php?id=4 Stool', '/news News']);
  assert.match(done.say.join(' '), /4 old addresses end in something like \?page_id=12, which a page here can't be told apart by\. For now 2 open your home page, not the page people wanted, so I haven't counted them as kept\. Some hosts can't send them on/); for (const [host, says] of [['Cloudflare', /Cloudflare, can't send them on/], ['netlify', /Netlify, doesn't show a way/], ['vercel', /Vercel, may be able to.*Shall I try it\?/]]) { const state = JSON.parse(read(project, 'palate.project.json')); write(project, 'palate.project.json', JSON.stringify({ ...state, release: { host, url: 'https://x.example/' } })); assert.match((await oldSite(project, {})).say.join(' '), says, host); write(project, 'palate.project.json', JSON.stringify(state)); } assert.match(done.byNumber.join('\n'), /\/\?page_id=12 \("About us"\) -> \/about\//); assert.match(done.next, /has.*query/); assert.doesNotMatch(read(project, 'src/redirects.json'), /\?/); assert.doesNotMatch(done.forwards.join(), /\?/);
  await assert.rejects(oldSite(project, { send: { '/?page_id=12': '/about/' } }), /can't be forwarded from the site's own list/); assert.equal((await oldSite(project, { drop: ['/?page_id=12'] })).say.join(' ').includes('3 old addresses'), true);
});
test('a big old site is read whole, and one past the limit says so', async t => {
  const map = (from, count) => `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${Array.from({ length: count }, (_, n) => `<url><loc>https://old.example/p${from + n}/</loc></url>`).join('')}</urlset>`, site = count => async url => { const { pathname } = new URL(url); return pathname === '/' ? new Response(page('Old'), { headers: { 'content-type': 'text/html' } }) : pathname === '/sitemap.xml' ? new Response(map(0, count)) : new Response('no', { status: 404 }); };
  const project = await finished(room(t)); assert.match((await oldSite(project, { url: 'https://old.example' }, { get: site(3500), look: 3 })).say[0], /Your old site has 3501 pages/); const huge = await oldSite(project, { url: 'https://old.example' }, { get: site(5200), look: 3 }); assert.match(huge.say[0], /Your old site has more than 5000 pages, and I've listed the first 5000/); assert.equal(JSON.parse(read(project, LIST)).more, true);
});
