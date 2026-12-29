// A small CSS reader: selectors (innermost style rule), declarations, line numbers and offsets. A
// `/* system: reason */` comment on the line before a declaration, or after it on the same line, is
// kept as its `exception`. It explains a value; since the drift check, it no longer excuses one.
export function declarations(css, firstLine = 1) {
  const out = [], stack = [];
  let buffer = '', line = firstLine, start = firstLine, pending = null, from = 0;
  for (let i = 0; i < css.length;) {
    if (css.startsWith('/*', i)) {
      const end = css.indexOf('*/', i + 2), text = css.slice(i + 2, end < 0 ? css.length : end);
      const reason = /system:\s*([^*]+)/i.exec(text)?.[1].trim();
      if (reason) {
        const last = out.at(-1);
        if (last && last.line === line && !last.exception) last.exception = reason; else pending = reason;
      }
      line += (text.match(/\n/g) || []).length;
      i = end < 0 ? css.length : end + 2;
      continue;
    }
    const char = css[i];
    if (char === '"' || char === "'") {
      let j = i + 1;
      while (j < css.length && css[j] !== char && css[j] !== '\n') j += css[j] === '\\' ? 2 : 1;
      if (!buffer.trim()) { start = line; from = i; }
      buffer += css.slice(i, j + 1); i = j + 1; continue;
    }
    // An unquoted url(data:...;base64,...) holds semicolons of its own.
    if (char === '(' && /(?:^|[^\w-])url$/i.test(buffer) && !/^\(\s*["']/.test(css.slice(i, i + 20))) {
      const close = css.indexOf(')', i), end = close < 0 ? css.length : close + 1;
      buffer += css.slice(i, end); line += (css.slice(i, end).match(/\n/g) || []).length; i = end; continue;
    }
    if (char === '{') { stack.push(buffer.trim()); buffer = ''; i++; continue; }
    if (char === ';' || char === '}') {
      const text = buffer.trim(), colon = text.indexOf(':');
      const selector = [...stack].reverse().find(item => !item.startsWith('@')) || '';
      // Descriptors inside @font-face, @property and similar are not styles on any element.
      const descriptor = /^@(?!media|supports|container|layer|scope|starting-style|document)/i.test(stack.at(-1) || '');
      if (text && colon > 0 && (stack.length || text.startsWith('$')) && !text.startsWith('@') && !descriptor) {
        out.push({ selector, property: text.slice(0, colon).trim().toLowerCase(), value: text.slice(colon + 1).trim(), line: start, exception: pending, start: from, end: i, media: stack.filter(item => item.startsWith('@media')).join(' ') });
        pending = null;
      }
      buffer = '';
      if (char === '}') stack.pop();
      i++; continue;
    }
    if (!buffer.trim() && char.trim()) { start = line; from = i; }
    if (char === '\n') line++;
    buffer += char; i++;
  }
  return out;
}
/** SCSS and Less add `//` comments. Blanked out, so offsets still point at the same places. */
export const plainCss = text => text.replace(/(^|[\s;{}])\/\/[^\n]*/g, (whole, lead) => lead + ' '.repeat(whole.length - lead.length));
