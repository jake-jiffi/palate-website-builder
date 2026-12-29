// The rules that read the built site: what a visitor's browser gets. Every page has a title and a
// social image, somebody links to it, its pictures hold their space, and it moves if its siblings do.
import fs from 'node:fs';
import path from 'node:path';
import { confined, listFiles, json } from '../project.mjs';
import { readSource, attribute, inside, lineAt } from './parse.mjs';
import { declarations } from './css.mjs';
import { isPage, routeOf, typeValueOk, TYPE, COLOUR, an } from './source.mjs';
import { literalColours, parseColour, hueWord } from './values.mjs';
import { nearestColour } from './tokens.mjs';

const slash = route => route.endsWith('/') ? route : `${route}/`;
const latest = (root, skip = () => false) => { let newest = 0; const walk = at => { const stat = fs.statSync(at); newest = Math.max(newest, stat.mtimeMs); if (stat.isDirectory()) for (const name of fs.readdirSync(at)) if (!skip(path.join(at, name))) walk(path.join(at, name)); }; if (fs.existsSync(root)) walk(root); return newest; };

/** null when the built site matches the source; otherwise why its pages can't be judged. */
export function staleBuild(project, chosen) {
  const root = builtRoot(project); if (!root) return 'The site has not been built yet.';
  const built = fs.statSync(path.join(root, 'index.html'), { throwIfNoEntry: false })?.mtimeMs; if (!built) return 'The built site has no home page.';
  // The style guide and unchosen directions never reach the built site.
  const skip = file => /\/src\/style-guide(?:\/|$)/.test(file) || (/\/src\/directions\/[^/]+/.test(file) && !file.includes(`/src/directions/${chosen}`));
  const names = ['src', 'public', 'astro.config.mjs', 'astro.config.ts'].map(name => path.join(project, name));
  return names.some(name => latest(name, skip) > built) ? 'The site has changed since it was last built.' : null;
}
function builtRoot(project) { for (const name of ['dist', 'dist/client']) { const at = confined(project, name); if (fs.existsSync(path.join(at, 'index.html'))) return at; } return null; }

