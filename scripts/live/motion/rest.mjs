// What someone sees when they stop scrolling. A moving page is judged in motion by whoever made it and
// at rest by everyone else, so this stops about twenty times down the page, on a phone and on a computer,
// and looks for words covered, cut or crossed out, controls and pictures caught halfway, and empty screens.
import { decode, difference } from './pixels.mjs';

/** Runs inside the page: everything wrong with what is on screen right now. */
export function inspect() {
  const found = [], fine = [], excused = [], suspects = [], words = text => text.replace(/\s+/g, ' ').trim().slice(0, 60), W = innerWidth, H = innerHeight;
  // Decoration often lets clicks through, which also hides it from a hit test. Put it back while looking.
  const lens = document.createElement('style'); lens.textContent = '*{pointer-events:auto !important}svg *{pointer-events:visiblePainted !important}'; document.head.append(lens);
  const related = (a, b) => a === b || a.contains(b) || b.contains(a);
  const alpha = colour => { const parts = colour.match(/[\d.]+/g); return !parts ? 0 : /\/|rgba|hsla/.test(colour) && parts.length > 3 ? Number(parts[3]) : colour === 'transparent' ? 0 : 1; };
  const solid = el => { const style = getComputedStyle(el); if (faded(el) < 0.35 || style.visibility !== 'visible') return false; return /^(?:img|video|canvas)$/i.test(el.tagName) || el instanceof SVGGeometryElement || alpha(style.backgroundColor) > 0.5 || /url\(/.test(style.backgroundImage) || (/gradient\(/.test(style.backgroundImage) && !/rgba\(|transparent|\/ 0/.test(style.backgroundImage)); };
  // Things that cover words on purpose, the way the edge of the screen does: a bar, a heading that sticks to
  // the top while its list goes under it, a sheet of page sliding over the last one. A pinned picture that
  // takes half a phone and slices the words going under it isn't one of them.
  const passing = (el, words) => {
    for (let up = el; up && up !== document.body; up = up.parentElement) {
      if (up.contains(words)) return false;
      const box = up.getBoundingClientRect(), pinned = /fixed|sticky/.test(getComputedStyle(up).position);
      if (pinned && (up.closest('header,nav,[role="banner"],dialog,[role="dialog"]') || box.height < H * 0.2)) return true;
      if (box.width >= W * 0.95 && (box.bottom >= H - 2 || (pinned && box.top <= 2 && box.bottom < H * 0.42))) return true;
    }
    return false;
  };
  // A cover is a flat block. A cut-out shape or another picture beside this one is part of the drawing.
  const plainBlock = el => { const style = getComputedStyle(el); return !/^(?:img|video|canvas)$/i.test(el.tagName) && !(el instanceof SVGElement) && (style.maskImage || style.webkitMaskImage || 'none') === 'none' && !/polygon|path|url|circle|ellipse/.test(style.clipPath); };
  // Made to cover this picture: it lives in the same frame, and the frame is about the picture's size.
  const lid = (el, picture) => { const frame = el.parentElement; if (!frame?.contains(picture)) return false; const a = frame.getBoundingClientRect(), b = picture.getBoundingClientRect(); return a.width * a.height < b.width * b.height * 1.6; };
  const faded = el => { let opacity = 1; for (let up = el; up; up = up.parentElement) opacity *= Number(getComputedStyle(up).opacity); return opacity; };
  /** The part of a box that's left once everything around it has cropped it, as a share of what the screen itself leaves. Things meant to scroll sideways are left alone. */
  const uncut = (el, box, scroller = false) => {
    let left = Math.max(0, box.left), right = Math.min(W, box.right), top = Math.max(0, box.top), bottom = Math.min(H, box.bottom);
    const whole = Math.max(1, right - left) * Math.max(1, bottom - top);
    for (let up = el; up && up !== document.documentElement; up = up.parentElement) {
      const style = getComputedStyle(up), own = up.getBoundingClientRect(), inset = /^inset\(([^)]*)\)/.exec(style.clipPath);
      if (/auto|scroll/.test(style.overflowX + style.overflowY) && up !== document.body && !scroller) return null;
      if (up !== document.body && up !== el && /hidden|clip|auto|scroll/.test(style.overflowX)) { left = Math.max(left, own.left); right = Math.min(right, own.right); }
      if (up !== document.body && up !== el && /hidden|clip|auto|scroll/.test(style.overflowY)) { top = Math.max(top, own.top); bottom = Math.min(bottom, own.bottom); }
      if (inset) { const part = (value = '0', of) => (value.endsWith('%') ? (parseFloat(value) / 100) * of : parseFloat(value) || 0), [t, r = t, b = t, l = r] = inset[1].split(' round')[0].trim().split(/\s+/); top = Math.max(top, own.top + part(t, own.height)); right = Math.min(right, own.right - part(r, own.width)); bottom = Math.min(bottom, own.bottom - part(b, own.height)); left = Math.max(left, own.left + part(l, own.width)); }
    }
    return (Math.max(0, right - left) * Math.max(0, bottom - top)) / whole;
  };
  // A drawing much wider than the screen, like a map or a planner, is cropped by it on purpose.
  const scope = document.body;
  const spans = new Map(), span = el => { if (!spans.has(el)) { let left = 0, right = 0; for (const one of [...el.querySelectorAll('*')].slice(0, 400)) { const box = one.getBoundingClientRect(); if (box.width && box.width < W * 1.2) { left = Math.min(left, box.left); right = Math.max(right, box.right); } } spans.set(el, right - left); } return spans.get(el); };
  const board = (el, line) => { if (line.width > W * 0.6) return false; for (let up = el.parentElement; up && up !== scope && !up.matches('section,article,main,body'); up = up.parentElement) if (span(up) > W * 1.25) return true; return false; };
  const quiet = '[aria-hidden="true"],script,style,noscript,template,[hidden]';
  const walk = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT), seen = new Set();
  let letters = 0;
  // Something wrong with these words, if any of them can be seen at all. The caller looks and decides.
  const suspect = (code, text, el, line, by = '', row = 0) => { const id = String(suspects.length); el.setAttribute('data-palate-suspect', `${el.getAttribute('data-palate-suspect') || ''} s${id}`.trim()); suspects.push({ id: `s${id}`, code, text, by, row, aside: code === 'cut-words' && !el.closest('h1,h2,h3') && line.width > W * 0.6 && (line.left < -4 || line.right > W + 4 || uncut(el, line) < 0.86), x: Math.max(0, line.left), y: Math.max(0, line.top), width: Math.min(W, line.right) - Math.max(0, line.left), height: Math.min(H, line.bottom) - Math.max(0, line.top) }); };
  while (walk.nextNode()) {
    const text = words(walk.currentNode.data), el = walk.currentNode.parentElement;
    if (!text || !el || el.closest(quiet) || el.closest('s,del') || (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true }))) continue;
    const range = document.createRange(), told = Boolean(el.closest('h1,h2,h3,h4,h5,h6,p,blockquote,dd')); range.selectNodeContents(walk.currentNode);
    for (const [row, line] of [...range.getClientRects()].entries()) {
      if (line.width < 6 || line.height < 6 || line.bottom <= 4 || line.top >= H - 4 || line.right <= 0 || line.left >= W) continue;
      const own = el.getBoundingClientRect(); if (own.width <= 2 || own.height <= 2) continue;
      if (line.top < 0 || line.bottom > H) continue; // half off the screen, like any page
      const strength = faded(el), left = uncut(el, line); if (left === null) { if (uncut(el, line, true) < 0.86) excused.push(['cut-words', text, row]); else if (strength >= 0.55) fine.push(`${text}#${row}`); continue; }
      if (strength < 0.1 || left < 0.12) { if (strength >= 0.1 && el.closest('[data-stage]')) excused.push(['cut-words', text, row, told]); continue; } // not there at all, which is a state of its own. In a scene that stays put it may be what doesn't fit
      letters += text.length;
      if (strength < 0.55 && !el.closest(':disabled,[aria-disabled="true"]')) found.push(['half-shown', text, '', row]);
      if (left < 0.86 || line.right > W + 4 || line.left < -4) { if (board(el, line)) excused.push(['cut-words', text, row, told]); else suspect('cut-words', text, el, line, '', row); continue; }
      let covered = 0, points = 0, edge = 0, by = ''; const crossed = new Map(), across = Math.min(24, Math.max(5, Math.round(line.width / 14)));
      // Three rows through the letters: a line that only clips the tops still reads as crossed out.
      for (let i = 0; i < across * 3; i++) {
        const x = line.left + (line.width * ((i % across) + 0.5)) / across, y = line.top + line.height * [0.38, 0.52, 0.66][Math.floor(i / across)]; if (x < 0 || x >= W) continue;
        points += 1; let under = false;
        for (const hit of document.elementsFromPoint(x, y)) {
          const inside = hit !== el && el.contains(hit) && !hit.textContent.trim() && solid(hit); // a block laid over the words from within
          if (!inside && (hit === el || el.contains(hit) || hit.contains(el))) { under = true; if (hit.contains(el) && solid(hit)) break; continue; } // a solid button hides whatever is behind it
          const box = hit.getBoundingClientRect(), thin = hit instanceof SVGGeometryElement ? getComputedStyle(hit).fill === 'none' : !hit.childElementCount && !hit.textContent.trim() && Math.min(box.width, box.height) <= 14 && solid(hit);
          if (!under && solid(hit) && passing(hit, el)) { edge += 1; break; }
          if (thin && faded(hit) > 0.35 && !hit.closest('a,button') && !el.closest('svg')) crossed.set(hit, (crossed.get(hit) || 0) + 1);
          else if (solid(hit)) { if (!under) { covered += 1; if (!by) hit.setAttribute('data-palate-cover', `${hit.getAttribute('data-palate-cover') || ''} c${suspects.length}`.trim()); by ||= `${hit.tagName.toLowerCase()}${hit.classList[0] ? `.${hit.classList[0]}` : ''}`; } break; }
        }
      }
      if (edge / points > 0.3) { excused.push(['covered-words', text, row]); continue; } // going under the edge of something that stays put, as it would under the top of the screen
      if (covered / points > 0.12) { suspect('covered-words', text, el, line, by, row); continue; }
      let struck = false;
      for (const [line, hits] of crossed) { const box = line.getBoundingClientRect(); if (hits / points < 0.45 || box.height <= 14) { found.push(['crossed-words', text, '', row]); struck = true; break; } }
      if (!struck && strength >= 0.55) fine.push(`${text}#${row}`);
    }
  }
  for (const control of scope.querySelectorAll('a,button,input:not([type="hidden"]),select,textarea,[role="button"]')) {
    if (control.closest(quiet) || (control.checkVisibility && !control.checkVisibility({ visibilityProperty: true }))) continue;
    const box = control.getBoundingClientRect(); if (box.width < 8 || box.height < 8 || box.top < 0 || box.bottom > H || box.left < 0 || box.right > W) continue;
    const strength = faded(control), left = uncut(control, box); if (left === null || strength < 0.1 || left < 0.08) continue;
    const name = words(control.textContent || control.getAttribute('aria-label') || control.name || 'a control');
    if (strength < 0.55) found.push(['half-shown', name, '', 'control']); else if (left < 0.88) suspect('half-shown', name, control, box, '', 'control'); else fine.push(`${name}#control`);
  }
  // How much of each picture is behind something plain, or cropped away. Compared between stops, because a
  // picture that is always partly behind a panel was composed that way.
  const pictures = [...scope.querySelectorAll('img,video')].map((picture, index) => {
    const box = picture.getBoundingClientRect(); if (box.width < 80 || box.height < 80 || box.bottom < 40 || box.top > H - 40 || faded(picture) < 0.1) return null;
    // Behind another picture is how a drawing is built up. Behind a panel is something else.
    let points = 0, hidden = 0, behind = 0, layered = 0;
    for (let ix = 0; ix < 6; ix++) for (let iy = 0; iy < 6; iy++) { const x = box.left + (box.width * (ix + 0.5)) / 6, y = box.top + (box.height * (iy + 0.5)) / 6; if (x < 0 || y < 0 || x >= W || y >= H) continue; points += 1; const top = document.elementsFromPoint(x, y).find(hit => solid(hit) || hit === picture); if (top && !related(top, picture)) { if (/^(?:img|video|canvas)$/i.test(top.tagName) || top instanceof SVGElement) layered += 1; else behind += 1; } if (top && !related(top, picture) && !top.textContent.trim() && !passing(top, picture) && plainBlock(top) && lid(top, picture)) hidden += 1; }
    const left = uncut(picture, box), carried = picture.closest('[data-motion="uncover"]') || document.getAnimations().some(item => item.effect?.target && (item.effect.target === picture || item.effect.target.contains(picture)));
    return points < 6 ? null : { index, behind: behind / points, layered: (behind + layered) / points, name: words(picture.alt || picture.currentSrc?.split('/').pop() || 'a picture'), hidden: Math.max(hidden / points, left !== null && carried ? 1 - left : 0) };
  }).filter(Boolean);
  lens.remove();
  return { found, fine, excused, suspects, pictures, letters };
}

