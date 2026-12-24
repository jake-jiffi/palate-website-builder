// What someone sees when they stop scrolling. A moving page is judged in motion by whoever made it and
// at rest by everyone else, so this stops about twenty times down the page, on a phone and on a computer,
// and looks for words covered, cut or crossed out, controls and pictures caught halfway, and empty screens.
import { decode } from './pixels.mjs';

/** Runs inside the page: everything wrong with what is on screen right now. */
export function inspect() {
  const found = [], words = text => text.replace(/\s+/g, ' ').trim().slice(0, 60), W = innerWidth, H = innerHeight;
  // Decoration often lets clicks through, which also hides it from a hit test. Put it back while looking.
  const lens = document.createElement('style'); lens.textContent = '*{pointer-events:auto !important}svg *{pointer-events:visiblePainted !important}'; document.head.append(lens);
  const related = (a, b) => a === b || a.contains(b) || b.contains(a);
  const alpha = colour => { const parts = colour.match(/[\d.]+/g); return !parts ? 0 : /\/|rgba|hsla/.test(colour) && parts.length > 3 ? Number(parts[3]) : colour === 'transparent' ? 0 : 1; };
  const solid = el => { const style = getComputedStyle(el); if (Number(style.opacity) < 0.35) return false; return /^(?:img|video|canvas)$/i.test(el.tagName) || el instanceof SVGGeometryElement || alpha(style.backgroundColor) > 0.5 || /url\(/.test(style.backgroundImage); };
  // Bars fixed to the edge of the screen, and a sheet of page sliding over the last one, cover things on purpose.
  const passing = el => { for (let up = el; up && up !== document.body; up = up.parentElement) { const position = getComputedStyle(up).position; if ((position === 'fixed' || position === 'sticky') && (up.closest('header,nav,[role="banner"],dialog,[role="dialog"]') || up.getBoundingClientRect().height < H * 0.2)) return true; } const box = el.getBoundingClientRect(); return box.width >= W * 0.95 && box.bottom >= H - 2 && !el.closest('[data-stage]'); };
  const faded = el => { let opacity = 1; for (let up = el; up; up = up.parentElement) opacity *= Number(getComputedStyle(up).opacity); return opacity; };
  /** The part of a box left after every ancestor has cropped it, as a share. Things meant to scroll sideways are left alone. */
  const uncut = (el, box) => {
    let left = box.left, right = box.right, top = box.top, bottom = box.bottom;
    for (let up = el; up && up !== document.documentElement; up = up.parentElement) {
      const style = getComputedStyle(up), own = up.getBoundingClientRect(), inset = /^inset\(([^)]*)\)/.exec(style.clipPath);
      if (/auto|scroll/.test(style.overflowX + style.overflowY) && up !== document.body) return null;
      if (up !== document.body && up !== el && /hidden|clip/.test(style.overflowX)) { left = Math.max(left, own.left); right = Math.min(right, own.right); }
      if (up !== document.body && up !== el && /hidden|clip/.test(style.overflowY)) { top = Math.max(top, own.top); bottom = Math.min(bottom, own.bottom); }
      if (inset) { const part = (value = '0', of) => (value.endsWith('%') ? (parseFloat(value) / 100) * of : parseFloat(value) || 0), [t, r = t, b = t, l = r] = inset[1].split(' round')[0].trim().split(/\s+/); top = Math.max(top, own.top + part(t, own.height)); right = Math.min(right, own.right - part(r, own.width)); bottom = Math.min(bottom, own.bottom - part(b, own.height)); left = Math.max(left, own.left + part(l, own.width)); }
    }
    return (Math.max(0, right - left) * Math.max(0, bottom - top)) / (box.width * box.height);
  };
  const quiet = '[aria-hidden="true"],script,style,noscript,template,[hidden]';
  const scope = document.querySelector('main') || document.body, walk = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT), seen = new Set();
  let letters = 0;
  while (walk.nextNode()) {
    const text = words(walk.currentNode.data), el = walk.currentNode.parentElement;
    if (!text || !el || el.closest(quiet) || (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true }))) continue;
    const range = document.createRange(); range.selectNodeContents(walk.currentNode);
    for (const line of range.getClientRects()) {
      if (line.width < 6 || line.height < 6 || line.bottom <= 4 || line.top >= H - 4 || line.right <= 0 || line.left >= W) continue;
      const own = el.getBoundingClientRect(); if (own.width <= 2 || own.height <= 2) continue;
      const strength = faded(el), left = uncut(el, line); if (left === null) continue;
      if (strength < 0.1 || left < 0.12) continue; // not there at all, which is a state of its own
      letters += text.length;
      if (strength < 0.55 && !el.closest(':disabled,[aria-disabled="true"]')) found.push(['half-shown', text]);
      if (left < 0.86) { found.push(['cut-words', text]); continue; }
      if (line.right > W + 4 || line.left < -4) { found.push(['cut-words', text]); continue; }
      if (line.top < 0 || line.bottom > H) continue; // half off the screen, like any page
      let covered = 0, points = 0; const crossed = new Map(), across = Math.min(24, Math.max(5, Math.round(line.width / 14)));
      // Three rows through the letters: a line that only clips the tops still reads as crossed out.
      for (let i = 0; i < across * 3; i++) {
        const x = line.left + (line.width * ((i % across) + 0.5)) / across, y = line.top + line.height * [0.38, 0.52, 0.66][Math.floor(i / across)]; if (x < 0 || x >= W) continue;
        points += 1; let under = false;
        for (const hit of document.elementsFromPoint(x, y)) {
          if (hit === el || el.contains(hit) || hit.contains(el)) { under = true; if (hit === document.documentElement) break; continue; }
          const box = hit.getBoundingClientRect(), thin = hit instanceof SVGGeometryElement ? getComputedStyle(hit).fill === 'none' : !hit.childElementCount && !hit.textContent.trim() && Math.min(box.width, box.height) <= 14 && solid(hit);
          if (thin && !hit.closest('a,button') && !el.closest('svg')) crossed.set(hit, (crossed.get(hit) || 0) + 1);
          else if (!under && solid(hit) && !passing(hit)) { covered += 1; break; }
          else if (under && solid(hit)) break;
        }
      }
      if (covered / points > 0.12) found.push(['covered-words', text]);
      else for (const [line, hits] of crossed) { const box = line.getBoundingClientRect(); if (hits / points < 0.45 || box.height <= 14) { found.push(['crossed-words', text]); break; } }
    }
  }
  for (const control of scope.querySelectorAll('a,button,input:not([type="hidden"]),select,textarea,[role="button"]')) {
    if (control.closest(quiet) || (control.checkVisibility && !control.checkVisibility({ visibilityProperty: true }))) continue;
    const box = control.getBoundingClientRect(); if (box.width < 8 || box.height < 8 || box.top < 0 || box.bottom > H || box.left < 0 || box.right > W) continue;
    const strength = faded(control), left = uncut(control, box); if (left === null || strength < 0.1 || left < 0.08) continue;
    let covered = 0; for (const fx of [0.15, 0.4, 0.65, 0.9]) for (const fy of [0.25, 0.75]) { const top = document.elementFromPoint(box.left + box.width * fx, box.top + box.height * fy); if (top && !related(top, control) && solid(top) && !passing(top)) covered += 1; }
    if (strength < 0.55 || left < 0.88 || (covered > 0 && covered < 8)) found.push(['half-shown', words(control.textContent || control.getAttribute('aria-label') || control.name || 'a control')]);
  }
  // How much of each picture is behind something plain, or cropped away. Compared between stops, because a
  // picture that is always partly behind a panel was composed that way.
  const pictures = [...scope.querySelectorAll('img,video')].map((picture, index) => {
    const box = picture.getBoundingClientRect(); if (box.width < 80 || box.height < 80 || box.bottom < 40 || box.top > H - 40 || faded(picture) < 0.1) return null;
    let points = 0, hidden = 0;
    for (let ix = 0; ix < 6; ix++) for (let iy = 0; iy < 6; iy++) { const x = box.left + (box.width * (ix + 0.5)) / 6, y = box.top + (box.height * (iy + 0.5)) / 6; if (x < 0 || y < 0 || x >= W || y >= H) continue; points += 1; const top = document.elementsFromPoint(x, y).find(hit => solid(hit) || hit === picture); if (top && !related(top, picture) && !top.textContent.trim() && !passing(top) && !/^(?:img|video|canvas)$/i.test(top.tagName)) hidden += 1; }
    const left = uncut(picture, box), carried = picture.closest('[data-motion="uncover"]') || document.getAnimations().some(item => item.effect?.target && (item.effect.target === picture || item.effect.target.contains(picture)));
    return points < 6 ? null : { index, name: words(picture.alt || picture.currentSrc?.split('/').pop() || 'a picture'), hidden: Math.max(hidden / points, left !== null && carried ? 1 - left : 0) };
  }).filter(Boolean);
  lens.remove();
  return { found, pictures, letters };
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
export const EMPTY = 0.62;
/** Stops down the page and collects what was wrong at each stop. */
export async function rests(page, { scroll, size }) {
  const { height, view } = await page.run(size), last = Math.max(0, height - view), count = Math.min(26, Math.max(1, Math.ceil(last / (view * 0.37)))), faults = new Map(), pictures = new Map();
  const note = (code, text, y) => { const key = `${code}|${text}`; if (!faults.has(key)) faults.set(key, { code, text, y: Math.round(y) }); };
  for (let i = 0; i <= count; i++) {
    const y = (last * i) / count, from = i ? (last * (i - 1)) / count : 0;
    for (let step = 1; step <= 5; step++) { await page.run(scroll, from + ((y - from) * step) / 5); await wait(16); }
    await wait(750); // longer than the slowest ordinary movement: this is somebody who has stopped
    const state = await page.run(inspect);
    for (const [code, text] of state.found) note(code, text, y);
    for (const picture of state.pictures) { const all = pictures.get(picture.index) || []; all.push({ ...picture, y }); pictures.set(picture.index, all); }
    const empty = emptiest(decode(await page.shot())); if (empty.share > EMPTY) note('empty-screen', `${Math.round(empty.share * 100)}%`, y);
  }
  for (const all of pictures.values()) { const shares = all.map(item => item.hidden), caught = all.find(item => item.hidden > 0.1 && item.hidden < 0.9); if (caught && Math.max(...shares) - Math.min(...shares) > 0.15) note('half-picture', caught.name, caught.y); }
  return [...faults.values()];
}
