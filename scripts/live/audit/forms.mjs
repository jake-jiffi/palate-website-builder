// Does a form send what people type? A page can hold plenty of script and still have a form that does
// nothing, so this fills it in, presses its button in a real browser, and watches for what was typed to
// leave. Nothing goes further than this computer: requests to the site reach a stand-in, and requests to
// anywhere else are caught inside the page.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { all, inside, words } from './html.mjs';
import { samePage } from './site.mjs';
import { findBrowser } from '../motion/browser.mjs';
import { press, startBrowser, SILENT } from './press.mjs';
import { within } from '../guard.mjs';

const MARK = 'palatecheck'; // typed into every box, and looked for in what leaves
const COUNTING = /google-analytics|googletagmanager|\/(?:g\/)?collect\b|analytics|plausible|facebook\.com\/tr|clarity\.ms|hotjar|segment\.(?:io|com)|posthog|_vercel\/(?:insights|speed)|tiktok|linkedin|doubleclick/i;
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', woff2: 'font/woff2' };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const scripts = page => page.of('script').filter(item => !/json/.test(item.attrs.type || ''));

/** Forms people write to the owner with. Searching the site isn't one. */
const written = page => page.of('form').filter(form => form.attrs.role !== 'search' && !inside(form, one => one.tag === 'search') && all(form, 'input', 'textarea', 'select').some(field => !/^(?:hidden|submit|button|reset|image|search)$/i.test(field.attrs.type || '')) && !all(form, 'input').some(field => field.attrs.type === 'search' || /^(?:q|s|query|search)$/i.test(field.attrs.name || '')));
/** It asks who somebody is or what they want to say. A calculator or a demonstration on the page doesn't. */
const personal = (page, form) => all(form, 'textarea').length > 0 || all(form, 'input').some(field => /^(?:email|tel)$/i.test(field.attrs.type || '') || (/^(?:text)?$/i.test(field.attrs.type || '') && /\b(?:name|e-?mail|phone|mobile|message|enquiry|inquiry|company|address)\b/i.test(`${field.attrs.name || ''} ${field.attrs.id || ''} ${field.attrs.autocomplete || ''} ${field.attrs.placeholder || ''} ${page.of('label').filter(one => one.attrs.for === field.attrs.id || all(one, 'input').includes(field)).map(words).join(' ')}`.replace(/[-_]/g, ' '))));
const byHost = form => 'netlify' in form.attrs || 'data-netlify' in form.attrs;
/** What can be said by reading: where it goes, that it's dead, or that it has to be tried. */
function reading(site, page, form) {
  const action = (form.attrs.action || '').trim(), post = /^post$/i.test(form.attrs.method || ''), served = address => site.server.some(route => route.test.test(address));
  if (/^mailto:/i.test(action)) return { to: action };
  if (byHost(form)) return { to: 'netlify' };
  const itself = /^#?$/.test(action), away = /^(?:https?:)?\/\//i.test(action), own = away ? null : new URL(action, `https://x.invalid${page.address}`).pathname, key = itself ? page.key : away ? null : samePage(own);
  // Handed to a finished page, with nothing there to take it.
  const nobody = key !== null && !served(key) && (itself || (!post && site.keys.has(key)));
  if (scripts(page).length) return personal(page, form) ? { nobody, try: true, ...(!nobody && { address: away ? action : own }) } : {};
  return nobody ? { dead: true } : { to: away ? action : own };
}

function standIn(root) {
  const got = [], server = http.createServer((request, reply) => {
    const { pathname, search } = new URL(request.url, 'http://x'), chunks = [];
    request.on('data', chunk => chunks.push(chunk)).on('end', () => {
      let name; try { name = decodeURIComponent(pathname); } catch { name = pathname; }
      const file = [path.join(root, name), path.join(root, name, 'index.html'), path.join(root, `${name.replace(/\/$/, '')}.html`)].find(at => at.startsWith(root) && fs.existsSync(at) && fs.statSync(at).isFile());
      if (request.method !== 'GET' || !file || search.includes(MARK)) got.push({ method: request.method, url: pathname, page: Boolean(file), said: `${search} ${Buffer.concat(chunks).toString('latin1')}` });
      if (file && request.method === 'GET') { reply.writeHead(200, { 'content-type': TYPES[path.extname(file).slice(1)] || 'application/octet-stream' }); reply.end(fs.readFileSync(file)); return; }
      reply.writeHead(request.method === 'GET' && !/^\/api\//.test(pathname) ? 404 : 200, { 'content-type': 'application/json' }); reply.end('{"ok":true,"success":true}');
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ got, origin: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections?.(); server.close(); } })));
}

