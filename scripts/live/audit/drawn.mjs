// Is this link drawn as a button? Read from the built page's own styles, as a computer screen gets
// them: a filled or outlined box with room around the words, whatever the class is called.
import { declarations } from '../drift/css.mjs';
import { walk } from './html.mjs';

const ELSEWHERE = /print|max-width|max-device|width\s*<|<\s*=?\s*width|prefers-color-scheme:\s*dark|prefers-contrast|forced-colors|prefers-reduced-motion:\s*reduce|orientation:\s*portrait/i;
const WANTED = /^(?:background(?:-color|-image|-size)?|border(?:-(?:top|bottom|left|right|inline|block)(?:-(?:start|end))?)?(?:-(?:width|style|color))?|box-shadow|padding(?:-[a-z-]+)?|(?:min-)?(?:height|block-size)|display|--.+)$/;
/** Splits on a character that isn't inside brackets or quotes. */
function split(text, at) {
  const out = ['']; let depth = 0, quote = '';
  for (const char of text) {
    if (quote) { if (char === quote) quote = ''; } else if (char === '"' || char === "'") quote = char;
    else if (char === '(' || char === '[') depth++; else if (char === ')' || char === ']') depth--;
    else if (!depth && at.test(char)) { out.push(''); if (char.trim() && char !== ',') out[out.length - 1] = char; continue; }
    out[out.length - 1] += char;
  }
  return out.map(item => item.trim()).filter(Boolean);
}
const PART = /^(?:\*|[a-z][\w-]*)|[.#](?:\\.|[\w-]|[^\x00-\x7f])+|\[[^\]]*\]|::?[\w-]+(?:\((?:[^()]|\([^()]*\))*\))?/gi;
/** How strongly one simple selector matches an element, or null when it doesn't. */
function compound(text, node) {
  const parts = text.match(PART) || []; let weight = 0;
  if (parts.join('') !== text) return null; // something this doesn't read
  const names = (node.attrs.class || '').split(/\s+/);
  for (const part of parts) {
    if (part === '*') continue;
    if (part[0] === '.') { if (!names.includes(part.slice(1).replace(/\\(.)/g, '$1'))) return null; weight += 100; }
    else if (part[0] === '#') { if (node.attrs.id !== part.slice(1)) return null; weight += 10000; }
    else if (part[0] === '[') {
      const [, name, how, value = ''] = /^\[\s*([\w:-]+)\s*(?:([~^$*|]?=)\s*["']?(.*?)["']?\s*[is]?\s*)?\]$/.exec(part) || [], has = node.attrs[name?.toLowerCase()];
      if (has === undefined) return null;
      if (how && !({ '=': has === value, '^=': has.startsWith(value), '$=': has.endsWith(value), '*=': has.includes(value), '~=': has.split(/\s+/).includes(value), '|=': has === value || has.startsWith(`${value}-`) })[how]) return null;
      weight += 100;
    } else if (part[0] === ':') {
      const [, name, inner] = /^:([\w-]+)\((.*)\)$/.exec(part) || [];
      if (/^(?:is|where|not|matches)$/.test(name || '')) {
        const hits = split(inner, /,/).map(one => matches(one, node)).filter(hit => hit !== null);
        if (name === 'not' ? hits.length : !hits.length) return null; if (name !== 'where' && name !== 'not') weight += Math.max(...hits);
      } else if (/^:(?:any-)?link$/.test(part)) { if (node.tag !== 'a') return null; weight += 100; }
      else if (part === ':root') { if (node.tag !== 'html') return null; weight += 100; }
      else return null; // under a mouse, in focus, or a piece drawn beside the element
    } else { if (part.toLowerCase() !== node.tag) return null; weight += 1; }
  }
  return weight;
}
function matches(selector, node) {
  const parts = split(selector.replace(/\s*([>+~])\s*/g, ' $1'), /\s/), last = parts.at(-1)?.replace(/^[>+~]/, '');
  const own = last ? compound(last, node) : null; if (own === null) return null;
  let at = node, weight = own;
  for (let i = parts.length - 1; i > 0; i--) {
    const joined = /^[>+~]/.exec(parts[i])?.[0], text = parts[i - 1].replace(/^[>+~]/, ''); let hit = null;
    if (joined === '+' || joined === '~') {
      const before = (at.parent?.children || []).filter(item => item.tag), end = before.indexOf(at), near = joined === '+' ? before.slice(Math.max(0, end - 1), end) : before.slice(0, end).reverse();
      for (const item of near) { hit = compound(text, item); if (hit !== null) { at = item; break; } }
    } else for (let up = at.parent; up?.attrs && up.tag !== '#root'; up = up.parent) { hit = compound(text, up); if (hit !== null) { at = up; break; } if (joined === '>') break; }
    if (hit === null) return null; weight += hit;
  }
  return weight;
}
const rules = new WeakMap();
function rulesOf(page) {
  if (!rules.has(page)) rules.set(page, (page.styles || []).flatMap(css => declarations(css)).filter(item => WANTED.test(item.property) && !ELSEWHERE.test(item.media)));
  return rules.get(page);
}
const PICTURE = /(?:(?:repeating-)?(?:linear|radial|conic)-gradient|url|image-set)\((?:[^()]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))*\)/gi;
export function drawnAsButton(page, node) {
  const all = rulesOf(page), style = new Map(), read = new Map(), root = [...walk(page.tree)].find(item => item.tag === 'html');
  const vars = new Map(all.filter(item => item.property.startsWith('--') && split(item.selector, /,/).some(one => /^(?::root|html|:host|\*)$/.test(one) || (root && matches(one, root) !== null))).map(item => [item.property, item.value]));
  const put = (name, value, weight) => { if (!style.has(name) || weight >= style.get(name).weight) style.set(name, { value: value.replace(/\s*!important$/, ''), weight }); };
  const apply = (property, value, weight) => {
    if (property.startsWith('--')) return put(property, value, weight);
    // A shorthand clears what it covers, so `background: none` undoes an earlier colour.
    if (property === 'background') {
      const picture = value.match(PICTURE), rest = value.replace(PICTURE, ' ').replace(/\/\s*([^\s,]+)(?:\s+(?!no-|repeat|fixed|local|scroll)([^\s,]+))?/g, ' '), colour = split(rest, /[\s,]/).filter(one => !/^(?:-?[\d.]+(?:%|\w+)?|calc\(.*\)|(?:no-)?repeat(?:-[xy])?|space|round|fixed|local|scroll|left|right|top|bottom|center|(?:border|padding|content)-box|text)$/i.test(one));
      put('background-color', colour.join(' ') || 'none', weight); put('background-image', picture ? picture.join(', ') : 'none', weight);
      put('background-size', /\/\s*([^,]+)/.exec(value.replace(PICTURE, ' '))?.[1] || 'auto', weight); return undefined;
    }
    const [, side, kind] = /^border(?:-(top|bottom|left|right|inline|block))?(?:-(?:start|end))?(?:-(width|style|color))?$/.exec(property) || [];
    if (!property.startsWith('border')) return put(property, value, weight);
    if (kind === 'color') return undefined;
    for (const one of side === 'inline' ? ['left', 'right'] : side === 'block' ? ['top', 'bottom'] : side ? [side] : ['top', 'bottom', 'left', 'right']) {
      if (kind !== 'style') put(`${one}-width`, value, weight); if (kind !== 'width') put(`${one}-style`, value, weight);
    }
    return undefined;
  };
  for (const item of all) for (const one of split(item.selector, /,/)) { if (!read.has(one)) read.set(one, matches(one, node)); const weight = read.get(one); if (weight !== null) apply(item.property, item.value, weight + (/!important$/.test(item.value) ? 1e6 : 0)); }
  for (const { property, value } of declarations(`a{${node.attrs.style || ''}}`)) if (WANTED.test(property)) apply(property, value, 1e5);
  const say = name => {
    let value = style.get(name)?.value || '';
    for (let i = 0; i < 8 && /var\(/.test(value); i++) value = value.replace(/var\(\s*(--[\w-]+)\s*(?:,((?:[^()]|\([^()]*\))*))?\)/, (_, key, spare) => style.get(key)?.value ?? vars.get(key) ?? spare ?? '');
    return value.trim().toLowerCase();
  };
  const nothing = value => !value || /^(?:none|transparent|initial|unset|inherit|revert|0(?:px)?|0 0)$/.test(value) || /^(?:rgba?|hsla?|oklch|oklab)\([^)]*[,/]\s*0(?:\.0+|%)?\s*\)$/.test(value) || /^#(?:[\da-f]{3}0|[\da-f]{6}00)$/.test(value);
  const size = value => !nothing(value) && /[1-9]/.test(value);
  if (say('display') === 'none') return false;
  // A thin background is a line under the words, often one that grows under a mouse.
  const covers = !/(?:^|\s)0(?:px|%|\s|$)|(?:^|\s)(?:[1-9]|0?\.\d+)px/.test(say('background-size'));
  const filled = !nothing(say('background-color')) || (!nothing(say('background-image')) && covers);
  const edges = ['top', 'bottom', 'left', 'right'].filter(side => { const width = say(`${side}-width`), kind = say(`${side}-style`); return (size(width) || /\b(?:thin|medium|thick)\b/.test(width)) && /\b(?:solid|dashed|dotted|double|groove|ridge|inset|outset)\b/.test(`${kind} ${width}`); });
  const outlined = edges.length === 4 || (/\binset\b/.test(say('box-shadow')) && /^(?:inset\s+)?0(?:px)?\s+0(?:px)?\s+0(?:px)?\s+[\d.]*[1-9]/.test(say('box-shadow').replace(/\s*\binset\b\s*/, ' ').trim()));
  const room = [...style.keys()].some(name => /^(?:padding|min-height|height|min-block-size|block-size)/.test(name) && size(say(name)));
  return (filled || outlined) && room;
}
