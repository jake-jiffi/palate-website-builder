// `palate.mjs motion check`: opens the built site in a real browser and measures how it moves. It can
// tell whether a signature moment is there, works by touch, respects a visitor who asked for less
// movement, holds up on a slow phone and never hides the words. It cannot tell whether the moment
// belongs to this business, and says so.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fail, confined, listFiles } from '../project.mjs';
import { openBrowser } from './browser.mjs';
import { decode, difference } from './pixels.mjs';
import { rests, showing, emptiest, EMPTY, BARE } from './rest.mjs';

const SEEN = 0.012; // the share of the picture that has to change before a person would notice
const LIMITS = { slowFrames: 0.08, worstFrame: 350, shift: 0.1, times: 6, curves: 4, allTimes: 16, allCurves: 8 };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', mp4: 'video/mp4', webm: 'video/webm', woff2: 'font/woff2', woff: 'font/woff', glb: 'model/gltf-binary', txt: 'text/plain', xml: 'application/xml' };

const STILL = '/__palate-still'; // a page that does nothing, to tell a slow site from a busy computer
function serve(root) {
  const server = http.createServer((request, response) => {
    let name; try { name = decodeURIComponent(new URL(request.url, 'http://x').pathname); } catch { name = '/'; }
    if (name === STILL) { response.writeHead(200, { 'content-type': TYPES.html }); response.end('<!doctype html><meta name="viewport" content="width=device-width"><main style="height:5000px">Still</main>'); return; }
    const inside = path.join(root, path.normalize(name)), file = [inside, path.join(inside, 'index.html'), `${inside.replace(/\/$/, '')}.html`].find(item => item.startsWith(root) && fs.existsSync(item) && fs.statSync(item).isFile());
    if (!file) { response.writeHead(404); response.end(); return; }
    const size = fs.statSync(file).size, type = TYPES[path.extname(file).slice(1).toLowerCase()] || 'application/octet-stream', range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range || '');
    if (range && Number(range[1]) < size) { const end = Math.min(size - 1, range[2] ? Number(range[2]) : size - 1); response.writeHead(206, { 'content-type': type, 'content-range': `bytes ${range[1]}-${end}/${size}`, 'content-length': end - range[1] + 1 }); fs.createReadStream(file, { start: Number(range[1]), end }).pipe(response); return; }
    response.writeHead(200, { 'content-type': type, 'content-length': size, 'accept-ranges': 'bytes' }); fs.createReadStream(file).pipe(response);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ origin: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections?.(); server.close(); } })));
}
/** The home page first, then one page from each part of the site. */
function pagesOf(dist) {
  const all = listFiles(dist).filter(name => name.endsWith('.html') && !/^(?:404|500)(?:\.html|\/)/.test(name)).map(name => `/${name.replace(/(?:^|\/)index\.html$/, '').replace(/\.html$/, '')}`.replace(/([^/])$/, '$1/'));
  const others = all.filter(page => page !== '/').sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b)), parts = new Map();
  for (const page of others) { const part = page.split('/').slice(0, page.split('/').length > 3 ? 2 : 3).join('/') + page.split('/').length; if (!parts.has(part)) parts.set(part, page); }
  const looked = [...(all.includes('/') ? ['/'] : []), ...parts.values()].slice(0, 6);
  return { pages: looked, unread: all.filter(page => !looked.includes(page)) };
}

