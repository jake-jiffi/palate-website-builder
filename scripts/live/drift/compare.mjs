// A page added later, measured against the pages it joins. It has to sit in the middle of what they
// do, not at the least of it: as many sections, as many grounds, art drawn for it alone, something to
// do where they have something to do, headings that speak the way theirs speak, the shared form as is.
import path from 'node:path';
import fs from 'node:fs';
import { listFiles, confined, atomicJson } from '../project.mjs';
import { readBuilt, sourceOf } from './built.mjs';
import { isPage } from './source.mjs';
import { attribute, inside } from './parse.mjs';
import { declarations } from './css.mjs';

export const plain = value => value.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&(?:nbsp|#160);/g, ' ').replace(/&(?:#39|rsquo|apos);/g, '’').replace(/\s+/g, ' ').trim();
const LEGAL = /^\/(?:privacy|terms|legal|cookies?|accessibility)/;
export const realPages = pages => pages.filter(page => !page.noindex && !page.error && !page.redirect && !LEGAL.test(page.route));
export const classesOf = element => String(attribute(element, 'class') || '').split(/\s+/).filter(Boolean);
const OWN = name => !/^(?:padding|container|background-color|text-|heading-style|astro-)|^(?:wrap(?:per)?|section|inner|content|block|row|grid|band|stack)$/.test(name);

/** The bands a page is made of: what is inside <main>, through any wrapper that only holds more bands. */
export function bandsOf(page) {
  const blocks = parent => page.main.filter(element => element.parent === parent && /^(?:section|article|div|form|header|aside|figure)$/.test(element.name)), banded = element => /^(?:section|article)$/.test(element.name) || classesOf(element).some(name => name.startsWith('background-color'));
  const open = (list, depth) => list.flatMap(element => { const inner = blocks(element); return depth < 5 && (inner.filter(banded).length >= 2 || (list.length === 1 && inner.length >= 2 && inner.some(item => /^(?:section|div|article)$/.test(item.name)))) ? open(inner, depth + 1) : [element]; });
  return open(blocks(page.main.find(element => element.name === 'main') || null), 0);
}
const rulesOf = page => page.rules ||= page.styles.flatMap(css => declarations(css));
/** The last value a page's styles give this element for a property, by its own classes. */
export function styleOf(page, element, property) {
  const own = classesOf(element);
  return rulesOf(page).filter(item => property.test(item.property) && !item.media && item.selector.split(',').some(part => { const last = (part.trim().split(/[\s>+~]+/).at(-1) || '').replace(/\[[^\]]*\]/g, ''), wanted = [...last.matchAll(/\.([\w-]+)/g)].map(match => match[1]); return wanted.length && !last.includes(':') && wanted.every(name => own.includes(name)); })).at(-1)?.value;
}
export function groundOf(page, element, system) {
  let name = /var\(\s*(--[\w-]+)/.exec(styleOf(page, element, /^background(?:-color)?$/) || String(attribute(element, 'style') || ''))?.[1];
  for (let i = 0; i < 6 && system.tokens.get(name)?.alias; i++) name = system.tokens.get(name).alias;
  return name || null;
}

const SHAPES = new Set(['path', 'circle', 'ellipse', 'rect', 'polygon', 'polyline', 'line', 'use', 'image']);
const GEOMETRY = ['d', 'points', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'width', 'height', 'href', 'xlink:href'];
/** Each picture on a page as the set of shapes it is drawn from, so a recoloured old drawing is still an old drawing. */
function pictures(page) {
  if (page.drawn) return page.drawn; const out = page.drawn = [];
  for (const element of page.main) {
    if (inside(element, 'a') || inside(element, 'button')) continue;
    if (element.name === 'img') { const src = String(attribute(element, 'src') || ''); if (src) out.push(new Set([`img ${src}`])); }
    if (element.name !== 'svg' || inside(element, 'svg')) continue;
    const shapes = new Set(page.main.filter(item => SHAPES.has(item.name) && item.start > element.start && item.end <= element.end).map(item => `${item.name} ${GEOMETRY.map(name => attribute(item, name) ?? '').join(' ').replace(/\s+/g, ' ').trim()}`));
    if (shapes.size >= 3) out.push(shapes);
  }
  return out;
}
const CONTROL = /^(?:button|input|select|textarea|details|dialog|output)$/;
/** The section most pages share, by its own class: a closing form, a call to ask. */
function sharedBands(pages) {
  // It is there once on each. A class several sections of one page wear is only a way of styling them.
  const seen = new Map(), general = new Set();
  for (const page of pages) { const names = bandsOf(page).flatMap(element => [...new Set(classesOf(element))]).filter(OWN); for (const name of new Set(names)) { seen.set(name, (seen.get(name) || 0) + 1); if (names.indexOf(name) !== names.lastIndexOf(name)) general.add(name); } }
  return new Set([...seen].filter(([name]) => !general.has(name)).filter(([, count]) => count >= Math.max(2, Math.ceil(pages.length * 0.6))).map(([name]) => name));
}
const within = (element, bands) => { for (let at = element; at; at = at.parent) if (bands.includes(at)) return true; return false; };

/** What one page has, measured beside the others. */
function measure(page, on, system, shared) {
  const bands = bandsOf(page), common = bands.filter(element => classesOf(element).some(name => shared.has(name)));
  const drawings = pictures(page);
  // New scenes are often old parts arranged again, so what counts is whether anything here was drawn for it.
  const drawnHere = new Set(drawings.flatMap(set => [...set]).filter(shape => on.get(shape) === 1));
  const controls = page.main.filter(element => CONTROL.test(element.name) && attribute(element, 'type') !== 'hidden' && !within(element, common));
  const headings = page.main.filter(element => element.name === 'h2' && !within(element, common)).map(element => plain(page.html.slice(element.openEnd, element.end))).filter(Boolean);
  return {
    route: page.route, sections: bands.length, grounds: [...new Set(bands.map(element => groundOf(page, element, system) || 'the page itself'))],
    pictures: drawings.length, drawnHere: [...drawnHere].some(shape => shape.startsWith('img ')) ? Math.max(4, drawnHere.size) : drawnHere.size, toDo: new Set(controls.map(element => bands.find(band => within(element, [band])))).size,
    headings: headings.length, labels: headings.filter(text => text.split(' ').length <= 2 && !/[.!?…]$/.test(text)).length,
    words: plain(page.main.filter(element => element.name === 'main').map(element => page.html.slice(element.openEnd, element.end).replace(/<svg\b[\s\S]*?<\/svg>/g, ' ')).join(' ')).split(' ').length,
  };
}
export const middle = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;
const outline = (page, element) => page.elements.filter(item => item === element || (item.start > element.start && item.end <= element.end && !inside(item, 'svg') && /^(?:form|label|input|select|textarea|button|fieldset|legend|p|h[1-6]|a)$/.test(item.name))).map(item => `${item.name}.${classesOf(item).filter(name => !/^(?:is|has)-/.test(name)).sort().join('.')}`);

/** `route` is the page being added, left out of the range; without it, the range as it stands. */
export function measurePages(project, system, route = null) {
  const all = realPages(readBuilt(project).pages), page = all.find(item => item.route === route) || null;
  // Two hundred articles are one design, so each template speaks once.
  const sources = listFiles(path.join(project, 'src/pages'), 'src/pages').filter(isPage), seen = new Set(), others = all.filter(item => { const from = sourceOf(sources, item.route) || item.route; return item !== page && !(page && from === sourceOf(sources, route) && from.includes('[')) && !seen.has(from) && seen.add(from); });
  const pages = page ? [page, ...others] : others, shared = sharedBands(others), on = new Map(); for (const item of pages) for (const shape of new Set(pictures(item).flatMap(set => [...set]))) on.set(shape, (on.get(shape) || 0) + 1);
  const siblings = others.map(item => measure(item, on, system, shared));
  const mid = key => middle(siblings.map(item => item[key])), range = { sections: mid('sections'), grounds: middle(siblings.map(item => item.grounds.length)), pictures: mid('pictures'), toDo: mid('toDo'), most: Math.max(0, ...siblings.map(item => item.sections)), labels: siblings.reduce((sum, item) => sum + item.labels, 0), headings: siblings.reduce((sum, item) => sum + item.headings, 0) };
  return { pages, page, others, shared, siblings, range, mine: page && measure(page, on, system, shared) };
}
/** Where a new page falls short of the middle of its siblings, in a sentence each. Empty when it holds its own. */
export function comparePage(project, system, route) {
  const { page, others, shared, range, mine } = measurePages(project, system, route); if (!page) return { found: false, short: [] };
  if (others.length < 3) return { found: true, mine, range, short: [], beside: others.map(item => item.route) }; // too few pages to have a middle
  const short = [], add = (rule, todo) => short.push({ rule, todo });
  if (mine.sections < range.sections) add('few-sections', `It has ${mine.sections} sections; its siblings have about ${range.sections}. Show more of what the owner gave you: the steps, the people, the place, the price. Never invent a fact to fill it.`);
  if (mine.sections > Math.max(range.most * 1.5, range.most + 2)) add('many-small-sections', `It has ${mine.sections} sections and no sibling has more than ${range.most}. Group them into a few roomy scenes.`);
  if (mine.grounds.length < Math.min(range.grounds, mine.sections)) add('few-grounds', `Its sections stand on ${mine.grounds.length} colours; its siblings use about ${range.grounds}.`);
  if (range.pictures > 0 && mine.drawnHere < 4) add('no-art-of-its-own', 'Everything drawn on it is from another page. Draw at least one new scene for its own subject, in the site\'s own way of drawing, and keep reused art in a supporting place.');
  if (range.toDo > 0 && mine.toDo < 1) add('nothing-to-do', 'Its siblings each have something to press, choose or slide. It has nothing.');
  if (mine.headings >= 2 && mine.labels / mine.headings > 0.5 && range.labels <= range.headings * 0.34) add('label-headings', `${mine.labels} of its ${mine.headings} headings are bare labels. Its siblings write lines that say something.`);
  // The shared section is one thing in many places: its form has the same fields, labels and buttons everywhere.
  const find = item => bandsOf(item).find(element => classesOf(element).some(name => shared.has(name)) && item.elements.some(inner => inner.start > element.start && inner.end <= element.end && CONTROL.test(inner.name)));
  const model = others.map(item => [item, find(item)]).filter(([, element]) => element), its = find(page);
  if (model.length >= 2) {
    const shapes = model.map(([item, element]) => outline(item, element).join('|')), usual = shapes.sort((a, b) => shapes.filter(item => item === b).length - shapes.filter(item => item === a).length)[0], agreed = shapes.filter(item => item === usual).length >= 2;
    if (!its && model.length >= Math.ceil(others.length * 0.6)) add('no-shared-section', `${model.length} of ${others.length} siblings have the same form section. It is missing here.`);
    else if (its && agreed && !shapes.includes(outline(page, its).join('|'))) add('changed-shared-form', 'The shared form was altered here. Use it exactly as the other pages do; only its heading may change.');
  }
  return { found: true, mine, range, short, beside: others.map(item => item.route) };
}

/** A new page, measured and then looked at. `look` opens it in a browser; without one that half is not checked, and says so. */
export async function holdUp(project, system, route, look) {
  const made = comparePage(project, system, route); if (!made.found) return { ok: false, page: route, short: [], finish: [], notRun: [`${route} is not in the built site. Build it, then compare.`] };
  const beside = made.beside, result = { page: route, range: made.range, mine: made.mine, short: made.short, finish: [], notRun: [] };
  if (beside.length >= 2) { try { result.finish = (await look(project, route, beside)).faults; } catch (error) { result.notRun.push(`The page was measured but not looked at: ${error.message}`); } }
  return { ok: !result.short.length && !result.finish.length && !result.notRun.length, ...result };
}

/** What the finished pages have, written down before another is added to them. */
export async function siblingsOf(project, system, read) {
  const { siblings, others, shared, range } = measurePages(project, system), notRun = []; let seen = [];
  try { seen = await read(project, others.slice(0, 6).map(page => page.route)); } catch (error) { notRun.push(`Margins, line weights and lettering were not read: ${error.message}`); }
  const form = others.flatMap(page => bandsOf(page).filter(element => classesOf(element).some(name => shared.has(name))).map(element => outline(page, element).filter(item => /^(?:label|input|select|textarea|button)/.test(item))))[0];
  const value = {
    match: range, pages: siblings.map(({ route, sections, grounds, drawnHere, toDo, labels, headings }, i) => ({ route, sections, grounds, drawnForIt: drawnHere > 3, toDo, headings: headings ? (labels / headings > 0.5 ? 'labels' : 'lines') : 'none', ...(seen[i] && { margin: `${seen[i].margin}px`, rules: seen[i].rules.map(size => `${size}px`), type: seen[i].type, labelFace: [...new Set(seen[i].labels.map(label => label.face))] }) })),
    shared: [...shared].map(name => `.${name}`), ...(form?.length && { sharedForm: form }),
  };
  fs.mkdirSync(confined(project, '.palate/keep'), { recursive: true }); atomicJson(confined(project, '.palate/keep/siblings.json'), value);
  return { ok: siblings.length > 0, ...value, notRun };
}
