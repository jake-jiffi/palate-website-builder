// Reads .astro, .tsx/.jsx, plain script files and built HTML into elements, attributes and script
// tokens, so the drift rules look at what the code says and never at loose text. It has no
// dependencies: the check has to run on a site whose packages are not installed, whatever Astro
// version the site is on. drift-parse.test.mjs holds it to the real Astro compiler where that exists.
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style']);
const BEFORE_VALUE = new Set(['return', 'typeof', 'case', 'in', 'of', 'delete', 'void', 'throw', 'new', 'else', 'do', 'await', 'yield', 'default', 'instanceof']);

export function lineAt(text, offset) { let line = 1; for (let i = 0; i < offset && i < text.length; i++) if (text.charCodeAt(i) === 10) line++; return line; }

class Reader {
  constructor(src, { braces, markup }) { this.src = src; this.braces = braces; this.markup = markup; this.elements = []; this.open = []; this.tokens = []; }
  fail(at, what) { throw Object.assign(new Error(`${what} on line ${lineAt(this.src, at)}`), { code: 'UNREADABLE' }); }

  // Script text from i up to an unmatched closing brace, or `end`.
  script(i, tokens, end = this.src.length) {
    const { src } = this; const depth = [];
    const push = (type, value, start, stop) => tokens.push({ type, value, start, end: stop });
    while (i < end) {
      const c = src[i], last = tokens.at(-1);
      if (/\s/.test(c)) { i++; continue; }
      if (src.startsWith('//', i)) { const n = src.indexOf('\n', i); i = n < 0 || n > end ? end : n; continue; }
      if (src.startsWith('/*', i)) { const n = src.indexOf('*/', i + 2); i = n < 0 ? end : n + 2; continue; }
      if (c === '"' || c === "'") {
        let j = i + 1; while (j < end && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
        push('string', src.slice(i + 1, j), i, j + 1); i = j + 1; continue;
      }
      if (c === '`') { i = this.template(i, tokens, end); continue; }
      const value = !last || last.type === 'markup' ? false : last.type === 'name' ? !BEFORE_VALUE.has(last.value) : last.type !== 'punct' || last.value === ')' || last.value === ']' || last.value === '}';
      if (c === '<' && this.markup && !value && /[A-Za-z>_$]/.test(src[i + 1] || '')) {
        // <T>(x) => is a type parameter, not an element.
        if (!/^<[A-Z]\w*(?:\s+extends[^>]*)?,?\s*>\s*\(/.test(src.slice(i, i + 80))) { const start = i; i = this.element(i, true); push('markup', '', start, i); continue; }
      }
      if (c === '/' && !value) {
        let j = i + 1, set = false;
        while (j < end && src[j] !== '\n' && (set || src[j] !== '/')) { if (src[j] === '\\') j++; else if (src[j] === '[') set = true; else if (src[j] === ']') set = false; j++; }
        if (src[j] === '/') { j++; while (/[a-z]/.test(src[j] || '')) j++; push('regex', src.slice(i, j), i, j); i = j; continue; }
      }
      const word = /^(?:[A-Za-z_$][\w$]*|#[A-Za-z_$][\w$]*)/.exec(src.slice(i, i + 200));
      if (word) { push('name', word[0], i, i + word[0].length); i += word[0].length; continue; }
      const number = /^(?:0[xX][\da-fA-F_]+|\d[\d_]*\.?[\d_]*(?:[eE][+-]?\d+)?n?|\.\d+)/.exec(src.slice(i, i + 60));
      if (number) { push('number', number[0], i, i + number[0].length); i += number[0].length; continue; }
      if ('{(['.includes(c)) depth.push(c);
      else if ('})]'.includes(c)) { if (!depth.length) { if (c === '}') return i; } else depth.pop(); }
      push('punct', c, i, i + 1); i++;
    }
    return end;
  }
  template(i, tokens, end) {
    const { src } = this, start = i, parts = []; let from = ++i, plain = true;
    while (i < end && src[i] !== '`') {
      if (src[i] === '\\') { i += 2; continue; }
      if (src.startsWith('${', i)) {
        parts.push(src.slice(from, i)); plain = false;
        const inner = []; i = this.script(i + 2, inner, end); tokens.push(...inner.filter(item => item.type === 'string').map(item => ({ ...item, nested: true })));
        i++; from = i; continue;
      }
      i++;
    }
    parts.push(src.slice(from, i));
    tokens.push({ type: plain ? 'string' : 'template', value: plain ? parts[0] : parts, start, end: i + 1 });
    return i + 1;
  }

  attributes(i, element) {
    const { src } = this;
    while (i < src.length) {
      while (/\s/.test(src[i] || '')) i++;
      if (src[i] === '>') return { i: i + 1, closed: false };
      if (src.startsWith('/>', i)) return { i: i + 2, closed: true };
      if (src[i] === '/') { i++; continue; }
      const start = i;
      if (this.braces && src[i] === '{') {
        const tokens = []; i = this.script(i + 1, tokens) + 1;
        const spread = tokens[0]?.value === '.';
        if (tokens.length) element.attributes.push({ name: spread ? '...' : tokens[0].value, kind: spread ? 'spread' : 'shorthand', value: src.slice(start + 1, i - 1), tokens, start, end: i });
        continue;
      }
      while (i < src.length && !/[\s=>]/.test(src[i]) && !src.startsWith('/>', i)) i++;
      if (i === start) this.fail(start, `Unreadable tag <${element.name}>`);
      const attribute = { name: src.slice(start, i), kind: 'empty', value: '', start, end: i };
      let j = i; while (/\s/.test(src[j] || '')) j++;
      if (src[j] === '=') {
        j++; while (/\s/.test(src[j] || '')) j++;
        const quote = src[j];
        if (quote === '"' || quote === "'") {
          const close = src.indexOf(quote, j + 1); if (close < 0) this.fail(j, `Unclosed quote in <${element.name}>`);
          Object.assign(attribute, { kind: 'text', value: src.slice(j + 1, close), valueStart: j + 1, end: close + 1 });
        } else if (this.braces && quote === '{') {
          const tokens = [], close = this.script(j + 1, tokens);
          Object.assign(attribute, { kind: 'code', value: src.slice(j + 1, close), tokens, valueStart: j + 1, end: close + 1 });
        } else if (this.braces && quote === '`') {
          const tokens = [], close = this.template(j, tokens, src.length);
          Object.assign(attribute, { kind: 'code', value: src.slice(j, close), tokens, valueStart: j, end: close });
        } else {
          let close = j; while (close < src.length && !/[\s>]/.test(src[close])) close++;
          Object.assign(attribute, { kind: 'text', value: src.slice(j, close), valueStart: j, end: close, bare: true });
        }
        i = attribute.end;
      }
      element.attributes.push(attribute);
    }
    this.fail(element.start, `Unclosed tag <${element.name}>`);
  }
  element(i) {
    const { src } = this, start = i; i++;
    const name = /^[A-Za-z_$][\w.:$-]*/.exec(src.slice(i, i + 200))?.[0] || ''; i += name.length;
    const element = { name, start, attributes: [], parent: this.open.at(-1) || null, raw: null };
    this.elements.push(element);
    const tag = this.attributes(i, element); i = tag.i; element.openEnd = i;
    const lower = name.toLowerCase();
    if (tag.closed || (VOID.has(lower) && name === lower)) { element.end = i; return i; }
    if (RAW.has(lower) || (!this.braces && ['textarea', 'title', 'noscript'].includes(lower)) || element.attributes.some(item => item.name === 'is:raw')) {
      const close = src.slice(i).search(new RegExp(`</${lower}\\s*>`, 'i')); const stop = close < 0 ? src.length : i + close;
      element.raw = { text: src.slice(i, stop), start: i }; element.end = src.indexOf('>', stop) + 1 || src.length; return element.end;
    }
    this.open.push(element); i = this.children(i, name); this.open.pop(); element.end = i; return i;
  }
  children(i, name = null) {
    const { src } = this;
    while (i < src.length) {
      const c = src[i];
      if (c === '<') {
        if (src.startsWith('<!--', i)) { const n = src.indexOf('-->', i + 4); i = n < 0 ? src.length : n + 3; continue; }
        if (src[i + 1] === '!' || src[i + 1] === '?') { const n = src.indexOf('>', i); i = n < 0 ? src.length : n + 1; continue; }
        const close = /^<\/([\w.:$-]*)\s*>/.exec(src.slice(i, i + 200));
        if (close) {
          if (name !== null && close[1].toLowerCase() === name.toLowerCase()) return i + close[0].length;
          if (this.open.some(item => item.name.toLowerCase() === close[1].toLowerCase())) return i; // an unclosed <li> or <p>
          i += close[0].length; continue;
        }
        if (/[A-Za-z>_$]/.test(src[i + 1] || '')) { i = this.element(i); continue; }
      }
      if (c === '{' && this.braces) { const tokens = this.tokens; i = this.script(i + 1, tokens) + 1; tokens.push({ type: 'punct', value: ';', start: i, end: i }); continue; }
      i++;
    }
    return i;
  }
}

// { elements, code }: every element in document order, and the tokens of all script in the file
// (frontmatter, expressions and <script> blocks), separated by `;`.
export function readSource(file, text) {
  const kind = /\.(astro|[cm]?[jt]sx?|html)$/.exec(file)?.[1];
  if (!kind) return { elements: [], code: [] };
  if (kind === 'html') { const reader = new Reader(text, { braces: false, markup: true }); reader.children(0); return { elements: reader.elements, code: [] }; }
  if (kind !== 'astro') {
    const reader = new Reader(text, { braces: true, markup: /x$/.test(kind) }); reader.script(0, reader.tokens);
    return { elements: reader.elements, code: reader.tokens };
  }
  const reader = new Reader(text, { braces: true, markup: true });
  const front = /^\s*(?:<!--[\s\S]*?-->\s*)*---[^\S\n]*\r?\n?/.exec(text); let i = 0;
  if (front) {
    const close = /^[^\S\n]*---/m.exec(text.slice(front[0].length)) || /---/.exec(text.slice(front[0].length));
    if (!close) throw Object.assign(new Error('The top block is not closed'), { code: 'UNREADABLE' });
    const stop = front[0].length + close.index;
    reader.markup = false; reader.script(front[0].length, reader.tokens, stop); reader.markup = true;
    reader.tokens.push({ type: 'punct', value: ';', start: stop, end: stop });
    i = text.indexOf('---', stop) + 3; reader.frontmatter = { start: front[0].length, end: stop };
  }
  while (i < text.length) i = reader.children(i);
  for (const element of reader.elements) {
    if (element.name !== 'script' || !element.raw) continue;
    const type = attribute(element, 'type');
    if (type && !/^(?:module|text\/javascript)$/.test(type)) continue;
    const inner = new Reader(text, { braces: false, markup: false }); inner.script(element.raw.start, reader.tokens, element.raw.start + element.raw.text.length);
    reader.tokens.push({ type: 'punct', value: ';', start: element.end, end: element.end });
  }
  return { elements: reader.elements, code: reader.tokens, frontmatter: reader.frontmatter || null };
}
export function attribute(element, name) { const found = element.attributes.find(item => item.name.toLowerCase() === name); return found ? (found.kind === 'text' ? found.value : found.kind === 'empty' ? '' : found) : undefined; }
export function inside(element, name) { for (let at = element.parent; at; at = at.parent) if (at.name.toLowerCase() === name) return at; return null; }
