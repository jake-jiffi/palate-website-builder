// Forms that post to the starter's receiver, pressed in a real browser. The receiver turns away what a script sends without
// saying how long the form took. A form seen to do that is asked about, and never stopped, because its script may put it right
// in a way nobody can see from here. It goes by the message that left, and never by the page's code.
import test from './lib/counted.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { audit } from '../live/audit/index.mjs';
import { formsOf, sendsBy, stamp } from '../live/audit/enquiries.mjs';
import { press as tap, startBrowser } from '../live/audit/press.mjs';
import { judge } from '../live/audit/publish.mjs';
import { readSite } from '../live/audit/site.mjs';
import { findBrowser } from '../live/motion/browser.mjs';
import { standInHost, standInInbox } from './lib/stand-in-host.mjs';
import { BOXES, form, INBOX, LIVE, NOT_OURS, script, sender, STARTER, starterSite as site, template, write } from './lib/starter-site.mjs';

const skip = findBrowser() ? false : 'no Chrome, Edge or Brave on this computer';
/**
 * The check itself, in a copy that can slow the page's processor down and that leaves out what a form tells people, which has
 * a suite of its own (forms-told) and takes most of the presses. The audits further down use the real one, whole.
 */
const copy = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'palate-pressing-')); test.after(() => fs.rmSync(copy, { recursive: true, force: true }));
fs.cpSync(path.resolve(import.meta.dirname, '../live'), path.join(copy, 'live'), { recursive: true }); fs.writeFileSync(path.join(copy, 'package.json'), '{"type":"module"}');
const FORMS = path.join(copy, 'live/audit/forms.mjs'), change = (code, from, to) => { assert.equal(code.split(from).length, 2, from); return code.replace(from, () => to); };
fs.writeFileSync(FORMS, change(change(fs.readFileSync(FORMS, 'utf8'), "await tab.call('Runtime.addBinding', { name: HEAR });", "await tab.call('Runtime.addBinding', { name: HEAR }); await tab.call('Emulation.setCPUThrottlingRate', { rate: globalThis.palateSlower });"), 'untimed: turnedAway(site, seen.posts), ...(words && await twice(seen, again)) }', 'untimed: turnedAway(site, seen.posts) }'));
const { tryForms } = await import(pathToFileURL(FORMS).href), SLOWER = 6, TIME = /didn't say how long it took to fill in/;
/** Presses every form, on a computer this many times slower. Nothing may stop a launch. The addresses of the pages whose form is asked about. */
const pressed = async (project, slower = 1) => { globalThis.palateSlower = slower; const { sent, dead, untrue } = await tryForms(await readSite(project), { phone: false }); assert.deepEqual([dead, untrue], [[], []], 'nothing stops it'); if (slower === 1) assert.ok(sent.length, 'it was seen to send'); return sent.filter(one => one.untimed).map(one => one.page.address); };
/**
 * And what's true of it: put behind the site's own receiver, with an inbox, does a person's message arrive? They click into each
 * box, type, press, and press again if it hasn't gone. Without this a form could be called working here that never was.
 */
