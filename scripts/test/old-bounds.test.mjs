// Whose site it is comes from a person or isn't recorded. Reading stays on the address that was given: nothing beside
// it on a shared host, nothing above it, and nowhere it's sent on to. And no old link is sent to a page that's a guess.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execute } from '../live/cli.mjs';
import { help } from '../live/help.mjs';
import { audit } from '../live/audit/index.mjs';
import { readState } from '../live/project.mjs';
import { findBrowser } from '../live/motion/browser.mjs';
import { grouped, homeOf, nearest, oldSite, readOld, wordsIn } from '../live/open/old-site.mjs';
import { finished, room, read, write } from './lib/keep-site.mjs';
import { png, serving } from './lib/old-sites.mjs';

const html = (title, links = []) => `<title>${title}</title><h1>${title}</h1><p>A few words about ${title}, for anybody passing by.</p>${links.map(to => `<a href="${to}">x</a>`).join('')}`;
/** Several hosts at once, answering and forwarding as `outside` does. `asked` is every address that was wanted. */
function hosts(pages) {
  const asked = [], get = async (address, { stay = () => true } = {}) => { let url = new URL(address); for (let hop = 0; hop < 5; hop++) { if (!stay(url.hostname, url)) throw Object.assign(new Error(`it sends people on to ${url.hostname}${url.pathname}`), { code: 'ELSEWHERE' }); asked.push(url.href); const found = pages[url.href] ?? pages[url.href.replace(/\/$/, '')]; if (found?.to) { url = new URL(found.to, url); continue; } return { ok: found !== undefined, status: found === undefined ? 404 : 200, url: url.href, headers: { get: () => 'text/html' }, body: [Buffer.isBuffer(found) ? found : Buffer.from(found ?? 'no')] }; } };
  return { asked, get };
}
const fresh = async t => { const project = path.join(room(t), 'site'); await execute({ command: 'init', project, expect: '0', op: 'init' }); return project; }, list = project => JSON.parse(read(project, '.palate/old-site.json')), quick = { browser: false, pause: 0 };
const one = () => hosts({ 'https://pots.example': html('Pots', ['/a']), 'https://pots.example/a': html('About pots') });

