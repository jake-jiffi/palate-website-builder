// What someone sees when they stop scrolling. A moving page is judged in motion by whoever made it and
// at rest by everyone else, so this stops about twenty times down the page, on a phone and on a computer,
// and looks for words covered, cut, faded or crossed out, drawings, controls and pictures caught halfway,
// empty screens, and a column with nearly nothing in it.
import { decode, difference } from './pixels.mjs';

// How the checks change what a page looks like for a moment. Not with a <style>: a page can say that only its own count,
// and then a word that was hidden stays where it was, which reads as a word that was never there.
export const putOn = rules => { const lens = window.__palateLens = new CSSStyleSheet(); lens.replaceSync(rules); document.adoptedStyleSheets = [...document.adoptedStyleSheets, lens]; };
export const takeOff = () => { document.adoptedStyleSheets = [...document.adoptedStyleSheets].filter(one => one !== window.__palateLens); };

/** Runs inside the page: everything wrong with what is on screen right now. */
export function inspect() {
  const levels = {}, found = [], fine = [], excused = [], suspects = [], words = text => text.replace(/\s+/g, ' ').trim().slice(0, 60), W = innerWidth, H = innerHeight;
  // Decoration often lets clicks through, which also hides it from a hit test. Put it back while looking.
  const lens = new CSSStyleSheet(); lens.replaceSync('*,*::before,*::after{pointer-events:auto !important}svg *{pointer-events:visiblePainted !important}'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, lens];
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
      if (box.width >= W * 0.95 && (box.bottom >= H - 2 || (pinned && box.top <= 2 && box.bottom < H * 0.42 && !/^(?:img|video|canvas|svg|picture)$/i.test(up.tagName) && !up.querySelector('img,video,canvas,svg')))) return true;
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
  /** The point is outside the thing itself, so what's there was drawn by its styles, before or after it. */
  const beyond = (hit, x, y) => { const box = hit.getBoundingClientRect(); return !(hit instanceof SVGElement) && (x < box.left || x > box.right || y < box.top || y > box.bottom); };
  const solidPart = hit => ['::before', '::after'].some(part => { const { content, backgroundColor, backgroundImage, opacity } = getComputedStyle(hit, part); return content !== 'none' && Number(opacity) * faded(hit) > 0.35 && (alpha(backgroundColor) > 0.5 || /url\(/.test(backgroundImage) || (/gradient\(/.test(backgroundImage) && !/rgba\(|transparent|\/ 0/.test(backgroundImage))); });
  // A label on a drawing: a few words placed by hand among shapes placed by hand. One part in front of another is how it's drawn.
  const drawing = (el, hit) => {
    if (el.closest('svg') && el.closest('svg') === hit.closest('svg')) return true; if (el.closest('h1,h2,h3,h4,h5,h6,p,a,button,label,li,dd,td,blockquote') || el.textContent.trim().length > 24) return false;
    let up = el; while (up && !up.contains(hit)) up = up.parentElement; if (!up || up.matches('section,article,main,body,header,footer,form,ul,ol')) return false;
    const placed = one => { for (let at = one; at && at !== up; at = at.parentElement) if (/absolute|fixed/.test(getComputedStyle(at).position)) return true; return false; }; return placed(el) && placed(hit);
  };
  /** Everything that's on top along with this: a cover is often a picture in a box in a box, and taking one away shows the next. */
  const branch = (hit, words) => { let up = hit; while (up.parentElement && !up.parentElement.contains(words)) up = up.parentElement; return up.contains(words) ? hit : up; };
  // A soft edge laid over whatever goes under it: a gradient that lets some of it through, on something that stays
  // put or drawn by it. A bar at the top is the edge of the screen, and nobody minds what goes under that.
  const veil = (hit, x, y) => {
    const host = hit.closest?.('*'); let pinned = host; while (pinned && !/fixed|sticky/.test(getComputedStyle(pinned).position)) pinned = pinned.parentElement;
    if (!pinned || pinned.closest('header,nav,[role="banner"],dialog,[role="dialog"]') || pinned.getBoundingClientRect().height < H * 0.2) return false;
    const past = beyond(hit, x, y); if (!past && solid(hit)) return false;
    return (past ? ['::before', '::after'] : [null, '::before', '::after']).some(part => { const { backgroundImage, content } = getComputedStyle(hit, part); return (!part || content !== 'none') && /gradient\(/.test(backgroundImage) && /transparent|rgba\([^)]*, 0(?:\.\d+)?\)|\/ 0/.test(backgroundImage); });
  };
  const board = (el, line) => { if (line.width > W * 0.6) return false; for (let up = el.parentElement; up && up !== scope && !up.matches('section,article,main,body'); up = up.parentElement) if (span(up) > W * 1.25) return true; return false; };
  const quiet = '[aria-hidden="true"],script,style,noscript,template,[hidden]';
  const walk = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT), seen = new Set();
  let letters = 0;
  // Something wrong with these words, if any of them can be seen at all. The caller looks and decides.
  const suspect = (code, text, el, line, by = '', row = 0, how = 0.5) => { const id = String(suspects.length); el.setAttribute('data-palate-suspect', `${el.getAttribute('data-palate-suspect') || ''} s${id}`.trim()); suspects.push({ id: `s${id}`, code, text, by, row, how, aside: code === 'cut-words' && !el.closest('h1,h2,h3') && line.width > W * 0.6 && (line.left < -4 || line.right > W + 4 || uncut(el, line) < 0.86), x: Math.max(0, line.left), y: Math.max(0, line.top), width: Math.min(W, line.right) - Math.max(0, line.left), height: Math.min(H, line.bottom) - Math.max(0, line.top) }); };
  while (walk.nextNode()) {
    const text = words(walk.currentNode.data), el = walk.currentNode.parentElement;
    if (!text || !el || el.closest(quiet) || el.closest('s,del') || (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true }))) continue;
    const range = document.createRange(), told = Boolean(el.closest('h1,h2,h3,h4,h5,h6,p,blockquote,dd')); range.selectNodeContents(walk.currentNode);
    for (const [row, line] of [...range.getClientRects()].entries()) {
      if (line.width < 6 || line.height < 6 || line.bottom <= 4 || line.top >= H - 4 || line.right <= 0 || line.left >= W) continue;
      const own = el.getBoundingClientRect(); if (own.width <= 2 || own.height <= 2) continue;
      if (line.top < 0 || line.bottom > H) continue; // half off the screen, like any page
      // The box round a line has room above and below the letters, and cropping that takes nothing away.
      const ink = { left: line.left, right: line.right, top: line.top + line.height * 0.16, bottom: line.bottom - line.height * (/[gjpqy,;]/.test(text) ? 0.04 : 0.2) };
      const strength = faded(el), left = uncut(el, ink); if (left === null) { if (uncut(el, ink, true) < 0.86) excused.push(['cut-words', text, row]); else if (strength >= 0.55) fine.push(`${text}#${row}`); continue; }
      if (strength < 0.1 || left < 0.12) { if (strength >= 0.1 && el.closest('[data-stage]')) excused.push(['cut-words', text, row, told]); continue; } // not there at all, which is a state of its own. In a scene that stays put it may be what doesn't fit
      letters += text.length;
      if (strength < 0.55 && !el.closest(':disabled,[aria-disabled="true"]')) { found.push(['half-shown', text, '', row]); levels[`${text}#${row}`] = strength; }
      if (left < 0.86 || line.right > W + 4 || line.left < -4) { if (board(el, line)) excused.push(['cut-words', text, row, told]); else suspect('cut-words', text, el, line, '', row, 1 - left); continue; }
      let covered = 0, points = 0, edge = 0, veiled = 0, by = '', over = null, brim = null; const tops = new Set(), mark = () => tops.forEach(top => top.setAttribute('data-palate-cover', `${top.getAttribute('data-palate-cover') || ''} c${suspects.length}`.trim())); const crossed = new Map(), across = Math.min(24, Math.max(5, Math.round(line.width / 14)));
      // Five rows through the letters, so a thin line can't slip between them.
      for (let i = 0; i < across * 5; i++) {
        const x = line.left + (line.width * ((i % across) + 0.5)) / across, y = line.top + line.height * [0.34, 0.43, 0.52, 0.61, 0.7][Math.floor(i / across)]; if (x < 0 || x >= W) continue;
        points += 1; let under = false, soft = null; const column = i % across;
        for (const hit of document.elementsFromPoint(x, y)) {
          const inside = hit !== el && el.contains(hit) && !hit.textContent.trim() && solid(hit); // a block laid over the words from within
          if (!inside && (hit === el || el.contains(hit) || hit.contains(el))) { under = true; if (hit.contains(el) && solid(hit)) break; continue; } // a solid button hides whatever is behind it
          if (beyond(hit, x, y) && !veil(hit, x, y) && !solidPart(hit)) continue; // it draws something here, and you can see through it
          const box = hit.getBoundingClientRect(), thin = hit instanceof SVGGeometryElement ? getComputedStyle(hit).fill === 'none' : !hit.childElementCount && !hit.textContent.trim() && Math.min(box.width, box.height) <= 14 && solid(hit);
          if (!under && !soft && veil(hit, x, y)) { soft = hit; continue; }
          if (!under && solid(hit) && passing(hit, el)) { edge += 1; brim ||= hit; break; }
          if (thin && faded(hit) > 0.35 && !hit.closest('a,button') && !el.closest('svg')) { if (!crossed.has(hit)) crossed.set(hit, { hits: 0, along: new Set() }); crossed.get(hit).hits += 1; crossed.get(hit).along.add(column); }
          else if (beyond(hit, x, y) ? solidPart(hit) : solid(hit)) { if (!under) { soft = null; covered += 1; over ||= hit; tops.add(branch(hit, el)); by ||= `${hit.tagName.toLowerCase()}${hit.classList[0] ? `.${hit.classList[0]}` : ''}`; } break; }
        }
        if (soft) { veiled += 1; tops.add(branch(soft, el)); }
      }
      if (edge / points > 0.3) { excused.push(['covered-words', text, row, undefined, `${brim.tagName.toLowerCase()}${brim.classList[0] ? `.${brim.classList[0]}` : ''}`]); continue; } // going under the edge of something that stays put, as it would under the top of the screen
      if (covered / points > 0.12 && covered / points < 0.6 && over && drawing(el, over)) { fine.push(`${text}#${row}`); continue; }
      if (covered / points > 0.12) { mark(); suspect('covered-words', text, el, line, by, row, covered / points); continue; }
      if (veiled / points > 0.3) { mark(); suspect('faded-words', text, el, line, '', row, (veiled / points) * 0.8); continue; }
      let struck = false;
      // Crossed out means it runs along the word. A ring round it, or a line that ends at it, only touches it.
      for (const [line, { hits, along }] of crossed) { const box = line.getBoundingClientRect(), share = along.size / across; if (share < 0.35 || drawing(el, line)) continue; if (hits / points < 0.45 || box.height <= 14) { found.push(['crossed-words', text, '', share < 0.7 ? 'excused' : row]); struck = true; break; } }
      if (!struck && strength >= 0.55) fine.push(`${text}#${row}`);
    }
  }
  for (const control of scope.querySelectorAll('a,button,input:not([type="hidden"]),select,textarea,[role="button"]')) {
    if (control.closest(quiet) || (control.checkVisibility && !control.checkVisibility({ visibilityProperty: true }))) continue;
    const box = control.getBoundingClientRect(); if (box.width < 8 || box.height < 8 || box.top < 0 || box.bottom > H || box.left < 0 || box.right > W) continue;
    const strength = faded(control), left = uncut(control, box); if (left === null || strength < 0.1 || left < 0.08) continue;
    const name = words(control.textContent || control.getAttribute('aria-label') || control.name || 'a control');
    if (Math.min(strength, left) < 0.88) levels[`${name}#control`] = Math.min(strength, left);
    if (strength < 0.55) found.push(['half-shown', name, '', 'control']); else if (left < 0.88) suspect('half-shown', name, control, box, '', 'control'); else fine.push(`${name}#control`);
  }
  /** Beside something tall that stays put, the wider of the two columns that are left. */
  function column() {
    if (W < 900) return null;
    for (const el of scope.querySelectorAll('*')) {
      if (!/sticky|fixed/.test(getComputedStyle(el).position)) continue; const box = el.getBoundingClientRect(), tall = Math.min(H, box.bottom) - Math.max(0, box.top);
      if (tall < H * 0.6 || box.width < W * 0.25 || box.width > W * 0.72 || faded(el) < 0.35) continue;
      const [left, right] = box.left > W - box.right ? [0, box.left] : [box.right, W]; if (right - left >= W * 0.25) return { left: Math.ceil(left) + 4, right: Math.floor(right) - 4, beside: { left: Math.max(0, Math.ceil(box.left)), right: Math.floor(box.right) } };
    }
    return null;
  }
  // How much of each picture is behind something plain, or cropped away. Compared between stops, because a
  // picture that is always partly behind a panel was composed that way.
  const pictures = [...scope.querySelectorAll('img,video')].map((picture, index) => {
    const box = picture.getBoundingClientRect(); if (box.width < 80 || box.height < 80 || box.bottom < 40 || box.top > H - 40 || faded(picture) < 0.1) return null;
    // Behind another picture is how a drawing is built up. Behind a panel is something else.
    let points = 0, hidden = 0, behind = 0, layered = 0, busy = 0, form = 0;
    for (let ix = 0; ix < 6; ix++) for (let iy = 0; iy < 6; iy++) { const x = box.left + (box.width * (ix + 0.5)) / 6, y = box.top + (box.height * (iy + 0.5)) / 6; if (x < 0 || y < 0 || x >= W || y >= H) continue; points += 1; const top = document.elementsFromPoint(x, y).find(hit => solid(hit) || hit === picture); if (top && !related(top, picture)) { if (/^(?:img|video|canvas)$/i.test(top.tagName) || top instanceof SVGElement) layered += 1; else { behind += 1; if (top.closest('form')) form += 1; if (top.textContent.trim() || top.closest('form') || top.querySelector('input,select,textarea,img,svg')) busy += 1; } } if (top && !related(top, picture) && !top.textContent.trim() && !top.closest('form') && !top.matches('input,select,textarea,button') && !passing(top, picture) && plainBlock(top) && lid(top, picture)) hidden += 1; }
    const left = uncut(picture, box), carried = picture.closest('[data-motion="uncover"]') || document.getAnimations().some(item => item.effect?.target && (item.effect.target === picture || item.effect.target.contains(picture)));
    return points < 6 ? null : { index, behind: behind / points, busy: behind ? busy / behind : 0, form: behind ? form / behind : 0, layered: (behind + layered) / points, name: words(picture.alt || picture.currentSrc?.split('/').pop() || 'a picture'), hidden: Math.max(hidden / points, left !== null && carried ? 1 - left : 0) };
  }).filter(Boolean);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets].filter(one => one !== lens);
  // A blank screen that somebody painted, a wash of colour or a sheen, may be the design. Bare page isn't.
  const painted = [0.25, 0.5, 0.75].every(share => document.elementsFromPoint(W / 2, H * share).some(hit => hit !== document.body && hit !== document.documentElement && /gradient\(/.test(getComputedStyle(hit).backgroundImage)));
  return { found, fine, excused, suspects, pictures, letters, levels, painted, column: column() };
}

