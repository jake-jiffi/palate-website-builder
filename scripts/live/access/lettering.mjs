// Words drawn as shapes: a name in outlines, a file of its own, or a cut-out in a colour. There's no typed letter in
// one, so the accessibility tool never sees it. It's told from any other drawing by how it looks on the screen: a row of
// separate shapes, close together, about as tall as each other, and not all alike. How faint it is comes from the
// picture. The standard lets a logo be any colour, so this is only ever a question.
import { decode } from '../motion/pixels.mjs';

const LARGE = 17, LEAST = 3, MOST = 30, AGAIN = 6; // 24px type has capitals 17 tall. The standard's mark for large words. Drawings looked at on one site, at about half a second each, and how many of them twice
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// These run inside the page.
/** Drawings long enough to be a word, with what each is called, if anything. Each is marked, so it can be found and taken away. */
function drawings(large) {
  const out = [], file = /\.svg(?:[?#]|$)|^data:image\/svg/i, clean = text => (text || '').trim().replace(/\s+/g, ' ').slice(0, 50), titled = document.title.toLowerCase();
  // What the page may be calling itself: each part of its title, and the first link in its header. With and without an "&".
  const spelt = text => { const all = text.toLowerCase().match(/[\p{L}\p{N}&]/gu) || [], some = all.filter(letter => letter !== '&'); return (some.length === all.length ? [all] : [all, some]).filter(one => one.length > 2).map(one => one.join('')); }, called = [...document.title.split(/\s+[-|:·•\u2013\u2014]\s+|:\s+/), document.querySelector('header a')?.textContent || ''].flatMap(spelt);
  for (const el of document.querySelectorAll('body *')) {
    const drawing = el.localName === 'svg' && !el.ownerSVGElement, image = el.localName === 'img'; if ((!drawing && !image && (el.childElementCount || el instanceof SVGElement || el.textContent.trim())) || el.closest('astro-dev-toolbar')) continue;
    const box = el.getBoundingClientRect(); if (box.height < large || box.width < 60 || box.width < box.height * 1.4 || box.right < 1 || box.left > innerWidth - 1 || !el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true })) continue;
    const label = el.closest('a[aria-label],[role="img"][aria-label]')?.getAttribute('aria-label'), name = clean(el.getAttribute('aria-label') || document.getElementById(el.getAttribute('aria-labelledby'))?.textContent || el.getAttribute('alt') || (drawing && el.querySelector(':scope > title')?.textContent) || label), style = getComputedStyle(el);
    if (drawing) { const shapes = [...el.querySelectorAll('path,polygon,rect,circle,ellipse,line,polyline,use')]; if (!shapes.some(one => one.localName === 'use') && shapes.reduce((sum, one) => sum + (one.localName === 'path' ? (one.getAttribute('d') || '').match(/m/gi)?.length || 0 : 1), 0) < 3) continue; }
    else if (image) { if (!file.test(el.currentSrc || el.src) && !(name && titled.includes(name.toLowerCase()))) continue; }
    else if (!/url\(/.test(style.maskImage || style.webkitMaskImage || '') && !file.test(/url\("([^"]+)"\)/.exec(style.backgroundImage)?.[1] || '')) continue;
    // The same drawing in the same colours at the same size is the same answer, whichever page it's on.
    let behind = ''; for (let up = el.parentElement; up && !behind; up = up.parentElement) { const { backgroundColor, backgroundImage } = getComputedStyle(up); if (backgroundImage !== 'none' || !/^(?:transparent|rgba\(0, 0, 0, 0\))$/.test(backgroundColor)) behind = backgroundColor + backgroundImage; }
    const own = [`${Math.round(box.width)}x${Math.round(box.height)}`, behind, style.color, style.fill, style.backgroundColor, style.opacity, el.outerHTML].join('|'); let sum = 5381; for (let i = 0; i < own.length; i++) sum = ((sum * 33) ^ own.charCodeAt(i)) >>> 0;
    el.setAttribute('data-palate-drawn', String(out.length)); out.push({ n: out.length, name: /\p{L}{2}/u.test(name) ? name : '', own: /\p{L}{2}/u.test(name) && titled.includes(name.toLowerCase()) && box.width > box.height * 2, spellings: [...new Set([...spelt(name), ...called])], likely: Number(Boolean(name)) + Number(Boolean(el.closest('header,footer'))), key: `${sum}|${own.length}|${innerWidth}` });
  }
  // The likeliest first: one with a name, or up with the site's own name or down in its footer.
  return out.sort((a, b) => b.likely - a.likely);
}
const bring = n => document.querySelector(`[data-palate-drawn="${n}"]`)?.scrollIntoView({ block: 'center', behavior: 'instant' });
const place = n => { const box = document.querySelector(`[data-palate-drawn="${n}"]`)?.getBoundingClientRect(); return box && { left: Math.max(0, Math.floor(box.left)), top: Math.max(0, Math.floor(box.top)), right: Math.min(innerWidth, Math.ceil(box.right)), bottom: Math.min(innerHeight, Math.ceil(box.bottom)) }; };
// Not a <style>: a page that only allows its own would ignore it.
const hide = n => { const at = `[data-palate-drawn="${n}"]`, sheet = new CSSStyleSheet(); sheet.replaceSync(`${at},${at} *{visibility:hidden !important;transition:none !important}`); window.__palateHid = [...document.adoptedStyleSheets]; document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]; };
const show = () => { document.adoptedStyleSheets = window.__palateHid; }, unmark = () => document.querySelectorAll('[data-palate-drawn]').forEach(el => el.removeAttribute('data-palate-drawn'));

const middle = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
/** How many strokes a line across a shape meets, on average. A bottle, a leaf or a stone is met once. Most letters are met more often. */
function crossed(all, wide, down) { const lines = new Map(); for (const at of all) { const x = at % wide, y = (at - x) / wide, [line, along] = down ? [x, y] : [y, x]; if (!lines.has(line)) lines.set(line, []); lines.get(line).push(along); } let runs = 0; for (const line of lines.values()) { line.sort((a, b) => a - b); runs += line.filter((one, i) => !i || one > line[i - 1] + 1).length; } return runs / lines.size; }
/** The separate shapes in the ink, each as { left, right, top, bottom, runs, looks }: how many strokes it's made of, and a rough likeness of it. */
function shapes(ink, wide, tall) {
  const seen = new Uint8Array(ink.length), out = [];
  for (let start = 0; start < ink.length; start++) {
    if (!ink[start] || seen[start]) continue; const all = [start]; seen[start] = 1; let left = wide, right = 0, top = tall, bottom = 0;
    for (const at of all) { const x = at % wide, y = (at - x) / wide; if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; if (y > bottom) bottom = y; for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) { const to = at + dy * wide + dx; if (x + dx >= 0 && x + dx < wide && to >= 0 && to < ink.length && ink[to] && !seen[to]) { seen[to] = 1; all.push(to); } } }
    const width = right - left + 1, height = bottom - top + 1, cells = new Float32Array(64), room = (width * height) / 64; for (const at of all) { const x = at % wide, y = (at - x) / wide; cells[Math.floor(((y - top) * 8) / height) * 8 + Math.floor(((x - left) * 8) / width)] += 1; }
    out.push({ left, right: right + 1, top, bottom: bottom + 1, height, width, runs: Math.max(crossed(all, wide, false), crossed(all, wide, true)), looks: cells.map(n => (n > room * 0.5 ? 1 : 0)) });
  }
  return out;
}
const alike = (one, other, height) => Math.abs(other.width - one.width) <= Math.max(2, height * 0.12) && other.looks.reduce((sum, on, i) => sum + Math.abs(on - one.looks[i]), 0) <= 9;
/** Whether this row spells that: as many shapes as letters, alike where the letter is the same and different where it isn't. */
function spells(row, height, text) {
  if (row.length !== text.length) return false; let same = 0, twins = 0, other = 0, apart = 0;
  for (let i = 0; i < row.length; i++) for (let j = 0; j < i; j++) { const match = alike(row[i], row[j], height); if (text[i] === text[j]) { twins += 1; same += match; } else { other += 1; apart += !match; } }
  return same >= twins * 0.7 && apart >= other * 0.85;
}
/** The letters in some ink, if it's a row of them, or null. When they spell one of these, they may be set wide apart, or be as plain as an "l". */
export function letters(ink, wide, tall, spellings = []) {
  let best = null; const all = shapes(ink, wide, tall).filter(one => one.height >= 6);
  for (const lead of [...all].sort((a, b) => b.height - a.height).slice(0, 12)) {
    // The inside of an outlined letter goes with its outside.
    const row = all.filter(one => one.height >= lead.height * 0.55 && one.height <= lead.height * 1.05 && Math.min(one.bottom, lead.bottom) - Math.max(one.top, lead.top) > one.height * 0.6).sort((a, b) => a.left - b.left || b.right - a.right).filter((one, i, some) => !some.some((other, j) => j < i && other.right >= one.right));
    if (!best || row.length > best.row.length) best = { row, height: lead.height };
  }
  if (!best || best.row.length < 3) return null; const { row, height } = best, known = spellings.some(text => spells(row, height, text)); if (known) return best; if (row.length < 4) return null;
  // Letters that touch come as one shape, so a wide one stands for several.
  const holds = one => Math.max(1, Math.round(one.width / height)), many = row.reduce((sum, one) => sum + holds(one), 0), touching = many > row.length && spellings.some(text => many <= text.length && many >= text.length * 0.8);
  const base = middle(row.map(one => one.bottom)), gaps = row.slice(1).map((one, i) => one.left - row[i].right), kinds = []; for (const one of row) if (!kinds.some(other => alike(one, other, height))) kinds.push(one);
  const sits = row.filter(one => Math.abs(one.bottom - base) <= height * 0.12).length >= row.length * 0.7, close = middle(gaps) <= height * 0.35, differ = kinds.length >= Math.max(3, row.length * 0.4), slim = middle(row.map(one => one.width / holds(one))) <= height * (touching ? 1.6 : 0.95), strokes = middle(row.map(one => one.runs)) >= 1.25;
  return sits && close && differ && slim && strokes ? best : null;
}
/** A name joined up like handwriting has no separate letters. When it's what the page calls itself, all of the ink is taken for it. */
function joined(apart, edge, wide, tall) { let left = wide, right = 0, top = tall, bottom = 0, ink = 0; apart.forEach((by, at) => { if (by < edge) return; const x = at % wide, y = (at - x) / wide; ink += 1; left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1); }); const height = bottom - top; return ink < (right - left) * height * 0.6 ? { row: [{ left, right, top, bottom }], height } : null; }
/** One drawing: { ratio } when it's words, { moving } when it won't hold still, and null when it isn't words. */
async function measure(page, { n, own, spellings }, contrast) {
  await page.run(bring, n); await wait(150); const box = await page.run(place, n); if (!box || box.right - box.left < 40 || box.bottom - box.top < LARGE) return null;
  const shot = async () => decode(await page.shot()), before = await shot(), again = await shot(); await page.run(hide, n); const without = await shot(); await page.run(show);
  const wide = box.right - box.left, tall = box.bottom - box.top, apart = new Uint16Array(wide * tall); let moved = 0;
  for (let y = 0; y < tall; y++) for (let x = 0; x < wide; x++) { const at = ((y + box.top) * before.width + x + box.left) * before.channels, by = other => Math.abs(before.data[at] - other.data[at]) + Math.abs(before.data[at + 1] - other.data[at + 1]) + Math.abs(before.data[at + 2] - other.data[at + 2]); if (by(again) > 4) moved += 1; else apart[y * wide + x] = by(without); }
  const inked = apart.filter(by => by >= 6).sort(); if (moved > Math.max(40, inked.length * 0.1)) return { moving: true }; if (inked.length < 40) return null; const edge = Math.max(6, inked[Math.floor(inked.length * 0.75)] * 0.65); // the blurred edge of a letter would join it to the next
  const found = letters(apart.map(by => (by >= edge ? 1 : 0)), wide, tall, spellings) || (own ? joined(apart, edge, wide, tall) : null); if (!found || found.height < LARGE) return null;
  const parts = contrast(before, again, without, found.row.map(one => ({ left: one.left + box.left, right: one.right + box.left, top: one.top + box.top, bottom: one.bottom + box.top })), found.height); return Array.isArray(parts) ? { ratio: Math.round(parts[Math.floor((parts.length - 1) / 3)] * 100) / 100 } : null;
}
/**
 * The large drawn words on this page that are too faint: [{ name, ratio, least }]. `known` is shared by every page, so a
 * footer they all have is measured once. `settle` waits for whatever is on its way in, and `contrast` is the check's own.
 */
export async function faintLettering(page, { known = new Map(), settle, contrast }) {
  const out = [], list = await page.run(drawings, LARGE), faint = one => one && one.ratio < LEAST * 0.95;
  for (const one of list) {
    if (!known.has(one.key)) {
      if (known.size >= MOST) continue; const answer = (async () => { const first = await measure(page, one, contrast); if (!faint(first) && !first?.moving) return first; known.twice = (known.twice || 0) + 1; if (known.twice > AGAIN) return null; await settle(); return measure(page, one, contrast); })(); known.set(one.key, answer.catch(() => null)); // caught on its way in, it only looked faint. One that can't be measured is left
    }
    const answer = await known.get(one.key); if (faint(answer) && !out.some(other => other.key === one.key)) out.push({ key: one.key, name: one.name, ratio: answer.ratio, least: LEAST });
  }
  await page.run(unmark); return out;
}
