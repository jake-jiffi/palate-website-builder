// Where a site ends, what isn't really its page, and whose words a widget is showing. When it can't be sure a page
// belongs to this business, it reads only the address it was given and says so.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execute } from '../live/cli.mjs';
import { oldSite } from '../live/open/old-site.mjs';
import { readOldPage } from '../live/open/old-page.mjs';
import { factsOf } from '../live/open/old-facts.mjs';
import { room, read } from './lib/keep-site.mjs';

const HOST = 'https://market.example', words = 'We bake every loaf by hand in a small kitchen, and sell what we can carry on a Saturday morning. '.repeat(2), page = (title, links = [], more = '') => `<title>${title}</title><nav>${links.map(to => `<a href="${to}">${to}</a>`).join('')}</nav><h1>${title}</h1><p>${words}</p>${more}`;
/** One host. A page is its HTML, { to } for a forward, or { status, html }. */
async function reading(t, pages, input) {
  const asked = [], get = async (address, { stay = () => true } = {}) => { let url = new URL(address, HOST); for (let hop = 0; hop < 5; hop++) { if (!stay(url.hostname, url)) throw Object.assign(new Error(`it sends people on to ${url.hostname}${url.pathname}`), { code: 'ELSEWHERE' }); asked.push(url.pathname); const found = pages[url.pathname]; if (found?.to) { url = new URL(found.to, url); continue; } const body = found?.html ?? found; return { ok: body !== undefined && !found.status, status: found?.status || (body === undefined ? 404 : 200), url: url.href, headers: { get: () => 'text/html' }, body: [Buffer.from(body ?? 'no')] }; } };
  const project = path.join(room(t), 'site'); await execute({ command: 'init', project, expect: '0', op: 'init' }); const done = await oldSite(project, { url: `${HOST}${input}`, owner: 'yes' }, { get, browser: false, pause: 0 }), list = JSON.parse(read(project, '.palate/old-site.json')); return { asked, done, told: [...done.say, ...(done.gaps || [])].join('\n'), pages: (list.pages || []).map(one => one.from).sort(), facts: list.kept?.facts || [], project };
}
const tel = number => `<a href="tel:${number}">${number}</a>`, never = (asked, ...parts) => { for (const part of parts) assert.ok(!asked.some(at => at === part || at.startsWith(`${part}/`)), `${part} was asked for: ${asked.join(' ')}`); };
const SHARED = { '/': page('Market Street Shops', ['/anna', '/bob', '/pricing', '/help'], tel('0255500100')), '/anna': page('Anna Bakes | Market Street Shops', ['/', '/pricing', '/help', '/bob', '/anna/order'], tel('0255500111')), '/anna/order': page('Order | Anna Bakes', ['/anna']), '/bob': page('Bob Fixes | Market Street Shops', ['/', '/anna'], tel('0255500122')), '/pricing': page('Pricing'), '/help': page('Help') };

