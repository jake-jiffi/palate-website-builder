// Does a form send what people type? A page can hold plenty of script and still have a form that does
// nothing, so this fills it in, presses its button in a real browser, and watches for what was typed to
// leave. Nothing goes further than this computer: whatever a page asks for, from anywhere, reaches the stand-in.
import { createHash } from 'node:crypto';
import { all, inside, walk, words } from './html.mjs';
import { samePage } from './site.mjs';
import { findBrowser } from '../motion/browser.mjs';
import { gone, press, startBrowser, SILENT } from './press.mjs';
import { LETTER, MARK, carries, counts, standIn, untyped, weighs } from './stand-in.mjs';
import { HEAR, reader } from './reader.mjs';
import { quiet } from './services.mjs';
import { answers, turnedAway } from './enquiries.mjs';
import { foreign, goingOn, leftWith, plainly, saysSent, saysUnsent, settled } from './told.mjs';
import { within } from '../guard.mjs';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const scripts = page => page.of('script').filter(item => !/json/.test(item.attrs.type || ''));

/** Forms people write to the owner with. Searching the site isn't one. */
const written = page => page.of('form').filter(form => form.attrs.role !== 'search' && !inside(form, one => one.tag === 'search') && all(form, 'input', 'textarea', 'select').some(field => !/^(?:hidden|submit|button|reset|image|search)$/i.test(field.attrs.type || '')) && !all(form, 'input').some(field => field.attrs.type === 'search' || /^(?:q|s|query|search)$/i.test(field.attrs.name || '')));
/** It asks who somebody is or what they want to say. A calculator or a demonstration on the page doesn't. */
const personal = (page, form) => all(form, 'textarea').length > 0 || all(form, 'input').some(field => /^(?:email|tel)$/i.test(field.attrs.type || '') || (/^(?:text)?$/i.test(field.attrs.type || '') && /\b(?:name|e-?mail|phone|mobile|message|enquiry|inquiry|company|address)\b/i.test(`${field.attrs.name || ''} ${field.attrs.id || ''} ${field.attrs.autocomplete || ''} ${field.attrs.placeholder || ''} ${page.of('label').filter(one => one.attrs.for === field.attrs.id || all(one, 'input').includes(field)).map(words).join(' ')}`.replace(/[-_]/g, ' '))));
const byHost = form => 'netlify' in form.attrs || 'data-netlify' in form.attrs;
/** What somebody would call it: the words on its button. */
const called = form => { const [button] = [...all(form, 'button').filter(item => !/^(?:button|reset)$/i.test(item.attrs.type || '')).map(words), ...all(form, 'input').filter(item => /^submit$/i.test(item.attrs.type || '')).map(item => item.attrs.value || '')].reverse(); return (button || '').trim().slice(0, 40); };
/** The likeliest to be how people write to the owner comes first, in case time runs out: a page for it, then the main part of any page, and footers last. */
const likely = ({ page, form }) => (/contact|enquir|inquir|book|quote|order|appointment|reserv/i.test(page.address) ? 0 : 1) + (inside(form, one => /^(?:footer|header|nav|aside)$/.test(one.tag)) ? 4 : 0) + (all(form, 'textarea').length ? 0 : 1);
/** Could this script have anything to do with a form? One that names nothing a form is made of, and can't send, doesn't. When in doubt it does. */
const touches = (form, code) => /submit|FormData|(?<![a-z])forms?(?![a-z])|button|input|textarea|click|keydown|fetch|XMLHttp|beacon|axios|jquery|\$\(|websocket|import\b/i.test(code) || [form.attrs.id, ...(form.attrs.class || '').split(/\s+/)].some(name => name && code.includes(name));
/** Worth pressing to see: something near it may say plainly that it isn't connected. Reading that settles nothing. */
const mayOwnUp = page => /(?:\bnot|n['’]t)(?: yet)? connected\b/i.test(page.of('body').map(words).join(' '));
/** What can be said by reading: where it goes, that it's dead, or that it has to be tried. */
function reading(site, page, form) {
  const action = (form.attrs.action || '').trim(), post = /^post$/i.test(form.attrs.method || '');
  if (/^mailto:/i.test(action)) return { to: action };
  if (byHost(form)) return { to: 'netlify' };
  const itself = /^#?$/.test(action), away = /^(?:https?:)?\/\//i.test(action), own = away ? null : new URL(action, `https://x.invalid${page.address}`).pathname, key = itself ? page.key : away ? null : samePage(own);
  // Handed to a finished page, with nothing there to take it.
  const nobody = key !== null && (itself || (!post && site.keys.has(key))) && !answers(site, key, post ? 'POST' : 'GET');
  if (scripts(page).length) return personal(page, form) ? { nobody, try: true, ...(!nobody && { address: away ? action : own }) } : {};
  return nobody ? { dead: true } : { to: away ? action : own };
}

/** In the page: fill in what can be seen of the nth form, as a careful person would, and press on. `round` counts the presses, `empty` leaves every box as it is, and `only` fills them in and presses nothing. */
async function fillAndPress(index, mark, letter, round, empty = false, only = false) {
  const form = document.querySelectorAll('form')[index]; if (!form) return round ? { gone: true } : { problem: "it isn't there once the page has loaded" };
  for (let up = form; up; up = up.parentElement) { if (up.tagName === 'DIALOG' && !up.open) up.showModal(); if (up.tagName === 'DETAILS') up.open = true; if (up.hasAttribute('popover')) try { up.showPopover(); } catch { /* open already */ } }
  form.scrollIntoView({ block: 'center', behavior: 'instant' }); await new Promise(resolve => setTimeout(resolve, 250));
  const seen = el => { const box = el.getBoundingClientRect(); return (!el.checkVisibility || el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) && box.width > 2 && box.height > 2 && box.right > 0 && box.left < innerWidth && !el.closest('[aria-hidden="true"]'); };
  const set = (el, value) => { const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : el.tagName === 'SELECT' ? HTMLSelectElement : HTMLInputElement; Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, value); for (const type of ['input', 'change', 'blur']) el.dispatchEvent(new Event(type, { bubbles: true })); };
  const styled = el => seen(el) || (el.labels?.length && [...el.labels].some(seen)); // a box drawn by its label
  const day = new Date(Date.now() + 14 * 864e5).toISOString(), groups = new Set(), filled = window.__palateFilled ||= new Set();
  for (const el of empty ? [] : form.elements) {
    if (el.disabled || el.readOnly || !styled(el) || (el.tabIndex < 0 && !el.required)) continue; const type = (el.type || '').toLowerCase();
    if (/^(?:submit|button|reset|image|hidden|fieldset|output)$/.test(type)) continue;
    // A tick it needs without saying so gets one the second time round.
    if (type === 'checkbox') { if ((el.required || round) && !el.checked) el.click(); filled.add(el); continue; }
    if (type === 'radio') { filled.add(el); if (!groups.has(el.name)) { groups.add(el.name); if (![...form.elements].some(one => one.name === el.name && one.checked)) el.click(); } continue; }
    if (type === 'file') { filled.add(el); if (el.required) { const all = new DataTransfer(), picture = /image/.test(el.accept); all.items.add(new File(['x'], picture ? 'x.jpg' : 'x.txt', { type: picture ? 'image/jpeg' : 'text/plain' })); el.files = all.files; el.dispatchEvent(new Event('change', { bubbles: true })); } continue; }
    if (el.tagName === 'SELECT') { filled.add(el); if (!el.value) { const one = [...el.options].find(option => option.value && !option.disabled) || [...el.options].at(-1); if (one) set(el, one.value); } continue; }
    if (type === 'range' || type === 'color' || (el.value && filled.has(el))) continue;
    const words = `${el.name} ${el.id} ${el.autocomplete} ${el.placeholder}`;
    const value = type === 'email' || (type === 'text' && /e-?mail/i.test(words)) ? `${mark}@example.com` : type === 'tel' || /phone|mobile|\btel/i.test(words) ? '0255500142' : type === 'number' ? String(Math.max(Number(el.min) || 1, 1)) : type === 'date' ? day.slice(0, 10) : type === 'time' ? '10:00' : type === 'datetime-local' ? `${day.slice(0, 10)}T10:00` : type === 'month' ? day.slice(0, 7) : type === 'url' ? `https://example.com/${mark}` : /post-?code|zip/i.test(words) ? '2300' : type === 'password' ? `${mark}-A1` : el.tagName === 'TEXTAREA' ? letter : `${mark} is trying this form`;
    set(el, el.maxLength > 0 ? value.slice(0, el.maxLength) : value); filled.add(el);
  }
  if (!filled.size && !empty) return { problem: "none of its boxes can be seen" }; if (only) return {};
  const buttons = [...form.querySelectorAll('button, input[type="submit"], input[type="image"], input[type="button"]'), ...document.querySelectorAll(`button[form="${CSS.escape(form.id || '-')}"]`)].filter(el => !el.disabled && seen(el) && el.type !== 'reset' && !/^\s*(?:back|previous|cancel|close|remove|clear|add\b.*|×|x|<|←)\s*$/i.test(el.innerText || el.value || ''));
  const button = buttons.filter(el => el.type === 'submit' || el.type === 'image').at(-1) || buttons.filter(el => /next|continue|send|submit|book|ask|request|enquir/i.test(el.innerText || el.value)).at(-1) || buttons.at(-1);
  // The browser says so when it won't send because of an answer.
  window.__palateRefused = false; form.addEventListener('invalid', () => { window.__palateRefused = true; }, { capture: true, once: true });
  window.__palateBefore = [...form.elements].filter(seen);
  // With no button, pressing return sends a form only when there's one box to press it in.
  const off = !button && form.querySelector('button:not([type="button"]):not([type="reset"]), input[type="submit"], input[type="image"]'), boxes = [...form.elements].filter(el => el.tagName === 'INPUT' && /^(?:text|search|url|tel|email|password|date|month|week|time|datetime-local|number)$/.test(el.type));
  // It's pressed from outside the page, with the pointer.
  window.__palateButton = button || null; if (button) { /* next */ } else if (off || boxes.length !== 1) return { problem: "it has no button that can be pressed" }; else { window.__palate.pressed = true; form.requestSubmit(); }
  return {};
}
/**
 * In the page, after it was pressed: what became of the form.
 *   note      a line that was there all along, beside it and still there to be read, says this form isn't connected
 *   cleared   its boxes are empty, or it has gone: how a form acts when it has worked
 */
function afterwards(index) {
  const form = document.querySelectorAll('form')[index], seen = el => (!el.checkVisibility || el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) && el.getBoundingClientRect().width > 2;
  const holding = (root, test) => [root, ...root.querySelectorAll('*')].filter(el => !/^(?:SCRIPT|STYLE|TEMPLATE|NOSCRIPT)$/.test(el.tagName) && test(el.innerText || '') && ![...el.children].some(child => test(child.innerText || '')));
  let note = false; if (form) {
    let beside = form; while (beside.parentElement && beside.parentElement !== document.documentElement && beside.parentElement.querySelectorAll('form').length === 1) beside = beside.parentElement;
    note = holding(beside, text => /\bthis form\b[^.!?;]{0,20}(?:n['’]t|\bnot)(?: yet)? connected\b/i.test(text)).some(el => window.__palate?.clear(el));
  }
  const boxes = form ? [...form.elements].filter(el => seen(el) && !/^(?:submit|button|reset|image|hidden|fieldset|output)$/.test(el.type || '')) : [], before = (window.__palateBefore || []).filter(el => !/^(?:submit|button|reset|image|hidden|fieldset|output)$/.test(el.type || ''));
  const wrote = before.filter(el => /^(?:text|email|tel|textarea|url)$/.test(el.type));
  return {
    note, away: document.documentElement.hasAttribute('data-stand-in'), person: Boolean(document.querySelector('[data-sitekey], .g-recaptcha, .h-captcha, .cf-turnstile, iframe[src*="captcha"], iframe[src*="turnstile"]')),
    asking: window.__palateRefused || Boolean(form?.querySelector('[aria-invalid="true"]')), more: boxes.some(el => !before.includes(el)), // the next step of several
    cleared: !form || !boxes.length || (wrote.length > 0 && wrote.every(el => !el.value)),
  };
}

const takenBy = site => (address, method) => Boolean(answers(site, address, method));
const SLOW = 7000;
/** Fills it in and waits, because some count from when the page opened and some from the first box. With the wait before it, that's ten seconds. */
const slowly = async (tab, index) => { await tab.run(fillAndPress, index, MARK, LETTER, 0, false, true).catch(() => {}); await wait(SLOW); };
const STEPS = 8, LATE = 20_000, STOOD = 1200; // presses, over a form of several steps or one that wants a second go, and the longest a late answer is waited for, and how long a note has to stand to be read
/** Presses one form against a stand-in of its own, and says what happened: { problem } or { to, landed, first, said, left, pictures, broke, state, late, posts }. `posts` is what was sent, and only when the first press sent it: a form with more steps, or a page still busy at the end, can't be told from here. `said` is every line that showed once it was pressed and wasn't there before, however briefly, and `left` is what they were left with (told.mjs). */
async function watch(browser, site, page, index, nobody, given, { words = true, refuse = false, hands = true, hold = 0, ahead = 0, slow = false } = {}) {
  // Once it's been given up on it has to stop, not carry on asking a browser that has gone.
  const stand = await standIn(site.root, { refuse, takes: takenBy(site) }), tab = await browser.newPage({ width: 1280, height: 900, proxy: stand.proxy }), opened = Date.now(), still = () => { if (given.up) throw new Error('given up'); };
  const known = new Map(), said = new Set(), mail = [], flying = new Set(); let pressed = false, straight = false, over = false, now = [], last = { lines: [], aloud: false }, pictures = 0, pictured = 0, broke = false;
  const heard = ({ lines, aloud, left, pictures: many, broke: fell }) => {
    if (left) mail.push({ url: left, method: 'GET', dest: 'document', said: decodeURIComponent(left) }); if (fell && pressed) broke = true; if (aloud && pressed) { const line = aloud.replace(/\s+/g, ' ').trim(); said.add(line); last = { lines: [line], aloud: true }; } if (!lines) return;
    const count = new Map(); for (const line of lines) count.set(line, (count.get(line) || 0) + 1);
    if (!pressed) { for (const [line, times] of count) known.set(line, Math.max(times, known.get(line) || 0)); pictures = Math.max(pictures, many); return; }
    now = [...count].filter(([line, times]) => times > (known.get(line) || 0)).map(([line]) => line); for (const line of now) said.add(line); if (now.some(line => !goingOn(line))) { if (now.join() !== last.lines.join()) note({ lines: now, aloud: false }); } pictured = Math.max(pictured, many - pictures);
  };
  // A note that says it didn't go is looked at for as long as it's there. Most fade or slide in, and go by themselves,
  // so how long it stood is counted from when somebody could read it.
  const note = async one => {
    last = one; const refusals = one.lines.filter(saysUnsent);
    while (refusals.length && last === one && !over && !one.until) { const plain = await tab.run(wanted => window.__palate?.legible(wanted) || [], refusals).catch(() => []); if (plain.length === refusals.length) one.since ??= Date.now(); else if (one.since) one.until = Date.now(); await wait(150); }
  };
  // A file it looks for and doesn't find says nothing about the form, and neither does a picture from somewhere else.
  const left = () => [...stand.got, ...mail].filter(item => !counts(item.url) && (carries(item.said) || (item.method !== 'GET' ? true : item.dest === 'empty' && !(item.own && /\.\w{2,5}$/.test(item.url)))));
  const outcome = () => {
    still(); const seen = left(), carried = seen.filter(item => carries(item.said));
    // Handed to a finished page, with nothing there to take it: it left the form and nobody has it.
    // The one with the message in it is the one that matters. A mailing list may be told the email address as well.
    const could = carried.filter(item => !(item.own && item.page && (item.method === 'GET' || nobody))), most = Math.max(...could.map(item => weighs(item.said))), those = could.filter(item => weighs(item.said) === most), [real] = those;
    // How it was sent settles whether the page could ever hear what came of it, whatever it says. Only an ordinary request can.
    const ways = new Set(those.map(item => (/^(?:cors|same-origin)$/.test(item.mode) ? 'hears' : /^i?frame$/.test(item.dest) || (item.mode === 'no-cors' && item.dest === 'empty') ? 'deaf' : 'other'))), hears = ways.size === 1 ? [...ways][0] : 'other';
    if (real) given.sent = real.url.split('?')[0]; return { posts: straight ? carried : [], ...(real && { hears, to: real.url.split('?')[0], full: untyped(real.full || real.url), ...(real.method === 'GET' && real.dest === 'document' && !real.own && { opens: true }) }), ...(!real && carried.length && { landed: 'what was typed went to a finished page, which can\'t take it' }), ...(!carried.length && seen.length && { first: true }) };
  };
  const claimed = () => [...said].some(saysSent), look = () => tab.run(afterwards, index).catch(error => { if (gone(error)) throw error; return null; });
  try {
    tab.on('Runtime.bindingCalled', ({ name, payload }) => { if (name === HEAR) try { heard(JSON.parse(payload)); } catch { /* not ours */ } });
    // An address for another program, such as whatsapp: or mailto:, never becomes a request.
    tab.on('Page.frameRequestedNavigation', ({ url }) => { if (!/^(?:https?|javascript|blob|data|about):/i.test(url)) heard({ left: url }); });
    // What the page has asked for and hasn't been answered yet. One whose answer nobody reads never counts as finished, so it goes by the answer. However slow the computer is, a refusal has to have been heard before what the form does about it is judged.
    tab.on('Network.requestWillBeSent', ({ requestId }) => flying.add(requestId)); for (const end of ['Network.responseReceived', 'Network.loadingFailed']) tab.on(end, ({ requestId }) => flying.delete(requestId));
    await tab.call('Runtime.addBinding', { name: HEAR }); await tab.call('Page.addScriptToEvaluateOnNewDocument', { source: reader(ahead) });
    await tab.goto(stand.origin + page.address); await wait(3200); // some forms ignore anything filled in faster than a person could
    stand.got.length = 0; let state = {}, again = 0; // what the page asked for while it opened says nothing about the form
    for (let round = 0; round < STEPS; round++) {
      still(); if (slow && !round) await slowly(tab, index);
      const filled = await tab.run(fillAndPress, index, MARK, LETTER, round).catch(error => { if (gone(error) || /did not answer/.test(error.message)) throw error; return {}; }); // sending can take the page away
      if (filled.problem) return { problem: filled.problem };
      if (!pressed) { await tab.run(() => { window.__palate.now(); window.__palate.pressed = true; }).catch(() => {}); pressed = true; }
      if (!hands) { await wait(hold); return { said: [...said] }; }
      const blocked = await press(tab); if (blocked) return { problem: blocked };
      for (let i = 0; i < 10 && !(outcome().to && (!words || i > 6)); i++) {
        // The browser posted it and moved on. From there whoever it went to does the talking, so there's nothing more to read.
        if (words && i % 2 && outcome().to && (await look())?.away) return { ...outcome(), said: [...said], state: { away: true } }; await wait(200);
      }
      const out = outcome(); if (out.to) { if (!round) { straight = true; if (refuse === 'untimed') { for (let i = 0; i < 40 && flying.size; i++) await wait(250); continue; } } break; } state = await look() || state;
      // The next step has words of its own. They aren't an answer.
      if (state.more && !state.cleared && !out.landed && !claimed()) { for (const line of now) known.set(line, 99); said.clear(); now = []; last = { lines: [], aloud: false }; continue; }
      if (out.landed || claimed() || [...now, ...(last.aloud ? last.lines : [])].some(saysUnsent) || state.note || (state.cleared && !state.asking)) break;
      // Nothing yet. Once more with every box ticked, and slowly enough for a form that waits to see whether it's a person.
      if (again++) break; await wait(Math.max(0, 7000 - (Date.now() - opened)));
    }
    // An answer can come late, or in pieces. Waited for while anything the press set going has still to happen.
    let quiet = 0, late = false; for (const end = Date.now() + (words ? LATE : 3000); words || !outcome().to;) { still(); const due = await tab.run(() => window.__palate?.waiting() ?? 300).catch(error => { if (gone(error)) throw error; return 300; }) || (refuse === 'untimed' && flying.size ? 300 : 0); quiet = due ? 0 : quiet + 1; if (quiet > 5) break; if (Date.now() > end) { late = due > 0; break; } await wait(due ? Math.min(250, due + 50) : 250); }
    await tab.run(() => window.__palate?.now()).catch(() => {}); state = await look() || state; const legible = await tab.run(wanted => window.__palate?.legible(wanted) || [], now).catch(() => []); return { ...outcome(), ...(late && { posts: [] }), said: [...said], left: leftWith({ said: [...said], now, last: { ...last, stood: Boolean(last.since) && (last.until || Date.now()) - last.since > STOOD }, legible }), pictures: pictured, broke, state, late, took: Date.now() - opened - 3200 };
  } finally { over = true; await tab.close(); stand.close(); }
}
/** Words from a page, for somebody to read: every one of them, because an answer covers what was read out. What the check itself typed is left out. */
const quoted = lines => { const text = lines.map(line => line.replace(new RegExp(`${MARK}(?: is trying this form(?:, and this is its message)?|@example\\.com|-A1)?`, 'gi'), '[what they typed]')).join(' / '); return `"${text}"`; };
const read = lines => `${quoted(lines)}${foreign(lines) ? ' [say here what that means in English]' : ''}`;
const AHEAD = 87_193_000; // a day and thirteen minutes
/** What an answer to a question is about: its words exactly, but for numbers that change by themselves. Pressed once more to see which do. */
const about = async (kind, lines, again, pick = seen => seen.left?.lines) => JSON.stringify([kind, lines.some(line => /\d/.test(line)) ? settled(lines, pick(await again({ ahead: AHEAD })) || []) : lines]);
/**
 * It sends. Pressed again, with its message turned away, does the visitor hear about it? { untrue } when they're plainly
 * told it went and the page could have known better. { ask } unless the page plainly says it didn't go, with `check`
 * when only a real message settles it, or nothing.
 */
async function twice(yes, again) {
  // Whoever it was handed to speaks for themselves.
  if (yes.state.away) return {}; const told = yes.left.lines, words = told.length ? `, and people read ${read(told)}` : '';
  // A message sent like this can arrive perfectly well. The page is never told, so it can't be blamed for not knowing.
  if (yes.hears === 'deaf') return { ask: `the page can't know whether a message arrived, because of the way it sends it${words}`, check: true, key: await about('deaf', told, again) };
  const refused = more => again({ ...more, refuse: true }), no = await refused(); if (no.problem || no.state.away) return {}; const { says, lines } = no.left;
  // It went, and the page is just as it was: no words, no picture, and the boxes still full. Emptying them says it worked.
  const still = !told.length && !yes.pictures && !yes.state.cleared && !yes.late, mute = async () => (still ? { ask: 'when a message is sent, nothing on the page changes or says so', close: "People would send it again, or think it's broken. Shall I make it say so?", key: await about('silent', [], again) } : {});
  // A line that was there when the message went can't be saying that it didn't, whatever its words are.
  const before = new Set(yes.said.map(plainly)), owns = seen => seen.left.says === 'unsent' && seen.left.refusals.some(line => !before.has(plainly(line)));
  if (says === 'sent' && yes.hears !== 'hears') return { ask: `people read ${read(lines)}, and I couldn't tell whether the page can know that a message was turned away`, check: true, key: await about('unsure', lines, refused) };
  if (says === 'sent') return { untrue: `it says ${quoted([no.said.find(saysSent) || lines[0]])}, even when the message is turned away` };
  if (owns(no)) {
    // This service can say OK when a message has failed. Does the form read further than that?
    const service = yes.hears === 'hears' && quiet(yes.full); if (!service) return mute(); const quietly = more => again({ ...more, refuse: 'quietly' }), last = await quietly(); if (last.problem || last.state.away || owns(last)) return mute();
    const { left } = last; return { ask: `messages go through ${service.name}. It can say OK when a message has failed, and your form would still say ${left.says === 'sent' ? 'it was sent' : left.lines.length ? read(left.lines) : 'nothing'}`, close: 'Shall I make it check?', key: await about('quiet', left.lines, quietly) };
  }
  // Something on the page may change by itself, such as a clock or a line of praise. Left alone as long, what does it say?
  const alone = lines.length ? new Set((await again({ hands: false, hold: Math.min(yes.took, 12_000) })).said?.map(plainly)) : null, said = lines.filter(line => !alone.has(plainly(line)));
  return { ask: said.length ? `when a message is turned away, people read ${read(said)}` : `when a message is ${still ? 'sent, and when one is ' : ''}turned away${no.state.cleared ? ' the form empties or goes, and' : ','} nothing on the page says so`, ...(!said.length && { close: still ? "People couldn't tell whether it went. Shall I make it say so?" : 'People would think it went. Shall I make it say so?' }), key: await about('refused', said, refused) };
}
const PLACES = [[/^(?:https?:\/\/(?:wa\.me|(?:api|web|chat)\.whatsapp\.com)\b|whatsapp:)/i, 'WhatsApp'], [/^https?:\/\/(?:m\.me|(?:www\.)?messenger\.com)\b/i, 'Messenger'], [/^(?:https?:\/\/t\.me\b|tg:)/i, 'Telegram'], [/^mailto:/i, 'their own email'], [/^sms:/i, 'their own messages'], [/^tel:/i, 'their phone']];
/** It hands the visitor on, with what they wrote. That isn't dead, and it isn't sent either: the last press is theirs. */
async function opening({ to, said }, again) {
  const place = PLACES.find(([test]) => test.test(to))?.[1], where = place || URL.parse(to)?.host || to, claim = said.find(saysSent), left = said.filter(line => !goingOn(line));
  return claim ? { untrue: `it says ${quoted([claim])}, and all it has done is open ${where}` } : { opens: `${place ? `opens ${place}` : `takes people to ${where}`}, with what they wrote. It reaches you only once they send it from there${left.length ? `. On your page they read ${read(left)}` : ''}`, key: await about('opens', left, again, seen => seen.said) };
}
/** What pressing a form came to: { to } when it sends, with { opens } when it only takes them somewhere they can, { untrue } or { ask } about what it tells people, { dead } when it can't be right, or { why } with, when somebody has to read it, the question in `ask`. */
async function attempt(browser, site, page, index, nobody, given, { words = true } = {}) {
  // A form can be pressed several times, and that takes a while. A page that never lets go is known from any one of them.
  let slow = false; const again = more => within(ONCE, () => watch(browser, site, page, index, nobody, given, { ...more, slow }), () => { given.up = true; throw Object.assign(new Error(TOO_LONG), { code: 'STUCK' }); }), outside = scripts(page).some(item => /^(?:https?:)?\/\//i.test(item.attrs.src || '') && !counts(item.attrs.src));
  let seen = await again({ words });
  // A trap for robots can drop a message that came too fast and still say it went, or empty the boxes, so that a robot learns
  // nothing. Before a form is judged by that, it's pressed again as slowly as a person would. One that sends then is fine.
  if (!seen.problem && !seen.to && !seen.first && !seen.landed && !seen.state.note && seen.left.says !== 'unsent' && (seen.state.cleared || seen.pictures > 0 || seen.said.some(line => !goingOn(line)))) { slow = true; const later = await again({ words }); if (later.to) seen = later; else slow = false; }
  if (seen.problem) return { why: seen.problem }; if (seen.opens) return { to: seen.to, full: seen.full, ...(words && await opening(seen, again)) }; if (seen.to) {
    // Pressed again, and once more after it's turned away, as somebody would. A sender that then lets the browser send it, or says how long it took, gets there.
    // Both presses have to leave a message, or it can't be told.
    const next = words && turnedAway(site, seen.posts) && (await again({ refuse: 'untimed' })).posts, turned = Boolean(next) && next.length > seen.posts.length && turnedAway(site, next); return { to: seen.to, full: seen.full, slow, ...(turned && { turned }), ...(words && await twice(seen, again)) };
  }
  const { said, state, landed } = seen, answer = said.filter(line => !goingOn(line));
  // Nothing reached anybody. What was the visitor left believing? A claim that it went is never excused by what's said beside it.
  if (seen.left.says === 'sent' && (landed || !outside)) return { dead: 'it tells people their message went, and it didn\'t' };
  if (seen.left.says === 'unsent') return { why: seen.left.why, honest: true };
  if (seen.first && !answer.length) return { why: 'it asks for something else first, such as a check that a person is there' };
  // Emptying the boxes without a word is how a form acts when it has worked, so an old line beside it doesn't cover that.
  if (state.note && !answer.length && !state.cleared && !seen.pictures) return { why: "it says it isn't connected yet", honest: true };
  if (answer.length || seen.pictures > 0 || seen.late) {
    const told = answer.length ? `people read ${read(answer)}` : seen.pictures > 0 ? 'people see a new picture, with nothing that says what it means' : 'the page was still busy twenty seconds later', why = seen.first ? 'it asks for something else first, such as a check that a person is there' : state.person || state.asking ? 'it asks for something only a person can answer' : outside ? "it leans on another company's script, which isn't loaded here" : '';
    return { why: why ? `${why}, and ${told}` : `nothing was sent when I pressed its button, and ${told}`, ...(!why && { ask: `nothing is sent when its button is pressed, and ${told}`, key: await about(answer.length ? 'nothing' : told, answer, again, seen => seen.said) }) };
  }
  if (landed) return { dead: landed };
  if (state.cleared && !state.asking && !outside) return { dead: 'it was filled in and sent, it acted as if that had worked, and nothing left the page' };
  if (seen.broke && !outside) return { dead: 'its script breaks when the button is pressed' };
  return { why: state.person || state.asking ? 'it asks for something only a person can answer' : outside ? "it leans on another company's script, which isn't loaded here" : 'I pressed its button and nothing happened that I could see' };
}

/**
 * On a phone, pressed with its button in the middle of the screen: do the words saying it didn't go come up where nobody
 * can see them, and stay there? `refuse` turns its message away. Without it, nothing is filled in. Anything new to read on
 * the screen, or a box that wants another look, is an answer, so it's only yes when there's nothing at all. Null when it
 * couldn't be tried, which is never the same as no. `slow` is for one that drops a message sent too fast.
 */
async function outOfSight(browser, site, page, index, refuse, slow) {
  const stand = await standIn(site.root, { refuse, takes: takenBy(site) }); let tab;
  try {
    tab = await browser.newPage({ width: 390, height: 844, proxy: stand.proxy }); await tab.call('Page.addScriptToEvaluateOnNewDocument', { source: reader() }); await tab.goto(stand.origin + page.address); await wait(refuse ? 3200 : 1500); if (refuse && slow) await slowly(tab, index);
    // One that isn't there on a phone has nothing to show anybody.
    if ((await tab.run(fillAndPress, index, MARK, LETTER, 0, !refuse)).problem) return (await tab.run(n => [...(document.querySelectorAll('form')[n]?.elements || [])].some(el => { const box = el.getBoundingClientRect(); return box.width > 2 && box.height > 2 && (!el.checkVisibility || el.checkVisibility({ opacityProperty: true, visibilityProperty: true })); }), index)) ? null : false;
    // Whatever appears as the page moves to the button has done so before the lines are counted.
    await tab.run(() => window.__palateButton?.scrollIntoView({ block: 'center', behavior: 'instant' })); await wait(700);
    const tally = lines => { const count = new Map(); return lines.map(one => { count.set(one.line, (count.get(one.line) || 0) + 1); return { ...one, nth: count.get(one.line) }; }); }, before = new Map(tally(await tab.run(() => window.__palate.placed())).map(({ line, nth }) => [line, nth]));
    stand.got.length = 0; if (await press(tab)) return null;
    let busy = true; for (let turn = 0, away = 0; turn < 24; turn++) {
      await wait(250); if (!refuse && stand.got.some(item => item.method !== 'GET' && !counts(item.url))) return false; // it went, empty or not
      const now = await tab.run(() => { const at = el => { const box = el.getBoundingClientRect(); return box.height > 0 && box.bottom > 0 && box.top < innerHeight; }; return { away: document.documentElement.hasAttribute('data-stand-in'), lines: window.__palate?.placed() || [], held: [document.activeElement, ...document.querySelectorAll('[aria-invalid="true"]')].some(el => el?.matches('input, textarea, select') && at(el)) }; }).catch(error => { if (gone(error) || /did not answer/.test(error.message)) throw error; return null; }); busy = !now; if (busy) continue; // the page is on its way somewhere else
      const { lines, held, away: left } = now, all = tally(lines).filter(({ line, nth }) => nth > (before.get(line) || 0)), fresh = all.filter(({ line }) => !goingOn(line)); busy = all.length > fresh.length; if (left || (!refuse && held) || fresh.some(one => one.on)) return false;
      away = fresh.some(one => (refuse ? saysUnsent(one.line) : one.near)) ? away + 1 : 0; if (away === 10) return true; // two and a half seconds, so a page that glides there has arrived
    }
    return busy ? null : false; // still sending, or still on its way, is no answer
  } finally { await tab?.close().catch(() => {}); stand.close(); }
}

const ONCE = 40_000, EACH = 90_000, ALL = 240_000, GLANCE = 15_000, TOO_LONG = 'it took too long to answer';
/**
 * What the site's forms do: `dead` [[page, why]] is certain, `unproven` [[page, why, ask, id]] couldn't be told, with `ask` when
 * it's what the page says that somebody has to judge. `untrue` [[page, why]] sends, and tells people the same when it
 * didn't, `asks` [[page, ask, check, id, close]] sends and needs its words read, or a real message sent to check, `opens` [[page, where, id]] hands people on to
 * somewhere they have to press send themselves, and
 * `untried` [[page, name, why]] nobody pressed. With `phone`, each one that sends is tried on a phone too, once all of them have been pressed, and
 * `unseen` [[page, name, id]] is each of those that couldn't be.
 * `until` is when whoever asked has to have an answer. What there wasn't time for is named, and what was found by then still counts.
 * `id` names a question, so the owner's answer can be kept (`answered` in enquiries.mjs).
 * `sent` [{ page, form, to }] is where each of the others sends. Whether anybody is there is enquiries.mjs's question.
 */
export async function tryForms(site, { browse = true, limit = EACH, all = ALL, until = Infinity, phone = true } = {}) {
  const dead = [], unproven = [], sent = [], untrue = [], asks = [], opens = [], untried = [], unseen = [], trials = new Map(); let silent = false;
  for (const page of site.pages.filter(one => !one.lost)) for (const form of written(page)) {
    // One form in a footer is the same form on every page: the same boxes and words, and the same scripts that could have to do with it. Anything else is pressed.
    const like = JSON.stringify([[form, ...walk(form)].map(item => [item.tag, item.attrs]), words(form), scripts(page).filter(item => !counts(item.attrs.src || '')).map(item => { const code = item.attrs.src && !/^(?:https?:)?\/\//.test(item.attrs.src) ? site.text(item.attrs.src.split(/[?#]/)[0]) : item.attrs.src ? null : item.raw || ''; return code === null || code === undefined ? item.attrs.src : touches(form, code) ? code : null; }).filter(Boolean)]), read = reading(site, page, form);
    if (read.dead && !(browse && findBrowser() && mayOwnUp(page))) dead.push([page, '']); else if (read.dead) trials.set(`${like} ${page.address}`, { like, page, form, index: page.of('form').indexOf(form), nobody: true, dead: true }); else if (read.to && !trials.has(like)) { trials.set(like, null); sent.push({ page, form, to: read.to }); } else if (read.try) { const one = { like, page, form, index: page.of('form').indexOf(form), nobody: read.nobody, address: read.address }; if (trials.get(like)) trials.get(like).others.push(one); else if (!trials.has(like)) trials.set(like, { ...one, others: [] }); }
  }
  const list = [...trials.values()].filter(Boolean).sort((a, b) => likely(a) - likely(b));
  // Untried, a form with a real address of its own is taken to go there, and one with nowhere to send is still dead. Each one nobody pressed is named.
  const cannot = (some, why) => { for (const { page, form, address, dead: certain } of some) if (certain) dead.push([page, '']); else { if (address) sent.push({ page, form, to: address }); untried.push([page, called(form), why]); } };
  // An answer covers what was read out and nothing else: these words, on this page, from a form that goes to this address. When in doubt it's a new question.
  const known = (one, result) => createHash('sha256').update(JSON.stringify([one.page.address, result.full || one.form.attrs.action || '', result.key])).digest('hex').slice(0, 12);
  const found = { dead, unproven, sent, untrue, asks, opens, untried, unseen }; if (!list.length || !browse) return found;
  if (!findBrowser()) { cannot(list, 'there is no Chrome, Edge or Brave on this computer to try it in'); return found; }
  let browser = null; const began = Date.now(), whole = Math.min(all, until - began), waiting = [...list], sends = [];
  try {
    while (waiting.length) {
      const time = Math.min(limit, whole - (Date.now() - began)); if (time < 5000) { cannot(waiting, TOO_LONG); break; }
      browser ||= await startBrowser(Math.min(20_000, time), { sealed: true }); const mine = browser, one = waiting.shift();
      // A page that never lets go takes its browser with it. The next form gets a new one.
      const given = { up: false }, tooLong = async () => { given.up = true; if (browser === mine) browser = null; await mine.close(); if (given.sent) unproven.push([one.page, TOO_LONG]); return given.sent ? { to: given.sent } : { why: TOO_LONG }; }; // it sends, whatever else there wasn't time to see
      const result = await within(time, () => attempt(mine, site, one.page, one.index, one.nobody, given).catch(error => { if (error.code === 'STUCK') return tooLong(); if (gone(error)) { if (browser === mine) browser = null; mine.close(); return { why: SILENT }; } return { why: /did not answer/.test(error.message) ? TOO_LONG : `it couldn't be tried: ${error.message}` }; }), tooLong);
      if (result.to) { sent.push({ page: one.page, form: one.form, to: result.to, ...(result.turned && { turned: true }) }); if (result.untrue) untrue.push([one.page, result.untrue]); if (result.ask) asks.push([one.page, result.ask, result.check, known(one, result), result.close]); if (result.opens) opens.push([one.page, result.opens, known(one, result)]); else if (result.full) sends.push([one, result]); } else if (result.dead || (one.dead && !result.honest)) dead.push([one.page, result.dead || '']); else unproven.push([one.page, result.why, result.ask, result.ask && known(one, result)]);
      // It owned up on this page. That says nothing about the same form on another.
      if (result.honest) waiting.push(...(one.others || []));
    }
    // Last, and only in the time that's left, so it never costs another form its turn. One there was no time for is named.
    let blind = false; for (const [one, result] of phone ? sends : []) {
      const lost = []; let tried = true; for (const [refuse, when] of [[false, "something's missed out"], [true, 'a message is turned away']]) {
        const time = GLANCE + (refuse && result.slow ? SLOW : 0); if (blind || whole - (Date.now() - began) < time + 5000) { tried = false; break; } try { browser ||= await startBrowser(Math.min(20_000, time), { sealed: true }); } catch { blind = true; tried = false; break; } // every form has been pressed by now, so this is no reason to doubt them
        const mine = browser, drop = () => { if (browser === mine) browser = null; mine.close(); return null; }, hidden = await within(time, () => outOfSight(mine, site, one.page, one.index, refuse, result.slow).catch(error => (gone(error) ? drop() : null)), drop); if (hidden === null) tried = false; else if (hidden) lost.push(when);
      }
      if (!tried) unseen.push([one.page, called(one.form), known(one, { ...result, key: JSON.stringify(['not tried on a phone', one.like]) })]);
      if (lost.length) asks.push([one.page, `on a phone, when ${lost.join(' or ')}, the words saying so come up off the screen`, false, known(one, { ...result, key: JSON.stringify(['out of sight', lost]) }), 'People would think nothing happened. Shall I bring them into view?']);
    }
  } catch (error) { silent = error.code === 'SILENT'; cannot(waiting, silent ? SILENT : `it couldn't be tried: ${error.message}`); } finally { await browser?.close(); }
  return { ...found, silent };
}

/** Presses each of these forms once, as a visitor would, against a stand-in: { came: [{ item, to } or { item, why }], silent }. For a form that sent before, and has changed since. A few at a time, so a form on every page doesn't take all day. A browser that never answers gets 28 seconds in all. */
export async function pressForms(site, items, limit = 60_000) {
  const came = [], waiting = [...items], began = Date.now(), spent = () => Date.now() - began; let browser, silent = false; if (!items.length || limit < 8000 || !findBrowser()) return { came, silent };
  try {
    browser = await startBrowser(undefined, { sealed: true });
    await Promise.all(Array.from({ length: Math.min(4, items.length) }, async () => {
      while (waiting.length && !silent && limit - spent() > 8000) {
        const item = waiting.shift(), given = { up: false };
        const result = await within(Math.min(30_000, limit - spent(), came.length ? 30_000 : Math.max(28_000 - spent(), 1000)), () => attempt(browser, site, item.page, item.page.of('form').indexOf(item.form), false, given, { words: false }).catch(error => { if (!gone(error) && !/did not answer/.test(error.message)) return { why: error.message }; silent = true; return null; }), async () => { given.up = true; silent = true; return null; });
        if (result) came.push({ item, ...result });
      }
    }));
  } catch (error) { silent = error.code === 'SILENT'; } finally { browser?.close(); }
  return { came, silent };
}