// These run inside the page.
const inPage = {
  size: () => ({ height: document.documentElement.scrollHeight, view: innerHeight, at: scrollY }),
  scroll: y => { scrollTo({ top: y, behavior: 'instant' }); return scrollY; },
  /** Every word a visitor could read right now, and the ones that are there but can't be seen. */
  words: () => {
    const shown = [], hidden = [], turns = [], prose = [], heads = [], acts = [], tools = [];
    const walk = document.createTreeWalker(document.querySelector('main') || document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const text = walk.currentNode.data.replace(/\s+/g, ' ').trim(), el = walk.currentNode.parentElement;
      if (!text || !el || el.closest('script,style,noscript,template,[aria-hidden="true"],[hidden],[inert],dialog:not([open]),details:not([open]) > :not(summary),[role="tabpanel"],[role="menu"],[popover]')) continue;
      const range = document.createRange(); range.selectNodeContents(walk.currentNode);
      const box = range.getBoundingClientRect();
      if (!box.width || !box.height) { if (el.checkVisibility && !el.checkVisibility()) continue; }
      // One of several captions or states that take turns in the same place, with another one showing now.
      const turn = up => [...(up.parentElement?.children || [])].some(other => { if (other === up || other.tagName !== up.tagName) return false; const style = getComputedStyle(other), a = other.getBoundingClientRect(), b = up.getBoundingClientRect(); return Number(style.opacity) > 0.5 && style.visibility === 'visible' && a.width && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; });
      let waiting = false, opacity = 1, cut = false, tiny = false, unseen = getComputedStyle(el).visibility !== 'visible';
      for (let up = el; up; up = up.parentElement) {
        const style = getComputedStyle(up); opacity *= Number(style.opacity); if ((Number(style.opacity) < 0.1 || (style.visibility !== 'visible' && up.parentElement && getComputedStyle(up.parentElement).visibility === 'visible')) && turn(up)) waiting = true;
        const own = up.getBoundingClientRect();
        if (own.width <= 2 && own.height <= 2 && style.overflow !== 'visible') tiny = true;
        if (style.position === 'absolute' && style.clipPath === 'inset(50%)') tiny = true; // the usual recipe for words only a screen reader gets
        const inset = /^inset\(([^)]*)\)/.exec(style.clipPath);
        if (inset) { const [t = 0, r = t, b = t, l = r] = inset[1].split(' round')[0].trim().split(/\s+/).map(part => (part.endsWith('%') ? parseFloat(part) : 0)); if (t + b >= 98 || r + l >= 98) cut = true; }
      }
      if (tiny) continue; // written for screen readers
      if (waiting) { turns.push(text); continue; }
      const onScreen = box.bottom > 0 && box.top < innerHeight, aside = box.right <= 0 || box.left >= innerWidth;
      // A tool may keep its buttons back until there's something to do. An enquiry form never may.
      const tool = el.closest('button,[role="button"],label,output,form') && !el.closest('[data-palate-ask]');
      if (opacity < 0.1 || cut || unseen) (tool ? tools : hidden).push(text);
      else if (onScreen && !aside) { shown.push(text); if (el.closest('h1,h2,h3,h4,h5,h6,p,blockquote,dd')) prose.push(text); if (el.closest('h1,h2,h3,h4,h5,h6')) heads.push(text); if (el.closest('a[href],button,[role="button"]')) acts.push(text); }
    }
    return { shown, hidden, turns, prose, heads, acts, tools };
  },
  /** Every word the page was written with, seen or not. A tool's own buttons, and a bar that slides in with links found elsewhere on the page, are right to wait for a script. */
  written: () => { const all = [], elsewhere = bar => [...bar.querySelectorAll('a[href]')].every(link => [...document.querySelectorAll('a[href]')].some(other => other.href === link.href && !bar.contains(other) && (!other.checkVisibility || other.checkVisibility()))), waits = el => { if (el.closest('[data-palate-ask]')) return false; for (let up = el; up; up = up.parentElement) if (up.matches('button,[role="button"],label,output,form') || (getComputedStyle(up).position === 'fixed' && elsewhere(up))) return true; return false; }, walk = document.createTreeWalker(document.querySelector('main') || document.body, NodeFilter.SHOW_TEXT); while (walk.nextNode()) if (!waits(walk.currentNode.parentElement)) all.push(walk.currentNode.data.replace(/\s+/g, ' ').trim()); return all; },
  /**
   * Forms people get in touch with, marked so nothing excuses them: somewhere to type an email, a phone
   * number or a message, or a form that sends what's typed. A search box, a slider or a calculator isn't one.
   */
  asks: () => {
    const typed = 'textarea,input:not([type]),input[type="text"],input[type="email"],input[type="tel"]', homes = new Map();
    const drawn = el => !el.checkVisibility || el.checkVisibility(), named = el => (el.labels?.[0]?.textContent || el.getAttribute('aria-label') || el.placeholder || el.value || el.textContent || el.name || 'a field').replace(/\s+/g, ' ').trim().slice(0, 40);
    for (const field of document.querySelectorAll(typed)) {
      const box = field.getBoundingClientRect(); // a trap for robots is kept off the screen, out of reach, or a pixel wide
      if (field.tabIndex < 0 || field.closest('[aria-hidden="true"],[role="search"]') || (drawn(field) && (box.width <= 2 || box.height <= 2 || box.right < -200))) continue;
      const home = field.form || field.closest('fieldset,[role="group"],section,article') || document.querySelector('main') || document.body; homes.set(home, [...(homes.get(home) || []), field]);
    }
    return [...homes].filter(([home, fields]) => fields.length > 1 || home.matches('form[action],form[method],form[data-netlify],form[netlify]') || fields.some(field => /^(?:email|tel|textarea)$/.test(field.type) || /name|email|tel/.test(field.autocomplete))).map(([home, fields], index) => {
      home.setAttribute('data-palate-ask', String(index));
      const opens = Boolean(home.closest('dialog,[role="dialog"],[popover],[hidden],[inert],[aria-hidden="true"],details:not([open])')) || (() => { for (let up = home; up; up = up.parentElement) if (getComputedStyle(up).position === 'fixed') return true; return false; })();
      const buttons = [...home.querySelectorAll('button,input[type="submit"],[role="button"]')].filter(item => item.type !== 'reset');
      const items = [...fields.map(el => ({ el, kind: 'field' })), ...buttons.map(el => ({ el, kind: 'button' }))].map(({ el, kind }, at) => { const id = `a${index}-${at}`; el.setAttribute('data-palate-need', id); return { id, kind, name: named(el), drawn: drawn(el) }; });
      return { opens, items };
    });
  },
  signature: () => {
    const all = [...document.querySelectorAll('[data-signature]')], el = all[0];
    if (!el) return null;
    const box = el.getBoundingClientRect();
    return { name: el.dataset.signature, count: all.length, top: box.top + scrollY, height: box.height, width: box.width };
  },
  /** Where the parts of the moment that stay put are sitting. */
  stuck: () => [...document.querySelectorAll('[data-signature], [data-signature] *')].filter(item => getComputedStyle(item).position === 'sticky').map(item => item.getBoundingClientRect().top),
  stuckAll: () => [...document.querySelectorAll('body *')].filter(item => /sticky|fixed/.test(getComputedStyle(item).position)).slice(0, 40).map(item => item.getBoundingClientRect().top),
  /** What the moment says about itself: its text, its values, its state. Changes when it answers a visitor. */
  state: () => { const el = document.querySelector('[data-signature]'); return [el, ...el.querySelectorAll('*')].map(item => `${item.getAttribute('aria-valuenow') || ''}${item.getAttribute('aria-pressed') || ''}${item.getAttribute('aria-expanded') || ''}${item.checked ?? ''}${item.children.length ? '' : item.textContent}`).join('|'); },
  /** Where to take hold of it: the things made for it first, then its middle. */
  grips: () => {
    const el = document.querySelector('[data-signature]'), points = [];
    for (const item of [...el.querySelectorAll('[data-motion="handle"],[role="slider"],input[type="range"],[draggable="true"],canvas'), el]) { const box = item.getBoundingClientRect(), top = Math.max(0, box.top), bottom = Math.min(innerHeight, box.bottom); if (box.width > 10 && bottom - top > 10) points.push({ x: Math.max(4, box.left) + Math.min(box.width, innerWidth) * 0.4, y: (top + bottom) / 2, reach: Math.min(box.width * 0.4, innerWidth * 0.4) }); }
    for (const item of el.querySelectorAll('button,summary,label,[role="button"],[role="tab"]')) { const box = item.getBoundingClientRect(); if (box.width > 10 && box.top > 0 && box.bottom < innerHeight && !(item.control?.checked)) points.push({ x: box.left + box.width / 2, y: box.top + box.height / 2, tap: true }); }
    return points.slice(0, 5);
  },
  /** The headings a person is meant to see. `drawn` is false for one this screen leaves out altogether. */
  headings: () => [...document.querySelectorAll('main :is(h1,h2,h3)')].slice(0, 30).map((el, index) => {
    if (el.closest('[hidden],[inert],[aria-hidden="true"],dialog:not([open]),details:not([open]),[role="tabpanel"],[role="menu"],[popover]')) return null;
    const own = el.getBoundingClientRect(), text = el.textContent.replace(/\s+/g, ' ').trim(), drawn = !el.checkVisibility || el.checkVisibility(); if (!text || (drawn && (own.width <= 2 || own.height <= 2))) return null;
    el.setAttribute('data-palate-need', `h${index}`); return { id: `h${index}`, name: text.slice(0, 60), drawn };
  }).filter(Boolean),
  /** Everywhere on the page that something might show itself. */
  places: ids => ids.map(id => {
    const el = document.querySelector(`[data-palate-need="${id}"]`); if (!el) return [];
    const own = el.getBoundingClientRect(); let stage = el; while (stage && getComputedStyle(stage).position !== 'sticky') stage = stage.parentElement;
    const middle = own.top + scrollY - innerHeight / 2 + own.height / 2, box = stage?.parentElement.getBoundingClientRect(), top = box ? box.top + scrollY : 0, room = box ? Math.max(0, box.height - innerHeight) : 0;
    return stage ? [0, 0.2, 0.4, 0.6, 0.8, 1].map(part => top + room * part) : [middle, middle - innerHeight * 0.3, middle + innerHeight * 0.3];
  }),
  /** The part of each that is on the screen now. */
  boxes: ids => ids.map(id => { const box = document.querySelector(`[data-palate-need="${id}"]`)?.getBoundingClientRect(); if (!box) return null; const x = Math.max(0, box.left), y = Math.max(0, box.top), width = Math.min(innerWidth, box.right) - x, height = Math.min(innerHeight, box.bottom) - y; return width > 2 && height > Math.min(box.height, innerHeight) * 0.5 ? { x, y, width, height } : null; }),
  reach: () => { const el = document.querySelector('[data-signature]'), all = [el, ...el.querySelectorAll('button,input,select,textarea,summary,[tabindex],[contenteditable]')].filter(item => item.tabIndex >= 0 && !item.disabled); all.slice(0, 5).forEach((item, index) => { item.dataset.palateReach = String(index); }); return Math.min(5, all.length); },
  focus: index => document.querySelector(`[data-palate-reach="${index}"]`)?.focus({ preventScroll: true }),
  /** How the page is set up to move: its times, its curves, and whether anything in it moves at all. */
  system: () => {
    const times = new Set(), curves = new Set(), touched = new Set(), touchedCurves = new Set(), split = text => text.split(/,(?![^(]*\))/).map(part => part.trim());
    for (const el of document.querySelectorAll('body *')) {
      const style = getComputedStyle(el);
      if (style.transitionProperty !== 'none') split(style.transitionDuration).forEach((time, i) => { if (parseFloat(time) > 0) { const curve = split(style.transitionTimingFunction)[i % split(style.transitionTimingFunction).length]; times.add(time); curves.add(curve); if (el.matches('a,button,input,select,textarea,summary,[role="button"]')) { touched.add(time); touchedCurves.add(curve); } } });
      if (style.animationName !== 'none' && (style.animationTimeline ?? 'auto') === 'auto') split(style.animationDuration).forEach((time, i) => { if (parseFloat(time) > 0) { times.add(time); curves.add(split(style.animationTimingFunction)[i % split(style.animationTimingFunction).length]); } });
    }
    // A scene after the main part counts too. The bar at the top is on every page, so it says nothing about this one.
    const bar = el => el.closest('header,nav,[role="banner"]'), moving = document.getAnimations().filter(item => item.effect?.target && !bar(item.effect.target)).length;
    curves.delete('linear');
    return { times: [...times], curves: [...curves], touched: [...touched], touchedCurves: [...touchedCurves], moving: moving + [...document.querySelectorAll('[data-signature],[data-motion="pin"],[data-motion="handle"]')].filter(el => !bar(el)).length, scroll: 'animationTimeline' in document.documentElement.style };
  },
  // Nothing is tapped while this runs, so every shift counts. (Chrome marks early ones as "recent input".)
  watch: () => {
    const log = (window.__palateMotion = { frames: [], shift: 0, worst: null, session: 0, last: 0, first: 0 });
    new PerformanceObserver(list => { for (const entry of list.getEntries()) { if (entry.startTime - log.last > 1000 || entry.startTime - log.first > 5000) { log.session = 0; log.first = entry.startTime; } log.last = entry.startTime; log.session += entry.value; if (log.session > log.shift) { log.shift = log.session; const node = entry.sources?.[0]?.node; log.worst = (node?.nodeType === 3 ? node.parentElement : node)?.textContent?.trim().replace(/\s+/g, ' ').slice(0, 50) || null; } } }).observe({ type: 'layout-shift', buffered: true });
    let before = 0; const step = time => { if (before) log.frames.push(time - before); before = time; requestAnimationFrame(step); }; requestAnimationFrame(step);
  },
  start: () => { window.__palateMotion.frames.length = 0; },
  log: () => window.__palateMotion,
  playing: () => [...document.querySelectorAll('video')].filter(item => !item.paused && !item.ended).length,
};