const inbox = standInInbox(INBOX), wait = ms => new Promise(resolve => setTimeout(resolve, ms)); test.after(() => inbox.restore());
async function arrives(project, { turns = 5, patience = 28 } = {}) {
  inbox.empty(); write(project, 'package.json', '{"type":"module"}'); const host = await standInHost(project, { env: { RESEND_API_KEY: 're_stand_in' } }), browser = await startBrowser();
  try {
    const page = await browser.newPage({ width: 1280, height: 900 }); await page.goto(`${host.origin}/`); await wait(1000);
    for (const [name, text] of Object.entries({ name: 'Priya', email: 'priya@example.com', message: 'A blocked drain.' })) { await page.run(one => { window.__palateButton = document.querySelector('#ask').elements[one]; }, name); await tap(page); await page.call('Input.insertText', { text }); await wait(500); }
    for (let turn = 0; turn < turns && !inbox.length; turn++) { await page.run(() => { window.__palateButton = [...document.querySelectorAll('button')].find(one => one.textContent.trim() === 'Send my message') || document.querySelector('#ask button'); }); await tap(page); for (let i = 0; i < patience && !inbox.length; i++) await wait(250); }
    return inbox.length > 0;
  } finally { await browser.close(); await host.close(); }
}
const file = (code, name = 'ask.js') => ({ files: { [`dist/_astro/${name}`]: code } }), FILE = '<script type="module" src="/_astro/ask.js"></script>', beside = code => [form() + FILE, file(code)];
/** The site's own sender, small, as a build leaves it. `init` is what it gives fetch besides the message. */
const own = ({ to = '"/api/enquiry"', before = '', body = 'new FormData(t)', init = 'method:"POST"', after = '' } = {}) => `const t=document.querySelector("#ask");t.addEventListener("submit",async function s(e){e.preventDefault();${before}const r=await fetch(${to},{${init},body:${body}});${after}});`;
const NEWS = 'const n=document.querySelector("#news");n?.addEventListener("submit",async e=>{e.preventDefault();const r=await fetch(n.action,{method:"POST",body:new FormData(n)});n.dataset.done=r.ok});', NEWSLETTER = '<form id="news" action="https://news.example/join" method="post"><label>Your email <input type="email" name="email"></label><button>Join</button></form>';
const TIMED = 'const began=performance.now();window.addTime=b=>b.set("_took",Math.round(performance.now()-began));';

// It works, and there's nothing to ask.
const QUIET = {
  // The browser sends it, whatever else the page's code does.
  'a plain form, and a shared file that sends a newsletter form on other pages': beside(NEWS), 'the same, with the newsletter form there too': [form() + NEWSLETTER + FILE, file(NEWS)],
  'a plain form, and a shared file that sends any form marked for it': beside("document.querySelectorAll('form[data-async]').forEach(f=>f.addEventListener('submit',e=>{e.preventDefault();fetch(f.action,{method:'POST',body:new FormData(f)})}))"),
  'a plain form, and a menu, a beacon and an "action"': beside('document.querySelector(".menu")?.addEventListener("click",e=>{e.preventDefault()});function track(e){navigator.sendBeacon("/visits",JSON.stringify(e))}addEventListener("click",e=>{const d=e.target.dataset;if(d.action)track(d.action)});'),
  'a plain form whose sending is counted': beside('addEventListener("submit",e=>{fetch("/visits",{method:"POST",keepalive:true,body:JSON.stringify({action:"submit"})})});document.querySelector("a.skip")?.addEventListener("click",e=>{e.preventDefault()});'),
  'a plain form, checked by a script first': beside('document.querySelector("#ask").addEventListener("submit",e=>{if(!e.target.checkValidity()){e.preventDefault();return}navigator.sendBeacon("/visits","/api/enquiry")});'),
  "a plain form, and a script that asks whether it's connected": beside('fetch("/api/enquiry",{headers:{accept:"application/json"}});document.querySelector(".menu")?.addEventListener("click",e=>{e.preventDefault();fetch("/visits",{method:"POST"})});'),
  'a plain form and a cookie notice': beside('const b=document.querySelector("#ok");b?.addEventListener("click",e=>{e.preventDefault();fetch("/consent",{method:"POST",body:JSON.stringify({choice:b.getAttribute("data-action")})})});'),
  // It says how long it took, wherever that comes from.
  "the starter's own form": [form('action="/api/enquiry" method="post" data-enquiry') + STARTER], "the starter's own form, beside a shared file": [form('action="/api/enquiry" method="post" data-enquiry') + STARTER + FILE, file(NEWS)],
  'the time is set': [form() + script(`const began = Date.now(); ${sender({ more: "body.set('_took', Date.now() - began);" })}`)], 'the time goes in as JSON': beside(`const began=performance.now();${own({ init: 'method:"POST",headers:{"content-type":"application/json"}', body: 'JSON.stringify({...Object.fromEntries(new FormData(t)),_took:Math.round(performance.now()-began)})' })}`),
  'a box the script fills in': [form(undefined, '<input type="hidden" name="_took" value="">') + script(`const began = Date.now(); ${sender({ more: "body.set('_took', Date.now() - began);" })}`)], 'a box outside the form that belongs to it': [`${form()}<input type="hidden" form="ask" name="_took" value="5000">${script(sender())}`],
  'from a file added by a script': [form() + FILE, { files: { 'dist/_astro/ask.js': `const x=document.createElement("script");x.src="/timer.js";document.head.append(x);${own({ before: 'const b=new FormData(t);window.addTime(b);', body: 'b' })}`, 'dist/timer.js': TIMED } }],
  'from a file with no ending to its name': [`${form()}<script src="/ask"></script>${script(sender({ more: 'window.addTime(body);' }))}`, { files: { 'dist/ask': TIMED } }],
  'from a file brought in by a name in a variable': [form() + FILE, { files: { 'dist/_astro/ask.js': `const m="./timer.js";${own({ before: 'const b=new FormData(t);(await import(m)).add(b);', body: 'b' })}`, 'dist/_astro/timer.js': 'const s=performance.now();await new Promise(r=>setTimeout(r,2100));export const add=b=>b.set("_took",Math.round(performance.now()-s));' } }],
  'its name is put together': beside(`const began=performance.now();${own({ before: 'const b=new FormData(t);b.set("_"+"took",Math.round(performance.now()-began));', body: 'b' })}`), 'its name is in the settings': [`${form()}<script type="application/json" id="cfg">{"time":"_took"}</script>${script(`const s=performance.now(),k=JSON.parse(document.querySelector('#cfg').textContent).time; ${sender({ more: 'body.set(k, Math.round(performance.now() - s));' })}`)}`],
  "its name is on the form": [form('action="/api/enquiry" method="post" data-time="_took"') + script(`const s=performance.now(); ${sender({ more: 'body.set(form.dataset.time, Math.round(performance.now() - s));' })}`)],
};
for (const [name, [body, more]] of Object.entries(QUIET)) test(`it works, and nothing is asked: ${name}`, { skip }, async t => { const project = site(t, body, more); assert.equal(await arrives(project), true, 'it does work'); assert.deepEqual(await pressed(project), []); assert.deepEqual(await pressed(project, SLOWER), [], 'on a slow computer'); });

