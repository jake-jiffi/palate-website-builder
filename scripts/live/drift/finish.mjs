// The finish of a rendered page, held against the pages beside it. Every fault is one its siblings do
// not have: a line that stops just short of what it should join, a card over the page margin, a
// stretch with nothing in it, a heading under the menu, a label or a rule in a style of its own.
import path from 'node:path';
import fs from 'node:fs';
import { lookAt } from './browser.mjs';

/* Runs in the page. Plain functions only: it is sent to the browser as text. */
function readFinish() {
  const main = document.querySelector('main') || document.body, box = element => { const rect = element.getBoundingClientRect(); return { left: rect.left, right: rect.right, top: rect.top + scrollY, bottom: rect.bottom + scrollY, width: rect.width, height: rect.height }; };
  const seen = element => { const style = getComputedStyle(element); return style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) > 0.05; };
  const name = element => { const words = (element.innerText || element.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 48); return words ? `"${words}"` : `${element.tagName.toLowerCase()}${element.classList[0] ? `.${element.classList[0]}` : ''}`; };
  const all = [...main.querySelectorAll('*')].filter(element => !element.closest('svg svg, defs, symbol') && seen(element)), wide = document.documentElement.clientWidth;
  // The page margin: where most of its words begin.
  const words = all.filter(element => [...element.childNodes].some(node => node.nodeType === 3 && node.textContent.trim()) && !element.closest('svg')), starts = {};
  for (const element of words) { const left = Math.round(box(element).left); if (left > 4 && left < wide * 0.25) starts[left] = (starts[left] || 0) + 1; }
  const margin = Number(Object.entries(starts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0);
  // Over the margin without reaching the edge: neither inside the page nor running off it on purpose.
  // A tilted card is measured by its own width, since a corner past the line is what tilting does.
  const over = margin < 12 ? [] : all.filter(element => {
    if (element.closest('svg') || !element.offsetWidth) return false; const rect = box(element), style = getComputedStyle(element), card = /rgba?\((?!0, 0, 0, 0\))/.test(style.backgroundColor) && !/, 0\)$/.test(style.backgroundColor) || parseFloat(style.borderTopWidth) > 0;
    const middle = (rect.left + rect.right) / 2, left = middle - element.offsetWidth / 2, right = middle + element.offsetWidth / 2; if (!card || !(element.innerText?.trim() || element.querySelector('img, svg, video, input')) || element.offsetWidth < 120 || element.offsetHeight < 60 || element.offsetWidth > wide * 0.92) return false;
    return (right > wide - margin + 4 && right < wide - 1 && left > margin) || (left < margin - 4 && left > 1 && right < wide - margin);
  }).filter((element, i, list) => !list.some(other => other !== element && other.contains(element))).map(name);
  // Lines drawn in the art: each open end either joins something or is clearly free. Nearly is a mistake.
  const loose = [];
  for (const line of main.querySelectorAll('svg path, svg line, svg polyline')) {
    const style = getComputedStyle(line); if (style.fill !== 'none' || style.stroke === 'none' || parseFloat(style.strokeWidth) <= 0 || !seen(line) || line.closest('a, button, defs, symbol')) continue;
    if ((line.getAttribute('d') || '').match(/m/gi)?.length > 1) continue; let length = 0; try { length = line.getTotalLength(); } catch { continue; } const grid = line.getScreenCTM(); if (!grid || length * grid.a < 60) continue;
    const at = [0, length].map(way => line.getPointAtLength(way)), scale = Math.hypot(grid.a, grid.b), stroke = parseFloat(style.strokeWidth) * scale; if (Math.hypot(at[0].x - at[1].x, at[0].y - at[1].y) < 1) continue;
    line.scrollIntoView({ block: 'center' }); const now = line.getScreenCTM();
    for (const point of at) {
      const x = point.x * now.a + point.y * now.c + now.e, y = point.x * now.b + point.y * now.d + now.f; if (x < 2 || y < 2 || x > innerWidth - 2 || y > innerHeight - 2) continue;
      const near = radius => { for (let turn = 0; turn < 12; turn++) { const hit = document.elementsFromPoint(x + radius * Math.cos(turn * Math.PI / 6), y + radius * Math.sin(turn * Math.PI / 6)).find(item => item !== line && item instanceof SVGGeometryElement); if (hit) { const drawn = getComputedStyle(hit), size = hit.getBoundingClientRect(); if ((drawn.fill !== 'none' || drawn.stroke !== 'none') && size.width * size.height < innerWidth * innerHeight * 0.25) return true; } } return false; };
      if (!near(stroke / 2 + 1) && !near(stroke / 2 + 3) && near(stroke / 2 + 14)) loose.push(line.getAttribute('d')?.slice(0, 40) || line.tagName);
    }
  }
  scrollTo(0, 0);
  // The largest stretch of one section with nothing in it, as a share of a screen.
  const things = all.filter(element => (words.includes(element) || /^(?:IMG|VIDEO|CANVAS|INPUT|SELECT|TEXTAREA|BUTTON|IFRAME|svg)$/.test(element.tagName)) && !(element.closest('svg') && element.tagName !== 'svg')).map(box).filter(rect => rect.width > 4 && rect.height > 4);
  const bands = [...main.querySelectorAll('section, article')].filter(element => box(element).width > wide * 0.96 && !element.querySelector('section, article')).map(element => {
    const rect = box(element), cell = 30, columns = Math.ceil(wide / cell), rows = Math.ceil(rect.height / cell), heights = Array(columns).fill(0); let best = 0;
    for (let row = 0; row < rows; row++) { const top = rect.top + row * cell; for (let column = 0; column < columns; column++) { const left = column * cell; heights[column] = things.some(item => item.left < left + cell && item.right > left && item.top < top + cell && item.bottom > top) ? 0 : heights[column] + 1; }
      for (let from = 0; from < columns; from++) for (let to = from, low = Infinity; to < columns; to++) { low = Math.min(low, heights[to]); if (!low) break; const area = Math.min((to - from + 1) * cell, wide) * low * cell; if (low * cell >= 240 && (to - from + 1) * cell >= 320 && area > best) best = area; } }
    return { section: name(element.querySelector('h1, h2, h3') || element), empty: Math.round(best / (wide * innerHeight) * 100) / 100 };
  });
  const menu = [...document.querySelectorAll('header, nav')].map(box).filter(rect => rect.top < 5 && rect.height < 200).sort((a, b) => b.bottom - a.bottom)[0];
  // How far the first heading sits up under the menu. Tight display type overlaps a little everywhere, so it is judged against its siblings.
  const top = [...main.querySelectorAll('h1')].find(seen), range = document.createRange(); let under = 0; const solid = element => /^rgb\(/.test(getComputedStyle(element).backgroundColor);
  if (menu && top && [...document.querySelectorAll('header, nav')].some(element => box(element).top < 5 && (solid(element) || [...element.children].some(solid))) && ![...top.querySelectorAll('*')].some(element => getComputedStyle(element).transform !== 'none')) { range.selectNodeContents(top); under = Math.max(0, Math.round(menu.bottom - (range.getBoundingClientRect().top + scrollY))); }
  const face = element => getComputedStyle(element).fontFamily.split(',')[0].replace(/["']/g, '').toLowerCase();
  const labels = [...main.querySelectorAll('label, legend')].filter(seen).map(element => ({ face: face(element), name: name(element) }));
  const rules = [...new Set(all.filter(element => !element.closest('svg, form') && !/^(?:BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test(element.tagName)).flatMap(element => { const style = getComputedStyle(element), rect = box(element); return rect.width < 120 ? [] : ['Top', 'Bottom'].filter(side => style[`border${side}Style`] !== 'none').map(side => Math.round(parseFloat(style[`border${side}Width`]) * 2) / 2); }).filter(size => size > 0))];
  return { margin, over: [...new Set(over)], loose: [...new Set(loose)], bands, under, heading: top ? name(top) : '', labels, rules, type: Object.fromEntries(['h1', 'h2', 'h3'].map(tag => [tag, [...main.querySelectorAll(tag)].find(seen)]).filter(([, element]) => element).map(([tag, element]) => [tag, `${Math.round(parseFloat(getComputedStyle(element).fontSize))}px ${face(element)}`])) };
}

/** The new page's faults that none of the pages beside it have. */
export function judgeFinish(mine, others) {
  const faults = [], add = (rule, todo) => faults.push({ rule, todo }), common = key => new Set(others.flatMap(item => item[key])), list = items => items.slice(0, 4).join(', ');
  const margins = others.map(item => item.margin); if (mine.margin > 0 && margins.length >= 2 && margins.every(value => Math.abs(value - margins[0]) <= 2) && Math.abs(mine.margin - margins[0]) > 4) add('own-margin', `Its words start ${mine.margin}px from the edge. Every page beside it uses ${margins[0]}px.`);
  if (mine.over.length && others.filter(item => item.over.length).length < Math.ceil(others.length / 2)) add('over-the-margin', `${list(mine.over)} ${mine.over.length === 1 ? 'crosses' : 'cross'} the page margin without reaching the edge. Bring it in, or run it right off.`);
  const loose = mine.loose.filter(line => !common('loose').has(line)); if (loose.length) add('nearly-joined', `${loose.length} drawn ${loose.length === 1 ? 'line stops' : 'lines stop'} just short of what ${loose.length === 1 ? 'it' : 'they'} should touch (${list(loose)}). Join ${loose.length === 1 ? 'it' : 'them'}.`);
  const most = Math.max(0.35, ...others.flatMap(item => item.bands.map(band => band.empty))), empty = mine.bands.filter(band => band.empty > most * 1.15); if (empty.length) add('empty-stretch', `${list(empty.map(band => band.section))} ${empty.length === 1 ? 'has' : 'have'} more empty space in one piece than any section beside it. Bring the parts together or give the space something to do.`);
  if (mine.under > Math.max(0, ...others.map(item => item.under)) + 20) add('under-the-menu', `${mine.heading} runs up under the menu and is cut off.`);
  const faces = new Set(others.flatMap(item => item.labels.map(label => label.face))), odd = faces.size ? mine.labels.filter(label => !faces.has(label.face)) : []; if (odd.length) add('label-face', `The form label ${list(odd.map(label => label.name))} is set in ${odd[0].face}. Labels on this site use ${[...faces].join(' or ')}.`);
  const sizes = common('rules'), own = sizes.size ? mine.rules.filter(size => ![...sizes].some(other => Math.abs(other - size) <= 0.5)) : []; if (own.length) add('own-rule-weight', `It draws lines ${own.map(size => `${size}px`).join(' and ')} thick. The site's are ${[...sizes].sort((a, b) => a - b).map(size => `${size}px`).join(', ')}.`);
  return faults;
}
export function readPages(project, routes, options) {
  const root = ['dist', 'dist/client'].map(name => path.join(project, name)).find(at => fs.existsSync(path.join(at, 'index.html')));
  return lookAt(root, routes, readFinish.toString(), null, options);
}
export async function checkFinish(project, route, beside, options) {
  const [mine, ...others] = await readPages(project, [route, ...beside.slice(0, 5)], options);
  return { faults: judgeFinish(mine, others), mine, others };
}