/** Put in the page before its own scripts: anything meant for another address is noted and answered here. */
const catchAll = `(() => {
  const sent = window.__palateSent = [], here = url => { try { return new URL(url, location.href).origin === location.origin; } catch { return false; } };
  const say = body => { try { if (!body) return ''; if (typeof body === 'string') return body; if (body instanceof URLSearchParams) return String(body); if (body instanceof FormData) return [...body].map(([k, v]) => k + '=' + (v instanceof File ? v.name : v)).join('&'); if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) return new TextDecoder().decode(body); return Object.prototype.toString.call(body); } catch { return ''; } };
  const note = (method, url, body) => sent.push({ method: String(method || 'GET').toUpperCase(), url: String(new URL(url, location.href)), said: decodeURIComponent(String(url).replace(/%(?![0-9a-f]{2})/gi, '%25')) + ' ' + say(body) });
  const real = window.fetch; window.fetch = async (input, options = {}) => { const url = input instanceof Request ? input.url : input; if (here(url)) return real(input, options); let body = options.body; if (!body && input instanceof Request) try { body = await input.clone().text(); } catch {} note(options.method || input.method, url, body); return new Response('{"ok":true,"success":true}', { status: 200, headers: { 'content-type': 'application/json' } }); };
  const beacon = navigator.sendBeacon.bind(navigator); navigator.sendBeacon = (url, body) => { if (here(url)) return beacon(url, body); note('POST', url, body); return true; };
  const open = XMLHttpRequest.prototype.open, send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) { this.__to = here(url) ? null : [method, url]; return open.call(this, method, this.__to ? location.origin + '/api/__stand-in' : url, ...rest); };
  XMLHttpRequest.prototype.send = function (body) { if (this.__to) note(...this.__to, body); return send.call(this, this.__to ? null : body); };
  window.open = url => { if (url) note('GET', url); return null; };
  // Nobody is here to press the button on a box the browser puts up.
  window.alert = () => {}; window.confirm = () => true; window.prompt = () => 'palatecheck'; window.print = () => {};
  window.__palateBroke = false; for (const kind of ['error', 'unhandledrejection']) addEventListener(kind, event => { if (kind === 'unhandledrejection' || event.message) window.__palateBroke = true; });
  const go = (form, button) => { const to = button?.formAction && button.hasAttribute('formaction') ? button.formAction : form.getAttribute('action') || location.href; if (here(to)) return false; note(form.method, to, new FormData(form)); return true; };
  const submit = HTMLFormElement.prototype.submit; HTMLFormElement.prototype.submit = function () { if (!go(this)) submit.call(this); };
  // Last in line, so the page's own handler has had its say.
  addEventListener('submit', event => { if (!event.defaultPrevented && go(event.target, event.submitter)) event.preventDefault(); });
  document.addEventListener('click', event => { const link = event.target.closest?.('a[href^="mailto:"]'); if (link) { note('GET', link.href); event.preventDefault(); } }, true);
})()`;

