// A stretch of a page with nothing in it, and a part that stays put with next to nothing to show. Space can be the
// design, so it's only ever a question. The limits come from 27 good sites, measured on 29 December 2026 at every stop
// down the home page and one inner page. A bare band taller than 45% of the screen was on one of them on a computer and
// one on a phone. Under a tenth of a computer's screen filled was on one, and under 15% of a phone's on none.
const CELL = 30, BAND = 0.45, FILLED = { 1440: 0.1, 390: 0.15 }; // the two sizes that were measured, and no others

/** Of one screen: the tallest band that's one flat colour right across, as { band, from, to } in shares of it, and how much of it has something in it. */
export function blank({ width, height, channels, data }) {
  const across = Math.floor(width / CELL), down = Math.floor(height / CELL); let full = 0, run = 0, best = 0, end = 0;
  for (let row = 0; row < down; row++) {
    let whole = true; for (let column = 0; column < across; column++) {
      const low = [255, 255, 255], high = [0, 0, 0]; for (let y = row * CELL + 1; y < (row + 1) * CELL; y += 3) for (let x = column * CELL + 1; x < (column + 1) * CELL; x += 3) for (let c = 0; c < 3; c++) { const one = data[(y * width + x) * channels + c]; if (one < low[c]) low[c] = one; if (one > high[c]) high[c] = one; }
      if (Math.max(high[0] - low[0], high[1] - low[1], high[2] - low[2]) > 12) { full++; whole = false; }
    }
    run = whole ? run + 1 : 0; if (run > best) { best = run; end = row + 1; }
  }
  return { band: best / down, from: ((end - best) * CELL) / height, to: (end * CELL) / height, filled: full / (across * down) };
}
export const tooBare = (seen, width) => width in FILLED && seen.band > BAND;
export const tooThin = (seen, width) => seen.filled < FILLED[width];

/** Runs inside the page: where each picture, video, canvas and frame is on the screen, and each box with a picture behind it. A smooth sky or a night is one flat colour, and it isn't nothing. A small picture tiled behind the whole page is a texture, and there's still nothing on it. */
export function pictured() {
  const behind = (el, part) => {
    const style = getComputedStyle(el, part); if (!/url\(|image-set\(/.test(style.backgroundImage)) return false;
    const tiled = /^repeat(?:,|$)/.test(style.backgroundRepeat) && !/cover|contain|100%/.test(style.backgroundSize), whole = el.matches('html,body') || style.position === 'fixed' || el.getBoundingClientRect().height > innerHeight * 2; return !(tiled && whole);
  };
  return [...document.querySelectorAll('*')].filter(el => (el.matches('img,video,canvas,iframe,object,embed,image') || [null, '::before', '::after'].some(part => behind(el, part))) && el.checkVisibility({ visibilityProperty: true, opacityProperty: true })).map(el => el.getBoundingClientRect())
    .map(box => ({ left: Math.max(0, box.left) / innerWidth, right: Math.min(innerWidth, box.right) / innerWidth, top: Math.max(0, box.top) / innerHeight, bottom: Math.min(innerHeight, box.bottom) / innerHeight })).filter(box => box.right - box.left > 0.02 && box.bottom - box.top > 0.02);
}
export const crosses = (boxes, from, to) => boxes.some(box => box.top < to - 0.03 && box.bottom > from + 0.03);
/** Mostly pictures: more than half of the screen, counted at 400 places on it. */
export const covered = boxes => { let on = 0; for (let y = 0.025; y < 1; y += 0.05) for (let x = 0.025; x < 1; x += 0.05) if (boxes.some(box => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom)) on++; return on > 200; };

/** Runs inside the page: null unless the band is between two parts of the page itself, with no words or picture in it. Then { after }, the heading it follows. The end of a short page isn't a gap. */
export function gapAt(from, to) {
  const main = document.querySelector('main') || document.body, top = from * innerHeight, bottom = to * innerHeight, range = document.createRange(), near = 30; let above = false, below = false, after = null;
  const shown = el => !(main === document.body && el.closest('header,nav,footer')) && el.checkVisibility({ visibilityProperty: true, opacityProperty: true }), meet = box => { if (box.width < 4 || box.height < 4) return true; if (box.bottom <= top + near) above = true; else if (box.top >= bottom - near) below = true; else return false; return true; };
  const text = document.createTreeWalker(main, NodeFilter.SHOW_TEXT); for (let node; (node = text.nextNode());) { if (!node.data.trim() || /^(?:script|style|template|noscript|option)$/i.test(node.parentElement.tagName) || !shown(node.parentElement)) continue; range.selectNodeContents(node); for (const box of range.getClientRects()) if (!meet(box)) return null; }
  for (const el of main.querySelectorAll('img,video,canvas,svg,iframe,input,select,textarea')) if (shown(el) && !meet(el.getBoundingClientRect())) return null;
  for (const head of main.querySelectorAll('h1,h2,h3,h4')) { const box = head.getBoundingClientRect(); if (shown(head) && box.height && box.bottom <= top + near && (!after || box.bottom >= after.bottom)) after = { bottom: box.bottom, name: head.textContent.trim().replace(/\s+/g, ' ').slice(0, 60) }; }
  return above && below ? { after: after?.name || '' } : null;
}

/** A part that stays put, by its stops: `seen` is [{ y, thin }]. True when somebody scrolls a whole screen with next to nothing on it. */
export function thinPart(seen, { height }) {
  let from = null; for (const { y, thin } of seen) { if (!thin) from = null; else if (from === null) from = y; else if (y - from >= height - 1) return true; } return false;
}

const list = items => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`), where = sizes => `on ${list([...new Set(sizes)].map(size => (size.touch ? 'a phone' : 'a computer')))}`;
const grouped = items => [...items.reduce((all, { name, size }) => all.set(name, [...(all.get(name) || []), size]), new Map())];
const PAUSE = 'Is the pause the point? If so, leave it and say so. If not,', FILL = "Don't add anything just to fill it.";
/** What to ask about one page: once for all its bare bands, and once for each part that stays put. `bands` and `parts` are [{ name, size }]. */
export function emptiness(page, { bands, parts }) {
  const asks = []; if (bands.length) asks.push({ code: 'bare-band', page, says: `There's nothing right across the page for close to half a screen or more: ${list(grouped(bands).map(([name, sizes]) => `${name ? `after "${name}"` : 'near the top'} ${where(sizes)}`))}.`, fix: `${PAUSE} bring the parts closer together. ${FILL}` });
  for (const [name, sizes] of grouped(parts)) asks.push({ code: 'thin-part', page, name, says: `"${name}" stays put for a whole screen of scrolling with next to nothing on it, ${where(sizes)}.`, fix: `${PAUSE} let it go sooner. ${FILL}` });
  return asks;
}
