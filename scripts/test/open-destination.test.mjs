// A form has somewhere to go when the client already has something that receives enquiries, and not only when
// Palate set up an inbox. It's recorded with where that was said, never guessed. Visitors read "isn't connected
// yet" only when there's nowhere at all, and the owner hears that nobody has seen one arrive until somebody has.
import test from './lib/counted.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execute } from '../live/cli.mjs';
import { audit } from '../live/audit/index.mjs';
import { reaching, setInbox } from '../live/open/enquiry.mjs';
import { refresh } from '../live/open/index.mjs';
import { findBrowser, openBrowser } from '../live/motion/browser.mjs';
import { standInHost } from './lib/stand-in-host.mjs';
import { build, edit, finished, link, read, write } from './lib/keep-site.mjs';

const skip = !findBrowser() && 'no browser on this computer', root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'palate-destination-')), wait = ms => new Promise(resolve => setTimeout(resolve, ms)); let project, browser;
test.before(async () => {
  project = await finished(root); edit(project, 'src/site.ts', "state: ''", "state: 'NSW'"); edit(project, 'src/pages/index.astro', 'import Enquire', "import EnquiryForm from '../launch/EnquiryForm.astro';\nimport Enquire"); edit(project, 'src/pages/index.astro', '</main>', '<EnquiryForm /></main>');
  for (const name of RULES) rules[name] = read(project, name); link(project); if (!skip) browser = await openBrowser();
});
test.after(async () => { await browser?.close(); fs.rmSync(root, { recursive: true, force: true }); });
const RULES = ['vercel.json', 'public/_headers'], rules = {}, nothing = () => { write(project, 'enquiries.json', JSON.stringify({ to: '', from: '' })); for (const name of RULES) write(project, name, rules[name]); }, page = () => read(project, 'dist/index.html').replace(/<script[^]*?<\/script>/g, ''), formOf = html => /<form [^>]*data-enquiry[^]*?<\/form>/.exec(html)[0], NOT_YET = /isn't connected/;
/** Fills it in and presses send as a visitor would. What leaves is caught at the very end, so it goes nowhere. */
async function send() {
  const host = await standInHost(project), tab = await browser.newPage({ width: 390, height: 844, touch: true }); try {
    await tab.goto(`${host.origin}/`); await wait(400);
    return await tab.run(async () => {
      let went = null; addEventListener('submit', event => { went = { to: event.target.getAttribute('action'), how: event.target.method, byPage: event.defaultPrevented, names: [...new FormData(event.target).keys()] }; event.preventDefault(); });
      const form = document.querySelector('[data-enquiry]'), say = () => form.querySelector('[data-enquiry-said]').textContent; form.querySelector('button').click(); const empty = { went: went && !went.byPage, wrong: form.querySelectorAll('.enquiry_wrong').length };
      for (const [name, value] of [['name', 'Ash'], ['phone or email', 'ash@example.com'], ['message', 'Hello.']]) form.elements[name].value = value;
      went = null; form.querySelector('button').click(); await new Promise(resolve => setTimeout(resolve, 300)); return { empty, went, said: say(), result: form.dataset.result || '' };
    });
  } finally { await tab.close(); await host.close(); }
}
for (const [what, at, said] of [
  ['a booking system or CRM', 'https://bookings.other.example/wattle/enquire', 'about.md: "new enquiries go into our booking system"'],
  ['an outside form service', 'https://forms.other.example/f/wattle1', 'the form on their old contact page posts there'],
  ["a receiver on the client's own host", '/cgi/contact.php', "their host's notes in material/hosting.txt"],
]) test(`${what}: recorded, posted to, and nobody is told it isn't connected`, { skip }, async () => {
  nothing(); const set = setInbox(project, { at, said }); assert.equal(set.ok, true); assert.match(set.say[0], /Nobody has seen one arrive that way yet/);
  const kept = JSON.parse(read(project, 'enquiries.json')); assert.deepEqual([kept.at, kept.said], [at, said]); build(project);
  assert.match(formOf(page()), new RegExp(`action="${at.replace(/[.?/]/g, '\\$&')}"`)); assert.doesNotMatch(page(), NOT_YET);
  // The browser posts it and whatever is there answers, so this page never claims it was sent.
  const { empty, went, said: words, result } = await send(); assert.deepEqual(empty, { went: false, wrong: 3 }, 'what is missing is still said here'); assert.deepEqual(went, { to: at, how: 'post', byPage: false, names: ['name', 'phone or email', 'message'] }); assert.doesNotMatch(words, /sent|connected/); assert.equal(result, '');
  // The site's own rules let it leave, and the audit has nothing against it.
  if (/^https/.test(at)) for (const name of ['vercel.json', 'public/_headers']) assert.match(read(project, name), new RegExp(`form-action 'self' ${new URL(at).origin.replace(/[.]/g, '\\.')};`), name);
  const { findings, enquiries } = await audit(project); assert.deepEqual(findings.filter(one => /form|csp|policy|blocked/i.test(one.code)), []); assert.equal(enquiries, 'not proven');
  // The owner still hears that nobody has seen one arrive, and where it was said that they go.
  const told = await reaching(project); assert.equal(told.answer, 'not proven'); const SAYS = at.startsWith('/') ? 'The form on the home page sends to /cgi/contact.php, and nothing in this site answers there. It only works if your host already has it. With your yes, one real message through it will show.' : 'Nobody has checked that enquiries reach you.'; assert.equal(told.say, SAYS); await execute({ command: 'open', project }); const guide = read(project, 'GUIDE.md'); assert.ok(guide.includes(SAYS), guide.slice(0, 1500)); assert.ok(guide.includes(at), 'the guide says where they go'); assert.doesNotMatch(guide, /Which inbox should/);
});
test("the client's own address is never opened to look, by a visitor's page or by anything of ours", { skip }, async () => {
  // Some old scripts send mail whenever they're opened. This one counts how often it was.
  nothing(); setInbox(project, { at: '/contact.php', said: 'about.md' }); build(project); assert.doesNotMatch(formOf(page()), /enquiry_yet/); const opened = [], server = http.createServer((request, reply) => { opened.push(`${request.method} ${request.url}`); const file = path.join(project, 'dist', request.url, 'index.html'), there = fs.existsSync(file); reply.writeHead(there ? 200 : 404, { 'content-type': 'text/html' }); reply.end(there ? fs.readFileSync(file) : ''); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const at = `http://127.0.0.1:${server.address().port}`, was = process.env.PALATE_STAND_IN, file = 'palate.project.json', state = read(project, file), tab = await browser.newPage({ width: 390, height: 844, touch: true }); process.env.PALATE_STAND_IN = at;
  try {
    await tab.goto(`${at}/`); await tab.run(() => document.querySelector('[data-enquiry]').scrollIntoView({ block: 'center', behavior: 'instant' })); await wait(900); assert.doesNotMatch(await tab.run(() => document.body.innerText), NOT_YET);
    write(project, file, JSON.stringify({ ...JSON.parse(state), release: { url: at, host: 'vercel', production: true, at: '2026-12-26T00:00:00.000Z' } })); const known = await refresh(project, { press: false }); assert.match(known.enquiries.say, /sends to \/contact\.php, and nothing in this site answers there/); await execute({ command: 'open', project }); await execute({ command: 'status', project }); await audit(project);
    assert.deepEqual(opened.filter(one => /contact/.test(one)), []);
    // Written out in full, with their own web address, it's the same thing.
    setInbox(project, { at: 'https://wattlestreet.example/contact.php', said: 'about.md' }); build(project); write(project, file, JSON.stringify({ ...JSON.parse(state), release: { url: 'https://wattlestreet.example/', host: 'vercel', production: true, at: '2026-12-26T00:00:00.000Z' } })); assert.match((await reaching(project, { press: false })).say, /sends to https:\/\/wattlestreet\.example\/contact\.php, and nothing in this site answers there/);
    // Something in the build that answers it settles it, and one nobody told us about is still nowhere.
    write(project, 'api/contact.js', 'x'); write(project, 'vercel.json', JSON.stringify({ rewrites: [{ source: '/contact.php', destination: '/api/contact' }] })); assert.doesNotMatch((await reaching(project, { press: false })).say, /nothing in this site/);
  } finally { write(project, file, state); fs.rmSync(path.join(project, 'api/contact.js'), { force: true }); if (was === undefined) delete process.env.PALATE_STAND_IN; else process.env.PALATE_STAND_IN = was; await tab.close(); server.closeAllConnections(); server.close(); nothing(); }
});
test('set after the finished pages passed, it says to pass them again before going live', { skip }, async () => {
  nothing(); const file = 'palate.project.json', was = read(project, file); const first = setInbox(project, { to: 'nell@wattlestreet.example' }).next; assert.match(first, /^Run `prove` after this\. /); assert.doesNotMatch(first, /verify/); const theirs = () => setInbox(project, { at: '/contact.php', said: 'about.md' }).next; assert.match(theirs(), /rename the form's boxes to match\. Run `prove` after this\. Once it's live/, 'proved once the form is as it will be'); write(project, file, JSON.stringify({ ...JSON.parse(was), verification: [{ required: [], checks: [], result: 'passed', at: '2026-12-26' }] }));
  try { for (const input of [{ to: 'nell@wattlestreet.example' }, { at: '/contact.php', said: 'about.md' }]) assert.match(setInbox(project, input).next, /so run `prove` again, refresh the `option`, run `verify`, and only then `release`\./); assert.match(theirs(), /rename the form's boxes to match\. This changes the build that passed/); } finally { write(project, file, was); }
});
test("an inbox and no key: said above the boxes, or by the button to somebody already writing, and nothing moves under them", { skip }, async () => {
  // A slow host, a phone, and somebody already at the first box.
  const look = async (writing, env = {}) => {
    const host = await standInHost(project, { env }), tab = await browser.newPage({ width: 390, height: 844, touch: true }); try {
      await tab.call('Page.addScriptToEvaluateOnNewDocument', { source: "const real = window.fetch; window.fetch = (...given) => new Promise(done => setTimeout(done, 1500)).then(() => real(...given)); window.moved = 0; new PerformanceObserver(list => { for (const one of list.getEntries()) if (window.watching) window.moved += one.value; }).observe({ type: 'layout-shift', buffered: true });" });
      await tab.goto(`${host.origin}/`); const read = () => tab.run(() => { const note = document.querySelector('.enquiry_yet'), box = document.querySelector('[data-enquiry] input:not([tabindex])'); return { above: note?.textContent ?? null, role: note?.getAttribute('role'), below: document.querySelector('[data-enquiry-said]').textContent, top: Math.round(box.getBoundingClientRect().top), gap: Math.round(document.querySelector('[data-enquiry] label').getBoundingClientRect().top - document.querySelector('[data-enquiry]').getBoundingClientRect().top) }; });
      await tab.run(focus => { const box = document.querySelector('[data-enquiry] input:not([tabindex])'); box.scrollIntoView({ block: 'center', behavior: 'instant' }); if (focus) box.focus({ preventScroll: true }); }, writing); await wait(200); await tab.run(() => { window.watching = true; }); const before = await read(); await wait(2200); return { before, after: await read(), moved: await tab.run(() => window.moved) };
    } finally { await tab.close(); await host.close(); }
  };
  nothing(); setInbox(project, { to: 'nell@wattlestreet.example' }); build(project); const SAYS = /^This form isn't connected yet, so a message sent from it won't arrive\..* instead\.$/;
  const early = await look(false); assert.deepEqual([early.before.above, early.before.role, early.before.gap], ['', 'status', 0], 'there and empty first, so a screen reader hears it arrive, and it takes no room'); assert.match(early.after.above, SAYS); assert.equal(early.after.below, '');
  const writing = await look(true); assert.match(writing.after.below, SAYS); assert.equal(writing.after.above, ''); assert.equal(writing.after.top, writing.before.top); assert.equal(writing.moved, 0);
  // Connected, there's nothing to say and no gap where it might have been.
  for (const focus of [false, true]) { const fine = await look(focus, { RESEND_API_KEY: 're_stand_in' }); assert.deepEqual([fine.after.above, fine.after.below, fine.after.gap, fine.moved], ['', '', 0, 0]); }
});
test("the starter's own form is pressed and raises no question", { skip }, async () => {
  nothing(); setInbox(project, { to: 'nell@wattlestreet.example' }); build(project); const { questions, findings, output } = await audit(project); assert.equal(questions, undefined, output); assert.deepEqual(findings.filter(one => /^form_/.test(one.code)), []);
});
test('nothing at all: visitors read that it is not connected, and the owner hears that nobody gets them', { skip }, async () => {
  nothing(); build(project); assert.match(formOf(page()), NOT_YET); assert.match(formOf(page()), /action="\/api\/enquiry"/); assert.match((await reaching(project)).say, /Enquiries aren't reaching anyone yet/);
});
test('a destination is never assumed: with nobody named as saying so, there is none', { skip }, async () => {
  nothing(); for (const input of [{ at: 'https://forms.other.example/f/1' }, { at: 'https://forms.other.example/f/1', said: ' ' }]) assert.throws(() => setInbox(project, input), /where .*said/i);
  for (const at of ['forms.other.example', 'http://forms.other.example/f/1', 'javascript:alert(1)', '//other.example/f']) assert.throws(() => setInbox(project, { at, said: 'about.md' }), /address/, at);
  assert.equal(JSON.parse(read(project, 'enquiries.json')).at || '', ''); write(project, 'enquiries.json', JSON.stringify({ to: '', from: '', at: 'https://forms.other.example/f/1' })); build(project); assert.match(formOf(page()), NOT_YET); assert.match(formOf(page()), /action="\/api\/enquiry"/);
});
test('a typed line that says it isn\'t connected is asked about once it is, like any other typed line', { skip }, async () => {
  nothing(); const ask = 'src/pages/ask/index.astro', shop = 'src/pages/second/index.astro', make = body => `---\nimport BaseLayout from '../../layouts/BaseLayout.astro';\n---\n<BaseLayout title="Ask | Wattle" description="Ask."><main>${body}</main></BaseLayout>\n`, input = path.join(root, 'in.json'), run = (command, value, more = {}) => { fs.writeFileSync(input, JSON.stringify(value)); return execute({ command, project, input, ...more }); };
  write(project, ask, make("<h1>Ask</h1><p>Ring us any time. This form isn't connected yet, so nothing you write here reaches us.</p><p>This is a demo form.</p><p>This form doesn't send your details to anyone else.</p><p>Bookings are open. We work six days.</p>")); write(project, shop, make("<h1>Second shop</h1><p>Messages from this form won't be sent for now.</p>"));
  try {
    const before = [ask, shop].map(name => read(project, name)), told = await run('open', { at: 'https://crm.other.example/f', said: 'about.md' }, { action: 'inbox' });
    assert.deepEqual(told.ask.map(line => line.says).sort(), ["Messages from this form won't be sent for now.", 'This form isn\'t connected yet, so nothing you write here reaches us.', 'This is a demo form.']); assert.match(told.say.join(' '), /would come out/); assert.deepEqual([ask, shop].map(name => read(project, name)), before, 'nothing is changed until they say so');
    assert.match((await execute({ command: 'status', project })).unanswered, /3 lines somebody typed still say/); const other = told.ask.find(line => line.file === shop);
    const done = await run('fact', { lines: 'all', leave: [other.id], said: 'yes, but not the second shop' }); assert.equal(done.ok, true, done.say.join(' ')); assert.match(read(project, ask), /<p>Ring us any time\. <\/p>/); assert.doesNotMatch(read(project, ask), /isn't connected|demo form/); assert.match(read(project, ask), /doesn't send your details to anyone else/); assert.equal(read(project, shop), before[1]);
    assert.equal((await run('open', { at: 'https://crm.other.example/g', said: 'about.md' }, { action: 'inbox' })).ask, undefined, 'a no is never asked about again');
  } finally { for (const name of [ask, shop]) fs.rmSync(path.join(project, path.dirname(name)), { recursive: true, force: true }); fs.rmSync(path.join(project, '.palate/facts.json'), { force: true }); }
});
test('moving from one to another leaves nothing of the last behind', { skip }, async () => {
  nothing(); setInbox(project, { at: 'https://one.other.example/f', said: 'about.md' }); setInbox(project, { at: 'https://two.other.example/f', said: 'about.md' }); for (const name of ['vercel.json', 'public/_headers']) { assert.doesNotMatch(read(project, name), /one\.other/); assert.match(read(project, name), /form-action 'self' https:\/\/two\.other\.example;/); }
  setInbox(project, { to: 'nell@wattlestreet.example' }); const now = JSON.parse(read(project, 'enquiries.json')); assert.deepEqual([now.to, now.at || '', now.said || ''], ['nell@wattlestreet.example', '', '']); assert.doesNotMatch(read(project, 'vercel.json') + read(project, 'public/_headers'), /two\.other/); build(project); assert.match(formOf(page()), /action="\/api\/enquiry"/); assert.doesNotMatch(page(), NOT_YET);
});
