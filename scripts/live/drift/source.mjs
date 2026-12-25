// The rules that read a site's source: type and colour come from the system, whichever way they are
// written; every part a page uses is in the style guide; every part is used. Each finding carries
// `say` (for the owner), `todo` (for whoever is editing) and, where there is one right answer, `edits`.
import fs from 'node:fs';
import path from 'node:path';
import { listFiles, readState } from '../project.mjs';
import { declarations, plainCss } from './css.mjs';
import { readSource, attribute, lineAt } from './parse.mjs';
import { literalColours, parseColour, pixels, hueWord, isGrey, closing } from './values.mjs';
import { SYSTEM, isSystem, readSystem, nearestColour, nearestSize } from './tokens.mjs';

export const TYPE = new Set(['font-size', 'line-height', 'letter-spacing', 'font-weight', 'font-family', 'font']);
export const COLOUR = /^(?:color|background(?:-color|-image)?|border(?:-(?:top|right|bottom|left|block|inline)(?:-start|-end)?)?(?:-color)?|outline(?:-color)?|fill|stroke|box-shadow|text-shadow|text-decoration(?:-color)?|caret-color|accent-color|column-rule(?:-color)?|filter|stop-color|flood-color|-webkit-text-(?:stroke|fill-color).*)$/;
const SPACING = /^(?:padding|margin)(?:-(?:top|right|bottom|left|block|inline)(?:-start|-end)?)?$|^(?:row-|column-)?gap$/;
const ABSOLUTE = /-?\d*\.?\d+(?:px|rem|vw|vh|vmin|vmax|svh|dvh|lvh|svw|dvw|lvw|vi|vb|cqw|cqi|pt|pc|cm|mm|in|ch|ex|cap|lh|rlh|q)\b/i;
const KEYWORD = /^(?:inherit|initial|unset|revert|revert-layer|normal|auto|none|bolder|lighter|smaller|larger)$/i;
const GENERIC_FONT = /\b(?:serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-serif|ui-sans-serif|ui-monospace|ui-rounded|emoji|math)\b/gi;
const MARKUP = /\.(?:astro|[jt]sx)$/, SCRIPT = /\.[cm]?[jt]s$/, PART = /\.(?:astro|[jt]sx|vue|svelte)$/;
const REQUIRED = ['.padding-global', '.container-', '.padding-section-', '.heading-style-h1', '.heading-style-h2', '.heading-style-h3', '.heading-style-h4', '.heading-style-h5', '.heading-style-h6', '.text-size-regular'];
const PALETTE = /^(?:[\w-]+:)*(?:text|bg|border|ring|fill|stroke|from|via|to|outline|decoration|shadow|accent|caret|divide|placeholder)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}(?:\/\d+)?$/;

