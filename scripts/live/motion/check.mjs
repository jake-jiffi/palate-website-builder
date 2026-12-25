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
import { rests, showing, emptiest, EMPTY } from './rest.mjs';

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
    const shown = [], hidden = [], turns = [], prose = [];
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
        const inset = /^inset\(([^)]*)\)/.exec(style.clipPath);
        if (inset) { const [t = 0, r = t, b = t, l = r] = inset[1].split(' round')[0].trim().split(/\s+/).map(part => (part.endsWith('%') ? parseFloat(part) : 0)); if (t + b >= 98 || r + l >= 98) cut = true; }
      }
      if (tiny) continue; // written for screen readers
      if (waiting) { turns.push(text); continue; }
      const onScreen = box.bottom > 0 && box.top < innerHeight, aside = box.right <= 0 || box.left >= innerWidth;
      if (opacity < 0.1 || cut || unseen) { if (!el.closest('button,[role="button"],label,output,form')) hidden.push(text); } else if (onScreen && !aside) { shown.push(text); if (el.closest('h1,h2,h3,h4,h5,h6,p,blockquote,dd')) prose.push(text); }
    }
    return { shown, hidden, turns, prose };
  },
  /** Every word the page was written with, seen or not. Buttons that only a script can work, and bars that slide in, are right to wait for it. */
  written: () => { const all = [], waits = el => { for (let up = el; up; up = up.parentElement) if (up.matches('button,[role="button"],label,output,form') || getComputedStyle(up).position === 'fixed') return true; return false; }, walk = document.createTreeWalker(document.querySelector('main') || document.body, NodeFilter.SHOW_TEXT); while (walk.nextNode()) if (!waits(walk.currentNode.parentElement)) all.push(walk.currentNode.data.replace(/\s+/g, ' ').trim()); return all; },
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
  /** The headings a person is meant to see, and everywhere on the page each one might show itself. */
  headings: () => [...document.querySelectorAll('main :is(h1,h2,h3)')].slice(0, 30).map((el, index) => {
    el.dataset.palateHeading = String(index);
    if (el.closest('[hidden],[inert],[aria-hidden="true"],dialog:not([open]),details:not([open]),[role="tabpanel"],[role="menu"],[popover]') || (el.checkVisibility && !el.checkVisibility())) return null;
    const own = el.getBoundingClientRect(), text = el.textContent.replace(/\s+/g, ' ').trim(); if (!text || own.width <= 2 || own.height <= 2) return null;
    let stage = el; while (stage && getComputedStyle(stage).position !== 'sticky') stage = stage.parentElement;
    const middle = own.top + scrollY - innerHeight / 2 + own.height / 2, box = stage?.parentElement.getBoundingClientRect(), top = box ? box.top + scrollY : 0, room = box ? Math.max(0, box.height - innerHeight) : 0;
    return { index, text: text.slice(0, 60), ys: stage ? [0, 0.2, 0.4, 0.6, 0.8, 1].map(part => top + room * part) : [middle, middle - innerHeight * 0.3, middle + innerHeight * 0.3] };
  }).filter(Boolean),
  heading: index => { const box = document.querySelector(`[data-palate-heading="${index}"]`).getBoundingClientRect(), x = Math.max(0, box.left), y = Math.max(0, box.top); return { x, y, width: Math.min(innerWidth, box.right) - x, height: Math.min(innerHeight, box.bottom) - y }; },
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
  const shown = new Set(), prose = new Set(), pass = async (step, pause) => {
    const { height, view } = await page.run(inPage.size);
    for (let y = 0; ; y += view * step) {
      await page.run(inPage.scroll, y); await wait(pause);
      const words = await page.run(inPage.words); for (const text of words.shown) shown.add(text); for (const text of words.prose) prose.add(text);
      if (y >= height - view) break;
    }
    await wait(700); const last = await page.run(inPage.words), unseen = list => list.filter(text => !shown.has(text));
    return { hidden: unseen(last.hidden), there: [...last.hidden, ...last.turns], slow: unseen([...last.hidden, ...last.turns]).length > 0 };
  };
  let { hidden, slow, there } = await pass(0.45, 110);
  // Read too fast, a slow reveal looks like a missing one. Go again at the pace of a person before saying so.
  if (slow) ({ hidden, there } = await pass(0.25, 900));
  return { shown, prose, hidden, there };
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

