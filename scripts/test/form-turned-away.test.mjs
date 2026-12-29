// Forms that post to the starter's receiver, pressed in a real browser. The receiver turns away what a script sends without
// saying how long the form took. Whether a form does that is judged by the message that left, and never by reading its code.
// The working ones come first: a form that works and is stopped is as bad as one that reaches nobody and passes.
import test from './lib/counted.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { audit } from '../live/audit/index.mjs';
import { press as tap, startBrowser } from '../live/audit/press.mjs';
import { readSite } from '../live/audit/site.mjs';
import { findBrowser } from '../live/motion/browser.mjs';
import { standInHost, standInInbox } from './lib/stand-in-host.mjs';
import { BOXES, form, INBOX, NOT_OURS, script, sender, STARTER, starterSite as site } from './lib/starter-site.mjs';

const skip = findBrowser() ? false : 'no Chrome, Edge or Brave on this computer';
/**
 * The check itself, in a copy that can slow the page's processor down and that leaves out what a form tells people, which has
 * a suite of its own (forms-told) and takes most of the presses. The audits further down use the real one, whole.
 */
const copy = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'palate-pressing-')); test.after(() => fs.rmSync(copy, { recursive: true, force: true }));
fs.cpSync(path.resolve(import.meta.dirname, '../live'), path.join(copy, 'live'), { recursive: true }); fs.writeFileSync(path.join(copy, 'package.json'), '{"type":"module"}');
const FORMS = path.join(copy, 'live/audit/forms.mjs'), change = (code, from, to) => { assert.equal(code.split(from).length, 2, from); return code.replace(from, () => to); };
fs.writeFileSync(FORMS, change(change(fs.readFileSync(FORMS, 'utf8'), "await tab.call('Runtime.addBinding', { name: HEAR });", "await tab.call('Runtime.addBinding', { name: HEAR }); await tab.call('Emulation.setCPUThrottlingRate', { rate: globalThis.palateSlower });"), 'slow, ...(turned && { turned }), ...(words && await twice(seen, again)) }', 'slow, ...(turned && { turned }) }'));
const { tryForms } = await import(pathToFileURL(FORMS).href), SLOWER = 6;
/** The addresses of the pages whose form would be turned away, once each has been pressed, on a computer this many times slower. */
const turned = async (project, slower = 1) => { globalThis.palateSlower = slower; const { sent, dead } = await tryForms(await readSite(project), { phone: false }); assert.deepEqual(dead, []); if (slower === 1) assert.ok(sent.length, 'it was seen to send'); return sent.filter(one => one.turned).map(one => one.page.address); };
/**
 * And what's true of it: put behind the starter's own receiver, with an inbox, does a person's message arrive? They fill it in,
 * press, and press again if it hasn't gone. Without this a form could be called working here that never was.
 */
const inbox = standInInbox(INBOX), wait = ms => new Promise(resolve => setTimeout(resolve, ms)); test.after(() => inbox.restore());
const give = () => { const button = [...document.querySelectorAll('button')].find(one => one.textContent.trim() === 'Send my message'); if (button) { window.__palateButton = button; return; } const ask = document.querySelector('#ask'); for (const [name, value] of [['name', 'Priya'], ['email', 'priya@example.com'], ['message', 'A blocked drain.']]) { const box = ask?.elements[name]; if (box) box.value = value; } window.__palateButton = ask?.querySelector('button') || null; };
async function arrives(project) {
  inbox.empty(); fs.writeFileSync(path.join(project, 'package.json'), '{"type":"module"}'); const host = await standInHost(project, { env: { RESEND_API_KEY: 're_stand_in' } }), browser = await startBrowser();
  try { const page = await browser.newPage(); await page.goto(`${host.origin}/`); await wait(3000); for (let turn = 0; turn < 3 && !inbox.length; turn++) { await page.run(give); await tap(page); for (let i = 0; i < 14 && !inbox.length; i++) await wait(250); } return inbox.length; } finally { await browser.close(); await host.close(); }
}
const file = (code, name = 'ask.js') => ({ files: { [`dist/_astro/${name}`]: code } }), FILE = '<script type="module" src="/_astro/ask.js"></script>', beside = code => [form() + FILE, file(code)];
/** The site's own sender, small, as a build leaves it. `init` is what it gives fetch besides the message. */
const own = ({ to = '"/api/enquiry"', before = '', body = 'new FormData(t)', init = 'method:"POST"', after = '' } = {}) => `const t=document.querySelector("#ask");t.addEventListener("submit",async function s(e){e.preventDefault();${before}const r=await fetch(${to},{${init},body:${body}});${after}});`;
const NEWS = 'const n=document.querySelector("#news");n?.addEventListener("submit",async e=>{e.preventDefault();const r=await fetch(n.action,{method:"POST",body:new FormData(n)});n.dataset.done=r.ok});', NEWSLETTER = '<form id="news" action="https://news.example/join" method="post"><label>Your email <input type="email" name="email"></label><button>Join</button></form>';
const TIMED = 'const began=performance.now();window.addTime=b=>b.set("_took",Math.round(performance.now()-began));';

