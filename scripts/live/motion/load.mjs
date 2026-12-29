// The first few seconds on a slow phone: how long somebody looks at an empty place, or a flat colour, where the main
// picture goes while the words are already up, whether a picture that was up is lost again, when the first fifth of the
// first screen's drawings is there, and when the main content arrives. The phone is the usual public one for this,
// Lighthouse's standard mobile setting: 1.6 Mbps, with a 150 ms delay, and a processor four times slower than this one.
import { decode, difference } from './pixels.mjs';

const SLOW = { offline: false, latency: 150, downloadThroughput: 1_600_000 / 8, uploadThroughput: 750_000 / 8 };
export const MARK = 2500; // Google's line for a good load (web.dev/articles/lcp), in milliseconds
export const NEAR = 400; // the same files served two ways were 300 apart, so nearer than this is too close to call
export const HOLE = 1000; // from the first words to the picture. Shorter reads as the page still opening
const LOST = 600; // a picture that was up and isn't. Shorter is one picture giving way to the next
const MAIN = 0.12; // the share of the screen a picture needs before it's what the screen is about
const DOTS = 1.75; // to the point, on Lighthouse's phone. It decides which copy of a picture is sent
const DRAWINGS = 0.05; // the share of the screen its drawings need between them, however small each is
const WATCH = 3000; // from the first words, for a screen with that much room for drawings, or a script that has set itself a time: it may hold still before it draws
const LONGER = 5000; // for something drawn after the page has loaded, before it's taken as it is
export const FILES = 20000; // for files a script asked for, over a whole site, past when each page would have been done
const FAST = { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// These run inside the page.
const watch = () => { window.__palateMain = null; new PerformanceObserver(list => { for (const entry of list.getEntries()) { const el = entry.element; window.__palateMain = { at: entry.startTime, url: entry.url && !/^data:/.test(entry.url) ? entry.url : '', words: (el?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50) }; } }).observe({ type: 'largest-contentful-paint', buffered: true }); const later = window.setTimeout; window.__palateDue = 0; window.setTimeout = (run, ms, ...rest) => { if (ms >= 100 && ms <= 3000) window.__palateDue = Math.max(window.__palateDue, performance.now() + Number(ms)); return later(run, ms, ...rest); }; };
const clock = () => ({ at: performance.now(), words: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null, due: window.__palateDue || 0 });
const arrived = () => { const main = window.__palateMain, file = main?.url && performance.getEntriesByName(main.url)[0]; return main && { ...main, bytes: file?.encodedBodySize || 0 }; };
/** The pictures big enough to be what the first screen is about, as they end up. Each is marked, so it can be taken away. */
function pictures(least) {
  const W = innerWidth, H = innerHeight, out = [];
  const drawn = image => /url\(/.test(image);
  for (const el of document.querySelectorAll('body, body *')) {
    const box = el.getBoundingClientRect(), left = Math.max(0, box.left), top = Math.max(0, box.top), width = Math.min(W, box.right) - left, height = Math.min(H, box.bottom) - top; if (!(width > 0 && height > 0 && width * height >= W * H * least)) continue;
    if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const own = /^(?:img|video|canvas)$/i.test(el.tagName) || (el.localName === 'svg' && !el.ownerSVGElement), style = getComputedStyle(el), part = own ? '' : drawn(style.backgroundImage) ? 'back' : ['before', 'after'].find(name => { const one = getComputedStyle(el, `::${name}`); return one.content !== 'none' && drawn(one.backgroundImage); }); if (!own && !part) continue;
    const from = own ? el.currentSrc || el.poster || '' : /url\("([^"]+)"\)/.exec(getComputedStyle(el, part === 'back' ? null : `::${part}`).backgroundImage)?.[1] || '';
    el.setAttribute('data-palate-picture', String(out.length)); out.push({ n: out.length, part, left, top, width, height, url: /^data:/.test(from) ? '' : from, came: from && performance.getEntriesByName(from)[0]?.responseEnd || 0 });
  }
  return out.sort((a, b) => b.width * b.height - a.width * a.height).slice(0, 4);
}
/** Where the words are on the first screen. */
const wording = () => { const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), range = document.createRange(), out = []; while (walk.nextNode()) if (walk.currentNode.data.trim()) { range.selectNodeContents(walk.currentNode); for (const { left, top, right, bottom } of range.getClientRects()) if (top < innerHeight && bottom > 0) out.push({ left, top, right, bottom }); } return out; };
/** Where each drawing on the first screen is, however small. Not a line that's meant to draw itself from nothing, nor one in a box that opens over the page. */
const drawings = () => [...document.querySelectorAll('canvas,svg')].filter(el => !el.ownerSVGElement && !el.closest('[data-motion="draw"],dialog,[role="dialog"],[popover]') && el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true })).map(el => el.getBoundingClientRect()).map(box => ({ left: Math.max(0, box.left), top: Math.max(0, box.top), right: Math.min(innerWidth, box.right), bottom: Math.min(innerHeight, box.bottom) })).filter(box => box.right - box.left >= 24 && box.bottom - box.top >= 24);
/** Where the pictures that come as files are. When those arrive is another matter. */
const photos = () => [...document.querySelectorAll('body, body *')].filter(el => /^(?:img|video|iframe)$/i.test(el.tagName) || /url\((?!["']?data:)/.test(getComputedStyle(el).backgroundImage)).map(el => { const { left, top, right, bottom } = el.getBoundingClientRect(); return { left, top, right, bottom }; });
/** The page without that picture, and with everything else as it was. */
const without = ({ n, part }) => { const at = `[data-palate-picture="${n}"]`, sheet = new CSSStyleSheet(); sheet.replaceSync(!part ? `${at}{visibility:hidden !important}` : `${at}${part === 'back' ? '' : `::${part}`}{background-image:none !important}`); window.__palateSheets = [...document.adoptedStyleSheets]; document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]; };
const put = () => { document.adoptedStyleSheets = window.__palateSheets; };

const ACROSS = 28, colourAt = (shot, x, y) => { const at = (Math.min(shot.height - 1, Math.max(0, Math.round(y))) * shot.width + Math.min(shot.width - 1, Math.max(0, Math.round(x)))) * shot.channels; return [shot.data[at], shot.data[at + 1], shot.data[at + 2]]; };
const near = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) <= 18;
const spots = ({ left, top, width, height }) => Array.from({ length: ACROSS * ACROSS }, (_, i) => [(left + (width * ((i % ACROSS) + 0.5)) / ACROSS) * DOTS, (top + (height * (Math.floor(i / ACROSS) + 0.5)) / ACROSS) * DOTS]);
const apart = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
/** The average colour of each patch of its place, seven across and seven down. */
const patches = (shot, places) => { const sums = Array.from({ length: 49 }, () => [0, 0, 0]), part = ACROSS / 7; places.forEach(([x, y], i) => { const colour = colourAt(shot, x, y), sum = sums[Math.floor(Math.floor(i / ACROSS) / part) * 7 + Math.floor((i % ACROSS) / part)]; for (const c of [0, 1, 2]) sum[c] += colour[c] / part ** 2; }); return sums; };
/** Whether its place, with the picture taken away, looks like what's round it: the same colours in about the same shares, plain or patterned. */
function openGround(shot, { left, top, width, height }) {
  const ring = []; for (let i = 0; i <= 60; i++) for (const off of [5, 9, 14]) { const x = left + (width * i) / 60, y = top + (height * i) / 60; for (const [a, b] of [[x, top - off], [x, top + height + off], [left - off, y], [left + width + off, y]]) if (a >= 0 && b >= 0 && a * DOTS < shot.width && b * DOTS < shot.height) ring.push(colourAt(shot, a * DOTS, b * DOTS)); }
  const inside = spots({ left, top, width, height }).map(([x, y]) => colourAt(shot, x, y)); if (ring.length < 60) return inside.filter(one => near(one, [255, 255, 255])).length > inside.length / 2; // it fills the screen, so only a page with nothing on it is bare
  // Every colour round it, by share, and how much of the inside is made of the main ones.
  const kinds = []; for (const one of ring) { const kind = kinds.find(other => near(other.colour, one)); if (kind) kind.n += 1; else kinds.push({ colour: one, n: 1 }); }
  const main = kinds.filter(kind => kind.n >= ring.length * 0.08); return inside.filter(one => main.some(kind => near(kind.colour, one))).length > inside.length * 0.6;
}

/** A drawing nothing has been drawn on yet. */
const blankCanvas = (shot, one) => { const all = spots(one).map(([x, y]) => colourAt(shot, x, y)); return all.filter(colour => near(colour, all[0])).length > all.length * 0.97; };
/** The part of a picture's place that's really drawn on: a script may use a big canvas for a thing in the middle of it. */
function drawnPart(one, differs) {
  const hit = spots(one).map(differs), rows = [], columns = []; for (let i = 0; i < ACROSS; i++) { let row = 0, column = 0; for (let j = 0; j < ACROSS; j++) { row += hit[i * ACROSS + j]; column += hit[j * ACROSS + i]; } if (row > 1) rows.push(i); if (column > 1) columns.push(i); }
  if (!rows.length || !columns.length || hit.filter(Boolean).length > hit.length * 0.35) return one;
  const wide = one.width / ACROSS, tall = one.height / ACROSS; return { ...one, left: one.left + columns[0] * wide, top: one.top + rows[0] * tall, width: (columns.at(-1) - columns[0] + 1) * wide, height: (rows.at(-1) - rows[0] + 1) * tall };
}
/** The biggest part of the screen, words aside, that ends up different from how it began and that no picture on the list accounts for. It's what a script built out of something else. Most of it has to
 * have some detail: a box of words, a panel or a wash of colour that comes late isn't a picture. */
function built(first, last, words, listed, { width, height }) {
  const SIDE = 15, across = Math.floor(width / SIDE), down = Math.floor(height / SIDE), left = new Set();
  for (let n = 0; n < across * down; n++) { const x = (n % across) * SIDE, y = Math.floor(n / across) * SIDE; let changed = 0; for (const a of [2, 7, 12]) for (const b of [2, 7, 12]) changed += near(colourAt(first, (x + a) * DOTS, (y + b) * DOTS), colourAt(last, (x + a) * DOTS, (y + b) * DOTS)) ? 0 : 1; if (changed > 2 && !words.some(box => box.left < x + SIDE && box.right > x && box.top < y + SIDE && box.bottom > y)) left.add(n); }
  let best = []; while (left.size) { const group = [left.values().next().value]; left.delete(group[0]); for (const n of group) for (const next of [n % across ? n - 1 : -1, (n + 1) % across ? n + 1 : -1, n - across, n + across]) if (left.delete(next)) group.push(next); if (group.length > best.length) best = group; }
  const detail = n => { const x = (n % across) * SIDE, y = Math.floor(n / across) * SIDE, one = colourAt(last, (x + 7) * DOTS, (y + 7) * DOTS); return [[1, 1], [14, 1], [1, 14], [14, 14], [7, 0], [0, 7], [22, 7], [7, 22]].filter(([a, b]) => !near(one, colourAt(last, (x + a) * DOTS, (y + b) * DOTS))).length > 1; };
  if (best.length * SIDE * SIDE < width * height * MAIN || best.filter(detail).length < best.length * 0.4) return []; const xs = best.map(n => n % across), ys = best.map(n => Math.floor(n / across)), one = { left: Math.min(...xs) * SIDE, top: Math.min(...ys) * SIDE, url: '', came: 0 }; one.width = (Math.max(...xs) + 1) * SIDE - one.left; one.height = (Math.max(...ys) + 1) * SIDE - one.top;
  const shared = listed.some(other => Math.max(0, Math.min(one.left + one.width, other.left + other.width) - Math.max(one.left, other.left)) * Math.max(0, Math.min(one.top + one.height, other.top + other.height) - Math.max(one.top, other.top)) > one.width * one.height * 0.3); return shared ? [] : [one];
}
const CELL = 15, EDGE = 12, within = (box, x, y, more = 0) => box.left - more < x && box.right + more > x && box.top - more < y && box.bottom + more > y;
/** The small squares of the screen inside any of these boxes, leaving out what's in the way: words, and pictures that come as files. */
function squaresIn(boxes, not, { width, height }, more = 0) {
  const out = new Set(); for (let y = 0; y + CELL <= height; y += CELL) for (let x = 0; x + CELL <= width; x += CELL) if (boxes.some(box => within(box, x + CELL / 2, y + CELL / 2, more)) && !not.some(box => box.left < x + CELL && box.right > x && box.top < y + CELL && box.bottom > y)) out.add(`${x},${y}`);
  return out;
}
/** For each of those squares, its average colour and how many of its dots are an edge, where the colour changes at once. A shade that turns slowly has none. */
function edges({ width, height, channels, data }, squares) {
  const all = new Map(); for (const key of squares) {
    const [x, y] = key.split(',').map(Number), mean = [0, 0, 0]; let n = 0, count = 0;
    for (let b = Math.round(y * DOTS); b < Math.min(height, Math.round((y + CELL) * DOTS)); b++) for (let a = Math.round(x * DOTS); a < Math.min(width, Math.round((x + CELL) * DOTS)); a++) {
      const at = (b * width + a) * channels; let right = 0, below = 0; for (let c = 0; c < 3; c++) { const one = data[at + c]; mean[c] += one; if (a + 1 < width) right += Math.abs(one - data[at + channels + c]); if (b + 1 < height) below += Math.abs(one - data[at + width * channels + c]); }
      count += 1; if (right >= EDGE || below >= EDGE) n += 1;
    }
    all.set(key, { x, y, n, mean: mean.map(sum => sum / (count || 1)) });
  }
  return all;
}
/**
 * When the first screen's drawings were there, all of them counted together, or null when there's little drawn or it was
 * there at once. What's counted is edges. A flat shape has only the one round it, and a finished drawing has them all
 * through. One on the move keeps its edges wherever it goes, and a pale line has as many as a dark one. A fifth of what
 * there is in the end counts as there, so a plainer first frame does: three bold lines under a very busy drawing have
 * 27 in 100. Better missed than asked about wrongly, so two things are let through. One is flat shapes, when what comes
 * after them has up to five times their edges. The other is a few drawings that are missing beside one that's there: with
 * one of four there and three places empty, that's about 25 in 100. A very plain finished drawing can still be asked
 * about, such as a kayak in three flat colours, with 17.
 */
function lateDrawings(early, last, boxes, not, size, unfinished, reading) {
  const place = squaresIn(boxes, not, size), end = edges(last, place), goal = [...end.values()].filter(one => one.n > 2), sum = all => [...all.values()].reduce((total, one) => total + one.n, 0), whole = sum(end);
  if (goal.length < Math.floor(size.width / CELL) * Math.floor(size.height / CELL) * DRAWINGS) return null;
  // A blurred copy has no edges. It's laid out in the drawing's own colours, and what is under a flat shape isn't.
  const ground = boxes.map(box => { const kinds = []; for (const one of edges(last, squaresIn([box], not, size, CELL * 2)).values()) if (one.n < 3) { const kind = kinds.find(other => apart(other.mean, one.mean) <= 30); if (kind) kind.n += 1; else kinds.push({ mean: one.mean, n: 1 }); } return kinds.sort((a, b) => b.n - a.n)[0]?.mean || [255, 255, 255]; });
  const copy = now => {
    const soft = goal.map(one => ({ now: now.get(`${one.x},${one.y}`), ground: ground[boxes.findIndex(box => within(box, one.x + CELL / 2, one.y + CELL / 2))] })).filter(one => one.now.n < 3 && apart(one.now.mean, one.ground) > 30).map(one => one.now.mean); if (soft.length < goal.length * 0.5 || soft.every(one => apart(one, soft[0]) < 24)) return false;
    const parts = new Map(); for (const one of goal) { const key = `${Math.floor(one.x / CELL / 5)},${Math.floor(one.y / CELL / 5)}`, part = parts.get(key) || { n: 0, a: [0, 0, 0], b: [0, 0, 0] }, mean = now.get(`${one.x},${one.y}`).mean; part.n += 1; for (const c of [0, 1, 2]) { part.a[c] += mean[c]; part.b[c] += one.mean[c]; } parts.set(key, part); }
    const off = [...parts.values()].map(({ n, a, b }) => apart(a, b) / n).sort((a, b) => a - b); return off[Math.floor(off.length / 2)] <= 60;
  };
  // Where they were then as well as where they end up: a drawing travels, and a banner pushes one down.
  const there = frame => { const now = edges(reading(frame), new Set([...place, ...squaresIn(frame.drawings, not, size)])); return sum(now) >= whole * 0.2 || copy(now); }, n = early.findIndex(there); if (!n) return null;
  const came = n < 0 ? early.at(-1).to : (early[n - 1].from + early[n].to) / 2; return { kind: 'drawings', more: n < 0 && unfinished, url: '', place: 'drawings', came, wait: came - early[0].words, frame: early[Math.floor((n < 0 ? early.length : n) / 2)].png };
}
/**
 * One opening of the page: { main: { at, url, words, bytes }, first: ms, gaps: [{ kind, url, place, wait, came: ms, frame }] }.
 * `files.left` is how much longer it may wait for what a script asked for, and is used up as it does.
 */
async function open(browser, url, size, files = { left: 0 }, slowed = false) {
  const page = await browser.newPage(size);
  try {
    await page.call('Page.addScriptToEvaluateOnNewDocument', { source: `(${watch})()` });
    await page.call('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: DOTS, mobile: true });
    await page.call('Network.emulateNetworkConditions', SLOW); if (slowed) await page.slow(4);
    // What a script has asked for and not been given yet. The picture may be in it.
    const coming = new Set(), over = ({ requestId }) => coming.delete(requestId); page.on('Network.requestWillBeSent', ({ requestId, type, initiator }) => { if (initiator?.type === 'script' && /^(?:Fetch|XHR|Image|Script)$/.test(type)) coming.add(requestId); }); page.on('Network.loadingFinished', over); page.on('Network.loadingFailed', over);
    let loaded = false, failed = null; const going = page.goto(url).then(() => { loaded = true; }, error => { failed = error; }), frames = [];
    while (!loaded && !failed) {
      // Between pages there's nothing to ask, so a question that finds nobody there is asked again.
      // Nothing is photographed until there are words: a picture of a blank page holds up the very thing being timed.
      const before = await page.run(clock).catch(() => null); if (!before?.words) { await wait(40); continue; }
      const shot = await page.shot().catch(() => null), after = await page.run(clock).catch(() => null), at = await page.run(drawings).catch(() => []);
      if (shot && before.words <= before.at) frames.push({ words: before.words, from: before.at, to: after?.at ?? before.at, shot, drawings: at });
      await wait(120);
    }
    await going; if (failed) throw failed;
    // Everything has come, and a script may only be starting to draw. While something is still changing, it's given longer.
    let last = null; const until = Date.now() + LONGER;
    for (let i = 0, calm = 0, since = 0, from = Date.now(); ; i++) {
      const { at, words, due } = await page.run(clock), shot = await page.shot(), room = await page.run(drawings); if (words) frames.push({ words, from: at, to: at, shot, drawings: room });
      const now = decode(shot); calm = last && difference(last, now) < 0.002 ? calm + 1 : 0; last = now;
      const asked = coming.size > 0 && files.left > 0, waits = asked || (words && at - words < WATCH && (due > at || room.reduce((sum, box) => sum + (box.right - box.left) * (box.bottom - box.top), 0) >= size.width * size.height * DRAWINGS)); since = waits ? 0 : since + 1; if (asked && i >= 3) files.left -= Date.now() - from; from = Date.now();
      if (i >= 3 && calm > 1 && since > 1 && (Date.now() > until || !(await page.run(pictures, MAIN)).some(one => blankCanvas(now, one)))) break; if (Date.now() > until + 1500) break; await wait(250);
    }
    // Still on its way when time was up, so the rest is let in at once: what it was all for has to be seen to be missed.
    const unfinished = coming.size > 0; if (unfinished) { await page.call('Network.emulateNetworkConditions', FAST); await page.slow(1); for (let i = 0; i < 10 && coming.size; i++) await wait(200); await wait(500); last = decode(await page.shot()); }
    const main = await page.run(arrived), first = (await page.run(clock)).words, seen = await page.run(pictures, MAIN), early = frames.map(frame => ({ words: frame.words, from: frame.from, to: frame.to, png: frame.shot, drawings: frame.drawings, read: null })), gaps = [];
    const reading = frame => (frame.read ||= decode(frame.png));
    const written = await page.run(wording), together = early.length ? lateDrawings(early, last, await page.run(drawings), [...written, ...(await page.run(photos))], size, unfinished, reading) : null; if (together) gaps.push(together);
    if (early.length) seen.push(...built(reading(early[0]), last, written, seen, size));
    for (const whole of seen) {
      let bare = early.length ? reading(early[0]) : last; if (whole.n !== undefined) { await page.run(without, whole); bare = decode(await page.shot()); await page.run(put); }
      const one = drawnPart(whole, ([x, y]) => !near(colourAt(bare, x, y), colourAt(last, x, y))); if (one.width * one.height < size.width * size.height * MAIN * 0.6) continue;
      const places = spots(one), makes = places.filter(([x, y]) => !near(colourAt(bare, x, y), colourAt(last, x, y))); if (!early.length || makes.length < places.length * 0.35) continue; // much the same with or without it
      const ground = openGround(bare, one);
      // Empty: its place looks the way it does with no picture, and that's how it looks all round.
      const empty = makes.filter(([x, y]) => near(colourAt(reading(early[0]), x, y), colourAt(bare, x, y))).length >= places.length * 0.35 && ground;
      // Held: a panel of its own is there, plain or shaded, with nothing much drawn on it. A small copy of the picture is
      // plain too, and it's laid out in the picture's own colours, which is how to tell.
      const plain = shot => { let same = 0, all = 0; places.forEach(([x, y], n) => { for (const next of [(n + 1) % ACROSS ? places[n + 1] : null, places[n + ACROSS]]) if (next) { all += 1; same += near(colourAt(shot, x, y), colourAt(shot, next[0], next[1])) ? 1 : 0; } }); return same / all; };
      const copy = () => { const a = patches(reading(early[0]), places), b = patches(last, places); if (a.every(one => apart(one, a[0]) < 24)) return false; /* one colour all over is a colour, whichever it is */ const off = a.map((one, n) => apart(one, b[n])).sort((one, two) => one - two); return off[Math.floor(off.length / 2)] <= 60; };
      const held = !empty && plain(reading(early[0])) >= 0.7 && !copy();
      // At any moment: how varied the drawn part is, and how much of it is only the page behind the picture, if that's what is behind it and not another picture. Up is about as varied
      // as it ends up, with detail and not only shading, down to its last rows: one still loading comes from the top, and another picture may have gaps in it. A softer one counts when it holds still, and one fading in doesn't. Gone is one flat colour with or without the page round it, and not a small copy, which has the picture's own colours in their own places.
      const behind = (shot, [x, y]) => ground && near(colourAt(shot, x, y), colourAt(bare, x, y)), varied = (shot, on = makes) => { const all = on.map(([x, y]) => colourAt(shot, x, y)), mean = [0, 1, 2].map(c => all.reduce((sum, one) => sum + one[c], 0) / all.length); return all.reduce((sum, one) => sum + apart(one, mean), 0) / (all.length || 1); }, full = varied(last);
      const bareness = (shot, all = makes) => all.filter(one => behind(shot, one)).length / all.length, foot = makes.slice(-Math.ceil(makes.length / 8)), inked = new Set(makes), inkedIn = Array.from({ length: 49 }, () => 0); places.forEach((place, i) => { if (inked.has(place)) inkedIn[Math.floor(Math.floor(i / ACROSS) / 4) * 7 + Math.floor((i % ACROSS) / 4)] += 1; });
      const small = shot => { const a = patches(shot, places).filter((_, i) => inkedIn[i] === 16), b = patches(last, places).filter((_, i) => inkedIn[i] === 16); if (!a.length || a.every(one => apart(one, a[0]) < 24)) return false; const off = a.map((one, n) => apart(one, b[n])).sort((x, y) => x - y); return off[Math.floor(off.length / 2)] <= 60; };
      const state = frame => (frame.states ||= new Map()).get(one) || (() => { const shot = reading(frame), much = varied(shot), none = bareness(shot), is = full < 24 ? '' : much >= 24 && none <= 0.5 && bareness(shot, foot) < 0.8 && plain(shot) < 0.7 ? (much >= full * 0.6 ? 'up' : 'soft') : (none > 0.6 || varied(shot, makes.filter(one => !behind(shot, one))) < full * 0.25) && !small(shot) ? 'gone' : ''; frame.states.set(one, is); return is; })(), holds = n => n + 1 < early.length && makes.filter(([x, y]) => near(colourAt(reading(early[n]), x, y), colourAt(reading(early[n + 1]), x, y))).length > makes.length * 0.97;
      const up = n => (state(early[n]) === 'up' || (state(early[n]) === 'soft' && holds(n))) && (n + 1 === early.length || /up|soft/.test(state(early[n + 1])));
      // Between the last picture before and the first one after.
      const between = n => (early[n - 1].from + early[n].to) / 2, place = one.url || `${Math.round(one.left / 40)},${Math.round(one.top / 40)}`; let n = 0;
      // It has arrived when nearly all of it can be seen, however it comes: drawn in from the top, faded in, or at once.
      // Judged by the average of each patch, so one that's still easing into its size counts as there.
      const from = patches(empty ? bare : reading(early[0]), places), to = patches(last, places), waiting = frame => { const now = patches(reading(frame), places), all = to.map((_, i) => i).filter(i => apart(from[i], to[i]) > 18); return all.length > 0 && all.filter(i => apart(now[i], to[i]) > apart(from[i], to[i]) * 0.35).length > all.length * 0.1; };
      if (empty || held) while (n < early.length && waiting(early[n]) && !up(n)) n += 1;
      // A flat shape that comes first isn't the picture yet.
      const blank = n; if (n) while (n < early.length && state(early[n]) === 'gone') n += 1;
      // When that was: what the browser says about the file, if it falls between the last picture without it and the first with it.
      if (n) { const before = early[n - 1], after = early[n], said = main?.url && main.url === one.url ? main.at : one.came, came = !after ? before.from : said >= before.from && said <= after.to ? said : (before.from + after.to) / 2;
      gaps.push({ kind: empty ? 'empty' : 'held', shape: empty && n > blank, more: !after && unfinished, url: one.url, place, came, wait: came - early[0].words, frame: early[Math.floor(n / 3)].png }); }
      // It was up, and then it wasn't, for the longest while there was.
      let lost = null; for (let i = n, was = -1; i < early.length; i++) {
        if (was < 0) { if (up(i)) was = i; continue; } if (state(early[i]) !== 'gone') continue;
        let back = i; while (back < early.length && state(early[back]) === 'gone') back += 1; const from = between(i), came = back < early.length ? between(back) : early.at(-1).to; if (!lost || came - from > lost.wait) lost = { kind: 'lost', more: back === early.length && unfinished, url: one.url, place: `lost ${place}`, up: was ? between(was) : early[0].from, from, came, wait: came - from, frame: early[Math.floor((i + back - 1) / 2)].png }; i = back - 1;
      }
      if (lost) gaps.push(lost);
    }
    return { main, first, gaps, slowed };
  } finally { await page.close(); }
}
/** How late the words are on a page that has nothing else to it. On a computer with time to spare that's about a fifth of a second. */
export const lag = async (browser, url, size) => (await open(browser, url, size)).first ?? Infinity;
/** How much of the longest it may be this one takes. Over 1 is worth asking about. */
const share = gap => gap.wait / (gap.kind === 'lost' ? LOST : HOLE);
/**
 * Up to three goes, because a busy computer holds things up. It holds up the words and the picture by different amounts,
 * so the earliest of each is taken, and the gap is what's between them. The last go has this computer's own processor,
 * so that when the main content comes is never put down to a slowed one alone. A gap is judged by the slowed ones: { main, first, gap: { kind, url, came, wait, frame } }.
 */
export async function opening(browser, url, size, files) {
  const goes = [], least = (list, by) => list.reduce((best, one) => (best && by(best) <= by(one) ? best : one), null);
  for (let run = 0; run < 3; run++) {
    goes.push(await open(browser, url, size, files, run < 2)); const { main, gaps } = goes[0];
    if (run === 0 && (main?.at ?? 0) <= MARK - NEAR && (gaps.every(gap => share(gap) <= 0.6) || gaps.some(gap => gap.more && share(gap) > 3))) break; // nowhere near, or so far past that no computer is that busy, so once is enough
    if (run === 1 && Math.min(...goes.map(go => go.main?.at ?? 0)) <= MARK - NEAR) break; // the main content isn't late even with the processor slowed
  }
  const main = least(goes.map(go => go.main).filter(Boolean), one => one.at), slow = goes.filter(go => go.slowed), first = Math.min(...slow.map(go => go.first ?? Infinity)), every = slow.flatMap(go => go.gaps);
  // Seen on both, or it was the computer.
  const gaps = [...new Set(every.map(gap => gap.place))].map(place => every.filter(gap => gap.place === place)).filter(list => list.length === slow.length).map(list => { const lost = list[0].kind === 'lost', best = least(list, gap => (lost ? gap.wait : gap.came)), read = list.map(gap => gap.wait); return { ...best, wait: lost ? best.wait : Math.max(0, best.came - first), least: Math.min(...read), most: Math.max(...read) }; });
  // One picture that's late is said as that. All the drawings together are for when no one of them is.
  const alone = gap => Number(gap.kind !== 'drawings' && share(gap) > 1), gap = gaps.sort((a, b) => alone(b) - alone(a) || share(b) - share(a))[0]; return { main, first: Number.isFinite(first) ? first : null, gap: gap ? { ...gap, asks: share(gap) > 1 } : null };
}
