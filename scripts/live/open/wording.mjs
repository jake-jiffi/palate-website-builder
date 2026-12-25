// Facts typed into a page by hand. A page that types the closing time keeps saying it after the record
// changes, so each copy is found and, where the page would read exactly the same, made to read the record.
import fs from 'node:fs';
import path from 'node:path';
import { listFiles, readState } from '../project.mjs';
import { readSource, lineAt } from '../drift/parse.mjs';
import { DAYS, week, daysIn, clock, dialled, opens, closes } from './hours.mjs';

const RECORD = 'src/site.ts', WORDING = 'src/launch/facts.ts', OURS = /import\s*\{\s*(?:[^}]*,\s*)?facts\s*(?:,[^}]*)?\}\s*from\s*['"][^'"]*launch\/facts/;
const quote = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const DAY = '(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?s?', SPAN = `(?:${DAY}(?:\\s*(?:to|through|-|–|&|and|,)\\s*${DAY})*|weekdays?|week\\s?days?|every day|daily|7 days|weekends?)`;
/** A time as people write it: 5pm, 5.00 pm, 17:00, midday. */
export const TIME = '(?<![\\d$£€.:])(?:(?:1[0-2]|0?[1-9])(?:[:.][0-5]\\d)?\\s?(?:am|pm|a\\.m\\.|p\\.m\\.)|(?:[01]\\d|2[0-4]):[0-5]\\d|midday|noon|midnight)(?![\\w])';
export function minutesOf(text) {
  if (/^(?:midday|noon)$/i.test(text)) return 720; if (/^midnight$/i.test(text)) return 1440;
  const [, hour, minute = '0', half] = /^(\d{1,2})(?:[:.](\d\d))?\s?([ap])?/i.exec(text);
  return (half ? (Number(hour) % 12) + (/p/i.test(half) ? 12 : 0) : Number(hour)) * 60 + Number(minute);
}
/** The same time in the shape it was written in: '5:00 pm' stays that way. */
export function inShape(minutes, like) {
  if (/^\d\d:\d\d$/.test(like)) return `${String(Math.floor((minutes % 1440) / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  const plain = clock(minutes), found = /^(\d+)(?::(\d\d))?(am|pm)$/.exec(plain), shape = /^\d+([:.]\d\d)?(\s?)([ap])(\.?m\.?)/i.exec(like);
  if (!found || !shape) return plain;
  const [, hour, minute, half] = found, dot = like.includes('.') && /\d\.\d/.test(like) ? '.' : ':', dotted = /\./.test(shape[4]);
  const ending = dotted ? `${half[0]}.m.` : half;
  return `${hour}${minute || shape[1] ? `${dot}${minute || '00'}` : ''}${shape[2]}${/[AP]/.test(shape[3]) ? ending.toUpperCase() : ending}`;
}
/** The days named in words like 'Mon-Fri', 'weekdays' or 'Saturday'. */
export function daysSaid(text) {
  const plain = text.toLowerCase();
  if (/every day|daily|7 days/.test(plain)) return [...DAYS]; if (/week\s?day/.test(plain)) return DAYS.slice(0, 5); if (/weekend/.test(plain)) return DAYS.slice(5);
  const code = word => DAYS[['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'].indexOf(word.slice(0, 2))];
  const parts = [...plain.matchAll(new RegExp(`(${DAY})(\\s*(?:to|through|-|–)\\s*)?`, 'g'))], out = [];
  for (let i = 0; i < parts.length; i++) if (parts[i][2] && parts[i + 1]) { out.push(...daysIn(`${code(parts[i][1])}-${code(parts[i + 1][1])}`)); i++; } else out.push(code(parts[i][1]));
  return out;
}

const CLOSING = /\b(?:until|til+|before|after|by|clos(?:e|es|ed|ing)(?: at)?|finish(?:es)?(?: at)?|knock off at|to)\s*:?\s*$|[-–]\s*$/i, OPENING = new RegExp(`\\b(?:from|open(?:s|ing|ed)?(?: at)?|start(?:s)?(?: at)?|before|between)\\s*:?\\s*$|${SPAN}\\s*[,:]?\\s*$`, 'i'), THEN = /^\s*(?:to|until|til+|-|–|and)\s/i;
/**
 * Each time in this text that is one of the opening or closing times, said as one. `days` are the ones
 * it's said about, and every one of them keeps that time. Anything else is `sure: false`.
 */
export function timesIn(text, hours) {
  const all = week(hours), out = [];
  for (const match of text.matchAll(new RegExp(TIME, 'gi'))) {
    const at = minutesOf(match[0]), before = text.slice(Math.max(0, match.index - 70), match.index).replace(/<[^>]*>|\{' '\}/g, ' ').split(/[.;|•\n]\s/).at(-1), after = text.slice(match.index + match[0].length, match.index + match[0].length + 40).replace(/<[^>]*>/g, ' ');
    const keeps = end => DAYS.filter(day => all[day].length && all[day][end ? all[day].length - 1 : 0][end] % 1440 === at % 1440);
    const said = CLOSING.test(before) && keeps(1).length ? 1 : (OPENING.test(before) || THEN.test(after) || /^\s*[-–]/.test(after)) && keeps(0).length ? 0 : null;
    if (said === null) { if (keeps(0).length || keeps(1).length) out.push({ index: match.index, text: match[0], sure: false }); continue; }
    const named = [...before.matchAll(new RegExp(SPAN, 'gi'))].at(-1), days = named ? daysSaid(named[0]).filter(day => all[day].length) : keeps(said);
    out.push({ index: match.index, text: match[0], end: said, days, sure: days.length > 0 && days.every(day => keeps(said).includes(day)) });
  }
  return out;
}
/** Whole lines of hours that don't match the record: 'Monday to Friday 9am to 5pm' when Friday closes at 3. */
export function otherHours(text, hours) {
  if (!hours.length || !week) return []; let all; try { all = week(hours); } catch { return []; }
  return [...new Set([...text.matchAll(new RegExp(`(${SPAN})[\\s,:]*(?:from\\s+)?(${TIME})\\s*(?:to|until|till|-|–)\\s*(${TIME})(?!\\s*\\()`, 'gi'))].filter(([, days, opens, closes]) => daysSaid(days).some(day => !all[day].some(([from, to]) => from % 1440 === minutesOf(opens) % 1440 && to % 1440 === minutesOf(closes) % 1440))).map(([line]) => line.replace(/\s+/g, ' ').trim()))];
}
/** 'Mo-Fr' for a run, 'Mo,We' otherwise. */
export function shortDays(days) {
  const at = DAYS.map((day, index) => (days.includes(day) ? index : -1)).filter(index => index >= 0);
  return at.length > 2 && at.at(-1) - at[0] === at.length - 1 ? `${DAYS[at[0]]}-${DAYS[at.at(-1)]}` : at.map(index => DAYS[index]).join(',');
}

/** What the record says, and the words for reading it. Longest first, so an address goes before the street in it. */
function known({ business }) {
  const { street, suburb, state, postcode } = business.address || {}, address = [street, [suburb, state, postcode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return [street && [address, 'facts.address'], business.telephone && [business.telephone, 'facts.phone.text'], business.email && [business.email, 'facts.email']].filter(Boolean);
}
/** A price somebody typed, beside the words for the thing it's the price of. */
function pricesIn(text, prices) {
  const out = [];
  for (const line of prices) {
    const [amount] = /[$£€]\s?\d[\d,.]*(?<=\d)/.exec(line) || [], thing = amount && line.slice(0, line.indexOf(amount)).replace(/\b(?:from|starts?(?: at)?|is|at|for|only)\s*$/i, '').replace(/[\s:,–-]+$/, '').trim();
    if (!thing || thing.length < 3 || prices.filter(other => other.toLowerCase().startsWith(thing.toLowerCase())).length > 1) continue;
    for (const match of text.matchAll(new RegExp(`${quote(amount)}(?![\\d,]*\\d|\\.\\d)`, 'g'))) {
      // The thing comes just before its price, with no other price or full stop between them.
      const before = text.slice(Math.max(0, match.index - 140), match.index).replace(/facts\.price\([^)]*\)/g, '$0'), at = before.toLowerCase().lastIndexOf(thing.toLowerCase());
      if (at >= 0 && !/[$£€]\s?\d|\.\s/.test(before.slice(at))) out.push({ index: match.index, text: amount, read: `facts.price('${thing.replace(/'/g, "\\'")}')` });
    }
  }
  return out;
}