/**
 * Runs inside the page: every drawing on the screen that's partly done, and how much of it is. A line by its
 * dashes, a rule by its stretch, anything with no words by how far it's been uncovered. Something that stays at
 * the edge of the screen to say how far down the page you are is meant to be partly done.
 */
export function drawings(known = null) {
  const list = window.__palateDrawn ||= [], out = [];
  for (const el of known ? known.map(index => list[index]) : document.querySelectorAll('body *')) {
    if (!known) if (el.textContent.trim() || /^(?:img|video|picture|script|style|br|input|progress|meter)$/i.test(el.tagName) || el.querySelector?.('img,video,input') || el.closest('[role="progressbar"],[role="slider"],[data-motion="handle"],[data-motion="uncover"]')) continue;
    const style = getComputedStyle(el), room = { width: el.offsetWidth ?? el.getBoundingClientRect().width, height: el.offsetHeight ?? el.getBoundingClientRect().height }; let share = 1, long_ = Math.max(room.width, room.height, el instanceof SVGElement ? Math.hypot(el.getBoundingClientRect().width, el.getBoundingClientRect().height) : 0);
    if (el instanceof SVGGeometryElement && style.stroke !== 'none' && style.strokeDasharray !== 'none') { const long = Number(el.getAttribute('pathLength')) || el.getTotalLength(), [dash, gap = dash] = style.strokeDasharray.split(/[, ]+/).map(parseFloat), off = Math.abs(parseFloat(style.strokeDashoffset) || 0); if (dash >= long * 0.95) share = Math.min(1, Math.max(0, 1 - off / long)); else if (gap >= long * 0.9) share = dash / long; }
    // The browser gives a share as "35%", and a sum of a share and some pixels as "calc(35% - 7.8px)".
    const parts = text => { const out = []; let depth = 0, one = ''; for (const letter of `${text} `) { if (letter === '(') depth += 1; if (letter === ')') depth -= 1; if (/[\s,]/.test(letter) && !depth) { if (one) out.push(one); one = ''; } else one += letter; } return out; };
    const length = (text, of) => { let sum = 0; for (const [, sign, number, unit] of text.replace(/^calc\(|\)$/g, '').matchAll(/([+-]?)\s*(\d*\.?\d+(?:e-?\d+)?)(%|px)?/g)) sum += (sign === '-' ? -1 : 1) * Number(number) * (unit === '%' ? of / 100 : 1); return sum; };
    const [, shape, inner] = /^(inset|polygon|circle|ellipse)\((.*)\)$/.exec(style.clipPath) || [];
    if (shape === 'inset' && room.width && room.height) { const [t, r = t, b = t, l = r] = parts(inner.split(' round')[0]), cut = (one, two, of) => Math.max(0, of - Math.max(0, length(one, of)) - Math.max(0, length(two, of))) / of, wide = cut(l, r, room.width), high = cut(t, b, room.height); if (Math.min(wide, high) < share) { share = Math.min(wide, high); long_ = wide < high ? room.width : room.height; } }
    if (shape === 'polygon' && room.width && room.height) { const at = parts(inner.replace(/^(?:nonzero|evenodd),?/, '')), points = []; for (let i = 0; i + 1 < at.length; i += 2) points.push([Math.min(room.width, Math.max(0, length(at[i], room.width))), Math.min(room.height, Math.max(0, length(at[i + 1], room.height)))]); let area = 0; points.forEach(([x, y], i) => { const [u, v] = points[(i + 1) % points.length]; area += x * v - u * y; }); share = Math.min(share, Math.abs(area) / 2 / (room.width * room.height)); }
    const turn = /^matrix\(([^)]*)\)/.exec(style.transform), [a, b, c, d] = turn ? turn[1].split(',').map(Number) : [1, 0, 0, 1], [sx, sy = sx] = style.scale === 'none' ? [1] : style.scale.split(' ').map(Number), x = Math.hypot(a, b) * sx, y = Math.hypot(c, d) * sy; if (Math.max(x, y) > 0.97 && Math.max(x, y) < 1.03) share = Math.min(share, x, y);
    // Too little of it missing, or there, for anybody to notice. A thin one with nothing else to go by is kept, in case its length is what changes.
    const thin = share === 1 && Math.min(room.width, room.height) <= 14 && Math.max(room.width, room.height) >= 20 && !(el instanceof SVGElement); if (known) { const now = el.getBoundingClientRect(); out.push({ index: list.indexOf(el), share, size: Math.round(Math.max(now.width, now.height) * 10) / 10 }); continue; } if (!thin && !(share > 0.04 && share < 0.96 && share > 0.1 && share < 0.88 && Math.min(share, 1 - share) * long_ >= 12)) continue;
    const box = (el.closest('svg') || el).getBoundingClientRect(), own = el.getBoundingClientRect(); if (own.bottom < 8 || own.top > innerHeight - 8 || own.right < 0 || own.left > innerWidth || Math.max(box.width, box.height) < 20 || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    let up = el; while (up && getComputedStyle(up).position !== 'fixed') up = up.parentElement; if (up && Math.min(up.offsetHeight ?? 99, up.offsetWidth ?? 99) <= 24) continue;
    if (!list.includes(el)) list.push(el); out.push({ index: list.indexOf(el), share: Math.round(share * 1000) / 1000, ...(thin && { size: Math.round(Math.max(own.width, own.height) * 10) / 10, most: Math.max(el.parentElement?.clientWidth || 0, el.parentElement?.clientHeight || 0) }), name: `${el.tagName.toLowerCase()}${el.classList[0] ? `.${el.classList[0]}` : el.closest('[class]') ? ` in .${el.closest('[class]').classList[0]}` : ''}` });
  }
  return out;
}

