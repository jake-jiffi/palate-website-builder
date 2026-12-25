// Whose words are these? A page is full of times and prices that aren't the owner's: a customer's, a
// neighbour's, a courier's. This reads a file into passages, each a run of words that stands together, and
// says of each part whether it's a quote, and whether it can only be about the business itself. It answers
// yes to the second only when every word around the fact is one it knows and the passage says whose it is, or
// stands under a heading that does. Anything else could be somebody else's, and is the owner's to settle.
import { readSource } from '../drift/parse.mjs';
import { isPage, routeOf } from '../drift/source.mjs';

const quote = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const DAY = '\\b(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?s?\\b';
export const DAYNAME = DAY, SPAN = `(?:${DAY}(?:\\s*(?:to|through|-|–|&|and|,)\\s*${DAY})*|\\bweekdays?\\b|\\bweek\\s?days?\\b|\\bevery day\\b|\\bdaily\\b|\\b7 days\\b|\\bweekends?\\b)`;
/** A time as people write it: 5pm, 5.00 pm, 17:00, midday. */
export const TIME = '(?<![\\d$£€.:])(?:(?:1[0-2]|0?[1-9])(?:[:.][0-5]\\d)?\\s?(?:am|pm|a\\.m\\.|p\\.m\\.)|(?:[01]\\d|2[0-4]):[0-5]\\d|midday|noon|midnight)(?![\\w])';
export const MONEY = '[$£€]\\s?\\d[\\d,.]*(?<=\\d)';

