// What a visitor reads, and hears, from the moment a page opens: every line that shows, for however short a time.
// It's put in the page before its own scripts and tells the check outside as things happen, so a page that moves on
// takes nothing with it. It reads the tab's title, descriptions, buttons, words a style draws, words drawn on a
// canvas, frames and shadow roots, open or shut. Words that are there and can't be seen aren't read.
export const HEAR = '__palateHear';

function read(ahead) {
  // Another time and another day, to see which words go by the clock.
  if (ahead) { const Real = Date; window.Date = new Proxy(Real, { construct: (kind, given, made) => Reflect.construct(kind, given.length ? given : [Real.now() + ahead], made), apply: () => new Real(Real.now() + ahead).toString(), get: (kind, name) => (name === 'now' ? () => Real.now() + ahead : Reflect.get(kind, name)) }); }
  const top_ = (() => { try { return window.top.__palate ? window.top : window; } catch { return window; } })(), inner = top_ !== window;
  const mine = (window.__palate = inner ? top_.__palate : { due: new Map(), pressed: false, shut: new WeakMap(), drawn: new WeakMap(), workers: 0 }), tell = value => { try { (window.__palateHear || top_.__palateHear)(JSON.stringify(value)); } catch { /* the page has gone */ } };
  const later = window.setTimeout.bind(window), every = window.setInterval.bind(window), forget = window.clearTimeout.bind(window);

  // Nobody is here to press the button on a box the browser puts up, or to listen.
  window.alert = said => tell({ aloud: String(said ?? '') }); window.confirm = said => { tell({ aloud: String(said ?? '') }); return true; }; window.prompt = () => 'palatecheck'; window.print = () => {};
  if (window.speechSynthesis) speechSynthesis.speak = one => tell({ aloud: String(one?.text ?? '') });
  window.Notification = class { constructor(title, more) { tell({ aloud: [title, more?.body].filter(Boolean).join(' ') }); } static permission = 'granted'; static requestPermission = async () => 'granted'; close() {} addEventListener() {} };
  for (const kind of ['error', 'unhandledrejection']) addEventListener(kind, event => { if (kind === 'unhandledrejection' || event.message) tell({ broke: true }); });

  document.addEventListener('click', event => { const link = event.target.closest?.('a[href]'); if (link && !/^(?:https?|javascript|blob|data|about):$/.test(link.protocol)) { tell({ left: link.href }); event.preventDefault(); } }, true);

  // What the page still means to do because of the press: a thank-you can come ten seconds later.
  const due = (id, wait) => { if (mine.pressed) mine.due.set(id, performance.timeOrigin + performance.now() + (Number(wait) || 0)); }, done = id => mine.due.delete(id);
  window.setTimeout = (work, wait, ...more) => { let id; id = later((...given) => { done(id); return typeof work === 'function' ? work(...given) : (0, eval)(String(work)); }, wait, ...more); due(id, wait); return id; };
  window.setInterval = (work, wait, ...more) => { const id = every(work, wait, ...more); due(id, 10_000); return id; }; // one that never ends isn't waited for all day
  window.clearTimeout = window.clearInterval = id => { done(id); forget(id); };
  if (window.Worker) window.Worker = class extends Worker { constructor(...given) { super(...given); mine.workers++; } };

  const attach = Element.prototype.attachShadow; Element.prototype.attachShadow = function (how) { const root = attach.call(this, how); mine.shut.set(this, root); watch(root); return root; };
  for (const name of ['fillText', 'strokeText']) { const draw = CanvasRenderingContext2D.prototype[name]; CanvasRenderingContext2D.prototype[name] = function (text, ...more) { const list = mine.drawn.get(this.canvas) || []; list.push(String(text)); mine.drawn.set(this.canvas, list.slice(-40)); soon(); return draw.call(this, text, ...more); }; }

  const SKIP = /^(?:SCRIPT|STYLE|TEMPLATE|NOSCRIPT|HEAD|META|LINK|TITLE|OPTION|DATALIST)$/, tidy = text => text.replace(/[\u200b-\u200d\ufeff\u00ad]/g, '').replace(/\s+/g, ' ').trim();
  /** Everything there is to read now, a line to each block, and in `from` what draws it. A name only a screen reader gives is drawn by nothing. */
  function lines() {
    const out = [], from = [], pictures = []; let run = '', drew = []; const flush = () => { const text = tidy(run), by = drew; run = ''; drew = []; if (text) { out.push(text); from.push(by); } }, add = (text, by = null) => { const line = tidy(text || ''); if (line) { out.push(line); from.push(by ? [by] : []); } };
    const cut = (a, b) => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) }), there = box => box.right - box.left > 1 && box.bottom - box.top > 1;
    const WIDE = { left: 0, top: -1e6, right: Math.max(innerWidth, 1), bottom: 1e6 };
    // `loose` is what holds something placed by its own rules, which steps out of a box that only cuts what's in line.
    const visit = (node, clip, loose, live, view) => {
      if (node.nodeType === 3) { if (!node.data.trim()) { run += ' '; return; } const range = node.ownerDocument.createRange(); range.selectNodeContents(node); if (live || [...range.getClientRects()].some(box => there(cut(box, clip)))) { run += node.data; drew.push(node); } return; }
      if (node.nodeType !== 1 || SKIP.test(node.tagName)) return; if (node.tagName === 'BR') { flush(); return; }
      const style = view.getComputedStyle(node); if (style.display === 'none') return;
      if (style.position === 'fixed') clip = WIDE; else if (style.position === 'absolute') clip = loose;
      const box = node.getBoundingClientRect(), spoken = live || node.matches('[role="status"], [role="alert"], [role="log"], output, [aria-live]:not([aria-live="off"])'), faded = style.display !== 'contents' && node.checkVisibility && !node.checkVisibility({ opacityProperty: true, contentVisibilityAuto: false }); if (faded && !spoken) return;
      const block = !/^(?:inline|contents|ruby)/.test(style.display) || /^(?:BUTTON|INPUT|TEXTAREA|SELECT)$/.test(node.tagName); // a button's words are its own, whatever they stand beside
      if (block) flush();
      const held = style.clipPath !== 'none' && /inset\((?:50|100)%/.test(style.clipPath) ? { left: 0, top: 0, right: 0, bottom: 0 } : style.overflow === 'visible' || style.display === 'contents' || /^inline$/.test(style.display) ? clip : cut(clip, box), shown = style.visibility === 'visible' && there(cut(box, held)), clear = !/^rgba\(.*,\s*0\)$|\/\s*0\)$/.test(style.color) || style.webkitTextFillColor !== style.color;
      const named = node.getAttribute('aria-label') || (shown && node.matches('img, input[type="image"], area') && node.getAttribute('alt')) || ''; if (shown || spoken) { if (named) add(named); if (shown && node.title) add(node.title); }
      if (shown) {
        if (node.matches('input[type="submit"], input[type="button"], input[type="reset"]')) add(node.value, node); else if (node.matches('input, textarea') && !node.value) add(node.placeholder);
        for (const part of ['::before', '::after']) { const drawn = view.getComputedStyle(node, part), words = drawn.visibility === 'visible' && drawn.opacity !== '0' && drawn.content.match(/"((?:[^"\\]|\\.)*)"/g); if (words) add(words.map(one => one.slice(1, -1).replace(/\\(.)/g, '$1')).join(' '), node); }
        if (node.tagName === 'CANVAS') add((mine.drawn.get(node) || []).join(' '), node); if (node.matches('img, svg, canvas, video, picture') && !named && !node.querySelector('title, text') && !(node.tagName === 'CANVAS' && mine.drawn.get(node))) pictures.push(node.tagName);
        if (node.tagName === 'svg' && node.querySelector('title')) add(node.querySelector('title').textContent);
        if (/^I?FRAME$/.test(node.tagName)) { let page = null; try { page = node.contentDocument; } catch { /* somebody else's */ } if (page?.documentElement && !page.documentElement.hasAttribute('data-stand-in')) { watch(page); visit(page.body || page.documentElement, WIDE, WIDE, false, page.defaultView || view); } }
      }
      if (clear || spoken) { const root = node.shadowRoot || mine.shut.get(node), kids = root ? root.childNodes : node.tagName === 'SLOT' && node.assignedNodes().length ? node.assignedNodes({ flatten: true }) : /^(?:TEXTAREA|SELECT|I?FRAME|CANVAS|VIDEO|OBJECT)$/.test(node.tagName) ? [] : node.childNodes; for (const kid of kids) if (kid.nodeType !== 3 || style.visibility === 'visible') visit(kid, held, style.position === 'static' ? loose : held, spoken, view); }
      if (block) flush();
    };
    if (document.body && !document.documentElement.hasAttribute('data-stand-in')) { add(document.title); visit(document.body, WIDE, WIDE, false, window); } flush(); return { lines: out, from, pictures: pictures.length };
  }
  const above = node => node.parentElement || node.getRootNode().host || null, inks = new Map(); let pot = null;
  /** Any colour a style can name, as red, green, blue and how solid it is. */
  const paint = colour => { if (!inks.has(colour)) { pot ||= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true }); pot.clearRect(0, 0, 1, 1); pot.fillStyle = '#000'; pot.fillStyle = colour; pot.fillRect(0, 0, 1, 1); const [r, g, b, a] = pot.getImageData(0, 0, 1, 1).data; inks.set(colour, [r, g, b, a / 255]); } return inks.get(colour); };
  const over = ([r, g, b, a], under, solid = a) => [r, g, b].map((one, i) => one * solid + under[i] * (1 - solid)), light = colour => { const [r, g, b] = colour.map(one => { const part = one / 255; return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  /** Really there to be read: shown, on the screen, big enough, plain enough against what's behind it, and nothing on top. */
  function clear(node) {
    const el = node.nodeType === 3 ? above(node) : node, view = el?.ownerDocument.defaultView; if (!view || (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))) return false;
    const style = view.getComputedStyle(el); if (parseFloat(style.fontSize) < 9) return false; const layers = []; let faded = 1, picture = false, solid = false;
    for (let up = el; up; up = above(up)) { const its = view.getComputedStyle(up); faded *= Number(its.opacity); if (solid) continue; if (its.backgroundImage !== 'none') picture = true; const under = paint(its.backgroundColor); if (under[3]) layers.push(under); solid = under[3] === 1; }
    // Behind a picture nobody can say how plain it is, so it's taken as read.
    if (!picture) { const behind = layers.reverse().reduce((under, one) => over(one, under), [255, 255, 255]), ink = paint(style.webkitTextFillColor || style.color), [a, b] = [light(over(ink, behind, ink[3] * faded)), light(behind)]; if ((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) < 2) return false; }
    const at = el.getBoundingClientRect(); if (at.top < 0 || at.bottom > view.innerHeight || view !== window) el.scrollIntoView({ block: 'center', behavior: 'instant' }); const range = el.ownerDocument.createRange(); if (node === el) range.selectNode(el); else range.selectNodeContents(node); const box = [...range.getClientRects()].find(one => one.width > 2 && one.height > 2); if (!box) return false;
    const x = box.left + Math.min(box.width / 2, 40), y = box.top + box.height / 2, hit = el.getRootNode().elementFromPoint?.(x, y); return Boolean(hit) && (el.contains(hit) || style.pointerEvents === 'none');
  }
  let last = '', at = 0, coming = 0;
  const say = () => { coming = 0; at = performance.now(); let now; try { const all = lines(); now = { lines: all.lines, pictures: all.pictures }; } catch (error) { now = { lines: [], pictures: 0, problem: String(error) }; } const text = JSON.stringify(now); if (text !== last) { last = text; tell(now); } };
  // A flash is caught as it appears. A page that never stops moving is read a few times a second.
  function soon() { if (inner) { top_.__palate.soon?.(); return; } if (performance.now() - at > 90) { if (coming) forget(coming); say(); } else if (!coming) coming = later(say, 40); }
  const watching = new WeakSet(); function watch(root) { if (watching.has(root)) return; watching.add(root); new MutationObserver(soon).observe(root, { subtree: true, childList: true, characterData: true, attributes: true }); }
  watch(document); if (inner) return; mine.soon = soon; mine.now = say; mine.clear = clear; mine.legible = wanted => { const { lines: all, from } = lines(); return wanted.filter(line => all.some((one, i) => one === line && from[i].length > 0 && from[i].every(clear))); }; every(soon, 250); addEventListener('load', soon);
  /** Every line somebody could see: `on` when any of it is on the screen as the page stands, and `near` when it's part of a form or read out as news. Nothing is moved to find out. */
  mine.placed = () => { const { lines: all, from } = lines(); return all.flatMap((line, i) => {
    const parts = from[i].map(node => { const el = node.nodeType === 3 ? above(node) : node, range = node.ownerDocument.createRange(); if (node.nodeType === 3) range.selectNodeContents(node); else range.selectNode(node); return { el, own: node.ownerDocument === document, boxes: [...range.getClientRects()].filter(box => box.width > 2 && box.height > 2) }; }).filter(({ el, boxes }) => el && boxes.length && (!el.checkVisibility || el.checkVisibility({ opacityProperty: true, visibilityProperty: true })));
    return parts.length ? [{ line, on: parts.some(({ own, boxes }) => !own || boxes.some(box => box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth)), near: parts.some(({ el }) => el.closest('form, [role="alert"], [role="status"], [aria-live], output')) }] : [];
  }); };
  /** How long until everything the press set going has happened, in milliseconds. */
  mine.waiting = () => { const now = performance.timeOrigin + performance.now(), ends = [...mine.due.values()].map(time => time - now), moving = document.getAnimations().map(one => { const { endTime, localTime } = one.effect?.getComputedTiming() || {}; return one.playState === 'running' && Number.isFinite(endTime) ? endTime - (localTime || 0) : 0; }); return Math.max(0, mine.workers ? 6000 : 0, ...ends, ...moving); };
}
/** `ahead` is how many milliseconds fast the page's clock is. */
export const reader = (ahead = 0) => `(${read})(${ahead})`;
