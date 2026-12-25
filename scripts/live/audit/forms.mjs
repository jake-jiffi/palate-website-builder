// Does a form send what people type? A page can hold plenty of script and still have a form that does
// nothing, so this fills it in, presses its button in a real browser, and watches for what was typed to
// leave. Nothing goes further than this computer: requests to the site reach a stand-in, and requests to
// anywhere else are caught inside the page.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { all, inside, words } from './html.mjs';
import { samePage } from './site.mjs';
import { findBrowser, openBrowser } from '../motion/browser.mjs';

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
/** What can be said by reading: it sends, it's dead, or it has to be tried. */
function reading(site, page, form) {
  const action = (form.attrs.action || '').trim(), post = /^post$/i.test(form.attrs.method || ''), served = address => site.server.some(route => route.test.test(address));
  if (/^mailto:/i.test(action) || byHost(form)) return 'sends';
  const itself = /^#?$/.test(action), key = itself ? page.key : /^(?:https?:)?\/\//i.test(action) ? null : samePage(new URL(action, `https://x.invalid${page.address}`).pathname);
  // Handed to a finished page, with nothing there to take it.
  const nobody = key !== null && !served(key) && (itself || (!post && site.keys.has(key)));
  if (!scripts(page).length) return nobody ? 'dead' : 'sends';
  return personal(page, form) ? { nobody } : 'sends';
}