/** What makes a page move: class names and attributes that animated CSS or a motion script acts on. */
function motionHooks(styles, scripts) {
  const classes = new Set(), attributes = new Set(['data-motion', 'data-signature']), elements = [];
  for (const css of styles) for (const item of declarations(css)) {
    const animated = /^(?:-webkit-)?animation(?:-name)?$/.test(item.property) ? !/^\s*(?:none|inherit|unset)\b/.test(item.value) : item.property === 'animation-timeline' || (/^transition(?:-property)?$/.test(item.property) && /\b(?:opacity|transform|translate|scale|rotate|clip-path|all|filter)\b/.test(item.value) && !/:(?:hover|focus|active)/.test(item.selector));
    if (!animated) continue;
    for (const part of item.selector.split(',')) {
      const compound = part.trim().split(/[\s>+~]+/).at(-1) || '';
      // A fade on a link or a button is feedback, not the page moving.
      if (/^transition/.test(item.property) && /^(?:a|button|input|summary|select|textarea|svg|path|label)\b/i.test(compound)) continue;
      const own = [...compound.matchAll(/\.([\w-]+)/g)].map(match => match[1]).filter(name => !/^astro-/.test(name)), marks = [...compound.matchAll(/\[(data-(?!astro)[\w-]+)/g)].map(match => match[1]);
      const scope = /\[(data-astro-cid-[\w-]+)\]/.exec(compound)?.[1], tag = /^[a-z][\w-]*/i.exec(compound)?.[0];
      if (/^transition/.test(item.property)) { if (own.length || marks.length) elements.push({ classes: own, marks, scope, soft: true }); continue; }
      if (own.length || marks.length || (tag && scope)) elements.push({ classes: own, marks, scope, tag });
    }
  }
  const motion = scripts.filter(text => /IntersectionObserver|\.animate\(|gsap|ScrollTrigger|requestAnimationFrame|ScrollTimeline|ViewTimeline|WebGL|getContext\(/.test(text));
  for (const text of motion) { for (const match of text.matchAll(/[["'`\s](data-(?!astro)[\w-]+)/g)) attributes.add(match[1]); for (const match of text.matchAll(/["'`](?:[\w-]+)?\.([A-Za-z_][\w-]*)[^"'`]*["'`]/g)) classes.add(match[1]); for (const match of text.matchAll(/dataset\.([a-zA-Z]+)/g)) attributes.add(`data-${match[1].replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}`); }
  return { classes, attributes, elements };
}
const FEEDBACK = new Set(['a', 'button', 'input', 'select', 'textarea', 'summary', 'label', 'svg', 'path', 'use']);
function moves(element, hooks) {
  const names = String(attribute(element, 'class') || '').split(/\s+/).filter(Boolean), marks = element.attributes.map(attr => attr.name.toLowerCase()), tag = element.name.toLowerCase();
  if (/^(?:video|canvas|animate|animatetransform|animatemotion)$/.test(tag)) return true;
  const feedback = FEEDBACK.has(tag);
  if (marks.some(name => hooks.attributes.has(name)) && !feedback) return true;
  if (!feedback && names.some(name => hooks.classes.has(name))) return true;
  return hooks.elements.some(hook => (!hook.soft || !feedback) && (!hook.scope || marks.includes(hook.scope)) && hook.classes.every(name => names.includes(name)) && hook.marks.every(name => marks.includes(name)) && (!hook.tag || hook.classes.length || hook.marks.length || hook.tag === tag));
}

/** `heads` reads only each page's <head>: enough to say what the site is, and quick on a big one. */
export function readBuilt(project, { heads = false } = {}) {
  const root = builtRoot(project), files = listFiles(root), pages = [];
  const cache = new Map(), asset = href => { const name = decodeURIComponent(href.split(/[?#]/)[0]).replace(/^\//, ''); if (!cache.has(name)) { const at = path.join(root, name); cache.set(name, name && at.startsWith(root) && fs.existsSync(at) && fs.statSync(at).isFile() ? fs.readFileSync(at, 'utf8') : ''); } return cache.get(name); };
  // Follow a bundle's own imports, so a script split into chunks is still read.
  const bundle = (href, seen = new Set()) => { if (seen.has(href)) return ''; seen.add(href); const text = asset(href); return text + [...text.matchAll(/(?:from|import)\s*\(?["'](\.{0,2}\/[^"']+\.js)["']/g)].map(match => bundle(path.posix.resolve(path.posix.dirname(`/${href.replace(/^\//, '')}`), match[1]), seen)).join('\n'); };
  for (const file of files.filter(name => name.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(root, file), 'utf8'), { elements } = readSource(file, heads && html.includes('</head>') ? html.slice(0, html.indexOf('</head>') + 7) : html);
    const route = slash(`/${file.replace(/(?:^|\/)index\.html$/, '').replace(/\.html$/, '')}`).replace('//', '/');
    const meta = name => elements.filter(item => item.name === 'meta').find(item => [attribute(item, 'name'), attribute(item, 'property')].includes(name));
    const metas = elements.filter(item => item.name === 'meta');
    const styles = [], scripts = [];
    if (!heads) for (const element of elements) {
      if (element.name === 'style') styles.push(element.raw?.text || '');
      if (element.name === 'link' && /stylesheet/.test(attribute(element, 'rel') || '') && /^\//.test(attribute(element, 'href') || '')) styles.push(asset(attribute(element, 'href')));
      if (element.name === 'script' && !/json/.test(attribute(element, 'type') || '')) { const src = attribute(element, 'src'); scripts.push(src ? (/^\//.test(src) ? bundle(src) : '') : `${element.raw?.text || ''}\n${[...(element.raw?.text || '').matchAll(/["'](\/[^"']+\.js)["']/g)].map(match => bundle(match[1])).join('\n')}`); }
    }
    const main = elements.filter(element => element.name === 'main' || inside(element, 'main'));
    pages.push({
      route, file, html, elements, styles, scripts, main: main.length ? main : elements.filter(element => !['header', 'footer', 'nav'].some(name => inside(element, name))),
      title: elements.find(item => item.name === 'title' && !inside(item, 'svg'))?.raw?.text.trim() || '',
      image: attribute(meta('og:image') || { attributes: [] }, 'content') || '',
      noindex: metas.some(item => /^(?:robots|googlebot)$/i.test(attribute(item, 'name') || '') && /noindex|none/i.test(attribute(item, 'content') || '')),
      redirect: metas.some(item => /^refresh$/i.test(attribute(item, 'http-equiv') || '')),
      error: /^\/(?:404|500)\/$/.test(route),
    });
  }
  // A preview build hides every page from search, home included. That says nothing about which pages
  // are meant to be found, so ask each page's own source.
  if (pages.find(page => page.route === '/')?.noindex) {
    const sources = listFiles(path.join(project, 'src/pages'), 'src/pages').filter(isPage);
    for (const page of pages) { const file = sourceOf(sources, page.route); page.noindex = Boolean(file) && readSource(file, fs.readFileSync(path.join(project, file), 'utf8')).elements.some(element => /^false$/.test(element.attributes.find(attr => attr.name === 'noindex')?.value || '') ? false : attribute(element, 'noindex') !== undefined || (element.name === 'meta' && attribute(element, 'name') === 'robots' && /noindex/.test(attribute(element, 'content') || ''))); }
  }
  return { root, files: new Set(files), pages };
}

export function sourceOf(sources, route) {
  const exact = sources.find(file => routeOf(file) === route); if (exact) return exact;
  return sources.find(file => file.includes('[') && new RegExp(`^${routeOf(file).split('/').map(part => /^\[\.\.\./.test(part) ? '.*' : /\[/.test(part) ? '[^/]+' : part.replace(/[.*+?^${}()|\\]/g, '\\$&')).join('/')}$`).test(route)) || null;
}
export const labelled = menu => page => page.route === '/' ? 'home page' : menu.has(page.route) ? `"${menu.get(page.route)}" page` : `"${(page.title.split(/\s+[|·–—-]\s+/)[0] || page.route.replace(/\//g, ' ').trim()).replace(/&amp;/g, '&')}" page`;

export function scanBuilt(project, source) {
  const { pages, files } = readBuilt(project), sources = [...source.texts.keys()].filter(isPage), findings = [], label = labelled(menuWords(pages.find(page => page.route === '/')));
  const site = pages.filter(page => !page.redirect), real = site.filter(page => !page.error);
  const find = (rule, page, detail) => findings.push({ rule, file: sourceOf(sources, page.route) || page.file, line: 0, route: page.route, ...detail });

  const ways = new Map();
  for (const page of site) for (const element of page.elements) {
    if (!['a', 'area'].includes(element.name.toLowerCase())) continue;
    let href = attribute(element, 'href'); if (typeof href !== 'string' || !href || /^(?:#|mailto:|tel:|sms:|javascript:)/i.test(href)) continue;
    let url; try { url = new URL(href.replace(/&amp;/g, '&'), `https://site.invalid${page.route}`); } catch { continue; }
    const own = attribute(page.elements.find(item => item.name === 'link' && attribute(item, 'rel') === 'canonical') || { attributes: [] }, 'href');
    let host = ''; try { host = new URL(own).host; } catch { /* no canonical */ }
    if (url.host !== 'site.invalid' && url.host !== host) continue;
    const target = slash(decodeURI(url.pathname).replace(/(?:index)?\.html$/, '')).replace('//', '/');
    if (target !== page.route) ways.set(page.route, (ways.get(page.route) || new Set()).add(target));
  }
  // Found means found from the home page. Two pages that only link to one another are both lost.
  const linked = new Set(['/']), queue = ['/']; while (queue.length) for (const next of ways.get(queue.pop()) || []) if (!linked.has(next)) { linked.add(next); queue.push(next); }
  for (const page of real) {
    if (!page.title) find('missing-title', page, { say: `The ${label(page)} has no title, so it shows up blank in search and in browser tabs.`, todo: 'Pass the layout a real title for this page.' });
    if (!page.noindex) {
      const local = page.image && (() => { try { return new URL(page.image, 'https://site.invalid').pathname.replace(/^\//, ''); } catch { return ''; } })();
      let host = ''; try { host = new URL(page.image).host; } catch { /* relative */ }
      const canonical = page.elements.find(item => item.name === 'link' && attribute(item, 'rel') === 'canonical'); let own = ''; try { own = new URL(attribute(canonical, 'href')).host; } catch { /* none */ }
      if (!page.image) find('missing-social-image', page, { say: `The ${label(page)} has no picture to show when someone shares its link.`, todo: 'Give the page a social image (og:image) through the layout\'s image prop.' });
      else if ((!host || host === own) && local && !files.has(decodeURIComponent(local))) find('missing-social-image', page, { say: `The ${label(page)}'s sharing picture is missing from the site.`, todo: `og:image points at /${local}, which is not in the built site.` });
      if (page.route !== '/' && !linked.has(page.route)) find('unlinked-page', page, { say: `Nobody can find the ${label(page)}: nothing on your site links to it.`, todo: `Link to ${page.route} from the navigation, the footer or the page it belongs with. A page meant only for people with the link is marked noindex.` });
    }
    const bare = page.elements.filter(element => element.name.toLowerCase() === 'img' && !inside(element, 'noscript') && !/^data:/.test(attribute(element, 'src') || '') && !holdsSpace(element));
    for (const [src, element] of new Map(bare.map(element => [String(attribute(element, 'src') || ''), element]))) find('image-no-size', page, { selector: src, value: src, say: `A picture on the ${label(page)} makes the page jump while it loads.`, todo: `The picture ${src.slice(0, 120)} needs its width and height (Astro's <Image> sets them).`, alt: attribute(element, 'alt') });
  }

  // Styles worked out by code (a colour from a list, a size from a setting) only show once the page is
  // built, so the same rules read every style attribute there. What the source already showed is not said twice.
  const known = new Set(source.findings.filter(item => /literal$/.test(item.rule)).flatMap(item => [item.value, ...literalColours(String(item.value)).map(found => found.text)]));
  const near = value => { const found = nearestColour(source.system, value); return found && found.kin && found.distance <= 0.02; };
  for (const page of real) for (const element of page.elements) {
    const style = attribute(element, 'style'); if (typeof style !== 'string' || !style || inside(element, 'iframe')) continue;
    // A swatch shows a colour that is for sale. It is the goods, not the site.
    let swatch = false; for (let at = element; at && !swatch; at = at.parent) swatch = /swatch|colou?r-(?:chip|dot|option|picker)/i.test(String(attribute(at, 'class') || '')); if (swatch) continue;
    for (const item of declarations(`x{${style.replace(/&quot;/g, '"').replace(/&#39;/g, "'")}}`)) {
      const colour = (COLOUR.test(item.property) || item.property.startsWith('--')) && literalColours(item.value).map(found => parseColour(found.text)).find(value => value && value.alpha > 0 && !near(value)), type = !colour && TYPE.has(item.property) && !typeValueOk(item.value); if ((!colour && !type) || known.has(item.value)) continue;
      const closest = colour && nearestColour(source.system, colour, item.property), word = colour && hueWord(colour);
      find(colour ? 'colour-literal' : 'type-literal', page, { ask: true, thing: colour ? an(word) : 'a text style', selector: element.name, property: item.property, value: item.value, say: colour ? `The ${label(page)} has a ${word} that isn't one of your colours.${closest ? ` The closest is ${closest.name}.` : ''} Keep the new ${word}, or use the one you have?` : `The ${label(page)} has a text style of its own. Keep it, or match it to the rest?`, todo: `Something in the code sets ${item.property}: ${item.value} on a <${element.name}>. To keep it: \`system add\`, then pass var(--token) in its place.${closest ? ` To match: var(${closest.token.name}).` : ''}` });
    }
  }

  // Motion is judged on what is inside <main>: a shared header that moves says nothing about the page.
  const cache = new Map(), hooksFor = page => { const key = JSON.stringify([page.styles.map(text => text.length + text.slice(0, 80)), page.scripts.map(text => text.length + text.slice(0, 80))]); if (!cache.has(key)) cache.set(key, motionHooks(page.styles, page.scripts)); return cache.get(key); };
  const judged = real.filter(page => !page.noindex && !quiet(page));
  const still = judged.filter(page => { const hooks = hooksFor(page); return !page.main.some(element => moves(element, hooks)); });
  // One still page among moving ones is a slip; a site where most pages are still is a choice.
  const kinds = list => new Set(list.map(page => sourceOf(sources, page.route) || page.file)).size;
  if (judged.length >= 2 && kinds(still) * 2 < kinds(judged)) for (const page of still) find('still-page', page, { say: `The other pages move as you scroll. The ${label(page)} sits still, so it feels like a different site.`, todo: `Give its main blocks the site's own motion: data-motion="arrive" where src/motion/motion.css is imported by the layout, or the same reveal ${judged.find(item => !still.includes(item))?.route || 'its siblings'} uses.` });
  // Pages made from one template share one cause, so they are one finding with a count.
  const grouped = new Map();
  for (const item of findings) { const key = item.rule === 'unlinked-page' ? `${item.rule}|${item.route}` : `${item.rule}|${item.file}|${item.value || ''}`; if (grouped.has(key)) grouped.get(key).also.push(item.route); else grouped.set(key, { ...item, also: [] }); }
  return { findings: [...grouped.values()], pages: site.map(({ route, title, noindex, error, image }) => ({ route, title, noindex, error, image: Boolean(image) })) };
}
/** Every word a visitor can read or hear on the built pages, page by page, with the ones CSS writes. */
export function wordsOn(project) {
  const plain = text => text.replace(/\s+/g, ' ').trim();
  return new Map(readBuilt(project).pages.map(page => [page.route, [
    ...page.html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|template)\b[\s\S]*?<\/\1\s*>/gi, ' ').split(/<[^>]*>/).map(plain),
    ...page.elements.flatMap(element => ['alt', 'title', 'aria-label', 'aria-description', 'placeholder', 'value', 'label', 'content'].map(name => attribute(element, name)).filter(value => typeof value === 'string').map(plain)),
    ...page.styles.flatMap(css => declarations(css).filter(item => item.property === 'content').map(item => plain(item.value))),
  ].filter(Boolean)]));
}
function holdsSpace(element) {
  const has = name => { const value = attribute(element, name); return value !== undefined && /^\d/.test(String(value)); };
  if (has('width') && has('height')) return true;
  const style = String(attribute(element, 'style') || ''); return /aspect-ratio\s*:/.test(style) || (/(?:^|;)\s*width\s*:(?!\s*auto)/.test(style) && /(?:^|;)\s*height\s*:(?!\s*auto)/.test(style)) || /display\s*:\s*none/.test(style);
}
/** Pages meant to be short and plain: legal and reference text, and the page that says thanks. Whole words, so a page selling privacy doors is not one. */
const PLAIN = /^(?:privacy|cookies?|legal|terms|disclaimers?|accessibility|refunds?|returns|shipping|thanks|thank-you|confirmation|success)(?:-(?:and|of|the|policy|policies|notice|statement|conditions|service|use|cookies?|privacy|terms|refunds?|returns|shipping|exchanges|you|page|information))*$/;
export const isPlain = route => PLAIN.test(route.split('/').filter(Boolean).at(-1) || '');
const quiet = page => isPlain(page.route);
/** What the menu calls each page. People know their pages by those words, not by what search engines are told. */
export function menuWords(home) {
  const menu = new Map(); if (!home) return menu; const { elements } = readSource('home.html', home.html), words = element => home.html.slice(element.openEnd, element.end).replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&(?:#39|rsquo|apos);/g, '’').replace(/\s+/g, ' ').trim();
  for (const element of elements) if (element.name === 'a') {
    // A link can carry a long and a short wording for different screens. One is enough.
    const inner = elements.filter(item => item.parent === element && /^(?:span|b|strong|em|div)$/.test(item.name) && words(item)), text = inner.length > 1 ? words(inner[0]) : words(element), route = String(attribute(element, 'href') || '').split(/[?#]/)[0].replace(/\/?$/, '/');
    if (text && text.length < 32 && !menu.has(route)) menu.set(route, text);
  }
  return menu;
}
