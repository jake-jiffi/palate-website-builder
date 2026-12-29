// The live starter's own security policy, held to a real build in a real browser. The policy lives in the host's
// settings, so nothing on this computer ever applies it, and a line of it can switch off the starter's own code
// without anybody seeing. Here the finished site is served with the headers it will really have, everything the
// starter comes with is on the page, and it's used by hand while every refusal is written down.
import test from './lib/counted.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { findBrowser, openBrowser } from '../live/motion/browser.mjs';
import { standInHost } from './lib/stand-in-host.mjs';
import { build, edit, finished, link, write } from './lib/keep-site.mjs';

const skip = findBrowser() ? false : 'no Chrome, Edge or Brave on this computer', wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'palate-policy-')); let project, host, browser;
test.before(async () => {
  if (skip) return; project = await finished(root); write(project, 'enquiries.json', JSON.stringify({ to: 'nell@wattlestreet.example', from: '' }));
  edit(project, 'src/pages/index.astro', 'import Enquire', "import EnquiryForm from '../launch/EnquiryForm.astro';\nimport PhoneBar from '../launch/PhoneBar.astro';\nimport Enquire"); edit(project, 'src/pages/index.astro', '<SiteFooter />', '<SiteFooter /><PhoneBar />');
  edit(project, 'src/pages/index.astro', '</main>', `<section class="padding-global padding-section-large"><h2>Tell us about the chair</h2><EnquiryForm /></section>
    <div style="height:120vh"></div><section data-motion="draw" id="line" style="height:400px"><svg viewBox="0 0 100 100" width="100%" height="400" aria-hidden="true"><path pathLength="1" d="M0 50H100" stroke="#000" fill="none" /></svg></section>
    <div data-motion="uncover" id="cover"><img src="/img/chair.png" width="640" height="420" alt="A wing chair" /></div>
    <section data-motion="pin" id="scene"><div data-stage><p>One chair at a time.</p></div></section><script>import { pin } from '../motion/motion'; pin(document.querySelector('#scene') as HTMLElement, undefined, { phone: { length: 0.6 } }); document.documentElement.dataset.ran = 'yes';</script></main>`);
  link(project); build(project); host = await standInHost(project, { env: { RESEND_API_KEY: '' } }); browser = await openBrowser();
});
test.after(async () => { await browser?.close(); await host?.close(); fs.rmSync(root, { recursive: true, force: true }); });

/** The headers the host will send, from each of the two files that say so. */
const vercel = () => Object.fromEntries(JSON.parse(fs.readFileSync(path.join(project, 'vercel.json'), 'utf8')).headers.find(item => item.source === '/(.*)').headers.map(({ key, value }) => [key.toLowerCase(), value]));
const others = () => { const text = fs.readFileSync(path.join(project, 'dist/_headers'), 'utf8'), all = text.slice(text.indexOf('\n/*\n') + 4); return Object.fromEntries([...all.matchAll(/^ {2}([\w-]+): (.+)$/gm)].map(([, key, value]) => [key.toLowerCase(), value])); };
async function served(t, headers) { const server = http.createServer(async (request, reply) => { const chunks = []; for await (const chunk of request) chunks.push(chunk); const answer = await fetch(host.origin + request.url, { method: request.method, headers: { accept: request.headers.accept || '*/*', ...(request.headers['content-type'] && { 'content-type': request.headers['content-type'] }) }, ...(chunks.length && { body: Buffer.concat(chunks) }), redirect: 'manual' }); reply.writeHead(answer.status, { ...headers, 'content-type': answer.headers.get('content-type') || 'text/plain' }); reply.end(Buffer.from(await answer.arrayBuffer())); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); t.after(() => { server.closeAllConnections(); server.close(); }); return `http://127.0.0.1:${server.address().port}`; }
/** Uses the page as somebody would, and hands back what was refused and what worked. */
async function used(origin, at, size) {
  const page = await browser.newPage(size); try {
    await page.call('Page.addScriptToEvaluateOnNewDocument', { source: "window.__refused = []; document.addEventListener('securitypolicyviolation', event => window.__refused.push(`${event.effectiveDirective} ${event.blockedURI} ${event.sourceFile || ''}:${event.lineNumber || ''}`));" });
    await page.goto(origin + at); await wait(500); const first = await page.run(() => ({ undrawn: document.querySelector('#line')?.hasAttribute('data-undrawn') }));
    const height = await page.run(() => document.documentElement.scrollHeight); for (let y = 0; y < height; y += size.height * 0.6) { await page.run(to => scrollTo(0, to), y); await wait(180); }
    await page.run(() => { document.querySelector('[data-enquiry] button')?.click(); for (const one of document.querySelectorAll('summary, [aria-expanded="false"]')) one.click(); }); await wait(700);
    return { refused: await page.run(() => window.__refused), ...first, ...(await page.run(() => ({ ran: document.documentElement.dataset.ran, drawn: document.querySelector('#line') && !document.querySelector('#line').hasAttribute('data-undrawn'), wrong: document.querySelectorAll('.enquiry_wrong').length, notYet: Boolean(document.querySelector('.enquiry_yet')) }))) };
  } finally { await page.close(); }
}
const PHONE = { width: 390, height: 844, touch: true }, DESK = { width: 1280, height: 800 };
for (const [name, headers] of [['Vercel', vercel], ['Netlify or Cloudflare', others]]) test(`on ${name}, nothing the starter comes with is refused by its own policy, and it all works`, { skip }, async t => {
  const set = headers(); assert.match(set['content-security-policy'], /script-src 'self'/); const origin = await served(t, set);
  for (const size of [PHONE, DESK]) { const home = await used(origin, '/', size); assert.deepEqual(home.refused, [], JSON.stringify(size)); assert.deepEqual({ ...home, refused: undefined }, { refused: undefined, undrawn: true, ran: 'yes', drawn: true, wrong: 3, notYet: true }, 'the line draws, the scene runs, and the form checks itself and says it is not connected'); }
  for (const at of ['/chairs/', '/prices/', '/about/', '/sofas/']) assert.deepEqual((await used(origin, at, PHONE)).refused, [], at);
});
test('this test can tell: with inline scripts turned off, the same page is refused and its line never draws', { skip }, async t => {
  const set = vercel(), origin = await served(t, { ...set, 'content-security-policy': set['content-security-policy'].replace("script-src 'self' 'unsafe-inline'", "script-src 'self'") }), home = await used(origin, '/', PHONE); assert.ok(home.refused.some(line => /script-src/.test(line)), home.refused.join()); assert.equal(home.undrawn, false);
});
