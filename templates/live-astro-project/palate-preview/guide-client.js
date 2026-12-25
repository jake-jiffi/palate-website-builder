// Runs only on the local style guide. It shows each part alone inside its real page, offers every
// state the site's styles define, and collects the site's own words.
const STATES = [['', 'At rest'], [':hover', 'Pointed at'], [':focus-visible', 'Chosen by keyboard'], [':active', 'Pressed'], [':disabled', 'Switched off'], ['[aria-invalid="true"]', 'With a mistake']];
const root = document.querySelector('.palate-sg'), docs = new Set([document]), found = new Set(['']);
let current = '';

// Copy each state's rules under a switch on <html>, so a state can be shown without a mouse or a mistake.
function teach(doc) {
  const out = [];
  const read = (rules, wrap) => { for (const rule of rules) {
    if (rule.selectorText) for (const [state] of STATES) {
      if (!state || !(rule.selectorText.includes(state) || (state === ':focus-visible' && /:focus(?![\w-])/.test(rule.selectorText)) || (state.startsWith('[aria') && /aria-invalid|:user-invalid/.test(rule.selectorText)))) continue;
      const plain = rule.selectorText.replaceAll(state, '').replace(state === ':focus-visible' ? /:focus(?![\w-])/g : /$^/, '').replace(state.startsWith('[aria') ? /\[aria-invalid[^\]]*\]|:user-invalid/g : /$^/, '');
      const targets = plain.split(/,(?![^(]*\))/).map(part => part.trim()).map(part => !part || /[>+~]\s*$/.test(part) || /^[.:[]?$/.test(part) ? `${part} :is(a,button,input,select,textarea,summary)` : part);
      found.add(state); out.push(wrap(`${targets.map(part => `html[data-sg-state='${STATES.findIndex(item => item[0] === state)}'] ${part}`).join(',')}{${rule.style.cssText}}`));
    }
    if (rule.cssRules && !rule.selectorText) read(rule.cssRules, text => rule.conditionText && rule.constructor.name === 'CSSMediaRule' ? wrap(`@media ${rule.conditionText.replace(/\(hover:\s*hover\)/g, 'all').replace(/^all and \(pointer:\s*fine\)$/, 'all')}{${text}}`) : wrap(text));
  } };
  for (const sheet of doc.styleSheets) { try { read(sheet.cssRules, text => text); } catch { /* another site's stylesheet */ } }
  const style = doc.createElement('style'); style.textContent = out.join('\n'); doc.head.append(style);
}
function draw() {
  const bar = root.querySelector('.palate-sg__states'); if (!bar) return;
  // Buttons are added as states turn up and then only marked, so the keyboard keeps its place.
  for (const [state, label] of STATES) if (found.has(state) && ![...bar.children].some(item => item.dataset.state === state)) {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = label; button.dataset.state = state; button.addEventListener('click', () => { current = state; show(); draw(); });
    const order = STATES.findIndex(item => item[0] === state), next = [...bar.children].find(item => STATES.findIndex(entry => entry[0] === item.dataset.state) > order); bar.insertBefore(button, next || null);
  }
  for (const button of bar.children) button.setAttribute('aria-pressed', String(button.dataset.state === current));
}
/** A sample of light words needs a dark ground behind it to be read at all. */
function ground() {
  const light = colour => { const [r, g, b] = (colour.match(/[\d.]+/g) || [0, 0, 0]).map(Number); const [x, y, z] = [r, g, b].map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * x + 0.7152 * y + 0.0722 * z; }, canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const solid = colour => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = colour; canvas.fillRect(0, 0, 1, 1); return `rgb(${[...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3).join(',')})`; }, page = light(solid(getComputedStyle(document.body).backgroundColor)), ink = getComputedStyle(document.body).color;
  for (const sample of root.querySelectorAll('.palate-sg__row p')) { const own = light(solid(getComputedStyle(sample).color)), ratio = (Math.max(own, page) + 0.05) / (Math.min(own, page) + 0.05); if (ratio < 2) { sample.style.background = ink; sample.style.padding = '0.5em'; } }
}
function show() { for (const doc of docs) { if (current) doc.documentElement.dataset.sgState = String(STATES.findIndex(item => item[0] === current)); else delete doc.documentElement.dataset.sgState; } }

function isolate(frame) {
  const doc = frame.contentDocument; if (!doc?.body) return;
  let targets = []; try { targets = [...doc.querySelectorAll(frame.dataset.find)]; } catch { /* shown whole below */ }
  // One of each variation, not forty of the same card.
  const kinds = new Map(); for (const item of targets) if (!kinds.has(item.className)) kinds.set(item.className, item);
  const keep = [...kinds.values()].slice(0, 4), path = new Set(); for (const item of keep) for (let at = item; at; at = at.parentElement) path.add(at);
  if (!keep.length) { const note = document.createElement('p'); note.textContent = 'This part has moved or changed on the page. Ask for the style guide to be refreshed.'; frame.replaceWith(note); return; }
  const style = doc.createElement('style'); style.textContent = '[data-sg-away]{display:none!important}*,*::before,*::after{animation-timeline:auto!important;animation-play-state:running!important}html{overflow:hidden!important}'; doc.head.append(style);
  for (const item of path) if (!keep.includes(item)) for (const child of item.children) if (!path.has(child) && !/^(?:STYLE|SCRIPT|LINK|HEAD)$/.test(child.tagName)) child.dataset.sgAway = '';
  // The guide stands on the same ground as a real page, whatever order the styles arrived in.
  if (docs.size === 1) { const page = frame.contentWindow.getComputedStyle(doc.body); document.body.style.background = page.background; document.body.style.color = page.color; }
  docs.add(doc); teach(doc); draw(); show();
  const fit = () => { const boxes = keep.map(item => item.getBoundingClientRect()), bottom = Math.max(...boxes.map(box => box.bottom)) + (frame.contentWindow?.scrollY || 0); frame.style.height = `${Math.min(1400, Math.max(80, Math.ceil(bottom) + 24))}px`; };
  fit(); setTimeout(fit, 700); setTimeout(fit, 2000);
}
for (const frame of document.querySelectorAll('iframe[data-find]')) { if (frame.contentDocument?.readyState === 'complete' && frame.contentDocument.URL !== 'about:blank') isolate(frame); frame.addEventListener('load', () => isolate(frame)); }

async function voice() {
  const list = root.querySelector('.palate-sg__voice ul'), seen = new Set();
  for (const route of JSON.parse(root.dataset.routes || '[]').slice(0, 12)) {
    try {
      const page = new DOMParser().parseFromString(await (await fetch(route)).text(), 'text/html');
      for (const element of page.querySelectorAll('main h1, main h2, main .button')) { const text = element.textContent.replace(/\s+/g, ' ').trim(); if (!text || text.length > 120 || seen.has(text) || seen.size >= 16) continue; seen.add(text); const item = document.createElement('li'); item.textContent = text; list.append(item); }
    } catch { /* that page is mid-edit */ }
  }
}
teach(document); draw(); ground(); voice();
