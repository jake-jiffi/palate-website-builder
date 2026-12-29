// The parts of the site audit and the starter that need no install: how pages, robots.txt, sitemaps
// and safety settings are read, what counts as the real site, what an exception can excuse, what a
// release will accept, and what the visitor counter sends. audit-fixtures.test.mjs builds real sites.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { readPage, samePage, readSite } from '../live/audit/site.mjs';
import { questions, check } from '../live/audit/checks.mjs';
import { allowed, readSitemap, policyAllows, everyPageHeaders } from '../live/audit/rules.mjs';
import { audit, EXCEPTIONS } from '../live/audit/index.mjs';
import { WORDS } from '../live/audit/words.mjs';
import { auditFinished } from '../live/audit/publish.mjs';
import { probeRelease, factsCheck } from '../live/gates.mjs';
import { environment } from '../../templates/live-astro-project/src/launch/environment.mjs';
import { createMeasurement } from '../../templates/live-astro-project/src/launch/measurement.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), template = path.join(here, '../../templates/live-astro-project');
const base = fs.realpathSync(os.tmpdir());
/** The one-page fixture as a project the audit can read, without an install. */
function finished(t) {
  const project = fs.mkdtempSync(path.join(base, 'palate-audit-')); t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  for (const name of ['src/pages', 'src/redirects.json', 'vercel.json']) fs.cpSync(path.join(template, name), path.join(project, name), { recursive: true });
  fs.copyFileSync(path.join(here, 'fixtures/live-site/site.ts'), path.join(project, 'src/site.ts'));
  fs.cpSync(path.join(here, 'fixtures/live-dist'), path.join(project, 'dist'), { recursive: true });
  return project;
}
const edit = (project, name, change) => { const file = path.join(project, name); fs.writeFileSync(file, change(fs.readFileSync(file, 'utf8'))); };
const codes = result => result.findings.map(item => item.code);