const WORKS = {
  // The browser sends it, whatever else the page's code does.
  'a plain form, and a shared file that sends a newsletter form on other pages': beside(NEWS), 'the same, with the newsletter form there too': [form() + NEWSLETTER + FILE, file(NEWS)],
  'a plain form, and a shared file that sends any form marked for it': beside("document.querySelectorAll('form[data-async]').forEach(f=>f.addEventListener('submit',e=>{e.preventDefault();fetch(f.action,{method:'POST',body:new FormData(f)})}))"),
  'a plain form, and a menu, a beacon and an "action"': beside('document.querySelector(".menu")?.addEventListener("click",e=>{e.preventDefault()});function track(e){navigator.sendBeacon("/visits",JSON.stringify(e))}addEventListener("click",e=>{const d=e.target.dataset;if(d.action)track(d.action)});'),
  'a plain form whose sending is counted': beside('addEventListener("submit",e=>{fetch("/visits",{method:"POST",keepalive:true,body:JSON.stringify({action:"submit"})})});document.querySelector("a.skip")?.addEventListener("click",e=>{e.preventDefault()});'),
  'a plain form, checked by a script first': beside('document.querySelector("#ask").addEventListener("submit",e=>{if(!e.target.checkValidity()){e.preventDefault();return}navigator.sendBeacon("/visits","/api/enquiry")});'),
  "a plain form, and a script that asks whether it's connected": beside('fetch("/api/enquiry",{headers:{accept:"application/json"}});document.querySelector(".menu")?.addEventListener("click",e=>{e.preventDefault();fetch("/visits",{method:"POST"})});'),
  'a plain form and a cookie notice': beside('const b=document.querySelector("#ok");b?.addEventListener("click",e=>{e.preventDefault();fetch("/consent",{method:"POST",body:JSON.stringify({choice:b.getAttribute("data-action")})})});'),
  // The browser sends it once the script has been turned away.
  'falls back with submit()': beside(own({ after: 'if(!r.ok)t.submit()' })), "falls back with the browser's own submit": beside(own({ after: 'if(!r.ok)HTMLFormElement.prototype.submit.call(t)' })), 'falls back with submit by name': beside(own({ after: 'if(!r.ok)t["submit"]()' })),
  'takes itself off and asks again': beside(own({ after: 'if(!r.ok){t.removeEventListener("submit",s);t.requestSubmit()}' })), 'takes itself off, and somebody presses again': beside(own({ after: 'if(!r.ok)t.removeEventListener("submit",s)' })),
  'falls back only on what the receiver answers': beside(own({ after: 'if(r.status===428)t.submit()' })), 'the same, asking for JSON': beside(own({ init: 'method:"POST",headers:{accept:"application/json"}', after: 'if(r.status===400)t.submit()' })),
  // It gets there by way of what the receiver answers.
  'presses the button on the page it was answered with': beside(own({ after: 'if(r.status===428){const d=new DOMParser().parseFromString(await r.text(),"text/html"),f=document.importNode(d.querySelector("form"),true);f.action="/api/enquiry";document.body.append(f);f.submit()}' })),
  'sends on what that page holds': beside(own({ after: 'if(r.status===428){const d=new DOMParser().parseFromString(await r.text(),"text/html");await fetch("/api/enquiry",{method:"POST",body:new FormData(d.querySelector("form"))})}' })),
  'goes by the words it was answered with': beside(own({ init: 'method:"POST",headers:{accept:"application/json"}', after: 'if(/fault/.test((await r.json()).say))t.submit()' })),
  // It says how long it took, wherever that comes from.
  "the starter's own form": [form('action="/api/enquiry" method="post" data-enquiry') + STARTER], "the starter's own form, beside a shared file": [form('action="/api/enquiry" method="post" data-enquiry') + STARTER + FILE, file(NEWS)],
  'the time is set': [form() + script(`const began = Date.now(); ${sender({ more: "body.set('_took', Date.now() - began);" })}`)], 'the time goes in as JSON': beside(`const began=performance.now();${own({ init: 'method:"POST",headers:{"content-type":"application/json"}', body: 'JSON.stringify({...Object.fromEntries(new FormData(t)),_took:Math.round(performance.now()-began)})' })}`),
  'the time is said only once it is asked for': beside(`const began=performance.now();let more=false;${own({ before: 'const b=new FormData(t);if(more)b.set("_took",Math.round(performance.now()-began));', body: 'b', after: 'more=!r.ok;' })}`),
  'a box the script fills in': [form(undefined, '<input type="hidden" name="_took" value="">') + script(`const began = Date.now(); ${sender({ more: "body.set('_took', Date.now() - began);" })}`)], 'a box outside the form that belongs to it': [`${form()}<input type="hidden" form="ask" name="_took" value="5000">${script(sender())}`],
  'from a file added by a script': [form() + FILE, { files: { 'dist/_astro/ask.js': `const x=document.createElement("script");x.src="/timer.js";document.head.append(x);${own({ before: 'const b=new FormData(t);window.addTime(b);', body: 'b' })}`, 'dist/timer.js': TIMED } }],
  'from a file with no ending to its name': [`${form()}<script src="/ask"></script>${script(sender({ more: 'window.addTime(body);' }))}`, { files: { 'dist/ask': TIMED } }],
  'from a file brought in by a name in a variable': [form() + FILE, { files: { 'dist/_astro/ask.js': `const m="./timer.js";${own({ before: 'const b=new FormData(t);(await import(m)).add(b);', body: 'b' })}`, 'dist/_astro/timer.js': 'const s=performance.now();await new Promise(r=>setTimeout(r,2100));export const add=b=>b.set("_took",Math.round(performance.now()-s));' } }],
  'its name is put together': beside(`const began=performance.now();${own({ before: 'const b=new FormData(t);b.set("_"+"took",Math.round(performance.now()-began));', body: 'b' })}`), 'its name is in the settings': [`${form()}<script type="application/json" id="cfg">{"time":"_took"}</script>${script(`const s=performance.now(),k=JSON.parse(document.querySelector('#cfg').textContent).time; ${sender({ more: 'body.set(k, Math.round(performance.now() - s));' })}`)}`],
  "its name is on the form": [form('action="/api/enquiry" method="post" data-time="_took"') + script(`const s=performance.now(); ${sender({ more: 'body.set(form.dataset.time, Math.round(performance.now() - s));' })}`)],
};
// Somebody else's rules.
const ELSEWHERE = {
  'sent to another service as well': beside(own({ before: 'fetch("https://crm.example/leads",{method:"POST",mode:"no-cors",body:new FormData(t)});' })), 'handed to another page of the site once it is turned away': beside(own({ after: 'if(!r.ok){t.action="/api/book";t.submit()}' })),
  'sent to another service': [form('action="https://formspree.io/f/abcdwxyz" method="post"') + script(sender({ to: 'form.action' }))], "sent to another company's address of the same name": [form() + script(sender({ to: "'https://crm.example/api/enquiry'" }))],
  ...Object.fromEntries(Object.entries(NOT_OURS).map(([name, files]) => [`not the starter's receiver: ${name}`, [form() + script(sender()), { files }]])),
};
for (const [name, [body, more]] of Object.entries(WORKS)) test(`it works, and is left alone: ${name}`, { skip }, async t => { const project = site(t, body, more); assert.equal(await arrives(project), 1, 'it does work'); assert.deepEqual(await turned(project), []); assert.deepEqual(await turned(project, SLOWER), [], 'on a slow computer'); });
for (const [name, [body, more]] of Object.entries(ELSEWHERE)) test(`it's for somebody else to judge: ${name}`, { skip }, async t => { assert.deepEqual(await turned(site(t, body, more)), []); });