test('on a host it doesn\'t know, only the address given is read, however the links fall', async t => {
  const { asked, told, facts, pages } = await reading(t, SHARED, '/anna'); never(asked, '/bob', '/pricing', '/help', '/anna/order'); assert.ok(!asked.includes('/'), asked.join(' ')); assert.deepEqual(pages, ['/anna']); assert.match(told, /only read .*\/anna\b/i); assert.match(told, /front page|\/anna\/\*/); assert.deepEqual(facts.filter(one => one.kind === 'phone').map(one => one.key), ['0255500111']);
  const forwarded = { ...SHARED, '/view/anna': { to: '/view/anna/home' }, '/view/anna/home': page('Anna Bakes', ['/view/bob/home', '/view/anna/order'], tel('0255500111')), '/view/bob/home': page('Bob', [], tel('0255500122')) }, moved = await reading(t, forwarded, '/view/anna'); never(moved.asked, '/view/bob'); assert.ok(!moved.asked.includes('/view/anna/order')); assert.match(moved.told, /only read/i); assert.deepEqual(moved.facts.filter(one => one.kind === 'phone').map(one => one.key), ['0255500111']); assert.equal(moved.done.ask.some(one => /phone/.test(one.question)), false);
  for (const at of ['/shops/anna', '/members/anna', '/shop/anna', '/stores/anna-bakes', '/annabakes/home']) { const { asked: got } = await reading(t, { ...SHARED, [at]: page('Anna Bakes', ['/', '/bob', '/anna']) }, at); never(got, '/bob', '/anna'); assert.ok(!got.includes('/'), at); }
});
test('somebody\'s own page is never the whole site because it has an ordinary name', async t => {
  const market = more => page('Market Street Shops', ['/services', '/about', '/bob', '/pricing'], `<p>Market Street Shops</p>${more}`), neighbours = { '/bob': page('Bob'), '/pricing': page('Pricing') };
  for (const [at, own, front] of [['/services', page('Anna Bakes', ['/', '/bob']), market('')], ['/about', page('Anna Bakes | Market Street Shops', ['/', '/bob'], '<p>Market Street Shops</p>'), market('')], ['/services', page('Services | Market Street Shops', ['/', '/bob'], `<p>Market Street Shops</p>${tel('0255500111')}${tel('0255500100')}`), market(tel('0255500100'))], ['/services/anna', page('Anna Bakes | Market Street Shops', ['/', '/bob'], `<p>Market Street Shops</p>${tel('0255500100')}`), market(`${tel('0255500100')}<a href="/services/anna">Anna</a>`)]]) { const { asked, pages, told } = await reading(t, { ...neighbours, '/': front, [at]: own }, at); never(asked, '/bob', '/pricing'); assert.deepEqual(pages, [at]); assert.match(told, /only read one page/i); }
});
test('a folder the person says is all theirs is read whole, and nothing beside it', async t => {
  const { asked, pages, told } = await reading(t, SHARED, '/anna/*'); never(asked, '/bob', '/pricing'); assert.ok(!asked.includes('/')); assert.deepEqual(pages, ['/anna', '/anna/order']); assert.doesNotMatch(told, /only read/i);
});
test('an inner page of an ordinary site starts from the front page, and an uncertain one says what wasn\'t read', async t => {
  const links = ['/', '/services', '/contact', ...['a', 'b', 'c', 'd', 'e'].map(one => `/services/${one}`)], foot = '<p>Harrow Tiling, Bega</p>', site = { '/': page('Harrow Tiling', links), '/services': page('Services | Harrow Tiling', links), '/contact': page('Contact', links, foot + tel('0255500181')), ...Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map(one => [`/services/${one}`, page(`Job ${one}`, links)])) };
  for (const at of ['/services', '/contact']) { const { pages, facts, told } = await reading(t, site, at); assert.deepEqual(pages, Object.keys(site).sort(), at); assert.ok(facts.some(one => one.key === '0255500181')); assert.doesNotMatch(told, /only read/i, at); }
  // The front page is another business: another number, and nothing there leads here.
  const other = await reading(t, { ...site, '/': page('Someone Else', ['/pricing'], tel('0255500999')), '/services': page('Services', ['/contact'], tel('0255500181')) }, '/services'); never(other.asked, '/contact', '/pricing'); assert.deepEqual(other.pages, ['/services']); assert.match(other.told, /only read/i); assert.ok(!other.facts.some(one => one.key === '0255500999'));
  // It links to the front page, and that's somebody else's: one with another number, one with none, and one that never leads back.
  for (const front of [page('Market', ['/services', '/pricing'], tel('0255500999')), page('Market', ['/services', '/pricing']), page('Market', ['/pricing'], tel('0255500181'))]) { const got = await reading(t, { ...site, '/': front, '/pricing': page('Pricing'), '/services': page('Services', ['/', '/contact'], tel('0255500181')) }, '/services'); never(got.asked, '/contact', '/pricing'); assert.deepEqual(got.pages, ['/services']); assert.match(got.told, /only read/i); }
  const deep = await reading(t, site, '/services/a'); assert.deepEqual(deep.pages, ['/services/a']); assert.match(deep.told, /only read one page/i);
  const odd = await reading(t, { ...site, '/blocked-drains': page('Blocked drains', links) }, '/blocked-drains'); assert.deepEqual(odd.pages, ['/blocked-drains']); assert.match(odd.told, /only read/i);
});
test('a page asking who\'s there isn\'t the site, a password page isn\'t either, and a page about security is', async t => {
  const guard = '<title>Checking your browser before accessing</title><p>One moment.</p><div class="h-captcha" data-sitekey="x"></div>', one = await reading(t, { '/': guard }, '/'); assert.equal(one.done.ok, false); assert.match(one.told, /human/);
  const lock = '<title>Harrow</title><h1>Enter password</h1><form action="/password"><input type="password" name="password"><button>Enter</button></form>', two = await reading(t, { '/': { to: '/password' }, '/password': lock }, '/'); assert.equal(two.done.ok, false); assert.match(two.told, /password/);
  const three = await reading(t, { '/': page('Lockwell', ['/checks', '/members', '/contact']), '/checks': page('Security checks for your home | Lockwell'), '/members': lock, '/contact': page('Contact', [], '<form><label>Email <input type="email"></label><textarea></textarea><div class="cf-turnstile"></div><button>Send</button></form>') }, '/'); assert.match(three.told, /turned me away.*\/members/); assert.doesNotMatch(three.told, /turned me away[^.]*\/(?:checks|contact)/); assert.equal(three.done.say.join().includes('3 pages'), true, three.told);
});
test('a page that forwards by itself after a moment is reported, or followed when it stays home', async t => {
  const stub = to => `<meta http-equiv="refresh" content="0; url=${to}"><title>Moved</title><p>Moved.</p>`, { told, asked, pages } = await reading(t, { '/': page('Harrow', ['/shop', '/old']), '/shop': stub('https://bigstore.example/harrow'), '/old': stub('/new'), '/new': page('The new one') }, '/'); assert.match(told, /\/shop sends people to .*bigstore\.example/); assert.ok(asked.includes('/new')); assert.ok(pages.includes('/new'));
});
test('a review widget\'s names, dates and words are told apart, whichever comes first', () => {
  const said = html => readOldPage(`<h1>Pots</h1>${html}`, HOST).quotes.map(one => [one.text, one.who]), want = [['Came the same day and fixed it.', 'Priya Nair'], ['Lovely work, and a fair price too.', 'Dom']];
  assert.deepEqual(said(`<div class="ti-widget"><div class="ti-reviews-container">${want.map(([text, who]) => `<div class="ti-review-item"><div class="ti-inner"><div class="ti-review-header"><div class="ti-profile-img"><span>P</span></div><div class="ti-profile-details"><span class="ti-name">${who}</span><span class="ti-date">12 March 2026</span></div></div><span class="ti-stars"></span><span class="ti-review-content">${text}</span><span class="ti-read-more">Read more</span></div></div>`).join('')}</div></div>`), want);
  assert.deepEqual(said(`<div class="es-reviews-widget">${want.map(([text, who]) => `<div class="es-review-container"><span class="es-review-author-name">${who}</span><span class="es-review-info-time">2 weeks ago</span><span class="es-review-content-text">${text}</span></div>`).join('')}</div>`), want);
  assert.deepEqual(said(`<div class="reviews">${want.map(([text, who]) => `<div class="review"><span class="review-text">${text}</span><span class="review-author">${who}</span></div>`).join('')}</div>`), want);
});
test('a service with a page of its own is one, wherever that page lives, and its parts aren\'t counted with it', async t => {
  for (const folder of ['services', 'solutions', 'treatments', 'products', 'classes', 'our-services']) { const list = factsOf([{ key: `/${folder}/deep-clean`, ...readOldPage(`<title>Deep clean</title><main><h1>Deep clean</h1><h2>What we do</h2><h3>Oven racks</h3><p>x</p><h3>Window tracks</h3><p>x</p></main>`, `${HOST}/${folder}/deep-clean`) }]).filter(one => one.kind === 'service'); assert.deepEqual(list.map(one => [one.value, one.partOf || '']).sort(), [['Deep clean', ''], ['Oven racks', 'Deep clean'], ['Window tracks', 'Deep clean']], folder); }
  const { done } = await reading(t, { '/': page('Clean', ['/services/deep-clean']), '/services/deep-clean': '<title>Deep clean</title><main><h1>Deep clean</h1><h2>What we do</h2><h3>Oven racks</h3><p>x</p><h3>Window tracks</h3><p>x</p></main>' }, '/'); assert.match(done.say.join(' '), /\b1 service\b/);
});
test('a front page that only forwards is refused with where it leads, and one that forwards inside the site is followed', async t => {
  const stub = to => `<meta http-equiv="refresh" content="0; url=${to}"><title>Moved</title><p>Moved.</p>`, gone = await reading(t, { '/': stub('https://bigstore.example/harrow') }, '/'); assert.equal(gone.done.ok, false); assert.match(gone.done.say[0], /sends people on to bigstore\.example/); assert.deepEqual(gone.asked.filter(at => !/robots|sitemap/.test(at)), ['/']);
  const home = await reading(t, { '/': stub('/welcome'), '/welcome': page('Harrow', ['/about']), '/about': page('About us') }, '/'); assert.equal(home.done.ok, true); assert.ok(home.pages.includes('/about')); assert.match(home.told, /2 pages/);
  // And one nobody could make sense of is said, not a crash.
  const broken = await reading(t, { '/': `<title>x</title>${'<div>'.repeat(60000)}x` }, '/'); assert.equal(broken.done.ok, false); assert.match(broken.done.say[0], /couldn't read/);
});
test('starting at the front page in place of the one given is said', async t => {
  const links = ['/', '/services', '/contact'], site = { '/': page('Harrow Tiling', links), '/services': page('Services | Harrow Tiling', links), '/contact': page('Contact | Harrow Tiling', links) }; assert.match((await reading(t, site, '/services')).done.say.join(' '), /You gave me \/services.*front page.*whole site.*If only \/services is yours/); assert.doesNotMatch((await reading(t, site, '/')).done.say.join(' '), /You gave me/);
});