/** Ink on paper, and a person's own high-contrast colours, are not the site's to theme. A rule that also applies on screen is. */
const APART = /^(?:only\s+)?print\b|\(\s*(?:forced-colors\s*:\s*active|prefers-contrast\s*:\s*(?:more|less|custom))\s*\)/;
const apart = media => (media || '').toLowerCase().split('@media').some(list => list.trim() && list.split(',').every(query => APART.test(query.trim()) && !/^not\b/.test(query.trim())));
export function withoutVars(value) { let out = ''; for (let i = 0; i < value.length;) { if (/^var\(/i.test(value.slice(i, i + 4)) && !/[\w-]/.test(value[i - 1] || '')) i = closing(value, i + 3) + 1; else out += value[i++]; } return out; }
export function typeValueOk(value) {
  const plain = value.replace(/!important/i, '').trim();
  if (KEYWORD.test(plain) || /^-?\d*\.?\d+(?:em|%)$/.test(plain) || /^[01]$/.test(plain)) return true; // 0 and 1 are resets
  if (!/var\(/.test(plain)) return false;
  const rest = withoutVars(plain).replace(GENERIC_FONT, '');
  return !ABSOLUTE.test(rest) && !/["']/.test(rest) && !/\b(?!calc|clamp|min|max)[a-z][a-z-]{2,}\b/i.test(rest);
}
const cssName = name => name.startsWith('--') ? name : name.replace(/^(?:webkit|moz)(?=[A-Z])/i, '-webkit').replace(/[A-Z]/g, c => `-${c.toLowerCase()}`);

// ---- Script ----------------------------------------------------------------------------------

// The `key: value` pairs of the object literal whose `{` is tokens[at], nested objects included.
function objectPairs(tokens, at) {
  const pairs = []; let depth = 0;
  for (let i = at; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.type === 'punct' && '{(['.includes(token.value)) depth++;
    else if (token.type === 'punct' && '})]'.includes(token.value)) { if (--depth === 0) return { pairs, end: i }; }
    else if (token.type === 'punct' && token.value === ':' && ['name', 'string'].includes(tokens[i - 1]?.type) && /^[{,]$/.test(tokens[i - 2]?.value)) {
      const values = []; let inner = 0;
      for (let j = i + 1; j < tokens.length; j++) {
        const value = tokens[j];
        if (value.type === 'punct' && inner === 0 && /^[,}]$/.test(value.value)) break;
        if (value.type === 'punct' && '{(['.includes(value.value)) inner++; else if (value.type === 'punct' && '})]'.includes(value.value)) inner--;
        if (inner === 0 && ['string', 'number', 'template'].includes(value.type)) values.push(value);
      }
      if (values.length) pairs.push({ property: cssName(tokens[i - 1].value), values });
    }
  }
  return { pairs, end: tokens.length };
}
const templateText = token => token.type === 'template' ? token.value.join('var(--x)') : token.value;
function initialiser(tokens, name) {
  for (let i = 0; i < tokens.length; i++) if (tokens[i].type === 'name' && tokens[i].value === name && /^(?:const|let|var)$/.test(tokens[i - 1]?.value)) {
    for (let j = i + 1; j < tokens.length && tokens[j].value !== ';'; j++) if (tokens[j].value === '=' && tokens[j + 1]?.value === '{') return j + 1;
  }
  return -1;
}
/** The `name:` an expression inside an object literal belongs to. */
function propertyBefore(tokens, i) { for (let j = i - 1, depth = 0; j > 0; j--) { const { value, type } = tokens[j]; if (type === 'punct' && '})]'.includes(value)) depth++; else if (type === 'punct' && '{(['.includes(value)) { if (depth-- === 0) return null; } else if (depth === 0 && value === ':' && ['name', 'string'].includes(tokens[j - 1].type) && /^[{,]$/.test(tokens[j - 2]?.value)) return cssName(tokens[j - 1].value); else if (depth === 0 && value === ',') return null; } return null; }
/** `const accent = '#0af'`: the token holding the value. */
function plainValue(code, name) { for (let i = 1; i < code.length; i++) if (code[i].value === name && code[i].type === 'name' && /^(?:const|let|var)$/.test(code[i - 1].value) && code[i + 1]?.value === '=' && ['string', 'number', 'template'].includes(code[i + 2]?.type) && /^(?:;|const|let|var|import|export|function|\})$|^$/.test(code[i + 3]?.value ?? '')) return code[i + 2]; return null; }
const memberAt = (code, at, name) => { for (let i = at + 1, depth = 1; i < code.length && depth; i++) { if (code[i].type === 'punct' && '{(['.includes(code[i].value)) depth++; else if (code[i].type === 'punct' && '})]'.includes(code[i].value)) depth--; else if (depth === 1 && code[i].value === name && code[i + 1]?.value === ':' && code[i + 2]?.value === '{') return i + 2; } return code.length; };
/** The names an object literal gives values to, whatever the values are; null where it takes in another object whole. */
function keysAt(tokens, at) {
  const names = []; let depth = 0;
  for (let i = at; i < tokens.length; i++) {
    const { type, value } = tokens[i];
    if (type === 'punct' && '{(['.includes(value)) depth++; else if (type === 'punct' && '})]'.includes(value)) { if (--depth === 0) break; }
    else if (depth === 1 && type === 'punct' && value === '.' && tokens[i + 1]?.value === '.') return null;
    else if (depth === 1 && /^[{,]$/.test(tokens[i - 1]?.value) && ['name', 'string'].includes(type)) names.push(value);
  }
  return names;
}
/** Custom properties a part hands to its own styles: define:vars, and a style attribute put together in code.
 * `all` is false where a whole object is passed and its names can't be read here. */
function handedOver(doc) {
  const names = new Set(); let all = true;
  const object = (tokens, at) => { const keys = keysAt(tokens, at); if (keys) for (const key of keys) names.add(`--${key.replace(/^--/, '')}`); return Boolean(keys); };
  for (const element of doc.elements) for (const attr of element.attributes) if (attr.tokens && ['define:vars', 'style'].includes(attr.name)) {
    for (const token of attr.tokens) if (['string', 'template'].includes(token.type)) for (const match of templateText(token).matchAll(/--[\w-]+/g)) names.add(match[0]);
    if (attr.name !== 'define:vars') continue;
    const [first] = attr.tokens; if (first?.value === '{') { if (!object(attr.tokens, 0)) all = false; continue; }
    const at = attr.tokens.length === 1 && first?.type === 'name' ? initialiser(doc.code, first.value) : -1; if (at < 0 || !object(doc.code, at)) all = false;
  }
  return { names, all };
}
/** Styles written from script: style={...}, define:vars, el.style.x =, setProperty, cssText, animate(). */
function scriptStyles(doc, resolveImport) {
  const out = [], add = (pairs, how) => { for (const pair of pairs) for (const token of pair.values) out.push({ property: pair.property, token, how }); };
  const css = (token, how) => { for (const item of declarations(`x{${templateText(token)}}`)) out.push({ property: item.property, token, value: item.value, how, whole: true }); };
  for (const element of doc.elements) for (const attr of element.attributes) {
    if (!['style', 'define:vars'].includes(attr.name) || !attr.tokens) continue;
    const { tokens } = attr;
    if (attr.name === 'define:vars') { add(objectPairs(tokens, 0).pairs.map(pair => ({ ...pair, property: `--${pair.property.replace(/^--/, '')}` })), 'define:vars'); continue; }
    const literal = tokens[0]?.value === '{';
    if (literal) add(objectPairs(tokens, 0).pairs, 'style object');
    else for (const token of tokens) if (['string', 'template'].includes(token.type) && /:/.test(templateText(token))) css(token, 'style text');
    // Follow a name to what it holds, and only as far as the style does: a whole object given as the
    // style, one field of one, or one plain value. A product's other fields are not styles.
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i].type !== 'name' || tokens[i - 1]?.value === '.' && tokens[i - 2]?.value !== '.' || (tokens[i + 1]?.value === ':' && literal)) continue;
      const root = attr.kind === 'shorthand' ? 'style' : tokens[i].value, field = tokens[i + 1]?.value === '.' && tokens[i + 2]?.type === 'name' ? tokens[i + 2].value : null, spread = tokens[i - 1]?.value === '.', key = literal && !spread ? propertyBefore(tokens, i) : null, at = initialiser(doc.code, root);
      if (literal && !spread && !key) continue;
      if (at < 0) { const plain = plainValue(doc.code, root); if (key && plain) out.push({ property: key, token: plain, how: 'style value', from: root }); else if (!key) resolveImport?.(root); continue; }
      const { pairs } = objectPairs(doc.code, at);
      if (key) { if (field) for (const pair of pairs.filter(item => item.property === cssName(field))) for (const token of pair.values) out.push({ property: key, token, how: 'style value', from: `${root}.${field}` }); }
      else for (const pair of field ? objectPairs(doc.code, memberAt(doc.code, at, field)).pairs : pairs) for (const token of pair.values) out.push({ property: pair.property, token, how: 'style object', from: root });
    }
  }
  const { code } = doc; const gsap = code.some(token => /^(?:gsap|timeline)$/.test(token.value));
  for (let i = 0; i < code.length; i++) {
    const is = (offset, value) => code[i + offset]?.value === value;
    if (is(0, 'style') && is(-1, '.') && code[i].type === 'name') {
      let property = null, at = 0;
      if (is(1, '.') && code[i + 2]?.type === 'name') { property = code[i + 2].value; at = 3; }
      else if (is(1, '[') && code[i + 2]?.type === 'string') { property = code[i + 2].value; at = 4; }
      else if (is(1, ',') && is(2, '{')) { add(objectPairs(code, i + 2).pairs, 'Object.assign'); continue; }
      if (!property) continue;
      if (property === 'setProperty' && code[i + 4]?.type === 'string') { property = code[i + 4].value; at = 6; }
      else if (!is(at, '=') || is(at + 1, '=')) continue;
      for (let j = i + at; j < Math.min(code.length, i + at + 24) && code[j].value !== ';' && !(code[j].value === '=' && code[j + 1]?.value !== '=' && j > i + at && code[j - 1]?.value !== '=' && !/[<>!]/.test(code[j - 1]?.value)); j++) {
        if (!['string', 'template', 'number'].includes(code[j].type)) continue;
        if (code[j].type === 'number' && !(code[j - 1]?.value === '=' || code[j - 1]?.value === ',')) continue;
        if (property === 'cssText') css(code[j], 'cssText'); else out.push({ property: cssName(property), token: code[j], how: 'script style' });
      }
    }
    if (is(0, 'setAttribute') && is(1, '(') && is(2, 'style') && code[i + 4]) css(code[i + 4], 'style text');
    if (code[i].type === 'name' && is(1, '(') && is(-1, '.') && (is(0, 'animate') || (gsap && /^(?:to|from|fromTo|set)$/.test(code[i].value)))) {
      for (let j = i + 2, depth = 1; j < code.length && depth; j++) { if (code[j].value === '(' && code[j].type === 'punct') depth++; else if (code[j].value === ')' && code[j].type === 'punct') depth--; else if (code[j].value === '{' && code[j].type === 'punct') { const { pairs, end } = objectPairs(code, j); add(pairs.filter(pair => COLOUR.test(pair.property)), 'animation'); j = end; } }
    }
  }
  const seen = new Set(); return out.filter(item => { const key = `${item.property}:${item.token.start}:${item.value || ''}`; return !seen.has(key) && seen.add(key); });
}

