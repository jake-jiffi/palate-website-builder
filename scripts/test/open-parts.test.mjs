// The parts that come ready with a new site, used the way a visitor would on a phone: the enquiry form in
// every state it has, and the bar that rings or goes to it. Needs the starter's packages and a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findBrowser, openBrowser } from '../live/motion/browser.mjs';
import { motionCheck } from '../live/motion/check.mjs';
import { look as lookAt } from '../live/look.mjs';
import { standInHost, standInInbox } from './lib/stand-in-host.mjs';
import { finished, build, link, edit, write } from './lib/keep-site.mjs';

const skip = !findBrowser() && 'no browser on this computer', root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'palate-parts-')), INBOX = 'nell@wattlestreet.example', wait = ms => new Promise(resolve => setTimeout(resolve, ms)); let project, browser, inbox;
test.before(async () => {
  if (skip) return; project = await finished(root); edit(project, 'src/site.ts', "state: ''", "state: 'NSW'"); edit(project, 'src/pages/index.astro', 'import Enquire', "import EnquiryForm from '../launch/EnquiryForm.astro';\nimport PhoneBar from '../launch/PhoneBar.astro';\nimport Enquire");
  edit(project, 'src/pages/index.astro', '</main>', '<section class="padding-global padding-section-large"><h2>Tell us about the chair</h2><EnquiryForm><label>Who would you like? <select name="who"><option>Nell</option><option>Arlo</option></select></label></EnquiryForm></section></main>'); edit(project, 'src/pages/index.astro', '<SiteFooter />', '<SiteFooter /><PhoneBar />'); edit(project, 'src/components/JobCard.astro', 'large); color: var(--color-brick)', 'large); color: var(--color-ink)'); /* the made-up site's own price is a little too faint */ write(project, 'enquiries.json', JSON.stringify({ to: INBOX, from: '' }));
  // A list of hours with no "open now" beside it, and a day that differs. The page is built before the day has gone.
  const soon = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10); edit(project, 'src/site.ts', 'prices: []', `otherDays: ['${soon} closed'] as string[], prices: []`); write(project, 'src/pages/when/index.astro', `---\nimport Hours from '../../launch/Hours.astro';\nimport BaseLayout from '../../layouts/BaseLayout.astro';\n---\n<BaseLayout title="When | Wattle" description="Hours."><main><h1>When</h1><Hours only="list" /></main></BaseLayout>\n`);
  link(project); build(project); browser = await openBrowser(); inbox = standInInbox(INBOX);
});
test.after(async () => { inbox?.restore(); await browser?.close(); fs.rmSync(root, { recursive: true, force: true }); });
const open = async (host, more = {}) => { const page = await browser.newPage({ width: 390, height: 844, touch: true, ...more }); await page.goto(host.origin); await wait(400); return page; };
const look = page => page.run(() => { const form = document.querySelector('[data-enquiry]'), bar = document.querySelector('[data-phone-bar]'), at = bar.getBoundingClientRect(); return { result: form.dataset.result || '', said: form.querySelector('[data-enquiry-said]').textContent, wrong: [...form.querySelectorAll('.enquiry_wrong')].map(one => one.textContent), focus: document.activeElement?.name || '', message: form.elements.message.value, bar: getComputedStyle(bar).display !== 'none' && getComputedStyle(bar).visibility !== 'hidden' && at.top < innerHeight, wide: document.documentElement.scrollWidth, tall: [...bar.querySelectorAll('a')].map(one => one.getBoundingClientRect().height) }; });
const fill = (page, values) => page.run(given => { const form = document.querySelector('[data-enquiry]'); for (const [name, value] of Object.entries(given)) { form.elements[name].value = value; form.elements[name].dispatchEvent(new Event('input', { bubbles: true })); } }, values);
const press = page => page.run(() => document.querySelector('[data-enquiry] button').click());