/** Where an offset sits: in a string, in an attribute, in the words of the page, or somewhere to leave alone. */
function placeOf(doc, text, start, end) {
  const holds = item => item.start <= start && item.end >= end;
  if (doc.elements.some(item => ['script', 'style'].includes(item.name) && item.raw && item.raw.start <= start && item.raw.start + item.raw.text.length >= end)) return null;
  const tag = doc.elements.find(item => item.start <= start && item.openEnd >= end), attr = tag?.attributes.find(holds);
  const token = [...(attr?.tokens || []), ...doc.code].filter(item => ['string', 'template'].includes(item.type) && holds(item)).sort((a, b) => (a.end - a.start) - (b.end - b.start))[0];
  if (token) return { kind: text[token.start] === '`' ? 'template' : 'string', token };
  if (tag) return attr?.kind === 'text' && !attr.bare && !/[&`]|\$\{/.test(attr.value) ? { kind: 'attribute', attr } : null;
  if (doc.frontmatter && start < doc.frontmatter.end) return null; // a comment, or code
  const opened = Math.max(text.lastIndexOf('<!--', start), text.lastIndexOf('/*', start)), closed = Math.max(text.lastIndexOf('-->', start), text.lastIndexOf('*/', start));
  return opened > closed ? null : { kind: 'words' };
}
/** Puts the record's wording in place of what was typed, one string or attribute at a time. */
function rewrite(file, text, doc, found) {
  const edits = [], whole = new Map(), left = [], done = [];
  for (const item of found) {
    const place = placeOf(doc, text, item.start, item.end);
    if (!place) { left.push(item); continue; }
    done.push(item);
    if (place.kind === 'words') edits.push({ start: item.start, end: item.end, text: `{${item.read}}` });
    else if (place.kind === 'template') edits.push({ start: item.start, end: item.end, text: `\${${item.read}}` });
    else { const key = place.token || place.attr; whole.set(key, { place, items: [...(whole.get(key)?.items || []), item] }); }
  }
  for (const [key, { place, items }] of whole) {
    const [from, to] = place.kind === 'string' ? [key.start + 1, key.end - 1] : [key.valueStart, key.end - 1];
    let body = '', at = from; const raw = piece => (place.kind === 'string' ? piece.replace(/`|\$\{/g, '\\$&') : piece.replace(/\\/g, '\\\\'));
    for (const item of items.sort((a, b) => a.start - b.start)) { body += `${raw(text.slice(at, item.start))}\${${item.read}}`; at = item.end; } body += raw(text.slice(at, to));
    const only = items.length === 1 && items[0].start === from && items[0].end === to ? items[0].read : null;
    if (place.kind === 'string') edits.push({ start: key.start, end: key.end, text: only || `\`${body}\`` }); else edits.push({ start: key.valueStart - 1, end: key.end, text: `{${only || `\`${body}\``}}` });
  }
  let next = text; for (const edit of edits.sort((a, b) => b.start - a.start)) next = next.slice(0, edit.start) + edit.text + next.slice(edit.end);
  if (edits.length && !OURS.test(text)) {
    const from = path.posix.relative(path.posix.dirname(file), WORDING).replace(/\.ts$/, ''), line = `import { facts } from '${from.startsWith('.') ? from : `./${from}`}';\n`;
    next = !file.endsWith('.astro') ? line + next : /^\s*(?:<!--[\s\S]*?-->\s*)*---[^\S\n]*\r?\n/.test(next) ? next.replace(/^(\s*(?:<!--[\s\S]*?-->\s*)*---[^\S\n]*\r?\n)/, `$1${line}`) : `---\n${line}---\n${next}`;
  }
  return { text: next, done, left };
}

export const pageFiles = project => {
  const chosen = readState(project).selection?.optionId;
  return listFiles(path.join(project, 'src'), 'src').filter(file => /\.(?:astro|[cm]?[jt]sx?|mdx?|json|ya?ml)$/.test(file) && !/\.d\.ts$/.test(file) && file !== RECORD && !/^src\/(?:launch|motion|style-guide)\//.test(file) && !(file.startsWith('src/directions/') && !file.startsWith(`src/directions/${chosen}/`)));
};
/** Every recorded fact typed by hand: `{ file, line, start, end, text, read }`, and `read` is how the page can say it instead. */
export function typed(project, site) {
  const out = [], { business } = site, hours = business.hours || [], facts = known(site), can = fs.existsSync(path.join(project, WORDING));
  for (const file of pageFiles(project)) {
    const text = fs.readFileSync(path.join(project, file), 'utf8'), found = [], add = (start, item) => { if (!found.some(one => one.start < start + item.text.length && one.end > start)) found.push({ file, line: lineAt(text, start), start, end: start + item.text.length, ...item }); };
    for (const [value, read] of facts) for (const match of text.matchAll(new RegExp(`(?<![\\w@.+-])${quote(value)}(?![\\w@])`, 'g'))) add(match.index, { text: value, read });
    if (business.telephone) { const href = `tel:${dialled(business.telephone, business.address)}`; for (const match of text.matchAll(/tel:\+?[\d\s().-]{6,}\d/g)) if (match[0] === href) add(match.index, { text: href, read: 'facts.phone.href' }); }
    for (const item of pricesIn(text, business.prices || [])) add(item.index, { text: item.text, read: item.read });
    if (hours.length) for (const item of timesIn(text, hours)) {
      if (!item.sure) { add(item.index, { text: item.text, read: null, time: true }); continue; }
      const same = shortDays(item.days), how = item.end ? closes : opens;
      add(item.index, { text: item.text, end_: item.end, days: item.days, time: true, read: how(hours, same) === item.text ? `facts.hours.${item.end ? 'closes' : 'opens'}('${same}')` : null });
    }
    out.push(...found.map(item => (can && /\.(?:astro|[jt]sx?|mjs)$/.test(file) ? item : { ...item, read: null })));
  }
  return out;
}
/** Makes pages read the record wherever they'd say exactly the same. Returns what was swapped, and what's still typed. */
export function swapTyped(project, site) {
  const all = typed(project, site), swapped = [];
  for (const file of new Set(all.filter(item => item.read).map(item => item.file))) {
    const text = fs.readFileSync(path.join(project, file), 'utf8'); let doc; try { doc = readSource(file, text); } catch { continue; }
    // `facts` may already mean something else on this page. Then it's left for whoever wrote it.
    if (doc.code.some(token => token.type === 'name' && token.value === 'facts') && !OURS.test(text)) continue;
    const result = rewrite(file, text, doc, all.filter(item => item.file === file && item.read));
    try { readSource(file, result.text); } catch { continue; } // never leave a page that can't be read
    if (result.done.length) { fs.writeFileSync(path.join(project, file), result.text); swapped.push(...result.done); }
  }
  return { swapped: swapped.map(({ file, line, text, read }) => ({ file, line, text, read })), left: typed(project, site) };
}
/** The same for a command that isn't about facts: quiet, and never the reason it fails. */
export async function swapFacts(project) { try { const { readRecord } = await import('./record.mjs'); return swapTyped(project, await readRecord(project)).swapped; } catch { return []; } }
