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
import { rests, emptiest, EMPTY } from './rest.mjs';

const SEEN = 0.012; // the share of the picture that has to change before a person would notice
const LIMITS = { slowFrames: 0.08, worstFrame: 350, shift: 0.1, times: 6, curves: 6 };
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
    const shown = [], hidden = [];
    const walk = document.createTreeWalker(document.querySelector('main') || document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const text = walk.currentNode.data.replace(/\s+/g, ' ').trim(), el = walk.currentNode.parentElement;
      if (!text || !el || el.closest('script,style,noscript,template,[aria-hidden="true"],[hidden],[inert],dialog:not([open]),details:not([open]) > :not(summary),[role="tabpanel"],[role="menu"],[popover]')) continue;
      const range = document.createRange(); range.selectNodeContents(walk.currentNode);
      const box = range.getBoundingClientRect();
      if (!box.width || !box.height) { if (el.checkVisibility && !el.checkVisibility()) continue; }
      let opacity = 1, cut = false, tiny = false, unseen = getComputedStyle(el).visibility !== 'visible';
      for (let up = el; up; up = up.parentElement) {
        const style = getComputedStyle(up); opacity *= Number(style.opacity);
        const own = up.getBoundingClientRect();
        if (own.width <= 2 && own.height <= 2 && style.overflow !== 'visible') tiny = true;
        const inset = /^inset\(([^)]*)\)/.exec(style.clipPath);
        if (inset) { const [t = 0, r = t, b = t, l = r] = inset[1].split(' round')[0].trim().split(/\s+/).map(part => (part.endsWith('%') ? parseFloat(part) : 0)); if (t + b >= 98 || r + l >= 98) cut = true; }
      }
      if (tiny) continue; // written for screen readers
      const onScreen = box.bottom > 0 && box.top < innerHeight, aside = box.right <= 0 || box.left >= innerWidth;
      if (opacity < 0.1 || cut || unseen) hidden.push(text); else if (onScreen && !aside) shown.push(text);
    }
    return { shown, hidden };
  },
  /** Every word the page was written with, seen or not. */
  written: () => { const all = [], walk = document.createTreeWalker(document.querySelector('main') || document.body, NodeFilter.SHOW_TEXT); while (walk.nextNode()) all.push(walk.currentNode.data.replace(/\s+/g, ' ').trim()); return all; },
  signature: () => {
    const all = [...document.querySelectorAll('[data-signature]')], el = all[0];
    if (!el) return null;
    const box = el.getBoundingClientRect();
    return { name: el.dataset.signature, count: all.length, top: box.top + scrollY, height: box.height, width: box.width };
  },
  /** Where the parts of the moment that stay put are sitting. */
  stuck: () => [...document.querySelectorAll('[data-signature], [data-signature] *')].filter(item => getComputedStyle(item).position === 'sticky').map(item => item.getBoundingClientRect().top),
  /** What the moment says about itself: its text, its values, its state. Changes when it answers a visitor. */
  state: () => { const el = document.querySelector('[data-signature]'); return [el, ...el.querySelectorAll('*')].map(item => `${item.getAttribute('aria-valuenow') || ''}${item.getAttribute('aria-pressed') || ''}${item.getAttribute('aria-expanded') || ''}${item.checked ?? ''}${item.children.length ? '' : item.textContent}`).join('|'); },
  /** Where to take hold of it: the things made for it first, then its middle. */
  grips: () => {
    const el = document.querySelector('[data-signature]'), points = [];
    for (const item of [...el.querySelectorAll('[data-motion="handle"],[role="slider"],input[type="range"],[draggable="true"],canvas'), el]) { const box = item.getBoundingClientRect(), top = Math.max(0, box.top), bottom = Math.min(innerHeight, box.bottom); if (box.width > 10 && bottom - top > 10) points.push({ x: Math.max(4, box.left) + Math.min(box.width, innerWidth) * 0.4, y: (top + bottom) / 2, reach: Math.min(box.width * 0.4, innerWidth * 0.4) }); }
    for (const item of el.querySelectorAll('button,summary,label,[role="button"],[role="tab"]')) { const box = item.getBoundingClientRect(); if (box.width > 10 && box.top > 0 && box.bottom < innerHeight && !(item.control?.checked)) points.push({ x: box.left + box.width / 2, y: box.top + box.height / 2, tap: true }); }
    return points.slice(0, 5);
  },
  /** How the page is set up to move: its times, its curves, and whether anything in it moves at all. */
  system: () => {
    const times = new Set(), curves = new Set(), split = text => text.split(/,(?![^(]*\))/).map(part => part.trim());
    for (const el of document.querySelectorAll('body *')) {
      const style = getComputedStyle(el);
      if (style.transitionProperty !== 'none') split(style.transitionDuration).forEach((time, i) => { if (parseFloat(time) > 0) { times.add(time); curves.add(split(style.transitionTimingFunction)[i % split(style.transitionTimingFunction).length]); } });
      if (style.animationName !== 'none' && (style.animationTimeline ?? 'auto') === 'auto') split(style.animationDuration).forEach((time, i) => { if (parseFloat(time) > 0) { times.add(time); curves.add(split(style.animationTimingFunction)[i % split(style.animationTimingFunction).length]); } });
    }
    const main = document.querySelector('main') || document.body, moving = document.getAnimations().filter(item => item.effect?.target && main.contains(item.effect.target)).length;
    curves.delete('linear');
    return { times: [...times], curves: [...curves], moving: moving + main.querySelectorAll('[data-signature],[data-motion="pin"],[data-motion="handle"]').length, scroll: 'animationTimeline' in document.documentElement.style };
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
  const shown = new Set(); let hidden = [];
  const { height, view } = await page.run(inPage.size);
  for (let y = 0; ; y += view * 0.45) {
    await page.run(inPage.scroll, y); await wait(110);
    const words = await page.run(inPage.words); for (const text of words.shown) shown.add(text); hidden = words.hidden;
    if (y >= height - view) break;
  }
  await wait(700); hidden = (await page.run(inPage.words)).hidden;
  return { shown, hidden: hidden.filter(text => !shown.has(text)) };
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
  if (ways.hover && ways.drag) ways.drag = ways.drag > ways.hover * 0.5 ? ways.drag : 0;
  let stuck = false;
  if (touch) { // A finger that lands on the moment has to be able to carry on down the page.
    await glide(page, start); await wait(200); const [grip] = await page.run(inPage.grips), from = (await page.run(inPage.size)).at;
    if (grip && height - view - from > 150) { await page.call('Input.synthesizeScrollGesture', { x: Math.round(grip.x), y: Math.round(grip.y), yDistance: -240, gestureSourceType: 'touch', speed: 900 }); await wait(250); stuck = (await page.run(inPage.size)).at - from < 60; }
  }
  return { ...sign, ways: Object.fromEntries(Object.entries(ways).map(([way, amount]) => [way, Math.round(amount * 1000) / 10])), works: Object.entries(ways).filter(([, amount]) => amount > SEEN / 4).filter(([way, amount]) => way === 'drag' || way === 'tap' || way === 'hover' || amount > SEEN).map(([way]) => way), stuck };
}