/** In the page: fill in what can be seen of the nth form, as a careful person would, and press on. `round` counts the presses. */
async function fillAndPress(index, mark, round) {
  const form = document.querySelectorAll('form')[index]; if (!form) return round ? { gone: true } : { problem: "it isn't there once the page has loaded" };
  for (let up = form; up; up = up.parentElement) { if (up.tagName === 'DIALOG' && !up.open) up.showModal(); if (up.tagName === 'DETAILS') up.open = true; if (up.hasAttribute('popover')) try { up.showPopover(); } catch { /* open already */ } }
  form.scrollIntoView({ block: 'center', behavior: 'instant' }); await new Promise(resolve => setTimeout(resolve, 250));
  const seen = el => { const box = el.getBoundingClientRect(); return (!el.checkVisibility || el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) && box.width > 2 && box.height > 2 && box.right > 0 && box.left < innerWidth && !el.closest('[aria-hidden="true"]'); };
  const set = (el, value) => { const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : el.tagName === 'SELECT' ? HTMLSelectElement : HTMLInputElement; Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, value); for (const type of ['input', 'change', 'blur']) el.dispatchEvent(new Event(type, { bubbles: true })); };
  const styled = el => seen(el) || (el.labels?.length && [...el.labels].some(seen)); // a box drawn by its label
  const day = new Date(Date.now() + 14 * 864e5).toISOString(), groups = new Set(), filled = window.__palateFilled ||= new Set();
  for (const el of form.elements) {
    if (el.disabled || el.readOnly || !styled(el) || (el.tabIndex < 0 && !el.required)) continue; const type = (el.type || '').toLowerCase();
    if (/^(?:submit|button|reset|image|hidden|fieldset|output)$/.test(type)) continue;
    // A tick it needs without saying so gets one the second time round.
    if (type === 'checkbox') { if ((el.required || round) && !el.checked) el.click(); filled.add(el); continue; }
    if (type === 'radio') { filled.add(el); if (!groups.has(el.name)) { groups.add(el.name); if (![...form.elements].some(one => one.name === el.name && one.checked)) el.click(); } continue; }
    if (type === 'file') { filled.add(el); if (el.required) { const all = new DataTransfer(), picture = /image/.test(el.accept); all.items.add(new File(['x'], picture ? 'x.jpg' : 'x.txt', { type: picture ? 'image/jpeg' : 'text/plain' })); el.files = all.files; el.dispatchEvent(new Event('change', { bubbles: true })); } continue; }
    if (el.tagName === 'SELECT') { filled.add(el); if (!el.value) { const one = [...el.options].find(option => option.value && !option.disabled) || [...el.options].at(-1); if (one) set(el, one.value); } continue; }
    if (type === 'range' || type === 'color' || (el.value && filled.has(el))) continue;
    const words = `${el.name} ${el.id} ${el.autocomplete} ${el.placeholder}`;
    const value = type === 'email' || (type === 'text' && /e-?mail/i.test(words)) ? `${mark}@example.com` : type === 'tel' || /phone|mobile|\btel/i.test(words) ? '0255500142' : type === 'number' ? String(Math.max(Number(el.min) || 1, 1)) : type === 'date' ? day.slice(0, 10) : type === 'time' ? '10:00' : type === 'datetime-local' ? `${day.slice(0, 10)}T10:00` : type === 'month' ? day.slice(0, 7) : type === 'url' ? `https://example.com/${mark}` : /post-?code|zip/i.test(words) ? '2300' : type === 'password' ? `${mark}-A1` : `${mark} is trying this form`;
    set(el, el.maxLength > 0 ? value.slice(0, el.maxLength) : value); filled.add(el);
  }
  if (!filled.size) return { problem: "none of its boxes can be seen" };
  const known = window.__palateText ||= new Set(document.body.innerText.split('\n').map(line => line.trim())); // what the page said before anything was pressed
  const buttons = [...form.querySelectorAll('button, input[type="submit"], input[type="image"], input[type="button"]'), ...document.querySelectorAll(`button[form="${CSS.escape(form.id || '-')}"]`)].filter(el => !el.disabled && seen(el) && el.type !== 'reset' && !/^\s*(?:back|previous|cancel|close|remove|clear|add\b.*|×|x|<|←)\s*$/i.test(el.innerText || el.value || ''));
  const button = buttons.filter(el => el.type === 'submit' || el.type === 'image').at(-1) || buttons.filter(el => /next|continue|send|submit|book|ask|request|enquir/i.test(el.innerText || el.value)).at(-1) || buttons.at(-1);
  // The browser says so when it won't send because of an answer.
  window.__palateRefused = false; form.addEventListener('invalid', () => { window.__palateRefused = true; }, { capture: true, once: true });
  window.__palateBefore = [...form.elements].filter(seen); window.__palateBroke = false;
  // With no button, pressing return sends a form only when there's one box to press it in.
  const off = !button && form.querySelector('button:not([type="button"]):not([type="reset"]), input[type="submit"], input[type="image"]'), boxes = [...form.elements].filter(el => el.tagName === 'INPUT' && /^(?:text|search|url|tel|email|password|date|month|week|time|datetime-local|number)$/.test(el.type));
  // It's pressed from outside the page, with the pointer.
  window.__palateButton = button || null; if (button) { /* next */ } else if (off || boxes.length !== 1) return { problem: "it has no button that can be pressed" }; else form.requestSubmit();
  return { known: known.size };
}
/** In the page, a moment later: did it act as if it had sent, or is it still asking for something? */
function afterwards(index) {
  const form = document.querySelectorAll('form')[index], said = document.body.innerText.split('\n').map(line => line.trim()).filter(line => line && !window.__palateText?.has(line)).join(' ');
  const seen = el => (!el.checkVisibility || el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) && el.getBoundingClientRect().width > 2;
  const boxes = form ? [...form.elements].filter(el => seen(el) && !/^(?:submit|button|reset|image|hidden|fieldset|output)$/.test(el.type || '')) : [], before = (window.__palateBefore || []).filter(el => !/^(?:submit|button|reset|image|hidden|fieldset|output)$/.test(el.type || ''));
  const wrote = before.filter(el => /^(?:text|email|tel|textarea|url)$/.test(el.type)), person = document.querySelector('[data-sitekey], .g-recaptcha, .h-captcha, .cf-turnstile, iframe[src*="captcha"], iframe[src*="turnstile"]');
  return {
    broke: window.__palateBroke, person: Boolean(person),
    asking: window.__palateRefused || Boolean(form?.querySelector('[aria-invalid="true"]')) || /please|must|required|not right|wrong|incorrect|invalid|again|couldn['’]?t|failed|error|captcha|human|robot|a person|tick|choose|enter\b/i.test(said),
    more: boxes.some(el => !before.includes(el)), // the next step of several
    acted: !form || !boxes.length || (wrote.length > 0 && wrote.every(el => !el.value)) || /thank|\bsent\b|received|got (?:it|your)|we have it|success|in touch|on its way/i.test(said),
  };
}

const STEPS = 8; // presses, over a form of several steps or one that wants a second go
async function attempt(browser, stand, page, index, nobody, given) {
  // Once it's been given up on it has to stop, not carry on asking a browser that has gone.
  const tab = await browser.newPage({ width: 1280, height: 900, block: ['https://*'] }), opened = Date.now(), still = () => { if (given.up) throw new Error('given up'); };
  const left = async () => [...stand.got.map(item => ({ ...item, own: true })), ...(await tab.run(() => window.__palateSent || []).catch(() => []))].filter(item => !COUNTING.test(item.url) && !(item.own && item.method === 'GET' && /\.\w{2,5}$/.test(item.url)));
  const outcome = async () => {
    still();
    const seen = await left(), carried = seen.filter(item => item.said.includes(MARK));
    // Handed to a finished page, with nothing there to take it: it left the form and nobody has it.
    const real = carried.find(item => !(item.own && item.page && (item.method === 'GET' || nobody)));
    return real ? { to: real.url } : carried.length ? { dead: 'what was typed went to a finished page, which can\'t take it' } : seen.length ? { first: true } : null;
  };
  try {
    await tab.call('Page.addScriptToEvaluateOnNewDocument', { source: catchAll });
    await tab.goto(stand.origin + page.address); await wait(3200); // some forms ignore anything filled in faster than a person could
    // What the page asked for while it opened says nothing about the form.
    await tab.run(() => { window.__palateSent.length = 0; }); stand.got.length = 0;
    const outside = scripts(page).some(item => /^(?:https?:)?\/\//i.test(item.attrs.src || '') && !COUNTING.test(item.attrs.src)); let state = {}, again = 0;
    for (let round = 0; round < STEPS; round++) {
      still();
      const pressed = await tab.run(fillAndPress, index, MARK, round).catch(error => { if (/did not answer/.test(error.message)) throw error; return {}; }); // sending can take the page away
      if (pressed.problem) return { why: pressed.problem };
      const blocked = await press(tab); if (blocked) return { why: blocked };
      for (let i = 0; i < 10; i++) { const found = await outcome(); if (found && !found.first && (found.to || i > 5)) return found; await wait(200); }
      state = await tab.run(afterwards, index).catch(() => ({})); if (state.more && !state.acted) continue;
      if (state.acted && !state.asking) break;
      // Nothing yet. Once more with every box ticked, and slowly enough for a form that waits to see whether it's a person.
      if (again++) break; await wait(Math.max(0, 7000 - (Date.now() - opened)));
    }
    for (let i = 0; i < 12; i++) { const found = await outcome(); if (found && !found.first) return found; if (found?.first && i > 6) return { why: 'it asks for something else first, such as a check that a person is there' }; await wait(250); }
    if (state.acted && !state.asking && !outside) return { dead: 'it was filled in and sent, it acted as if that had worked, and nothing left the page' };
    if (state.broke && !outside) return { dead: 'its script breaks when the button is pressed' };
    return { why: state.person || state.asking ? 'it asks for something only a person can answer' : outside ? "it leans on another company's script, which isn't loaded here" : 'I pressed its button and nothing happened that I could see' };
  } finally { await tab.close(); }
}

const EACH = 30_000, ALL = 60_000, TOO_LONG = 'it took too long to answer';
/**
 * What the site's forms do: `dead` [[page, why]] is certain, `unproven` [[page, why]] couldn't be told, and
 * `sent` [{ page, form, to }] is where each of the others sends. Whether anybody is there is enquiries.mjs's question.
 */
export async function tryForms(site, { browse = true, limit = EACH } = {}) {
  const dead = [], unproven = [], sent = [], trials = new Map(); let silent = false;
  for (const page of site.pages.filter(one => !one.lost)) for (const form of written(page)) {
    // One form in a footer is the same form on every page.
    const like = JSON.stringify([form.attrs.action, form.attrs.id, form.attrs.class, all(form, 'input', 'textarea', 'select').map(field => field.attrs.name)]), read = reading(site, page, form);
    if (read.dead) dead.push([page, '']); else if (read.to && !trials.has(like)) { trials.set(like, null); sent.push({ page, form, to: read.to }); } else if (read.try && !trials.has(like)) trials.set(like, { page, form, index: page.of('form').indexOf(form), nobody: read.nobody, address: read.address });
  }
  const list = [...trials.values()].filter(Boolean);
  // Untried, a form with a real address of its own is taken at its word.
  const cannot = (some, why) => { for (const { page, form, address } of some) if (address) sent.push({ page, form, to: address }); else unproven.push([page, why]); };
  if (!list.length || !browse) return { dead, unproven, sent };
  if (!findBrowser()) { cannot(list, 'there is no Chrome, Edge or Brave on this computer to try it in'); return { dead, unproven, sent }; }
  let browser = null, stand; const began = Date.now(), waiting = [...list];
  try {
    stand = await standIn(site.root);
    while (waiting.length) {
      const time = Math.min(limit, ALL - (Date.now() - began)); if (time < 5000) { cannot(waiting, TOO_LONG); break; }
      stand.got.length = 0; browser ||= await startBrowser(); const mine = browser, one = waiting.shift();
      // A page that never lets go takes its browser with it. The next form gets a new one.
      const given = { up: false }, result = await within(time, () => attempt(mine, stand, one.page, one.index, one.nobody, given).catch(error => ({ why: /did not answer/.test(error.message) ? TOO_LONG : `it couldn't be tried: ${error.message}` })), async () => { given.up = true; browser = null; await mine.close(); return { why: TOO_LONG }; });
      if (result.to) sent.push({ page: one.page, form: one.form, to: result.to }); else if (result.dead) dead.push([one.page, result.dead]); else unproven.push([one.page, result.why]);
    }
  } catch (error) { silent = error.code === 'SILENT'; cannot(waiting, silent ? SILENT : `it couldn't be tried: ${error.message}`); } finally { stand?.close(); await browser?.close(); }
  return { dead, unproven, sent, silent };
}

/** Presses each of these forms once, as a visitor would, against a stand-in: { came: [{ item, to } or { item, why }], silent }. For a form that sent before, and has changed since. A few at a time, so a form on every page doesn't take all day. A browser that never answers gets 28 seconds in all. */
export async function pressForms(site, items, limit = ALL) {
  const came = [], waiting = [...items], began = Date.now(), spent = () => Date.now() - began; let browser, silent = false; if (!items.length || !findBrowser()) return { came, silent };
  try {
    browser = await startBrowser();
    await Promise.all(Array.from({ length: Math.min(4, items.length) }, async () => {
      const stand = await standIn(site.root); try {
        while (waiting.length && !silent && limit - spent() > 8000) {
          const item = waiting.shift(), given = { up: false }; stand.got.length = 0;
          const result = await within(Math.min(EACH, limit - spent(), came.length ? EACH : Math.max(28_000 - spent(), 1000)), () => attempt(browser, stand, item.page, item.page.of('form').indexOf(item.form), false, given).catch(error => { if (!/did not answer|browser closed/.test(error.message)) return { why: error.message }; silent = true; return null; }), async () => { given.up = true; silent = true; return null; });
          if (result) came.push({ item, ...result });
        }
      } finally { stand.close(); }
    }));
  } catch (error) { silent = error.code === 'SILENT'; } finally { browser?.close(); }
  return { came, silent };
}