test('whose site it is gets asked once, and nothing is copied until a person has answered', async t => {
  const project = await fresh(t), { get, asked } = one(), url = 'https://pots.example', first = await oldSite(project, { url }, { get, ...quick }); assert.equal(first.ask.length, 1); assert.match(first.ask[0].question, /your (?:own )?website.*permission/i); assert.equal(list(project).kept, undefined); assert.equal(fs.existsSync(path.join(project, '.palate/old-site')), false);
  const again = await oldSite(project, { url }, { get, ...quick }); assert.equal(again.ask, undefined, 'asked once'); assert.match(again.next, /"request"/); assert.ok(asked.length);
  await oldSite(project, { url, owner: 'yes' }, { get, ...quick }); assert.deepEqual([list(project).kept.by, list(project).kept.words], ['owner', 'yes'], 'a plain yes is enough, and is kept as it was said');
});
test('with nobody there it goes on the request itself, says so, and keeps exactly those words', async t => {
  const project = await fresh(t), { get } = one(), words = 'Rebuild  https://pots.example for me, and make it "much" better!', done = await oldSite(project, { url: 'https://pots.example', request: words }, { get, ...quick });
  assert.deepEqual([list(project).kept.by, list(project).kept.words], ['request', words]); assert.match(done.say.join(' '), /Nobody has said whose website this is.*your own request/); assert.ok(done.say.join(' ').includes(words)); assert.match(read(project, '.palate/old-site/START.md'), /Nobody has said whose/); assert.ok(read(project, '.palate/old-site/START.md').includes(words));
  // The answer can come later, by itself.
  await oldSite(project, { owner: 'It is mine, yes' }, { get, ...quick }); assert.deepEqual([list(project).kept.by, list(project).kept.words], ['owner', 'It is mine, yes']);
});
test('a request alone keeps to robots.txt, as permission does', async t => {
  for (const [key, reads] of [['request', false], ['permission', false], ['owner', true]]) { const project = await fresh(t), { get, asked } = hosts({ 'https://pots.example': html('Pots', ['/staff']), 'https://pots.example/staff': html('Staff'), 'https://pots.example/robots.txt': 'User-agent: *\nDisallow: /staff' }); await oldSite(project, { url: 'https://pots.example', [key]: 'please rebuild this site' }, { get, ...quick }); assert.equal(asked.includes('https://pots.example/staff'), reads, key); }
});
test('the tool never supplies the words, and turns away a blank or a stand-in for them', async t => {
  const project = await fresh(t), { get } = one(); for (const owner of ['', ' ', '...', '<their words>', '<what they said>', 'n/a', true, null]) await assert.rejects(oldSite(project, { url: 'https://pots.example', owner }, { get, ...quick }), /their (?:own )?words|a person/i, String(owner)); await assert.rejects(oldSite(project, { url: 'https://pots.example', owner: 'yes', request: 'rebuild this site please' }, { get, ...quick }), /one of/);
  assert.equal(fs.existsSync(path.join(project, '.palate/old-site.json')), false); const told = help('old-site'); assert.match(told, /word for word/); assert.doesNotMatch(told, /"(?:owner|permission|request)":"(?!<)/, 'no ready-made answer to copy');
});
test('one site ends where its own address does, on every host that keeps many', () => {
  const at = url => { const { base, builder } = homeOf(new URL(url)); return builder ? 'the builder\'s own' : base; };
  for (const [url, base] of [['https://www.wix.com/demone2/plumber', '/demone2/plumber'], ['https://nell.wixsite.com/pots', '/pots'], ['https://nell.wixsite.com/pots/about', '/pots'], ['https://sites.google.com/view/nells-pots/home', '/view/nells-pots'], ['https://sites.google.com/a/pots.example/shop/x', '/a/pots.example/shop'], ['https://nell.github.io/pots/', '/pots'], ['https://nell.github.io/', ''], ['https://nell.github.io/index.html', ''], ['https://nell.squarespace.com/about', ''], ['https://nells-pots.webflow.io/', ''], ['https://nell.wordpress.com/2020/01/hello', ''], ['https://pots.example/about', '']]) assert.equal(at(url), base, url);
  for (const url of ['https://www.wix.com/', 'https://www.squarespace.com/templates', 'https://webflow.com/templates', 'https://wordpress.com/', 'https://wordpress.org/themes', 'https://sites.google.com/', 'https://nell.wixsite.com/', 'https://webflow.io/', 'https://github.io']) assert.equal(at(url), 'the builder\'s own', url);
});
test('on a shared host nothing beside or above the site is asked for, whatever it links to', async t => {
  for (const [site, beside] of [['https://www.wix.com/demone2/plumber', ['https://www.wix.com/', 'https://www.wix.com/demone2/', 'https://www.wix.com/demone2/plumber-two', 'https://www.wix.com/pricing', 'https://nell.wix.com/x']], ['https://nell.wixsite.com/pots', ['https://nell.wixsite.com/', 'https://nell.wixsite.com/cakes', 'https://bob.wixsite.com/pots', 'https://nell.wixsite.com/pots-two']], ['https://sites.google.com/view/pots', ['https://sites.google.com/', 'https://sites.google.com/view/cakes', 'https://sites.google.com/view/']], ['https://nell.github.io/pots', ['https://nell.github.io/', 'https://nell.github.io/cakes']], ['https://pots.squarespace.com', ['https://www.squarespace.com/', 'https://cakes.squarespace.com/', 'https://squarespace.com/']], ['https://pots.webflow.io', ['https://webflow.io/', 'https://cakes.webflow.io/', 'https://webflow.com/']], ['https://pots.wordpress.com', ['https://wordpress.com/', 'https://cakes.wordpress.com/']]]) {
    const root = new URL(site).origin, many = [...beside, ...beside, ...beside], { get, asked } = hosts({ [site]: html('Pots', [`${site}/visit`, ...many]), [`${site}/visit`]: html('Visit', many), [`${root}/robots.txt`]: `User-agent: *\nSitemap: ${root}/sitemap.xml\nSitemap: ${beside[0]}sitemap.xml`, [`${root}/sitemap.xml`]: `<urlset>${[site, ...beside].map(url => `<url><loc>${url}</loc></url>`).join('')}</urlset>`, ...Object.fromEntries(beside.map(url => [url, html('Neighbour')])) });
    const project = await fresh(t); await oldSite(project, { url: site, owner: 'this one is mine' }, { get, ...quick }); const own = url => url === site || url === `${site}/` || url.startsWith(`${site}/`) || url === `${root}/robots.txt`; assert.deepEqual(asked.filter(url => !own(url)), [], site); assert.ok(asked.includes(`${site}/visit`), site);
  }
  const { get, asked } = hosts({}), project = await fresh(t), done = await oldSite(project, { url: 'https://www.wix.com/', owner: 'this one is mine' }, { get, ...quick }); assert.equal(done.ok, false); assert.match(done.say[0], /belongs to the company/); assert.deepEqual(asked, []);
});
test('a page that sends people to another address is reported, and not followed, the first page or any other', async t => {
  const { get, asked } = hosts({ 'https://pots.example': html('Pots', ['/shop', '/news', '/moved']), 'https://pots.example/shop': { to: 'https://bigstore.example/pots' }, 'https://bigstore.example/pots': html('Store'), 'https://pots.example/moved': { to: '/news' }, 'https://pots.example/news': html('News') }), project = await fresh(t), done = await oldSite(project, { url: 'https://pots.example', owner: 'this one is mine' }, { get, ...quick });
  assert.ok(!asked.some(url => url.includes('bigstore'))); assert.ok(done.gaps.some(line => /\/shop.*sends? people (?:on )?to.*bigstore\.example/.test(line)), done.gaps.join('\n')); assert.ok(!done.gaps.some(line => /didn't answer/.test(line)));
  const again = await oldSite(project, { url: 'https://pots.example', owner: 'this one is mine' }, { get, ...quick }); assert.ok(again.gaps.some(line => /bigstore/.test(line)), 'nor on a second run'); assert.ok(!asked.some(url => url.includes('bigstore')));
  const shared = hosts({ 'https://nell.wixsite.com/pots': { to: '/cakes' }, 'https://nell.wixsite.com/cakes': html('Cakes') }), other = await oldSite(await fresh(t), { url: 'https://nell.wixsite.com/pots', owner: 'this one is mine' }, { get: shared.get, ...quick }); assert.equal(other.ok, false); assert.match(other.say[0], /\/cakes/); assert.ok(!shared.asked.some(url => url.includes('cakes')));
});
test('the real reader holds to the folder when a page there is forwarded out of it', async t => {
  const site = await serving((request, reply) => { if (request.url === '/pots/out') { reply.writeHead(302, { location: '/cakes' }); return reply.end(); } reply.writeHead(/^\/(?:pots|cakes)/.test(request.url) ? 200 : 404, { 'content-type': 'text/html' }); reply.end(html(request.url, ['/pots/', '/pots/out', '/pots/in'])); }); t.after(site.close); process.env.PALATE_STAND_IN = '1'; let got; try { got = await readOld(`${site.origin}/pots/*`); } finally { delete process.env.PALATE_STAND_IN; }
  assert.ok(site.asked.includes('GET /pots/in')); assert.ok(!site.asked.includes('GET /cakes')); assert.deepEqual(got.away.map(page => page.from), ['/pots/out']);
});
test('nor does a script get to lead the browser away', { skip: findBrowser() ? false : 'no browser on this computer', timeout: 90_000 }, async t => {
  const site = await serving((request, reply) => { reply.writeHead(/^\/(?:pots|cakes)/.test(request.url) ? 200 : 404, { 'content-type': 'text/html' }); reply.end(request.url.startsWith('/pots/go') ? '<title>Go</title><div id="root"></div><script>location.href="/cakes"</script>' : html(request.url, ['/pots/', '/pots/go', '/pots/in'])); }); t.after(site.close); const project = await fresh(t); process.env.PALATE_STAND_IN = '1'; try { await oldSite(project, { url: `${site.origin}/pots/*`, owner: 'this one is mine' }, { pause: 0 }); } finally { delete process.env.PALATE_STAND_IN; }
  assert.ok(site.asked.includes('GET /pots/go')); assert.ok(!site.asked.includes('GET /cakes'), site.asked.join('\n'));
});
test('an old page goes to a new one about the same thing, or it\'s asked about', () => {
  const pages = [['/', 'Home'], ['/about/', 'About us'], ['/contact/', 'Contact'], ['/services/', 'What we do'], ['/services/payroll/', 'Payroll'], ['/work/', 'Our work'], ['/pricing/', 'Prices'], ['/products/', 'Products'], ['/articles/', 'Articles']].map(([route, title]) => ({ route, title, own: wordsIn(route.split('/').filter(Boolean).at(-1) || ''), tokens: wordsIn(`${route} ${title}`) })), to = (from, title = '') => nearest({ from, title }, pages)?.to ?? null;
  for (const [from, title] of [['/technology/team-communication', 'Team communication'], ['/new-manager-training', 'New manager training'], ['/story-time-for-kids', 'Story time for kids'], ['/technology/gift-cards', 'Gift cards'], ['/work-health-and-safety', 'Work health and safety'], ['/cost-of-living-grants', 'Cost of living grants'], ['/legal/privacy-policy', 'Privacy']]) assert.equal(to(from, title), null, from);
  for (const [from, title, right] of [['/our-story', 'Our story', '/about/'], ['/meet-the-team', 'Meet the team', '/about/'], ['/who-we-are', '', '/about/'], ['/get-a-quote', 'Get a quote', '/contact/'], ['/contact-us', '', '/contact/'], ['/solutions/payroll-services', 'Payroll', '/services/payroll/'], ['/price-list.pdf', '', '/pricing/'], ['/blog', 'Blog', '/articles/'], ['/services/gas-fitting', 'Gas fitting', '/services/']]) assert.equal(to(from, title), right, from);
});
test('a whole folder of old pages can be answered for at once', async t => {
  assert.equal(grouped(['/a', '/kilns/a', '/kilns/b', '/kilns/c', '/kilns/d']), '/a, /kilns/* (4 pages)');
  const project = await finished(room(t)), { get } = hosts({ 'https://pots.example': html('Pots', ['/kilns/a', '/kilns/b', '/raffle']), 'https://pots.example/kilns/a': html('Alpha'), 'https://pots.example/kilns/b': html('Beta'), 'https://pots.example/raffle': html('Raffle') }); await oldSite(project, { url: 'https://pots.example' }, { get, ...quick }); const done = await oldSite(project, { send: { '/kilns/*': '/about/' }, drop: { '/raffle': 'long over by now' } }, { get }); assert.equal(done.nowhere.length, 0); const sent = JSON.parse(read(project, 'src/redirects.json')); assert.deepEqual([sent['/kilns/a'], sent['/kilns/b']], ['/about/', '/about/']); await assert.rejects(oldSite(project, { send: { '/nothing/*': '/about/' } }, { get }), /isn't one of/);
});
test('an old address somebody already gave is never asked for again', async t => {
  const project = await finished(room(t)), state = readState(project); write(project, 'dist/index.html', '<!doctype html><title>x</title><main><h1>x</h1></main>'); const asks = async () => (await audit(project, { browse: false })).tell.join('\n'); assert.match(await asks(), /What was the old site's address\?/);
  write(project, 'palate.project.json', JSON.stringify({ ...state, profile: { ...state.profile, routes: ['https://pots.example/', '/'] } })); assert.doesNotMatch(await asks(), /What was the old site's address/); assert.match(await asks(), /pots\.example/);
  write(project, 'palate.project.json', JSON.stringify(state)); const gone = async () => { throw new Error('refused'); }; await oldSite(project, { url: 'https://pots.example', owner: 'this one is mine' }, { get: gone, ...quick }); assert.doesNotMatch(await asks(), /What was the old site's address/); assert.match(await asks(), /pots\.example/);
});
test('what can only be read by eye is pointed at: a PDF, and a picture beside how to reach them', async t => {
  const { get } = hosts({ 'https://pots.example': html('Pots', ['/contact', '/menu.pdf']), 'https://pots.example/contact': `${html('Contact')}<img src="/hours.png" alt="Opening hours">`, 'https://pots.example/hours.png': png(420, 300) }), project = await fresh(t), done = await oldSite(project, { url: 'https://pots.example', owner: 'yes' }, { get, ...quick }); assert.ok(done.gaps.some(line => /menu\.pdf/.test(line) && /read/.test(line)), done.gaps.join('\n')); assert.ok(done.gaps.some(line => /opening-hours.*\/contact/.test(line)), done.gaps.join('\n')); assert.ok(done.say.join(' ').includes('"yes"'), 'and what they said about whose it is is read back');
});
test('the start page names every file that matters, the firm\'s full name, and an inbox only the owner can settle', async t => {
  const { get } = hosts({ 'https://pots.example': `${html('Pots')}<footer><p>© 2024 Nell's Pots Pty Ltd</p><a href="mailto:nell@pots.example">nell@pots.example</a></footer>` }), project = await fresh(t); await oldSite(project, { url: 'https://pots.example', owner: 'this one is mine' }, { get, ...quick }); const start = read(project, '.palate/old-site/START.md'); assert.match(start, /every-page\.md/); assert.match(start, /Nell's Pots Pty Ltd/); assert.match(start, /nell@pots\.example.*(?:ask|confirm)/i);
  assert.match(JSON.stringify(JSON.parse(read(project, '.palate/old-site/source.json')).integrations), /nell@pots\.example/); assert.equal(JSON.parse(read(project, 'enquiries.json')).to, '', 'it\'s never set for them');
});