// Each thing the record knows is stood in for by one of these, at the same length, so places still line up.
const AT = '\u0001', HOURS = '\u0002', CODE = '\u0003', OWN = '\u0004', PRICE = '\u0005', NAME = '\u0006', NONE = '\u0000';
const set = text => new Set(text.split(' '));
const HOUR_WORDS = set("we we're we’re our us are is open opens opening close closes closing shut shuts hours times trading business usual normal regular here from to till til until and between every each on at day days week now");
const PRICE_WORDS = set("we our a an the and or is are for from at start starts starting cost costs only just each inc incl including gst price prices");
/** What a heading or a label can say and still be about nobody but the business. */
const PLACE_WORDS = set('about contact visit find how when where in or a the details location address touch get come see plan your home price prices pricing fees rates what it costs services information you do');
const REACH = set('ring call phone telephone tel email mobile');
const SOMEBODY = /quot|testimon|(?<![Pp])review|feedback|prais|endors|(?:customers?|clients?|people)[-_ ]?(?:say|said|words|stor)/i;
const LABELS = /^(?:title|heading|label|name|aria-label|kicker|eyebrow|who|where|place|item|service)$/i;
/** A component can take a name under any word. These are never one. */
const TECHNICAL = /^(?:class|class:list|id|style|slot|href|src|srcset|sizes|type|image|sent|on\w+|data-[\w-]+|(?:is|set|client|transition|define):[\w-]+)$/i, NAMES = /\.(?:name|title|label|heading|business|place|who)\b/;
const INLINE = set('a abbr b bdi cite code data dfn em i mark q s small span strong sub sup time u var');
const VOIDED = /^(?:Image|Picture|Icon|Svg|Fragment|SEO|Head|Fonts?)$|Icon$/;
const wordsIn = said => said.replaceAll(NONE, '').toLowerCase().match(/[\p{L}\p{N}$£€%\u0003\u0004]+(?:['’][\p{L}]+)*/gu) || [];
const only = (said, ...lists) => wordsIn(said).every(word => lists.some(list => list.has(word)));

const stand = (text, pattern, mark) => text.replace(pattern, match => mark.repeat(match.length));
/** Words with everything the record knows stood in for. */
function known(text, site) {
  const { street, suburb, state, postcode } = site.business.address || {}, line = [suburb, state, postcode].filter(Boolean).join(' '), exact = (value, mark, more = '') => { if (value && value.length > 2) text = stand(text, new RegExp(`(?<![\\w@.+-])${quote(value)}(?![\\w@])${more}`, 'g'), mark); };
  exact(site.name, NAME); exact(street && line && `${street}, ${line}`, OWN); exact(street, OWN); exact(line, OWN); exact(site.business.telephone, OWN); exact(site.business.email, OWN);
  text = stand(text, new RegExp(TIME, 'gi'), AT); text = stand(text, new RegExp(MONEY, 'g'), PRICE);
  // 'Closed Sunday' says nothing about when it opens.
  return stand(text, new RegExp(`\\bclosed(?: on)?(?: all)? (?:${SPAN}(?: and)?(?: public holidays)?|(?:public|bank) holidays?)|\\b(?:or )?by appointment\\b|${SPAN}`, 'gi'), HOURS);
}
const ENTITY = { amp: '&', nbsp: ' ', '#160': ' ', ndash: '–', mdash: '—', '#8211': '–', '#8212': '—', ldquo: '“', '#8220': '“', rdquo: '”', '#8221': '”', quot: '"', '#34': '"', lsquo: '‘', '#8216': '‘', rsquo: '’', '#8217': '’', '#39': "'", apos: "'" };
/** The words of a passage with its code and entities out of the way, still the same length. */
const plain = (text, inside) => text
  .replace(/\$?\{\s*facts\.hours\.(?:opens|closes|sentence)(?:\([^()]*\))?\s*\}/g, match => HOURS.repeat(match.length)).replace(/\$?\{\s*(?:facts\.(?:phone\.text|email|address)|site\.business\.(?:telephone|email))\s*\}/g, match => OWN.repeat(match.length)).replace(/\$?\{\s*(?:facts|site)\.name\s*\}/g, match => NAME.repeat(match.length)).replace(/\$?\{\s*facts\.price\([^()]*\)\s*\}/g, match => PRICE.repeat(match.length))
  .replace(inside === 'template' ? /\$\{[^}]*\}/g : /(?!)/g, match => CODE.repeat(match.length)).replace(/\\(['"`])/g, `${NONE}$1`)
  .replace(/&(#?\w+);/g, (match, name) => (ENTITY[name] ? ENTITY[name].padEnd(match.length, /['’‘]/.test(ENTITY[name]) ? NONE : ' ') : match));
/** Stretches between quote marks. An opening mark nobody closed runs to the end. */
function marked(said) {
  const out = []; for (const [opens, closes] of [['“', '”'], ['«', '»'], ['"', '"']]) for (let at = said.indexOf(opens); at >= 0;) { const end = said.indexOf(closes, at + 1); out.push([at, end < 0 ? said.length : end + 1]); if (end < 0) break; at = said.indexOf(opens, end + 1); }
  for (const match of said.matchAll(/(?<![\p{L}\p{N}\u0000])['‘](?=\S)[^]*?(?<=\S)['’](?![\p{L}\p{N}\u0000])/gu)) out.push([match.index, match.index + match[0].length]);
  return out;
}

/** The words of a page, with tags, scripts and code out of the way, cut wherever one block ends and the next begins. */
function page(file, text, doc) {
  const said = text.split(''), fill = (from, to, mark) => { for (let i = from; i < to; i++) said[i] = mark; }, cuts = new Set([0, text.length]), parts = [], markup = /\.(?:astro|mdx|html)$/.test(file);
  const kept = plain(text); for (let i = 0; i < text.length; i++) said[i] = kept[i];
  for (const token of doc.code) if (token.type !== 'markup') for (let i = token.start; i < token.end; i++) if (!/[\u0002\u0004-\u0006]/.test(said[i])) said[i] = CODE;
  for (const match of text.matchAll(/<!--[^]*?-->|\{\s*\/\*[^]*?\*\/\s*\}|\{\s*(['"`])\s*\1\s*\}/g)) fill(match.index, match.index + match[0].length, ' ');
  for (const element of doc.elements) {
    const { name, start, openEnd, end } = element, last = text.lastIndexOf('</', end - 1), close = last >= openEnd && /^<\/[\w.:$-]*\s*>$/.test(text.slice(last, end)) ? last : end, raw = element.raw && /^(?:script|style)$/.test(name);
    fill(start, raw ? end : openEnd, ' '); fill(close, end, ' ');
    if (!INLINE.has(name)) { for (const at of [start, openEnd, close, end]) cuts.add(at); }
    if (/^[A-Z]/.test(name) && end === openEnd && !VOIDED.test(name) && !/^Hours$/.test(name)) parts.push({ start, end, said: CODE, element });
  }
  if (doc.frontmatter) fill(0, text.indexOf('---', doc.frontmatter.end) + 3, ' ');
  if (!markup) { let at = 0; for (const element of doc.elements.filter(item => !item.parent)) { fill(at, element.start, ' '); at = Math.max(at, element.end); } fill(at, text.length, ' '); }
  const whole = said.join('').replace(/[{}]/g, ' '), edges = [...cuts].sort((a, b) => a - b), blocks = [];
  for (let i = 0; i + 1 < edges.length; i++) { const words = whole.slice(edges[i], edges[i + 1]); if (/[^\s\u0000]/.test(words)) blocks.push({ start: edges[i], end: edges[i + 1], said: words }); }
  return [...blocks, ...parts].sort((a, b) => a.start - b.start);
}
const holding = (doc, from, to) => doc.elements.filter(item => item.openEnd <= from && item.end >= to), level = (doc, block) => Number(holding(doc, block.start, block.end).map(item => /^h([1-6])$/.exec(item.name)?.[1]).filter(Boolean).at(-1) || 0);
const texts = element => element.attributes.filter(item => LABELS.test(item.name) || (/^[A-Z]/.test(element.name) && !TECHNICAL.test(item.name) && (item.kind === 'text' ? /^\s*\p{Lu}|\S\s+\S/u.test(item.value) : NAMES.test(item.value)))).map(item => (item.kind === 'text' ? item.value : CODE));

/**
 * Every passage in a file: `{ start, text, words, said, quoted(from, to), stands }`. `words` is the text without its
 * tags and code, and `said` has the record's own facts stood in for. All three line up, letter for letter. `stands` is null when something beside it names somebody else.
 */
export function passages(file, text, site) {
  const theirs = SOMEBODY.test(file); let doc;
  if (!/\.(?:astro|[cm]?[jt]sx?|html)$/.test(file)) return lines(file, text, site, theirs);
  try { doc = readSource(file, text); } catch { return lines(file, text, site, theirs, true); } // nothing on a page that can't be read is certain
  const out = [], home = isPage(file) && routeOf(file) === '/', blocks = page(file, text, doc).map(block => ({ ...block, words: block.said, said: known(block.said, site) })), things = (site.business.prices || []).map(thingOf).filter(Boolean);
  const neutral = said => nobodyElse(said, things);
  const own = (elements, layout) => elements.filter(item => !/Layout$/.test(item.name) || layout).flatMap(texts).every(value => neutral(known(plain(value).split(/\s[|·–—]\s/)[0], site)));
  const voice = element => SOMEBODY.test(`${element.name} ${element.attributes.filter(item => /^(?:class|class:list|id|data-[\w-]+|aria-label|itemprop)$/.test(item.name)).map(item => `${item.name} ${item.value}`).join(' ')}`) || /^(?:blockquote|q|cite|figcaption)$/.test(element.name);
  // A row of cards, each named after something the business sells, is still about the business.
  for (const block of blocks) if (block.element && texts(block.element).length && own([block.element])) block.said = PRICE;
  /** What a place on the page stands under. Null when the nearest thing isn't plainly about the business. */
  function under(at) {
    let cue = false, now = 7, i = blocks.length - 1, just = null; while (i >= 0 && blocks[i].end > at) i--;
    for (just = blocks[i]?.words ?? null; i >= 0; i--) { const { said } = blocks[i]; if (!neutral(said)) return { just, clear: false, cue }; cue ||= CUE.test(said); const h = level(doc, blocks[i]); if (h) { now = h; i--; break; } }
    if (now === 7) return { just, clear: doc.elements.some(item => item.name === 'footer' && item.openEnd <= at && item.end > at), cue };
    for (; i >= 0; i--) { const h = level(doc, blocks[i]); if (h && h < now) { if (!(h === 1 && home) && !neutral(blocks[i].said)) return { just, clear: false, cue }; now = h; } }
    return { just, clear: true, cue };
  }
  /** Is the card or the row it's in named after somebody else? A page's own main headings aren't names. */
  const named = at => { let i = blocks.length - 1; while (i >= 0 && blocks[i].end > at) i--; for (; i >= 0; i--) { const h = level(doc, blocks[i]), around = holding(doc, blocks[i].start, blocks[i].end), label = around.some(item => /^(?:th|dt|summary|legend|caption)$/.test(item.name)) && around.some(item => /^(?:dl|table|details|fieldset)$/.test(item.name) && item.end > at); if (h || label) return (h > 2 || label) && !neutral(blocks[i].said); } return false; };
  const passage = (start, raw, words, elements, more) => { const said = known(words, site); const quotes = marked(words), all = theirs || elements.some(voice) || more.theirs; return { start, text: raw, words, said, quoted: (from, to) => all || quotes.some(([a, z]) => a < to && z > from) || doc.elements.some(item => item.openEnd < start + to && item.end > start + from && voice(item)), ...more }; };
  for (const [i, block] of blocks.entries()) if (!block.element) { const elements = holding(doc, block.start, block.end); out.push(passage(block.start, text.slice(block.start, block.end), block.words, elements, { theirs: SIGNED.test(blocks[i + 1]?.words || ''), stands: own(elements) && !named(block.start) && !/:\s*$/.test(neutral(blocks[i - 1]?.said || ' ') ? '' : blocks[i - 1]?.words || '') ? under(block.start) : null })); }
  const strings = [];
  for (const element of doc.elements) {
    const elements = [...holding(doc, element.start, element.end), element];
    for (const item of element.attributes) {
      const layout = /Layout$/.test(element.name), rest = { ...element, attributes: element.attributes.filter(one => one !== item) }, prop = SOMEBODY.test(item.name);
      if (item.kind === 'text' && !item.bare) out.push(passage(item.valueStart, item.value, plain(item.value), elements, { theirs: prop, stands: layout ? { just: null, clear: item.name === 'description' && own([rest], true) && texts(rest).length > 0, cue: false } : own([...elements.slice(0, -1), rest]) && !named(element.start) ? { ...under(element.start), just: labelled(rest, things) } : null }));
      else for (const token of keyed(item.tokens || [])) strings.push({ ...token, elements, theirs: prop || token.theirs, clear: token.clear && (layout || own([...elements.slice(0, -1), rest])) });
    }
  }
  for (const token of [...strings, ...keyed(doc.code)]) { const raw = text.slice(token.start + 1, token.end - 1), words = plain(raw, text[token.start] === '`' ? 'template' : ''); out.push(passage(token.start + 1, raw, words, token.elements || holding(doc, token.start, token.end), { theirs: token.theirs, stands: token.clear ? { just: null, clear: Boolean(token.about), cue: false } : null })); }
  // Labels for search engines typed out by hand. What they say is looked at, and never changed unasked.
  for (const { name, raw, attributes } of doc.elements) if (name === 'script' && raw && attributes.some(item => /json/.test(item.value))) out.push(...lines('labels.json', raw.text, site, theirs).map(one => ({ ...one, start: one.start + raw.start })));
  return out;

  /** Strings, each with whether its list or object is somebody's words, and whether anything beside it names somebody. */
  function keyed(tokens) {
    const frames = [{ strings: [], theirs: false }], found = [];
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i], frame = frames.at(-1), before = tokens[i - 1]?.value, key = before === '=' ? declared(tokens, i) : before === ':' ? String(tokens[i - 2]?.value ?? '') : frame.key || '';
      if (token.type === 'punct' && '{(['.includes(token.value)) { frames.push({ strings: [], theirs: frame.theirs || SOMEBODY.test(key), key: token.value === '[' ? key : '' }); continue; }
      if (token.type === 'punct' && '})]'.includes(token.value)) { if (frames.length > 1) frames.pop(); continue; }
      if (!['string', 'template'].includes(token.type) || tokens[i + 1]?.value === ':' || before === 'from' || before === 'import') continue;
      const one = { ...token, frame, theirs: frame.theirs || SOMEBODY.test(key), about: file === 'src/site.ts' && /^(?:summary|description)$/.test(key) }; if (frames.length > 1) frame.strings.push(one); found.push(one);
    }
    return found.map(one => ({ ...one, clear: one.about || one.frame.strings.every(other => other === one || (other.type === 'string' && neutral(known(plain(other.value), site)))) }));
  }
}
/** `const reviews: string[] = [` is called reviews. */
const declared = (tokens, i) => { for (let at = i - 1; at >= 0 && i - at < 16 && tokens[at].value !== ';'; at--) if (/^(?:const|let|var)$/.test(tokens[at].value)) return String(tokens[at + 1]?.value ?? ''); return String(tokens[i - 2]?.value ?? ''); };
/** `name="Firing" price="from $45"`: the thing beside its price. */
const labelled = (element, things) => { const [value] = texts(element); return value && things.some(thing => thing.toLowerCase() === value.trim().toLowerCase()) ? value : null; };
/** Markdown a line at a time. Lists of data have no words around them to go by, so nothing in one is certain. */
function lines(file, text, site, theirs, unread = false) {
  const out = [], md = /\.mdx?$/.test(file), prose = md || unread; let at = 0;
  for (const line of text.split('\n')) {
    const words = plain(line), quotes = prose ? marked(words) : [], quotedLine = theirs || (prose ? /^\s*>/.test(line) : SOMEBODY.test(/^\s*["']?([\w-]+)["']?\s*:/.exec(line)?.[1] || ''));
    out.push({ start: at, text: line, words, said: known(words, site), quoted: (from, to) => quotedLine || quotes.some(([a, z]) => a < to && z > from), stands: md ? { just: null, clear: false, cue: false } : null }); at += line.length + 1;
  }
  return out;
}

/** Words that name nobody but the business: its own facts, its hours, and the plain labels a page puts over them. */
function nobodyElse(said, things = []) {
  const facts = wordsIn(said).filter(word => /^\u0004+$/.test(word)); if (!/[^\s\u0000]/.test(said)) return false;
  return only(without(said, things), HOUR_WORDS, PLACE_WORDS, ...(facts.length ? [REACH, new Set(facts)] : []));
}
/** '— Ana, Newtown' after some words says who said them. */
const SIGNED = /^\s*(?:[—–]|--?\s)\s*\p{Lu}/u, CUE = /\b(?:open(?:s|ing)?|clos(?:es?|ing)|shuts?|hours|here)\b/i, SUBJECT = /\b(?:we|we['’]re|us|our)\b|\u0006/i;
/** The sentence a place is in: [from, to). What follows ", so" is only what comes of it: 'We're open until 5pm, so you can ride it home.' */
export function sentence(said, at) {
  let from = 0; for (const stop of said.matchAll(/[.!?;|•\n](?=\s|$)|,(?=\s+so\s)/g)) { if (stop.index >= at) return [from, stop.index]; from = stop.index + 1; } return [from, said.length];
}
/** Can this sentence only be about the business? Every word in it is one we know, it isn't a quote or somebody's signed words, and it says whose it is or stands where nobody else is named. */
function about(passage, [from, to], known, cue) {
  const said = passage.said.slice(from, to), { stands } = passage, lead = passage.said.slice(0, from).replace(/[.!?;|•]/g, ' '); if (!stands || passage.quoted(from, to) || !known(said) || SIGNED.test(passage.words.slice(to).replace(/^[.!?\s]+/, ''))) return false;
  if (SUBJECT.test(said)) return (!cue || CUE.test(said)) && !/:\s*$/.test(passage.said.slice(0, from));
  return stands.clear && (!lead.trim() || known(lead) || nobodyElse(lead)) && (!cue || stands.cue || CUE.test(said) || CUE.test(lead));
}
/** Can the hours in this sentence only be the business's own? */
export const ownHours = (passage, range) => about(passage, range, said => only(said, HOUR_WORDS), true);
export const thingOf = line => { const [amount] = new RegExp(MONEY).exec(line) || [], thing = amount && line.slice(0, line.indexOf(amount)).replace(/\b(?:from|starts?(?: at)?|is|at|for|only)\s*$/i, '').replace(/[\s:,–-]+$/, '').trim(); return thing && thing.length > 2 ? thing : null; };
const without = (said, things) => [...things].sort((a, b) => b.length - a.length).reduce((rest, thing) => rest.replace(new RegExp(`(?<![\\w-])${quote(thing)}(?![\\w-])`, 'gi'), match => PRICE.repeat(match.length)), said);
/** Which of the business's own things this amount is the price of, or null when it could be anybody's. */
export function ownPrice(passage, at, things) {
  const [from, to] = sentence(passage.said, at), said = passage.said.slice(from, to), { stands } = passage; if (!about(passage, [from, to], text => only(without(text, things), PRICE_WORDS), false)) return null;
  const near = said.slice(0, at - from), find = text => things.filter(thing => new RegExp(`(?<![\\w-])${quote(thing)}\\W*(?:\\b(?:is|are|for|from|at|starts?|starting|costs?|only|just|price)\\b\\W*)*$`, 'i').test(text)).sort((a, b) => b.length - a.length)[0] || null;
  return find(near) || (!near.replace(/\b(?:from|only|just)\b|[\s\u0000]/gi, '') && stands.just ? find(stands.just) : null);
}
/** Words with nothing around them, taken as standing under the business's own hours. */
export function alone(text) { const words = plain(text), quotes = marked(words); return { start: 0, text, words, said: known(words, { business: {} }), quoted: (from, to) => quotes.some(([a, z]) => a < to && z > from), stands: { just: null, clear: true, cue: true } }; }
/** Is this stretch of a file inside somebody's quote? */
export function quotedIn(file, text, site) { const all = passages(file, text, site); return (from, to) => all.some(one => one.start <= from && one.start + one.text.length >= to && one.quoted(from - one.start, to - one.start)); }
