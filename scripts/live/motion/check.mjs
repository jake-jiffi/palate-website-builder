// `palate.mjs motion check`: opens the built site in a real browser and measures how it moves. It can
// tell whether a signature moment is there, works by touch, respects a visitor who asked for less
// movement, holds up on a slow phone and never hides the words, and what a slow connection shows first.
// It cannot tell whether the moment belongs to this business, and says so.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { buildFingerprint, fail, confined, listFiles } from '../project.mjs';
import { HOW, idOf, keepRecord } from '../handover.mjs';
import { LEFT_OUT, openBrowser } from './browser.mjs';
import { NO_LINES, pressing, quietly } from './quiet.mjs';
import { decode, difference } from './pixels.mjs';
import { allowance, visitor, pointAt, judge, onlyChanged } from './words.mjs';
import { rests, emptiest, settled, EMPTY, BARE } from './rest.mjs';
import { lag, opening, MARK, NEAR, FILES } from './load.mjs';
import { size as weight } from '../audit/weight.mjs';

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
    // Words go out packed, as every host sends them. On a slow connection that's most of the difference.
    if (/^text\/|json|xml/.test(type) && /gzip/.test(request.headers['accept-encoding'] || '')) { const packed = gzipSync(fs.readFileSync(file)); response.writeHead(200, { 'content-type': type, 'content-encoding': 'gzip', 'content-length': packed.length, ...(file.endsWith('.html') && NO_LINES) }); response.end(packed); return; }
    response.writeHead(200, { 'content-type': type, 'content-length': size, 'accept-ranges': 'bytes', ...(file.endsWith('.html') && NO_LINES) }); fs.createReadStream(file).pipe(response);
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
/** Tries the moment every way a visitor might, and reports which of them visibly do something. Whatever is pressed, dragged or typed is done in a tab from `sealed`, where nothing gets out. */
async function moment(page, touch, sealed) {
  const sign = await page.run(inPage.signature); if (!sign) return null;
  const { view, height } = await page.run(inPage.size), shot = async () => decode(await page.shot());
  const ways = {}, start = Math.max(0, Math.min(sign.top, height - view));
  // Something may start as they reach it and finish by itself, and by the time it's been waited for it's over.
  // On the first screen, that's as the page opens. The page's own clock is all but stopped until the first picture is
  // taken: on a busy computer that picture can come after the whole thing has played, and a good moment looks dead.
  await page.call('Animation.enable').catch(() => {}); const clock = playbackRate => page.call('Animation.setPlaybackRate', { playbackRate }).catch(() => {});
  ways.arrival = 0; let opening = null; if (sign.top < view) { await clock(0.03); await page.goto(await page.run(() => location.href)); opening = await shot(); await clock(1); } if (opening) { await wait(1700); ways.arrival = difference(opening, await shot(), { from: Math.round(sign.top), to: Math.round(sign.top + sign.height) }); }
  if (sign.top > view * 0.5) { await page.run(inPage.scroll, Math.max(0, sign.top - view * 1.2)); await wait(900); }
  for (const share of sign.top > view * 0.5 ? [0.45, 0.1] : []) { const y = Math.min(height - view, sign.top - view * share); await clock(0.03); await page.run(inPage.scroll, y); await wait(60); const a = await shot(); await clock(1); await wait(1700); ways.arrival = Math.max(ways.arrival, difference(a, await shot(), { from: Math.max(0, Math.round(sign.top - y)), to: Math.round(sign.top + sign.height - y) })); }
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
  const tab = await sealed(); let stuck = false, outside = [];
  try { stuck = await handle(tab, touch, ways, start); outside = tab.outside(); } finally { await tab.close(); }
  return { ...sign, ways: Object.fromEntries(Object.entries(ways).map(([way, amount]) => [way, Math.round(amount * 1000) / 10])), works: Object.entries(ways).filter(([, amount]) => amount > SEEN / 4).filter(([way, amount]) => way === 'drag' || way === 'tap' || way === 'hover' || way === 'keys' || amount > SEEN).map(([way]) => way), stuck, outside };
}
/** The part of it that takes a hand: fills in `ways`, and says whether a finger gets stuck on it. */
async function handle(tab, touch, ways, start) {
  const { page } = tab;
  const { view, height } = await page.run(inPage.size), shot = async () => decode(await page.shot());
  // It opened a moment ago, and a scene plays itself in as it's reached. That isn't an answer to anybody's hand.
  const ready = async () => { await wait(600); await glide(page, start); await wait(900); await settled(page, 6000); }; await ready();
  const press = touch
    ? (type, x, y) => page.call('Input.dispatchTouchEvent', { type: { down: 'touchStart', move: 'touchMove', up: 'touchEnd' }[type], touchPoints: type === 'up' ? [] : [{ x, y }] })
    : (type, x, y) => page.call('Input.dispatchMouseEvent', { type: { down: 'mousePressed', move: 'mouseMoved', up: 'mouseReleased' }[type], x, y, button: 'left', buttons: type === 'up' ? 0 : 1, clickCount: 1 });
  const answers = async act => { const before = await page.run(inPage.state), a = await shot(); await act(); await wait(500);
    // It went to another page. That's a link, and not the moment answering, so it's put back for the next thing.
    if (!(await page.run(inPage.signature).catch(() => null))) { await tab.reopen(); await ready(); return 0; }
    await page.run(() => getSelection()?.removeAllRanges()); // a drag across words selects them, and that's the browser answering
    const b = await shot(), after = await page.run(inPage.state), changed = difference(a, b); return changed > Math.max(SEEN, ways.alone * 1.6) || (before !== after && changed > SEEN / 4) ? changed : 0; };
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
  return stuck;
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
async function less(page, sealed, time) {
  await wait(900); let restless = 0;
  const sign = await page.run(inPage.signature), { height, view } = await page.run(inPage.size);
  for (const y of new Set([0, ...(sign ? [Math.min(sign.top, height - view)] : [])])) { await page.run(inPage.scroll, y); await wait(700); restless = Math.max(restless, await stirs(page)); }
  return { sign, restless, playing: await page.run(inPage.playing), ...(await visitor(page, true, sealed, time)) };
}

const ALBUM = '.palate/motion';
const RESTS = {
  'cut-words': [text => `Words are cut off when someone stops here: "${text}".`, 'Give the words room at this width, or move them out from inside the thing that crops them.'],
  'covered-words': [text => `Words sit underneath something: "${text}".`, 'Keep pictures and panels clear of the words at every point, not only at the start and the end.'],
  'crossed-words': [text => `A line runs through the words, so they look crossed out: "${text}".`, 'Route decoration around the words, or stop it before it reaches them. Check it on a phone. If they are meant to be crossed out, put them in an <s>.'],
  'half-shown': [text => `Someone who stops here sees this half shown: "${text}".`, 'Scrolling can decide when something appears, never how much of it. track() and pin() come to rest on a finished state by themselves.'],
  'half-picture': [text => `Someone who stops here sees part of a picture still covered (${text}).`, 'Use data-motion="uncover", which opens the whole picture once it is due.'],
  'half-drawn': [text => `Someone who stops here sees a drawing left part done (${text}).`, 'Let the scroll decide when it starts, and let it finish by itself, the way data-motion="draw" does.'],
  'faded-words': [text => `Words are half faded under the edge of something that stays put: "${text}".`, 'Stop it staying put sooner, make it smaller, or keep the words clear of its edge. A softer edge is still an edge.'],
  'empty-column': [text => `Beside the part that stays put, the other column is nearly empty: ${text}.`, 'Bring the next step in as the last one leaves. If the space is the design, say so.'],
  'empty-screen': [text => `Someone who stops here sees an almost empty screen (${text} of it is blank).`, 'Shorten the scene, or give the space back once it has finished. A phone needs its own shorter version: pin() takes one.'],
};
const listed = all => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`);
/**
 * One fault is one thing to answer for. It's told by the worst place it's in, and every other place is named with the
 * words that are there, so nobody answers for one by looking at another.
 */
function onceEach(items) {
  const groups = new Map(); items.forEach((item, n) => { const key = item.same ? `${item.code}|${item.same}` : `${n}`; groups.set(key, [...(groups.get(key) || []), item]); });
  return [...groups].map(([key, all]) => {
    const [{ size, how, words, same, ...first }, ...rest] = [...all].sort((a, b) => (b.how || 0) - (a.how || 0)), pages = [...new Set([first.page, ...rest.map(item => item.page)])], kept = same ? { ...first, same: key } : first; if (!rest.length) return kept;
    const place = item => `${item.size || ''}${item.size && item.page !== first.page ? ', ' : ''}${item.page !== first.page ? `on ${item.page}` : ''}`, more = rest.slice(0, 8).map(item => (item.words ? `"${item.words}", ${place(item)}` : place(item))).filter(Boolean);
    return { ...kept, ...(pages.length > 1 && { pages }), look: [first, ...rest].flatMap(item => (item.look || []).slice(0, 2)).slice(0, 10), says: `${first.says} It's the same with ${listed(more)}${rest.length > 8 ? ` and ${rest.length - 8} more places` : ''}.`.replace("It's the same with on ", "It's the same on ").replace(/It's the same with (?=(?:on|at) )/, "It's the same ") };
  });
}
/** Three pages at a time, because most of the time goes on waiting. What was found is still gone through in order. */
async function together(list, act, then) {
  const jobs = []; let going = 0; const queue = [];
  const slot = () => new Promise(resolve => { if (going < 3) { going += 1; resolve(); } else queue.push(resolve); }), free = () => { const next = queue.shift(); if (next) next(); else going -= 1; };
  for (const item of list) jobs.push(slot().then(() => act(item)).finally(free));
  jobs.forEach(job => job.catch(() => {})); for (const [index, item] of list.entries()) await then(item, await jobs[index]);
}
export async function motionCheck(project, options = {}) {
  try { return await measure(project, options); } catch (error) {
    if (error.code !== 'BROWSER_LOST' && (error.code !== 'CHECK_FAILED' || !/did not answer/.test(error.message))) throw error;
    return measure(project, options); // the browser itself stalled: one fresh one, and then it's a failure
  }
}
/** `parts` is for this check's own tests: a run of only some parts never passes. Nor does a run of one `page`. `busy` is for them too: a computer too busy to time anything. `patience` is how long a whole site gets for looking again at pictures nobody seemed to see. */
async function measure(project, { parts = null, page: one = null, busy = false, patience = 30_000, tell = () => {}, over = () => false } = {}) {
  const built = confined(project, 'dist'), doing = part => !parts || parts.includes(part);
  if (!fs.existsSync(path.join(built, 'index.html'))) fail('There is no finished site to look at yet. Build it first (npm run build), then check again.', 'NO_BUILD');
  const build = buildFingerprint(project), found = pagesOf(built), only = one === null ? null : `/${String(one).replace(/^\/|\/$/g, '')}/`.replace('//', '/'), all = [...found.pages, ...found.unread];
  if (only && !all.includes(only)) fail(`There's no page at ${only} in the finished site. It has ${all.slice(0, 12).join(', ')}${all.length > 12 ? ` and ${all.length - 12} more` : ''}.`, 'NO_PAGE');
  const pages = only ? [only] : found.pages, unread = only ? all.filter(page => page !== only) : found.unread;
  // A copy, so building again while this runs can't change the site underneath it. It's kept with the browser's own files, which are deleted however this ends. A build just before it would have changed it, so it has to be the one that was asked about.
  const quiet = quietly(), browser = await openBrowser({ stop: request => quiet.stop(request) }), dist = path.join(fs.realpathSync(browser.folder), 'dist'); let site;
  try { fs.cpSync(built, dist, { recursive: true }); if (buildFingerprint(path.dirname(dist)) !== build) fail('The site was built again while this was starting, so nothing was looked at. Run it again.', 'CHECK_FAILED'); site = await serve(dist); quiet.origin = site.origin; } catch (error) { await browser.close(); throw error; }
  const hands = pressing(dist), sealed = (options, url) => () => hands.open(options, url); // for anything pressed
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
    const inner = pages.filter(url => url !== '/' && !legal(url)), quiet = []; await together(inner.filter(url => !measured.pages[url].moving), url => visit(desk, url, moves), (url, moving) => { if (!moving) quiet.push(url); });
    if (quiet.length < inner.length * 0.4) for (const url of quiet) notes.push({ code: 'still-page', page: url, says: 'This page sits still while the others move. That can be right, for a returns policy or a page about funerals. If it isn\'t on purpose, it feels like a different site.', fix: 'Add data-motion="arrive" to its main blocks, or give it a quiet echo of the signature moment.' });

    // The signature moment.
    if (doing('moment')) tell('Trying the signature moment with a mouse, a finger and the keyboard.');
    let home = null; if (doing('moment')) for (const url of pages) { const found = await visit(desk, url, page => page.run(inPage.signature)); if (found) { home = url; break; } }
    if (!home) { if (only) notes.push({ code: 'no-signature', page: only, says: 'The signature moment is on another page, or nowhere. Check the whole site to know.' }); else if (doing('moment')) problem('no-signature', 'There is no signature moment: nothing marked as the one thing people will remember.', 'Find it from the subject (references/design.md), build it, and put data-signature="what it is" on it.'); }
    else {
      const on = { wide: () => visit(desk, home, page => moment(page, false, sealed(desk, home))), small: () => visit(phone, home, page => moment(page, true, sealed(phone, home))) }; let [wide, small] = await Promise.all([on.wide(), on.small()]);
      const held = way => ['drag', 'tap', 'hover'].includes(way), byKeys = () => !wide.works.some(held) || wide.works.includes('keys') || (!wide.works.includes('drag') && wide.works.some(way => way === 'scroll' || way === 'alone')), byTouch = () => small.works.length && !(wide.works.includes('drag') && !wide.works.includes('scroll') && !small.works.includes('drag'));
      // Before anybody is told it doesn't work, it's tried once more, one at a time with nothing else going on.
      if (!wide.works.length || !byTouch() || !byKeys() || small.stuck) {
        const both = (one, two) => ({ ...one, ways: Object.fromEntries([...new Set([...Object.keys(one.ways), ...Object.keys(two.ways)])].map(way => [way, Math.max(one.ways[way] || 0, two.ways[way] || 0)])), works: [...new Set([...one.works, ...two.works])], stuck: one.stuck && two.stuck, outside: [...new Set([...one.outside, ...two.outside])] });
        wide = both(wide, await on.wide()); small = both(small, await on.small());
      }
      measured.signature = { page: home, name: wide.name, computer: wide.ways, phone: small?.ways };
      // What it needs may be somewhere else, and nothing pressed here is let out to get it. That's no fault of the site's.
      const reached = [...new Set([...wide.outside, ...(small?.outside || [])])], working = () => wide.works.length && small?.works.length;
      if (reached.length && !working()) unsure.push({ code: 'reaches-outside', page: home, says: `The signature moment ("${wide.name}") reaches ${reached.slice(0, 4).join(' and ')}, and Palate doesn't follow it there, so it couldn't be tried. Try it by hand, with a mouse, a finger and the keyboard, and ask the owner to as well.`, fix: 'If it works by hand, there is nothing to fix.', look: [] });
      else if (!wide.works.length) problem('dead-signature', `The signature moment ("${wide.name}") doesn't do anything a visitor would notice.`, 'Scroll it, drag it and wait: something large has to change. If it only works in one spot, put data-signature on the element that changes.', home);
      else if (!byTouch()) problem('mouse-only', `The signature moment ("${wide.name}") works with a mouse and not with a finger. Most visitors are on a phone.`, 'Use pointer events, or handle() from src/motion/motion.ts, and give hover effects a scroll or tap version.', home);
      if (!byKeys() && !reached.length) problem('no-keyboard', `The signature moment ("${wide.name}") can't be used from a keyboard, so some people can't use it at all.`, 'Use handle() from src/motion/motion.ts, or a real button or input. It has to take focus and answer the arrow keys, Enter or Space.', home);
      if (small?.stuck) problem('scroll-trap', 'On a phone, a finger that lands on the signature moment gets stuck and can\'t scroll past it.', 'Set touch-action: pan-y on it and only take sideways drags.', home);
    }

    // The words are never lost: with the script blocked, with scripting off, or once everything has run.
    const who = { small: phone, wide: desk, blocked: { ...phone, block: ['*.js', '*.mjs', '*.js?*'] }, off: { ...phone, script: false }, calm: { ...phone, reduced: true } }, told = new Set(), time = allowance(patience);
    if (doing('words')) await together(pages, async url => {
      tell(`Reading ${url} with and without scripts, and with less movement.`);
      const read = async names => Object.fromEntries(await Promise.all(names.map(async name => { const options = who[name]; return [name, await visit(options, url, name === 'calm' ? page => less(page, sealed(options, url), time) : page => visitor(page, !['blocked', 'off'].includes(name), sealed(options, url), time))]; })));
      const visitors = await read(Object.keys(who)); return { visitors, changed: await onlyChanged(visitors, () => read(['small', 'calm'])) };
    }, async (url, { visitors, changed }) => {
      const { calm } = visitors;
      const said = judge(visitors, told, changed); notes.push(...said.notes.map(note => ({ page: url, ...note })));
      const away = new Map(Object.values(visitors).flatMap(one => one.outside).map(one => [one.name, one.hosts])); for (const [name, hosts] of away) notes.push({ code: 'reaches-outside', page: url, says: `"${name}" reaches ${hosts.join(' and ')}, and Palate doesn't follow it there, so what it shows wasn't checked. Ask the owner to try it by hand.`, fix: 'Nothing to fix here.' });
      // A picture of each place, with a box round what's meant. For something that has gone, the page that still has it as well.
      await Promise.all(said.found.map(async item => {
        const spots = []; for (const one of item.wanted) if (spots.length < 3 && !spots.some(spot => Math.abs(spot.y - one.y) < 600)) spots.push({ y: one.y, near: item.wanted.filter(other => Math.abs(other.y - one.y) < 600) });
        const look = []; let guess = false; for (const { y, near } of spots) for (const name of [item.who, item.beside].filter(Boolean)) { const shot = await visit(who[name], url, page => pointAt(page, near, y)); if (name === item.who && shot.guess) guess = true; look.push(frame(shot, url, `${{ small: 'phone', wide: 'computer', blocked: 'phone-script-blocked', off: 'phone-no-script', calm: 'phone-less-movement' }[name]}-${item.sure ? 'fault' : 'look'}-${item.code}`)); }
        (item.sure ? problems : unsure).push({ code: item.code, page: url, says: `${item.says}${guess ? ' It has no place of its own here, so the picture shows about where it would be.' : ''}`, fix: item.fix, look });
      }));
      if (calm.restless > SEEN / 2 || calm.playing) problem('ignores-reduced-motion', 'Someone who has asked their device for less movement still gets things moving by themselves.', 'Wrap it in @media (prefers-reduced-motion: no-preference), or use the parts in src/motion/motion.ts, which already do this. Show the finished state instead.', url);
      if (calm.sign && calm.sign.height < 40) problem('reduced-motion-loses-content', 'Someone who asked for less movement loses the signature moment altogether.', 'Give them its finished state, not an empty space.', url);
    });

    // Where people stop, and the first thing a phone shows before anything has run or loaded.
    // Small phones are still sold and still handed down. Words are what gets cut on them, so that's all they're asked.
    const sizes = [[phone, 'on a phone', 'phone'], [{ width: 1440, height: 900 }, 'on a computer', 'computer'], [{ width: 360, height: 640, touch: true }, 'on a phone 360 wide', 'phone-360'], [{ width: 320, height: 568, touch: true }, 'on a small phone, 320 wide', 'phone-320']];
    if (doing('rest')) await together(pages, async url => {
      tell(`Stopping all the way down ${url}, on three phones and a computer.`);
      // Before any script has run, which is also what a slow connection shows for a while.
      return Promise.all([visit({ ...phone, block: ['*.js', '*.mjs', '*.js?*'] }, url, async page => { const frame = await page.shot(); return { ...emptiest(decode(frame)), frame, y: 0 }; }), ...sizes.map(([size], index) => visit(size, url, page => rests(page, inPage, { wordsOnly: index > 1 })))]);
    }, (url, [first, ...stops]) => {
      const before = new Set();
      measured.pages[url].firstFrameEmpty = `${Math.round(first.share * 100)}%`;
      if (first.share > EMPTY) (first.share > BARE ? problems : unsure).push({ code: 'blank-first-frame', page: url, says: `The first thing a phone shows is nearly blank (${Math.round(first.share * 100)}% empty) while the opening waits to start.`, fix: 'The opening has to be a finished picture before any script runs. Let the movement start from that, not from nothing.', look: [frame(first, url, 'phone-first')] });
      const built = stops.flatMap(faults => faults.built); if (built.length) notes.push({ code: 'pictures-in-layers', page: url, says: `Some pictures are mostly behind other pictures at every stop, such as ${built[0]}. That's how a drawing is built up, so they aren't counted.` });
      stops.forEach((faults, index) => { for (const code of Object.keys(RESTS)) for (const sure of [true, false]) {
        const same = faults.filter(item => item.code === code && item.sure === sure && !(index > 1 && before.has(`${code}|${item.text}`))).sort((a, b) => (b.how || 0) - (a.how || 0)); if (!same.length) continue; // said once, on the widest phone it happens on
        if (index !== 1) for (const item of same) before.add(`${code}|${item.text}`);
        const says = `${RESTS[code][0](same[0].text).replace(/\.$/, '')}, ${sizes[index][1]}, ${same[0].y} pixels down${same.length > 1 ? `, and ${same.length - 1} more like it` : ''}.`;
        (sure ? problems : unsure).push({ code, page: url, same: /^empty-/.test(code) ? null : same[0].by || same[0].text.split(',')[0], size: sizes[index][1], how: same[0].how || 0, words: /words|shown/.test(code) ? same[0].text : null, says, fix: `${RESTS[code][1]}${same[0].by ? ` What covers it is ${same[0].by}.` : ''}`, look: [...new Set(same.slice(0, 6).map(item => frame(item, url, sizes[index][2])).filter(Boolean))] });
      } });
    });

    // The first few seconds on a slow phone. By itself, because it's timed and photographed as it goes.
    const files = { left: FILES };
    if (doing('load')) for (const url of pages) {
      tell(`Opening ${url} on a slow phone connection.`);
      const { main, first, gap } = await opening({ newPage: options => browser.newPage(options) }, site.origin + url, phone, files), seconds = ms => (ms / 1000).toFixed(1), file = from => decodeURIComponent(path.basename(new URL(from).pathname));
      if (main) measured.pages[url].mainContent = `${seconds(main.at)} s`; if (first) measured.pages[url].firstWords = `${seconds(first)} s`; if (gap) measured.pages[url][{ empty: 'hole', held: 'heldByAColour', lost: 'pictureLost', drawings: 'drawings' }[gap.kind]] = `${seconds(gap.wait)} s`;
      const waits = gap?.asks, late = main && main.at > MARK - NEAR, same = waits && late && gap.kind !== 'lost' && gap.url && gap.url === main.url, look = waits ? [frame({ frame: gap.frame, y: 0 }, url, 'phone-loading')] : [];
      // On a swamped computer a wait of 1.6 seconds has read 3.8. A page with nothing on it shows its words in a fifth of a
      // second, so when even that is late, or the readings disagree, the times are said to be rough and nothing fails on them.
      const swamped = (late || waits) && (busy || (gap && gap.most - gap.least > 400) || os.loadavg()[0] > os.cpus().length * 12 || (await lag({ newPage: options => browser.newPage(options) }, site.origin + STILL, phone)) > 260), rough = swamped ? " This computer was too busy to time it well, so that could be out by a second or two. Run it again when it's quiet." : '';
      const SMALLER = 'Send phones a smaller copy of it (srcset, in WebP or AVIF), ask for it first with fetchpriority="high" and no loading="lazy", and don\'t wait for a script to show it.';
      if (late) {
        // One slow picture is one thing to answer for, so what holds its place is said here too.
        const what = main.url ? `${file(main.url)}${main.bytes ? `, ${weight(main.bytes)}` : ''}` : `the words "${main.words}"`, place = same ? (gap.kind === 'empty' ? ` The words are up after ${seconds(first)}, and its place is empty until it comes.` : ` The words are up after ${seconds(first)}, and a plain panel holds its place until it comes.`) : '', sure = main.at > MARK + NEAR && !swamped;
        const item = { code: 'late-opening', page: url, same: main.url || null, says: sure ? `This page opens too slowly on a slow phone connection. The main thing on the first screen (${what}) arrives after ${seconds(main.at)} seconds, and Google's mark for a good load is 2.5.${place}` : `This page may open too slowly on a real phone. On a slow connection here, the main thing on the first screen (${what}) arrived after ${seconds(main.at)} seconds. Google's mark for a good load is 2.5, and a real phone is often slower than this computer.${place}${rough}`, fix: main.url ? SMALLER : 'Have the words in the page itself, not written or uncovered by a script, and send fewer or smaller fonts, styles and scripts ahead of them.', look: same ? look : [] };
        (sure ? problems : unsure).push(item);
      }
      const named = gap?.url ? `, ${file(gap.url)},` : '';
      if (waits && !same && gap.kind === 'empty') unsure.push({ code: 'picture-hole', page: url, same: gap.url || null, says: `On a slow phone connection the words are up after ${seconds(first)} seconds and there's a hole${gap.shape ? ', and then only a flat shape,' : ''} where the main picture goes for ${gap.more ? 'more than ' : ''}${seconds(gap.wait)} seconds${gap.more ? '' : ' more'}.${rough}`, fix: 'Put a tiny blurred copy of the picture, or a colour from it, behind it as its background, and make the file smaller so it comes sooner.', look });
      else if (waits && !same && gap.kind === 'held') unsure.push({ code: 'late-picture', page: url, same: gap.url || null, says: `On a slow phone connection the words are up after ${seconds(first)} seconds and the main picture${named} after ${gap.more ? 'more than ' : ''}${seconds(gap.came)}. Until then there's only a plain panel in its place.${rough}`, fix: `Decide whether that's good enough to look at for ${seconds(gap.wait)} seconds. A tiny blurred copy of the picture in its place, or a smaller file, would settle it.`, look });
      else if (waits && gap.kind === 'drawings') unsure.push({ code: 'late-drawings', page: url, same: null, says: `On a slow phone connection the words are up after ${seconds(first)} seconds, and most of the detail in the first screen's drawings only after ${gap.more ? 'more than ' : ''}${seconds(gap.came)}. Look at the picture from before then: is it already a finished first frame?${rough}`, fix: 'If it is, say so and leave it. If the place is empty or only flat, put a finished first frame in the page itself, before any script runs.', look });
      else if (waits && !same) unsure.push({ code: 'picture-lost', page: url, same: gap.url || null, says: `On a slow phone connection the main picture is up after ${seconds(gap.up)} seconds. Then it's gone, or only a flat colour, at ${seconds(gap.from)}, and it ${gap.more ? `still isn't back at ${seconds(gap.came)}` : `comes back at ${seconds(gap.came)}`}.${rough}`, fix: "Leave the first picture where it is until what takes its place is ready to show, and change them over then.", look });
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
  } finally { site.close(); await hands.close(); await browser.close(); }
  for (const list of [problems, unsure]) list.splice(0, list.length, ...onceEach(list));
  // Three answers. `ok` is null when it couldn't tell, which is neither a pass nor a fail.
  const verdict = problems.length ? 'fail' : unsure.length ? 'could not tell' : parts ? 'only part of it was checked' : only ? `nothing wrong on ${only}, and the rest was not checked` : 'pass';
  const finding = sure => item => ({ code: item.code, pages: item.pages || [item.page?.startsWith('/') ? item.page : '/'], says: item.says, sure, ...(item.same && { same: item.same }) }), findings = [...problems.map(finding(true)), ...unsure.map(finding(false))]; [...problems, ...unsure].forEach((item, index) => { item.id = idOf(findings[index]); delete item.same; });
  if (!parts && !only && !over()) keepRecord(project, 'motion', build, { found: findings, alone: !browser.contained && quiet.alone() }); // what `verify` goes by, so never from one that ran out of time
  const next = unsure.length ? `It couldn't tell about ${unsure.length === 1 ? 'one thing' : `${unsure.length} things`}. Look at each one, starting with the pictures under "look", and decide: if a visitor who stopped there would think it was finished, it's fine, and if not, use the fix. Say what you saw. Don't report this as a pass until you've looked. ${HOW}${only ? ` Then check the whole site, without --page.` : ''}` : problems.length ? `Fix these. You can't wave one through. ${HOW}` : only && !problems.length ? `That was one page. Before you call the site done, run it once more without --page.` : undefined;
  return { ok: problems.length || (parts && !unsure.length) ? false : unsure.length || only ? null : true, verdict, next, scope: 'motion', ...(quiet.said() && { held: quiet.said() }), ...(browser.contained && { leftOut: LEFT_OUT }), pages, notLookedAt: unread, problems, unsure, notes, measured, judge: measured.signature ? `This measured that "${measured.signature.name}" works. It can't say whether it's worth remembering. Ask: could a different business use it unchanged? If so, it isn't the moment yet.` : undefined };
}