function classTokens(doc) {
  const out = [];
  const split = (text, start, element, plain) => { for (const match of text.matchAll(/\S+/g)) out.push({ name: match[0], start: start + match.index, end: start + match.index + match[0].length, element, plain }); };
  for (const element of doc.elements) for (const attr of element.attributes) {
    if (!/^(?:class|className|class:list|\w+Class|classes)$/.test(attr.name)) continue;
    if (attr.kind === 'text') split(attr.value, attr.valueStart, element, true);
    else for (const token of attr.tokens || []) {
      if (token.type === 'string') split(token.value, token.start + 1, element, !token.nested);
      else if (token.type === 'template') for (const part of token.value) split(part, token.start + 1, element, false);
    }
  }
  const { code } = doc;
  for (let i = 0; i < code.length; i++) if (code[i].value === 'classList' && code[i + 1]?.value === '.') for (let j = i + 4; j < code.length && code[j].value !== ')'; j++) if (code[j].type === 'string') split(code[j].value, code[j].start + 1, null, true);
  return out;
}

// ---- The site as a graph of files --------------------------------------------------------------

const RESOLVE = ['', '.astro', '.ts', '.tsx', '.js', '.jsx', '.mjs', '/index.astro', '/index.ts', '/index.tsx', '/index.js'];
function aliases(project) {
  try {
    const text = fs.readFileSync(path.join(project, 'tsconfig.json'), 'utf8').replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (whole, quoted) => quoted || '').replace(/,(\s*[}\]])/g, '$1');
    const options = JSON.parse(text).compilerOptions || {}, base = options.baseUrl || '.';
    return Object.entries(options.paths || {}).flatMap(([from, to]) => to.map(target => [from.replace(/\*$/, ''), path.posix.normalize(path.posix.join(base, target.replace(/\*$/, '')))]));
  } catch { return []; }
}
function importsOf(doc) {
  const { code } = doc, out = [];
  for (let i = 0; i < code.length; i++) {
    if (code[i].type !== 'name') continue;
    if (code[i].value === 'import' && code[i + 1]?.value === '(') { if (code[i + 2]?.type === 'string') out.push({ from: code[i + 2].value, names: null, at: i }); continue; }
    if (code[i].value === 'glob' && code[i - 1]?.value === '.') { if (code.slice(i, i + 40).some(token => token.type === 'string' && /raw|url/.test(token.value) && /^\??\w+$/.test(token.value))) continue; for (let j = i + 1; j < code.length && code[j].value !== ')'; j++) { if (code[j].type === 'string') out.push({ from: code[j].value, glob: true }); if (code[j].value === '{') break; } continue; }
    if (!['import', 'export'].includes(code[i].value) || code[i + 1]?.value === '.') continue;
    const names = []; let j = i + 1;
    if (code[j]?.type === 'string') { out.push({ from: code[j].value, names: null }); i = j; continue; }
    if (code[i].value === 'export' && !/^[{*]$/.test(code[j]?.value)) continue;
    while (j < code.length && code[j].value !== 'from' && code[j].value !== ';' && j - i < 400) { if (code[j].type === 'name' && !['as', 'type'].includes(code[j].value) && code[j + 1]?.value !== 'as') names.push(code[j].value); j++; }
    if (code[j]?.value === 'from' && code[j + 1]?.type === 'string') { out.push({ from: code[j + 1].value, names: code[i].value === 'export' ? null : names, first: i, last: j + 1 }); i = j + 1; }
  }
  // An import nobody mentions again is not a use.
  const mentioned = new Map(); for (const [index, token] of code.entries()) if (token.type === 'name') mentioned.set(token.value, [...(mentioned.get(token.value) || []), index]);
  const tags = new Set(doc.elements.map(element => element.name.split('.')[0]));
  const inAttributes = new Set(doc.elements.flatMap(element => element.attributes.flatMap(attr => (attr.tokens || []).filter(token => token.type === 'name').map(token => token.value))));
  return out.filter(item => !item.names || item.names.some(name => tags.has(name) || inAttributes.has(name) || (mentioned.get(name) || []).some(index => index < item.first || index > item.last)));
}
const globToRegExp = pattern => new RegExp(`^${pattern.split('**/').map(part => part.split('*').map(piece => piece.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\\\{([^}]*)\\\}/g, (whole, list) => `(?:${list.split(',').join('|')})`)).join('[^/]*')).join('(?:.*/)?')}$`);

export function siteGraph(project, files, docs) {
  const have = new Set(files), alias = aliases(project), edges = new Map();
  const resolve = (from, spec) => {
    let base;
    if (spec.startsWith('.')) base = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
    else if (spec.startsWith('/src/')) base = spec.slice(1);
    else { const hit = alias.find(([prefix]) => prefix && spec.startsWith(prefix)); base = hit ? path.posix.normalize(hit[1] + spec.slice(hit[0].length)) : spec.startsWith('src/') ? spec : null; }
    if (!base) return null;
    return RESOLVE.map(end => base.replace(/\?.*$/, '') + end).find(name => have.has(name)) || RESOLVE.map(end => base.replace(/\.js$/, '') + end).find(name => have.has(name)) || null;
  };
  for (const [file, doc] of docs) {
    const to = new Set();
    for (const item of importsOf(doc)) {
      if (item.glob) { const base = item.from.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(file), item.from)) : item.from.replace(/^\//, ''); if (!item.from.startsWith('!')) { const match = globToRegExp(base); for (const name of files) if (match.test(name)) to.add(name); } }
      else { const target = resolve(file, item.from); if (target) to.add(target); }
    }
    edges.set(file, to);
  }
  for (const file of files.filter(name => name.endsWith('.mdx'))) edges.set(file, new Set([...fs.readFileSync(path.join(project, file), 'utf8').matchAll(/^import\s[^'"]*['"]([^'"]+)['"]/gm)].map(match => resolve(file, match[1])).filter(Boolean)));
  // Nothing renders a page but its own address. A helper that lists the pages (for a sitemap, for
  // structured data) does not make everything on them part of whatever imports the helper.
  const reach = roots => { const seen = new Set(roots), queue = [...roots]; while (queue.length) for (const next of edges.get(queue.pop()) || []) if (!seen.has(next) && !isPage(next)) { seen.add(next); queue.push(next); } return seen; };
  return { edges, reach, resolve };
}
export const isPage = file => /^src\/pages\/(?:.*\/)?[^_/][^/]*\.(?:astro|mdx?|html)$/.test(file) && !/\/_/.test(file);
export function routeOf(file) { const route = file.replace(/^src\/pages/, '').replace(/\.(?:astro|mdx?|html)$/, '').replace(/\/index$/, ''); return route ? `${route}/` : '/'; }
const isPart = file => PART.test(file) && !/^src\/(?:pages|layouts|style-guide|directions|launch|motion|content)\//.test(file) || /^src\/pages\/(?:.*\/)?_[^/]*\.(?:astro|[jt]sx)$/.test(file);
export const partName = file => path.posix.basename(file).replace(/\.\w+$/, '');
const HIDDEN = new Set(['script', 'style', 'meta', 'link', 'slot', 'fragment', 'template', 'noscript', 'title', 'base', '']);
const hasLook = doc => doc.elements.some(element => !HIDDEN.has(element.name.toLowerCase()));

// ---- Findings ----------------------------------------------------------------------------------

export const an = noun => /spacing$/.test(noun) ? noun : `${/^[aeiou]/.test(noun) ? 'an' : 'a'} ${noun}`;
const NOUN = { 'font-size': 'text size', 'line-height': 'line spacing', 'letter-spacing': 'letter spacing', 'font-weight': 'text weight', 'font-family': 'font', font: 'text style' };

// How close is a slip and not a wish: nobody could see the difference side by side. White on a cream
// site, or words a little bigger, may be exactly what was asked for, so those are left and asked about.
const CLOSE = { size: Math.log(1.04), colour: 0.035 };
function typeFix(system, property, value) {
  if (property === 'font-size') {
    const px = pixels(value), near = px && nearestSize(system, px);
    // Only a near miss is matched. Anything further off may be just what the owner asked for.
    return near && near.ratio <= CLOSE.size ? { text: `var(${near.token.name})`, name: near.name } : near ? { near: near.name } : null;
  }
  if (property === 'font') return null;
  if (property === 'font-family') {
    const wanted = value.split(',')[0].replace(/["']/g, '').trim().toLowerCase();
    const same = system.of('family').find(token => token.value.split(',')[0].replace(/["']/g, '').trim().toLowerCase() === wanted);
    return same ? { text: `var(${same.name})` } : null;
  }
  const kind = { 'line-height': 'line', 'letter-spacing': 'tracking', 'font-weight': 'weight' }[property];
  const number = text => { const plain = text.replace(/!important/i, '').trim(); return plain === 'bold' ? 700 : /^-?\d*\.?\d+(?:em)?$/.test(plain) ? parseFloat(plain) : null; };
  const wanted = number(value), room = { line: 0.06, tracking: 0.006, weight: 60 }[kind];
  const near = wanted === null ? null : system.of(kind).map(token => ({ token, gap: Math.abs(number(token.value) - wanted) })).filter(item => number(item.token.value) !== null && item.gap <= room).sort((a, b) => a.gap - b.gap)[0];
  if (near) return { text: `var(${near.token.name})` };
  // Bold words stay bold: the heaviest weight the site has, or simply bolder than what is around them.
  if (property === 'font-weight' && wanted >= 600) { const heaviest = system.of('weight').filter(token => number(token.value) >= 600).sort((a, b) => number(b.value) - number(a.value))[0]; return { text: heaviest ? `var(${heaviest.name})` : 'bolder' }; }
  return null;
}
/** Rewrites each literal colour to the nearest system one; null when any of them has no near match. */
function colourFix(system, property, value) {
  let text = '', from = 0; const words = [];
  for (const literal of literalColours(value)) {
    const colour = parseColour(literal.text);
    if (colour?.alpha === 0) { text += `${value.slice(from, literal.start)}transparent`; from = literal.end; words.push({ exact: true }); continue; }
    const near = colour && nearestColour(system, colour, property);
    if (!near) return { fix: null, word: colour ? hueWord(colour) : 'colour', near: null };
    // A soft black shadow in the site's near-black is still that shadow. A pale blue has to stay blue.
    const soft = colour.alpha <= 0.5 && isGrey(colour);
    if (near.distance > (soft ? 0.08 : CLOSE.colour) || !near.kin) return { fix: null, word: hueWord(colour), near };
    text += value.slice(from, literal.start) + (colour.alpha < 1 ? `color-mix(in srgb, var(${near.token.name}) ${Math.round(colour.alpha * 100)}%, transparent)` : `var(${near.token.name})`); from = literal.end;
    words.push({ word: hueWord(colour), name: near.name, exact: near.distance < (soft ? 0.08 : 0.02) });
  }
  return { fix: text + value.slice(from), words };
}

/** What Claude is told where the check won't write: in code, the same value may also be words on the page. */
const inCode = (next, value) => `Use ${next} in place of ${value}. If the same value is also shown as words, leave the words as they are.`;

export function scanSource(project, { chosen }) {
  const all = listFiles(path.join(project, 'src'), 'src').filter(file => !(file.startsWith('src/directions/') && !file.startsWith(`src/directions/${chosen}/`)));
  const system = readSystem(project), findings = [], unreadable = [], spacing = {};
  const find = (rule, file, line, detail) => findings.push({ rule, file, line, ...detail });
  const texts = new Map(), docs = new Map();
  for (const file of all) {
    if (!/\.(?:astro|css|[cm]?[jt]sx?)$/.test(file) || file.endsWith('.d.ts')) continue;
    const text = fs.readFileSync(path.join(project, file), 'utf8'); texts.set(file, text);
    if (file.endsWith('.css')) continue;
    try { docs.set(file, readSource(file, text)); } catch (error) { if (error.code !== 'UNREADABLE') throw error; unreadable.push({ file, why: error.message }); }
  }

  if (!texts.has(SYSTEM)) find('system-missing', SYSTEM, 0, { say: 'Your site has no style guide yet, so nothing can be matched to it.', todo: `Codify the chosen direction into ${SYSTEM} before building pages (references/site-system.md).`, detail: `Codify the chosen direction into ${SYSTEM} before building pages (references/site-system.md).` });
  else {
    const missing = REQUIRED.filter(name => !system.text.includes(name));
    const incomplete = detail => find('system-incomplete', SYSTEM, 0, { say: 'Your style guide is missing some of its basic sizes.', todo: detail, detail });
    if (missing.length) incomplete(`The system does not define ${missing.join(', ')}.`);
    const bare = declarations(system.text).filter(item => item.property === 'font-size').flatMap(item => item.selector.split(',').map(part => part.trim()));
    const untagged = [1, 2, 3, 4, 5, 6].filter(level => !bare.includes(`h${level}`));
    if (untagged.length) incomplete(`Bare heading tags need their default size in the system: ${untagged.map(level => `h${level}`).join(', ')}.`);
  }

  // A colour typed straight into the system's own rules has no name, so nothing else can follow it and the guide can't show it.
  for (const file of system.files.filter(name => !name.startsWith('src/motion/'))) for (const item of declarations(texts.get(file) || '')) if (COLOUR.test(item.property) && !apart(item.media) && literalColours(item.value).some(found => parseColour(found.text)?.alpha > 0)) find('colour-literal', file, item.line, { selector: item.selector, property: item.property, value: item.value, say: 'A colour in your style guide has no name, so nothing else on the site can use it.', todo: `Give it a token at the top of ${SYSTEM} and use var(--token) here.` });
  // The guide's own scale is where plain sizes live: bare tags, and the classes that carry the scale. A
  // size or a font typed there for one part would be a way round everything the pages are held to.
  const scale = selector => [...selector.matchAll(/[.#]([\w-]+)/g)].every(([, name]) => /^(?:heading-style|text-(?:size|style|weight|color)|button|is)(?:-|$)/.test(name));
  for (const file of system.files.filter(name => !name.startsWith('src/motion/'))) for (const item of declarations(texts.get(file) || '')) if (['font-size', 'font-family', 'font'].includes(item.property) && !apart(item.media) && !scale(item.selector) && !typeValueOk(item.value)) find('type-literal', file, item.line, { selector: item.selector, property: item.property, value: item.value, say: `A ${NOUN[item.property]} in your style guide has no name, so nothing else on the site can use it.`, todo: `Give it a token at the top of ${SYSTEM} and use var(--token) here, or put a text-size-* or heading-style-* class on the part.` });

  const loose = new Set();
  const styled = [...texts].filter(([file]) => !isSystem(file) && !/^src\/(?:style-guide|launch)\//.test(file) && !/^src\/pages\/.*\.(?:[cm]?[jt]s)$/.test(file));
  const blocks = new Map(), defined = new Set(system.tokens.keys()), headingClasses = new Set();
  for (const [file, text] of texts) {
    const css = [], doc = docs.get(file);
    if (file.endsWith('.css')) css.push({ text, line: 1, at: 0 });
    for (const element of doc?.elements || []) {
      if (element.name === 'style' && element.raw) css.push({ text: /scss|sass|less/.test(attribute(element, 'lang') || '') ? plainCss(element.raw.text) : element.raw.text, line: lineAt(text, element.raw.start), at: element.raw.start });
      const style = element.attributes.find(attr => attr.name === 'style' && attr.kind === 'text');
      if (style) css.push({ text: `x{${style.value}}`, line: lineAt(text, style.start), at: style.valueStart - 2, inline: element });
      if (/^h[1-6]$/i.test(element.name)) for (const name of String(attribute(element, 'class') || '').split(/\s+/)) if (/^[\w-]+$/.test(name) && !name.startsWith('heading-style-') && !system.classes.has(name)) headingClasses.add(name);
    }
    const items = css.flatMap(block => declarations(block.text, block.line).map(item => ({ ...item, at: block.at, inline: block.inline })));
    blocks.set(file, items);
    for (const item of items) if (item.property.startsWith('--')) defined.add(item.property);
    for (const match of text.matchAll(/@property\s+(--[\w-]+)/g)) defined.add(match[1]);
    for (const token of doc?.code || []) if (token.type === 'string' && token.value.startsWith('--')) defined.add(token.value);
    if (doc) { const handed = handedOver(doc); for (const name of handed.names) defined.add(name); if (!handed.all) loose.add(file); }
  }
  // Tokens can also come from public/ or from a package. Where a stylesheet cannot be read here, an
  // unfamiliar name proves nothing.
  for (const file of listFiles(path.join(project, 'public'), 'public')) if (file.endsWith('.css')) for (const item of declarations(fs.readFileSync(path.join(project, file), 'utf8'))) if (item.property.startsWith('--')) defined.add(item.property);
  const complete = texts.has(SYSTEM) && ![...texts.values()].some(text => [...text.matchAll(/(?:@import\s+(?:url\()?|import\s+)["'](?![./]|src\/)([^"']*\.css)["']/g)].some(match => !/^@fontsource|(?:^|[/-])fonts?(?:[/-]|$)|^typeface-/.test(match[1])) || /<link\b[^>]*rel="stylesheet"[^>]*href="(?:https?:)?\/\//.test(text));
  const exported = new Map();
  const scripts = new Map([...docs].map(([file, doc]) => [file, scriptStyles(doc, name => exported.set(name, file))]));
  // A style object kept in another file: follow the import to the object it names.
  for (const [name] of exported) for (const [file, doc] of docs) if (SCRIPT.test(file) || MARKUP.test(file)) { const at = initialiser(doc.code, name); if (at >= 0 && doc.code.slice(0, at).some(token => token.value === 'export')) for (const pair of objectPairs(doc.code, at).pairs) for (const token of pair.values) if (!scripts.get(file).some(item => item.token.start === token.start)) scripts.get(file).push({ property: pair.property, token, how: 'style object', from: `${name}.` }); }
  for (const items of scripts.values()) for (const item of items) if (item.property.startsWith('--')) defined.add(item.property);

  const sizesHeading = selector => selector.split(',').some(part => { const last = part.trim().split(/[\s>+~]+/).at(-1) || ''; return /^h[1-6](?![\w-])/i.test(last) || [...last.matchAll(/\.([\w-]+)/g)].some(match => headingClasses.has(match[1])); });
  const usedForType = new Set([...blocks.values()].flat().filter(item => TYPE.has(item.property)).flatMap(item => [...item.value.matchAll(/var\(\s*(--[\w-]+)/g)].map(match => match[1])));
  const judge = (file, item, write) => {
    const { property, value } = item, own = /^(?:--|\$|@)/.test(property);
    const where = { selector: item.selector || item.how || '', property, value: String(value) };
    if (apart(item.media)) return;
    const once = (name, key, amount) => `\`system add\` with {"name":"${name}","${key}":"${amount}","once":"<why>"}`;
    const heading = property === 'font-size' && !item.how && (item.inline ? /^h[1-6]$/i.test(item.inline.name) : sizesHeading(item.selector));
    if (heading && !/^var\(\s*--once-/.test(value) && !KEYWORD.test(value)) {
      const tag = item.inline?.name || /(?:^|[\s>+~])(h[1-6])(?![\w-])/i.exec(item.selector)?.[1], usual = system.headings.get(String(tag).toLowerCase()), size = pixels(system.resolve(value)), differs = usual && size && !/[\d.](?:em|%)/.test(value) ? (size > usual * 1.03 ? 'bigger' : size < usual * 0.97 ? 'smaller' : null) : null, style = system.headingStyle(size);
      find('heading-size-outside-system', file, item.line, { ...where, ask: true, thing: 'a heading size', say: `This heading is ${differs || 'a different size'} than your others. Keep it ${differs === 'bigger' ? 'big' : differs === 'smaller' ? 'small' : 'that way'} here?`.replace('a different size than', 'set differently than'), todo: `To keep it: ${style ? `class="${style}" on the heading in place of this line, or ` : ''}${once('Big heading', 'size', value.replace(/"/g, "'"))}, then font-size: var(--once-...). To match: remove the line.` }); return;
    }
    if ((TYPE.has(property) || (own && usedForType.has(property) && /^\s*-?[\d.]/.test(value))) && !typeValueOk(String(value))) {
      const role = own ? (pixels(value) !== null && /\d(?:px|rem|vw)/.test(value) ? 'font-size' : 'line-height') : property, fix = typeFix(system, role, String(value)), noun = NOUN[role], ask = !fix?.text;
const edit = fix?.text && write.value(fix.text);
      find('type-literal', file, item.line, { ...where, ask, thing: an(noun), quiet: !ask, say: ask ? `That ${noun} isn't one your site uses${fix?.near ? `. The closest is ${fix.near}` : ''}. Keep it as it is here, or match it to the rest?` : edit ? `A ${noun} was typed in by hand. It now follows your style guide.` : `A ${noun} typed in by hand needs to follow your style guide.`, todo: ask ? `To keep a size: ${once('Name', 'size', '...')} for one place, without "once" for the whole site. To keep a font: add it to ${SYSTEM} as a token and use that. To match: a text-size-* class or var(--token).` : inCode(fix.text, value), edits: edit ? [edit] : undefined }); return;
    }
    if ((COLOUR.test(property) || own) && literalColours(String(value)).length) {
      const result = colourFix(system, property, String(value)), loud = result.words?.find(word => !word.exact);
const edit = result.fix && write.value(result.fix), literal = literalColours(String(value))[0].text;
      const say = !result.fix ? `That ${result.word || 'colour'} isn't one of your colours.${result.near ? ` The closest is ${result.near.name}.` : ''} Keep the new ${result.word || 'colour'}${result.near ? ', or use the one you have' : ''}?`
        : !edit ? 'A colour typed in by hand needs to follow your style guide.' : loud ? `That ${loud.word} isn't one of your colours. The closest is ${loud.name}, so I used that. Want a new ${loud.word} added everywhere?` : 'A colour was typed in by hand. It now follows your style guide.';
      find('colour-literal', file, item.line, { ...where, ask: !result.fix, thing: an(result.word || 'colour'), quiet: Boolean(result.fix) && !(edit && loud), say, todo: result.fix ? inCode(result.fix, value) : `To keep it: \`system add\` with {"colour":"${literal}","name":"..."}, then var(--token); it checks legibility and shows it in the guide.${result.near ? ` To match: var(${result.near.token.name}).` : ''}`, edits: edit ? [edit] : undefined }); return;
    }
    // A name nothing defines: the browser ignores the line, so the part loses its colour or size.
    if (!own && (TYPE.has(property) || COLOUR.test(property))) for (const match of value.matchAll(/var\(\s*(--[\w-]+)\s*(,?)/g)) if (complete && !loose.has(file) && !match[2] && !defined.has(match[1]) && match[1] !== '--x') { find('unknown-token', file, item.line, { ...where, say: `One part of the page asks for a ${COLOUR.test(property) ? 'colour' : 'text style'} your site doesn't have.`, todo: `${match[1]} is not defined anywhere. Use a token from ${SYSTEM}, or add it with \`system add\`.` }); return; }
  };
  for (const [file, text] of styled) {
    for (const item of blocks.get(file)) {
      if (file === 'src/layouts/BaseLayout.astro' && /^--colour-(?:text|bg)$/.test(item.property)) continue; // the starter's own fallback, before a system exists
      const base = item.at;
      const write = {
        value: next => ({ file, start: base + item.start, end: base + item.end, text: `${item.property}: ${next}${/!important/i.test(item.value) ? ' !important' : ''}` }),
      };
      judge(file, item, write);
      if (SPACING.test(item.property) && ABSOLUTE.test(withoutVars(item.value))) spacing[file] = (spacing[file] || 0) + 1;
    }
    const doc = docs.get(file); if (!doc) continue;
    for (const item of scripts.get(file)) {
      const { token } = item, number = token.type === 'number', value = item.value ?? templateText(token);
      if (/^(?:0|1|inherit)$/.test(value) && item.property !== 'font-size') continue;
      const unitless = number && item.property === 'font-size' ? `${value}px` : value;
      const colourOnly = item.how === 'animation' || item.property.startsWith('--');
      if (colourOnly && !literalColours(value).length) continue;
      if (token.type !== 'number' && !number && item.how === 'script style' && TYPE.has(item.property) && !/\d|[a-z]/i.test(value)) continue;
      judge(file, { ...item, value: unitless, line: lineAt(text, token.start) }, {
value: () => null, // only CSS is ever rewritten: the same value in code can be a word on the page
      });
    }
    // A drawing may shade between the site's colours. One far from all of them, outside a logo, stands out.
    if (!/(?:logo|mark|icon|badge|flag)/i.test(partName(file))) for (const element of doc.elements) for (const attr of element.attributes) {
      if (attr.kind !== 'text' || !/^(?:fill|stroke|stop-color)$/.test(attr.name)) continue;
      const colour = parseColour(attr.value), near = colour && nearestColour(system, colour);
      if (near && near.distance > 0.2) find('colour-literal', file, lineAt(text, attr.start), { selector: element.name, property: attr.name, value: attr.value, thing: an(hueWord(colour)), say: `There's a ${hueWord(colour)} in a drawing that isn't close to any of your colours. The closest is ${near.name}. Keep it, or redraw it in your colours?`, ask: true, todo: `To match: redraw it in the site's colours: fill="currentColor", or a class that uses var(${near.token.name}).` });
    }
    const tailwind = hasTailwind(project);
    for (const item of classTokens(doc)) {
      const arbitrary = /^(?:[^\s[\]]+:)*!?-?(?:([a-z][\w-]*)-)?\[([^\s]*?)\]?(?:\/[\w.[\]%]+)?!?$/.exec(item.name), line = lineAt(text, item.start);
      if (arbitrary && item.name.includes('[') && (arbitrary[1] || /^[a-z-]+:/.test(arbitrary[2]))) {
        const [, utility, value] = arbitrary, plain = value.replace(/^(?:length|color|family-name|number):/, '');
        if (/var\(--|^--/.test(plain) && !literalColours(plain).length && !ABSOLUTE.test(withoutVars(plain))) continue;
        if (utility && !/^(?:text|font|leading|tracking|bg|border|fill|stroke|shadow|ring|from|via|to|w|h|size|p\w?|m\w?|gap.*)$/.test(utility) && !ABSOLUTE.test(plain) && !literalColours(plain).length) continue;
        const colour = literalColours(plain.replace(/_/g, ' '))[0], px = !colour && utility === 'text' ? pixels(plain) : null;
        const near = colour ? nearestColour(system, parseColour(colour.text) || { L: 0, a: 0, b: 0 }) : px ? nearestSize(system, px) : null;
        const close = near && (colour ? near.kin && near.distance <= CLOSE.colour : near.ratio <= CLOSE.size);
const sizeClass = !colour && near && [...system.classes].find(name => name.startsWith('text-size-') && new RegExp(`\\.${name}[^{]*\\{[^}]*var\\(\\s*${near.token.name}\\s*\\)`).test(system.text));
        const swap = close && (colour || !sizeClass ? `var(${near.token.name}) in the part's own <style>` : `the class ${sizeClass}`);
        find('arbitrary-class', file, line, { selector: item.name, property: utility || '', value: item.name, ask: !close, thing: colour ? an(hueWord(parseColour(colour.text) || { L: 0, a: 0, b: 0 })) : 'a measurement', quiet: Boolean(close), say: close ? `A ${colour ? 'colour' : 'text size'} typed in by hand needs to follow your style guide.` : colour ? `That ${hueWord(parseColour(colour.text) || { L: 0, a: 0, b: 0 })} isn't one of your colours. Keep it, or use the closest you have?` : 'One piece of the page has a measurement of its own. Keep it that way, or match it to the rest?', todo: `${tailwind ? '' : `This site has no Tailwind, so ${item.name} does nothing. `}${close ? `Use ${swap} in place of ${item.name}.` : `To keep it: \`system add\` with "once", then var(--token) in the part's own <style>. To match: a system class or a var(--token) there.`}` });
      } else if (PALETTE.test(item.name) && !system.classes.has(item.name) && ![...texts].some(([name, css]) => /\.(?:css|astro)$/.test(name) && css.includes(`.${item.name}`))) {
        find('arbitrary-class', file, line, { selector: item.name, property: '', value: item.name, say: 'A colour from outside your site was used on the page.', todo: `${item.name} is a stock palette colour. Use a system class or a var(--token) from ${SYSTEM}.` });
      }
    }
  }

  const graph = siteGraph(project, all, docs);
  const roots = all.filter(file => /^src\/(?:pages|content|actions|middleware|live\.config|content\.config)(?:\/|\.|$)/.test(file) && !/^src\/pages\/(?:.*\/)?_/.test(file));
  const live = graph.reach(roots), guideFiles = all.filter(file => file.startsWith('src/style-guide/')), guide = graph.reach(guideFiles);
  const shown = new Set(guideFiles.flatMap(file => (docs.get(file)?.elements || []).filter(element => element.name === 'InUse').map(element => attribute(element, 'part'))));
  const parts = all.filter(isPart), pages = all.filter(isPage);
  const inventory = [];
  for (const file of parts) {
    const name = partName(file), doc = docs.get(file), used = live.has(file);
    const on = used ? pages.filter(page => graph.reach([page]).has(file)).map(routeOf) : [];
    if (!used) { find('unused-part', file, 0, { say: `The "${words(name)}" part isn't on any page.`, todo: `Nothing renders ${file}. Put it on a page, or delete it and its style guide entry.`, name }); continue; }
    if (doc && !hasLook(doc)) continue;
    const inGuide = guide.has(file) || shown.has(name) || shown.has(file.replace(/^src\/(?:components\/)?/, '').replace(/\.\w+$/, ''));
    inventory.push({ file, name, on, inGuide });
    if (!inGuide) find('part-not-in-guide', file, 0, { quiet: true, name, on, say: `The "${words(name)}" part isn't in your style guide yet.`, todo: `${file} is on ${on[0] || 'a page'} but not in src/style-guide/index.astro. Show it there with every state, then use it.` });
  }
  return { findings, unreadable, spacing, system, graph, inventory, scanned: styled.length, texts, docs };
}
export const words = name => name.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').toLowerCase();
export function hasTailwind(project) { try { const pkg = JSON.parse(fs.readFileSync(path.join(project, 'package.json'), 'utf8')); return Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).some(name => /^(?:tailwindcss|@tailwindcss\/.*|@astrojs\/tailwind)$/.test(name)); } catch { return false; } }
/** Writes the fixes. Returns each as the text it replaced and the text it became, so it can be put back. */
export function applyEdits(project, edits) {
  const byFile = new Map(), done = []; for (const edit of edits.filter(Boolean)) byFile.set(edit.file, [...(byFile.get(edit.file) || []), edit]);
  for (const [file, list] of byFile) {
    const target = path.join(project, file); let text = fs.readFileSync(target, 'utf8'), last = Infinity;
    for (const edit of list.sort((a, b) => b.start - a.start)) { if (edit.end > last) continue; done.push({ key: edit.key, file, at: edit.start, was: text.slice(edit.start, edit.end), now: edit.text }); text = text.slice(0, edit.start) + edit.text + text.slice(edit.end); last = edit.start; }
    fs.writeFileSync(target, text);
  }
  return done;
}
