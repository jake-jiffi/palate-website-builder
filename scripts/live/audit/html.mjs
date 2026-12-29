// A small HTML reader: enough of a tree to ask what a page says and links to. It never runs a page.
const VOID = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const RAW = new Set(['script', 'style', 'textarea', 'title', 'noscript', 'iframe']);
const CLOSES = { li: ['li'], dt: ['dt', 'dd'], dd: ['dt', 'dd'], option: ['option'], tr: ['tr', 'td', 'th'], td: ['td', 'th'], th: ['td', 'th'] };
const BLOCK = new Set('address article aside blockquote details div dl fieldset figure footer form h1 h2 h3 h4 h5 h6 header hr main nav ol p pre section table ul'.split(' '));
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', trade: '™', mdash: '—', ndash: '–', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', middot: '·', bull: '•', times: '×', deg: '°', eacute: 'é', pound: '£', euro: '€' };
export const decode = text => String(text).replace(/&(?:#x([\da-f]+)|#(\d+)|([a-z]+));/gi, (all, hex, number, name) => {
  if (name) return NAMED[name.toLowerCase()] ?? all;
  const code = hex ? parseInt(hex, 16) : Number(number);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
});

const ATTRIBUTE = /([^\s=/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
/** Where a tag ends, skipping any > inside a quoted value. */
function tagEnd(html, from) {
  let quote = '';
  for (let i = from; i < html.length; i++) {
    const c = html[i];
    if (quote) { if (c === quote) quote = ''; } else if ((c === '"' || c === "'") && /=\s*$/.test(html.slice(Math.max(from, i - 8), i))) quote = c; else if (c === '>') return i;
  }
  return -1;
}

export function parse(html) {
  const root = { tag: '#root', attrs: {}, children: [], parent: null };
  let node = root, i = 0;
  const text = value => { if (value) node.children.push({ text: decode(value), parent: node }); };
  while (i < html.length) {
    const open = html.indexOf('<', i);
    if (open < 0) { text(html.slice(i)); break; }
    text(html.slice(i, open));
    if (html.startsWith('<!--', open)) { const end = html.indexOf('-->', open + 4); i = end < 0 ? html.length : end + 3; continue; }
    if (/^<[!?]/.test(html.slice(open, open + 2))) { const end = html.indexOf('>', open); i = end < 0 ? html.length : end + 1; continue; }
    const name = /^<\/?([a-z][^\s/>]*)/i.exec(html.slice(open, open + 80))?.[1]?.toLowerCase();
    if (!name) { node.children.push({ text: '<', parent: node }); i = open + 1; continue; }
    const end = tagEnd(html, open); if (end < 0) break;
    i = end + 1;
    if (html[open + 1] === '/') {
      let match = node; while (match && match.tag !== name) match = match.parent;
      if (match && match.parent) node = match.parent;
      continue;
    }
    const body = html.slice(open + 1 + name.length, end), attrs = {};
    for (const [, key, a, b, c] of body.matchAll(ATTRIBUTE)) if (!(key.toLowerCase() in attrs)) attrs[key.toLowerCase()] = decode(a ?? b ?? c ?? '');
    if (BLOCK.has(name)) { let p = node; while (p && p.tag !== 'p' && !['button', 'td', 'li', 'section', 'div'].includes(p.tag)) p = p.parent; if (p?.tag === 'p' && p.parent) node = p.parent; }
    if (CLOSES[name]) while (CLOSES[name].includes(node.tag)) node = node.parent;
    const element = { tag: name, attrs, children: [], parent: node, at: open };
    node.children.push(element);
    if (RAW.has(name)) {
      const close = new RegExp(`</${name}\\s*>`, 'ig'); close.lastIndex = i;
      const found = close.exec(html), stop = found ? found.index : html.length;
      const raw = html.slice(i, stop);
      element.raw = raw;
      if (name === 'title' || name === 'textarea') element.children.push({ text: decode(raw), parent: element });
      i = found ? close.lastIndex : html.length;
    } else if (!VOID.has(name) && !(/\/\s*$/.test(body) && inSvg(element))) node = element;
  }
  return root;
}
const inSvg = node => { for (let n = node; n; n = n.parent) if (n.tag === 'svg' || n.tag === 'math') return true; return false; };

/** Every element, in page order. */
export function* walk(node) { for (const child of node.children) if (child.tag) { yield child; yield* walk(child); } }
export const all = (node, ...tags) => [...walk(node)].filter(item => tags.includes(item.tag));
export const inside = (node, test) => { for (let n = node.parent; n; n = n.parent) if (n.tag && test(n)) return n; return null; };
const unseen = node => ['script', 'style', 'template', 'noscript', 'svg', 'head', 'iframe', 'datalist'].includes(node.tag) || 'hidden' in node.attrs;
const SPACED = new Set([...BLOCK, 'li', 'td', 'th', 'dt', 'dd', 'br', 'tr', 'summary', 'figcaption', 'button', 'option', 'label']);
/** The words a visitor can read, with a space where a line would break. */
export function words(node) {
  let out = '';
  const visit = item => { if (item.text !== undefined) { out += item.text; return; } if (unseen(item)) return; if (SPACED.has(item.tag)) out += ' '; item.children.forEach(visit); if (SPACED.has(item.tag)) out += ' '; };
  if (node.children) node.children.forEach(visit);
  return out.replace(/\s+/g, ' ').trim();
}
/** What a screen reader calls a link, button or field. */
export function label(node, byId = new Map()) {
  const a = node.attrs;
  if (a['aria-labelledby']) { const named = a['aria-labelledby'].split(/\s+/).map(id => byId.get(id)).filter(Boolean).map(words).join(' ').trim(); if (named) return named; }
  if (a['aria-label']?.trim()) return a['aria-label'].trim();
  const said = words(node); if (said) return said;
  for (const item of walk(node)) { if (item.tag === 'img' && item.attrs.alt?.trim()) return item.attrs.alt.trim(); if (item.tag === 'svg') { const title = all(item, 'title')[0]; if (item.attrs['aria-label'] || title?.raw) return item.attrs['aria-label'] || title.raw; } }
  return (a.title || '').trim();
}