test('the finished fixture passes, and every finding has all three sentences', async t => {
  const result = await audit(finished(t)); assert.equal(result.ok, true, result.output);
  for (const [code, words] of Object.entries(WORDS)) for (const part of ['wrong', 'why', 'fix']) assert.ok(words[part].length > 10, `${code} ${part}`);
  // The person has never opened a terminal, so none of the words of the trade reach them.
  const said = Object.values(WORDS).flatMap(words => [words.wrong, words.why, words.fix]).join(' ');
  assert.doesNotMatch(said, /\b(?:canonical|robots\.txt|sitemap|noindex|schema|json|csp|token|gate|exit|dist|html|css|url|meta|h1|viewport|lazy)\b/i);
  assert.doesNotMatch(said, /—/);
});
test('an older site with nothing new to hear passes in the usual words', async t => {
  const answer = await auditFinished(finished(t), { asLive: true, address: 'https://www.harbourdrainco.example' }); assert.equal(answer.ok, true); assert.match(answer.output, /^Site audit passed\. 1 page checked/);
});
test('a check that breaks or finds nothing to read never passes', async t => {
  const crash = finished(t); fs.chmodSync(path.join(crash, 'dist/index.html'), 0); const stopped = await audit(crash); fs.chmodSync(path.join(crash, 'dist/index.html'), 0o644);
  assert.deepEqual(codes(stopped), ['check_stopped']); assert.equal(stopped.ok, false);
  const none = finished(t); fs.rmSync(path.join(none, 'dist'), { recursive: true }); assert.deepEqual(codes(await audit(none)), ['no_build']);
});
test('a page is read the way a browser reads it', () => {
  const page = readPage(`<!doctype html><html lang=en><head><title>A &amp; B</title><script type="application/ld+json">{"@type":"Thing","name":"</p><a href='/fake'>x < y"}</script>
    <script>document.write('<a href="/made-up">no</a><h1>no</h1>')</script><style>a::after{content:"<h1>"}</style></head>
    <body><!-- <a href="/old">gone</a> --><main><h1 title="a > b">One</h1><p>First<p>Second<ul><li>x<li>y</ul><a href='/real'>Go</a><a href=/bare>Bare</a><br/><img src="/a.jpg" alt=""><template><a href="/later">t</a></template><p hidden>secret</p><svg><title>Icon</title><path d="M0"/></svg></main></body></html>`, '/x/');
  assert.deepEqual(page.title, ['A & B']); assert.equal(page.jsonLd[0].value.name, "</p><a href='/fake'>x < y"); assert.equal(page.of('h1').length, 1); assert.equal(page.of('p').length, 3); assert.equal(page.of('li').length, 2);
  assert.deepEqual(page.of('a').filter(a => a.parent.tag !== 'template').map(a => a.attrs.href), ['/real', '/bare']);
  assert.match(page.mainText, /^One First Second/); assert.doesNotMatch(page.mainText, /secret|Icon/);
  for (const broken of ['', '<', '<div', '</div></div>', '<a href="', '<script>', '<p '.repeat(50)]) assert.doesNotThrow(() => readPage(broken, '/'));
});
test('an address is the same page with or without its last slash, and nothing looser than that', () => {
  assert.deepEqual(['/page', '/page/', '/page/index.html', '/page.html', '/page/?a=1#b', '//page'].map(samePage), Array(6).fill('/page'));
  assert.equal(samePage('/'), '/'); assert.equal(samePage('/index.html'), '/'); assert.notEqual(samePage('/pages'), samePage('/page')); assert.notEqual(samePage('/Page'), samePage('/page'));
});
test('slash-only differences pass both ways round; a real mismatch never does', async t => {
  for (const [from, to] of [['example/"', 'example/index.html"']]) { const project = finished(t); edit(project, 'dist/index.html', html => html.replace(`rel="canonical" href="https://www.harbourdrainco.${from}`, `rel="canonical" href="https://www.harbourdrainco.${to}`)); assert.equal((await audit(project)).ok, true); }
  const inner = finished(t), html = fs.readFileSync(path.join(inner, 'dist/index.html'), 'utf8');
  const about = slash => html.replaceAll('href="https://www.harbourdrainco.example/"', `href="https://www.harbourdrainco.example/about${slash}"`).replaceAll('content="https://www.harbourdrainco.example/"', `content="https://www.harbourdrainco.example/about${slash}"`);
  for (const [file, slash] of [['about/index.html', ''], ['about.html', '/'], ['about.html', '']]) {
    fs.rmSync(path.join(inner, 'dist/about'), { recursive: true, force: true }); fs.rmSync(path.join(inner, 'dist/about.html'), { force: true }); fs.mkdirSync(path.join(inner, 'dist/about'), { recursive: true });
    fs.writeFileSync(path.join(inner, 'dist', file), about(slash)); fs.writeFileSync(path.join(inner, 'dist/sitemap-0.xml'), `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://www.harbourdrainco.example/</loc></url><url><loc>https://www.harbourdrainco.example/about${slash ? '' : '/'}</loc></url></urlset>`);
    const found = codes(await audit(inner)); for (const code of ['canonical_differs', 'not_in_sitemap', 'sitemap_not_in_export', 'sharing_url_mismatch']) assert.ok(!found.includes(code), `${file} ${slash}: ${code}`);
  }
  fs.writeFileSync(path.join(inner, 'dist/about.html'), html); assert.ok(codes(await audit(inner)).includes('canonical_differs'));
});
test('ordinary words and settings are not mistaken for faults', async t => {
  const project = finished(t);
  edit(project, 'dist/index.html', html => html.replace('</main>', '<p>Todo cambia. In an emergency call <a href="tel:000">000</a>.</p><form action="/api/enquiry"><label>Your business name <input name="company"></label></form></main>'));
  // Many Vercel sites keep the spare vercel.app address out of search. That hides nothing real.
  edit(project, 'vercel.json', text => JSON.stringify({ ...JSON.parse(text), headers: [...JSON.parse(text).headers, { source: '/(.*)', has: [{ type: 'host', value: 'drains.vercel.app' }], headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] }] }));
  const result = await audit(project); assert.equal(result.ok, true, result.output);
});
test('a site from before its facts held an address is judged by the address its pages name', async t => {
  const project = finished(t); edit(project, 'src/site.ts', text => text.replace(/ {2}url: .*\n/, ''));
  assert.equal((await audit(project)).ok, true);
  edit(project, 'dist/index.html', html => html.replaceAll('https://www.harbourdrainco.example', 'http://localhost:4321')); assert.ok(codes(await audit(project)).includes('local_address'));
});
test('a business can have more than one phone number, and an excuse covers one number only', async t => {
  const project = finished(t), now = Date.parse('2026-12-25T00:00:00Z'), add = more => edit(project, 'dist/index.html', html => html.replace('</main>', `${more}</main>`));
  add('<p>For tanks ring Sam on <a href="tel:0255500177">02 5550 0177</a>.</p>');
  const wrong = await audit(project, { now }); assert.deepEqual(codes(wrong), ['fact_not_recorded']); assert.match(wrong.output, /02 5550 0177/);
  edit(project, 'src/site.ts', text => text.replace("email: ''", "otherPhones: ['Tanks (Sam) 02 5550 0177'], email: ''")); const both = await audit(project, { now }); assert.equal(both.ok, true, both.output);
  // A link that shows the right number and dials another is named by what it dials.
  add('<a href="tel:0255500188">02 5550 0142</a>'); assert.deepEqual((await audit(project, { now })).findings.map(item => item.about), ['0255500188']); edit(project, 'dist/index.html', html => html.replace('<a href="tel:0255500188">02 5550 0142</a>', ''));
  // A wrong number typed as plain text is still a wrong number.
  add('<p>Or call (02) 5550 0199 after hours.</p>'); assert.deepEqual((await audit(project, { now })).findings.map(item => item.about), ['(02) 5550 0199']);
  const save = item => { fs.mkdirSync(path.join(project, '.palate'), { recursive: true }); fs.writeFileSync(path.join(project, EXCEPTIONS), JSON.stringify({ exceptions: [{ check: 'fact_not_recorded', page: 'site', reason: 'The council runs that line.', expires: '2027-01-31', ...item }] })); };
  save({}); assert.ok(codes(await audit(project, { now })).includes('exception_invalid'), 'an excuse has to name the number');
  save({ about: '02 5550 0199' }); assert.equal((await audit(project, { now })).ok, true);
  add('<footer><a href="tel:0255500111">02 5550 0111</a></footer>'); const left = await audit(project, { now }); assert.deepEqual(left.findings.map(item => item.about), ['02 5550 0111'], 'the excuse does not stretch to another number');
});
test('a forward that hides a real page is caught wherever the host would read it', async t => {
  const rule = (source, destination, more = {}) => project => edit(project, 'vercel.json', text => JSON.stringify({ ...JSON.parse(text), redirects: [{ source, destination, permanent: true, ...more }] }));
  const about = project => { fs.mkdirSync(path.join(project, 'dist/about')); fs.writeFileSync(path.join(project, 'dist/about/index.html'), fs.readFileSync(path.join(project, 'dist/index.html'), 'utf8')); };
  for (const seed of [rule('/about', '/'), rule('/about/', '/'), rule('/:page', '/'), rule('/:path*', 'https://old.example/:path*'), rule('/(about|team)', '/'), project => fs.writeFileSync(path.join(project, 'dist/_redirects'), '/about / 301\n'), project => fs.writeFileSync(path.join(project, 'dist/_redirects'), '/ab* / 301!\n')]) { const project = finished(t); about(project); seed(project); const result = await audit(project); assert.ok(result.findings.some(item => item.code === 'page_forwarded' && item.page === '/about/'), result.output); }
  for (const seed of [rule('/about', '/about/'), rule('/team', '/'), rule('/(.*)', 'https://www.harbourdrainco.example/$1', { has: [{ type: 'host', value: 'harbourdrainco.example' }] }), project => fs.writeFileSync(path.join(project, 'dist/_redirects'), '# note\nhttps://harbourdrainco.example/* https://www.harbourdrainco.example/:splat 301!\n/team / 301\n')]) { const project = finished(t); about(project); seed(project); assert.ok(!codes(await audit(project)).includes('page_forwarded')); }
  assert.equal(WORDS.page_forwarded.never, true);
});
test('stand-in words are caught and an honest "date TBC" is not', async t => {
  const says = async more => { const project = finished(t); edit(project, 'dist/index.html', html => html.replace('</main>', `${more}</main>`)); return codes(await audit(project)); };
  for (const fine of ['<p>Our next repair class is in February, date TBC.</p>', '<p>New pipes coming soon to the shop.</p>']) assert.deepEqual(await says(fine), [], fine);
  for (const bad of ['<h2>Prices TBC</h2><p>Soon.</p>', '<p>TBD</p>', '<h2>Coming soon</h2><p>More.</p>', '<p>Your text here</p>']) assert.ok((await says(bad)).includes('placeholder_left'), bad);
  assert.ok((await says('<a href="C:/Users/sam/prices.pdf">Prices</a>')).includes('link_not_in_export')); assert.ok((await says('<a href="file:///tmp/prices.pdf">Prices</a>')).includes('link_not_in_export'));
});
test('robots.txt is read as Google reads it', () => {
  const closed = 'User-agent: *\nDisallow: /\n';
  assert.equal(allowed(closed, 'Googlebot', '/'), false); assert.equal(allowed('User-agent: GPTBot\nDisallow: /', 'Googlebot', '/'), true); assert.equal(allowed(`${closed}\nUser-agent: Googlebot\nAllow: /`, 'Googlebot', '/x'), true);
  assert.equal(allowed('User-agent: *\nDisallow: /a\nAllow: /a/b', 'Bingbot', '/a/b/c'), true); assert.equal(allowed('User-agent: *\nDisallow: /*.pdf$', 'Bingbot', '/x.pdf'), false); assert.equal(allowed('User-agent: *\nDisallow: /*.pdf$', 'Bingbot', '/x.pdf?a'), true);
  assert.equal(allowed('User-agent: *\nDisallow:', 'Bingbot', '/'), true); assert.equal(allowed('\uFEFFuser-agent:*\ndisallow:/ # all', 'Bingbot', '/'), false); assert.equal(allowed('User-agent: A\nUser-agent: Googlebot\nDisallow: /', 'Googlebot', '/'), false);
});
test('a sitemap that is cut short, forged or empty is not read as a sitemap', () => {
  const good = '<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://a.example/?a=1&amp;b=2</loc></url></urlset>';
  assert.deepEqual(readSitemap(good).addresses, ['https://a.example/?a=1&b=2']);
  for (const bad of [good.slice(0, 120), '<!DOCTYPE x [<!ENTITY a "b">]>' + good, '', '<html></html>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>']) assert.equal(readSitemap(bad).broken, true);
});
test('the shipped safety settings are the same on every host and allow what the starter uses', () => {
  const [file, vercel] = everyPageHeaders({ headersFile: fs.readFileSync(path.join(template, 'public/_headers'), 'utf8'), vercel: JSON.parse(fs.readFileSync(path.join(template, 'vercel.json'), 'utf8')) });
  assert.deepEqual(file, vercel); const policy = file['content-security-policy'], own = 'https://site.example';
  assert.equal(policyAllows(policy, 'script-src', 'https://www.googletagmanager.com/gtag/js', own), true); assert.equal(policyAllows(policy, 'script-src', '/a.js', own), true);
  assert.equal(policyAllows(policy, 'connect-src', 'https://region1.google-analytics.com/g/collect', own), true); assert.equal(policyAllows(policy, 'script-src', 'https://cdn.example/x.js', own), false); assert.equal(policyAllows(policy, 'form-action', 'https://forms.example', own), false);
  assert.equal(policyAllows(policy, 'script-src', 'https://evil-www.googletagmanager.com.example/x', own), false);
});
test('only real questions need an answer', () => {
  const of = body => questions(readPage(`<main>${body}</main>`, '/')).map(item => [item.question, Boolean(item.answer)]);
  assert.deepEqual(of('<h2>Ready to start?</h2><a href="/">Go</a>'), []); assert.deepEqual(of('<h2>Where do you work?</h2><p>In Newcastle only.</p>'), [['Where do you work?', true]]);
  assert.deepEqual(of('<h3><button>Do you quote?</button></h3><div><div><p>Yes, every time.</p></div></div>'), [['Do you quote?', true]]);
  assert.deepEqual(of('<dl><dt>How much is it?</dt><dd>From $180 a visit.</dd><dt>When can you come?</dt></dl>'), [['How much is it?', true], ['When can you come?', false]]);
  assert.deepEqual(of('<details><summary>Can you pick it up?</summary>Yes, within 5 km of town.</details>'), [['Can you pick it up?', true]]); assert.deepEqual(of('<div><h2>Can you pick it up?</h2>Yes, within 5 km of town.</div>'), [['Can you pick it up?', true]]); assert.deepEqual(of('<details><summary>Can you pick it up?</summary></details>'), [['Can you pick it up?', false]]);
  assert.deepEqual(of('<h2>What is it?</h2><a href="/">Find out more here</a>'), [['What is it?', false]]);
});
test("a campaign's page, recorded as the campaign command says, leaves the check with nothing to fix", async t => {
  const steps = fs.readFileSync(path.join(here, '../../commands/campaign.md'), 'utf8').split('Projects without the new marker')[0], given = /```json\n([^]*?)```/.exec(steps)[1], project = finished(t), now = Date.parse('2026-12-25T00:00:00Z'), at = 'https://www.harbourdrainco.example/';
  const html = fs.readFileSync(path.join(project, 'dist/index.html'), 'utf8').replace('</head>', '<meta name="robots" content="noindex"></head>').replaceAll(`href="${at}"`, `href="${at}c/spring/"`).replaceAll(`content="${at}"`, `content="${at}c/spring/"`);
  fs.mkdirSync(path.join(project, 'dist/c/spring'), { recursive: true }); fs.writeFileSync(path.join(project, 'dist/c/spring/index.html'), html); assert.deepEqual(codes(await audit(project, { now })).sort(), ['index_exclusion_review', 'no_inbound_in_export']);
  assert.ok(!fs.existsSync(path.join(project, EXCEPTIONS)), "a new site hasn't got the file"); fs.mkdirSync(path.join(project, '.palate'), { recursive: true }); fs.writeFileSync(path.join(project, EXCEPTIONS), given.replaceAll('<key>', 'spring').replaceAll('<date>', '2027-03-31'));
  const result = await audit(project, { now }); assert.equal(result.ok, true, result.output); assert.equal(result.excused.length, 2);
});
test('an exception covers one finding on one page, needs a reason, and ends', async t => {
  const project = finished(t), now = Date.parse('2026-12-25T00:00:00Z'), save = items => { fs.mkdirSync(path.join(project, '.palate'), { recursive: true }); fs.writeFileSync(path.join(project, EXCEPTIONS), JSON.stringify({ exceptions: items })); };
  edit(project, 'dist/index.html', html => html.replace('</main>', '<img src="/icon.png" alt="Our mark"></main>'));
  const good = { check: 'dimensions_review', page: '/', reason: 'The mark is sized in the stylesheet.', expires: '2027-01-31' };
  assert.deepEqual(codes(await audit(project, { now })), ['dimensions_review']);
  save([good]); const excused = await audit(project, { now }); assert.equal(excused.ok, true, excused.output); assert.match(excused.output, /until 2027-01-31[\s\S]*sized in the stylesheet/);
  assert.equal((await audit(project, { now: Date.parse('2027-01-31T20:00:00Z') })).ok, true, 'it lasts through its last day'); assert.deepEqual(codes(await audit(project, { now: Date.parse('2027-02-01T00:00:00Z') })), ['dimensions_review', 'exception_expired']);
  for (const [change, code] of [[{ page: '/about/' }, null], [{ page: 'site' }, null], [{ page: undefined }, 'exception_invalid'], [{ check: 'nonsense' }, 'exception_invalid'], [{ reason: '' }, 'exception_invalid'], [{ expires: '2027-13-45' }, 'exception_invalid'], [{ expires: '2029-01-01' }, 'exception_invalid'], [{ check: 'secret_published' }, 'exception_refused'], [{ check: 'hidden_from_search' }, null]]) {
    save([{ ...good, ...change }]); const found = codes(await audit(project, { now })); assert.ok(found.includes('dimensions_review'), JSON.stringify(change)); if (code) assert.ok(found.includes(code), JSON.stringify(change));
  }
  save([null]); assert.ok(codes(await audit(project, { now })).includes('exception_invalid'));
  for (const code of ['hidden_from_search', 'local_address', 'address_unknown', 'no_build', 'stale_build', 'secret_published', 'schema_not_on_page']) assert.equal(WORDS[code].never, true, code);
});
test('the build is the real site unless the host says otherwise, and never without an address', () => {
  const url = 'https://www.harbourdrainco.example', name = (env, recorded = url) => environment(env, recorded).name;
  assert.equal(name({}), 'production', 'an ordinary build on any server is the real site'); assert.equal(name({}, ''), 'unknown');
  assert.equal(name({ VERCEL_ENV: 'preview' }), 'preview'); assert.equal(name({ VERCEL_ENV: 'preview', SITE_ENV: 'production' }), 'preview'); assert.equal(name({ VERCEL_ENV: 'production' }), 'production');
  assert.equal(name({ NETLIFY: 'true', CONTEXT: 'branch-deploy' }), 'preview'); assert.equal(name({ NETLIFY: 'true', CONTEXT: 'production' }), 'production'); assert.equal(name({ CF_PAGES: '1', CF_PAGES_BRANCH: 'main' }), 'production'); assert.equal(name({ CF_PAGES: '1', CF_PAGES_BRANCH: 'x' }), 'preview'); assert.equal(name({ WORKERS_CI: '1', WORKERS_CI_BRANCH: 'main' }), 'production'); assert.equal(name({ CF_PAGES: '1', CF_PAGES_BRANCH: 'live', SITE_ENV: 'production' }), 'production');
  assert.equal(environment({ VERCEL_PROJECT_PRODUCTION_URL: 'shop.vercel.app', VERCEL_ENV: 'production' }, '').url, 'https://shop.vercel.app'); assert.equal(environment({ NETLIFY: 'true', CONTEXT: 'production', URL: 'https://a.netlify.app' }, '').url, 'https://a.netlify.app'); assert.equal(environment({ SITE_URL: 'https://b.example/path' }, url).url, 'https://b.example');
  for (const bad of ['http://localhost:4321', 'https://localhost', 'http://harbourdrainco.example', 'https://127.0.0.1', 'https://192.168.1.4', 'https://site.local', 'harbourdrainco.example', 'https://u:p@a.example', '{{DOMAIN}}']) { const here = environment({}, bad); assert.equal(here.url, null, bad); assert.equal(here.name, 'unknown', bad); assert.ok(here.problem, bad); }
  for (const env of [{ SITE_ENV: 'production' }, { VERCEL_ENV: 'production' }, { NETLIFY: 'true', CONTEXT: 'production' }, { CF_PAGES: '1', CF_PAGES_BRANCH: 'main' }]) { const here = environment(env, ''); assert.equal(here.mustBeProduction, true); assert.ok(here.problem); }
});
test('a release is refused when the live copy hides, names another address, or the site is not ready', async t => {
  const project = finished(t), at = 'https://www.harbourdrainco.example', dist = name => fs.readFileSync(path.join(project, 'dist', name), 'utf8');
  const host = (changes = {}) => async address => {
    const url = new URL(address), name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1), change = changes[name] || {}, file = path.join(project, 'dist', name);
    const answer = new Response(change.body ?? (fs.existsSync(file) ? dist(name) : 'no'), { status: change.status ?? (change.body !== undefined || fs.existsSync(file) ? 200 : 404), headers: change.headers });
    Object.defineProperty(answer, 'url', { value: change.url || url.href }); return answer;
  };
  const release = (changes, input = {}) => probeRelease({ url: `${at}/`, host: 'own server', ...input }, project, host(changes));
  assert.equal((await release()).production, true); assert.equal((await release({}, { production: true })).status, 200);
  await assert.rejects(release({ 'robots.txt': { body: 'User-agent: *\nDisallow: /\n' } }), /telling Google to stay away/);
  await assert.rejects(release({ 'index.html': { body: dist('index.html').replace('<head>', '<head><meta name="robots" content="noindex">') } }), /telling Google to stay away/);
  await assert.rejects(release({ 'index.html': { headers: { 'X-Robots-Tag': 'noindex' } } }), /telling Google to stay away/);
  await assert.rejects(release({ 'index.html': { body: dist('index.html').replaceAll(at, 'http://localhost:4321') } }), /its pages say the site is at http:\/\/localhost:4321/);
  await assert.rejects(release({ 'index.html': { url: 'https://drains.host.example/' } }), /live site is at https:\/\/drains\.host\.example/);
  await assert.rejects(release({ 'robots.txt': { status: 404 } }), /no instructions for search engines/); await assert.rejects(release({ 'sitemap-0.xml': { body: '<html>' } }), /can't be read/);
  const more = { 'sitemap-0.xml': { body: dist('sitemap-0.xml').replace('</urlset>', `<url><loc>${at}/prices</loc></url></urlset>`) } };
  await assert.rejects(release({ ...more, prices: { body: dist('index.html'), headers: { 'X-Robots-Tag': 'none' } } }), /\/prices asks not to be listed/); await release({ ...more, prices: { body: dist('index.html') } });
  await assert.rejects(release({}, { url: 'https://localhost/' }), /only opens on this computer/); await assert.rejects(release({}, { url: 'http://www.harbourdrainco.example/' }), /https/);
  await assert.rejects(release({}, { production: false }), /preview invites search engines in/); assert.equal((await release({ 'robots.txt': { body: 'User-agent: *\nDisallow: /\n' } }, { production: false })).production, false);
  // Every one of those has a way past, in the owner's words. A site that isn't there doesn't: there is nothing to record.
  const hidden = { 'robots.txt': { body: 'User-agent: *\nDisallow: /\n' } }, anyway = 'They only want it found by its address';
  await assert.rejects(release(hidden), /theirs to choose[\s\S]*"anyway"/); await assert.rejects(release(hidden, { anyway: 'yes' }), /stay away/, 'a yes is not a reason');
  const chosen = await release(hidden, { anyway }); assert.equal(chosen.anyway, anyway); assert.equal(chosen.url, `${at}/`); assert.match(chosen.tell.join(' '), /as you asked.*stay away/);
  assert.equal((await release({ 'robots.txt': { status: 404 } }, { anyway })).anyway, anyway); await assert.rejects(probeRelease({ url: `${at}/`, host: 'x', anyway }, project, async () => { throw new Error('ENOTFOUND'); }), /did not answer/);
  edit(project, 'dist/robots.txt', () => 'User-agent: *\nDisallow: /\n'); await assert.rejects(release({ 'robots.txt': { body: 'User-agent: *\nAllow: /\n' } }), /isn't ready to go live[\s\S]*stay away/); assert.equal((await release({}, { anyway })).anyway, anyway);
  fs.writeFileSync(path.join(project, 'dist/app.js'), `k="${['shp', 'at_', '9f3a71c04be85d26'.repeat(2)].join('')}"`); await assert.rejects(release({}, { anyway }), error => /private key/.test(error.message) && !/anyway/.test(error.message) && !error.message.includes('9f3a71c0'));
});
test('a site waiting for its domain, a sign-in preview and a bare address are each recorded for what they are', async t => {
  const project = finished(t), at = 'https://www.harbourdrainco.example', files = name => fs.readFileSync(path.join(project, 'dist', name), 'utf8');
  const answer = (body, url, init) => Object.defineProperty(new Response(body, init), 'url', { value: url });
  const serve = (hosts, change = {}) => async address => { const url = new URL(address); if (!hosts.includes(url.host)) throw new Error('getaddrinfo ENOTFOUND'); const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1); return answer(change[name] ?? files(name), url.href); };
  const release = (url, get, more = {}) => probeRelease({ url, host: 'vercel', ...more }, project, get);
  const waiting = await release('https://drains.vercel.app/', serve(['drains.vercel.app'])); assert.equal(waiting.waitingFor, at); assert.match(waiting.note, /isn't connected/);
  await assert.rejects(release('https://drains.vercel.app/', serve(['drains.vercel.app'], { 'robots.txt': 'User-agent: *\nDisallow: /\n' })), /stay away/, 'waiting does not excuse hiding');
  await assert.rejects(release('https://drains.vercel.app/', serve(['drains.vercel.app'], { 'index.html': files('index.html').replaceAll(at, 'https://other.example') })), /its pages say the site is at https:\/\/other\.example/);
  const both = await release('https://harbourdrainco.example/', serve(['harbourdrainco.example', 'www.harbourdrainco.example'])); assert.equal(both.waitingFor, undefined); assert.equal(both.url, `${at}/`);
  await assert.rejects(release('https://harbourdrainco.example/', serve(['harbourdrainco.example'])), /www\.harbourdrainco\.example/);
  const signIn = async address => answer('Sign in', address, { status: 401 }); assert.equal((await release('https://drains-git-new.vercel.app/', signIn, { production: false })).behindSignIn, true); await assert.rejects(release(`${at}/`, signIn), /answered 401/);
  const more = files('sitemap-0.xml').replace('</urlset>', `<url><loc>${at}/prices/</loc></url></urlset>`), hiddenPage = files('index.html').replace('<head>', '<head><meta name="robots" content="noindex">');
  await assert.rejects(release(`${at}/`, serve(['www.harbourdrainco.example'], { 'sitemap-0.xml': more, 'prices/': hiddenPage })), error => /\/prices\//.test(error.message) && !/as a preview/.test(error.message));
  await assert.rejects(release(`${at}/`, serve(['www.harbourdrainco.example'], { 'sitemap-0.xml': files('sitemap-0.xml').replace(`${at}/`, '/') })), /can't be read/);
});
test('a button is called what it says', async t => {
  const link = (inner, name) => project => edit(project, 'dist/index.html', html => html.replace('</main>', `<p><a href="tel:0255500142" aria-label="${name}">${inner}</a></p></main>`));
  const cases = [
    ['other words', link('Ring us', 'Telephone the office'), true],
    ['two words run together', link('<span>Harbour</span><span>Drain Co</span>', 'Harbour Drain Co, home'), true],
    ['letters set one by one and hidden, under another name', link('<span aria-hidden="true">Book a visit</span>', 'Start'), true],
    ['the words, then more', link('Harbour Drain Co', 'Harbour Drain Co, home'), false],
    ['an arrow and a line break', link('Book a<br>visit <span aria-hidden="true">→</span>', 'Book a visit'), false],
    ['the same words twice, for an effect', link('<span aria-hidden="true">Book</span><span aria-hidden="true"> Book</span>', 'Book'), false],
    ['a plus sign', link('+', 'One more'), false],
    ['an ampersand said aloud', link('Chairs &amp; sofas', 'Chairs and sofas'), false],
    ['an accent typed two ways', link('Cafe\u0301 hours', 'Caf\u00e9 hours'), false],
  ];
  for (const [name, change, wrong] of cases) { const project = finished(t); change(project); assert.equal(codes(await audit(project)).includes('name_differs'), wrong, name); }
});
test('the first thing to press on the home page is the way to get in touch', async t => {
  const form = '<form action="/api/enquiry" method="post"><label for="e">Email</label><input id="e" name="email" type="email"><button>Send</button></form>';
  const shop = (opening, { kind = 'service', extra = '', release } = {}) => {
    const project = finished(t); fs.writeFileSync(path.join(project, 'palate.project.json'), JSON.stringify({ profile: { productKind: kind }, release }));
    const html = fs.readFileSync(path.join(project, 'dist/index.html'), 'utf8').replace(/<p>Call <a[\s\S]*?<\/p>/, '');
    for (const [name, body] of [['enquire', form], ['story', '<p>Our story.</p>']]) { fs.mkdirSync(path.join(project, 'dist', name)); fs.writeFileSync(path.join(project, 'dist', name, 'index.html'), html.replace('</main>', `${body}</main>`)); }
    fs.writeFileSync(path.join(project, 'dist/index.html'), html.replace('</main>', `${opening}<h2>More</h2><a href="/enquire/">Enquire</a>${extra}</main>`)); return project;
  };
  const says = async project => codes(await audit(project)).includes('action_not_first');
  assert.equal(await says(shop('<a href="/story/">Our story</a><a href="/enquire/">Book a visit</a>')), true, 'the second thing');
  assert.equal(await says(shop('<p>Nothing to press.</p>')), true, 'nothing at all');
  assert.equal(await says(shop('<a href="#more">Look down</a><a href="/enquire/">Book a visit</a>')), true, 'a link down the page first');
  assert.equal(await says(shop('<a href="/enquire/">Book a visit</a><a href="/story/">Our story</a>')), false);
  assert.equal(await says(shop('<a href="tel:0255500142">Call us</a>')), false);
  assert.equal(await says(shop('<a href="#form">Book a visit</a>', { extra: `<section id="form">${form}</section>` })), false, 'the form is on this page');
  assert.equal(await says(shop(form)), false, 'the form is the opening');
  assert.equal(await says(shop('<a href="https://app.drains.example/start">Start a trial</a>', { kind: 'saas-marketing' })), false);
  assert.equal(await says(shop('<a href="/story/">Our story</a>', { release: { url: 'https://www.harbourdrainco.example/' } })), false, 'a site already live keeps the opening its owner chose');
  assert.equal(await says(shop('<a href="/story/">Our story</a>', { kind: 'editorial' })), false, 'a magazine has no such action');
  // Ways to get in touch that aren't a form.
  const to = (route, body, opening) => { const project = shop(opening); fs.mkdirSync(path.join(project, 'dist', route), { recursive: true }); fs.writeFileSync(path.join(project, 'dist', route, 'index.html'), fs.readFileSync(path.join(project, 'dist/story/index.html'), 'utf8').replace('<p>Our story.</p>', body)); return project; };
  const lines = '<p><a href="tel:0255500142">02 5550 0142</a> or <a href="mailto:hello@harbourdrainco.example">email us</a></p>';
  assert.equal(await says(to('contact', lines, '<a href="/contact/">Contact us</a>')), false, 'a page with a phone number and an email');
  assert.equal(await says(to('book', '<iframe title="Pick a time" src="https://calendly.example/drains"></iframe>', '<a href="/book/">Book a visit</a>')), false, 'a calendar on the page');
  assert.equal(await says(to('book', '<div class="calendly-inline-widget" data-url="https://calendly.com/drains"></div><script src="https://assets.calendly.com/assets/external/widget.js"></script>', '<a href="/book/">Book a visit</a>')), false, 'a calendar put there by a script');
  assert.equal(await says(to('history', lines, '<a href="/history/">Our story</a>')), true, 'a page about something else that happens to have a phone number');
  assert.equal(await says(to('contact', '<iframe title="Map" src="https://www.google.com/maps/embed?pb=1"></iframe>', '<a href="/contact/">Contact us</a>')), true, 'a map is not a way to get in touch');
  assert.equal(await says(shop('<button aria-controls="ask">Ask us</button>', { extra: `<dialog id="ask">${form}</dialog>` })), false, 'a button that opens the form');
  assert.equal(await says(shop('<button>Get started</button>', { extra: `<dialog>${form}</dialog>` })), false, 'whatever the button is called, when a form is what opens');
  assert.equal(await says(to('contact', '<p>Ring 02 5550 0142, any day.</p>', '<a href="/contact/">Contact us</a>')), false, 'a phone number in plain words');
  assert.equal(await says(shop('<button class="play">Play the tune</button><a href="/story/">Our story</a>')), true, 'a button that does something else');
  const boxed = '<style>.b{display:inline-block;padding:1rem;background:#123}</style>';
  assert.equal(await says(shop(`${boxed}<p><a href="/story/">New: we have moved</a></p><a class="b" href="/enquire/">Book a visit</a>`)), false, 'a line of news above the button');
});
test('the button in the header and the one in the opening go to the same place', async t => {
  const page = (header, opening, more = {}) => {
    const project = finished(t); fs.writeFileSync(path.join(project, 'palate.project.json'), JSON.stringify({ profile: { productKind: 'service' }, ...more }));
    const html = fs.readFileSync(path.join(project, 'dist/index.html'), 'utf8').replace(/<p>Call <a[\s\S]*?<\/p>/, '').replace(/<main/, `<header>${header}</header><main`).replace('</head>', '<style>.button{display:inline-block;padding:1rem;background:#123}</style></head>');
    fs.writeFileSync(path.join(project, 'dist/index.html'), html.replace('</main>', `${opening}<h2>More</h2></main>`)); return project;
  };
  const says = async (...of) => codes(await audit(page(...of))).includes('action_split');
  const ring = '<a class="button" href="tel:0255500142">Ring 02 5550 0142</a>', write = '<a class="button button-ink" href="mailto:hello@harbourdrainco.example">Write to us</a>';
  // The phone number is the first link in the code, but it doesn't look like something to press.
  assert.equal(await says(ring, `<a href="tel:0255500142">02 5550 0142</a>${write}`), true, 'one asks for a call, the other for an email');
  assert.equal(await says(ring, `${write}${ring}`), true, 'the main one comes second');
  assert.equal(await says(ring, `${ring}${write}`), false, 'the same first, then another way');
  assert.equal(await says('<a class="button" href="tel:02 5550 0142">Ring</a>', ring), false, 'one number written two ways');
  assert.equal(await says(`${write}${ring}`, ring), false, 'the header offers both');
  assert.equal(await says(ring, '<a class="button" href="tel:+61255500142">Ring us</a>'), false, 'one number, with and without the country');
  assert.equal(await says('<a class="button" href="/">Ask us</a>', '<a class="button" href="/#ask">Ask us</a>'), false, 'one page, and a spot on it');
  assert.equal(await says('<a href="/about/">About</a>', write), false, 'plain links in the header are a menu');
  assert.equal(await says(ring, '<a href="/about/">About</a>'), false, 'no button in the opening to disagree');
  // What counts is what is drawn: a filled or outlined box, whatever it's called and wherever the style is written.
  const styled = async (css, call, mail) => { const project = page(`<a ${call}>Ring</a>`.replace('<a ', '<a href="tel:0255500142" '), `<div class="acts"><a href="tel:0255500142">02 5550 0142</a><a href="mailto:hello@harbourdrainco.example" ${mail}>Write</a></div>`); edit(project, 'dist/index.html', html => html.replace('</head>', `<style>${css}</style></head>`)); return codes(await audit(project)).includes('action_split'); };
  assert.equal(await styled('.ring{background:#123;padding:1rem}.write{background:var(--ink);padding:1rem}:root{--ink:#000}', 'class="ring"', 'class="write"'), true, 'names we have never heard of');
  assert.equal(await styled('header>a{border:2px solid #123;padding:1rem}.acts a[href^="mailto"]{background-color:#000;padding-inline:1rem}', '', ''), true, 'styled by where they sit');
  assert.equal(await styled('.ring{background:#123;padding:1rem}.write{border-bottom:2px solid;padding:1rem 0}', 'class="ring"', 'class="write"'), false, 'an underline is not a box');
  assert.equal(await styled('.ring{background:#123;padding:1rem}.write{background:#000;padding:1rem}.acts .write{background:none}', 'class="ring"', 'class="write"'), false, 'the stronger rule wins');
  assert.equal(await styled('.ring{background:#123;padding:1rem}.write:hover{background:#000}.write{padding:1rem;background:var(--none)}:root{--none:transparent}', 'class="ring"', 'class="write"'), false, 'only filled under a mouse');
  const line = 'background:linear-gradient(red,red) 0 100% / 0 3px no-repeat;padding:1rem';
  assert.equal(await styled(`.ring{${line}}.write{background:#000;padding:1rem}`, 'class="ring"', 'class="write"'), false, 'an underline drawn as a thin background');
  assert.equal(await styled(`.ring{${line} #123}.write{background:linear-gradient(red,blue);padding:1rem}`.replace('padding:1rem #123', 'padding:1rem;background-color:#123'), 'class="ring"', 'class="write"'), true, 'a colour under the line, and a gradient that fills');
  assert.equal(await styled('*{border-width:0;border-style:solid}.p{padding:1rem}.b{border-width:1px}', 'class="p b"', 'class="p b"'), true, 'utility classes');
  assert.equal(await styled('.button.plain{padding:0;background:none}', 'class="button"', 'class="button plain"'), false, 'called a button and drawn as plain words');
  assert.equal(await styled('.ring{background:#123;padding:1rem}@media (min-width:60rem){.write{background:#000;padding:1rem}}', 'class="ring"', 'class="write"'), true, 'drawn only on a wide screen');
  assert.equal(await says(ring, write, { release: { url: 'https://www.harbourdrainco.example/' } }), false, 'a site already live keeps what its owner chose');
});
test('the headline carries the fact that matters most', async t => {
  const project = finished(t); fs.writeFileSync(path.join(project, 'package.json'), '{}'); fs.mkdirSync(path.join(project, '.palate/evidence'), { recursive: true });
  const say = opening => { fs.writeFileSync(path.join(project, '.palate/evidence/facts.json'), JSON.stringify({ claims: [], noClaims: 'One page with no figures.', opening })); return factsCheck(project); };
  const fact = { fact: 'They come seven days a week', source: 'client brief' };
  assert.match(say(undefined).problems.join(), /which fact matters most/);
  assert.equal(say({ ...fact, words: 'seven days a week' }).ok, true);
  assert.match(say({ ...fact, words: 'open every weekend' }).problems.join(), /headline/);
  edit(project, 'dist/index.html', html => html.replace('<h1>Blocked drains</h1>', `<h1>${[...'Flooded'].map(letter => `<span>${letter}</span>`).join('')} drains</h1>`));
  assert.equal(say({ ...fact, words: 'Flooded drains' }).ok, true, 'a headline set letter by letter still says it');
  edit(project, 'dist/index.html', html => html.replace('<p>Harbour Drain Co clears', `<p>${'Word '.repeat(60)}</p><p>Harbour Drain Co clears`));
  assert.match(say({ ...fact, words: 'seven days a week' }).problems.join(), /headline/, 'said further down is not said in the opening');
  fs.writeFileSync(path.join(project, 'palate.project.json'), JSON.stringify({ release: { url: 'https://www.harbourdrainco.example/' } }));
  assert.equal(say(undefined).ok, true, 'a site already live is not held up over it');
});
test('a worry is asked about only when it is named and its answer is missing or late, and never stops anything', async t => {
  const project = finished(t); fs.writeFileSync(path.join(project, 'package.json'), '{}'); fs.mkdirSync(path.join(project, '.palate/evidence'), { recursive: true });
  const opening = { fact: 'They come seven days a week', source: 'client brief', words: 'seven days a week' }, say = worry => { fs.writeFileSync(path.join(project, '.palate/evidence/facts.json'), JSON.stringify({ claims: [], noClaims: 'One page with no figures.', opening, ...(worry && { worry }) })); const said = factsCheck(project); assert.equal(said.ok, true, said.problems.join()); return said.asks; };
  assert.equal(say(), undefined, 'none named, and nothing is said about it'); for (const half of [{}, { worry: 'a big bill' }, { words: 'seven days a week' }, 'a big bill']) assert.equal(say(half), undefined);
  edit(project, 'dist/index.html', html => html.replace('</h1>', '</h1><blockquote>They came on a Sunday.<footer>Bridget, Merewether</footer></blockquote>'));
  assert.equal(say({ worry: 'waiting till Monday', words: 'seven days a week' }), undefined, 'a quote has a footer of its own, and it is no end to the page; and two thirds down a page with twenty words on it is near the top');
  assert.match(say({ worry: 'a big bill', words: 'No call-out fee' }).join(), /"a big bill", and "No call-out fee" isn't on the home page/);
  edit(project, 'dist/index.html', html => html.replace('</main>', `<p>${'Word '.repeat(400)}</p><p>No call-out fee, ever.</p></main>`));
  assert.match(say({ worry: 'a big bill', words: 'No call-out fee' }).join(), /comes 9\d% of the way through the home page/);
});
test('"nothing to check" is refused on a site that states figures', async t => {
  const project = finished(t); fs.writeFileSync(path.join(project, 'package.json'), '{}'); fs.mkdirSync(path.join(project, '.palate/evidence'), { recursive: true });
  const claims = value => { fs.writeFileSync(path.join(project, '.palate/evidence/facts.json'), JSON.stringify(value)); return factsCheck(project); };
  assert.equal(claims({ claims: [], noClaims: 'One page with no figures.', opening: { fact: 'Seven days a week', source: 'client brief', words: 'seven days a week' } }).ok, true);
  edit(project, 'dist/index.html', html => html.replace('</main>', '<p>Trusted since 1998 by 400+ customers, from $180.</p></main>'));
  const result = claims({ claims: [], noClaims: 'Nothing to check.' }); assert.equal(result.ok, false); assert.match(result.problems.join(), /\$180/);
});
test('the search check says no to a build that hides or names localhost', t => {
  const project = finished(t), run = () => spawnSync(process.execPath, [path.join(here, '../gate-seo.mjs'), project], { encoding: 'utf8' });
  fs.copyFileSync(path.join(template, 'src/pages/robots.txt.ts'), path.join(project, 'src/pages/robots.txt.ts')); assert.equal(run().status, 0, run().stderr);
  edit(project, 'dist/robots.txt', () => 'User-agent: *\nDisallow: /\n'); assert.match(run().stderr, /hides the whole site/); assert.equal(run().status, 1);
  for (const name of ['index.html', 'sitemap-0.xml', 'sitemap-index.xml', 'robots.txt', 'llms.txt']) edit(project, `dist/${name}`, text => text.replaceAll('https://www.harbourdrainco.example', 'http://localhost:4321')); assert.match(run().stderr, /names localhost/); assert.equal(run().status, 1);
});
test('pages made from a plain list are read from the build; pages made on request stay unknown', t => {
  const project = finished(t), at = 'https://www.harbourdrainco.example', run = () => spawnSync(process.execPath, [path.join(here, '../gate-seo.mjs'), project], { encoding: 'utf8' });
  fs.writeFileSync(path.join(project, 'palate.project.json'), '{}'); fs.copyFileSync(path.join(template, 'src/pages/robots.txt.ts'), path.join(project, 'src/pages/robots.txt.ts'));
  const source = path.join(project, 'src/pages/[drain].astro'); fs.writeFileSync(source, "---\nexport const getStaticPaths = () => ['sinks'].map(drain => ({ params: { drain } }));\n---\n<h1>Drain</h1>");
  fs.mkdirSync(path.join(project, 'dist/sinks')); const html = fs.readFileSync(path.join(project, 'dist/index.html'), 'utf8'); fs.writeFileSync(path.join(project, 'dist/sinks/index.html'), html.replace(`rel="canonical" href="${at}/"`, `rel="canonical" href="${at}/sinks/"`));
  assert.match(run().stderr, /route missing from the sitemap[\s\S]*\/sinks/);
  edit(project, 'dist/sitemap-0.xml', xml => xml.replace('</urlset>', `<url><loc>${at}/sinks/</loc></url></urlset>`)); assert.equal(run().status, 0, run().stderr);
  fs.writeFileSync(source, '---\nexport const prerender = false;\n---\n<h1>Drain</h1>'); assert.equal(run().status, 2); assert.match(run().stderr, /not enumerable/);
});

function visitor(origin = 'https://site.example') {
  const loaded = []; const w = { location: { origin, protocol: new URL(origin).protocol, pathname: '/contact/', search: '?email=a@b.example' }, document: { title: 'Secret title', createElement: () => ({}), head: { append: item => loaded.push(item.src) } } };
  return { w, loaded };
}
const sent = w => JSON.stringify([w.dataLayer?.map(item => [...(item.length === undefined ? [item] : item)]), w.fbq?.queue]);
test('visitor counting does nothing with no ID, on another address, or with a wrong ID', () => {
  for (const config of [{}, null, { ga4Id: '', metaPixelId: '', gtmId: '' }, { ga4Id: 'UA-1' }, { metaPixelId: 'abc' }, { gtmId: 'GTM-A', ga4Id: 'G-A' }]) { const { w, loaded } = visitor(); const m = createMeasurement(config && { ...config, origin: 'https://site.example' }, w); m.allow(); m.lead(); assert.equal(m.stop(), false); assert.deepEqual(loaded, []); assert.equal(w.dataLayer, undefined); assert.equal(w.fbq, undefined); }
  for (const origin of ['https://preview.example', 'http://site.example']) { const { w, loaded } = visitor(origin); createMeasurement({ ga4Id: 'G-TEST1', origin: 'https://site.example' }, w).allow(); assert.deepEqual(loaded, []); }
});
test('nothing is sent before a yes or after a no, and nothing private ever', () => {
  for (const config of [{ ga4Id: 'G-TEST1', metaPixelId: '123456' }, { gtmId: 'GTM-TEST1' }]) {
    const { w, loaded } = visitor(), m = createMeasurement({ ...config, origin: 'https://site.example' }, w);
    m.lead(); assert.equal(m.stop(), false); assert.deepEqual(loaded, []); assert.equal(w.dataLayer, undefined);
    m.allow(); m.allow(); assert.equal(loaded.length, config.gtmId ? 1 : 2); const before = sent(w); assert.doesNotMatch(before, /email|Secret/); assert.equal(before.match(/"(?:site_)?page_view"/g).length, 1);
    m.lead(); m.lead(); assert.equal(sent(w).split(/generate_lead/).length - 1, 1);
    assert.equal(m.stop(), true); const after = sent(w); m.lead(); m.allow(); assert.equal(sent(w), after); assert.equal(m.stop(), false);
  }
  const { w, loaded } = visitor(); w.dataLayer = []; createMeasurement({ ga4Id: 'G-TEST1', origin: 'https://site.example' }, w).allow(); assert.deepEqual(loaded, [], 'a tag already on the page is left alone');
});
test('the starter pins clean versions and ships what every site needs', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(template, 'package.json'))), lock = JSON.parse(fs.readFileSync(path.join(template, 'package-lock.json')));
  for (const [name, version] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.overrides })) { assert.match(version, /^\d+\.\d+\.\d+$/, `${name} is pinned`); assert.equal(lock.packages[`node_modules/${name}`]?.version, version, `${name} in the lockfile`); }
  for (const name of ['src/launch/fallback.woff2', 'src/launch/fallback-licence.txt', 'src/pages/404.astro', 'public/_headers', 'vercel.json', 'src/redirects.json', 'src/launch/Measurement.astro']) assert.ok(fs.existsSync(path.join(template, name)), name);
  assert.match(pkg.scripts.deploy, /palate\.mjs audit && vercel deploy --prod/);
});
