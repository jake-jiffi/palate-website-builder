// Times, days and prices as people type them, and how to put a new one, or the record's own, in their place.
import path from 'node:path';
import { readSource } from '../drift/parse.mjs';
import { DAYS, week, daysIn, clock } from './hours.mjs';
import { DAYNAME as DAY, SPAN, TIME } from './passages.mjs';

const WORDING = 'src/launch/facts.ts', OURS = /import\s*\{\s*(?:[^}]*,\s*)?facts\s*(?:,[^}]*)?\}\s*from\s*['"][^'"]*launch\/facts/;
export function minutesOf(text) {
  if (/^(?:midday|noon)$/i.test(text)) return 720; if (/^midnight$/i.test(text)) return 1440;
  const [, hour, minute = '0', half] = /^(\d{1,2})(?:[:.](\d\d))?\s?([ap])?/i.exec(text);
  return (half ? (Number(hour) % 12) + (/p/i.test(half) ? 12 : 0) : Number(hour)) * 60 + Number(minute);
}
/** The same time in the shape it was written in: '5:00 pm' stays that way, and so does the 5 in '9-5'. */
export function inShape(minutes, like) {
  if (/^\d{1,2}(?:[:.]\d\d)?$/.test(like) && !/^\d\d:\d\d$/.test(like)) { const hour = Math.floor((minutes % 1440) / 60), rest = minutes % 60; return `${Number(like.split(/[:.]/)[0]) > 12 ? hour : hour % 12 || 12}${rest || /\D/.test(like) ? `${like.includes('.') ? '.' : ':'}${String(rest).padStart(2, '0')}` : ''}`; }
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


/** '9-5', '9.30 to 5' and 'until 5': hours with an am or a pm left out. `could` is each time it might be. */
const HALF = "\\s?(?:am|pm|a\\.m\\.|p\\.m\\.|o['’]clock)", NUMBER = '(?<![\\d$£€.:/-])(?:2[0-4]|1\\d|0?[1-9])(?:[:.][0-5]\\d)?', END = '(?![\\w%:]|[./-]\\d)';
const LOOSE = new RegExp(`(${NUMBER})(${HALF})?\\s*(?:to|until|till?|[-–—])\\s*((?:2[0-4]|1\\d|0?[1-9])(?:[:.][0-5]\\d)?)(${HALF})?${END}`, 'gi'), ALONE = new RegExp(`(?<=\\b(?:open|opens|clos\\w+|shuts?)\\b[^.;!?]{0,24}\\b(?:until|till?|at|by|from)\\s)(${NUMBER})(\\s?o['’]clock)?${END}`, 'gi');
const either = text => { const [hour, minute = 0] = text.split(/[:.]/).map(Number); return hour > 12 ? [hour * 60 + minute] : [(hour % 12) * 60 + minute, (hour % 12) * 60 + minute + 720]; };
/** Every time in some words: { index, text, could }. */
export function timesIn(words) {
  const out = [...words.matchAll(new RegExp(TIME, 'gi'))].map(match => ({ index: match.index, text: match[0], could: [minutesOf(match[0]) % 1440] })), add = (index, text, half) => { if ((!half || /clock/i.test(half)) && !out.some(one => one.index === index)) out.push({ index, text, could: either(text).map(at => at % 1440) }); };
  for (const match of words.matchAll(LOOSE)) { const [whole, a, x, b, y] = match, lead = words.slice(Math.max(0, match.index - 60), match.index); if ((x && y) || !new RegExp(`(?:${SPAN}|\\bopen\\w*|\\bhours|\\d)[^.;!?]*$`, 'i').test(lead)) continue; add(match.index, a, x); add(match.index + whole.length - (y || '').length - b.length, b, y); }
  for (const match of words.matchAll(ALONE)) add(match.index, match[1], match[2]);
  return out.sort((a, b) => a.index - b.index);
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
/**
 * Puts new words where the old ones were. An item with `read` is tied to the record from then on; one without is
 * only retyped. `{ text, moved }`, and `moved(at)` says where an untouched place is now.
 */
export function replaceIn(file, text, items, tie = true) {
  let doc = null; try { doc = readSource(file, text); } catch { /* retyped, then */ }
  // `facts` may already mean something else on this page. Then it's only retyped.
  const can = tie && doc && /\.(?:astro|[jt]sx?|mjs)$/.test(file) && !(doc.code.some(token => token.type === 'name' && token.value === 'facts') && !OURS.test(text)), edits = [], whole = new Map(); let tied = 0;
  for (const item of items) {
    const place = can && item.read ? placeOf(doc, text, item.start, item.end) : null, key = place && (place.token || place.attr);
    if (place?.kind === 'words') { edits.push({ ...item, text: `{${item.read}}` }); tied++; } else if (place?.kind === 'template') { edits.push({ ...item, text: `\${${item.read}}` }); tied++; }
    else if (key) { whole.set(key, [...(whole.get(key) || []), item]); tied++; } else { const mark = text.slice(0, item.start).match(/=(['"])[^'"]*$|[\s([{,:=](['"])[^'"\n]*$/), by = mark?.[1] || mark?.[2]; edits.push({ ...item, text: by && item.next.includes(by) ? item.next.replaceAll(by, mark[1] ? (by === '"' ? '&quot;' : '&#39;') : `\\${by}`) : item.next }); }
  }
  for (const [key, list] of whole) {
    const string = key.type !== undefined, [from, to] = string ? [key.start + 1, key.end - 1] : [key.valueStart, key.end - 1], raw = piece => (string ? piece.replace(/`|\$\{/g, '\\$&') : piece.replace(/\\/g, '\\\\')); let body = '', at = from;
    for (const item of list.sort((a, b) => a.start - b.start)) { body += `${raw(text.slice(at, item.start))}\${${item.read}}`; at = item.end; } body += raw(text.slice(at, to));
    const only = list.length === 1 && list[0].start === from && list[0].end === to ? list[0].read : `\`${body}\``; edits.push(string ? { start: key.start, end: key.end, text: only } : { start: key.valueStart - 1, end: key.end, text: `{${only}}` });
  }
  let next = text; for (const edit of edits.sort((a, b) => b.start - a.start)) next = next.slice(0, edit.start) + edit.text + next.slice(edit.end);
  if (tied && !OURS.test(text)) {
    const from = path.posix.relative(path.posix.dirname(file), WORDING).replace(/\.ts$/, ''), line = `import { facts } from '${from.startsWith('.') ? from : `./${from}`}';\n`;
    next = !file.endsWith('.astro') ? line + next : /^\s*(?:<!--[\s\S]*?-->\s*)*---[^\S\n]*\r?\n/.test(next) ? next.replace(/^(\s*(?:<!--[\s\S]*?-->\s*)*---[^\S\n]*\r?\n)/, `$1${line}`) : `---\n${line}---\n${next}`;
  }
  if (tied) try { readSource(file, next); } catch { return replaceIn(file, text, items, false); } // never leave a page that can't be read
  // Where a place that wasn't changed has ended up.
  const shift = next.length - edits.reduce((size, edit) => size + edit.text.length - (edit.end - edit.start), text.length);
  return { text: next, moved: at => at + shift + edits.filter(edit => edit.end <= at).reduce((by, edit) => by + edit.text.length - (edit.end - edit.start), 0) };
}