/**
 * The tallest run of the screen, as a share, with nothing on it: every row the same as the one above,
 * whether that is one flat colour, an empty panel with margins beside it or a plain gradient.
 */
export function emptiest(shot) {
  const { width, height, channels, data } = shot; let run = 0, most = 0;
  for (let y = 4; y < height; y += 4) {
    let same = true;
    for (let x = 4; x < width - 4; x += 5) { const at = (y * width + x) * channels, above = at - 4 * width * channels; if (Math.abs(data[at] - data[above]) + Math.abs(data[at + 1] - data[above + 1]) + Math.abs(data[at + 2] - data[above + 2]) > 26) { same = false; break; } }
    run = same ? run + 4 : 0; most = Math.max(most, run);
  }
  return { share: most / height };
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
export const EMPTY = 0.68; // the barest good screen measured was 63%
export const BARE = 0.85; // and this much blank is empty whatever the design
/**
 * Which of these put anything on the screen that a person could see: take them away, and look for a
 * difference where each one was. It doesn't matter how they were hidden: see-through, the same colour as
 * the wall, or under a cloth. `things` are { selector, x, y, width, height } on the screen right now.
 */
export async function showing(page, things) {
  if (!things.length) return [];
  const shot = async () => decode(await page.shot()), first = await shot(), again = await shot();
  await page.run(selectors => { const lens = document.createElement('style'); lens.id = 'palate-lens'; lens.textContent = selectors.map(one => `${one},${one} *`).join(',') + '{visibility:hidden !important;transition:none !important}'; document.head.append(lens); }, things.map(item => item.selector));
  const without = await shot();
  await page.run(() => document.getElementById('palate-lens').remove());
  return things.map(({ x, y, width, height }) => { const box = { from: Math.floor(y), to: Math.ceil(y + height), left: Math.floor(x), right: Math.ceil(x + width), fine: true }; return width >= 2 && height >= 2 && difference(again, without, box) > difference(first, again, box) * 1.5 + 0.004; });
}
/** Waits for the screen to stop changing, or for the limit, whichever comes first. */
async function settled(page, limit) {
  let last = decode(await page.shot());
  for (let spent = 0, calm = 0; spent < limit && calm < 2; spent += 350) { await wait(350); const now = decode(await page.shot()); calm = difference(last, now) < 0.002 ? calm + 1 : 0; last = now; if (calm === 2) return true; }
  return false;
}
/**
 * Stops down the page and collects what was wrong at each stop. `wordsOnly` is the quick way, for the narrow
 * phones: it takes a picture only when something looks wrong.
 */
export async function rests(page, { scroll, size }, { wordsOnly = false } = {}) {
  const { height, view } = await page.run(size), last = Math.max(0, height - view), count = Math.min(22, Math.max(1, Math.ceil(last / (view * 0.4)))), faults = new Map(), pictures = new Map(), whole = new Set(), under = new Map(), excused = new Map(), frames = new Map();
  const note = (code, text, y, by = '', row = 0) => { const key = `${code}|${text}`; if (!faults.has(key)) faults.set(key, { code, text, by, rows: new Set(), y: Math.round(y) }); faults.get(key).rows.add(row); };
  const keep = async y => { if (!frames.has(Math.round(y))) frames.set(Math.round(y), await page.shot()); };
  // A band of big words going past sideways is cut by the screen on purpose. Still words that are cut aren't.
  const slides = async (items, y) => { const lefts = () => page.run(ids => ids.map(id => document.querySelector(`[data-palate-suspect~="${id}"]`)?.getBoundingClientRect().left ?? 0), items.map(item => item.id)); const before = await lefts(); await page.run(scroll, y + (y > 80 ? -70 : 70)); await wait(250); const after = await lefts(); await page.run(scroll, y); return items.map((_, index) => Math.abs(before[index] - after[index]) > 1.5); };
  const look = async y => {
    const state = await page.run(inspect), wrong = [...state.found];
    for (const line of state.fine) whole.add(line);
    for (const [code, text, row, told] of state.excused) if (!excused.has(`${text}#${row}`)) excused.set(`${text}#${row}`, { code, text, row, told, y });
    const known = item => faults.get(`${item.code}|${item.text}`)?.rows.has(item.row);
    const fresh = state.suspects.filter(item => !known(item)), across = fresh.filter(item => item.aside), sliding = across.length ? await slides(across, y) : [];
    fresh.forEach(item => { if (sliding[across.indexOf(item)] && !excused.has(`${item.text}#${item.row}`)) excused.set(`${item.text}#${item.row}`, { ...item, y }); });
    // Wholly out of sight is a finished state: the cloth is down. A sliver of it showing isn't.
    const suspects = fresh.filter(item => !sliding[across.indexOf(item)]), seen = await showing(page, suspects.map(item => ({ ...item, selector: `[data-palate-suspect~="${item.id}"]` })));
    // And whether the thing on top really hides them: a clear canvas or a sheen of glass doesn't.
    const over = suspects.filter((item, index) => seen[index] && item.code === 'covered-words'), hides = await showing(page, over.map(item => ({ ...item, selector: `[data-palate-cover~="c${item.id.slice(1)}"]` })));
    suspects.forEach((item, index) => { if (over.includes(item) && !hides[over.indexOf(item)]) whole.add(`${item.text}#${item.row}`); else if (seen[index]) wrong.push([item.code, item.text, item.by, item.row]); else if (item.code !== 'half-shown' && !under.has(`${item.text}#${item.row}`)) under.set(`${item.text}#${item.row}`, { ...item, y }); });
    if ([...under.values()].some(item => item.y === y)) await keep(y);
    await page.run(() => { for (const el of document.querySelectorAll('[data-palate-suspect],[data-palate-cover]')) { el.removeAttribute('data-palate-suspect'); el.removeAttribute('data-palate-cover'); } });
    if (!wordsOnly) for (const picture of state.pictures) { const all = pictures.get(picture.index) || []; all.push({ ...picture, y }); pictures.set(picture.index, all); }
    if (wordsOnly) return wrong;
    const empty = emptiest(decode(await page.shot())); if (empty.share > EMPTY) wrong.push(['empty-screen', `${Math.round(empty.share * 100)}%`]);
    return wrong;
  };
  const visitAgain = async y => { await page.run(scroll, y); await wait(900); await keep(y); };
  let restless = 0;
  for (let i = 0; i <= count; i++) {
    const y = (last * i) / count, from = i ? (last * (i - 1)) / count : 0;
    for (let step = 1; step <= 5; step++) { await page.run(scroll, from + ((y - from) * step) / 5); await wait(16); }
    // Somebody who has stopped: whatever stopping set off is allowed to finish, an opening longest of all.
    await wait(wordsOnly ? 1000 : 400);
    if (wordsOnly); else if (restless < 2) restless += (await settled(page, i ? 2500 : 7000)) ? 0 : 1; else await wait(1000); // some pages never stop: a loop, a clock
    // Something still passing through isn't a fault, so anything found has to be there a moment later too.
    const first = await look(y); if (!first.length) continue;
    let left = first; const same = (a, b) => a[0] === b[0] && (a[0] === 'empty-screen' || (a[1] === b[1] && a[3] === b[3]));
    for (const pause of [900, 1700, 2600]) { if (!left.length) break; await wait(pause); const now = await look(y); left = left.filter(item => now.some(other => same(item, other))); }
    if (left.length) await keep(y);
    for (const [code, text, by, row] of left) note(code, text, y, by, row);
  }
  for (const all of pictures.values()) { const shares = all.map(item => item.hidden), caught = all.find(item => item.hidden > 0.1 && item.hidden < 0.9); if (caught && Math.max(...shares) - Math.min(...shares) > 0.15) { await visitAgain(caught.y); note('half-picture', caught.name, caught.y); } }
  // Behind something at every stop: composed that way, or never seen.
  for (const all of pictures.values()) if (all.every(item => item.behind > 0.7) && !faults.has(`half-picture|${all[0].name}`)) { await visitAgain(all[0].y); note('half-picture', all[0].name, all[0].y); }
  const built = [...pictures.values()].filter(all => all.every(item => item.layered > 0.7 && item.behind <= 0.7)).map(all => all[0].name);
  // Before saying something is never right, scroll a little either way, as a person would to read it.
  const doubts = () => [...[...faults.values()].flatMap(item => (/words|shown/.test(item.code) ? [...item.rows].map(row => ({ line: `${item.text}#${row}`, y: item.y })) : [])), ...[...under, ...excused].map(([line, item]) => ({ line, y: item.y }))].filter(item => !whole.has(item.line));
  const triedBothWays = new Set([...new Set(doubts().map(item => Math.round(item.y)))].slice(0, 14));
  for (const y of triedBothWays) for (const by of [-0.15, 0.15, -0.3, 0.3, -0.5, 0.5]) {
    if (!doubts().some(item => Math.round(item.y) === y)) break;
    const to = Math.min(last, Math.max(0, y + by * view)); await page.run(scroll, to); await wait(900); await look(to);
  }
  // Out of sight at one stop is fine if it can be read at another. Never readable anywhere is not.
  for (const [line, item] of under) if (!whole.has(line)) note(item.code, item.text, item.y, item.by, item.row);
  // A bar, a band sliding past, something that scrolls sideways or the edge of a wide drawing may cut words that
  // can be read at another moment. If there's no such moment, a headline or a sentence is lost, and for a label somebody has to look.
  for (const [line, item] of excused) if (!whole.has(line) && !faults.has(`${item.code}|${item.text}`)) { await visitAgain(item.y); note(item.code, item.text, item.y, '', item.told && item.code === 'cut-words' ? item.row : 'excused'); }
  // Sure only when it never comes right. Something that is whole at one stop and not at another may be the
  // design, so that goes back with a picture of the stop for somebody to look at.
  const sure = ({ code, text, rows, y }) => (code === 'half-picture' || rows.has('excused') ? false : code === 'empty-screen' ? parseInt(text, 10) > BARE * 100 : triedBothWays.has(y) && [...rows].some(row => !whole.has(`${text}#${row}`)));
  return Object.assign([...faults.values()].map(({ rows, ...item }) => ({ ...item, sure: sure({ ...item, rows }), frame: frames.get(item.y) || null })), { built });
}