function standIn(root) {
  const got = [], server = http.createServer((request, reply) => {
    const { pathname, search } = new URL(request.url, 'http://x'), chunks = [];
    request.on('data', chunk => chunks.push(chunk)).on('end', () => {
      let name; try { name = decodeURIComponent(pathname); } catch { name = pathname; }
      const file = [path.join(root, name), path.join(root, name, 'index.html'), path.join(root, `${name.replace(/\/$/, '')}.html`)].find(at => at.startsWith(root) && fs.existsSync(at) && fs.statSync(at).isFile());
      if (request.method !== 'GET' || !file) got.push({ method: request.method, url: pathname, page: Boolean(file), said: `${search} ${Buffer.concat(chunks).toString('latin1')}` });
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
  const go = (form, button) => { const to = button?.formAction && button.hasAttribute('formaction') ? button.formAction : form.getAttribute('action') || location.href; if (here(to)) return false; note(form.method, to, new FormData(form)); return true; };
  const submit = HTMLFormElement.prototype.submit; HTMLFormElement.prototype.submit = function () { if (!go(this)) submit.call(this); };
  // Last in line, so the page's own handler has had its say.
  addEventListener('submit', event => { if (!event.defaultPrevented && go(event.target, event.submitter)) event.preventDefault(); });
  document.addEventListener('click', event => { const link = event.target.closest?.('a[href^="mailto:"]'); if (link) { note('GET', link.href); event.preventDefault(); } }, true);
})()`;

/** In the page: fill the nth form in as a careful person would, and press its button. */
async function fillAndSend(index, mark) {
  const form = document.querySelectorAll('form')[index]; if (!form) return { problem: 'the form is not there once the page has loaded' };
  for (let up = form; up; up = up.parentElement) { if (up.tagName === 'DIALOG' && !up.open) up.showModal(); if (up.tagName === 'DETAILS') up.open = true; if (up.hasAttribute('popover')) try { up.showPopover(); } catch { /* open already */ } }
  form.scrollIntoView({ block: 'center', behavior: 'instant' }); await new Promise(resolve => setTimeout(resolve, 300));
  const seen = el => { const box = el.getBoundingClientRect(); return (!el.checkVisibility || el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) && box.width > 2 && box.height > 2 && box.right > 0 && box.left < innerWidth && !el.closest('[aria-hidden="true"]'); };
  const set = (el, value) => { const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : el.tagName === 'SELECT' ? HTMLSelectElement : HTMLInputElement; Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, value); for (const type of ['input', 'change', 'blur']) el.dispatchEvent(new Event(type, { bubbles: true })); };
  const styled = el => seen(el) || (el.labels?.length && [...el.labels].some(seen)); // a box drawn by its label
  const day = new Date(Date.now() + 14 * 864e5).toISOString(), groups = new Set(); let typed = 0;
  for (const el of form.elements) {
    if (el.disabled || el.readOnly || !styled(el) || (el.tabIndex < 0 && !el.required)) continue; const type = (el.type || '').toLowerCase();
    if (/^(?:submit|button|reset|image|hidden|fieldset|output)$/.test(type)) continue;
    if (type === 'checkbox') { if (el.required && !el.checked) el.click(); continue; }
    if (type === 'radio') { if (!groups.has(el.name)) { groups.add(el.name); if (![...form.elements].some(one => one.name === el.name && one.checked)) el.click(); } continue; }
    if (type === 'file') { if (el.required) { const all = new DataTransfer(), picture = /image/.test(el.accept); all.items.add(new File(['x'], picture ? 'x.jpg' : 'x.txt', { type: picture ? 'image/jpeg' : 'text/plain' })); el.files = all.files; el.dispatchEvent(new Event('change', { bubbles: true })); } continue; }
    if (el.tagName === 'SELECT') { if (!el.value) { const one = [...el.options].find(option => option.value && !option.disabled); if (one) set(el, one.value); } continue; }
    if (type === 'range' || type === 'color') continue;
    const words = `${el.name} ${el.id} ${el.autocomplete} ${el.placeholder}`;
    const value = type === 'email' || (type === 'text' && /e-?mail/i.test(words)) ? `${mark}@example.com` : type === 'tel' || /phone|mobile|\btel/i.test(words) ? '0255500142' : type === 'number' ? String(Math.max(Number(el.min) || 1, 1)) : type === 'date' ? day.slice(0, 10) : type === 'time' ? '10:00' : type === 'datetime-local' ? `${day.slice(0, 10)}T10:00` : type === 'month' ? day.slice(0, 7) : type === 'url' ? `https://example.com/${mark}` : /post-?code|zip/i.test(words) ? '2300' : type === 'password' ? `${mark}-A1` : `${mark} is trying this form`;
    set(el, el.maxLength > 0 ? value.slice(0, el.maxLength) : value); typed++;
  }
  if (!typed) return { problem: 'none of its boxes can be seen' };
  const buttons = [...form.querySelectorAll('button, input[type="submit"], input[type="image"]'), ...document.querySelectorAll(`button[form="${CSS.escape(form.id || '-')}"]`)].filter(el => !el.disabled && seen(el) && el.type !== 'reset');
  const button = buttons.filter(el => el.type !== 'button').at(-1) || buttons.at(-1);
  // The browser says so when it won't send because of an answer. An emptied form afterwards isn't that.
  window.__palateRefused = false; form.addEventListener('invalid', () => { window.__palateRefused = true; }, true);
  if (button) button.click(); else form.requestSubmit();
  return {};
}
const stuck = index => Boolean(window.__palateRefused || document.querySelectorAll('form')[index]?.querySelector('[aria-invalid="true"]'));

async function attempt(browser, stand, page, index, nobody) {
  const tab = await browser.newPage({ width: 1280, height: 900, block: ['https://*'] });
  try {
    await tab.call('Page.addScriptToEvaluateOnNewDocument', { source: catchAll });
    await tab.goto(stand.origin + page.address); await wait(3200); // some forms ignore anything filled in faster than a person could
    // What the page asked for while it opened says nothing about the form.
    await tab.run(() => { window.__palateSent.length = 0; }); stand.got.length = 0;
    const done = await tab.run(fillAndSend, index, MARK).catch(() => ({})); // sending can take the page away
    if (done.problem) return { sure: false, why: done.problem };
    for (let i = 0; i < 24; i++) {
      const seen = [...stand.got.map(item => ({ ...item, own: true })), ...(await tab.run(() => window.__palateSent || []).catch(() => []))].filter(item => !COUNTING.test(item.url) && !(item.own && item.method === 'GET' && /\.\w{2,5}$/.test(item.url)));
      const carried = seen.filter(item => item.said.includes(MARK));
      // Handed to a finished page, with nothing there to take it: it left the form and nobody has it.
      if (carried.some(item => !(item.own && item.page && (item.method === 'GET' || nobody)))) return { sure: true, sends: true };
      if (i > 8 && carried.length) return { sure: true, sends: false };
      if (i > 12 && seen.length) return { sure: false, why: 'it asked for something else first, such as a check that a person is there' };
      await wait(250);
    }
    if (await tab.run(stuck, index).catch(() => false)) return { sure: false, why: "it wouldn't take the answers this typed" };
    const outside = scripts(page).some(item => /^(?:https?:)?\/\//i.test(item.attrs.src || '') && !COUNTING.test(item.attrs.src));
    return outside ? { sure: false, why: "it leans on another company's script, which isn't loaded here" } : { sure: true, sends: false };
  } finally { await tab.close(); }
}

/** `{ dead: [[page, why]], unproven: [[page, why]] }` for the site's forms. */
export async function tryForms(site, { browse = true } = {}) {
  const dead = [], unproven = [], trials = new Map();
  for (const page of site.pages.filter(one => !one.lost)) for (const form of written(page)) {
    const read = reading(site, page, form); if (read === 'sends') continue; if (read === 'dead') { dead.push([page, '']); continue; }
    // One form in a footer is the same form on every page.
    const like = JSON.stringify([form.attrs.action, form.attrs.id, form.attrs.class, all(form, 'input', 'textarea', 'select').map(field => field.attrs.name)]);
    if (!trials.has(like)) trials.set(like, { page, index: page.of('form').indexOf(form), ...read });
  }
  if (!trials.size) return { dead, unproven };
  const list = [...trials.values()], cannot = why => { for (const { page, nobody } of list) if (nobody) unproven.push([page, why]); return { dead, unproven }; };
  if (!browse) return { dead, unproven };
  if (!findBrowser()) return cannot('there is no Chrome, Edge or Brave on this computer to try it in');
  let browser, stand;
  try {
    browser = await openBrowser(); stand = await standIn(site.root);
    for (const { page, index, nobody } of list.slice(0, 6)) {
      const result = await attempt(browser, stand, page, index, nobody);
      if (result.sure && !result.sends) dead.push([page, 'filled in and sent, and nothing left the page']); else if (!result.sure && nobody) unproven.push([page, result.why]);
    }
    return { dead, unproven };
  } catch (error) { return cannot(`it couldn't be tried: ${error.message}`); } finally { stand?.close(); await browser?.close(); }
}