const REFUSED = {
  'asks for JSON': [form() + script(sender())], 'asks for nothing in particular': beside(own()), 'its address and method read off the form': beside(own({ to: 't.action', init: 'method:t.method' })), 'its address read off what was pressed': beside('document.querySelector("#ask").onsubmit=async e=>{e.preventDefault();const f=e.currentTarget;await fetch(f.action,{method:"POST",body:new FormData(f)})};'),
  'its address put together': beside(`const b="/api/";${own({ to: 'b+"enquiry"' })}`), 'its address in a template': beside(`const b="";${own({ to: '`${b}/api/enquiry`' })}`), 'its address with something after it': beside(own({ to: '"/api/enquiry?from=home"' })), 'its address made with URL': beside(own({ to: 'new URL("/api/enquiry",location.origin)' })), 'its address with a last slash': [form('action="/api/enquiry/" method="post"') + script(sender({ to: 'form.action' }))],
  'sends JSON': beside(own({ init: 'method:"POST",headers:{"content-type":"application/json"}', body: 'JSON.stringify(Object.fromEntries(new FormData(t)))' })), 'sends the old way': beside('const t=document.querySelector("#ask");t.onsubmit=e=>{e.preventDefault();const x=new XMLHttpRequest;x.open("POST","/api/enquiry");x.send(new FormData(t))};'), 'sends a beacon': beside('const t=document.querySelector("#ask");t.onsubmit=e=>{e.preventDefault();navigator.sendBeacon("/api/enquiry",new FormData(t))};'),
  'only its script knows the address': [form('') + script(sender())], 'its button is the script\'s and not the browser\'s': [form().replace('<button>', '<button type="button">') + script("document.querySelector('#ask button').addEventListener('click', () => fetch('/api/enquiry', { method: 'POST', body: new FormData(document.querySelector('#ask')) }));")],
  'split across two files': [form() + FILE, { files: { 'dist/_astro/ask.js': 'import{p}from"./post.js";document.querySelector("#ask").onsubmit=async e=>{e.preventDefault();await p(new FormData(e.target))};', 'dist/_astro/post.js': 'export const p=b=>fetch("/api/enquiry",{method:"POST",body:b});' } }],
  'the time is only talked about': [form() + script(`/* no _took here */ ${sender()}`)], "the time is another form's": [`${form()}${script(sender())}<form action="/api/enquiry" method="post" id="b">${BOXES}<input type="hidden" name="_took" value="5000"></form>`], 'a box for the time that nobody fills in': [form(undefined, '<input type="hidden" name="_took" value="">') + script(sender())],
  // The page it's answered with has a form with no address, so shown inside this one it posts to the wrong place.
  'shows the answer under the form': beside(own({ after: 't.insertAdjacentHTML("afterend",await r.text());' })),
  'beside a newsletter form': [form() + NEWSLETTER + script(sender({ to: 'form.action' }))], 'behind middleware that only hands on': [form() + script(sender()), { files: { 'middleware.ts': 'import { next } from "@vercel/edge"; export default function middleware(request) { return next({ headers: { "x-a": "b" } }); }' } }],
};
for (const [name, [body, more]] of Object.entries(REFUSED)) test(`it would always be turned away: ${name}`, { skip }, async t => { const project = site(t, body, more); assert.equal(await arrives(project), 0, 'it never does arrive'); assert.deepEqual(await turned(project), ['/']); });
// Nobody can tell from here, so it's asked about or left alone. It never stops a launch.
const press = (then, before = '') => beside(`const t=document.querySelector("#ask");${before}t.addEventListener("submit",async e=>{e.preventDefault();${then}});`), SEND = 'await fetch("/api/enquiry",{method:"POST",body:new FormData(t)});';
const UNSURE = {
  'it sends half a minute later': press(`await new Promise(r=>setTimeout(r,30000));${SEND}`), 'the page never lets go': press('while(true);'), 'the page never lets go once it has been turned away': press(`const r=await fetch("/api/enquiry",{method:"POST",body:new FormData(t)});if(!r.ok)while(true);`),
  // These never arrive, and can't be pressed a second time to be certain of it.
  'its button goes once it has been pressed': beside(own({ after: 't.querySelector("button").remove();' })), 'it shows the answer in place of the page': [form() + script(sender({ how: '', then: 'document.documentElement.innerHTML = await reply.text();' }))], 'it writes the answer out, and that posts to the wrong place': beside(own({ after: 'const h=await r.text();document.open();document.write(h);document.close();' })),
  'it asks whether somebody is sure first': press(`if(!sure){sure=true;t.append("Press again to send it.");return}${SEND}`, 'let sure=false;'),
  'it asks for the message on a second step': [`<form id="ask" action="/api/enquiry" method="post"><div><label>Email <input type="email" name="email" required></label></div><div hidden><label>Message <textarea name="message"></textarea></label></div><button>Next</button></form>${FILE}`, file(`const t=document.querySelector("#ask"),[one,two]=t.querySelectorAll("div");t.addEventListener("submit",async e=>{e.preventDefault();if(two.hidden){one.hidden=true;two.hidden=false;return}${SEND}});`)],
};
for (const [name, [body, more]] of Object.entries(UNSURE)) test(`it can't be told, and never stops a launch: ${name}`, { skip }, async t => { const { ok, findings, output } = await audit(site(t, body, more)); assert.deepEqual([ok, findings], [true, []], output); });
// A slow page changes when a message leaves, and not what's in it.
const BUSY = 'const end=Date.now()+8000;while(Date.now()<end);';
test('a page busy for a while is never stopped when it says how long it took, or when the browser sends it', { skip }, async t => {
  for (const [name, [body, more]] of Object.entries({ timed: press(`${BUSY}const b=new FormData(t);b.set("_took",Math.round(performance.now()));await fetch("/api/enquiry",{method:"POST",body:b});`), plain: beside(`document.querySelector("#ask").addEventListener("submit",()=>{${BUSY}});`) })) { const { ok, findings, output } = await audit(site(t, body, more)); assert.deepEqual([ok, findings], [true, []], `${name}: ${output}`); }
});
test('and one that never says so is stopped or asked about, and never passes', { skip }, async t => { const [body, more] = press(BUSY + SEND), { output } = await audit(site(t, body, more)); assert.doesNotMatch(output, /Site audit passed/); });
test('one that is refused for want of an email box is told that, and not about the time', { skip }, async t => {
  const { findings, output } = await audit(site(t, form().replace('type="email" name="email"', 'name="reply"') + script(sender()))); assert.deepEqual(findings.map(item => item.code), ['form_goes_nowhere'], output); assert.match(findings[0].detail, /no box for an email address or a phone number/);
});
test('only the page with the fault is named, and only its form', { skip }, async t => {
  assert.deepEqual(await turned(site(t, form(), { pages: { ask: form() + script(sender()) } })), ['/ask/']); assert.deepEqual(await turned(site(t, `<form id="q" action="/api/enquiry" method="post">${BOXES}</form>${form()}${script(sender())}`)), ['/']);
});
test('the audit stops one, says what to do, and says nothing about one that works', { skip }, async t => {
  const bad = await audit(site(t, form() + script(sender()))); assert.deepEqual(bad.findings.map(item => [item.code, item.page]), [['form_turned_away', '/']], bad.output); assert.match(bad.output, /A form's messages are always turned away\./); assert.match(bad.output, /Use the starter's `Enquiry`, or send that time as `_took` in milliseconds/);
  const good = await audit(site(t, form() + FILE, file(NEWS))); assert.deepEqual(good.findings, [], good.output);
});
