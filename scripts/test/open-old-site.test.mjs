// A rebuild remembers the site it replaces: every old address is read, kept apart, and sent somewhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { audit } from '../live/audit/index.mjs';
import { oldSite, readOld, nearest, oldSiteGaps, replaces, LIST } from '../live/open/old-site.mjs';
import { readState } from '../live/project.mjs';
import { finished, room, read, write } from './lib/keep-site.mjs';

const OLD = 'https://www.wattlestreet-old.example', page = (title, links = '') => `<title>${title} - Wattle</title><h1>${title}</h1>${links}`;
const map = list => `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${list.map(one => `<url><loc>${OLD}${one}</loc></url>`).join('')}</urlset>`;
const FILES = {
  '/': page('Wattle Street', '<a href="/our-story/">Us</a><a href="/hidden-page/">x</a><a href="https://facebook.com/x">f</a><a href="mailto:a@b.example">m</a><a href="/price-list.pdf">Prices</a>'),
  '/robots.txt': 'User-agent: *\nSitemap: https://www.wattlestreet-old.example/wp-sitemap.xml',
  '/wp-sitemap.xml': `<?xml version="1.0"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${OLD}/wp-sitemap-pages.xml</loc></sitemap></sitemapindex>`,
  '/wp-sitemap-pages.xml': map(['/', '/our-story/', '/services/chair-reupholstery/', '/sofa-repairs.html', '/privacy/', '/blog/page/2/', '/2019/04/christmas-raffle/', '/wp-content/uploads/a.jpg']),
  '/our-story/': page('Our story'), '/services/chair-reupholstery/': page('Chair reupholstery'), '/sofa-repairs.html': page('Sofa repairs'), '/hidden-page/': page('Our prices'), '/2019/04/christmas-raffle/': page('Christmas raffle'), '/privacy/': page('Privacy'), '/blog': page('Blog'),
};
const get = async url => { const { pathname } = new URL(url), body = FILES[pathname] ?? FILES[`${pathname}/`]; return Object.assign(new Response(body ?? 'no', { status: body === undefined ? 404 : 200, headers: { 'content-type': pathname.endsWith('.xml') ? 'application/xml' : 'text/html' } }), {}); };