/** The page for someone who asked for less movement: what still moves by itself, and what can be read. */
async function less(page) {
  await wait(900); let restless = 0;
  const sign = await page.run(inPage.signature), { height, view } = await page.run(inPage.size);
  for (const y of new Set([0, ...(sign ? [Math.min(sign.top, height - view)] : [])])) { await page.run(inPage.scroll, y); await wait(700); const a = decode(await page.shot()); await wait(600); restless = Math.max(restless, difference(a, decode(await page.shot()))); }
  return { sign, restless, playing: await page.run(inPage.playing), ...(await read(page)) };
}

const RESTS = {
  'cut-words': [text => `Words are cut off when someone stops here: "${text}".`, 'Give the words room at this width, or move them out from inside the thing that crops them.'],
  'covered-words': [text => `Words sit underneath something: "${text}".`, 'Keep pictures and panels clear of the words at every point, not only at the start and the end.'],
  'crossed-words': [text => `A line runs through the words, so they look crossed out: "${text}".`, 'Route decoration around the words, or stop it before it reaches them. Check it on a phone.'],
  'half-shown': [text => `Someone who stops here sees this half shown: "${text}".`, 'Scrolling can decide when something appears, never how much of it. track() and pin() come to rest on a finished state by themselves.'],
  'half-picture': [text => `Someone who stops here sees part of a picture still covered (${text}).`, 'Use data-motion="uncover", which opens the whole picture once it is due.'],
  'empty-screen': [text => `Someone who stops here sees an almost empty screen (${text} of it is blank).`, 'Shorten the scene, or give the space back once it has finished. A phone needs its own shorter version: pin() takes one.'],
};
/** `parts` is for this check's own tests: a run of only some parts never passes. */
export async function motionCheck(project, options = {}) {
  try { return await measure(project, options); } catch (error) {
    if (error.code !== 'CHECK_FAILED' || !/did not answer|browser closed/.test(error.message)) throw error;
    return measure(project, options); // the browser itself stalled: one fresh one, and then it's a failure
  }
}
async function measure(project, { parts = null } = {}) {
  const dist = confined(project, 'dist'), doing = part => !parts || parts.includes(part);
  if (!fs.existsSync(path.join(dist, 'index.html'))) fail('There is no finished site to look at yet. Build it first (npm run build), then check again.', 'NO_BUILD');
  const { pages, unread } = pagesOf(dist), site = await serve(dist), problems = [], measured = { pages: {} };
  const problem = (code, says, fix, page) => problems.push({ code, page, says, fix });
  let browser;
  try {
    browser = await openBrowser();
    const visit = async (options, url, act, again = true) => {
      let page;
      try { page = await browser.newPage(options); await page.goto(site.origin + url); return await act(page); } catch (error) { if (!again || !/did not answer/.test(error.message)) throw error; } finally { await page?.close(); }
      return visit(options, url, act, false); // a tab can stall on a busy computer: one fresh try, never a pass
    };
    const phone = { width: 390, height: 844, touch: true }, desk = { width: 1280, height: 800 };

    // A minifier can fold a scroll timeline into a shorthand no browser accepts. The motion just isn't there.
    for (const name of listFiles(dist).filter(item => /\.(?:css|html)$/.test(item))) if (/animation:[^;{}]*\b(?:view|scroll)\(/.test(fs.readFileSync(path.join(dist, name), 'utf8'))) { problem('lost-in-build', 'Some scroll animation was lost when the site was built, so visitors will never see it.', 'Write animation-name, animation-duration, animation-fill-mode and animation-timeline as separate lines instead of the animation shorthand, then build again.', name); break; }

    // How each page moves, and whether they agree.
    const times = new Map(), curves = new Map();
    const systems = await Promise.all(pages.map(url => visit(desk, url, page => page.run(inPage.system))));
    for (const [index, url] of pages.entries()) {
      const system = systems[index]; measured.pages[url] = { times: system.times, curves: system.curves, moving: system.moving };
      for (const time of system.times) times.set(time, [...(times.get(time) || []), url]); for (const curve of system.curves) curves.set(curve, [...(curves.get(curve) || []), url]);
    }
    if (times.size > LIMITS.times || curves.size > LIMITS.curves) problem('no-system', `The site moves in too many different ways: ${times.size} speeds and ${curves.size} curves. It reads as pieces from different sites.`, `Use the site's own motion times and curves (--motion-quick, --motion-settle, --motion-slow, --motion-ease) everywhere. Found: ${[...times.keys()].join(', ')}.`);
    if (pages.some(url => measured.pages[url].moving)) for (const url of pages) if (!measured.pages[url].moving) problem('still-page', 'This page sits still while the rest of the site moves, so it feels like a different site.', 'Add data-motion="arrive" to its main blocks, or give it a quiet echo of the signature moment.', url);

    // The signature moment.
    let home = null; if (doing('moment')) for (const url of pages) { const found = await visit(desk, url, page => page.run(inPage.signature)); if (found) { home = url; break; } }
    if (!home) { if (doing('moment')) problem('no-signature', 'There is no signature moment: nothing marked as the one thing people will remember.', 'Find it from the subject (references/interactive-motion.md), build it, and put data-signature="what it is" on it.'); }
    else {
      const [wide, small] = await Promise.all([visit(desk, home, page => moment(page, false)), visit(phone, home, page => moment(page, true))]);
      measured.signature = { page: home, name: wide.name, computer: wide.ways, phone: small?.ways };
      if (!wide.works.length) problem('dead-signature', `The signature moment ("${wide.name}") doesn't do anything a visitor would notice.`, 'Scroll it, drag it and wait: something large has to change. If it only works in one spot, put data-signature on the element that changes.', home);
      else if (!small?.works.length || (wide.works.includes('drag') && !wide.works.includes('scroll') && !small.works.includes('drag'))) problem('mouse-only', `The signature moment ("${wide.name}") works with a mouse and not with a finger. Most visitors are on a phone.`, 'Use pointer events, or handle() from src/motion/motion.ts, and give hover effects a scroll or tap version.', home);
      if (small?.stuck) problem('scroll-trap', 'On a phone, a finger that lands on the signature moment gets stuck and can\'t scroll past it.', 'Set touch-action: pan-y on it and only take sideways drags.', home);
    }

    // The words are never lost: with the script blocked, with scripting off, or once everything has run.
    if (doing('words')) for (const url of pages) {
      const [normal, blocked, off, calm] = await Promise.all([visit(phone, url, read), visit({ ...phone, block: ['*.js', '*.mjs', '*.js?*'] }, url, read), visit({ ...phone, script: false }, url, async page => ({ written: await page.run(inPage.written), ...(await read(page)) })), visit({ ...phone, reduced: true }, url, less)]);
      const written = new Set(off.written), count = list => [...list].join(' ').split(/\s+/).filter(Boolean).length, sample = list => [...list][0].slice(0, 60);
      // Words the visitor could read before, that were in the page all along, and can't be read now.
      const missing = other => { const all = [...other.shown].join(' '); return [...normal.shown].filter(text => written.has(text) && !all.includes(text)); };
      if (count(normal.hidden) > 3) problem('stuck-hidden', `Some words never appear, even after scrolling the whole page: "${sample(normal.hidden)}".`, 'Start from the finished state and move into it. Never leave something at opacity 0 waiting for a script.', url);
      for (const [other, when] of [[blocked, 'if a script fails to load'], [off, 'with scripts turned off']]) {
        const lost = missing(other);
        if (count(lost) > 3) { problem('hidden-without-script', `Words disappear ${when}: "${sample(lost)}".`, 'Hide something only from the same script that will show it, at the moment it runs, never from the stylesheet or an early script.', url); break; }
      }
      if (calm.restless > SEEN / 2 || calm.playing) problem('ignores-reduced-motion', 'Someone who has asked their device for less movement still gets things moving by themselves.', 'Wrap it in @media (prefers-reduced-motion: no-preference), or use the parts in src/motion/motion.ts, which already do this. Show the finished state instead.', url);
      const lost = missing(calm);
      if (count(lost) > 3 || (calm.sign && calm.sign.height < 40)) problem('reduced-motion-loses-content', `Someone who asked for less movement loses part of the page${lost.length ? `: "${sample(lost)}"` : ''}.`, 'Give them the finished state of everything, not an empty space.', url);
    }

    // Where people stop, and the first thing a phone shows before anything has run or loaded.
    if (doing('rest')) for (const url of pages) {
      const sizes = [[phone, 'on a phone'], [{ width: 1440, height: 900 }, 'on a computer']];
      // Before any script has run, which is also what a slow connection shows for a while.
      const [first, ...stops] = await Promise.all([visit({ ...phone, block: ['*.js', '*.mjs', '*.js?*'] }, url, async page => emptiest(decode(await page.shot()))), ...sizes.map(([size]) => visit(size, url, page => rests(page, inPage)))]);
      measured.pages[url].firstFrameEmpty = `${Math.round(first.share * 100)}%`;
      if (first.share > EMPTY) problem('blank-first-frame', `The first thing a phone shows is nearly blank (${Math.round(first.share * 100)}% empty) while the opening waits to start.`, 'The opening has to be a finished picture before any script runs. Let the movement start from that, not from nothing.', url);
      stops.forEach((faults, index) => { for (const code of Object.keys(RESTS)) { const same = faults.filter(item => item.code === code); if (same.length) problem(code, `${RESTS[code][0](same[0].text).replace(/\.$/, '')}, ${sizes[index][1]}, ${same[0].y} pixels down${same.length > 1 ? `, and ${same.length - 1} more like it` : ''}.`, RESTS[code][1], url); } });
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
      if (!late && (best.slow > LIMITS.slowFrames || best.worst > LIMITS.worstFrame)) problem('computer-busy', 'This computer is too busy right now to tell whether the page is smooth, so that part has not passed.', 'Close what else is running, or wait a few minutes, and check again.', url);
      else if (late) problem('stutters', `On an ordinary phone this page stutters: ${Math.round(best.slow * 100)}% of frames are late and the longest pause is ${best.worst} milliseconds.`, 'Move things with transform and opacity, read sizes once instead of on every scroll, and draw less on small screens. The parts in src/motion/motion.ts already do this.', url);
      if (shift > LIMITS.shift) problem('jumps', `Things jump while the page is being read (${shift}, and 0.1 is the most allowed)${best.moved || wide.worst ? `, near "${best.moved || wide.worst}"` : ''}.`, 'Give images and anything that arrives late its size from the start, and animate transform instead of height, top or margin.', url);
    }
  } catch (error) {
    if (error.code) throw error;
    fail(`The motion check stopped partway, so it has not passed: ${error.message}`, 'CHECK_FAILED');
  } finally { await browser?.close(); site.close(); }
  return { ok: !problems.length && !parts, scope: 'motion', pages, notLookedAt: unread, problems, measured, judge: measured.signature ? `This measured that "${measured.signature.name}" works. It can't say whether it's worth remembering. Ask: could a different business use it unchanged? If so, it isn't the moment yet.` : undefined };
}