test('the bar waits while the opening has its own link to the form, and says how tall it is', { skip }, async () => {
  const file = path.join(project, 'dist/index.html'), page_ = fs.readFileSync(file, 'utf8'); fs.writeFileSync(file, page_.replace('<h1>', '<h1><a class="own" href="/#enquire">Send a photo</a> ')); const host = await standInHost(project); try {
    const page = await open(host); assert.equal((await look(page)).bar, false); await page.run(() => scrollTo(0, 700)); await wait(700); assert.equal((await look(page)).bar, true);
    const tall = p => p.run(() => { const probe = document.body.appendChild(document.createElement('div')); probe.style.height = 'var(--phone-bar)'; const { height } = probe.getBoundingClientRect(); probe.remove(); return height; }); assert.equal(await tall(page), 56); await page.close();
    const wide = await open(host, { width: 1280, height: 800, touch: false }); assert.equal(await tall(wide), 0); await wide.close();
  } finally { await host.close(); fs.writeFileSync(file, page_); }
});
test('a one-off day comes down by itself, with or without an "open now" line or a time zone', { skip }, async () => {
  const file = path.join(project, 'dist/when/index.html'), built = fs.readFileSync(file, 'utf8'); assert.doesNotMatch(built, /data-hours-now=/); const gone = days => new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const host = await standInHost(project); try {
    for (const [day, zone, hidden] of [[gone(4), 'Australia/Sydney', true], [gone(4), '', true], [gone(-3), 'Australia/Sydney', false], [gone(-3), '', false], [gone(0), '', false]]) {
      fs.writeFileSync(file, built.replace(/data-hours-day="[^"]*"/, `data-hours-day="${day}"`).replace(/data-hours-zone="[^"]*"/, `data-hours-zone="${zone}"`)); const page = await browser.newPage({ width: 390, height: 844 }); await page.goto(`${host.origin}/when/`); await wait(400);
      assert.equal(await page.run(() => document.querySelector('[data-hours-day]').getBoundingClientRect().height === 0), hidden, `${day} ${zone || 'no zone'}`); await page.close();
    }
  } finally { fs.writeFileSync(file, built); await host.close(); }
});
test('with no script at all, the form asks for one more press and the message arrives', { skip }, async () => {
  const file = path.join(project, 'dist/index.html'), built = fs.readFileSync(file, 'utf8'); fs.writeFileSync(file, built.replace(/<script type="module"[^]*?<\/script>/g, '')); const host = await standInHost(project, { env: { RESEND_API_KEY: 're_stand_in' } }), page = await browser.newPage({ width: 390, height: 844 }), before = inbox.length; try {
    await page.goto(`${host.origin}/`); await page.run(() => { const form = document.querySelector('#enquire'); form.elements.name.value = 'Ash'; form.elements['phone or email'].value = 'ash@example.com'; form.elements.message.value = 'No script here.'; form.submit(); }).catch(() => {}); await wait(900);
    assert.match(await page.run(() => document.body.innerText), /One more press to send your message/); assert.equal(inbox.length, before); await page.run(() => document.querySelector('form').submit()).catch(() => {}); await wait(900); assert.match(await page.run(() => document.body.innerText), /has been sent/); assert.equal(inbox.length, before + 1); inbox.empty();
  } finally { await page.close(); await host.close(); fs.writeFileSync(file, built); }
});
test('on a phone the bar is there until the form is, big enough for a thumb, and never on a computer', { skip }, async () => {
  const host = await standInHost(project); try {
    const page = await open(host), first = await look(page); assert.equal(first.bar, true); assert.equal(first.wide, 390); assert.ok(first.tall.length === 2 && first.tall.every(height => height >= 44));
    assert.deepEqual(await page.run(() => [...document.querySelectorAll('[data-phone-bar] a')].map(one => one.getAttribute('href'))), ['tel:+61255500120', '/#enquire']);
    await page.run(() => document.querySelector('.phone-bar_ask').click()); await wait(900); const there = await look(page); assert.equal(there.bar, false); assert.equal(await page.run(() => { const box = document.querySelector('#enquire').getBoundingClientRect(); return box.top < innerHeight && box.bottom > 0; }), true); await page.close();
    const wide = await open(host, { width: 1280, height: 800, touch: false }); assert.equal((await look(wide)).bar, false); await wide.close();
  } finally { await host.close(); }
});
test('every state of the form: what is missing, not sent, too quick, and sent', { skip }, async () => {
  let host = await standInHost(project); const page = await open(host); try {
    await press(page); await wait(100); let now = await look(page); assert.deepEqual(now.wrong, ['This one is needed.', 'This one is needed.', 'This one is needed.']); assert.equal(now.focus, 'name'); assert.equal(now.result, '');
    await fill(page, { name: 'Priya Nair', 'phone or email': '0400 000 142', message: 'A wing chair that has gone at the knees.' }); assert.deepEqual((await look(page)).wrong, [], 'each note goes as its field is put right');
    // No key on the host: it says so, keeps the message, and gives another way.
    await wait(1800); await press(page); await wait(600); now = await look(page); assert.equal(now.result, 'failed'); assert.match(now.said, /wasn't sent\. Please ring 02 5550 0120\./); assert.match(now.message, /wing chair/); assert.equal(inbox.length, 0);
  } finally { await page.close(); await host.close(); }
  host = await standInHost(project, { env: { RESEND_API_KEY: 're_stand_in' } }); const again = await open(host); try {
    await fill(again, { name: 'Priya Nair', 'phone or email': 'priya@example.com', message: 'A wing chair.' }); await press(again); await wait(400); let now = await look(again); assert.match(now.said, /Press send once more\.$/); assert.equal(now.message, 'A wing chair.');
    await wait(1800); await press(again); await wait(600); now = await look(again); assert.equal(now.result, 'sent'); assert.match(now.said, /has been sent/); assert.equal(now.message, ''); assert.equal(inbox.length, 1); assert.match(inbox[0].text, /Who: Nell/); assert.equal(inbox[0].reply_to, 'priya@example.com');
  } finally { await again.close(); await host.close(); }
});
test('whatever the form says comes into view, with its button at the very bottom of a phone or the return key pressed further up', { skip }, async () => {
  const host = await standInHost(project), page = await open(host), seen = where => page.run(which => { const box = document.querySelector(which).getBoundingClientRect(); return { top: Math.round(box.top), bottom: Math.round(box.bottom), ok: box.height > 0 && box.top >= 0 && box.bottom <= innerHeight - 56, at: Math.round(scrollY) }; }, where); try {
    const low = () => page.run(() => document.querySelector('[data-enquiry] button').scrollIntoView({ block: 'end', behavior: 'instant' })); await page.run(() => { document.documentElement.style.scrollBehavior = 'auto'; });
    await low(); await press(page); await wait(300); let at = await seen('.enquiry_wrong'); assert.ok(at.ok, `what is missing: ${JSON.stringify(at)}`); const still = at.at; await press(page); await wait(300); assert.equal((await seen('.enquiry_wrong')).at, still, 'and nothing moves when it can be seen already');
    await fill(page, { name: 'Priya Nair', 'phone or email': '0400 000 142', message: 'A wing chair.' }); await wait(1800); await low(); const under = await seen('[data-enquiry-said]'); assert.equal(under.ok, false, `it starts below the screen or behind the bar, or this shows nothing: ${JSON.stringify(under)}`);
    await press(page); await wait(700); assert.equal((await look(page)).result, 'failed'); at = await seen('[data-enquiry-said]'); assert.ok(at.ok, `not sent: ${JSON.stringify(at)}`);
    await page.run(() => { const box = document.querySelector('[data-enquiry]').elements.name; box.scrollIntoView({ block: 'end', behavior: 'instant' }); box.focus({ preventScroll: true }); box.form.requestSubmit(); }); await wait(700); at = await seen('[data-enquiry-said]'); assert.ok(at.ok, `sent with the return key: ${JSON.stringify(at)}`);
  } finally { await page.close(); await host.close(); }
});
test('on a slow signal, somebody who has read on is brought back only when their message did not go', { skip }, async () => {
  for (const [env, result, words] of [[{}, 'failed', /wasn't sent/], [{ RESEND_API_KEY: 're_stand_in' }, 'sent', /has been sent/]]) {
    const host = await standInHost(project, { env }), page = await open(host); try {
      await page.run(() => { document.documentElement.style.scrollBehavior = 'auto'; const real = window.fetch; window.fetch = async (...given) => { await new Promise(resolve => setTimeout(resolve, 1200)); return real(...given); }; });
      await fill(page, { name: 'Priya Nair', 'phone or email': 'priya@example.com', message: 'A wing chair.' }); await wait(1800); await press(page); await wait(200); assert.equal((await look(page)).said, 'Sending…'); await page.run(() => scrollTo({ top: 0, behavior: 'instant' })); await wait(2200);
      const now = await look(page), { at, inside } = await page.run(() => { const box = document.querySelector('[data-enquiry-said]').getBoundingClientRect(); return { at: Math.round(scrollY), inside: box.height > 0 && box.top >= 0 && box.bottom <= innerHeight }; }); assert.equal(now.result, result); assert.match(now.said, words);
      if (result === 'sent') assert.equal(at, 0, 'sent: nobody is pulled back'); else assert.ok(inside, 'not sent: they are shown'); assert.equal(inside, result === 'failed');
    } finally { await page.close(); await host.close(); inbox.empty(); }
  }
});
// Before it's connected the form says so where people can read it before they write, and afterwards it never does.
const NOT_YET = /isn't connected/;
test('a form that is not connected says so before anybody writes, and sends nobody a "sent"', { skip }, async () => {
  write(project, 'enquiries.json', JSON.stringify({ to: '', from: '' })); build(project); const host = await standInHost(project, { env: { RESEND_API_KEY: 're_stand_in' } }), page = await open(host); inbox.empty(); try {
    const note = await page.run(() => { const one = document.querySelector('[data-enquiry] .enquiry_yet'), first = document.querySelector('[data-enquiry] input:not([tabindex])'); return { words: one?.textContent || '', above: one?.getBoundingClientRect().bottom <= first.getBoundingClientRect().top, seen: one?.checkVisibility() }; });
    assert.match(note.words, /^This form isn't connected yet, so a message sent from it won't arrive\. Please ring 02 5550 0120/); assert.deepEqual([note.above, note.seen], [true, true]);
    await fill(page, { name: 'Ash', 'phone or email': 'ash@example.com', message: 'Hello.' }); await wait(2100); await press(page); await wait(600); const now = await look(page); assert.equal(now.result, 'failed'); assert.match(now.said, /isn't connected to an inbox yet, so your message wasn't sent/); assert.equal(now.message, 'Hello.', 'what they wrote is kept'); assert.equal(inbox.length, 0);
  } finally { await page.close(); await host.close(); }
  const { reaching } = await import('../live/open/enquiry.mjs'); const told = await reaching(project); assert.equal(told.answer, 'not proven'); assert.match(told.say, /Enquiries aren't reaching anyone yet/, 'and the project says the same');
});
test('once it is connected it never says it isn\'t, on the page or when somebody presses send', { skip }, async () => {
  const { setInbox } = await import('../live/open/enquiry.mjs'); assert.match(setInbox(project, { to: INBOX }).next, /^Run `prove` after this\. /, 'the page says so until it is built again, and that builds it'); build(project);
  for (const file of fs.readdirSync(path.join(project, 'dist'), { recursive: true }).filter(name => String(name).endsWith('.html'))) assert.doesNotMatch(fs.readFileSync(path.join(project, 'dist', String(file)), 'utf8').replace(/<script[^]*?<\/script>/g, ''), NOT_YET, String(file));
  const host = await standInHost(project, { env: { RESEND_API_KEY: 're_stand_in' } }), page = await open(host); try { await fill(page, { name: 'Ash', 'phone or email': 'ash@example.com', message: 'Hello.' }); await wait(2100); await press(page); await wait(600); const now = await look(page); assert.equal(now.result, 'sent'); assert.doesNotMatch(now.said, NOT_YET); assert.equal(inbox.length, 1); inbox.empty(); } finally { await page.close(); await host.close(); }
});
test('an inbox and no key behind it: the form says so before anybody writes, and stops the moment there is one', { skip }, async () => {
  write(project, 'enquiries.json', JSON.stringify({ to: INBOX, from: '' })); build(project); const read = page => page.run(() => { const note = document.querySelector('[data-enquiry] .enquiry_yet'), first = document.querySelector('[data-enquiry] input:not([tabindex])'); return { note: note?.textContent || '', above: note ? note.getBoundingClientRect().bottom <= first.getBoundingClientRect().top : null, seen: Boolean(note?.checkVisibility()) }; });
  const near = async host => { const page = await open(host); await page.run(() => document.querySelector('[data-enquiry]').scrollIntoView({ block: 'center', behavior: 'instant' })); await wait(700); const now = await read(page); await page.close(); return now; };
  let host = await standInHost(project); try { const now = await near(host); assert.match(now.note, /^This form isn't connected yet, so a message sent from it won't arrive\. Please ring 02 5550 0120.* instead\.$/); assert.deepEqual([now.above, now.seen], [true, true]); } finally { await host.close(); }
  // The same build, once the key is on the host.
  host = await standInHost(project, { env: { RESEND_API_KEY: 're_stand_in' } }); try { assert.equal((await near(host)).note, ''); } finally { await host.close(); }
  // Somewhere with nothing to receive it at all.
  const file = path.join(project, 'api/enquiry.js'), was = fs.readFileSync(file, 'utf8'); fs.rmSync(file); host = await standInHost(project); try { assert.match((await near(host)).note, NOT_YET); } finally { await host.close(); fs.writeFileSync(file, was); }
});
// The fixture's own reveal is written in a way the check always minds, bar or no bar, so that one is set aside.
test('the parts pass every accessibility rule a tool can test, with the form\'s mistakes showing', { skip }, async () => {
  const { problems, accessibility } = await lookAt(project); assert.deepEqual(problems.filter(one => one.rule), []); assert.deepEqual(accessibility.with, ["the form's mistakes showing"]); assert.equal(accessibility.unmeasured, undefined);
  // The tool that did it is in the plugin, and nowhere in what goes online.
  for (const item of fs.readdirSync(path.join(project, 'dist'), { recursive: true, withFileTypes: true }).filter(one => one.isFile())) assert.doesNotMatch(fs.readFileSync(path.join(item.parentPath, item.name), 'latin1'), /axe v4\.|Deque|axe-core/, item.name);
});
test('the bar covers no words the motion check minds', { skip }, async () => { const result = await motionCheck(project, { page: '/', tell: () => {} }), minded = [...(result.problems || []), ...(result.findings || [])]; assert.ok(minded.length, 'it looked'); assert.deepEqual(minded.filter(one => one.code !== 'lost-in-build'), []); });