// It works, and only because of what it does once it has been turned away, or in a way that can't be seen from here. Being asked
// about is allowed. Being stopped never is.
const receiver = fs.readFileSync(path.join(template, 'src/launch/enquiry.mjs'), 'utf8'), older = change(receiver, "  if (!took) return answer(400, 'This form has a fault, so your message wasn\\'t sent.');\n", ''), mended = change(older, 'if (!(Number(took) >= QUICKEST))', 'if (took && !(Number(took) >= QUICKEST))');
const ASKS_JSON = 'method:"POST",headers:{accept:"application/json"}', using = (code, files = {}) => [form() + FILE, { files: { 'dist/_astro/ask.js': code, ...files } }];
const HARD = {
  "the site's copy of the receiver was changed to let it through": using(own({ init: ASKS_JSON }), { 'src/launch/enquiry.mjs': mended }),
  'an older copy of the receiver, and a form that goes by its words': using(own({ init: ASKS_JSON, after: 'if(/very quick/.test((await r.json()).say))t.submit()' }), { 'src/launch/enquiry.mjs': older }),
  'the time counts from when somebody clicks into the message': using(`let began=0;document.querySelector("#ask textarea").addEventListener("focus",()=>{began||=performance.now()});${own({ before: 'const b=new FormData(t);if(began)b.set("_took",Math.round(performance.now()-began+2000));', body: 'b' })}`),
  'the answer is shown under the form with its address put right, and somebody presses its button': using(own({ after: 'if(r.status===428&&!document.querySelector("#again")){const d=new DOMParser().parseFromString(await r.text(),"text/html"),f=document.importNode(d.querySelector("form"),true);f.id="again";f.action="/api/enquiry";t.after(f)}' })),
  'it tries three times by itself, and the next press goes by the browser': using('let busy=false;const t=document.querySelector("#ask");t.addEventListener("submit",async function s(e){e.preventDefault();if(busy)return;busy=true;let r;for(let i=1;i<4;i++){r=await fetch("/api/enquiry",{method:"POST",body:new FormData(t)});if(r.ok)break;await new Promise(done=>setTimeout(done,i*700))}busy=false;if(!r.ok)t.removeEventListener("submit",s)});'),
  'what adds the time comes in eight seconds after the page': using(`let add;setTimeout(async()=>{add=(await import("./timer.js")).add},8000);${own({ before: 'const b=new FormData(t);add?.(b);', body: 'b' })}`, { 'dist/_astro/timer.js': 'export const add=b=>b.set("_took",Math.round(performance.now()));' }),
  'it lets the browser send it on the third go': using(`let goes=0;${own({ after: 'if(!r.ok&&++goes===3)t.submit()' })}`),
};
const FALLS_BACK = {
  'falls back with submit()': beside(own({ after: 'if(!r.ok)t.submit()' })), "falls back with the browser's own submit": beside(own({ after: 'if(!r.ok)HTMLFormElement.prototype.submit.call(t)' })), 'falls back with submit by name': beside(own({ after: 'if(!r.ok)t["submit"]()' })),
  'takes itself off and asks again': beside(own({ after: 'if(!r.ok){t.removeEventListener("submit",s);t.requestSubmit()}' })), 'takes itself off, and somebody presses again': beside(own({ after: 'if(!r.ok)t.removeEventListener("submit",s)' })),
  'falls back only on what the receiver answers': beside(own({ after: 'if(r.status===428)t.submit()' })), 'the same, asking for JSON': beside(own({ init: 'method:"POST",headers:{accept:"application/json"}', after: 'if(r.status===400)t.submit()' })),
  'presses the button on the page it was answered with': beside(own({ after: 'if(r.status===428){const d=new DOMParser().parseFromString(await r.text(),"text/html"),f=document.importNode(d.querySelector("form"),true);f.action="/api/enquiry";document.body.append(f);f.submit()}' })),
  'sends on what that page holds': beside(own({ after: 'if(r.status===428){const d=new DOMParser().parseFromString(await r.text(),"text/html");await fetch("/api/enquiry",{method:"POST",body:new FormData(d.querySelector("form"))})}' })),
  'goes by the words it was answered with': beside(own({ init: 'method:"POST",headers:{accept:"application/json"}', after: 'if(/fault/.test((await r.json()).say))t.submit()' })),
  'the time is said only once it is asked for': beside(`const began=performance.now();let more=false;${own({ before: 'const b=new FormData(t);if(more)b.set("_took",Math.round(performance.now()-began));', body: 'b', after: 'more=!r.ok;' })}`),
};
for (const [name, [body, more]] of Object.entries({ ...FALLS_BACK, ...HARD })) test(`it works, and may be asked about, and is never stopped: ${name}`, { skip }, async t => { const project = site(t, body, more); assert.equal(await arrives(project), true, 'it does work'); await pressed(project); await pressed(project, SLOWER); });

