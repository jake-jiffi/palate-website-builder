// The site's own system, read from src/styles/system.css, src/styles/system/** and the motion library.
// What a token is for comes from where the system uses it, because names differ on every site.
import fs from 'node:fs';
import path from 'node:path';
import { listFiles } from '../project.mjs';
import { declarations } from './css.mjs';
import { parseColour, distance, pixels, spoken, hueWord, over, isGrey } from './values.mjs';

export const SYSTEM = 'src/styles/system.css';
export const isSystem = file => file === SYSTEM || file.startsWith('src/styles/system/') || file.startsWith('src/motion/');
const KIND = { 'font-size': 'size', 'line-height': 'line', 'letter-spacing': 'tracking', 'font-weight': 'weight', 'font-family': 'family' };
const NAMED_KIND = [[/line-?height|leading/, 'line'], [/letter|tracking/, 'tracking'], [/weight/, 'weight'], [/font-?family|font-(?:body|heading|display|sans|serif|mono|text)$|typeface/, 'family'], [/(?:text|font|heading|type)-?size|^--(?:text|heading)-(?!color|colour)/, 'size']];

export function readSystem(project) {
  const files = listFiles(path.join(project, 'src'), 'src').filter(file => file.endsWith('.css') && isSystem(file));
  // system.css last: a site sets its own motion and type values there, over the library's.
  files.sort((a, b) => (a === SYSTEM) - (b === SYSTEM));
  const tokens = new Map(), kinds = new Map(), classes = new Set();
  let text = '';
  for (const file of files) {
    const css = fs.readFileSync(path.join(project, file), 'utf8'); text += `${css}\n`;
    for (const item of declarations(css)) {
      for (const match of item.selector.matchAll(/\.([A-Za-z_][\w-]*)/g)) classes.add(match[1]);
      if (item.property.startsWith('--')) { if (!tokens.has(item.property) || file === SYSTEM && tokens.get(item.property).file !== SYSTEM) tokens.set(item.property, { name: item.property, raw: item.value, file, line: item.line }); }
      else if (KIND[item.property]) for (const match of item.value.matchAll(/var\(\s*(--[\w-]+)/g)) kinds.set(match[1], KIND[item.property]);
    }
  }
  const resolve = (value, depth = 0) => depth > 8 ? value : value.replace(/var\(\s*(--[\w-]+)\s*(?:,([^()]*(?:\([^()]*\)[^()]*)*))?\)/g, (whole, name, fallback) => tokens.has(name) ? resolve(tokens.get(name).raw, depth + 1) : fallback?.trim() || whole);
  for (const token of tokens.values()) {
    token.value = resolve(token.raw); token.alias = /^var\(\s*(--[\w-]+)\s*\)$/.exec(token.raw.trim())?.[1] || null;
    token.colour = parseColour(token.value);
    token.kind = token.colour ? 'colour' : kinds.get(token.name) || NAMED_KIND.find(([pattern]) => pattern.test(token.name))?.[1] || null;
    if (token.kind === 'size') token.px = pixels(token.value);
  }
  // A token that points at another shares its use: --text-body: var(--size-3).
  for (const token of tokens.values()) if (token.alias && token.kind && tokens.has(token.alias) && !tokens.get(token.alias).kind) Object.assign(tokens.get(token.alias), { kind: token.kind, px: token.px });
  const headings = new Map(); for (const item of declarations(text)) if (item.property === 'font-size' && !item.media) for (const part of item.selector.split(',')) headings.set(part.trim().toLowerCase(), pixels(resolve(item.value)));
  const headingStyle = px => px && [...headings].filter(([name, size]) => /^\.heading-style-[\w-]+$/.test(name) && size && Math.abs(Math.log(size / px)) < 0.25).sort((a, b) => Math.abs(a[1] - px) - Math.abs(b[1] - px))[0]?.[0].slice(1) || null;
  // What a see-through colour is laid over, on most of the site.
  const painted = declarations(text).filter(item => !item.media && /^background(?:-color)?$/.test(item.property) && item.selector.split(',').some(part => /^(?:body|html|:root)$/.test(part.trim()))).map(item => parseColour(resolve(item.value))).filter(colour => colour?.alpha === 1).at(-1);
  const ground = painted || [...tokens.values()].find(token => token.colour?.alpha === 1 && /background.*(?:page|primary|body)|^--(?:page|ground|paper)/.test(token.name))?.colour || parseColour('#fff');
  return { files, text, tokens, classes, ground, headings, headingStyle, resolve, of: kind => [...tokens.values()].filter(token => token.kind === kind) };
}

const ROLE = { text: /text|ink|foreground|\bfg\b|on-/, background: /background|\bbg\b|surface|ground|canvas|paper/, border: /border|line|rule|divider|stroke/ };
// Words a stylesheet uses for a job or a shade. A token made only of these has no name an owner would know.
const JOBS = /^(?:lines?|borders?|rules?|dividers?|strokes?|text|words?|body|muted|soft|subtle|faint|strong|inverse|surfaces?|backgrounds?|page|panel|primary|secondary|tertiary|accent|default|base|main|on|nil|none|raised|sunken|deep|light|lighter|dark|darker|bright|pale|mid|hover|edge|tint|shade|\d+)$/i;
const jobName = token => /line|border|rule|divider|stroke/.test(token) ? 'lines' : /text|ink|word|body/.test(token) ? 'words' : /surface|background|page|panel|ground/.test(token) ? 'backgrounds' : /accent|primary|button|action/.test(token) ? 'buttons and links' : null;
const isJob = token => { const words = spoken(token).split(/[\s-]+/); return words.every(word => JOBS.test(word)); };
/** "Brick", or "the pale grey-green you use for lines" where the code has only a job for a name. */
export function sayColour(token) {
  if (!isJob(token.name)) return spoken(token.name);
  const { L, a, b } = token.colour, strength = Math.hypot(a, b), hue = hueWord(token.colour), word = strength >= 0.012 && strength < 0.07 && !/grey|cream|brown/.test(hue) ? `grey-${hue}` : hue === 'grey' && strength >= 0.012 ? `grey-${hueWord({ L, a: a * 0.1 / strength, b: b * 0.1 / strength })}` : hue, job = jobName(token.name);
  return `the ${L > 0.8 && !/white|cream/.test(word) ? 'pale ' : L < 0.4 && !/black/.test(word) ? 'dark ' : ''}${word}${job ? ` you use for ${job}` : ' you already have'}`;
}
/** "your small text", "your second heading size": never the token's own name. */
export function saySize(system, token) {
  const own = [...system.classes].find(name => /^(?:text-size|heading-style)-/.test(name) && new RegExp(`\\.${name}(?![\\w-])[^{]*\\{[^}]*var\\(\\s*${token.name}\\s*\\)`).test(system.text)) || token.name.replace(/^--/, ''), level = /(?:^|-)h([1-6])$/.exec(own)?.[1];
  if (level) return `your ${['largest', 'second', 'third', 'fourth', 'fifth', 'smallest'][level - 1]} heading size`; if (/display/.test(own)) return 'your display heading size';
  const word = { regular: 'ordinary', base: 'ordinary', body: 'ordinary', large: 'large', small: 'small', tiny: 'smallest', lead: 'opening' }[own.split('-').at(-1)]; return word ? `your ${word} text size` : `your ${spoken(token.name).toLowerCase()} size`;
}
/** The nearest system colour, and the token to write for it: a role token when one fits the job. */
export function nearestColour(system, colour, property = '') {
  const all = system.of('colour').filter(token => token.colour.alpha === 1 && !token.name.startsWith('--once-'));
  if (!all.length) return null;
  const job = /^(?:color|fill|caret)/.test(property) ? 'text' : /^background/.test(property) ? 'background' : /^(?:border|outline)/.test(property) ? 'border' : null;
  // Compared the way they look: a see-through colour laid over the page. Bright cyan and cream can sit
  // close by the numbers alone, and so can any two pale tints, so a colour is only near one of its own
  // kind. A see-through grey is a shadow, and takes a shade of something else only where nobody could
  // see the difference: half a grey laid over cream is as light as half a brass, and is not brass.
  // And a colour with a name of its own is a better answer than one kept for lines or small print.
  const seen = over(colour, system.ground), soft = colour.alpha <= 0.5 && isGrey(colour);
  const ranked = all.map(token => { const gap = distance(over({ ...token.colour, alpha: colour.alpha }, system.ground), seen); return { token, distance: gap, kin: soft ? isGrey(token.colour) || gap <= 0.035 : kin(token.colour, colour), rank: gap + (isJob(token.name) && gap > 0.02 && !(job && ROLE[job].test(token.name)) ? 0.06 : 0) }; }).sort((a, b) => (b.kin && b.distance < 0.25) - (a.kin && a.distance < 0.25) || a.rank - b.rank);
  const same = ranked.filter(item => Math.abs(item.distance - ranked[0].distance) < 0.002).map(item => item.token), root = same.find(token => !token.alias && !isJob(token.name)) || same.find(token => !token.alias) || same[0];
  const token = (job && same.find(item => item.alias && ROLE[job].test(item.name))) || root;
  return { token, name: sayColour(root), distance: ranked[0].distance, kin: ranked[0].kin || (colour.alpha === 1 && ranked[0].distance < 0.03) };
}
const chroma = ({ a, b }) => Math.hypot(a, b);
function kin(x, y) {
  const [low, high] = [chroma(x), chroma(y)].sort((a, b) => a - b); if (high < 0.06) return true;
  const turn = Math.abs(Math.atan2(x.b, x.a) - Math.atan2(y.b, y.a)); return low > high * 0.4 && Math.min(turn, 2 * Math.PI - turn) < 0.6;
}
export function nearestSize(system, px) {
  // Ordinary words take a text size. A heading's size is only for them when no text size is near.
  const far = item => (/heading|display|title|(?:^|-)h[1-6](?:-|$)/.test(item.token.name) ? Math.log(1.25) : 0);
  const ranked = system.of('size').filter(token => token.px && !token.name.startsWith('--once-')).map(token => ({ token, ratio: Math.abs(Math.log(token.px / px)) })).sort((a, b) => (a.ratio + far(a)) - (b.ratio + far(b)) || (a.token.alias ? 1 : 0) - (b.token.alias ? 1 : 0));
  return ranked[0] ? { ...ranked[0], name: saySize(system, ranked[0].token) } : null;
}