async function glide(page, to) {
  const { at } = await page.run(inPage.size), steps = Math.max(1, Math.round(Math.abs(to - at) / 90));
  for (let i = 1; i <= steps; i++) { await page.run(inPage.scroll, at + ((to - at) * i) / steps); await wait(12); }
}
/** Reads the whole page as a visitor would, top to bottom, and collects what could be read. */
async function read(page) {
  await page.run(inPage.asks);
  const shown = new Set(), kinds = { prose: new Set(), heads: new Set(), acts: new Set() }, pass = async (step, pause) => {
    const { height, view } = await page.run(inPage.size);
    for (let y = 0; ; y += view * step) {
      await page.run(inPage.scroll, y); await wait(pause);
      const words = await page.run(inPage.words); for (const text of words.shown) shown.add(text); for (const kind of Object.keys(kinds)) for (const text of words[kind]) kinds[kind].add(text);
      if (y >= height - view) break;
    }
    await wait(700); const last = await page.run(inPage.words), unseen = list => list.filter(text => !shown.has(text));
    const idle = unseen([...last.tools, ...last.turns]);
    return { hidden: unseen(last.hidden), idle, there: [...last.hidden, ...last.turns], slow: unseen(last.hidden).length + idle.length > 0 };
  };
  let { hidden, idle, slow, there } = await pass(0.45, 110);
  // Read too fast, a slow reveal looks like a missing one. Go again at the pace of a person before saying so.
  if (slow) ({ hidden, idle, there } = await pass(0.25, 900));
  return { shown, ...kinds, hidden, idle, there };
}

