// What a visitor can read and use, judged from pictures: each word, link, field and photo is there if hiding it
// changes the screen. Header, footer and everything between. Nothing is left out quietly: whatever can't be
// seen is either a fault or comes back for somebody to look at, with a picture of the place.
import { decode, difference } from './pixels.mjs';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const run = (page, fn, ...args) => page.run(fn, ...args);

// These run inside the page.
const inPage = {
  size: () => ({ height: document.documentElement.scrollHeight, view: innerHeight }),
  scroll: y => { scrollTo({ top: y, behavior: 'instant' }); },
  /** Everything there is to read or use. Run again at every stop, because scripts add things. */
  gather: () => {
    const all = (window.__palateThings ||= { list: [], known: new Map() }), clean = text => text.replace(/\s+/g, ' ').trim();
    const drawn = el => !el.checkVisibility || el.checkVisibility(), says = label => { if (!label) return ''; const copy = label.cloneNode(true); for (const inner of copy.querySelectorAll('select,textarea,button')) inner.remove(); return copy.textContent; }, named = el => clean(says(el.labels?.[0]) || el.getAttribute('aria-label') || el.placeholder || el.value || el.textContent || el.name || 'a field').slice(0, 40);
    const add = (target, el, item) => { if (all.known.has(target)) return; const id = all.list.length; all.known.set(target, id); el.setAttribute('data-palate-id', `${el.getAttribute('data-palate-id') || ''} t${id}`.trim()); all.list.push({ id, target, el, ...item }); };
    // Fields first, so words know which form they're in. An enquiry form is any form that sends something, or
    // any group with somewhere to type a name, an email, a phone number or a message.
    const homes = new Map(), typed = 'textarea,input:not([type]),input[type="text"],input[type="email"],input[type="tel"]';
    for (const field of document.querySelectorAll('textarea,select,input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"])')) {
      const home = field.form || field.closest('fieldset,[role="group"],section,article') || document.body; homes.set(home, [...(homes.get(home) || []), field]);
    }
    for (const [home, fields] of homes) {
      const words = fields.filter(field => field.matches(typed));
      // A trap for robots is a spare field out of reach. If every field is out of reach, it's a form nobody can use.
      const spare = el => { const own = el.getBoundingClientRect(); return el.matches(typed) && (el.tabIndex < 0 || Boolean(el.closest('[aria-hidden="true"]')) || (drawn(el) && (own.width <= 2 || own.right < -200 || own.bottom + scrollY < -200))); }, traps = words.some(el => !spare(el));
      const ask = home.matches('form[action],form[method]:not([method="dialog"]),form[data-netlify],form[netlify]') || words.length > 1 || words.some(field => /^(?:email|tel|textarea)$/.test(field.type) || /name|email|tel/.test(field.autocomplete));
      if (!home.hasAttribute('data-palate-form')) home.setAttribute('data-palate-form', String((all.forms = (all.forms || 0) + 1)));
      if (ask) home.setAttribute('data-palate-ask', '');
      const form = home.getAttribute('data-palate-form'), buttons = [...home.querySelectorAll('button,input[type="submit"],input[type="image"],[role="button"]')].filter(item => item.type !== 'reset');
      for (const [el, part] of [...fields.map(el => [el, 'field']), ...buttons.map(el => [el, 'button'])]) {
        const trap = part === 'field' && traps && spare(el);
        // A tick box is often drawn by its label, with the real one hidden underneath.
        add(el, /^(?:checkbox|radio)$/.test(el.type) && el.labels?.[0] ? el.labels[0] : el, { kind: part, text: named(el), form, ask, trap });
      }
    }
    const linked = link => { const to = link.getAttribute('href') || ''; const contact = /^(?:tel|mailto|sms|whatsapp):|wa\.me\//i.test(to); return { link: contact ? link.href.split('?')[0] : link.href, contact, jump: to.startsWith('#') }; };
    // `bar`: said once for the whole site. `opener`: no loss when what it opens can be reached without it. `live`: speaks up when something happens.
    const about = el => ({ bar: Boolean(el.closest('header,footer,nav,[role="banner"],[role="contentinfo"]')), opener: Boolean(el.closest('button,summary,[role="button"]')?.matches('summary,[aria-expanded],[aria-controls],[popovertarget],[commandfor]')), live: Boolean(el.closest('[role="status"],[role="alert"],[aria-live],output')) });
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const node = walk.currentNode, el = node.parentElement, text = clean(node.data);
      if (!text || !el || !/[\p{L}\p{N}]/u.test(text) || el.closest('script,style,noscript,template,title,select,textarea')) continue;
      const link = el.closest('a[href]'), heading = el.closest('h1,h2,h3,h4,h5,h6'), form = el.closest('[data-palate-form]');
      add(node, el, { kind: 'words', text, ...about(el), head: heading && /^H[1-3]$/.test(heading.tagName) ? clean(heading.textContent).slice(0, 60) : null, prose: Boolean(heading || el.closest('p,blockquote,dd')), ...(link ? linked(link) : {}), form: form?.getAttribute('data-palate-form'), ask: Boolean(form?.hasAttribute('data-palate-ask')), tool: !link && Boolean(el.closest('button,[role="button"],label,output,form')), quiet: Boolean(el.closest('[aria-hidden="true"]')), caption: !link && Boolean(el.closest('label,legend,button,[role="button"]')) });
    }
    for (const link of document.querySelectorAll('a[href]')) if (!/[\p{L}\p{N}]/u.test(link.textContent)) add(link, link, { kind: 'link', ...about(link), text: clean(link.getAttribute('aria-label') || link.title || link.querySelector('[alt]')?.alt || link.getAttribute('href')).slice(0, 60), ...linked(link) });
    // Photos, films and drawings with something to say. One marked as decoration, or smaller than a thumbnail, is trimming.
    for (const el of document.querySelectorAll('img,video,canvas,svg[role="img"]')) { const own = el.getBoundingClientRect(), alt = clean(el.getAttribute('alt') || el.getAttribute('aria-label') || el.querySelector?.('title')?.textContent || ''), size = Math.min(own.width || 99, own.height || 99); if (size < 40 || el.closest('a[href]:not(:has(img[alt=""]))')?.textContent.trim() === '') continue; add(el, el, { kind: 'picture', text: (alt || el.currentSrc?.split('/').pop() || el.getAttribute('src')?.slice(0, 40) || 'a picture').slice(0, 60), ...about(el), quiet: Boolean(el.closest('[aria-hidden="true"]')) || el.getAttribute('alt') === '' || (!alt && el.tagName === 'CANVAS') }); }
    return all.list.filter(item => item.target.isConnected).map(({ target, el, ...item }) => item);
  },
  /** Where each of these is, if the whole of it (or any line of it) is on the screen now. */
  here: ids => ids.map(id => {
    const { target, el, kind } = window.__palateThings.list[id]; let box = null; const lines = [];
    if (kind === 'words') { const range = document.createRange(); range.selectNodeContents(target); for (const line of range.getClientRects()) if (Math.min(line.bottom, innerHeight) - Math.max(line.top, 0) > line.height * 0.55 && Math.min(line.right, innerWidth) - Math.max(line.left, 0) > 2 && line.height > 2) { lines.push(line); if (!box || line.width * line.height > box.width * box.height) box = line; } }
    else { const own = el.getBoundingClientRect(); if (own.width > 2 && own.height > 2 && Math.min(own.bottom, innerHeight) - Math.max(own.top, 0) > Math.min(own.height, innerHeight) * 0.6 && Math.min(own.right, innerWidth) - Math.max(own.left, 0) > 2) box = own; }
    if (!box) return null;
    let opacity = 1; for (let up = el; up; up = up.parentElement) opacity *= Number(getComputedStyle(up).opacity); if (opacity < 0.05 || getComputedStyle(el).visibility !== 'visible') return null; // whatever shows here is something else
    const inside = one => { const x = Math.max(0, one.left), y = Math.max(0, one.top); return { x, y, width: Math.min(innerWidth, one.right) - x, height: Math.min(innerHeight, one.bottom) - y }; };
    return { id, ink: kind === 'words', lines: (lines.length ? lines.slice(0, 12) : [box]).map(inside) };
  }).filter(Boolean),
  /** Takes away the ink of the words and the whole of the fields, and nothing else. */
  lens: items => {
    const lens = document.createElement('style'), pick = list => list.map(item => `[data-palate-id~="t${item.id}"]`).join(','), ink = pick(items.filter(item => item.ink)), rest = pick(items.filter(item => !item.ink)); lens.id = 'palate-lens';
    lens.textContent = (ink && `${ink}{color:transparent !important;-webkit-text-fill-color:transparent !important;-webkit-text-stroke-color:transparent !important;text-shadow:none !important;-webkit-background-clip:border-box !important;background-clip:border-box !important;transition:none !important}svg :is(${ink}){fill:transparent !important}`) + (rest && `${rest},:is(${rest}) *{visibility:hidden !important;transition:none !important}`);
    document.head.append(lens);
  },
  unlens: () => document.getElementById('palate-lens')?.remove(),
  /** Everywhere on the page that something might show itself. For something not drawn, where it would be. */
  places: ids => ids.map(id => {
    let el = window.__palateThings.list[id].el; while (el && el !== document.body && !el.getBoundingClientRect().height) el = el.parentElement;
    const own = el.getBoundingClientRect(); let stage = el; while (stage && getComputedStyle(stage).position !== 'sticky') stage = stage.parentElement;
    const room = stage?.parentElement ? Math.max(0, stage.parentElement.getBoundingClientRect().height - innerHeight) : 0, middle = own.top + scrollY - innerHeight / 2 + own.height / 2;
    if (room > innerHeight * 0.2) { const top = stage.parentElement.getBoundingClientRect().top + scrollY; return Array.from({ length: 11 }, (_, i) => top + (room * i) / 10); }
    return [middle, middle - innerHeight * 0.3, middle + innerHeight * 0.3];
  }),
  /** Why something can't be seen, as far as the page itself says. */
  why: ids => ids.map(id => {
    const { el, target, kind } = window.__palateThings.list[id];
    if (el.closest('dialog:not([open]),details:not([open]) > :not(summary),[popover]:not(:popover-open),[role="menu"],[role="tabpanel"],[role="dialog"],[inert],[hidden]')) return 'closed';
    if (el.checkVisibility && !el.checkVisibility()) return 'left out';
    // One of several captions or states that take turns in the same place, with another one showing now.
    const turn = up => [...(up.parentElement?.children || [])].some(other => { if (other === up || other.tagName !== up.tagName) return false; const style = getComputedStyle(other), a = other.getBoundingClientRect(), b = up.getBoundingClientRect(); return Number(style.opacity) > 0.5 && style.visibility === 'visible' && a.width && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; });
    let reader = false, turns = false;
    for (let up = el; up; up = up.parentElement) {
      const style = getComputedStyle(up), own = up.getBoundingClientRect();
      if ((own.width <= 2 && own.height <= 2 && style.overflow !== 'visible' && !(up.offsetWidth > 2)) || (style.position === 'absolute' && (style.clipPath === 'inset(50%)' || /^rect\([01]px/.test(style.clip)))) reader = true; // the usual recipes for words only a screen reader gets
      if ((Number(style.opacity) < 0.1 || (style.visibility !== 'visible' && up.parentElement && getComputedStyle(up.parentElement).visibility === 'visible')) && turn(up)) turns = true;
    }
    // One label is for screen readers. A heading with words under it is a piece of the page.
    if (reader) { let top = el, card = false; for (let up = el; up && up !== document.body; up = up.parentElement) if (up.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li').length > 1) { const box = up.getBoundingClientRect(); if (box.width <= 2 && box.height <= 2) card = true; } return card ? 'kept for screen readers' : 'reader'; }
    // On a strip in a scene that stays put, off the screen now may be on it at another step.
    let stage = el; while (stage && getComputedStyle(stage).position !== 'sticky') stage = stage.parentElement;
    if (kind === 'words' && !stage) { const range = document.createRange(); range.selectNodeContents(target); const box = range.getBoundingClientRect(); if (box.right < 0 || box.bottom + scrollY < 0 || box.left > innerWidth) return 'off the screen'; }
    return turns ? 'taking turns' : 'there';
  }),
  /** A link for people using a keyboard shows itself when they get to it. */
  focus: id => { const el = window.__palateThings.list[id].el.closest('a[href]'); el.focus({ preventScroll: true }); },
  blur: () => document.activeElement?.blur(),
  /** Things that open something: a menu, a box, the next tab. */
  openers: scripted => { const all = [...document.querySelectorAll(!scripted ? 'summary,[popovertarget],[commandfor]' : 'summary,[aria-expanded="false"],[aria-controls],[popovertarget],[commandfor],[role="tab"][aria-selected="false"],[aria-pressed="false"],header button,nav button,button[type="button"],button:not(form button)')].filter(el => (!el.checkVisibility || el.checkVisibility()) && !el.closest('a[href],[data-signature]') && el.type !== 'submit'); for (const name of ['alert', 'confirm', 'prompt']) window[name] = () => null; window.__palateOpeners = [...new Set(all)].slice(0, 24); return window.__palateOpeners.length; },
  press: index => { const el = window.__palateOpeners?.[index]; if (el?.isConnected) { el.scrollIntoView({ block: 'center', behavior: 'instant' }); el.click(); } return location.href; },
  frames: () => [...document.querySelectorAll('iframe')].map(el => el.title || el.src || 'a box from another site').slice(0, 5),
  /** Brings the first of these, or where it would be, to the middle. Then draws a box round each that has a place of its own. */
  aim: (wanted, fallback) => {
    const squash = text => text.replace(/\s+/g, ''), all = window.__palateThings.list.filter(item => item.target.isConnected), places = new Set(), near = new Set();
    for (const { text, link } of wanted) { const item = all.find(one => one.text === text && (!link || one.link === link)) || all.find(one => squash(one.text).includes(squash(text))); let el = item?.el, own = true; while (el && el !== document.body && !(el.getBoundingClientRect().width > 2 && el.getBoundingClientRect().height > 2)) { el = el.parentElement; own = false; } if (el && el !== document.body) (own ? places : near).add(el); }
    window.__palatePlaces = [...places]; const first = [...places, ...near][0]?.getBoundingClientRect(); scrollTo({ top: first ? first.top + scrollY - innerHeight / 2 + Math.min(first.height, innerHeight * 0.8) / 2 : fallback, behavior: 'instant' });
    return places.size;
  },
  mark: () => { for (const el of window.__palatePlaces) { const box = el.getBoundingClientRect(), mark = document.createElement('div'); mark.style.cssText = `position:fixed;z-index:2147483647;pointer-events:none;left:${Math.max(3, box.left - 4)}px;top:${box.top - 4}px;width:${Math.min(innerWidth - 6, box.right + 4) - Math.max(3, box.left - 4)}px;height:${box.height + 8}px;outline:3px solid #ff00c8;outline-offset:-1px;box-shadow:0 0 0 2px #fff`; document.documentElement.append(mark); } return scrollY; },
};

/** One look at the screen: which of these can be seen on it now. */
async function glance(page, ids) {
  const items = await run(page, inPage.here, ids); if (!items.length) return Object.assign([], { all: true });
  const shot = async () => decode(await page.shot()), before = await shot(), again = await shot(), seen = [], rounds = [];
  // Two things in the same place are taken away one at a time, or the one on top would vouch for the one under it.
  const middle = (line, ink) => (ink ? { from: line.y + line.height * 0.25, to: line.y + line.height * 0.75 } : { from: line.y, to: line.y + line.height }); // through the letters: the boxes of two lines of text overlap at the edges
  const over = (a, b) => a.lines.some(one => b.lines.some(two => one.x < two.x + two.width && two.x < one.x + one.width && middle(one, a.ink).from < two.y + two.height && two.y < middle(one, a.ink).to));
  for (const item of items) { const round = rounds.find(list => !list.some(other => over(item, other) || over(other, item))); if (round) round.push(item); else rounds.push([item]); }
  for (const round of rounds.slice(0, 6)) {
    await run(page, inPage.lens, round); const without = await shot(); await run(page, inPage.unlens); if (rounds.length > 1) await wait(120);
    // Most of its lines, not only the biggest: a folded paragraph lies over whatever comes after it.
    seen.push(...round.filter(item => item.lines.filter(line => { const { from, to } = middle(line, item.ink), box = { from: Math.floor(from), to: Math.ceil(to), left: Math.floor(line.x), right: Math.ceil(line.x + line.width), fine: item.ink }; return difference(again, without, box) > difference(before, again, box) * 1.5 + 0.004; }).length * 2 > item.lines.length).map(item => item.id));
  }
  return Object.assign(seen, { moving: difference(before, again) > 0.002, all: seen.length === items.length });
}

/**
 * Goes down the page like a visitor and returns everything on it: { text, seen, why, ... }. What wasn't seen
 * the first time is waited for at every place it might show, and then each thing that opens something is tried.
 * Without scripts only the browser's own openers can do anything.
 */
export async function visitor(page, scripted = true) {
  let list = await run(page, inPage.gather); const seen = new Set();
  const left = () => list.filter(item => !seen.has(item.id) && !item.trap).map(item => item.id);
  let restless = 0;
  const look = async () => {
    // Caught while the scene was still moving, words don't match from one picture to the next. Let it finish.
    for (let turn = 0; turn < 3; turn++) {
      list = await run(page, inPage.gather); const now = await glance(page, left()); for (const id of now) seen.add(id);
      if (now.all || !now.moving || restless > 5) return;
      restless += turn === 2 ? 1 : 0; await wait(600); // some pages never stop, so this is only tried a few times
    }
  };
  const { height, view } = await run(page, inPage.size);
  for (let y = 0; ; y += view * 0.8) { await run(page, inPage.scroll, y); await wait(320); await look(); if (y >= height - view) break; }
  const reasons = async () => { const ids = left(), why = await run(page, inPage.why, ids); return new Map(ids.map((id, index) => [id, why[index]])); };
  const waitFor = async (ids, pause) => { const places = await run(page, inPage.places, ids), been = []; for (const [index, id] of ids.entries()) for (const [turn, y] of places[index].entries()) { if (seen.has(id)) break; if (been.some(other => Math.abs(other - y) < view * 0.03)) continue; been.push(y); await run(page, inPage.scroll, y); await wait(turn ? pause * 1.6 : pause); await look(); } };
  // A slow reveal, or a scene with steps, isn't a missing word. Wait for it at the pace of a person.
  await waitFor([...(await reasons())].filter(([, why]) => why === 'there' || why === 'taking turns').map(([id]) => id), 800);
  const opened = new Set();
  for (const item of list.filter(one => one.jump && one.kind === 'words' && !seen.has(one.id))) { await run(page, inPage.scroll, 0); await run(page, inPage.focus, item.id); await wait(400); await look(); if (seen.has(item.id)) opened.add(item.id); await run(page, inPage.blur); }
  // Something closed isn't missing if pressing what opens it shows it. What's written down here is the page as it
  // came: a press can change anything, or leave for another page.
  const written = list, why = await reasons(), at = await run(page, inPage.places, written.map(item => item.id)), boxes = await run(page, inPage.frames);
  const shut = () => written.filter(item => !seen.has(item.id) && !item.trap && why.get(item.id) !== 'reader').map(item => item.id), count = shut().length ? await run(page, inPage.openers, scripted) : 0;
  for (let index = 0; index < count && shut().length; index++) {
    const before = shut(), still = () => run(page, () => Boolean(window.__palateThings));
    await run(page, inPage.press, index); await wait(500); if (!(await still())) break;
    await look();
    if (before.some(id => !seen.has(id))) { const [[y]] = await run(page, inPage.places, before.filter(id => !seen.has(id)).slice(0, 1)); await run(page, inPage.scroll, y); await wait(300); await look(); }
    for (const id of before) if (seen.has(id)) opened.add(id);
    await run(page, inPage.press, index); await wait(250); if (!(await still())) break;
  }
  const known = new Set(written.map(item => item.id));
  return {
    things: written.map((item, index) => ({ ...item, seen: seen.has(item.id), opened: opened.has(item.id), why: seen.has(item.id) ? null : why.get(item.id) || null, y: Math.max(0, Math.round(at[index][0])) })),
    boxes, answers: list.filter(item => !known.has(item.id)).map(item => item.text),
  };
}
/** A picture of the place, with a box round each thing. */
export async function pointAt(page, wanted, fallback = 0) {
  await run(page, inPage.gather); const placed = await run(page, inPage.aim, wanted.slice(0, 12).map(({ text, link }) => ({ text, link })), fallback); await wait(900); const y = await run(page, inPage.mark);
  return { frame: await page.shot(), y: Math.round(y), guess: !placed };
}

const squash = text => text.replace(/\s+/g, '').toLowerCase();
/** What one visitor could read and use, with the same words or the same link somewhere else counting. */
export function reach({ things }) {
  const all = things.filter(item => item.seen).map(item => item.text), read = squash(all.join(' ')), spaced = ` ${all.join(' ').toLowerCase().replace(/\s+/g, ' ')} `, links = new Set(things.filter(item => item.seen && item.link).map(item => item.link));
  // Whole words: the 65 in 165 isn't the price. Pieces of a cut-up word, and longer sentences, are matched without their spaces.
  const letter = /[\p{L}\p{N}]/u, whole = text => { const wanted = text.toLowerCase().replace(/\s+/g, ' '); for (let at = spaced.indexOf(wanted); at >= 0; at = spaced.indexOf(wanted, at + 1)) if (!(letter.test(wanted[0]) && letter.test(spaced[at - 1])) && !(letter.test(wanted.at(-1)) && letter.test(spaced[at + wanted.length]))) return true; return false; };
  return { words: (text, piece) => whole(text) || ((piece || squash(text).length > 11) && read.includes(squash(text))), picture: item => things.some(other => other.seen && other.kind === 'picture' && other.text === item.text), link: href => links.has(href), field: item => things.some(other => other.seen && other.kind === item.kind && (item.kind === 'button' ? other.ask === item.ask : other.text === item.text)) };
}
/** Does this visitor get this thing one way or another? */
export const gets = (able, item) => (item.kind === 'field' || item.kind === 'button' ? able.field(item) : item.kind === 'picture' ? able.picture(item) : item.contact ? able.link(item.link) : able.words(item.text, item.quiet || item.head) || Boolean(item.link && able.link(item.link)));

const names = items => { const all = [...new Set(items.map(item => item.head || item.text))].map(text => `"${text.slice(0, 60)}"`); return `${all.slice(0, 3).join(', ')}${all.length > 3 ? ` and ${all.length - 3} more` : ''}`; };
const count = items => items.map(item => item.text).join(' ').split(/\s+/).filter(Boolean).length;
const SHOW = 'Start from the finished state and move into it. Something leaves it see-through, the same colour as what is behind it, or covered at every point.';
const FORM = 'Leave the form in the page, finished and visible, from the start. A script can make it nicer once it runs. Never make somebody wait for one to get in touch.';
const SCRIPT = 'Hide something only from the same script that will show it, at the moment it runs, never from the stylesheet or an early script.';
/**
 * Compares what five visitors got from one page: `small` on a phone, `wide` on a computer, and on a phone
 * again with the script `blocked`, with scripts `off`, and `calm`, who asked for less movement. Everything
 * somebody missed comes back as { sure, code, says, fix, who, wanted }, or in `notes` when it's no use to
 * anybody who can see. `sure` is a fault. The rest is for somebody to look at.
 */
export function judge({ small, wide, blocked, off, calm }, before = new Set()) {
  // The bar at the top and the foot are on every page, so what's wrong with them is said once. So is any question.
  const found = [], notes = [], key = (sure, code, who, item) => `${sure}|${code}|${sure && who === 'blocked' ? 'off' : who}|${item.text}|${item.link || ''}`;
  const say = (sure, code, who, list, says, fix, beside = null) => { const once = item => item.bar || !sure, wanted = list.filter(item => !(once(item) && before.has(key(sure, code, who, item)))); for (const item of list) if (once(item)) before.add(key(sure, code, who, item)); if (wanted.length) found.push({ sure, code, who, wanted, says: says(wanted), fix, beside }); };
  const WHERE = { small: 'on a phone', wide: 'on a computer', blocked: 'if a script fails to load', off: 'with scripts turned off', calm: 'with less movement turned on' };
  // A menu button is no loss to somebody who already has every link and every enquiry form.
  const needs = visit => { const able = reach(visit), all = visit.things.filter(item => !item.trap && ((item.link && !item.jump) || (item.kind === 'field' && item.ask))).every(item => gets(able, item)); return item => all && item.opener && !item.link; };
  // Marked as decoration, like the numbers along a ruler. Not so if the same words are kept for screen readers:
  // then these are the ones people look at.
  const trimming = visit => { const spoken = squash(visit.things.filter(item => item.why === 'reader').map(item => item.text).join(' ')); return item => item.quiet && !item.link && !item.head && !spoken.includes(squash(item.text)); };
  const inForm = item => item.kind === 'field' || item.kind === 'button', asked = new Set(), told = new Set();
  // Everything working.
  for (const [who, visit] of [['small', small], ['wide', wide]]) {
    const able = reach(visit), needless = needs(visit), missed = visit.things.filter(item => !item.seen && !needless(item)), where = WHERE[who], forms = new Map();
    for (const item of visit.things) if (inForm(item) && !item.trap) forms.set(item.form, [...(forms.get(item.form) || []), item]);
    for (const [form, items] of forms) {
      const fields = items.filter(item => item.kind === 'field'), buttons = items.filter(item => item.kind === 'button'), any = list => !list.length || list.some(item => item.seen), lost = items.filter(item => !item.seen); if (!lost.length) continue;
      asked.add(`${who}${form}`);
      if (!items[0].ask) say(false, 'hidden-form', who, lost, () => `Part of a tool can't be seen ${where}: ${names(lost)}.`, 'If it waits for the visitor to do something, do that and check it appears. If not, show it from the start.');
      else if (any(fields) && any(buttons)) say(false, 'hidden-form', who, lost, () => `Part of an enquiry form can't be seen ${where}: ${names(lost)}.`, FORM);
      else if (lost.some(item => item.why === 'there' || item.why === 'taking turns')) say(true, 'hidden-form', who, lost, () => `Nobody can see ${any(fields) ? 'the button that sends an enquiry form' : 'an enquiry form'} ${where}: ${names(any(fields) ? buttons : fields)}.`, FORM);
      else say(false, 'hidden-form', who, lost, () => `There's an enquiry form that isn't on show ${where}, and nothing the check pressed opened it: ${names(fields.length ? fields : lost)}.`, FORM);
    }
    const words = missed.filter(item => !inForm(item) && !item.trap && !(item.caption && asked.has(`${who}${item.form}`))), there = words.filter(item => item.why === 'there' && !item.quiet && !item.live && !item.jump), other = item => gets(able, item);
    const heads = words.filter(item => item.why === 'there' && item.head && !item.live && !visit.things.some(one => one.seen && one.head === item.head)), pictures = there.filter(item => item.kind === 'picture' && !other(item)), links = there.filter(item => item.link && !item.head && !other(item)), plain = there.filter(item => item.kind !== 'picture' && !item.head && !item.link && !item.tool && !other(item));
    const fresh = list => list.filter(item => !told.has(item.head || item.text)), many = count(plain) > 3, sure = [...heads, ...links, ...pictures, ...(many ? plain : [])];
    say(true, 'stuck-hidden', who, fresh(heads), list => `This headline is on the page and nobody can see it ${where}: ${names(list)}.`, SHOW);
    say(true, 'hidden-link', who, fresh(links), list => `Nobody can see this ${list.some(item => item.contact) ? 'way to get in touch' : 'link'} ${where}: ${names(list)}.`, SHOW);
    say(true, 'hidden-picture', who, fresh(pictures), list => `Nobody can see this picture ${where}: ${names(list)}.`, SHOW);
    if (many) say(true, 'stuck-hidden', who, fresh(plain), list => `Some words never appear ${where}: ${names(list)}.`, SHOW);
    // Whatever is left. Words only a screen reader gets are no loss to somebody looking.
    const reader = words.filter(item => (item.why === 'reader' || (item.why === 'off the screen' && item.jump)) && !item.contact);
    const trim = words.filter(trimming(visit));
    if (who === 'small' && trim.length) notes.push({ code: 'decoration', says: `Marked as decoration, and not seen on a phone: ${names(trim)}.` });
    const rest = words.filter(item => !sure.includes(item) && !reader.includes(item) && !trim.includes(item) && (item.why === 'there' || !other(item))), shut = rest.filter(item => ['left out', 'closed', 'off the screen'].includes(item.why)), never = rest.filter(item => !shut.includes(item) && !sure.some(one => Math.abs(one.y - item.y) < 120)); // the same gap, said once
    const code = list => (list.some(item => item.contact) ? 'hidden-link' : 'stuck-hidden');
    say(false, code(never), who, fresh(never), list => `This is on the page and never showed itself ${where}: ${names(list)}.`, 'If it waits for the visitor to do something, do that and check it appears. If not, start from the finished state and move into it.');
    say(false, code(shut), who, fresh(shut), list => `This is left out ${where}, and nothing the check pressed brought it up: ${names(list)}.`, 'If it says something people need, show it, or check they get the same thing some other way.', who === 'small' && shut.some(item => gets(reach(wide), item)) ? 'wide' : null);
    for (const item of [...sure, ...rest]) told.add(item.head || item.text);
    if (who === 'small' && reader.length) notes.push({ code: 'for-screen-readers', says: `Only a screen reader gets these: ${names(reader)}.` });
  }
  if (small.answers.length) notes.push({ code: 'after-pressing', says: `Pressing things brought up words that weren't there before: ${names(small.answers.map(text => ({ text })))}. The check doesn't judge those.` });
  const traps = small.things.filter(item => item.trap); if (traps.length) notes.push({ code: 'out-of-reach', says: `A field is kept where nobody can reach it, which is usually a trap for robots: ${names(traps)}.` });
  if (small.boxes.length) notes.push({ code: 'another-site', says: `This page holds a box from another site, and the check can't see inside it: ${small.boxes.map(name => `"${name}"`).join(', ')}. Open it yourself.` });
  // The same phone with something taken away. Anything it had before has to be there, or be looked at.
  const trim = trimming(small), had = small.things.filter(item => item.seen && !item.trap && !trim(item)), missing = visit => {
    const able = reach(visit), needless = needs(visit), lost = had.filter(item => !gets(able, item) && !needless(item) && !(item.opened && item.jump)), state = item => visit.things.find(one => !one.seen && one.kind === item.kind && one.text === item.text)?.why || 'not in the page';
    return lost.map(item => ({ ...item, now: state(item) }));
  };
  const usual = (who, lost, extra) => {
    const where = WHERE[who], fields = lost.filter(item => inForm(item) && item.ask && !item.opened), contact = lost.filter(item => item.contact && !item.opened);
    const form = fields.filter(item => item.kind === 'field'), rest = lost.filter(item => !fields.includes(item) && !contact.some(one => one.text === item.text) && !(item.ask && item.caption && fields.length)), sure = extra(rest);
    return { fields, contact, sure, rest: rest.filter(item => !sure.includes(item)), report: () => {
      say(true, 'hidden-form', who, fields, () => form.length ? `An enquiry form can't be used ${where}: nobody can see ${names(form)}.` : `An enquiry form can't be sent ${where}: its button isn't there.`, FORM);
      say(true, 'hidden-link', who, contact, () => `A way to get in touch isn't there ${where}: ${names(contact)}.`, 'A link needs no script. Leave it in the page, visible, from the start.');
    } };
  };
  const faint = item => ['there', 'taking turns'].includes(item.now), plainly = list => { const heads = list.filter(item => item.head && faint(item) && !item.opened), words = list.filter(item => faint(item) && item.kind !== 'picture' && !item.tool && !item.opened && !inForm(item)); return count(words) > 3 ? words : heads; };
  const [first, second] = [['blocked', blocked], ['off', off]].map(([who, visit]) => [who, usual(who, missing(visit), plainly)]), doubts = new Map();
  for (const [who, result] of [first, second]) {
    const again = who === 'off' ? first[1] : null, same = key => again && result[key].every(item => again[key].some(one => one.id === item.id));
    if (!again || !same('fields') || !same('contact')) result.report();
    if (!again || !same('sure')) say(true, 'hidden-without-script', who, result.sure, list => `Words disappear ${WHERE[who]}: ${names(list)}.`, SCRIPT);
    for (const item of result.rest) doubts.set(item.id, { ...item, lost: [...(doubts.get(item.id)?.lost || []), who] });
  }
  for (const item of [...first[1].sure, ...second[1].sure]) doubts.delete(item.id);
  // Lost with scripts off, or only when the file never arrives? The picture has to be of the one that lost it.
  const ALONE = "That's right for a tool that only a script can run. Anything else has to be there without one.", maybe = [...doubts.values()];
  say(false, 'hidden-without-script', 'off', maybe.filter(item => item.lost.includes('off')), list => `This isn't there without a script: ${names(list)}.`, ALONE);
  say(false, 'hidden-without-script', 'blocked', maybe.filter(item => !item.lost.includes('off')), list => `This isn't there if a script fails to load, though it is with scripts turned off: ${names(list)}.`, `${SCRIPT} ${ALONE}`);
  const less = usual('calm', missing(calm), list => list.filter(item => !item.opened && !inForm(item) && (item.head || (item.prose && item.text.split(' ').length > 4)))); less.report();
  say(true, 'reduced-motion-loses-content', 'calm', less.sure, list => `Someone who asked for less movement loses part of the page: ${names(list)}.`, 'Give them the finished state of everything, not an empty space.');
  say(false, 'reduced-motion-loses-content', 'calm', less.rest, list => `Someone who asked for less movement doesn't get this: ${names(list)}. It may be in a picture instead.`, 'Everything those words say has to be there some other way.');
  // Something that has gone is easier to judge beside the page that still has it.
  for (const item of found) if (!['small', 'wide'].includes(item.who)) item.beside = 'small';
  return { found, notes };
}
