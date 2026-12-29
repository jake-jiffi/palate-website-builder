// The plugin's own audit on a site that is already finished. An update to the rules is never the reason
// somebody can't publish a site that published yesterday. A site nobody can find, or a form that sends
// nothing, still stops it, however old the site is.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execute } from '../live/cli.mjs';
import { sha256, stable } from '../live/project.mjs';
import { keep } from '../live/drift/keep.mjs';
import { finished, room, read, write } from './lib/keep-site.mjs';

const AT = 'https://wattlestreet.example', TITLES = { '/': 'Wattle Street Upholstery', '/about/': 'Our bench', '/enquire/': 'Ask us', '/thanks/': 'Thank you' };
const nav = '<nav><a href="/">Home</a><a href="/about/">Our bench</a><a href="/enquire/">Ask us</a></nav>', form = '<form method="post" action="/api/enquiry"><label for="e">Email</label><input id="e" name="email" type="email"><button>Send</button></form>';
const page = (route, body, head = '') => `<!doctype html><html lang="en-AU"><head><title>${TITLES[route]}</title><meta name="viewport" content="width=device-width"><meta name="description" content="About ${TITLES[route]}."><meta property="og:image" content="${AT}/img/share.png"><link rel="canonical" href="${AT}${route}">${head}</head><body>${nav}<main data-motion="arrive"><h1>${TITLES[route]}</h1>${body}</main></body></html>`;
const file = route => `dist${route}index.html`;
/** A finished copy of a site that works. `change(route, html)` puts something wrong with it. */
const build = (project, change = (route, html) => html, robots = `User-agent: *\nAllow: /\n\nSitemap: ${AT}/sitemap-index.xml\n`) => {
  const bodies = { '/': '<p>Chairs mended. <a href="/enquire/">Ask us</a></p>', '/about/': '<p>Nell and Arlo.</p>', '/enquire/': `${form}<p><a href="/thanks/">What happens next</a></p>`, '/thanks/': '<p>We have it.</p>' };
  for (const [route, body] of Object.entries(bodies)) write(project, file(route), change(route, page(route, body, route === '/thanks/' ? '<meta name="robots" content="noindex">' : '')));
  write(project, 'dist/robots.txt', robots); write(project, 'dist/img/share.png', 'x'); return null;
};
const digest = (project, keepFile) => { const at = path.join(project, '.palate/runtime/digest.json'), value = JSON.parse(fs.readFileSync(at, 'utf8')); value.files = value.files.filter(item => keepFile(item.path)); fs.writeFileSync(at, JSON.stringify(value)); return sha256(stable(value.files)); };
/** `age`: 'first' has no audit of its own, as sites made with Palate 2.1 don't. 'middle' has one, but its publishing never asked it. 'now' is made by this copy. */
async function site(t, age, made = {}) {
  const project = await finished(room(t)); build(project);
  if (age === 'first') { for (const name of ['live/audit', 'live/drift']) fs.rmSync(path.join(project, '.palate/runtime', name), { recursive: true }); digest(project, name => !/^live\/(?:audit|drift)\//.test(name)); fs.rmSync(path.join(project, 'src/launch'), { recursive: true, force: true }); }
  if (age === 'middle') { fs.rmSync(path.join(project, '.palate/runtime/live/audit/publish.mjs')); digest(project, name => name !== 'live/audit/publish.mjs'); }
  const at = path.join(project, 'palate.project.json'), state = JSON.parse(fs.readFileSync(at, 'utf8')); fs.writeFileSync(at, JSON.stringify({ ...state, stage: 'released', release: { url: `${AT}/`, host: 'vercel', production: true, at: new Date(Date.now() - 864e5).toISOString() }, ...made }));
  await keep(project, 'start'); return project;
}
const publish = (project, change, robots, extra = {}) => { build(project, change, robots); return keep(project, 'publish', { build: async () => build(project, change, robots), look: async () => ({ faults: [] }), ...extra }); };
/** Published once already, so anything said about its age has been said. */
const settle = async (project, change) => { for (let i = 0; i < 4; i++) { const answer = await publish(project, change); if (answer.ok && !answer.live) return; } assert.fail('never settled'); };
const misnamed = (route, html) => route === '/about/' ? html.replace('</main>', '<a href="/enquire/" aria-label="Contact form">Write to Nell</a></main>') : html;
const JARGON = /\b(?:canonical|robots|sitemap|noindex|schema|json|aria|audit|dist|html|css|url|meta|token|exit|rule)\b|_|—/i;

for (const age of ['first', 'middle']) test(`${age}: something only the new rules find is said in plain words, offered once, and goes ahead`, async t => {
  const project = await site(t, age); await settle(project);
  const answer = await publish(project, misnamed); assert.equal(answer.ok, true, answer.do);
  assert.match(answer.live, /A button or link is called something other than the words it shows\./); assert.match(answer.live, /Want me to fix (?:it|them)\?$/); assert.match(answer.live, /doesn't stop it going live|don't stop it going live/); assert.doesNotMatch(answer.live, JARGON);
  assert.match(answer.context, /audit details/); assert.match(answer.context, /name_differs/);
  const again = await publish(project, misnamed); assert.deepEqual([again.ok, again.live], [true, undefined], 'and it is not said twice');
});
test('a long list is kept short, and the whole of it is there for whoever fixes it', async t => {
  const project = await site(t, 'first'), answer = await publish(project); assert.equal(answer.ok, true, answer.do);
  assert.ok(answer.live.split(/\s+/).length < 110, answer.live); assert.match(answer.live, /There are \d+ smaller ones too\./); assert.doesNotMatch(answer.live, JARGON); assert.ok(answer.context.split('\n').length > 3);
});

// Put together here so no key-shaped text sits in this file.
const KEY = ['sk', 'live', 'q7Zt4KxW9bRn2MhV6cYp8LdJ'].join('_'), leaky = (route, html) => route === '/about/' ? html.replace('</main>', `<script>const k='${KEY}'</script></main>`) : html;
const HARM = {
  'the whole site tells Google to stay away': [undefined, 'User-agent: *\nDisallow: /\n', /telling Google to stay away/],
  'the home page asks not to be listed': [(route, html) => route === '/' ? html.replace('</head>', '<meta name="robots" content="noindex"></head>') : html, undefined, /telling Google to stay away/],
  'a page in the menu asks not to be listed': [(route, html) => route === '/about/' ? html.replace('</head>', '<meta name="robots" content="noindex"></head>') : html, undefined, /not to be listed in search\.[^]*Where: \/about\//],
  'Google is kept out of one page': [undefined, 'User-agent: *\nAllow: /\nDisallow: /about/\n', /told not to read a page\.[^]*Where: \/about\//],
  'a form sends nothing': [(route, html) => route === '/enquire/' ? html.replace(' action="/api/enquiry"', '') : html, undefined, /nowhere to send/],
};
for (const age of ['first', 'middle', 'now']) for (const [name, [change, robots, says]] of Object.entries(HARM)) test(`${age}: ${name}, so it stops`, async t => {
  const project = await site(t, age); if (age !== 'now') await settle(project);
  for (let i = 0; i < 3; i++) { const answer = await publish(project, change, robots); assert.equal(answer.ok, false, `try ${i + 1} went through`); assert.equal(answer.live, undefined); assert.match(answer.do, says); }
});
test('a form the safety settings would block stops it, and a font they would block does not', async t => {
  const project = await site(t, 'first'); await settle(project); const policy = "/*\n  Content-Security-Policy: default-src 'self'; form-action 'self'; font-src 'self'\n";
  write(project, 'dist/_headers', policy); const away = (route, html) => route === '/enquire/' ? html.replace('/api/enquiry', 'https://forms.other.example/send') : html;
  assert.equal((await publish(project, away)).ok, false);
  const image = (route, html) => route === '/about/' ? html.replace('</main>', '<iframe title="Map" src="https://maps.other.example/"></iframe></main>') : html; assert.equal((await publish(project, image)).ok, true);
});
for (const age of ['first', 'middle', 'now']) test(`${age}: a settings file or a server's key in the finished site stops it by itself`, async t => {
  const project = await site(t, age); if (age !== 'now') await settle(project);
  for (const [name, text, says] of [['.env', 'ANYTHING=1\n', /private settings in \.env/], ['server.pem', ['-----BEGIN PRIVATE', ' KEY-----\n', 'a1B2'.repeat(16), '\n-----END PRIVATE', ' KEY-----'].join(''), /server's key in server\.pem/]]) {
    const put = async at => { fs.rmSync(path.join(at, 'dist'), { recursive: true, force: true }); build(at); write(at, `dist/${name}`, text); return null; };
    await put(project);
    const answer = await keep(project, 'publish', { build: put, look: async () => ({ faults: [] }) }); assert.equal(answer.ok, false, name); assert.match(answer.do, says); assert.ok(!JSON.stringify(answer).includes('a1B2a1B2'));
  }
});
const outside = (extra, robots) => async project => { await settle(project); const put = async at => { build(at, undefined, robots); for (const [name, text] of Object.entries(extra)) write(at, `dist/${name}`, text); return null; }; await put(project); return keep(project, 'publish', { build: put, look: async () => ({ faults: [] }) }); };
test('a library that mentions this computer, or a thank-you page kept from Google, does not stop a site that published before', async t => {
  for (const age of ['first', 'middle']) {
    assert.equal((await outside({ '_astro/lib.js': 'const s={studio:"http://localhost:3333"};export default s;' })(await site(t, age))).ok, true, `${age}: mentions it`);
    const calls = await outside({ '_astro/own.js': 'fetch("http://localhost:3000/api")' })(await site(t, age)); assert.equal(calls.ok, true, `${age}: calls it, and always has`); assert.match(calls.context, /script_calls_here/);
    assert.equal((await outside({}, `User-agent: *\nAllow: /\nDisallow: /thanks/\n\nSitemap: ${AT}/sitemap-index.xml\n`)(await site(t, age))).ok, true, `${age}: robots.txt`);
  }
});
test('a thank-you page that was meant to be hidden stops nothing', async t => { const project = await site(t, 'first'); assert.equal((await publish(project)).ok, true); });

test('a site made by this copy is held to what its own copy knows', async t => {
  const project = await site(t, 'now'), untitled = (route, html) => route === '/about/' ? html.replace(/<meta name="description"[^>]*>/, '') : html;
  const answer = await publish(project, untitled); assert.equal(answer.ok, false); assert.match(answer.do, /A page has no description/);
});
test('and only told about what its own copy never heard of', async t => {
  const project = await site(t, 'now'), own = '.palate/runtime/live/audit/index.mjs';
  write(project, own, 'export const audit = async () => ({ ok: true, findings: [], notes: [], pages: 4 });\n');
  let answer; for (let i = 0; i < 3 && !(answer = await publish(project, misnamed)).ok; i++); assert.equal(answer.ok, true, answer.do); assert.match(answer.live, /Want me to fix/);
});

test('a site that hides itself on this computer and not on its host is judged as its host would build it', async t => {
  const project = await site(t, 'first'); await settle(project); build(project, undefined, 'User-agent: *\nDisallow: /\n'); const seen = [];
  const answer = await keep(project, 'publish', { look: async () => ({ faults: [] }), build: async (at, env = {}) => { seen.push(env); return build(at, undefined, env.SITE_ENV === 'production' ? undefined : 'User-agent: *\nDisallow: /\n'); } });
  assert.equal(answer.ok, true, answer.do); assert.deepEqual(seen.at(-1), { SITE_ENV: 'production', SITE_URL: AT });
});
test('the finished copy that was verified is the one left behind, even when the look-over is cut off', async t => {
  const project = await site(t, 'first'); await settle(project); build(project); write(project, 'dist/mark.txt', 'verified'); const age = fs.statSync(path.join(project, 'dist/index.html')).mtimeMs;
  const look = async () => ({ faults: [] }), again = async at => { fs.rmSync(path.join(at, 'dist'), { recursive: true, force: true }); return build(at); };
  assert.equal((await keep(project, 'publish', { build: again, look })).ok, true); assert.equal(read(project, 'dist/mark.txt'), 'verified'); assert.equal(fs.statSync(path.join(project, 'dist/index.html')).mtimeMs, age);
  // Cut off: the process is gone before it can put anything back.
  fs.renameSync(path.join(project, 'dist'), path.join(project, '.palate/keep/dist')); write(project, 'dist/half.txt', 'x');
  assert.equal((await keep(project, 'publish', { build: again, look })).ok, true); assert.equal(read(project, 'dist/mark.txt'), 'verified'); assert.equal(fs.existsSync(path.join(project, 'dist/half.txt')), false);
});
test('an older site whose address nobody recorded is not stopped over it, and is not called checked', async t => {
  const project = await site(t, 'first', { release: undefined, stage: 'verified' }), local = (route, html) => html.replaceAll(AT, 'http://localhost:4321');
  let answer; for (let i = 0; i < 3; i++) answer = await publish(project, local);
  assert.equal(answer.ok, true, answer.do); const first = await publish(await site(t, 'first', { release: undefined, stage: 'verified' }), local); assert.match(first.context, /Couldn't tell whether search engines can find this site/);
});
test('an audit that breaks does not stop an older site, and never reads as a pass', async t => {
  const project = await site(t, 'first'); await settle(project); const answer = await publish(project, undefined, undefined, { inspect: async () => { throw new Error('broken'); } });
  assert.equal(answer.ok, true); assert.match(answer.context, /couldn't be checked/i);
});

const slow = project => { const at = '.palate/keep/last.json'; write(project, at, JSON.stringify({ ...JSON.parse(read(project, at)), took: 200000 })); };
for (const [name, extra, before] of [['on an older site', {}], ['when the look-over is skipped for time', {}, slow], ['when the look-over breaks', { inspect: async () => { throw new Error('broken'); } }]]) test(`a private key always stops it, ${name}, and is never shown`, async t => {
  const project = await site(t, 'first'); await settle(project);
  for (let i = 0; i < 3; i++) {
    before?.(project); const answer = await publish(project, leaky, undefined, extra), all = JSON.stringify(answer); assert.equal(answer.ok, false, `try ${i + 1} went through`); assert.equal(answer.live, undefined);
    for (const text of [answer.do, answer.say.join(' ')]) { assert.match(text, /private key/); assert.match(text, /Stripe/); assert.match(text, /[Aa]nyone could use it/); assert.match(text, /[Rr]eplace it with the service that issued it/); }
    assert.ok(!all.includes(KEY) && !all.includes(KEY.slice(8, 20)), 'the key itself is never repeated');
  }
});
test('and on a site made by this copy, and in the check command', async t => {
  const project = await site(t, 'now'); const answer = await publish(project, leaky); assert.equal(answer.ok, false); assert.match(answer.say.join(' '), /private key/); assert.ok(!JSON.stringify(answer).includes(KEY.slice(8, 20)));
  const older = await site(t, 'first'); build(older, leaky); const check = await execute({ command: 'audit', project: older, action: 'details' }); assert.equal(check.ok, false); assert.match(check.output, /private key/); assert.ok(!JSON.stringify(check).includes(KEY.slice(8, 20)));
});
test('the owner is told when the look-over was skipped for time, and the site still goes out', async t => {
  const project = await site(t, 'first'); await settle(project); slow(project); const answer = await publish(project);
  assert.equal(answer.ok, true, answer.do); assert.match(answer.live, /skipped/); assert.match(answer.live, /too long to build/); assert.match(answer.live, /\?$/); assert.doesNotMatch(answer.live, JARGON); assert.ok(answer.say.includes(answer.live)); assert.match(answer.context, /couldn't be checked/);
});

test('the check command says what is new and what stops it, from the plugin\'s copy', async t => {
  const project = await site(t, 'first'); build(project, misnamed); const answer = await execute({ command: 'audit', project, action: 'details' });
  assert.equal(answer.ok, true); assert.match(answer.output, /^Nothing here stops this site going live, with 1 thing for the owner to settle, below\./); assert.match(answer.output, /name_differs/);
  build(project, HARM['a form sends nothing'][0]); const bad = await execute({ command: 'audit', project }); assert.equal(bad.ok, false); assert.match(bad.output, /A form has nowhere to send/);
});