/** Tries the moment every way a visitor might, and reports which of them visibly do something. */
async function moment(page, touch) {
  const sign = await page.run(inPage.signature); if (!sign) return null;
  const { view, height } = await page.run(inPage.size), shot = async () => decode(await page.shot());
  const ways = {}, start = Math.max(0, Math.min(sign.top, height - view));
  await glide(page, start); await wait(900);
  const first = await shot(); await wait(500); const later = await shot();
  ways.alone = difference(first, later);
  // Scrolling: what moved beyond the page simply going past, or staying put.
  const room = Math.min(height - view, sign.top + Math.max(0, sign.height - view * 0.3)), gap = 300; let most = 0;
  for (const share of [0.05, 0.2, 0.35, 0.5, 0.65, 0.8]) {
    const y = start + (room - start) * share; if (y + gap > height - view) break;
    await glide(page, y); await wait(80); const a = await shot(), were = await page.run(inPage.stuck); await page.run(inPage.scroll, y + gap); await wait(120); const b = await shot(), are = await page.run(inPage.stuck);
    const inside = { from: Math.max(0, Math.round(sign.top - y)), to: Math.round(sign.top + sign.height - y - gap) };
    // Going past, staying put, or a pinned part letting go halfway: none of those is the moment moving.
    const shifts = new Set([0, gap, ...were.map((top, index) => Math.round(top - are[index])).filter(by => by > 0 && by < gap)]);
    most = Math.max(most, Math.min(...[...shifts].map(shift => difference(a, b, { ...inside, shift }))));
  }
  ways.scroll = Math.max(0, most - ways.alone);
  await glide(page, start); await wait(500);
  const press = touch
    ? (type, x, y) => page.call('Input.dispatchTouchEvent', { type: { down: 'touchStart', move: 'touchMove', up: 'touchEnd' }[type], touchPoints: type === 'up' ? [] : [{ x, y }] })
    : (type, x, y) => page.call('Input.dispatchMouseEvent', { type: { down: 'mousePressed', move: 'mouseMoved', up: 'mouseReleased' }[type], x, y, button: 'left', buttons: type === 'up' ? 0 : 1, clickCount: 1 });
  const answers = async act => { const before = await page.run(inPage.state), a = await shot(); await act(); await wait(500); const b = await shot(), after = await page.run(inPage.state), changed = difference(a, b); return changed > Math.max(SEEN, ways.alone * 1.6) || (before !== after && changed > SEEN / 4) ? changed : 0; };
  ways.drag = 0; ways.tap = 0; ways.hover = 0;
  for (const grip of await page.run(inPage.grips)) {
    if (grip.tap) { if (!ways.tap) ways.tap = await answers(async () => { await press('down', grip.x, grip.y); await press('up', grip.x, grip.y); }); continue; }
    if (!touch && !ways.hover) ways.hover = await answers(async () => { for (let i = 0; i <= 12; i++) { await page.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: grip.x + (grip.reach * i) / 12, y: grip.y + i }); await wait(16); } });
    if (!ways.drag) ways.drag = await answers(async () => { await press('down', grip.x, grip.y); for (let i = 1; i <= 16; i++) { await press('move', grip.x + (grip.reach * i) / 16, grip.y); await wait(16); } await wait(120); await press('up', grip.x + grip.reach, grip.y); });
  }
  // Anything a hand can move, a keyboard has to reach as well.
  if (!touch && (ways.drag || ways.tap || ways.hover)) {
    ways.keys = 0; const press1 = async (key, code, text) => { for (const type of [text ? 'keyDown' : 'rawKeyDown', 'keyUp']) await page.call('Input.dispatchKeyEvent', { type, key, code: key === ' ' ? 'Space' : key, windowsVirtualKeyCode: code, ...(text && type === 'keyDown' ? { text } : {}) }); await wait(30); };
    const reachable = await page.run(inPage.reach);
    for (let index = 0; index < reachable && !ways.keys; index++) for (const [key, code, text, times] of [['ArrowLeft', 37, '', 5], ['ArrowRight', 39, '', 5], ['Enter', 13, '\r', 1], [' ', 32, ' ', 1]]) {
      if (!ways.keys) ways.keys = await answers(async () => { await page.run(inPage.focus, index); for (let i = 0; i < times; i++) await press1(key, code, text); });
    }
  }
  if (ways.hover && ways.drag) ways.drag = ways.drag > ways.hover * 0.5 ? ways.drag : 0;
  let stuck = false;
  if (touch) { // A finger that lands on the moment has to be able to carry on down the page.
    await glide(page, start); await wait(200); const [grip] = await page.run(inPage.grips), from = (await page.run(inPage.size)).at;
    if (grip && height - view - from > 150) { await page.call('Input.synthesizeScrollGesture', { x: Math.round(grip.x), y: Math.round(grip.y), yDistance: -240, gestureSourceType: 'touch', speed: 900 }); await wait(250); stuck = (await page.run(inPage.size)).at - from < 60; }
  }
  return { ...sign, ways: Object.fromEntries(Object.entries(ways).map(([way, amount]) => [way, Math.round(amount * 1000) / 10])), works: Object.entries(ways).filter(([, amount]) => amount > SEEN / 4).filter(([way, amount]) => way === 'drag' || way === 'tap' || way === 'hover' || way === 'keys' || amount > SEEN).map(([way]) => way), stuck };
}

