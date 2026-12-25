// Facts typed into a page by hand. A page that types the closing time keeps saying it after the record
// changes, so each copy is found. Where it can only be the business's own (whose.mjs), and the page would read
// exactly the same, it's made to read the record.
import fs from 'node:fs';
import path from 'node:path';
import { listFiles, readState } from '../project.mjs';
import { readSource, lineAt } from '../drift/parse.mjs';
import { DAYS, week, daysIn, clock, dialled, opens, closes } from './hours.mjs';
import { DAYNAME as DAY, MONEY, SPAN, TIME, alone, ownHours, ownPrice, passages, quotedIn, sentence, thingOf } from './whose.mjs';

export { TIME };

const RECORD = 'src/site.ts', WORDING = 'src/launch/facts.ts', OURS = /import\s*\{\s*(?:[^}]*,\s*)?facts\s*(?:,[^}]*)?\}\s*from\s*['"][^'"]*launch\/facts/;
const quote = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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

const CLOSING = new RegExp(`\\b(?:to|until|till?|(?:clos|shut)\\w*(?: at)?|between\\s+${TIME}\\s+and)\\s*:?\\s*$|[-–—]\\s*$`, 'i'), OPENING = /\b(?:from|open(?:s|ing)?(?: at)?)\s*:?\s*$/i, THEN = new RegExp(`^\\s*(?:to|until|till?|[-–—])\\s*${TIME}`, 'i'), BETWEEN = /\bbetween\s*$/i;
/** '9-5', '9.30 to 5' and 'until 5': hours with an am or a pm left out, which only a person can be sure of. */
const HALF = "\\s?(?:am|pm|a\\.m\\.|p\\.m\\.|o['’]clock)", NUMBER = '(?<![\\d$£€.:/-])(?:2[0-4]|1\\d|0?[1-9])(?:[:.][0-5]\\d)?', END = '(?![\\w%:]|[./-]\\d)';
const LOOSE = new RegExp(`(${NUMBER})(${HALF})?\\s*(?:to|until|till?|[-–—])\\s*((?:2[0-4]|1\\d|0?[1-9])(?:[:.][0-5]\\d)?)(${HALF})?${END}`, 'gi'), ALONE = new RegExp(`(?<=\\b(?:open|opens|clos\\w+|shuts?)\\b[^.;!?]{0,24}\\b(?:until|till?|at|by|from)\\s)(${NUMBER})(\\s?o['’]clock)?${END}`, 'gi');
const either = text => { const [hour, minute = 0] = text.split(/[:.]/).map(Number); return hour > 12 ? [hour * 60 + minute] : [(hour % 12) * 60 + minute, (hour % 12) * 60 + minute + 720]; };
function loose(text) {
  const out = [], add = (index, said, half) => { if (!half || /clock/i.test(half)) out.push({ index, text: said, could: either(said), sure: false }); };
  for (const match of text.matchAll(LOOSE)) { const [whole, a, x, b, y] = match, lead = text.slice(Math.max(0, match.index - 60), match.index); if ((x && y) || !new RegExp(`(?:${SPAN}|\\bopen\\w*|\\bhours|\\d)[^.;!?]*$`, 'i').test(lead)) continue; add(match.index, a, x); add(match.index + whole.length - (y || '').length - b.length, b, y); }
  for (const match of text.matchAll(ALONE)) if (!out.some(item => item.index === match.index)) add(match.index, match[1], match[2]);
  return out;
}
/**
 * Each time in a passage that is one of the opening or closing times. `days` are the ones it's said about, and
 * every one of them keeps that time. It's `sure` only when the sentence can't be about anybody but the business.
 */
export function timesIn(given, hours) {
  const passage = typeof given === 'string' ? alone(given) : given, all = week(hours), out = [], plain = passage.words, times = [...plain.matchAll(new RegExp(TIME, 'gi'))].map(match => ({ index: match.index, text: match[0], at: minutesOf(match[0]) }));
  const keeps = (at, end) => DAYS.filter(day => all[day].length && all[day][end ? all[day].length - 1 : 0][end] % 1440 === at % 1440);
  for (const time of times) {
    const [from, to] = sentence(passage.said, time.index), before = plain.slice(from, time.index), after = plain.slice(time.index + time.text.length, to), days = [...plain.slice(from, to).matchAll(new RegExp(SPAN, 'gi'))].map(match => ({ at: from + match.index, days: daysSaid(match[0]) })), inside = times.filter(one => one.index >= from && one.index < to);
    const end = CLOSING.test(before) ? 1 : OPENING.test(before) || THEN.test(after) || (BETWEEN.test(before) && /^\s*and\s/i.test(after)) ? 0 : null, item = { index: time.index, text: time.text };
    if (!keeps(time.at, 0).length && !keeps(time.at, 1).length) continue;
    // Days are said before their times or after them. A sentence that does both can't be read for certain.
    const first = days.length && days[0].at < inside[0].index, mixed = first && days.at(-1).at > inside.at(-1).index, named = !days.length ? passage.stands?.just && new RegExp(`^\\W*${SPAN}\\W*$`, 'i').test(passage.stands.just) ? { days: daysSaid(passage.stands.just) } : null : first ? days.filter(one => one.at < time.index).at(-1) : days.find(one => one.at > time.index);
    const on = named?.days ?? (days.length ? [] : keeps(time.at, end ?? 0)), sure = end !== null && !mixed && on.length > 0 && on.every(day => keeps(time.at, end).includes(day)) && ownHours(passage, [from, to]);
    out.push(sure ? { ...item, end, days: on, sure } : { ...item, could: [time.at], sure });
  }
  return [...out, ...loose(plain).filter(item => item.could.some(at => keeps(at, 0).length || keeps(at, 1).length))].sort((a, b) => a.index - b.index);
}
/** Whole lines of hours that don't match the record: 'Monday to Friday 9am to 5pm' when Friday closes at 3, or 'Tue-Fri 9-5'. */
export function otherHours(text, hours) {
  if (!hours.length || !week) return []; let all; try { all = week(hours); } catch { return []; }
  const found = [...text.matchAll(new RegExp(`(${SPAN})[\\s,:]*(?:from\\s+)?(${TIME})\\s*(?:to|until|till|-|–)\\s*(${TIME})(?!\\s*\\()`, 'gi'))].map(match => [match.index, match[0], match[1], [minutesOf(match[2])], [minutesOf(match[3])]]);
  const mine = (said, half) => (half && !/clock/i.test(half) ? [minutesOf(said + half.trim())] : either(said));
  for (const match of text.matchAll(new RegExp(`(${SPAN})[\\s,:]*(?:from\\s+)?${LOOSE.source}(?!\\s*(?:\\(|(?!to\\b|and\\b|or\\b|${SPAN}|closed|open|by\\b)[a-z]))`, 'gi'))) if (!(match[3] && match[5])) found.push([match.index, match[0], match[1], mine(match[2], match[3]), mine(match[4], match[5])]);
  return [...new Set(found.sort((a, b) => a[0] - b[0]).filter(([, , days, opens, closes]) => daysSaid(days).some(day => !all[day].some(([from, to]) => opens.some(at => at % 1440 === from % 1440) && closes.some(at => at % 1440 === to % 1440)))).map(([, line]) => line.replace(/\s+/g, ' ').trim()))];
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
/** Each recorded price typed out. `thing` is what it's the price of, or null when it could be another's. */
export function pricesIn(passage, prices) {
  const things = prices.map(thingOf).filter(Boolean), clear = things.filter(thing => things.filter(other => other.toLowerCase().startsWith(thing.toLowerCase())).length === 1), out = [];
  for (const match of passage.text.matchAll(new RegExp(MONEY, 'g'))) {
    const same = prices.filter(line => new RegExp(MONEY).exec(line)?.[0] === match[0]); if (!same.length) continue;
    const thing = ownPrice(passage, match.index, things); out.push({ index: match.index, text: match[0], thing: thing && clear.includes(thing) && same.some(line => thingOf(line) === thing) ? thing : null });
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
    const quoted = quotedIn(file, text, site);
    for (const [value, read] of facts) for (const match of text.matchAll(new RegExp(`(?<![\\w@.+-])${quote(value)}(?![\\w@])`, 'g'))) add(match.index, { text: value, read: quoted(match.index, match.index + value.length) ? null : read });
    if (business.telephone) { const href = `tel:${dialled(business.telephone, business.address)}`; for (const match of text.matchAll(/tel:\+?[\d\s().-]{6,}\d/g)) if (match[0] === href) add(match.index, { text: href, read: 'facts.phone.href' }); }
    for (const passage of passages(file, text, site)) {
      for (const item of pricesIn(passage, business.prices || [])) add(passage.start + item.index, { text: item.text, read: item.thing && `facts.price('${item.thing.replace(/'/g, "\\'")}')` });
      if (hours.length) for (const item of timesIn(passage, hours)) {
        if (!item.sure) { add(passage.start + item.index, { text: item.text, read: null, time: true }); continue; }
        const same = shortDays(item.days), how = item.end ? closes : opens;
        add(passage.start + item.index, { text: item.text, days: item.days, time: true, read: how(hours, same) === item.text ? `facts.hours.${item.end ? 'closes' : 'opens'}('${same}')` : null });
      }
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