test('the old site is read from its own list and its links, without the parts nobody visits', async () => {
  const { pages, listed } = await readOld('www.wattlestreet-old.example', { get }), found = pages.map(one => one.from).sort();
  assert.equal(listed, true); assert.deepEqual(found, ['/', '/2019/04/christmas-raffle', '/blog', '/hidden-page', '/our-story', '/price-list.pdf', '/privacy', '/services/chair-reupholstery', '/sofa-repairs']);
  assert.equal(pages.find(one => one.from === '/hidden-page').title, 'Our prices');
});
test('each old address goes to the nearest new page, and the rest are the owner\'s to decide', async t => {
  const project = await finished(room(t)); write(project, 'src/redirects.json', '{"/van/":"/about/"}');
  assert.equal(oldSiteGaps(project, readState(project)).unread, true, 'a rebuild with nothing listed is not finished');
  const done = await oldSite(project, { url: OLD }, { get }), sent = JSON.parse(read(project, 'src/redirects.json'));
  assert.deepEqual(sent, { '/hidden-page': '/prices/', '/our-story': '/about/', '/price-list.pdf': '/prices/', '/services/chair-reupholstery': '/chairs/', '/sofa-repairs': '/sofas/', '/van/': '/about/' });
  assert.equal(done.ok, false); assert.match(done.say.join(' '), /9 pages.*2 kept the same address.*5 now lead.*2 have no match/); assert.match(done.next, /different address/); assert.deepEqual(oldSiteGaps(project, readState(project)).nowhere.sort(), ['/2019/04/christmas-raffle', '/blog']);
  await assert.rejects(oldSite(project, { send: { '/blog/': '/nope/' } }, { get }), /isn't a page on the new site/); await assert.rejects(oldSite(project, { drop: ['/unheard-of/'] }, { get }), /isn't one of the old/);
  const settled = await oldSite(project, { send: { '/blog/': '/about/' }, drop: ['/2019/04/christmas-raffle/'] }, { get }); assert.equal(settled.ok, true); assert.equal(JSON.parse(read(project, 'src/redirects.json'))['/blog'], '/about/');
  // The page comes back: its forward goes, and nothing set by hand is lost.
  write(project, 'src/pages/our-story/index.astro', '<h1>Our story</h1>'); await oldSite(project, {}, { get }); const after = JSON.parse(read(project, 'src/redirects.json')); assert.equal('/our-story' in after, false); assert.equal(after['/van/'], '/about/'); assert.equal(after['/blog'], '/about/');
  assert.equal(oldSiteGaps(project, readState(project)).nowhere.length, 0);
});
test('an old site that can\'t be read says so, and takes a list instead', async t => {
  const project = await finished(room(t)), gone = async () => { throw new Error('refused'); };
  const told = await oldSite(project, { url: OLD }, { get: gone }); assert.equal(told.ok, false); assert.match(told.say[0], /couldn't read the old site, because it didn't answer/); assert.deepEqual([JSON.parse(read(project, LIST)).url, JSON.parse(read(project, LIST)).pages], [OLD, []], 'its address is kept, so nobody is asked for it again');
  const given = await oldSite(project, { url: OLD, pages: ['/our-story/', `${OLD}/sofa-repairs.html`] }, { get: gone }); assert.equal(given.ok, true); assert.match(given.forwards.join(), /our-story -> \/about\//);
  await assert.rejects(oldSite(project, { url: 'ftp://x.example' }, { get }), /isn't a public web address/); await assert.rejects(oldSite(project, { none: 'no' }, { get }), /Say why/);
  await oldSite(project, { none: 'They only ever had a Facebook page' }, { get }); assert.equal(oldSiteGaps(project, readState(project)).unread, false);
});
test('a link an earlier Palate sent somewhere keeps working, and the owner is asked if it\'s still right', async t => {
  const project = await finished(room(t)), at = ['/emergency-plumbing-sydney', '/services/emergency-plumbing-sydney', '/our-story'], went = { [at[0]]: '/emergency/', [at[1]]: '/emergency/', [at[2]]: '/gone/', '/van/': '/about/' }; for (const name of ['emergency', 'services']) write(project, `src/pages/${name}/index.astro`, `<h1>${name}</h1>`);
  write(project, 'src/redirects.json', JSON.stringify(went)); write(project, LIST, JSON.stringify({ url: OLD, at: '2026-01-01T00:00:00.000Z', listed: true, pages: at.map(from => ({ from, title: from === at[2] ? 'Our story' : 'Emergency plumbing Sydney', to: went[from], how: 'near', ours: true })) }));
  const sent = () => JSON.parse(read(project, 'src/redirects.json')), done = await oldSite(project, {}, { get }), told = done.say.join(' '); assert.deepEqual(sent(), { ...went, [at[2]]: '/about/' }, 'only the one that led nowhere has moved'); assert.match(told, /2 old addresses still forward to the same pages as before: \/emergency-plumbing-sydney to \/emergency\/, .*Are they still right\?/); assert.match(told, /1 now leads to the right page here/);
  await oldSite(project, { send: { [at[1]]: '/services/' } }, { get }); const asked = /\/emergency-plumbing-sydney forwards to \/emergency\/\. Is that still the right page for it\?/; assert.match((await oldSite(project, {}, { get })).say.join(' '), asked, 'and it stays until they say'); write(project, 'dist/index.html', '<!doctype html><html lang="en-AU"><title>Wattle</title><main><h1>Wattle</h1></main></html>'); assert.match((await audit(project, { browse: false })).tell.join(' '), asked);
  const settled = await oldSite(project, { send: { [at[0]]: '/emergency/' } }, { get }); assert.doesNotMatch(settled.say.join(' '), /still (?:the )?right/); assert.deepEqual(sent(), { ...went, [at[1]]: '/services/', [at[2]]: '/about/' });
});
test('a page is only near when it is about the same thing', () => {
  const fresh = [['/', 'Home'], ['/services/', 'What we do'], ['/services/blocked-drains/', 'Blocked drains'], ['/services/hot-water/', 'Hot water'], ['/contact/', 'Contact'], ['/projects/', 'Our work']].map(([route, title]) => ({ route, title, own: new Set(), tokens: new Set() }));
  const words = text => new Set(text.toLowerCase().split(/[^a-z]+/).filter(word => word.length > 2).map(word => word.replace(/s$/, ''))); for (const one of fresh) { one.own = words(one.route.split('/').filter(Boolean).at(-1) || ''); one.tokens = words(`${one.route} ${one.title}`); }
  const to = (from, title = '') => { const found = nearest({ from, title }, fresh); return found && [found.to, found.how]; };
  assert.deepEqual(to('/blocked-drain-sydney'), ['/services/blocked-drains/', 'near']); assert.deepEqual(to('/services/gas-fitting', 'Gas fitting'), ['/services/', 'above']); assert.equal(to('/win-a-holiday', 'Win a holiday'), null); assert.deepEqual(to('/'), ['/', 'same']);
});
// "This site replaces an older one" is said only when the record says there was one. When nobody can tell, nothing is said.
test('an older site is one the record names: an address, a platform people keep a site on, or somebody\'s own word', () => {
  const says = profile => replaces({ profile: { productKind: 'service', facts: [], routes: [], ...profile } });
  for (const platform of ['static', 'Static HTML', 'astro', 'Next.js', 'custom', 'unknown', 'none', 'new', 'n/a', 'no website', 'greenfield', 'html', 'vercel', 'none yet, maybe WordPress', 'not on WordPress', 'proposed: Shopify', '']) assert.equal(says({ platform }), false, platform);
  for (const platform of ['wordpress', 'WordPress 6.4 with Elementor', 'Wix', 'Squarespace', 'shopify', 'Webflow', 'GoDaddy Website Builder', 'observed: Joomla']) assert.equal(says({ platform }), true, platform);
  for (const more of [{ routes: ['/', 'https://old-drains.example/hot-water/'] }, { routes: [{ path: 'https://old-drains.example/', status: 'observed' }] }, { facts: ['Their old website is at drains.example, and it goes when this is live.'] }, { facts: [{ value: 'This replaces the current website', source: 'about.md' }] }, { unresolved: ['Where should pages from the old site lead?'] }]) assert.equal(says({ platform: 'static', ...more }), true, JSON.stringify(more));
  for (const more of [{ routes: ['/', '/about/'] }, { routes: [{ path: 'https://new.example/shop/', status: 'proposed' }] }, { facts: ['There is no old website.'] }, { facts: ['They have never had a website.'] }, { facts: ['We inspect the existing site before we dig.'] }, { facts: [{ value: 'Replaces the old website', status: 'unknown' }] }]) assert.equal(says({ platform: 'static', ...more }), false, JSON.stringify(more)); assert.equal(replaces({}), false);
});