/**
 * How much the screen changes with nobody touching it. Something that sways can be back where it was for a
 * second picture, so there are four, at gaps with nothing in common, and every pair is compared.
 */
async function stirs(page) {
  const shots = [decode(await page.shot())]; let most = 0;
  for (const gap of [370, 610, 230]) { await wait(gap); const now = decode(await page.shot()); most = Math.max(most, ...shots.map(shot => difference(shot, now))); shots.push(now); }
  return most;
}
/** Whether anything on the page moves as it's scrolled, beyond the page itself going past, or by itself. */
async function moves(page) {
  const { height, view } = await page.run(inPage.size), gap = 200;
  await wait(900); if ((await stirs(page)) > SEEN / 3) return true;
  for (let y = 0; y + gap <= height - view; y += view * 0.5) {
    await glide(page, y); await wait(60); const a = decode(await page.shot()), were = await page.run(inPage.stuckAll); await page.run(inPage.scroll, y + gap); await wait(60); const b = decode(await page.shot()), are = await page.run(inPage.stuckAll);
    const shifts = new Set([0, gap, ...were.map((top, index) => Math.round(top - are[index])).filter(by => by > 0 && by < gap)]);
    if (Math.min(...[...shifts].map(shift => difference(a, b, { shift, from: 90 }))) > SEEN) return true;
  }
  return false;
}
/** The page for someone who asked for less movement: what still moves by itself, and what can be read. */
async function less(page) {
  await wait(900); let restless = 0;
  const sign = await page.run(inPage.signature), { height, view } = await page.run(inPage.size);
  for (const y of new Set([0, ...(sign ? [Math.min(sign.top, height - view)] : [])])) { await page.run(inPage.scroll, y); await wait(700); restless = Math.max(restless, await stirs(page)); }
  return { sign, restless, playing: await page.run(inPage.playing), ...(await read(page)), forms: await forms(page) };
}

const ALBUM = '.palate/motion';
const RESTS = {
  'cut-words': [text => `Words are cut off when someone stops here: "${text}".`, 'Give the words room at this width, or move them out from inside the thing that crops them.'],
  'covered-words': [text => `Words sit underneath something: "${text}".`, 'Keep pictures and panels clear of the words at every point, not only at the start and the end.'],
  'crossed-words': [text => `A line runs through the words, so they look crossed out: "${text}".`, 'Route decoration around the words, or stop it before it reaches them. Check it on a phone. If they are meant to be crossed out, put them in an <s>.'],
  'half-shown': [text => `Someone who stops here sees this half shown: "${text}".`, 'Scrolling can decide when something appears, never how much of it. track() and pin() come to rest on a finished state by themselves.'],
  'half-picture': [text => `Someone who stops here sees part of a picture still covered (${text}).`, 'Use data-motion="uncover", which opens the whole picture once it is due.'],
  'empty-screen': [text => `Someone who stops here sees an almost empty screen (${text} of it is blank).`, 'Shorten the scene, or give the space back once it has finished. A phone needs its own shorter version: pin() takes one.'],
};
/** Which of these a visitor can really see somewhere on the page. Judged from pictures, not from styles. */
async function visible(page, ids) {
  const seen = new Set(), places = await page.run(inPage.places, ids);
  for (const [index, id] of ids.entries()) for (const [turn, y] of places[index].entries()) {
    if (seen.has(id)) break;
    await page.run(inPage.scroll, y); await wait(turn ? 1300 : 700);
    // Everything still in question that is on this screen, at once.
    const left = ids.filter(one => !seen.has(one)), boxes = await page.run(inPage.boxes, left), here = left.map((one, at) => ({ one, ...boxes[at] })).filter(item => item.width);
    (await showing(page, here.map(item => ({ ...item, selector: `[data-palate-need="${item.one}"]` })))).forEach((yes, at) => { if (yes) seen.add(here[at].one); });
  }
  return seen;
}
async function headings(page) {
  const all = await page.run(inPage.headings), drawn = all.filter(item => item.drawn), seen = await visible(page, drawn.map(item => item.id));
  return { seen: drawn.filter(item => seen.has(item.id)).map(item => item.name), lost: drawn.filter(item => !seen.has(item.id)).map(item => item.name), out: all.filter(item => !item.drawn).map(item => item.name) };
}
async function forms(page) {
  const all = await page.run(inPage.asks), seen = await visible(page, all.flatMap(form => form.items).filter(item => item.drawn).map(item => item.id));
  return all.map(form => ({ opens: form.opens, items: form.items.map(item => ({ ...item, seen: seen.has(item.id) })) }));
}
/** What's wrong with the enquiry forms: [sure, says] for each. `usual` is what the same visitor gets with everything working. */
function formFaults(list, where, usual = null) {
  const names = items => items.slice(0, 2).map(item => `"${item.name}"`).join(' and '), of = (form, kind) => form.items.filter(item => item.kind === kind), found = [];
  if (usual) {
    const now = list.flatMap(form => form.items).filter(item => item.seen);
    for (const form of usual) {
      const lost = of(form, 'field').filter(item => item.seen && !now.some(other => other.kind === 'field' && other.name === item.name));
      if (lost.length) found.push([true, `An enquiry form can't be used ${where}: nobody can see ${names(lost)}.`]);
      else if (of(form, 'button').some(item => item.seen) && !now.some(item => item.kind === 'button')) found.push([true, `An enquiry form can't be sent ${where}: its button isn't there.`]);
    }
    return found;
  }
  for (const form of list) {
    const fields = of(form, 'field'), buttons = of(form, 'button'), any = items => !items.length || items.some(item => item.seen);
    if (any(fields) && any(buttons)) { const part = form.items.filter(item => item.drawn && !item.seen); if (part.length) found.push([false, `Part of an enquiry form can't be seen ${where}: ${names(part)}.`]); }
    else if (form.opens || !fields.some(item => item.drawn)) found.push([false, `There's an enquiry form that isn't on show ${where}. It may open from something. Open it, and check there's a way to get in touch that doesn't need a script.`]);
    else found.push([true, `Nobody can see ${any(fields) ? 'the button that sends an enquiry form' : 'an enquiry form'} ${where}: ${names(any(fields) ? buttons : fields)}.`]);
  }
  return found;
}

