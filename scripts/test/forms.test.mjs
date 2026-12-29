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
  'says it went, however long somebody takes': form() + on("document.querySelector('h1').textContent = Date.now() - began < 5000 ? 'Message sent' : 'Your message has been sent.'").replace('<script>', '<script>const began = Date.now(); '),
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
  'with a trap that says a quick message went': form() + on(`if (Date.now() - began < 5000) { document.querySelector('h1').textContent = 'Your message has been sent.'; return; } await fetch('/api/enquiry', { method: 'POST', body: data })`).replace('<script>', '<script>const began = Date.now(); '),
  'with one that empties the boxes and says nothing': form() + on("if (Date.now() - began < 5000) return event.target.reset(); await fetch('/api/enquiry', { method: 'POST', body: data })").replace('<script>', '<script>const began = Date.now(); '),
  'with one that starts at the first box': form() + on("if (Date.now() - began < 5000) { document.querySelector('h1').textContent = 'Message sent'; return; } await fetch('/api/enquiry', { method: 'POST', body: data })").replace('<script>', "<script>let began = 0; document.addEventListener('input', () => { began ||= Date.now(); }); "),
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

// A form can post to the page it's on, and the host answers there. The page is a finished one all the same.
const POST = 'export const onRequestPost = async () => new Response("ok")', HOST_ANSWERS = {
  'a Cloudflare function': { 'functions/ask.js': POST }, 'one for every page of a kind': { 'functions/[page].js': 'export const onRequest = () => {}' }, 'one for every address': { 'functions/[[path]].js': POST }, 'one in a folder of its own': { 'functions/ask/index.ts': POST },
  "Cloudflare's middleware": { 'functions/_middleware.js': POST }, 'a rule Netlify puts ahead of the page': { 'public/_redirects': '/ask/ https://crm.example/in 200!\n' }, "the same in Netlify's settings": { 'netlify.toml': '[[redirects]]\nfrom = "/ask"\nto = "https://crm.example/in"\nstatus = 200\nforce = true\n' }, 'middleware that names the address': { 'middleware.ts': 'export default request => { if (request.method === "POST" && new URL(request.url).pathname.startsWith("/ask")) return take(request); }' },
  'a Netlify function that says its address': { 'netlify/functions/mail.mjs': "export default () => {}; export const config = { path: '/ask' }" }, 'one that says several': { 'netlify/functions/mail.mjs': "export const config = { path: ['/quote', '/ask'] }" },
}, HOST_PASSES = {
  'a rewrite on Vercel': { 'vercel.json': '{"rewrites":[{"source":"/ask","destination":"https://crm.example/in"}]}' }, 'a rule for Netlify': { 'public/_redirects': '/ask https://crm.example/in 200\n' },
  "a rule in Netlify's settings": { 'netlify.toml': '[build]\npublish = "dist"\n\n[[redirects]]\nfrom = "/ask"\nto = "https://crm.example/in"\nstatus = 200\n' }, 'middleware on Vercel': { 'middleware.ts': 'export default async request => { if (request.method === "POST") return take(await request.formData()); }' },
}, NOBODY_THERE = {
  'a function for another address': { 'functions/other.js': POST }, 'a function that only answers a GET': { 'functions/ask.js': 'export const onRequestGet = () => {}' }, 'every address sent to the home page': { 'vercel.json': '{"rewrites":[{"source":"/(.*)","destination":"/index.html"}]}' },
  'the same on Netlify': { 'public/_redirects': '/* /index.html 200\n' }, 'the address sent to a page': { 'public/_redirects': '/ask /thanks/ 302\n' }, 'middleware that never reads a message': { 'middleware.ts': 'export default () => next()' }, 'a rule that only sets a header': { 'vercel.json': '{"routes":[{"src":"/.*","headers":{"x-a":"b"},"continue":true}]}' },
};
test("a form answered at its own page's address isn't dead, and one that isn't still is", async t => {
  const one = async (body, more) => (await run(t, { '/ask/': body }, { browse: false }, more)).dead;
  for (const [name, more] of Object.entries({ ...HOST_ANSWERS, ...HOST_PASSES })) assert.deepEqual(await one(form('method="post"'), more), [], name);
  for (const [name, more] of Object.entries(NOBODY_THERE)) assert.deepEqual(await one(form('method="post"'), more), ['/ask/'], name);
  assert.deepEqual((await run(t, { '/': form('method="post"') }, { browse: false }, { 'functions/index.js': POST })).dead, [], 'on the home page');
  assert.deepEqual(await one(form(), { 'functions/ask.js': POST }), ['/ask/'], 'sent the other way, and the function never sees it'); assert.deepEqual(await one(form(), HOST_PASSES['a rewrite on Vercel']), ['/ask/'], 'a rule that took every GET would have hidden the page');
});
test('one a function answers is left alone, and one only a rule passes on is said, not stopped', async t => {
  const told = async more => { const { project } = await run(t, { '/ask/': form('method="post"') }, { browse: false }, more), { findings, tell } = await audit(project, { browse: false }); assert.ok(!findings.some(item => item.code === 'form_goes_nowhere')); return tell.filter(line => /form on/.test(line)); };
  for (const [name, more] of Object.entries(HOST_ANSWERS)) assert.deepEqual(await told(more), [], name);
  for (const [name, more] of Object.entries(HOST_PASSES)) { const said = await told(more); assert.equal(said.length, 1, name); assert.match(said[0], /^The form on \/ask\/ sends to its own address, where there's a page as well\. Only a setting on your host passes the message on/, name); }
});
test("pressed, a form its own page's address answers sends, and a refusal there is heard", { skip }, async t => {
  const speaks = `<p role="status"></p>${on("const r = await fetch(location.pathname, { method: 'POST', body: data }); document.querySelector('[role=status]').textContent = r.ok ? 'Thanks, your message has been sent.' : 'Your message was not sent.'", '')}`;
  for (const [name, body] of Object.entries({ 'by the browser': form('method="post"') + MOTION, 'by a script': form() + speaks })) {
    const { project, dead } = await run(t, { '/ask/': body }, {}, HOST_ANSWERS['a Cloudflare function']); assert.deepEqual(dead, [], name); assert.deepEqual((await audit(project)).findings.filter(item => /^form_/.test(item.code)), [], name);
    assert.deepEqual((await run(t, { '/ask/': body }, {}, NOBODY_THERE['a function for another address'])).dead, ['/ask/'], name);
  }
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
  for (const more of [{ 'api/enquiry.ts': 'x' }, { 'api/enquiry/index.js': 'x' }, { 'api/[name].ts': 'x' }, { 'src/pages/api/enquiry.ts': 'export const prerender = false;' }, { 'src/pages/api/enquiry.ts': 'x', 'astro.config.mjs': "export default { output: 'server' }" }, { 'src/pages/api/enquiry.ts': 'x', 'astro.config.ts': 'export default { output: live ? "server" : "static" }' }, { 'functions/api/enquiry.js': 'x' }, { 'vercel.json': '{"rewrites":[{"source":"/api/:path*","destination":"https://x.example/:path*"}]}' }, { 'public/_redirects': '/api/* https://x.example/:splat 200\n' }, { 'netlify.toml': '[[redirects]]\nfrom = "/api/*"\nto = "https://x.example/:splat"\nstatus = 200\n' }]) assert.deepEqual(await says(plain, more), [], Object.keys(more)[0]);
});
test('a place for a file that nothing behind the form can take is caught, and one that works is left alone', async t => {
  const template = new URL('../../templates/live-astro-project/src/launch/enquiry.mjs', import.meta.url), ours = { 'src/launch/enquiry.mjs': fs.readFileSync(template, 'utf8'), 'api/enquiry.js': 'x' }, api = { 'api/quote.ts': 'x', 'package.json': '{"scripts":{"deploy":"vercel --prod"}}' };
  const file = (more = '', words = 'Photo') => BOXES.replace('<button>', `<label>${words} <input type="file" name="photo" ${more}></label><button>`), read = async (to, boxes, more) => { const { project } = await run(t, { '/ask/': form(`action="${to}" method="post"`, boxes) }, { browse: false }, more), { findings, tell } = await audit(project, { browse: false }); return [findings.filter(item => item.code === 'form_goes_nowhere').length, tell.filter(line => /file/.test(line))]; };
  const [no, [say]] = await read('/api/enquiry', file(), ours); assert.equal(no, 0); assert.match(say, /can't take files yet/); assert.deepEqual(await read('/api/enquiry', file('required'), ours), [1, []], 'no message can ever get through');
  const [, [big]] = await read('/api/quote', file('', 'Photos, up to 20 MB'), api); assert.match(big, /up to 20 MB\. Your host, Vercel, stops a message over 4\.5 MB by default/);
  const asked = await run(t, { '/ask/': form('action="/api/quote" method="post"', file('', 'Photos, up to 20 MB')) }, { browse: false }, api), first = await audit(asked.project, { browse: false }), [one] = first.questions; assert.equal(first.questions.length, 1); assert.equal(first.tell.filter(line => line === one.say).length, 1);
  fs.mkdirSync(path.join(asked.project, '.palate'), { recursive: true }); fs.writeFileSync(path.join(asked.project, '.palate/open.json'), JSON.stringify({ answered: { [one.id]: { said: 'We had it raised' } } })); assert.ok(!(await audit(asked.project, { browse: false })).tell.includes(one.say), "the owner's answer is kept");
  for (const [name, args] of Object.entries({ 'no place for one': ['/api/enquiry', BOXES, ours], 'a form service': ['https://formspree.io/f/xkndqwer', file('', 'Up to 20 MB'), ours], 'a receiver of their own': ['/api/quote', file(), api], 'a size that fits': ['/api/quote', file('', 'Up to 4 MB'), api], 'another host': ['/api/quote', file('', 'Up to 20 MB'), { 'api/quote.ts': 'x' }], 'a limit that was raised': ['/api/quote', file('', 'Up to 20 MB'), { ...api, 'vercel.json': '{"env":{"VERCEL_SUPPORT_LARGE_REQUEST_BODY":"1"}}' }] })) assert.deepEqual(await read(...args), [0, []], name);
});
test("what can't be told from here is asked, and never called broken", async t => {
  const told = async (to, more) => { const { project, dead } = await run(t, { '/ask/': form(`action="${to}" method="post"`) }, { browse: false }, more), { findings, tell } = await audit(project, { browse: false }); assert.deepEqual([dead, findings.filter(item => /^form_/.test(item.code))], [[], []]); return tell.filter(line => /form on/.test(line) || line.startsWith(NOBODY)); };
  // Astro runs these once, as the site is built, unless they say otherwise or the whole site does.
  const route = 'src/pages/api/enquiry.ts'; for (const more of [{ [route]: 'x' }, { [route]: 'x', 'astro.config.mjs': "// output: 'server' once there's a shop\nexport default { output: 'static' }" }, { [route]: 'export const prerender = true;', 'astro.config.mjs': "export default { output: 'server' }" }]) { const said = await told('/api/enquiry', more); assert.equal(said.length, 1); assert.match(said[0], /only runs while the site is being built/); }
  for (const more of [{ [route]: 'export const prerender = false;' }, { [route]: 'x', 'api/enquiry.js': 'x' }]) assert.deepEqual(await told('/api/enquiry', more), []);
  const under = source => ({ 'vercel.json': JSON.stringify({ rewrites: [{ source, destination: 'https://x.example/in' }] }) });
  for (const more of [under('/api/(.*)'), under('/api/:path*'), { 'public/_redirects': '/api/* https://x.example/:splat 200\n' }]) { const said = await told('/api', more); assert.equal(said.length, 1); assert.match(said[0], /I can't tell whether it covers \/api itself/); assert.deepEqual(await told('/api/enquiry', more), []); }
  assert.deepEqual(await told('/api', under('/api')), []); assert.match((await told('/api', {}))[0], /nothing in this project answers there/);
});
// What a host does for every address, or only to send people somewhere else, isn't somebody taking the message.
const vercel = rules => ({ 'vercel.json': JSON.stringify(rules) }), www = { source: '/:path*', has: [{ type: 'host', value: 'example.com' }], destination: 'https://www.example.com/:path*', permanent: true }, crm = { source: '/api/:path*', destination: 'https://crm.example/:path*' }, own = { source: '/ask', destination: 'https://crm.example/in' };
const edge = (code, at = '/*') => ({ 'netlify/edge-functions/all.ts': `${code}\nexport const config = { path: "${at}" };` }), GEO = 'export default async (request, context) => { const page = await context.next(); page.headers.set("x-country", context.geo.country.code); return page; };', TAKES = 'export default async request => { if (request.method === "POST") return save(await request.formData()); };';
const NO_ANSWER = {
  'www, for the whole site': vercel({ redirects: [www] }), 'the same, with nothing to say which host': vercel({ redirects: [{ source: '/(.*)', destination: 'https://www.example.com/$1', permanent: false }] }), 'the same on Netlify': { 'public/_redirects': '/* https://www.example.com/:splat 301!\n' }, "in Netlify's settings": { 'netlify.toml': '[[redirects]]\nfrom = "/*"\nto = "https://www.example.com/:splat"\nstatus = 301\nforce = true\n' },
  'www, for one folder and the page': vercel({ redirects: [{ ...www, source: '/api/:path*', destination: 'https://www.example.com/api/:path*' }, { ...www, source: '/ask', destination: 'https://www.example.com/ask' }] }), 'a last slash taken off': vercel({ redirects: [{ source: '/:path*/', destination: '/:path*', permanent: true }] }), 'a page for what is missing': { 'public/_redirects': '/* /missing 404\n' },
  'every address sent to itself': vercel({ rewrites: [{ source: '/(.*)', destination: '/$1' }] }), 'the same in the older way': vercel({ routes: [{ src: '/(.*)', dest: '/$1' }] }), 'every address sent to its own page': vercel({ rewrites: [{ source: '/(.*)', destination: '/$1/index.html' }] }),
  'moved in a way that drops the message': { 'public/_redirects': '/api/* https://crm.example/:splat 301\n' }, 'an edge function that only looks': edge(GEO), 'one named in the settings': { 'netlify/edge-functions/all.ts': GEO, 'netlify.toml': '[[edge_functions]]\npath = "/*"\nfunction = "all"\n' }, 'a Cloudflare function that only looks': { 'functions/[[path]].js': 'export const onRequest = async ({ next }) => { const page = await next(); page.headers.set("x-a", "b"); return page; }' },
}, EVERYWHERE = {
  'every address handed to a server elsewhere': vercel({ rewrites: [{ source: '/(.*)', destination: 'https://app.example/$1' }] }),
  'an edge function that takes messages': edge(TAKES),
  'one that leaves it to a file beside it': { ...edge('import { take } from "../../src/take.ts"; export default take;'), 'src/take.ts': TAKES },
  "Cloudflare's worker": { 'public/_worker.js': 'export default { fetch(request) { if (request.method === "POST") return take(request); } }' },
  'an edge function that passes the message to a server': edge('export default async request => fetch("https://crm.example/in", request);'), 'one with a handler from a package': edge('import handler from "forms-kit"; export default handler;'), 'one handed on whole': edge('export { default } from "@/take";'), 'one with a handler by a short name': edge('import handler from "@/take"; export default handler;'),
  'a Cloudflare function that passes it to a server': { 'functions/[[path]].js': 'export const onRequest = async ({ request, next }) => { const sent = await fetch("https://crm.example/in", request); return sent.ok ? sent : next(); }' }, 'one with a server of its own behind it': { 'functions/[[path]].js': 'export const onRequest = async ({ env, request, next }) => (await env.FORMS.fetch(request)) || next()' }, 'one whose handler comes from a package': { 'functions/[[path]].js': 'import { onRequest as take } from "forms-kit"; export const onRequest = take;' }, 'middleware for messages, with its handler in another file': { 'functions/_middleware.js': 'import { guard } from "../src/guard.js"; export const onRequestPost = guard;', 'src/guard.js': 'export const guard = ({ next }) => next()' }, 'middleware with a handler from a package': { 'middleware.ts': 'import take from "forms-kit"; export default take;' },
  'middleware that only counts': { 'middleware.ts': 'export default request => { if (request.method === "POST") count(request.ip); }' }, 'an edge function that only adds a header': edge('export default async (request, context) => { const page = await context.next(); page.headers.set("access-control-allow-methods", "GET, POST"); return page; };'), 'every address moved into a folder': vercel({ rewrites: [{ source: '/:path*', destination: '/en/:path*' }] }),
  'a Cloudflare function that hands on what a file beside it leaves': { 'functions/[[path]].js': 'import { take } from "../src/take.js"; export const onRequest = async c => (await take(c.request)) || c.next()', 'src/take.js': 'export const take = async request => { if (request.method === "POST") return save(await request.formData()); };' },
  'one that names a longer address': edge(`${TAKES} // "/api/enquiry" is not this one's\nconst other = "/api/enquiry-list";`)
}, ANSWERED = {
  ...EVERYWHERE,
  'www, and a real rewrite behind it': vercel({ redirects: [www], rewrites: [crm, own] }), 'the same on Netlify': { 'public/_redirects': '/* https://www.example.com/:splat 301!\n/api/* https://crm.example/:splat 200\n/ask https://crm.example/in 200\n' },
  'moved in a way that keeps the message': vercel({ redirects: [{ ...crm, permanent: true }, { ...own, permanent: false }] }), 'one for that address': { ...edge('export default handler', '/api/enquiry'), 'netlify/functions/ask.mjs': 'export const config = { path: "/ask" }' },
  "Cloudflare's middleware": { 'functions/_middleware.js': POST }, 'a Cloudflare function that does it all': { 'functions/[[path]].js': 'export const onRequest = handle(app)' }, 'middleware that names both addresses': { 'middleware.ts': 'const mine = ["/ask", "/api/enquiry/"]; export default request => { if (request.method === "POST") return take(request); }' },
};
test('a redirect, or something that runs for every address, is not taken for an answer', async t => {
  const both = async more => { const { project, dead } = await run(t, { '/ask/': form('method="post"'), '/quote/': form('id="q" action="/api/enquiry" method="post"') }, { browse: false }, more), quote = await run(t, { '/quote/': form('action="/api/enquiry" method="post"') }, { browse: false }, more); assert.ok(project); return [dead, (await audit(quote.project, { browse: false })).tell.filter(line => line.startsWith(NOBODY)).length]; };
  for (const [name, more] of Object.entries(NO_ANSWER)) assert.deepEqual(await both(more), [['/ask/'], 1], name);
  for (const [name, more] of Object.entries(ANSWERED)) assert.deepEqual(await both(more), [[], 0], name);
});
test('side by side: www alone answers nobody, a real rewrite is asked about, and one put ahead of the page is an answer', async t => {
  const to = '/* https://www.example.com/:splat 301!\n', at = async rules => { const { project, dead } = await run(t, { '/ask/': form('method="post"') }, { browse: false }, { 'public/_redirects': rules }); return [dead.length, (await audit(project, { browse: false })).tell.filter(line => /form on/.test(line)).length]; };
  assert.deepEqual(await at(to), [1, 0]); assert.deepEqual(await at(`${to}/ask https://crm.example/in 200\n`), [0, 1]); assert.deepEqual(await at(`${to}/ask https://crm.example/in 200!\n`), [0, 0]); assert.deepEqual(await at(`${to}/ask https://www.example.com/ask 301!\n`), [1, 0]);
});
test("a rule that leads to the site's own name is asked about, because www can be another server", async t => {
  const said = async (route, to, more) => { const { project, dead } = await run(t, { [route]: form(`${to} method="post"`) }, { browse: false }, { 'src/site.mjs': "export const site = { url: 'https://example.com' };", ...more }); return [dead, (await audit(project, { browse: false })).tell.filter(line => /form on/.test(line))]; };
  const rewrite = source => vercel({ rewrites: [{ source, destination: `https://www.example.com${source}` }] }), [page, [asks]] = await said('/ask/', '', rewrite('/ask')), [form_, [also]] = await said('/quote/', 'action="/api/enquiry"', rewrite('/api/enquiry'));
  assert.deepEqual([page, form_], [[], []]); assert.match(asks, /some hosts show the page instead/); assert.match(also, /nothing in this site answers there\. It only works if your host already has it/);
  assert.deepEqual((await said('/ask/', '', vercel({ redirects: [{ source: '/ask', destination: 'https://www.example.com/ask', permanent: true }] })))[0], ['/ask/'], 'a redirect only brings it back'); assert.deepEqual(await said('/quote/', 'action="/api/enquiry"', vercel({ rewrites: [{ source: '/api/enquiry', destination: 'https://crm.example/in' }] })), [[], []], 'a server of another name');
});
test('middleware that names the very address stays quiet, whichever form it is', async t => {
  const more = ANSWERED['middleware that names both addresses']; for (const body of [form('action="/api/enquiry" method="post"'), form('method="post"')]) { const { project, dead } = await run(t, { '/ask/': body }, { browse: false }, more); assert.deepEqual([dead, (await audit(project, { browse: false })).tell.filter(line => /form on/.test(line))], [[], []]); }
});
test('when all that might answer covers every address, one real message is asked for', async t => {
  const said = async more => { const { project, dead } = await run(t, { '/quote/': form('action="/api/enquiry" method="post"') }, { browse: false }, more), { findings, tell } = await audit(project, { browse: false }); assert.deepEqual([dead, findings.filter(item => /^form_/.test(item.code))], [[], []]); return tell.filter(line => /form on/.test(line)); };
  for (const [name, more] of Object.entries(EVERYWHERE)) { const lines = await said(more); assert.equal(lines.length, 1, name); assert.match(lines[0], /only something that covers your whole site.*one real message through it will show/, name); assert.deepEqual(await said({ ...more, 'api/enquiry.ts': 'x' }), [], `${name}, with a function for it`); }
});
const ENDPOINT = 'src/pages/api/enquiry.ts', astro = (config, end = 'mjs') => ({ [ENDPOINT]: 'export const POST = () => new Response("ok")', [`astro.config.${end}`]: config });
test('a form that works is never asked about', async t => {
  const works = { ...Object.fromEntries(Object.entries(ANSWERED).filter(([name]) => !(name in EVERYWHERE))), 'kept running': { [ENDPOINT]: 'export const prerender = false;' }, 'kept running, with its type': { [ENDPOINT]: 'export const prerender: boolean = false;' }, 'the whole site': astro("export default { output: 'server' }"), 'in quotes': astro('export default {"output": "server"}'), 'in an older file': astro("module.exports = { output: 'server' }", 'cjs'), 'chosen as it builds': astro("const output = live ? 'server' : 'static'; export default { output }"), 'chosen in brackets': astro("export default { output: (live ? 'server' : 'static') }"),
    'on Vercel': { 'api/enquiry.ts': 'x' }, 'by a name': { 'api/[name].ts': 'x' }, 'on Cloudflare': { 'functions/api/enquiry.js': POST }, 'on Netlify': { 'netlify/functions/mail.mjs': "export const config = { path: '/api/enquiry' }" }, 'one level under a rule': vercel({ rewrites: [crm] }), 'a rule for it alone': vercel({ rewrites: [{ source: '/api/enquiry', destination: 'https://crm.example/in' }] }) };
  for (const [name, more] of Object.entries(works)) { const { project, dead } = await run(t, { '/quote/': form('action="/api/enquiry" method="post"') }, { browse: false }, more); assert.deepEqual(dead, [], name); assert.deepEqual((await audit(project, { browse: false })).tell.filter(line => /form on/.test(line)), [], name); }
  for (const config of ["export default { vite: { build: { rollupOptions: { output: { entryFileNames: 'a.js' } } } } }", "export default { vite: { build: { rollupOptions: { output: [{ dir: 'a' }] } } }, output: 'static' }"]) { const { project } = await run(t, { '/quote/': form('action="/api/enquiry" method="post"') }, { browse: false }, astro(config)); assert.equal((await audit(project, { browse: false })).tell.filter(line => /only runs while the site is being built/.test(line)).length, 1, config); }
});
test("a host's rule is read the way the host reads it, however deep the address", async t => {
  const rewrite = source => ({ 'vercel.json': JSON.stringify({ rewrites: [{ source, destination: 'https://x.example/in' }] }) }), route = src => ({ 'vercel.json': JSON.stringify({ routes: [{ src, dest: 'https://x.example/in' }] }) }), said = async (to, more) => { const { project } = await run(t, { '/ask/': form(`action="${to}" method="post"`) }, { browse: false }, more); return (await audit(project, { browse: false })).tell.filter(line => line.startsWith(NOBODY)).length; };
  for (const [to, more] of [['/api/enquiry', rewrite('/api/(.*)')], ['/api/forms/enquiry', rewrite('/api/(.*)')], ['/api/', rewrite('/api/(.*)')], ['/api/forms/enquiry', rewrite('/api/:path*')], ['/api/a/b/c', rewrite('/api/:path*')], ['/api/enquiry', rewrite('/:part(api|forms)/:name')], ['/v2/enquiry', rewrite('/v:number(\\d+)/enquiry')], ['/api/enquiry/', rewrite('/api/enquiry')], ['/api/forms/enquiry', route('/api/.*')], ['/api/forms/enquiry', route('^/api/(.*)$')], ['/api/forms/enquiry', { 'public/_redirects': '/api/* https://x.example/:splat 200\n' }], ['/api/forms/enquiry', { 'functions/api/[[path]].js': 'x' }], ['/api/forms/enquiry', { 'api/[...path].ts': 'x' }]]) assert.equal(await said(to, more), 0, `${to} ${JSON.stringify(more)}`);
  for (const [to, more] of [['/api/forms/enquiry', rewrite('/api/:name')], ['/forms/enquiry', rewrite('/api/(.*)')], ['/apiary/enquiry', rewrite('/api/:path*')], ['/vx/enquiry', rewrite('/v:number(\\d+)/enquiry')], ['/api/enquiry', route('/api')], ['/api/forms/enquiry', { 'functions/api/[name].js': 'x' }], ['/api/enquiry', { 'vercel.json': '{"rewrites":[{"source":"/(.*)","destination":"/index.html"}]}' }]]) assert.equal(await said(to, more), 1, `${to} ${JSON.stringify(more)}`);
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
