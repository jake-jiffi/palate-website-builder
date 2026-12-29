// Whether people who see, hear or point differently can use a page: every published WCAG 2.2 A and AA rule
// that axe-core can test, with the page as it opens, with its menu open, and with its form's mistakes
// showing. axe-core is in axe.min.js beside this, as it was published. It's only ever put into a page in
// the check's own browser. Finding nothing means a tool found nothing, and is never said any other way.
import fs from 'node:fs';
import { decode } from '../motion/pixels.mjs';
import { knowChoices } from '../motion/quiet.mjs';
import { settled } from '../motion/rest.mjs';
import { faintLettering } from './lettering.mjs';

const AXE = new URL('./axe.min.js', import.meta.url), LEVELS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];
const MENU = 'the menu open', MISTAKES = "the form's mistakes showing", LARGE = 24;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let source = null;

// These run inside the page.
/** Everything the tool finds, and the words it couldn't judge, each marked so it can be measured. */
async function ask(levels, large, known) {
  const { violations, incomplete } = await window.axe.run({ exclude: [['astro-dev-toolbar']] }, { runOnly: { type: 'tag', values: levels }, resultTypes: ['violations', 'incomplete'], iframes: false });
  const words = el => (el?.innerText || el?.textContent || el?.getAttribute?.('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 50), one = target => { try { return typeof target?.[0] === 'string' ? document.querySelector(target[0]) : null; } catch { return null; } };
  const faults = violations.flatMap(({ id, help, nodes }) => nodes.map(node => { const el = one(node.target), data = node.any[0]?.data; return { rule: id, help, words: words(el), html: node.html.slice(0, 160), why: (node.failureSummary || '').split('\n').slice(1).map(line => line.trim()).filter(Boolean).slice(0, 2).join(' '), ...(id === 'color-contrast' && { ratio: data?.contrastRatio, least: parseFloat(data?.expectedContrastRatio) }) }; }));
  const unsure = new Set(incomplete.filter(item => item.id === 'color-contrast').flatMap(item => item.nodes).map(node => one(node.target)).filter(Boolean));
  // Words the styles add aren't in the page, so it never looks at them.
  for (const el of document.querySelectorAll('body *')) for (const part of ['::before', '::after']) { const style = getComputedStyle(el, part), said = /^"(.*)"$/.exec(style.content)?.[1]; if (said && /\p{L}{2}/u.test(said) && parseFloat(style.fontSize) >= large && el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true })) { el.dataset.palateSaid = said.slice(0, 50); unsure.add(el); } }
  // Over a plain gradient there's no need for a picture: the words stand out from every colour in it, or they're measured.
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), solid = colour => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = '#000'; canvas.fillStyle = colour; canvas.fillRect(0, 0, 1, 1); const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data; if (a < 255) return null; const part = value => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4); return 0.2126 * part(r) + 0.7152 * part(g) + 0.0722 * part(b); };
  const clear = (el, style, least) => {
    el.scrollIntoView({ block: 'center', behavior: 'instant' }); const range = document.createRange(); range.selectNodeContents(el); const box = range.getBoundingClientRect(), ink = /text/.test(style.webkitBackgroundClip) ? null : solid(style.webkitTextFillColor); if (ink === null) return false;
    for (let up = el; up; up = up.parentElement) { const { opacity, filter, mixBlendMode } = getComputedStyle(up); if (Number(opacity) < 1 || filter !== 'none' || mixBlendMode !== 'normal') return false; }
    return [0.05, 0.5, 0.95].every(share => {
      const stack = document.elementsFromPoint(Math.min(innerWidth - 1, Math.max(0, box.left + box.width * share)), box.top + box.height / 2), from = stack.findIndex(hit => hit === el || el.contains(hit)); if (from < 0) return false;
      for (const hit of stack.slice(from)) {
        const { backgroundImage: picture, backgroundColor: flat } = getComputedStyle(hit); if (/^(?:img|video|canvas|iframe|object)$/i.test(hit.tagName) || hit instanceof SVGElement || /url\(|image/.test(picture)) return false;
        const colours = picture === 'none' ? [flat] : picture.match(/(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\([^()]*\)/g) || [], lights = colours.map(solid); if (picture === 'none' && /^(?:transparent|rgba\(0, 0, 0, 0\))$/.test(flat)) continue;
        return lights.length > 0 && lights.every(light => light !== null && (Math.max(light, ink) + 0.05) / (Math.min(light, ink) + 0.05) >= least * 1.05);
      }
      return false;
    });
  };
  const list = [];
  // Words that slide past for ever: whether the tool ever sees one depends on where it is just then. Each is caught while
  // it's on the screen, and one that doesn't plainly stand out there is named for somebody to look at.
  const slides = [...new Set(document.getAnimations().filter(({ effect }) => effect?.target && effect.getComputedTiming().iterations === Infinity && effect.getKeyframes().some(frame => ['transform', 'translate', 'left', 'marginLeft'].some(part => part in frame))).map(({ effect }) => effect.target))].flatMap(el => [el, ...el.querySelectorAll('*')]).filter(el => !(el instanceof SVGElement) && [...el.childNodes].some(node => node.nodeType === 3 && /\p{L}{2}/u.test(node.data)) && el.checkVisibility?.({ visibilityProperty: true })).slice(0, 12);
  for (const el of slides) {
    unsure.delete(el); const style = getComputedStyle(el), size = parseFloat(style.fontSize), least = size >= large || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5, text = words(el), html = el.outerHTML.slice(0, 160); if (known.includes(`${text}|${html}`) || faults.some(item => item.rule === 'color-contrast' && item.words === text)) continue;
    let plain = false; for (let turn = 0; turn < 24 && !plain; turn++) { const box = el.getBoundingClientRect(); if (Math.min(box.right, innerWidth) - Math.max(box.left, 0) > Math.min(box.width, innerWidth) * 0.5) { plain = clear(el, style, least); break; } await new Promise(resolve => setTimeout(resolve, 120)); }
    if (!plain) list.push({ words: text, html, size, least, slides: true });
  }
  for (const el of unsure) {
    const drawn = el instanceof SVGElement, said = el.dataset.palateSaid, style = getComputedStyle(el, said ? (/\p{L}/u.test(getComputedStyle(el, '::before').content) ? '::before' : '::after') : null), size = parseFloat(style.fontSize) * (drawn ? Math.abs(el.getScreenCTM?.()?.a ?? 1) : 1);
    if (drawn && size < large && el.closest('[aria-hidden="true"],[role="img"]')) continue; // the small print in a drawing is part of the drawing
    if (!el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true })) continue;
    const least = size >= large || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5, html = el.outerHTML.slice(0, 160), text = said || words(el); if (known.includes(`${text}|${html}`)) continue; // measured already, before the menu was opened
    if (!drawn && !said && clear(el, style, least)) continue;
    el.setAttribute('data-palate-ink', String(list.length)); list.push({ words: text, html, size, least });
  }
  return { faults, list };
}
/** Brings the nth marked words to the middle, and says where every marked one that's wholly on the screen is, line by line. */
function lines(first, wanted) {
  document.querySelector(`[data-palate-ink="${first}"]`)?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  return wanted.map(n => {
    const el = document.querySelector(`[data-palate-ink="${n}"]`); if (!el) return null; const range = document.createRange(); range.selectNodeContents(el);
    const own = [...el.childNodes].filter(node => node.nodeType === 3 && node.data.trim()).flatMap(node => { range.selectNodeContents(node); return [...range.getClientRects()]; }), all = (el instanceof SVGElement || !own.length ? [el.getBoundingClientRect()] : own).filter(box => box.width > 2 && box.height > 2);
    const seen = all.map(box => ({ left: Math.max(0, box.left), right: Math.min(innerWidth, box.right), top: box.top, bottom: box.bottom })).filter(box => box.right - box.left > 2 && box.bottom > 0 && box.top < innerHeight); return seen.length && (n === first || seen.every(box => box.top >= 0 && box.bottom <= innerHeight)) ? { n, seen: seen.map(box => ({ ...box, top: Math.max(0, box.top), bottom: Math.min(innerHeight, box.bottom) })) } : null;
  }).filter(Boolean);
}
/** Takes away the ink and nothing else: what's behind the words, and any shadow they cast, stays. */
function blot(list) {
  let rules = ''; const all = list.flatMap(n => ['', '::before', '::after', ' *'].map(part => `[data-palate-ink="${n}"]${part}`)).join();
  rules = `${all}{-webkit-text-fill-color:transparent !important;-webkit-text-stroke-color:transparent !important;text-decoration-color:transparent !important;transition:none !important}`;
  for (const n of list) { const el = document.querySelector(`[data-palate-ink="${n}"]`); if (el instanceof SVGElement) rules += `[data-palate-ink="${n}"],[data-palate-ink="${n}"] *{fill:transparent !important;stroke:transparent !important}`; else if (/text/.test(getComputedStyle(el).webkitBackgroundClip)) rules += `[data-palate-ink="${n}"]{background-image:none !important;background-color:transparent !important}`; }
  // Not a <style>: a page that only allows its own would ignore it, and every word would seem to have no ink.
  const lens = new CSSStyleSheet(); lens.replaceSync(rules); window.__palateBlot = [...document.adoptedStyleSheets]; document.adoptedStyleSheets = [...document.adoptedStyleSheets, lens];
}
const unblot = () => { document.adoptedStyleSheets = window.__palateBlot; }, unmark = () => document.querySelectorAll('[data-palate-ink]').forEach(el => { el.removeAttribute('data-palate-ink'); delete el.dataset.palateSaid; });
/** Whatever is on its way in is let finish. Something that turns forever isn't waited for. */
const settle = limit => Promise.race([new Promise(resolve => setTimeout(resolve, limit)), Promise.allSettled(document.getAnimations().filter(item => item.playState === 'running' && item.timeline instanceof DocumentTimeline && Number.isFinite(item.effect?.getComputedTiming().endTime)).map(item => item.finished))]).then(() => {});
/** Things that might open a menu, up by the page's name. */
const openers = () => { scrollTo({ top: 0, behavior: 'instant' }); window.__palateMenus = [...document.querySelectorAll('summary,[popovertarget],[commandfor],[aria-expanded="false"],[aria-controls],header button,nav button,header label[for]')].filter(el => { const box = el.getBoundingClientRect(); return !el.closest('a[href],form') && !window.__palateChoice?.(el) && box.width > 2 && box.height > 2 && box.top < innerHeight && box.bottom > 0 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && (el.closest('header,nav,[role="banner"]') || /menu|nav/i.test(`${el.textContent} ${el.getAttribute('aria-label')} ${el.className}`)); }).slice(0, 5); return window.__palateMenus.length; };
/** What can be seen now that couldn't be when `mark` was asked for, apart from the button itself: { links, words }. A menu over the whole screen hides as much as it shows. */
const fresh = mark => {
  const modal = document.querySelector('dialog:modal'), shown = el => { const box = el.getBoundingClientRect(); return box.width > 2 && box.height > 2 && box.right > 0 && box.left < innerWidth && box.bottom > 0 && box.top < innerHeight && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && (!modal || modal.contains(el)); };
  const links = [...document.querySelectorAll('a[href]')].filter(shown), walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), words = []; while (walk.nextNode()) { const el = walk.currentNode.parentElement; if (/[\p{L}\p{N}]{2}/u.test(walk.currentNode.data) && el && !el.closest('script,style,noscript,template') && shown(el)) words.push(el); }
  if (mark) window.__palateShown = new Set([...links, ...words]); const own = window.__palatePressed, late = el => !window.__palateShown.has(el) && !own?.contains(el); return { links: links.filter(late).length, words: words.filter(late).length };
};
const press = n => { const el = window.__palatePressed = window.__palateMenus?.[n]; if (el?.isConnected) el.click(); const name = el ? (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30) : ''; return { name, menu: Boolean(el) && /menu|\bnav/i.test(`${name} ${el.className} ${el.id}`) }; };
/** Whether there's a form here with something to press. */
const asks = () => [...document.querySelectorAll('form button,form input[type="submit"]')].some(el => el.type === 'submit' && el.checkVisibility());
/** Sends each form with a mistake in every box. It's kept on the page and never hears back, so what shows is the mistakes. */
function spoil() {
  const drop = () => new Promise(() => {}); window.fetch = drop; navigator.sendBeacon = () => true; XMLHttpRequest.prototype.send = () => {}; HTMLFormElement.prototype.submit = () => {}; window.open = () => null; for (const name of ['alert', 'confirm', 'prompt']) window[name] = () => null;
  addEventListener('submit', event => event.preventDefault()); let pressed = 0;
  for (const form of document.querySelectorAll('form')) {
    const seen = el => { const box = el.getBoundingClientRect(); return box.width > 2 && box.height > 2 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }); }, button = [...form.querySelectorAll('button,input[type="submit"]')].filter(el => el.type === 'submit' && !el.disabled && seen(el)).at(-1); if (!button) continue;
    const mail = form.querySelector('input[type="email"]'); if (mail && seen(mail)) { mail.value = 'not an address'; for (const kind of ['input', 'change', 'blur']) mail.dispatchEvent(new Event(kind, { bubbles: true })); }
    button.click(); pressed += 1;
  }
  return pressed;
}