export async function motionCheck(project, options = {}) {
  try { return await measure(project, options); } catch (error) {
    if (error.code !== 'CHECK_FAILED' || !/did not answer|browser closed/.test(error.message)) throw error;
    return measure(project, options); // the browser itself stalled: one fresh one, and then it's a failure
  }
}
/** `parts` is for this check's own tests: a run of only some parts never passes. */
async function measure(project, { parts = null, tell = () => {} } = {}) {
  const built = confined(project, 'dist'), doing = part => !parts || parts.includes(part);
  if (!fs.existsSync(path.join(built, 'index.html'))) fail('There is no finished site to look at yet. Build it first (npm run build), then check again.', 'NO_BUILD');
  // A copy, so building again while this runs can't change the site underneath it. It's kept with the browser's own files, which are deleted however this ends.
  const browser = await openBrowser(), dist = path.join(fs.realpathSync(browser.folder), 'dist'); let pages, unread, site;
  try { fs.cpSync(built, dist, { recursive: true }); ({ pages, unread } = pagesOf(dist)); site = await serve(dist); } catch (error) { await browser.close(); throw error; }
  const problems = [], unsure = [], notes = [], measured = { pages: {} };
  const problem = (code, says, fix, page) => problems.push({ code, page, says, fix });
  // Pictures of the stops it found something at, so nobody has to go and find them.
  const album = confined(project, ALBUM); fs.rmSync(album, { recursive: true, force: true });
  const frame = (item, url, size) => { if (!item.frame) return undefined; fs.mkdirSync(album, { recursive: true }); const name = `${url.replace(/^\/|\/$/g, '').replace(/[^\w-]+/g, '-') || 'home'}-${size}-${item.y}.png`; fs.writeFileSync(path.join(album, name), item.frame); return `${ALBUM}/${name}`; };
  try {
    const visit = async (options, url, act, again = true) => {
      let page;
      try { page = await browser.newPage(options); await page.goto(site.origin + url); return await act(page); } catch (error) { if (!again || !/did not answer/.test(error.message)) throw error; } finally { await page?.close(); }
      return visit(options, url, act, false); // a tab can stall on a busy computer: one fresh try, never a pass
    };
    const phone = { width: 390, height: 844, touch: true }, desk = { width: 1280, height: 800 };

    // A minifier can fold a scroll timeline into a shorthand no browser accepts. The motion just isn't there.
    for (const name of listFiles(dist).filter(item => /\.(?:css|html)$/.test(item))) if (/animation:[^;{}]*(?:\b(?:view|scroll)\(|[\s,]--[\w-]+)/.test(fs.readFileSync(path.join(dist, name), 'utf8'))) { problem('lost-in-build', 'Some scroll animation was lost when the site was built, so visitors will never see it.', 'Write animation-name, animation-duration, animation-fill-mode and animation-timeline as separate lines instead of the animation shorthand, then build again.', name); break; }

    tell(`Looking at ${pages.length} ${pages.length === 1 ? 'page' : 'pages'}. This takes a few minutes.`);
    // How each page moves, and whether they agree.
    const times = new Set(), curves = new Set(), touched = new Set(), touchedCurves = new Set(), legal = url => /privacy|terms|legal|cookie|policy|conditions/.test(url);
    const systems = await Promise.all(pages.map(url => visit(desk, url, page => page.run(inPage.system))));
    for (const [index, url] of pages.entries()) {
      const system = systems[index]; measured.pages[url] = { times: system.times, curves: system.curves, moving: system.moving };
      for (const [all, found] of [[times, system.times], [curves, system.curves], [touched, system.touched], [touchedCurves, system.touchedCurves]]) for (const one of found) all.add(one);
    }
    // Good sites were measured at up to 5 speeds on their links and buttons, and up to 12 altogether.
    if (touched.size > LIMITS.times || touchedCurves.size > LIMITS.curves || times.size > LIMITS.allTimes || curves.size > LIMITS.allCurves) problem('no-system', `Links and buttons answer in too many different ways: ${touched.size} speeds and ${touchedCurves.size} curves. It reads as pieces from different sites.`, `Use the site's own motion times and curves (--motion-quick, --motion-settle, --motion-slow, --motion-ease) everywhere. Found: ${[...touched].join(', ')}.`);
    // Good sites leave a few plain pages alone, so this is only for the odd one out: most of the others move.
    const inner = pages.filter(url => url !== '/' && !legal(url)), quiet = []; for (const url of inner) if (!measured.pages[url].moving && !(await visit(desk, url, moves))) quiet.push(url);
    if (quiet.length < inner.length * 0.4) for (const url of quiet) notes.push({ code: 'still-page', page: url, says: 'This page sits still while the others move. That can be right, for a returns policy or a page about funerals. If it isn\'t on purpose, it feels like a different site.', fix: 'Add data-motion="arrive" to its main blocks, or give it a quiet echo of the signature moment.' });

    // The signature moment.
    if (doing('moment')) tell('Trying the signature moment with a mouse, a finger and the keyboard.');
    let home = null; if (doing('moment')) for (const url of pages) { const found = await visit(desk, url, page => page.run(inPage.signature)); if (found) { home = url; break; } }
    if (!home) { if (doing('moment')) problem('no-signature', 'There is no signature moment: nothing marked as the one thing people will remember.', 'Find it from the subject (references/interactive-motion.md), build it, and put data-signature="what it is" on it.'); }
    else {
      const [wide, small] = await Promise.all([visit(desk, home, page => moment(page, false)), visit(phone, home, page => moment(page, true))]);
      measured.signature = { page: home, name: wide.name, computer: wide.ways, phone: small?.ways };
      if (!wide.works.length) problem('dead-signature', `The signature moment ("${wide.name}") doesn't do anything a visitor would notice.`, 'Scroll it, drag it and wait: something large has to change. If it only works in one spot, put data-signature on the element that changes.', home);
      else if (!small?.works.length || (wide.works.includes('drag') && !wide.works.includes('scroll') && !small.works.includes('drag'))) problem('mouse-only', `The signature moment ("${wide.name}") works with a mouse and not with a finger. Most visitors are on a phone.`, 'Use pointer events, or handle() from src/motion/motion.ts, and give hover effects a scroll or tap version.', home);
      if (wide.works.some(way => ['drag', 'tap', 'hover'].includes(way)) && !wide.works.includes('keys') && (wide.works.includes('drag') || !wide.works.some(way => way === 'scroll' || way === 'alone'))) problem('no-keyboard', `The signature moment ("${wide.name}") can't be used from a keyboard, so some people can't use it at all.`, 'Use handle() from src/motion/motion.ts, or a real button or input. It has to take focus and answer the arrow keys, Enter or Space.', home);
      if (small?.stuck) problem('scroll-trap', 'On a phone, a finger that lands on the signature moment gets stuck and can\'t scroll past it.', 'Set touch-action: pan-y on it and only take sideways drags.', home);
    }

    // The words are never lost: with the script blocked, with scripting off, or once everything has run.
    if (doing('words')) for (const url of pages) {
      tell(`Reading ${url} with and without scripts, and with less movement.`);
      const quietly = { ...phone, block: ['*.js', '*.mjs', '*.js?*'] }, both = async page => ({ heads: await headings(page), forms: await forms(page) });
      const [wide, small, normal, blocked, off, calm] = await Promise.all([visit(desk, url, both), visit(phone, url, both), visit(phone, url, read), visit(quietly, url, async page => ({ ...(await read(page)), forms: await forms(page) })), visit({ ...phone, script: false }, url, async page => { await page.run(inPage.asks); return { written: await page.run(inPage.written), ...(await read(page)), forms: await forms(page) }; }), visit({ ...phone, reduced: true }, url, less)]);
      const written = new Set(off.written), count = list => [...list].join(' ').split(/\s+/).filter(Boolean).length, sample = list => [...list][0].slice(0, 60), more = list => (list.length > 1 ? `, and ${list.length - 1} more` : ''), doubt = (code, says, fix) => unsure.push({ code, page: url, says, fix });
      // An enquiry form is the one thing that has to work for everybody, script or no script.
      const FORM = 'Leave the form in the page, finished and visible, from the start. A script can make it nicer once it runs. Never make somebody wait for one to get in touch.', usual = small.forms;
      for (const [sure, says] of [...formFaults(wide.forms, 'on a computer'), ...formFaults(small.forms, 'on a phone'), ...formFaults(blocked.forms, 'if a script fails to load', usual), ...formFaults(off.forms, 'with scripts turned off', usual), ...formFaults(calm.forms, 'with less movement turned on', usual)]) (sure ? problems : unsure).push({ code: 'hidden-form', page: url, says, fix: FORM });
      // Words the visitor could read before, that were in the page all along, and can't be read now.
      const missing = other => { const all = [...other.shown].join(' '); return [...normal.shown].filter(text => written.has(text) && !all.includes(text)); };
      const heads = [[wide.heads, 'on a computer'], [small.heads, 'on a phone']].filter(([item]) => item.lost.length);
      if (heads.length) problem('stuck-hidden', `This headline is on the page and nobody can see it${heads.length === 1 ? ` ${heads[0][1]}` : ''}: "${heads[0][0].lost[0]}"${more(heads[0][0].lost)}.`, 'Something leaves it see-through, the same colour as what is behind it, or covered at every point. Start from the finished state and move into it.', url);
      else if (count(normal.hidden) > 3) problem('stuck-hidden', `Some words never appear, even after scrolling the whole page: "${sample(normal.hidden)}".`, 'Start from the finished state and move into it. Never leave something at opacity 0 waiting for a script.', url);
      else { const never = [...normal.hidden, ...normal.idle]; if (never.length) doubt('stuck-hidden', `This is on the page and never showed itself: "${sample(never)}"${more(never)}.`, 'If it waits for the visitor to do something, do that and check it appears. If not, start from the finished state and move into it.'); }
      // A headline the phone leaves out may have a shorter one in its place, or may just be gone.
      const dropped = small.heads.out.filter(text => wide.heads.seen.includes(text) && ![...normal.shown].join(' ').includes(text)); if (dropped.length) doubt('stuck-hidden', `A phone leaves this headline out: "${dropped[0]}"${more(dropped)}.`, 'Check that a phone says the same thing some other way. If not, show it.');
      for (const [other, when] of [[blocked, 'if a script fails to load'], [off, 'with scripts turned off']]) {
        // There and invisible is a fault. Left out altogether may be right, for a tool that only a script can run.
        const gone = missing(other), lost = gone.filter(text => other.there.includes(text));
        if (count(lost) > 3) { problem('hidden-without-script', `Words disappear ${when}: "${sample(lost)}".`, 'Hide something only from the same script that will show it, at the moment it runs, never from the stylesheet or an early script.', url); break; }
        if (gone.length) { doubt('hidden-without-script', `This isn't there ${when}: "${sample(gone)}"${more(gone)}.`, "That's right for a tool that only a script can run. Anything else has to be there without one."); break; }
      }
      if (calm.restless > SEEN / 2 || calm.playing) problem('ignores-reduced-motion', 'Someone who has asked their device for less movement still gets things moving by themselves.', 'Wrap it in @media (prefers-reduced-motion: no-preference), or use the parts in src/motion/motion.ts, which already do this. Show the finished state instead.', url);
      // Headlines and paragraphs have to be there. A still picture of a moving diagram may hold its labels, and nobody can read that from here.
      const gone = missing(calm), long = text => text.split(' ').length > 4, lost = gone.filter(text => normal.heads.has(text) || (normal.prose.has(text) && long(text))), little = gone.filter(text => long(text) || normal.prose.has(text) || normal.acts.has(text));
      if (lost.length || (calm.sign && calm.sign.height < 40)) problem('reduced-motion-loses-content', `Someone who asked for less movement loses part of the page${lost.length ? `: "${sample(lost)}"` : ''}.`, 'Give them the finished state of everything, not an empty space.', url);
      else if (little.length) doubt('reduced-motion-loses-content', `Someone who asked for less movement doesn't get some of the smaller words: "${sample(little)}"${more(little)}. They may be in a picture instead.`, 'Open the page with less movement turned on. Everything those words say has to be there some other way.');
    }

    // Where people stop, and the first thing a phone shows before anything has run or loaded.
    if (doing('rest')) for (const url of pages) {
      tell(`Stopping all the way down ${url}, on a phone and a computer.`);
      const sizes = [[phone, 'on a phone'], [{ width: 1440, height: 900 }, 'on a computer']];
      // Before any script has run, which is also what a slow connection shows for a while.
      const [first, ...stops] = await Promise.all([visit({ ...phone, block: ['*.js', '*.mjs', '*.js?*'] }, url, async page => { const frame = await page.shot(); return { ...emptiest(decode(frame)), frame, y: 0 }; }), ...sizes.map(([size]) => visit(size, url, page => rests(page, inPage)))]);
      measured.pages[url].firstFrameEmpty = `${Math.round(first.share * 100)}%`;
      if (first.share > EMPTY) (first.share > BARE ? problems : unsure).push({ code: 'blank-first-frame', page: url, says: `The first thing a phone shows is nearly blank (${Math.round(first.share * 100)}% empty) while the opening waits to start.`, fix: 'The opening has to be a finished picture before any script runs. Let the movement start from that, not from nothing.', look: [frame(first, url, 'phone-first')] });
      stops.forEach((faults, index) => { for (const code of Object.keys(RESTS)) for (const sure of [true, false]) {
        const same = faults.filter(item => item.code === code && item.sure === sure); if (!same.length) continue;
        const says = `${RESTS[code][0](same[0].text).replace(/\.$/, '')}, ${sizes[index][1]}, ${same[0].y} pixels down${same.length > 1 ? `, and ${same.length - 1} more like it` : ''}.`;
        (sure ? problems : unsure).push({ code, page: url, says, fix: `${RESTS[code][1]}${same[0].by ? ` What covers it is ${same[0].by}.` : ''}`, look: [...new Set(same.slice(0, 6).map(item => frame(item, url, index ? 'computer' : 'phone')).filter(Boolean))] });
      } });
    }

    // A mid-range phone: this computer slowed four times, scrolled with a finger. The best of up to three
    // runs, so a busy computer isn't mistaken for a slow site.
    const ride = url => visit(phone, url, async page => {
      await page.run(inPage.watch); await wait(600); await page.slow(4); await wait(400); await page.run(inPage.start);
      const { height, view } = await page.run(inPage.size), distance = Math.min(height - view, 7000);
      if (distance > 40) await page.call('Input.synthesizeScrollGesture', { x: 195, y: 500, yDistance: -distance, gestureSourceType: 'touch', speed: 1400, preventFling: true }, 120000);
      await page.slow(1); const log = await page.run(inPage.log), slow = log.frames.filter(time => time > 50).length;
      return { slow: log.frames.length ? slow / log.frames.length : 0, worst: Math.round(Math.max(0, ...log.frames)), shift: Math.round(log.shift * 1000) / 1000, moved: log.worst };
    });
    if (doing('speed')) for (const url of pages) {
      tell(`Scrolling ${url} on a slowed-down phone.`);
      let best = null, still = { slow: 0, worst: 0 };
      for (let run = 0; run < 3; run++) {
        const result = await ride(url);
        if (!best || result.slow < best.slow) best = { ...result, shift: best ? Math.min(best.shift, result.shift) : result.shift };
        if (best.slow <= LIMITS.slowFrames && best.worst <= LIMITS.worstFrame) break;
        still = await ride(STILL); // the same ride on a page that does nothing
      }
      const wide = await visit(desk, url, async page => { await page.run(inPage.watch); await glide(page, (await page.run(inPage.size)).height); await wait(400); return (await page.run(inPage.log)); });
      const shift = Math.max(best.shift, Math.round(wide.shift * 1000) / 1000); Object.assign(measured.pages[url], { slowFrames: `${Math.round(best.slow * 100)}%`, worstFrame: best.worst, shift });
      const late = best.slow > LIMITS.slowFrames + still.slow || best.worst > LIMITS.worstFrame + still.worst;
      if (!late && (best.slow > LIMITS.slowFrames || best.worst > LIMITS.worstFrame)) unsure.push({ code: 'computer-busy', page: url, says: 'This computer is too busy right now to tell whether the page is smooth.', fix: 'Close what else is running, or wait a few minutes, and check again.' });
      else if (late) problem('stutters', `On an ordinary phone this page stutters: ${Math.round(best.slow * 100)}% of frames are late and the longest pause is ${best.worst} milliseconds.`, 'Move things with transform and opacity, read sizes once instead of on every scroll, and draw less on small screens. The parts in src/motion/motion.ts already do this.', url);
      if (shift > LIMITS.shift) problem('jumps', `Things jump while the page is being read (${shift}, and 0.1 is the most allowed)${best.moved || wide.worst ? `, near "${best.moved || wide.worst}"` : ''}.`, 'Give images and anything that arrives late its size from the start, and animate transform instead of height, top or margin.', url);
    }
  } catch (error) {
    if (error.code) throw error;
    fail(`The motion check stopped partway, so it has not passed: ${error.message}`, 'CHECK_FAILED');
  } finally { site.close(); await browser.close(); }
  // Three answers. `ok` is null when it couldn't tell, which is neither a pass nor a fail.
  const verdict = problems.length ? 'fail' : unsure.length ? 'could not tell' : parts ? 'only part of it was checked' : 'pass';
  const next = unsure.length ? `It couldn't tell about ${unsure.length === 1 ? 'one thing' : `${unsure.length} things`}. Look at each one, starting with the pictures under "look", and decide: if a visitor who stopped there would think it was finished, it's fine, and if not, use the fix. Say what you saw. Don't report this as a pass until you've looked.` : undefined;
  return { ok: problems.length || (parts && !unsure.length) ? false : unsure.length ? null : true, verdict, next, scope: 'motion', pages, notLookedAt: unread, problems, unsure, notes, measured, judge: measured.signature ? `This measured that "${measured.signature.name}" works. It can't say whether it's worth remembering. Ask: could a different business use it unchanged? If so, it isn't the moment yet.` : undefined };
}
