// Does a form send what people type? Tried in a real browser, against a stand-in on this computer.
import test from './lib/counted.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { tryForms } from '../live/audit/forms.mjs';
import { readSite } from '../live/audit/site.mjs';
import { findBrowser } from '../live/motion/browser.mjs';
import { HEALTHY, page as shell } from './lib/healthy-sites.mjs';
import { audit } from '../live/audit/index.mjs';
import { formsOf, stamp } from '../live/audit/enquiries.mjs';
import { privateIn } from '../live/audit/secrets.mjs';

const skip = findBrowser() ? false : 'no Chrome, Edge or Brave on this computer';
const BOXES = '<label>Name <input name="name" required></label><label>Email <input type="email" name="email" required></label><label>Message <textarea name="message" required></textarea></label><button>Send</button>';
const MOTION = '<script>addEventListener("scroll",()=>document.body.classList.toggle("moved"))</script>';
const on = (then, last = 'event.target.reset()') => `<script>document.querySelector('form').addEventListener('submit', async event => { event.preventDefault(); const data = new FormData(event.target); ${then}; ${last} })</script>`;
async function run(t, bodies, options, more = {}) {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'palate-forms-')); t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  for (const [route, body] of Object.entries({ '/': '<p>Home</p>', '/thanks/': '<p>Thanks</p>', ...bodies })) { const file = path.join(project, 'dist', route, 'index.html'); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, `<!doctype html><html lang="en"><head><title>x</title></head><body><main><h1>x</h1>${body}</main></body></html>`); }
  for (const [name, text] of Object.entries(more)) { fs.mkdirSync(path.dirname(path.join(project, name)), { recursive: true }); fs.writeFileSync(path.join(project, name), text); }
  const { dead, unproven, untried } = await tryForms(await readSite(project), { phone: false, ...options }); return { project, dead: dead.map(([page]) => page.address), unproven: [...unproven, ...untried.map(([page, , why]) => [page, why])].map(([page, why]) => `${page.address} ${why}`) };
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
for (const [name, body] of Object.entries(DEAD)) test(`dead: ${name}`, { skip }, async t => { const { dead, unproven } = await run(t, { '/ask/': body }); assert.deepEqual({ dead, unproven }, { dead: ['/ask/'], unproven: [] }); });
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
for (const [name, body] of Object.entries(SENDS)) test(`sends: ${name}`, { skip }, async t => { const { dead, unproven } = await run(t, { '/ask/': body }); assert.deepEqual({ dead, unproven }, { dead: [], unproven: [] }); });
test('what it cannot tell, it says, and does not call dead', { skip }, async t => {
  const guard = await run(t, { '/ask/': form() + on("await fetch('https://challenge.other.example/token')", '') }); assert.deepEqual(guard.dead, []); assert.match(guard.unproven[0], /something else first/);
  const picky = await run(t, { '/ask/': form() + on("event.target.name.setCustomValidity('No'); event.target.name.setAttribute('aria-invalid', 'true')", '') }); assert.deepEqual(picky.dead, []); assert.match(picky.unproven[0], /only a person can answer/);
  const leaning = await run(t, { '/ask/': form() + on('window.partner?.send(data)', '') + '<script src="https://forms.other.example/embed.js"></script>' }); assert.deepEqual(leaning.dead, []); assert.match(leaning.unproven[0], /another company's script/);
});
test('without a browser it says so, and only calls dead what it can read', async t => {
  const saved = process.env.PALATE_BROWSER, home = process.env.HOME; process.env.PALATE_BROWSER = '/usr/bin/false'; t.after(() => { if (saved === undefined) delete process.env.PALATE_BROWSER; else process.env.PALATE_BROWSER = saved; process.env.HOME = home; });
  const result = await run(t, { '/ask/': form(), '/book/': form('id="b"') + MOTION, '/fine/': form('id="c" action="/api/x" method="post"') + MOTION }); assert.deepEqual(result.dead, ['/ask/']); assert.deepEqual(result.unproven.map(line => line.split(' ')[0]).sort(), ['/book/', '/fine/'], 'nobody pressed either of them');
});
test('a working part of the page is not a way to write to the owner', { skip }, async t => {
  const tool = '<form><label>Kind <select name="kind"><option value="2">Fern</option></select></label><label>How many <input type="number" name="many" value="6" required></label><button>Work it out</button><p role="status"></p></form>';
  const quiet = await run(t, { '/a/': tool + on("document.querySelector('p').textContent = 'Six'") }); assert.deepEqual([quiet.dead, quiet.unproven], [[], []]);
  assert.deepEqual((await run(t, { '/a/': form('', '<label>Email <input name="where" type="email"></label><button>Keep me posted</button>') + on('') })).dead, ['/a/'], 'a newsletter box is one');
  assert.deepEqual((await run(t, { '/a/': form('', '<label for="n">Your name</label><input id="n" name="f1"><label>Day <input type="date" name="f2"></label><button>Ask for it</button>') + on('') })).dead, ['/a/'], 'known by its label');
});
test('a search box, an email address, a host that collects forms and a page a server answers are left alone', async t => {
  const left = await run(t, { '/a/': '<form role="search"><input name="x"></form>', '/b/': '<form action="/find/"><input type="search" name="q"></form>', '/c/': form('action="mailto:hello@x.example"'), '/d/': form('data-netlify="true"') }); assert.deepEqual([left.dead, left.unproven], [[], []]);
  assert.deepEqual((await run(t, { '/ask/': form('method="post"') }, {}, { 'src/pages/ask/index.astro': '---\nexport const prerender = false;\n---\n' })).dead, []);
});

// ---- the rule: certain and serious stops, not certain is said, and nothing hangs
const ASKING = {
  'a sum to answer': form('', `${BOXES.replace('<button>', '<label>What is 3 + 4? <input name="sum" required></label><button>')}`) + on("if (data.get('sum') !== '7') { document.querySelector('h1').textContent = 'That sum is not right. Please try again.'; return; } await fetch('/api/enquiry', { method: 'POST', body: data })"),
  "a captcha the site's own script draws": form() + '<div class="check"></div><script src="/captcha.js"></script>' + on("if (!window.solved) { document.querySelector('.check').textContent = 'Please show us you are a person first.'; return; } await fetch('/api/enquiry', { method: 'POST', body: data })", ''),
  'a captcha that says nothing': form() + on('if (!window.solved) return', '').replace("; ; });", '; });'),
};
for (const [name, body] of Object.entries(ASKING)) test(`couldn't check, and not dead: ${name}`, { skip }, async t => { const { dead, unproven } = await run(t, { '/ask/': body }); assert.deepEqual(dead, []); assert.equal(unproven.length, 1, name); });
// A form is judged by what it does when it's pressed, and never by words near it. Before it's connected, one that
// tells the visitor plainly that nothing went is allowed and mentioned. One that says it went never is.
const NOTE = "This form isn't connected yet, so a message sent from it won't arrive.", YET = `<p>${NOTE}</p>`, SAYS = text => on(`document.querySelector('h1').textContent = ${JSON.stringify(text)}`, ''), SENT = 'Thanks, your message has been sent.';
const AFTER = script => `<script>if (location.search || sessionStorage.pressed) { ${script} } document.querySelector('form').addEventListener('submit', () => { sessionStorage.pressed = 1; })</script>`;
for (const [name, body] of Object.entries({
  'said when the button is pressed': form() + SAYS("This form isn't connected yet, so nothing was sent."),
  'said with thanks, when the button is pressed': form() + SAYS("Thanks, but this form isn't connected yet. Nothing was sent. Please ring us instead."),
  'said on the page, with nothing behind the button': YET + form(),
  'said on the page, and it posts to itself': YET + form('method="post"') + MOTION,
  'said on the page and again on pressing, with the boxes kept': YET + form() + SAYS('Your message was not sent.'),
  'said in a box the browser puts up': form() + on(`alert("This form isn't connected yet, so your message wasn't sent.")`, ''),
})) test(`not connected, and honest: ${name}`, { skip }, async t => { const { dead, unproven } = await run(t, { '/ask/': body }); assert.deepEqual(dead, []); assert.match(unproven.join(), /^\/ask\/ it says (?:it isn't connected yet|the message wasn't sent)$/); });
for (const [name, body] of Object.entries({
  // The review's six.
  'a note on the page, a post to itself, and then "sent"': YET + form('method="post"') + AFTER(`document.querySelector('h1').textContent = ${JSON.stringify(SENT)}`),
  'a note on the page, and thanks a moment after it reloads': YET + form() + AFTER(`setTimeout(() => { document.querySelector('h1').textContent = ${JSON.stringify(SENT)}; }, 900)`),
  '"sent", with the truth in brackets': form() + SAYS(`${SENT} (Demo: this form is not connected yet.)`),
  '"we have your message", beside a line about privacy': form() + SAYS('Thanks, we have your message. Your details are not sent to anyone else.'),
  'a note nobody can see': `<p style="display:none">${NOTE}</p>` + form(),
  'a note about another form': "<p>The newsletter form isn't connected yet.</p>" + form(),
  // Six more.
  '"sent" in a box the browser puts up, under a note': YET + form() + on(`alert(${JSON.stringify(SENT)})`),
  '"sent" on the button itself': YET + form() + on("document.querySelector('button').textContent = 'Sent'", ''),
  'a note on the page, and thanks four seconds after pressing': YET + form() + on(`setTimeout(() => { document.querySelector('h1').textContent = ${JSON.stringify(SENT)}; }, 4300)`, ''),
  '"sent" that shows for a second and goes': YET + form() + on("const h = document.querySelector('h1'); h.textContent = 'Message sent!'; setTimeout(() => { h.textContent = 'x'; }, 1200)", ''),
  '"sent" and "please", which used to read as a question': form() + SAYS('Your message has been sent. Please allow two days for a reply.'),
  'a note faded out, pushed off the page or the colour of the page': `<p style="opacity:0">${NOTE}</p><p style="position:absolute;left:-99em">${NOTE}</p><p style="color:#fff;background:#fff">${NOTE}</p>` + form(),
  'both in one sentence': form() + SAYS("Your message has been sent, although this form isn't connected yet."),
  // And the ones already known.
  'says sent, whatever the page says': YET + form() + SAYS(SENT),
  'clears the boxes as if it had worked, under a note': YET + form() + on(''),
  'hands people to a thank-you page': YET + form('action="/thanks/"') + MOTION,
})) test(`not connected, and not honest about it: ${name}`, { skip }, async t => { const { dead, unproven } = await run(t, { '/ask/': body }); assert.deepEqual({ dead, unproven }, { dead: ['/ask/'], unproven: [] }); });
test('owning up on one page excuses the form there, and not the same form on another', { skip }, async t => {
  const { dead, unproven } = await run(t, { '/ask/': YET + form() + MOTION, '/book/': form() + MOTION, '/c/': YET + form(), '/d/': form() }); assert.deepEqual(dead.sort(), ['/book/', '/d/']); assert.deepEqual(unproven.map(line => line.split(' ')[0]).sort(), ['/ask/', '/c/']);
});
test('a dead form with an honest line beside it is still dead when nobody could press it', async t => { const { dead } = await run(t, { '/ask/': YET + form() }, { browse: false }); assert.deepEqual(dead, ['/ask/']); });
test('a form that really sends is never held up by what the page says about it', { skip }, async t => { const { dead, unproven } = await run(t, { '/ask/': YET + form() + on("const reply = await fetch('/api/enquiry', { method: 'POST', body: data }); document.querySelector('h1').textContent = reply.ok ? 'Thanks, your message has been sent.' : 'It wasn\\'t sent.'") }); assert.deepEqual({ dead, unproven }, { dead: [], unproven: [] }); });
test('a script that breaks when the button is pressed is dead', { skip }, async t => assert.deepEqual((await run(t, { '/ask/': form() + on('nowhere.to.send(data)') })).dead, ['/ask/']));
test('a page that never lets go is given up on, and said', { skip }, async t => {
  const began = Date.now(), { dead, unproven } = await run(t, { '/ask/': form() + on('while (true) {}') }, { limit: 12000 });
  assert.ok(Date.now() - began < 40000, `${Date.now() - began} ms`); assert.deepEqual(dead, []); assert.match(unproven[0], /^\/ask\/ .*too long/);
});
test('more forms than there is time for are said, not skipped in silence', { skip }, async t => {
  const pages = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`/p${i}/`, form(`id="f${i}"`) + on('')])), { dead, unproven } = await run(t, pages); assert.equal(dead.length + unproven.length, 8);
});
const NOBODY = "Enquiries aren't reaching anyone yet.";
test('a form that posts where nobody answers is said in so many words, and stops nothing', { skip }, async t => {
  const says = async (body, more) => { const { project, dead } = await run(t, { '/ask/': body }, {}, more); assert.deepEqual(dead, []); return (await audit(project)).tell.filter(line => line.startsWith(NOBODY)); };
  const script = form() + on("await fetch('/api/enquiry', { method: 'POST', body: data })"), plain = form('action="/api/enquiry" method="post"');
  for (const body of [script, plain]) { const said = await says(body); assert.equal(said.length, 1); assert.match(said[0], /\/ask\/ sends to \/api\/enquiry/); }
  assert.equal((await says(form('data-netlify="true"'), { 'vercel.json': '{}', 'package.json': '{"scripts":{"deploy":"vercel --prod"}}' })).length, 1, "Netlify's forms, on Vercel");
  for (const to of ['https://formspree.io/f/YOUR_FORM_ID', 'https://formspree.io/f/your-form-id', 'https://example.com/form']) assert.equal((await says(form(`action="${to}" method="post"`))).length, 1, to);
  for (const more of [{ 'api/enquiry.ts': 'x' }, { 'api/enquiry/index.js': 'x' }, { 'api/[name].ts': 'x' }, { 'src/pages/api/enquiry.ts': 'x' }, { 'functions/api/enquiry.js': 'x' }, { 'vercel.json': '{"rewrites":[{"source":"/api/:path*","destination":"https://x.example/:path*"}]}' }, { 'public/_redirects': '/api/* https://x.example/:splat 200\n' }, { 'netlify.toml': '[[redirects]]\nfrom = "/api/*"\nto = "https://x.example/:splat"\n' }]) assert.deepEqual(await says(plain, more), [], Object.keys(more)[0]);
});
for (const [name, { pages, files = {} }] of Object.entries(HEALTHY)) test(`healthy: ${name}`, { skip }, async t => {
  const { project, dead, unproven } = await run(t, {}, { browse: false }); fs.rmSync(path.join(project, 'dist'), { recursive: true }); assert.deepEqual([dead, unproven], [[], []]);
  for (const [route, body] of Object.entries(pages)) { const file = path.join(project, 'dist', route, 'index.html'); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, shell(name, body)); }
  for (const [file, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(project, file)), { recursive: true }); fs.writeFileSync(path.join(project, file), text); }
  const result = await audit(project), stops = result.findings.filter(item => /^(?:form_goes_nowhere|secret_published|settings_published)$/.test(item.code));
  assert.deepEqual(stops, []); assert.deepEqual(result.tell, []); assert.deepEqual(privateIn(path.join(project, 'dist')), []);
});
test('only a message somebody saw arrive is a yes, and only for the forms it went through', async t => {
  const plain = to => form(`action="${to}" method="post"`), api = { 'api/enquiry.ts': 'x', 'api/quote.ts': 'x' };
  const at = 'https://ask.example', state = JSON.stringify({ release: { url: `${at}/`, host: 'vercel', production: true } });
  const answer = async (enquiry, pages = { '/ask/': plain('/api/enquiry') }, more = api) => {
    const { project } = await run(t, pages, {}, { ...more, 'palate.project.json': state }), site = await readSite(project), item = formsOf(site)[0];
    if (enquiry !== undefined) { fs.mkdirSync(path.join(project, '.palate'), { recursive: true }); fs.writeFileSync(path.join(project, '.palate/open.json'), JSON.stringify({ enquiries: enquiry && [{ ...stamp(site, item), address: at, host: 'vercel', production: true, at: '2026-12-25', ...enquiry }] })); }
    const { enquiries, tell } = await audit(project); return [enquiries, tell];
  };
  assert.deepEqual(await answer(undefined), ['not proven', []]); assert.deepEqual(await answer({ seen: null }), ['not proven', []]); assert.deepEqual(await answer({ seen: true }), ['yes', []]);
  const [added, [asks]] = await answer({ seen: true }, { '/ask/': plain('/api/enquiry'), '/quote/': form('id="q" action="/api/quote" method="post"') }); assert.equal(added, 'not proven', 'a form added since'); assert.match(asks, /Nobody has seen an enquiry arrive from the form on \/quote\/ yet/);
  const [said, [line]] = await answer({ seen: false, accepted: true }); assert.equal(said, 'no'); assert.match(line, /^Enquiries aren't reaching anyone yet\. A test was sent and it didn't arrive/);
  assert.equal((await answer({ seen: true }, undefined, {}))[0], 'no', 'the part that answered has gone since'); assert.deepEqual((await answer({ seen: 'maybe' }))[0], 'not proven'); assert.deepEqual((await answer(null))[0], 'not proven', 'a record nobody can read proves nothing');
});