/** The share of these rows with something on them, between two sides. Lines of words count with the gaps between them. */
function filled(shot, left, right) {
  const { width, height, channels, data } = shot, rows = []; for (let y = 4; y < height; y += 4) for (let x = left; x < right; x += 4) { const at = (y * width + x) * channels, above = at - 4 * width * channels; if (Math.abs(data[at] - data[above]) + Math.abs(data[at + 1] - data[above + 1]) + Math.abs(data[at + 2] - data[above + 2]) > 26) { rows.push(y); break; } }
  let sum = 0, last = -Infinity; for (const y of rows) { sum += y - last <= 40 ? y - last : 4; last = y; } return sum / height;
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
const SPARSE = 0.36; // under this much of a column is nearly empty: three steps out of four were a third or less on the page this came from
export const BARE = 0.85; // and this much blank is empty whatever the design
/**
 * Which of these put anything on the screen that a person could see: take them away, and look for a
 * difference where each one was. It doesn't matter how they were hidden: see-through, the same colour as
 * the wall, or under a cloth. `things` are { selector, x, y, width, height } on the screen right now.
 */
export async function showing(page, things) {
  if (!things.length) return [];
  const shot = async () => decode(await page.shot()), first = await shot(), again = await shot();
  await page.run(putOn, things.map(({ selector }) => `${selector},${selector} *`).join(',') + '{visibility:hidden !important;transition:none !important}');
  const without = await shot();
  await page.run(takeOff);
  return things.map(({ x, y, width, height }) => { const box = { from: Math.floor(y), to: Math.ceil(y + height), left: Math.floor(x), right: Math.ceil(x + width), fine: true }; return width >= 2 && height >= 2 && difference(again, without, box) > difference(first, again, box) * 1.5 + 0.004; });
}
/** Whether what's on top takes away enough of the letters to notice: how much ink they show with it there, against without it. */
async function lost(page, things) {
  if (!things.length) return [];
  const shot = async rules => { await page.run(putOn, rules); const taken = decode(await page.shot()); await page.run(takeOff); return taken; };
  const gone = '{visibility:hidden !important;transition:none !important}', words = things.map(item => `${item.selector},${item.selector} *`).join() + '{-webkit-text-fill-color:transparent !important;transition:none !important}', covers = things.map(item => `${item.cover},${item.cover} *,${item.cover}::before,${item.cover}::after`).join() + gone;
  const as = decode(await page.shot()), bare = await shot(words), open = await shot(covers), both = await shot(covers + words);
  return things.map(({ x, y, width, height }) => { const box = { from: Math.floor(y), to: Math.ceil(y + height), left: Math.floor(x), right: Math.ceil(x + width), fine: true }, all = difference(open, both, box); return all > 0.002 && difference(as, bare, box) < all * 0.8; });
}
/** Waits for the screen to stop changing, or for the limit, whichever comes first. */
export async function settled(page, limit) {
  let last = decode(await page.shot());
  for (let spent = 0, calm = 0; spent < limit && calm < 2; spent += 220) { await wait(220); const now = decode(await page.shot()); calm = difference(last, now) < 0.002 ? calm + 1 : 0; last = now; if (calm === 2) return last; }
  return null;
}
/**
 * Stops down the page and collects what was wrong at each stop. `wordsOnly` is the quick way, for the narrow
 * phones: it takes a picture only when something looks wrong.
 */
export async function rests(page, { scroll, size }, { wordsOnly = false } = {}) {
  const { height, view } = await page.run(size), last = Math.max(0, height - view), count = Math.min(22, Math.max(1, Math.ceil(last / (view * 0.4)))), faults = new Map(), pictures = new Map(), whole = new Set(), under = new Map(), excused = new Map(), frames = new Map(), lines = new Map(), idle = new Map(), columns = new Map(), meant = new Set(), loose = new Set();
  const note = (code, text, y, by = '', row = 0, how = 0.1) => { const key = `${code}|${text}`; if (!faults.has(key)) faults.set(key, { code, text, by, rows: new Set(), y: Math.round(y), how }); const one = faults.get(key); one.rows.add(row); one.how = Math.max(one.how, how); };
  const keep = async y => { if (!frames.has(Math.round(y))) frames.set(Math.round(y), await page.shot()); };
  // A band of big words going past sideways is cut by the screen on purpose. Still words that are cut aren't.
  const slides = async (items, y) => { const lefts = () => page.run(ids => ids.map(id => document.querySelector(`[data-palate-suspect~="${id}"]`)?.getBoundingClientRect().left ?? 0), items.map(item => item.id)); const before = await lefts(); await page.run(scroll, y + (y > 80 ? -70 : 70)); await wait(250); const after = await lefts(); await page.run(scroll, y); return items.map((_, index) => Math.abs(before[index] - after[index]) > 1.5); };
  const look = async y => {
    const state = await page.run(inspect); let wrong = [...state.found];
    for (const line of state.fine) whole.add(line);
    for (const [code, text, row, told, by] of state.excused) if (!excused.has(`${text}#${row}`)) excused.set(`${text}#${row}`, { code, text, row, told, by, y });
    // Dimmed, or part covered, and the same wherever the page is nudged: it was made that way. How well it can be read is `look`'s question.
    const halves = [...wrong.filter(item => item[0] === 'half-shown').map(item => `${item[1]}#${item[3]}`), ...state.suspects.filter(item => item.code === 'half-shown').map(item => `${item.text}#${item.row}`)].filter(line => !meant.has(line) && !loose.has(line));
    if (halves.length) { const [up, down] = await nudged(y, async () => (await page.run(inspect)).levels); for (const line of halves) (held(state.levels[line] ?? 1, up ? up[line] ?? 1 : undefined, down ? down[line] ?? 1 : undefined) ? loose : meant).add(line); await page.run(() => { for (const el of document.querySelectorAll('[data-palate-suspect],[data-palate-cover]')) { el.removeAttribute('data-palate-suspect'); el.removeAttribute('data-palate-cover'); } }); Object.assign(state, await page.run(inspect)); wrong = [...state.found]; }
    const asMeant = (code, text, row) => code === 'half-shown' && meant.has(`${text}#${row}`); wrong = wrong.filter(([code, text, , row]) => !asMeant(code, text, row)); state.suspects = state.suspects.filter(item => !asMeant(item.code, item.text, item.row));
    const known = item => faults.get(`${item.code}|${item.text}`)?.rows.has(item.row);
    const fresh = state.suspects.filter(item => !known(item)), across = fresh.filter(item => item.aside), sliding = across.length ? await slides(across, y) : [];
    fresh.forEach(item => { if (sliding[across.indexOf(item)] && !excused.has(`${item.text}#${item.row}`)) excused.set(`${item.text}#${item.row}`, { ...item, y }); });
    // Wholly out of sight is a finished state: the cloth is down. A sliver of it showing isn't.
    const suspects = fresh.filter(item => !sliding[across.indexOf(item)]), seen = await showing(page, suspects.map(item => ({ ...item, selector: `[data-palate-suspect~="${item.id}"]` })));
    // And whether the thing on top really hides them: a clear canvas or a sheen of glass doesn't.
    const over = suspects.filter((item, index) => seen[index] && /^(?:covered|faded)-words$/.test(item.code)), hides = await lost(page, over.map(item => ({ ...item, selector: `[data-palate-suspect~="${item.id}"]`, cover: `[data-palate-cover~="c${item.id.slice(1)}"]` })));
    suspects.forEach((item, index) => { if (over.includes(item) && !hides[over.indexOf(item)]) whole.add(`${item.text}#${item.row}`); else if (seen[index]) wrong.push([item.code, item.text, item.by, item.row, item.how]); else if (item.code !== 'half-shown' && !under.has(`${item.text}#${item.row}`)) under.set(`${item.text}#${item.row}`, { ...item, y }); });
    if ([...under.values()].some(item => item.y === y)) await keep(y);
    await page.run(() => { for (const el of document.querySelectorAll('[data-palate-suspect],[data-palate-cover]')) { el.removeAttribute('data-palate-suspect'); el.removeAttribute('data-palate-cover'); } });
    if (!wordsOnly) for (const picture of state.pictures) { const all = pictures.get(picture.index) || []; all.push({ ...picture, y }); pictures.set(picture.index, all); }
    if (wordsOnly) return wrong;
    const now = decode(await page.shot()), empty = emptiest(now); if (empty.share > EMPTY) wrong.push(['empty-screen', `${Math.round(empty.share * 100)}%`, '', state.painted ? 'excused' : 0]);
    if (state.column) { const { left, right, beside } = state.column; if (filled(now, beside.left, beside.right) > 0.6) columns.set(Math.round(y), filled(now, left, right)); }
    return wrong;
  };
  // Holding the pencil: something part way there that goes on when the page is nudged down, and back when it's nudged up.
  // What only steps from one finished state to another moves one way or not at all, and what plays by itself moves on both times.
  const held = (at, up, down) => { const a = up === undefined ? null : up - at, b = down === undefined ? null : down - at, enough = one => one !== null && Math.abs(one) > 0.004; return enough(a) && enough(b) ? Math.sign(a) !== Math.sign(b) : (a === null || b === null) && (enough(a) || enough(b)); };
  const nudged = async (y, read) => { const out = []; for (const by of [-12, 12]) { if (y + by < 0 || y + by > last) { out.push(null); continue; } await page.run(scroll, y + by); await wait(420); out.push(await read()); } await page.run(scroll, y); await wait(250); return out; };
  const drawn = async y => {
    const now = (await page.run(drawings)).filter(one => !(idle.get(one.index) > 1)); if (!now.length) return; const [up, down] = await nudged(y, () => page.run(drawings, now.map(one => one.index))), value = (list, one) => { const same = list?.find(other => other.index === one.index); return same && (one.size ? same.size / 100 : same.share); };
    for (const one of now) {
      const at = one.size ? one.size / 100 : one.share, was = value(up, one), next = value(down, one); if (![was, next].some(other => other !== undefined && Math.abs(other - at) > 0.004)) idle.set(one.index, (idle.get(one.index) || 0) + 1); // made that way, and not worth asking about at every stop
      if (!held(at, was, next)) continue;
      if (!lines.has(one.index)) lines.set(one.index, { ...one, at: [] }); lines.get(one.index).at.push({ y: Math.round(y), share: one.share, size: one.size }); await keep(y);
    }
  };
  const visitAgain = async y => { await page.run(scroll, y); await wait(900); await keep(y); };
  let restless = 0;
  for (let i = 0; i <= count; i++) {
    const y = (last * i) / count, from = i ? (last * (i - 1)) / count : 0;
    for (let step = 1; step <= 5; step++) { await page.run(scroll, from + ((y - from) * step) / 5); await wait(16); }
    // Somebody who has stopped: whatever stopping set off is allowed to finish, an opening longest of all.
    await wait(wordsOnly ? 700 : 250);
    if (wordsOnly); else if (restless < 2) restless += (await settled(page, i ? 2500 : 7000)) ? 0 : 1; else await wait(1000); // some pages never stop: a loop, a clock
    // Something still passing through isn't a fault, so anything found has to be there a moment later too.
    if (!wordsOnly) await drawn(y);
    const first = await look(y); if (!first.length) continue;
    let left = first; const same = (a, b) => a[0] === b[0] && (a[0] === 'empty-screen' || (a[1] === b[1] && a[3] === b[3]));
    for (const pause of [900, 1700, 2600]) { if (!left.length) break; await wait(pause); const now = await look(y); left = left.filter(item => now.some(other => same(item, other))); }
    if (left.length) await keep(y);
    for (const [code, text, by, row, how] of left) note(code, text, y, by, row, how);
  }
  // One that grows by its length is measured against the longest it ever was, or the room it had.
  for (const { name, at, most } of lines.values()) { const long = Math.max(...at.map(one => one.size || 0), at[0].size ? most : 0), parts = at.map(one => ({ ...one, share: one.size ? one.size / long : one.share })).filter(one => one.share > 0.1 && one.share < 0.96 && (!one.size || long - one.size >= 12)); if (!parts.length) continue; const shown = parts.reduce((a, b) => (Math.abs(b.share - 0.5) < Math.abs(a.share - 0.5) ? b : a)); note('half-drawn', `${name}, ${Math.round(shown.share * 100)}% done here, and part done at ${parts.length} of ${count + 1} places`, shown.y); }
  const sparse = [...columns].filter(([, share]) => share < SPARSE).sort((a, b) => a[1] - b[1]); if (sparse.length) { const [y, share] = sparse[0]; await visitAgain(y); note('empty-column', `${Math.round(share * 100)}% of its height has something in it here, and it's like that at ${sparse.length} of ${columns.size} places`, y); }
  for (const all of pictures.values()) { const shares = all.map(item => item.hidden), caught = all.find(item => item.hidden > 0.1 && item.hidden < 0.9); if (caught && Math.max(...shares) - Math.min(...shares) > 0.15) { await visitAgain(caught.y); note('half-picture', caught.name, caught.y); } }
  // Behind something at every stop: composed that way, or never seen.
  // Behind a form, or with some of it showing round a card with words on, it was put there.
  const placed = all => all.every(item => item.form > 0.5) || (all.every(item => item.busy > 0.5) && all.some(item => item.behind < 0.95));
  for (const all of pictures.values()) if (all.every(item => item.behind > 0.7) && !placed(all) && !faults.has(`half-picture|${all[0].name}`)) { await visitAgain(all[0].y); note('half-picture', all[0].name, all[0].y); }
  const built = [...pictures.values()].filter(all => all.every(item => item.layered > 0.7 && item.behind <= 0.7)).map(all => all[0].name);
  // Before saying something is never right, scroll a little either way, as a person would to read it.
  const doubts = () => [...[...faults.values()].flatMap(item => (/words|shown/.test(item.code) ? [...item.rows].map(row => ({ line: `${item.text}#${row}`, y: item.y })) : [])), ...[...under, ...excused].map(([line, item]) => ({ line, y: item.y }))].filter(item => !whole.has(item.line));
  const triedBothWays = new Set([...new Set(doubts().map(item => Math.round(item.y)))].slice(0, 40));
  for (const y of triedBothWays) for (const by of [-0.15, 0.15, -0.3, 0.3, -0.5, 0.5]) {
    if (!doubts().some(item => Math.round(item.y) === y)) break;
    const to = Math.min(last, Math.max(0, y + by * view)); await page.run(scroll, to); await wait(900); await look(to);
  }
  // And last, with the line itself brought to the middle, which is where somebody would read it. Only the page is
  // scrolled: scrollIntoView would move a box that crops its words as well, and nobody visiting could do that.
  for (const text of [...new Set(doubts().map(item => item.line.replace(/#[^#]*$/, '')))].slice(0, 12)) {
    const at = await page.run(wanted => { const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (walk.nextNode()) if (walk.currentNode.data.replace(/\s+/g, ' ').trim().slice(0, 60) === wanted && walk.currentNode.parentElement.checkVisibility?.()) { const box = walk.currentNode.parentElement.getBoundingClientRect(); scrollTo({ top: Math.max(0, scrollY + box.top + box.height / 2 - innerHeight / 2), behavior: 'instant' }); return scrollY; } return null; }, text);
    if (at !== null) { await wait(700); await look(at); }
  }
  // Out of sight at one stop is fine if it can be read at another. Never readable anywhere is not.
  for (const [line, item] of under) if (!whole.has(line)) note(item.code, item.text, item.y, item.by, item.row, item.how);
  // A bar, a band sliding past, something that scrolls sideways or the edge of a wide drawing may cut words that
  // can be read at another moment. If there's no such moment, a headline or a sentence is lost, and for a label somebody has to look.
  for (const [line, item] of excused) if (!whole.has(line) && !faults.has(`${item.code}|${item.text}`)) { await visitAgain(item.y); note(item.code, item.text, item.y, item.by || '', item.told && item.code === 'cut-words' ? item.row : 'excused'); }
  // Sure only when it never comes right. Something that is whole at one stop and not at another may be the
  // design, so that goes back with a picture of the stop for somebody to look at.
  const sure = ({ code, text, rows, y }) => (/^(?:half-picture|half-drawn|faded-words|empty-column)$/.test(code) || rows.has('excused') ? false : code === 'empty-screen' ? parseInt(text, 10) > BARE * 100 : triedBothWays.has(y) && [...rows].some(row => !whole.has(`${text}#${row}`)));
  return Object.assign([...faults.values()].map(({ rows, ...item }) => ({ ...item, sure: sure({ ...item, rows }), frame: frames.get(item.y) || null })), { built });
}