// Somebody else's rules.
const ELSEWHERE = {
  'sent to another service as well': beside(own({ before: 'fetch("https://crm.example/leads",{method:"POST",mode:"no-cors",body:new FormData(t)});' })),
  'sent to another service': [form('action="https://formspree.io/f/abcdwxyz" method="post"') + script(sender({ to: 'form.action' }))], "sent to another company's address of the same name": [form() + script(sender({ to: "'https://crm.example/api/enquiry'" }))],
  ...Object.fromEntries(Object.entries(NOT_OURS).map(([name, files]) => [`not the starter's receiver: ${name}`, [form() + script(sender()), { files }]])),
};
for (const [name, [body, more]] of Object.entries(ELSEWHERE)) test(`it's for somebody else to judge: ${name}`, { skip }, async t => { assert.deepEqual(await pressed(site(t, body, more)), []); });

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
  'its button goes once it has been pressed': beside(own({ after: 't.querySelector("button").remove();' })),
  'it shows the answer in place of the page': [form() + script(sender({ how: '', then: 'document.documentElement.innerHTML = await reply.text();' }))], 'it writes the answer out, and that posts to the wrong place': beside(own({ after: 'const h=await r.text();document.open();document.write(h);document.close();' })),
};
for (const [name, [body, more]] of Object.entries(REFUSED)) test(`it never arrives, and it's asked about: ${name}`, { skip }, async t => { const project = site(t, body, more); assert.equal(await arrives(project, { turns: 2, patience: 8 }), false, 'it never does arrive'); assert.deepEqual(await pressed(project), ['/']); });

