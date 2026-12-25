// Reads the finished site's own stylesheet for the colours and fonts the page actually uses, so a
// shared link and the browser-tab icon look like the site they came from.
import fs from 'node:fs';
import path from 'node:path';

/** Rules outside media queries, with layers and supports blocks opened up. @param {string} css */
function rules(css) {
  const out = [], stack = [];
  let buffer = '';
  for (let i = 0; i < css.length; i++) {
    if (css.startsWith('/*', i)) { const end = css.indexOf('*/', i + 2); i = end < 0 ? css.length : end + 1; continue; }
    const char = css[i];
    if (char === '"' || char === "'") { let j = i + 1; while (j < css.length && css[j] !== char) j += css[j] === '\\' ? 2 : 1; buffer += css.slice(i, j + 1); i = j; continue; }
    if (char === '(') { let depth = 1, j = i + 1; while (j < css.length && depth) { if (css[j] === '(') depth++; else if (css[j] === ')') depth--; j++; } buffer += css.slice(i, j); i = j - 1; continue; }
    if (char === '{') { stack.push({ name: buffer.trim(), body: '' }); buffer = ''; continue; }
    if (char === '}') {
      const block = stack.pop(); if (!block) { buffer = ''; continue; }
      block.body += buffer; buffer = '';
      if (block.body.trim() && !stack.some(outer => /^@(?!layer|supports)/i.test(outer.name))) out.push({ selector: block.name, body: block.body });
      continue;
    }
    if (char === ';') { if (stack.length) stack[stack.length - 1].body += `${buffer};`; buffer = ''; continue; }
    buffer += char;
  }
  return out;
}
const split = (text, on) => { const parts = []; let depth = 0, part = ''; for (const c of text) { if (c === '(') depth++; if (c === ')') depth--; if (c === on && !depth) { parts.push(part); part = ''; } else part += c; } parts.push(part); return parts; };
const fields = body => Object.fromEntries(split(body, ';').map(line => { const at = line.indexOf(':'); return at < 0 ? null : [line.slice(0, at).trim().replace(/^(?!--).*/, s => s.toLowerCase()), line.slice(at + 1).replace(/!important/i, '').trim()]; }).filter(Boolean));

/** @param {string} html @param {string} pageFile @param {string} root */
export function pageCss(html, pageFile, root) {
  const sheets = [];
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    if (!/rel=["']?stylesheet/i.test(tag)) continue;
    const href = /href=["']([^"']+)/i.exec(tag)?.[1]?.replace(/[?#].*$/, '');
    if (!href || /^https?:/i.test(href)) continue;
    const file = href.startsWith('/') ? path.join(root, href) : path.join(path.dirname(pageFile), href);
    if (fs.existsSync(file)) sheets.push({ css: fs.readFileSync(file, 'utf8'), dir: path.dirname(file) });
  }
  for (const [, css] of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) sheets.push({ css, dir: path.dirname(pageFile) });
  return sheets;
}

/** @param {{css:string, dir:string}[]} sheets @param {string} root */
export function readDesign(sheets, root) {
  const vars = {}, look = {}, faces = [];
  for (const { css, dir } of sheets) for (const { selector, body } of rules(css)) {
    const f = fields(body);
    if (/^@font-face/i.test(selector)) {
      const src = /url\(\s*["']?([^"')]+)/i.exec(f.src || '')?.[1];
      const range = f['unicode-range'];
      if (!src || /italic|oblique/i.test(f['font-style'] || '') || (range && !/U\+0{0,3}[0-4]?[0-9A-F]?(?:-|\?)/i.test(range))) continue;
      const file = src.startsWith('/') ? path.join(root, src.replace(/[?#].*$/, '')) : src.startsWith('data:') ? src : path.join(dir, src.replace(/[?#].*$/, ''));
      faces.push({ family: unquote(f['font-family']), file });
      continue;
    }
    // A :where() rule gives way to every other one, so it only fills what nothing else set.
    const weak = /^:where\((.*)\)$/s.exec(selector.trim())?.[1];
    for (const one of split(weak ?? selector, ',').map(s => s.trim())) {
      if (/^(?::root|html|body|:host)$/i.test(one)) for (const [name, value] of Object.entries(f)) if (name.startsWith('--') && !(weak && name in vars)) vars[name] = value;
      const at = { body: 'body', html: 'html', h1: 'h1', '.heading-style-h1': 'h1', '.heading-style-display': 'h1', '.button': 'button' }[one];
      if (at) look[at] = weak ? { ...f, ...look[at] } : { ...look[at], ...f };
    }
  }
  const resolve = (value, depth = 0) => {
    if (!value || depth > 12) return value || '';
    return value.replace(/var\(\s*(--[\w-]+)\s*(?:,((?:[^()]|\([^()]*\))*))?\)/g, (_, name, fallback) => resolve(vars[name] ?? fallback ?? '', depth + 1).trim());
  };
  // The first value that names one plain colour. A gradient or picture has no single colour to use.
  const colour = (...values) => values.map(value => resolve(value).trim()).map(value => /^light-dark\(/i.test(value) ? split(value.slice(11, -1), ',')[0].trim() : value)
    .find(value => value && !/gradient|url\(|^(?:none|transparent|inherit|initial|unset|currentcolor)$/i.test(value) && !/\s(?![^(]*\))/.test(value));
  const { body = {}, html = {}, h1 = {}, button = {} } = look;
  const family = value => split(resolve(value), ',').map(unquote).filter(name => name && !/^(?:inherit|initial|unset)$/i.test(name));
  return {
    background: colour(body['background-color'], body.background, html['background-color'], html.background) || '#ffffff',
    text: colour(body.color, html.color) || '#171717',
    onAccent: colour(button.color),
    accent: colour(button['background-color'], button.background, ...Object.keys(vars).filter(name => /accent|brand|primary/i.test(name) && !/text|on-|contrast|hover/i.test(name)).map(name => vars[name])),
    heading: { family: family(h1['font-family'] || body['font-family'] || html['font-family']), weight: resolve(h1['font-weight']) || '700', upper: /uppercase/i.test(resolve(h1['text-transform'])) },
    body: { family: family(body['font-family'] || html['font-family']), weight: '400' },
    faces,
  };
}
function unquote(value = '') { return value.trim().replace(/^["']|["']$/g, ''); }