/** Whether anything on the page moves as it's scrolled, beyond the page itself going past, or by itself. */
async function moves(page) {
  const { height, view } = await page.run(inPage.size), gap = 200;
  await wait(900); const first = decode(await page.shot()); await wait(500); if (difference(first, decode(await page.shot())) > SEEN / 3) return true;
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
  for (const y of new Set([0, ...(sign ? [Math.min(sign.top, height - view)] : [])])) { await page.run(inPage.scroll, y); await wait(700); const a = decode(await page.shot()); await wait(600); restless = Math.max(restless, difference(a, decode(await page.shot()))); }
  return { sign, restless, playing: await page.run(inPage.playing), ...(await read(page)) };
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
/** `parts` is for this check's own tests: a run of only some parts never passes. */
/** Headings that are on the page and that nobody can see at any scroll position. */
async function unseen(page) {
  const lost = [];
  for (const { index, text, ys } of await page.run(inPage.headings)) {
    let seen = false;
    for (const [turn, y] of ys.entries()) { if (seen) break; await page.run(inPage.scroll, y); await wait(turn ? 1300 : 700); [seen] = await showing(page, [{ selector: `[data-palate-heading="${index}"]`, ...(await page.run(inPage.heading, index)) }]); }
    if (!seen) lost.push(text);
  }
  return lost;
}

export async function motionCheck(project, options = {}) {
  try { return await measure(project, options); } catch (error) {
    if (error.code !== 'CHECK_FAILED' || !/did not answer|browser closed/.test(error.message)) throw error;
    return measure(project, options); // the browser itself stalled: one fresh one, and then it's a failure
  }
}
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
      const [lostHeads, normal, blocked, off, calm] = await Promise.all([visit(desk, url, unseen), visit(phone, url, read), visit({ ...phone, block: ['*.js', '*.mjs', '*.js?*'] }, url, read), visit({ ...phone, script: false }, url, async page => ({ written: await page.run(inPage.written), ...(await read(page)) })), visit({ ...phone, reduced: true }, url, less)]);
      const written = new Set(off.written), count = list => [...list].join(' ').split(/\s+/).filter(Boolean).length, sample = list => [...list][0].slice(0, 60);
      // Words the visitor could read before, that were in the page all along, and can't be read now.
      const missing = other => { const all = [...other.shown].join(' '); return [...normal.shown].filter(text => written.has(text) && !all.includes(text)); };
      if (lostHeads.length) problem('stuck-hidden', `This headline is on the page and nobody can see it: "${lostHeads[0]}"${lostHeads.length > 1 ? `, and ${lostHeads.length - 1} more` : ''}.`, 'Something leaves it see-through, the same colour as what is behind it, or covered at every point. Start from the finished state and move into it.', url);
      else if (count(normal.hidden) > 3) problem('stuck-hidden', `Some words never appear, even after scrolling the whole page: "${sample(normal.hidden)}".`, 'Start from the finished state and move into it. Never leave something at opacity 0 waiting for a script.', url);
      for (const [other, when] of [[blocked, 'if a script fails to load'], [off, 'with scripts turned off']]) {
        // Left out on purpose, like a tool that only a script can run, is fine. There and invisible isn't.
        const lost = missing(other).filter(text => other.there.includes(text));
        if (count(lost) > 3) { problem('hidden-without-script', `Words disappear ${when}: "${sample(lost)}".`, 'Hide something only from the same script that will show it, at the moment it runs, never from the stylesheet or an early script.', url); break; }
      }
      if (calm.restless > SEEN / 2 || calm.playing) problem('ignores-reduced-motion', 'Someone who has asked their device for less movement still gets things moving by themselves.', 'Wrap it in @media (prefers-reduced-motion: no-preference), or use the parts in src/motion/motion.ts, which already do this. Show the finished state instead.', url);
      // Headlines and paragraphs have to be there. A still picture of a moving diagram may hold its labels, and nobody can read that from here.
      const gone = missing(calm).filter(text => text.split(' ').length > 4), lost = gone.filter(text => normal.prose.has(text));
      if (!lost.length && gone.length) unsure.push({ code: 'reduced-motion-loses-content', page: url, says: `Someone who asked for less movement doesn't get some of the smaller words: "${sample(gone)}". They may be in a picture instead.`, fix: 'Open the page with less movement turned on. Everything those words say has to be there some other way.' });
      if (lost.length || (calm.sign && calm.sign.height < 40)) problem('reduced-motion-loses-content', `Someone who asked for less movement loses part of the page${lost.length ? `: "${sample(lost)}"` : ''}.`, 'Give them the finished state of everything, not an empty space.', url);
    }

    // Where people stop, and the first thing a phone shows before anything has run or loaded.
    if (doing('rest')) for (const url of pages) {
      tell(`Stopping all the way down ${url}, on a phone and a computer.`);
      const sizes = [[phone, 'on a phone'], [{ width: 1440, height: 900 }, 'on a computer']];
      // Before any script has run, which is also what a slow connection shows for a while.
      const [first, ...stops] = await Promise.all([visit({ ...phone, block: ['*.js', '*.mjs', '*.js?*'] }, url, async page => emptiest(decode(await page.shot()))), ...sizes.map(([size]) => visit(size, url, page => rests(page, inPage)))]);
      measured.pages[url].firstFrameEmpty = `${Math.round(first.share * 100)}%`;
      if (first.share > EMPTY) problem('blank-first-frame', `The first thing a phone shows is nearly blank (${Math.round(first.share * 100)}% empty) while the opening waits to start.`, 'The opening has to be a finished picture before any script runs. Let the movement start from that, not from nothing.', url);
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