// The real audit, whole. Whatever it makes of these, it doesn't stop a launch.
const press = (then, before = '') => beside(`const t=document.querySelector("#ask");${before}t.addEventListener("submit",async e=>{e.preventDefault();${then}});`), SEND = 'await fetch("/api/enquiry",{method:"POST",body:new FormData(t)});', BUSY = 'const end=Date.now()+8000;while(Date.now()<end);';
const NEVER_STOPS = {
  ...HARD, 'another service has it as well, at an address that ends in /collect': beside(own({ before: 'fetch("https://crm.example/collect",{method:"POST",mode:"no-cors",body:new FormData(t)});' })), 'another service gets it once the receiver has turned it away': beside(own({ after: 'if(!r.ok)await fetch("https://crm.example/leads",{method:"POST",mode:"no-cors",body:new FormData(t)})' })),
  'it sends half a minute later': press(`await new Promise(r=>setTimeout(r,30000));${SEND}`), 'the page never lets go': press('while(true);'), 'the page never lets go once it has been turned away': press(`const r=await fetch("/api/enquiry",{method:"POST",body:new FormData(t)});if(!r.ok)while(true);`),
  'it asks whether somebody is sure first': press(`if(!sure){sure=true;t.append("Press again to send it.");return}${SEND}`, 'let sure=false;'),
  'it asks for the message on a second step': [`<form id="ask" action="/api/enquiry" method="post"><div><label>Email <input type="email" name="email" required></label></div><div hidden><label>Message <textarea name="message"></textarea></label></div><button>Next</button></form>${FILE}`, file(`const t=document.querySelector("#ask"),[one,two]=t.querySelectorAll("div");t.addEventListener("submit",async e=>{e.preventDefault();if(two.hidden){one.hidden=true;two.hidden=false;return}${SEND}});`)],
  'the page is busy for a while, and says how long it took': press(`${BUSY}const b=new FormData(t);b.set("_took",Math.round(performance.now()));await fetch("/api/enquiry",{method:"POST",body:b});`), 'the page is busy for a while, and the browser sends it': beside(`document.querySelector("#ask").addEventListener("submit",()=>{${BUSY}});`), 'the page is busy for a while, and never says': press(BUSY + SEND),
};
for (const [name, [body, more]] of Object.entries(NEVER_STOPS)) test(`never stops a launch: ${name}`, { skip }, async t => { const { ok, findings, output } = await audit(site(t, body, more)); assert.deepEqual([ok, findings], [true, []], output); });
const QUESTION = "I tried the form on the home page, and its message didn't say how long it took to fill in. What receives it here can turn those away. Send one real message once the site is live, and see it arrive. If it doesn't, tell me and I'll put the form right.", asked = ({ tell }) => tell.filter(line => line === QUESTION).length;
test('nothing turns the question into a stop on the way to publishing', { skip }, async t => { const result = await judge(site(t, form() + script(sender())), { asLive: true, address: LIVE }); assert.deepEqual(result.stops, []); assert.equal(asked(result), 1); });
test('it is the only question, so nobody is told how to keep an answer, and only a message seen to arrive ends it', { skip }, async t => {
  const project = site(t, form() + script(sender())), first = await audit(project), KEEP = /keep each answer/; assert.deepEqual([first.ok, first.findings, first.tell, first.questions], [true, [], [QUESTION], undefined], first.output); assert.match(first.output, /^Site audit: nothing to fix on 1 page, and 1 thing for the owner to settle, below\./); assert.doesNotMatch(first.output, KEEP);
  write(project, 'palate.project.json', JSON.stringify({ release: { url: `${LIVE}/`, host: 'vercel', production: true } })); const now = await readSite(project), record = more => write(project, '.palate/open.json', JSON.stringify({ enquiries: [{ ...stamp(now, formsOf(now)[0]), through: sendsBy(now, formsOf(now)[0]), address: LIVE, host: 'vercel', production: true, accepted: true, seen: null, at: '2026-12-25', ...more }] }));
  record({}); const waiting = await audit(project); assert.equal(asked(waiting), 1, 'only accepted'); assert.doesNotMatch(waiting.output, /Site audit passed/); record({ seen: true }); const done = await audit(project); assert.deepEqual([done.enquiries, asked(done)], ['yes', 0]);
});
test('beside a question that can be answered, it is left out of the ones to keep, and an exception does not cover it', { skip }, async t => {
  const [body, more] = beside(own()), project = site(t, body, more), first = await audit(project), notes = first.output.split('\n').filter(line => /keep each answer/.test(line)); assert.equal(asked(first), 1); assert.ok(first.questions.length, 'it says nothing on the page either'); assert.equal(notes.length, 1); assert.doesNotMatch(notes[0], /I tried the form/); assert.equal((notes[0].match(/"answer":/g) || []).length, first.questions.length); assert.ok(first.questions.every(({ say }) => say !== QUESTION));
  write(project, '.palate/open.json', JSON.stringify({ answered: Object.fromEntries(first.questions.map(({ id }) => [id, { said: 'that is right' }])) })); const next = await audit(project); assert.deepEqual([next.tell, next.questions], [[QUESTION], undefined], 'every answer that can be kept has been');
  for (const page of ['/', 'site']) { write(project, '.palate/audit-exceptions.json', JSON.stringify({ exceptions: [{ check: 'form_goes_nowhere', page, reason: 'We know about this form', expires: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10) }] })); const excused = await audit(project); assert.equal(asked(excused), 1, page); assert.doesNotMatch(excused.output, /Site audit passed/); }
});
test('with no inbox as well, both are asked at once', { skip }, async t => { const result = await audit(site(t, form() + script(sender()), { to: '' })); assert.equal(result.ok, true); assert.equal(asked(result), 1); assert.equal(result.tell.filter(line => /no inbox is set for it/.test(line)).length, 1); });
test('with no time to press it, it says so, and never passes', { skip }, async t => { const { ok, output, tell } = await audit(site(t, form() + script(sender())), { until: Date.now() }); assert.equal(ok, true, output); assert.doesNotMatch(output, /Site audit passed/); assert.ok(tell.some(line => /ran out of time before I could press/.test(line)), output); });
test('one that is refused for want of an email box is told that, and not about the time', { skip }, async t => {
  const { findings, tell, output } = await audit(site(t, form().replace('type="email" name="email"', 'name="reply"') + script(sender()))); assert.deepEqual(findings.map(item => item.code), ['form_goes_nowhere'], output); assert.match(findings[0].detail, /no box for an email address or a phone number/); assert.deepEqual(tell.filter(line => TIME.test(line)), []);
});
test('only the page it is on is named, and only its form', { skip }, async t => {
  assert.deepEqual(await pressed(site(t, form(), { pages: { ask: form() + script(sender()) } })), ['/ask/']); assert.deepEqual(await pressed(site(t, `<form id="q" action="/api/enquiry" method="post">${BOXES}</form>${form()}${script(sender())}`)), ['/']);
});