const linear = value => { const part = value / 255; return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4; };
const light = (shot, at) => 0.2126 * linear(shot.data[at]) + 0.7152 * linear(shot.data[at + 1]) + 0.0722 * linear(shot.data[at + 2]);
/** How far these words stand out from what's behind them, a letter or so at a time. Null when there's no ink to be seen, and 'moving' when what's behind it won't hold still. */
function standsOut(withInk, again, without, boxes, size) {
  const parts = []; let moved = 0; for (const { left, right, top, bottom } of boxes) {
    const step = Math.max(12, size * 0.6); for (let from = left; from < right; from += step) {
      const all = []; for (let y = Math.floor(top); y < Math.min(withInk.height, bottom); y++) for (let x = Math.floor(from); x < Math.min(withInk.width, right, from + step); x++) {
        const at = (y * withInk.width + x) * withInk.channels, apart = (a, b) => Math.abs(a.data[at] - b.data[at]) + Math.abs(a.data[at + 1] - b.data[at + 1]) + Math.abs(a.data[at + 2] - b.data[at + 2]);
        if (apart(withInk, again) > 4) { moved += 1; continue; } if (apart(withInk, without) < 6) continue; // not ink
        const one = light(withInk, at), two = light(without, at); all.push((Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05));
      }
      if (all.length > 8) parts.push(all.sort((a, b) => a - b)[Math.floor(all.length * 0.85)]); // the edges of a letter are blurred, so its middle speaks for it
    }
  }
  return parts.length ? parts.sort((a, b) => a - b) : moved > 40 ? 'moving' : null;
}
/** The ones the tool couldn't judge. A word has to be clearly under for a third of its length: a pale corner of a photo isn't a fault. */
async function measure(page, list) {
  const faults = [], unread = list.filter(item => item.slides).map(item => item.words), left = new Set([...list.keys()].filter(n => !list[n].slides));
  for (let turn = 0; left.size && turn < 24; turn++) {
    const [first] = left, found = await page.run(lines, first, [...left]); await wait(120); left.delete(first);
    // Off the screen just now. Words that slide past are named, because nobody has judged them. Words kept out there aren't.
    if (!found.some(item => item.n === first)) { const at = () => page.run(n => { const box = document.querySelector(`[data-palate-ink="${n}"]`)?.getBoundingClientRect(); return box ? box.left + box.top : 0; }, first), was = await at(); await wait(300); if (Math.abs((await at()) - was) > 2) unread.push(list[first].words); } if (!found.length) continue;
    const now = found.map(item => item.n), shot = async () => decode(await page.shot()), before = await shot(), again = await shot(); await page.run(blot, now); const without = await shot(); await page.run(unblot);
    for (const { n, seen } of found) { left.delete(n); const { size, least, words, html } = list[n], parts = standsOut(before, again, without, seen, size); if (parts === 'moving') unread.push(words); if (!Array.isArray(parts)) continue; const third = parts[Math.floor((parts.length - 1) / 3)]; if (third < least * 0.95) faults.push({ rule: 'color-contrast', words, html, ratio: Math.round(third * 100) / 100, least }); }
  }
  await page.run(unmark); return { faults, left: [...unread, ...[...left].map(n => list[n].words)] };
}

