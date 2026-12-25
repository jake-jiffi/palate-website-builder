// The words in a file, a run at a time: each paragraph, cell, label, attribute and string that a visitor or a
// search engine reads, and which of them are somebody's quote. It says nothing about whose facts they are.
// Only the owner knows that.
import { readSource } from '../drift/parse.mjs';

const DAY = '\\b(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?s?\\b';
export const DAYNAME = DAY, SPAN = `(?:${DAY}(?:\\s*(?:to|through|-|–|&|and|,)\\s*${DAY})*|\\bweekdays?\\b|\\bweek\\s?days?\\b|\\bevery day\\b|\\bdaily\\b|\\b7 days\\b|\\bweekends?\\b)`;
/** A time as people write it: 5pm, 5.00 pm, 17:00, midday. */
export const TIME = '(?<![\\d$£€.:])(?:(?:1[0-2]|0?[1-9])(?:[:.][0-5]\\d)?\\s?(?:am|pm|a\\.m\\.|p\\.m\\.)|(?:[01]\\d|2[0-4]):[0-5]\\d|midday|noon|midnight)(?![\\w])';
export const MONEY = '[$£€]\\s?\\d[\\d,.]*(?<=\\d)';

const GAP = '\u0000', CODE = '\u0003'; // stand in for what isn't a word, so every place still lines up
const INLINE = new Set('a abbr b bdi cite code data dfn em i mark q s small span strong sub sup time u var'.split(' '));
/** Names people give to somebody else's words. 'quote' has to be the whole of one: a quote form is where you ask for a price. */
const SOMEBODY = /testimon|(?<![Pp])reviews?(?![a-z])|(?:pull|block)-?quote|(?:^|[\s"'`.])[Qq]uotes?(?:[-_]?(?:text|body|card|mark))?(?=$|[\s"'`.])|(?:customers?|clients?|people)[-_ ]?(?:say|said|words|stor)/i;
/** Attributes a visitor, a search engine or a screen reader is given in words. A component can use any name for one but these. */
const READ = /^(?:alt|title|label|placeholder|value|content|summary|aria-label|aria-description|aria-roledescription)$/i, TECHNICAL = /^(?:class|class:list|id|style|slot|src|srcset|sizes|type|name|path|d|points|viewBox|fill|stroke|width|height|transform|icon|variant|tone|on\w+|data-[\w-]+|(?:is|set|client|transition|define):[\w-]+)$/i;
const reads = (element, item) => (/^href$/i.test(item.name) ? /^(?:tel|mailto):/.test(item.value) : /^[A-Z]/.test(element.name) ? !TECHNICAL.test(item.name) || item.name === 'name' : READ.test(item.name));
/** '— Ana, Newtown' after some words says who said them. */
const SIGNED = /^\s*(?:[—–]|--?\s)\s*\p{Lu}/u;
const ENTITY = { amp: '&', nbsp: ' ', '#160': ' ', ndash: '–', mdash: '—', '#8211': '–', '#8212': '—', ldquo: '“', '#8220': '“', rdquo: '”', '#8221': '”', quot: '"', '#34': '"', lsquo: '‘', '#8216': '‘', rsquo: '’', '#8217': '’', '#39': "'", apos: "'" };
const plain = text => text.replace(/\$\{[^}]*\}/g, match => CODE.repeat(match.length)).replace(/\\(['"`])/g, `${GAP}$1`).replace(/&(#?\w+);/g, (match, name) => (ENTITY[name] ? ENTITY[name].padEnd(match.length, /['’‘]/.test(ENTITY[name]) ? GAP : ' ') : match));
/** Stretches between quote marks. An opening mark nobody closed runs to the end. */
function marked(words) {
  const out = []; for (const [opens, closes] of [['“', '”'], ['«', '»']]) for (let at = words.indexOf(opens); at >= 0;) { const end = words.indexOf(closes, at + 1); out.push([at, end < 0 ? words.length : end + 1]); if (end < 0) break; at = words.indexOf(opens, end + 1); }
  // The plain marks do other work too: 6" bowls, 'til late, kids' classes. A quote in them opens after a gap, and closes on a stop or at the end.
  for (const match of words.matchAll(/(?<![\p{L}\p{N}\u0000])"(?=\S)[^"]*?(?<=\S)"(?![\p{L}\p{N}])/gu)) out.push([match.index, match.index + match[0].length]);
  for (const match of words.matchAll(/(?<![\p{L}\p{N}\u0000])['‘](?!(?:til+|tis|twas|em|n|cause|round|\d\ds)\b)(?=\S)[^]*?(?:[.!?,…]['’]|(?<=\S)['’](?=\s*$))/giu)) out.push([match.index, match.index + match[0].length]);
  return out;
}
/** The words of a page, with tags, scripts and code out of the way, cut wherever one block ends and the next begins. */
function blocksOf(file, text, doc) {
  const said = plain(text).split(''), fill = (from, to, mark) => { for (let i = from; i < to; i++) said[i] = mark; }, cuts = new Set([0, text.length]);
  for (const token of doc.code) if (token.type !== 'markup') fill(token.start, token.end, CODE);
  for (const match of text.matchAll(/<!--[^]*?-->|\{\s*\/\*[^]*?\*\/\s*\}|\{\s*(['"`])\s*\1\s*\}/g)) fill(match.index, match.index + match[0].length, ' ');
  for (const { name, start, openEnd, end, raw } of doc.elements) {
    const last = text.lastIndexOf('</', end - 1), close = last >= openEnd && /^<\/[\w.:$-]*\s*>$/.test(text.slice(last, end)) ? last : end;
    fill(start, raw && /^(?:script|style)$/.test(name) ? end : openEnd, ' '); fill(close, end, ' ');
    if (!INLINE.has(name)) for (const at of [start, openEnd, close, end]) cuts.add(at);
  }
  if (doc.frontmatter) fill(0, text.indexOf('---', doc.frontmatter.end) + 3, ' ');
  if (!/\.(?:astro|html)$/.test(file)) { let at = 0; for (const element of doc.elements.filter(item => !item.parent)) { fill(at, element.start, ' '); at = Math.max(at, element.end); } fill(at, text.length, ' '); }
  const whole = said.join('').replace(/[{}]/g, ' '), edges = [...cuts].sort((a, b) => a - b);
  return edges.slice(0, -1).map((start, i) => ({ start, end: edges[i + 1], words: whole.slice(start, edges[i + 1]) })).filter(block => /[^\s\u0000]/.test(block.words));
}
/** `const reviews: string[] = [` is called reviews. */
const declared = (tokens, i) => { for (let at = i - 1; at >= 0 && i - at < 16 && tokens[at].value !== ';'; at--) if (/^(?:const|let|var)$/.test(tokens[at].value)) return String(tokens[at + 1]?.value ?? ''); return String(tokens[i - 2]?.value ?? ''); };
/** Strings in code, each with its key, what sits beside it, and whether its list or object is named as somebody's words. */
function strings(tokens) {
  const frames = [{ list: [], theirs: false, up: null }], out = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i], frame = frames.at(-1), before = tokens[i - 1]?.value, key = before === '=' ? declared(tokens, i) : before === ':' ? String(tokens[i - 2]?.value ?? '') : frame.key || '';
    if (token.type === 'punct' && '{(['.includes(token.value)) { frames.push({ list: [], up: frame, theirs: frame.theirs || SOMEBODY.test(key), key: token.value === '[' ? key : '' }); continue; }
    if (token.type === 'punct' && '})]'.includes(token.value)) { if (frames.length > 1) frames.pop(); continue; }
    if (!['string', 'template'].includes(token.type) || tokens[i + 1]?.value === ':' || before === 'from' || before === 'import') continue;
    const one = { ...token, key, frame, theirs: frame.theirs || SOMEBODY.test(key) }; if (frames.length > 1) frame.list.push(one); out.push(one);
  }
  // What the thing it belongs to is called: the name beside it, or beside whatever holds it.
  const called = one => { for (let frame = one.frame; frame; frame = frame.up) { const beside = frame.list.filter(other => other !== one && other.type === 'string' && other.value.length < 60), name = beside.find(other => NAMED.test(other.key)) || (frame === one.frame && frame.list.length < 4 && beside[0]); if (name) return [name.value]; } return []; };
  return out.map(one => ({ ...one, under: called(one), beside: one.frame.list.filter(other => other !== one && other.type === 'string').map(other => other.value).join(' ') }));
}
const NAMED = /^(?:name|title|label|heading|shop|store|place|location|town|suburb|city|branch|who|person)$/i;
const theirElement = element => /^(?:blockquote|q|cite|figcaption)$/.test(element.name) || SOMEBODY.test(`${element.name} ${element.attributes.filter(item => /^(?:class|class:list|id|data-[\w-]+|aria-label|itemprop)$/.test(item.name)).map(item => `${item.name} ${item.value}`).join(' ')}`);

/** Every passage in a file, in order: `{ start, text, words, before, under, key, quoted(from, to) }`. `words` lines up with `text`, letter for letter. `before` is what's said just ahead of it or beside it, and `under` the headings over it, or the name of the item it belongs to. */
export function passages(file, text) { return read(file, text).sort((a, b) => a.start - b.start); }
function read(file, text) {
  // A page about reviews has words of its own. A file of data named for them doesn't.
  const theirs = !/^src\/(?:pages|components|layouts)\//.test(file) && /testimon|reviews?|quotes?/i.test(file.split('/').at(-1)); let doc = null; if (/\.(?:astro|[cm]?[jt]sx?|html|json)$/.test(file)) try { doc = readSource(file.replace(/\.json$/, '.js'), text); } catch { /* a line at a time, then */ }
  if (!doc) return lines(file, text, theirs);
  const out = [], add = (start, raw, words, own, more = {}) => { const quotes = marked(words); out.push({ start, text: raw, words, before: '', ...more, quoted: (from, to) => theirs || own || quotes.some(([a, z]) => a < to && z > from) || doc.elements.some(item => item.openEnd < start + to && item.end > start + from && theirElement(item)) }); };
  const blocks = blocksOf(file, text, doc).filter(block => !doc.elements.some(item => item.name === 'svg' && item.start <= block.start && item.end >= block.end)), inTag = [];
  const heads = blocks.map(block => ({ at: block.start, level: Number(doc.elements.findLast(item => /^h[1-6]$/.test(item.name) && item.openEnd <= block.start && item.end >= block.end)?.name[1] || 0), words: block.words })).filter(head => head.level);
  const over = at => { const out = []; for (const head of heads) { if (head.at >= at) break; out.length = Math.min(out.length, head.level - 1); out[head.level - 1] = head.words; } return out.filter(Boolean); };
  for (const [i, block] of blocks.entries()) add(block.start, text.slice(block.start, block.end), block.words, SIGNED.test(blocks[i + 1]?.words || ''), { before: blocks[i - 1]?.words || '', under: over(block.start) });
  const drawing = element => { for (let up = element; up; up = up.parent) if (up.name === 'svg') return true; return false; };
  for (const element of doc.elements) {
    const own = theirElement(element);
    if (!drawing(element)) for (const item of element.attributes) {
      if (!reads(element, item)) continue;
      if (item.kind === 'text' && !item.bare) add(item.valueStart, item.value, plain(item.value), own || SOMEBODY.test(item.name), { key: item.name, under: over(element.start), before: element.attributes.filter(one => one !== item && one.kind === 'text' && !/^(?:class|id|href|src)$/.test(one.name)).map(one => one.value).join(' ') });
      else for (const token of strings(item.tokens || [])) inTag.push({ ...token, under: [...over(element.start), ...token.under], theirs: own || SOMEBODY.test(item.name) || token.theirs });
    }
    // Labels for search engines, typed out by hand.
    if (element.name === 'script' && element.raw && element.attributes.some(item => /json/.test(item.value))) for (const one of lines('labels.json', element.raw.text, theirs)) out.push({ ...one, start: one.start + element.raw.start });
  }
  for (const token of [...inTag, ...strings(doc.code)]) { const raw = text.slice(token.start + 1, token.end - 1); add(token.start + 1, raw, plain(raw), token.theirs, { key: token.key, before: token.beside, under: token.under }); }
  return out;
}
function lines(file, text, theirs) {
  const out = [], prose = !/\.(?:json|ya?ml)$/.test(file), rows = text.split('\n'), heads = []; let at = 0;
  // In a list of data, the item is named by whichever of its lines says a name.
  const item = i => { const starts = row => /^\s*-\s/.test(row), deep = row => /^\s*/.exec(row)[0].length; let from = i, to = i + 1; while (from > 0 && !starts(rows[from]) && rows[from].trim()) from--; while (to < rows.length && rows[to].trim() && !(starts(rows[to]) && deep(rows[to]) <= deep(rows[from]))) to++; const names = rows.slice(from, to).map(row => /^\s*(?:-\s*)?["']?([\w-]+)["']?\s*:\s*["']?(.+?)["']?\s*$/.exec(row)).filter(found => found && NAMED.test(found[1])); return names.length ? [names[0][2]] : []; };
  for (const [i, line] of rows.entries()) {
    const words = plain(line), quotes = prose ? marked(words) : [], own = theirs || (prose ? /^\s*>/.test(line) : SOMEBODY.test(/^\s*["']?([\w-]+)["']?\s*:/.exec(line)?.[1] || '')), head = prose && /^(#{1,6})\s+(.*)$/.exec(line), value = !prose && /^\s*(?:-\s*)?["']?[\w-]+["']?\s*:\s*["']?/.exec(line)?.[0].length || 0;
    out.push({ start: at + value, text: line.slice(value), words: words.slice(value), before: '', under: prose ? heads.filter(Boolean) : item(i), quoted: (from, to) => own || quotes.some(([a, z]) => a < to && z > from) }); at += line.length + 1;
    if (head) { heads.length = Math.min(heads.length, head[1].length - 1); heads[head[1].length - 1] = head[2]; }
  }
  return out;
}
/** The sentence a place is in: [from, to). */
export function sentence(words, at) {
  let from = 0; const whole = words.replace(new RegExp(TIME, 'gi'), match => match.replace(/\./g, ' '));
  for (const stop of whole.matchAll(/[.!?;|•\n](?=\s|$)/g)) { if (stop.index >= at) return [from, stop.index + 1]; from = stop.index + 1; } return [from, words.length];
}