/**
 * Everything wrong with an open page at this size: { faults: [{ rule, words, state, width, ... }], with: [the states it
 * was seen in], left, dud }. `press` opens the same page where nothing can get out (motion/quiet.mjs), and everything
 * pressed is pressed there. `opened` is shown each menu, once it has stopped moving, and told if it hadn't. `drawn` is
 * what has been found out about drawn words so far, on any page, and `faint` is the large ones here that are hard to read.
 */
export async function pageFaults(page, { width, press: sealed = null, opened = null, drawn }) {
  source ??= fs.readFileSync(AXE, 'utf8');
  let dud = ''; const all = [], states = [], left = new Set(), known = [];
  const check = async (page, state) => {
    if (!(await page.run(() => typeof window.axe?.run === 'function'))) { const { exceptionDetails } = await page.call('Runtime.evaluate', { expression: `${source};0` }); if (exceptionDetails) throw new Error('the accessibility tool did not start'); }
    let measured = []; const look = async () => { const { faults, list } = await page.run(ask, LEVELS, LARGE, known), more = await measure(page, list); measured = list; return { faults: [...faults, ...more.faults], left: more.left }; };
    let { faults, left: unread } = await look();
    // Words caught halfway through arriving look faint. They count when they still do a moment later.
    if (faults.some(item => item.rule === 'color-contrast')) { await page.run(settle, 5000); await wait(600); const again = await look(), key = item => `${item.rule}|${item.words}|${item.words ? '' : item.html}`, still = new Set(again.faults.map(key)); faults = faults.filter(item => item.rule !== 'color-contrast' || still.has(key(item))); unread = again.left; }
    known.push(...measured.map(item => `${item.words}|${item.html}`)); for (const words of unread) left.add(words);
    all.push(...faults.map(fault => ({ ...fault, state, width }))); if (state && !states.includes(state)) states.push(state);
  };
  await check(page, ''); const faint = await faintLettering(page, { known: drawn, contrast: standsOut, settle: async () => { await page.run(settle, 5000); await wait(600); } });
  const find = async page => { await knowChoices(page); return page.run(openers); };
  const menus = await find(page), forms = await page.run(asks);
  if (sealed && (menus || forms)) {
    const tab = await sealed(), { page: other } = tab;
    try {
      await wait(400); const where = await other.run(() => location.href), moved = async () => (await other.run(() => location.href).catch(() => '')) !== where;
      for (let n = 0, many = await find(other); n < many; n++) {
        await other.run(fresh, true); const { name, menu } = await other.run(press, n).catch(() => ({ name: '' })); await wait(300);
        if (await moved()) { await tab.reopen(); await find(other); continue; }
        // What has an end is waited for, links that come one after another included. Then the screen has to hold still.
        await other.run(settle, 4000); const still = await settled(other, 2000), seen = await other.run(fresh, false), some = seen.links + seen.words > 0;
        if (seen.links >= 2 || (menu && some)) { await opened?.(other, { moving: !still }); await check(other, MENU); } else if (menu && !some) { const reached = tab.outside(); dud ||= reached.length ? `"${name}" reaches ${reached.join(' and ')}, and Palate doesn't follow it there. Try it by hand.` : `There's a button called "${name}", and nothing opened when it was pressed. Try it yourself.`; }
        await other.run(press, n).catch(() => {}); await wait(400); if (await moved()) { await tab.reopen(); await find(other); } else { const after = await other.run(fresh, false); if (after.links + after.words > 0) { await tab.reopen(); await find(other); } }
      }
      if (forms && (await other.run(spoil))) { await wait(500); if (!(await moved())) await check(other, MISTAKES); }
    } finally { await tab.close(); }
  }
  return { faults: all, with: states, left: [...left], faint: faint.map(one => ({ ...one, width })), ...(dud && !states.includes(MENU) && { dud }) };
}

const list = (items, last = 'and') => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${last} ${items.at(-1)}`);
/** The same thing on every page is one thing to fix. `seen` is [{ page, faults, with, left }]. */
export function accessProblems(seen, sizes) {
  const pages = [...new Set(seen.map(one => one.page))], rules = new Map();
  for (const { page, faults } of seen) for (const fault of faults) {
    if (!rules.has(fault.rule)) rules.set(fault.rule, new Map()); const places = rules.get(fault.rule), key = fault.words || fault.html;
    if (!places.has(key)) places.set(key, { ...fault, pages: new Set(), widths: new Set(), states: new Set() }); const place = places.get(key); place.pages.add(page); place.widths.add(fault.width); place.states.add(fault.state); if (fault.ratio < place.ratio) place.ratio = fault.ratio;
  }
  const at = ({ pages: on, widths, states }) => `${pages.length > 1 && on.size === pages.length ? `on all ${pages.length} pages` : on.size > 1 ? `on ${[...on][0]} and ${on.size - 1} more` : `on ${[...on][0]}`}${widths.size < sizes.length ? `, at ${list([...widths].sort((a, b) => b - a))} wide` : ''}${states.has('') ? '' : `, with ${list([...states])}`}`;
  const problems = [...rules].map(([rule, places]) => {
    const every = [...places.values()], some = every.slice(0, 4), more = every.length > 4 ? ` And ${every.length - 4} more like it.` : '', [first] = every;
    if (rule === 'color-contrast') return { rule, page: [...first.pages][0], says: `Words are too faint to read: ${some.map(one => `"${one.words}" is ${(Math.floor(one.ratio * 100) / 100).toFixed(2)} to 1 against what's behind it, and needs ${one.least} (${at(one)})`).join('; ')}.${more}`, fix: 'Darken or lighten the words, or what is behind them. This counts for lettering that is only there for looks, whatever a screen reader is told.' };
    return { rule, page: [...first.pages][0], says: `${first.help}: ${some.map(one => `${one.words ? `"${one.words}"` : one.html.slice(0, 90)} (${at(one)})`).join('; ')}.${more}`, fix: `${first.why || 'Follow the rule.'} Rule: ${rule}.` };
  });
  const places = [...rules].flatMap(([rule, all]) => [...all.values()].map(one => ({ code: rule, rule: true, sure: true, pages: [...one.pages], says: `${rule}: ${one.words ? `"${one.words}"` : one.html}${one.ratio ? ` is ${one.ratio} to 1` : ''}` })));
  const states = [...new Set(seen.flatMap(one => one.with))], unmeasured = [...new Set(seen.flatMap(one => one.left.map(words => `"${words}" on ${one.page}`)))], found = problems.length;
  // Drawn words. One drawing is one question, wherever it is.
  const drawn = new Map(); for (const { page, faint = [] } of seen) for (const one of faint) { const key = one.name || 'unnamed', place = drawn.get(key) || { ...one, pages: new Set(), widths: new Set(), states: new Set(['']) }; if (!drawn.has(key)) drawn.set(key, place); place.pages.add(page); place.widths.add(one.width); place.ratio = Math.min(place.ratio, one.ratio); }
  const faint = [...drawn.values()].map(one => ({ code: 'faint-lettering', sure: false, pages: [...one.pages], says: `Large words drawn as a picture${one.name ? `, "${one.name}",` : ''} are ${(Math.floor(one.ratio * 100) / 100).toFixed(2)} to 1 against what's behind them, and typed words that size need 3 to 1 (${at(one)}). Can you read them easily? If not, make them darker or lighter.` })); places.push(...faint);
  // Nobody has judged these yet, so the critic does, the same as anything else a check couldn't tell.
  for (const one of seen) for (const words of one.left) if (!places.some(item => item.code === 'unjudged-words' && item.pages[0] === one.page && item.says.includes(`"${words}"`))) places.push({ code: 'unjudged-words', sure: false, pages: [one.page], says: `It couldn't judge how clearly "${words}" stands out from what's behind it.` });
  return { problems, places, accessibility: { pages: pages.length, sizes, with: states, found, ...(unmeasured.length && { unmeasured: unmeasured.slice(0, 12) }), ...(faint.length && { faint: faint.map(one => one.says) }) }, tell: found ? [] : [`An automatic check against the public accessibility standard (WCAG 2.2, A and AA) found nothing wrong on ${pages.length === 1 ? 'the page' : `the ${pages.length} pages`} it opened. A tool can only test part of the standard, so that doesn't mean everybody can use the site. Only people trying it can tell you that.${unmeasured.length ? ` It couldn't judge how clearly ${unmeasured.length === 1 ? 'one piece of text stands' : `${unmeasured.length} pieces of text stand`} out: ${unmeasured.slice(0, 3).join(', ')}.` : ''}`] };
}
