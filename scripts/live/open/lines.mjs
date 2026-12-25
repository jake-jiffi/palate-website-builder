// Lines somebody typed that say a fact which has since changed. Palate never changes one on its own: "We're open
// until 5pm" can be a second shop, the bakery's answer in an interview, or the owner's. So the owner is asked,
// with every line in front of them. What they say is kept: a yes ties the line to the record, a no is remembered,
// and a question nobody has answered stays open. It's worked out afresh each time from what the facts used to be.
import fs from 'node:fs';
import path from 'node:path';
import { atomicJson, confined, fail, listFiles, readState, sha256 } from '../project.mjs';
import { lineAt } from '../drift/parse.mjs';
import { isPage, partName, routeOf, words as spoken } from '../drift/source.mjs';
import { DAYS, week, dialled, opens, closes } from './hours.mjs';
import { MONEY, SPAN, TIME, passages, sentence } from './passages.mjs';
import { RECORD, readRecord } from './record.mjs';
import { daysSaid, inShape, replaceIn, shortDays, timesIn } from './wording.mjs';
import { around, namer, tell } from './shown.mjs';

export const LEDGER = '.palate/facts.json';
const quote = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), one = (count, single, many) => (count === 1 ? single : many);
export const readLedger = project => { let kept = {}; try { kept = JSON.parse(fs.readFileSync(path.join(project, LEDGER), 'utf8')); } catch { /* nothing has changed yet */ } return { was: [], leave: [], yours: [], ...kept }; };
const saveLedger = (project, kept) => { fs.mkdirSync(confined(project, '.palate'), { recursive: true }); atomicJson(confined(project, LEDGER), { ...kept, was: kept.was.slice(-60) }); };
/** Keeps what a fact used to be: { hours }, { price, was } or { from, to }. */
export function note(project, entry) { const kept = readLedger(project); saveLedger(project, { ...kept, was: [...kept.was.filter(old => !(entry.from && (old.from === entry.to || old.from === entry.from))).map(old => (entry.from && old.to === entry.from ? { ...old, to: entry.to } : old)), entry] }); }

export const thingOf = line => { const [amount] = new RegExp(MONEY).exec(line) || [], thing = amount && line.slice(0, line.indexOf(amount)).replace(/\b(?:from|starts?(?: at)?|is|at|for|only)\s*$/i, '').replace(/[\s:,–-]+$/, '').trim(); return thing && thing.length > 2 ? thing : null; };
export const amountOf = line => new RegExp(MONEY).exec(line || '')?.[0] || null;
const digits = text => { const plain = text.replace(/\D/g, ''); return /^\s*\+/.test(text) ? { country: plain.slice(0, 2), rest: plain.slice(2) } : { country: '61', rest: plain.replace(/^0/, '') }; };
export const isPhone = text => /^[\s+()\d.-]+$/.test(text) && text.replace(/\D/g, '').length >= 8;
/** However a phone number is written: as people read it, or in the link that dials it. Anything else goes by its words. */
export function patternOf(from) {
  const old = digits(from); return isPhone(from) ? new RegExp(`(?<![\\d+])\\(?(?:\\+?${old.country}[\\s().-]*0?|0)?[\\s().-]*?${[...old.rest].join('[\\s().-]*')}(?!\\d)`, 'g') : new RegExp(`(?<![\\w@.$-])(?:${quote(from)}|${quote(from.replace(/&/g, '&amp;'))})(?![\\w@]|[\\d,]*\\d|\\.\\d)`, 'g');
}
/** Each place a value is written, and the new one in the same shape: { index, text, next }. */
export function wordsIn(text, from, to) {
  const out = [], phone = isPhone(from), next = digits(to || '');
  for (const match of text.matchAll(patternOf(from))) {
    const open = match[0].startsWith('(') && !match[0].includes(')') ? 1 : 0, lead = open + /^\s*/.exec(match[0].slice(open))[0].length, body = match[0].slice(lead), index = match.index + lead, link = text.slice(Math.max(0, index - 4), index) === 'tel:', machine = link || !/[\s().-]/.test(body);
    const said = !phone ? (body.includes('&amp;') ? to?.replace(/&/g, '&amp;') : to) : body.startsWith('+') ? (machine ? `+${next.country}${next.rest}` : `+${next.country} ${to?.replace(/^\s*(?:\+\d{2}|0)\s*/, '')}`) : machine ? `0${next.rest}` : to;
    out.push(link ? { index: index - 4, text: `tel:${body}`, next: `tel:${said}` } : { index, text: body, next: said });
  }
  return out;
}

/** The ones in a passage's own words. What's inside a tag has a passage of its own. */
export const readIn = (passage, from, to) => wordsIn(passage.text, from, to).filter(item => /[^\s\u0000\u0003]/.test(passage.words.slice(item.index, item.index + item.text.length)));

const edges = hours => { const all = week(hours); return DAYS.flatMap(day => all[day].flatMap((times, nth) => [0, 1].map(end => ({ day, nth, end, count: all[day].length, at: times[end] })))); };
/** Nothing in the sentence but days and times. */
const bare = (passage, index) => { const [from, to] = sentence(passage.words, index); return !/\p{L}/u.test(passage.words.slice(from, to).replace(new RegExp(`${TIME}|${SPAN}|\\b(?:to|until|till?|from|and|open)\\b`, 'gi'), ' ')); };
/** Times that used to be when the business opens or closes. The days beside one say which it means, where there are any. */
function staleTimes(passage, was, now) {
  const today = edges(now), out = [], at = edge => today.find(one => one.day === edge.day && one.nth === edge.nth && one.end === edge.end && one.count === edge.count)?.at ?? null, named = index => { const [from, to] = sentence(passage.words, index), spans = [...passage.words.slice(from, to).matchAll(new RegExp(SPAN, 'gi'))].map(match => [from + match.index, match[0]]), near = spans.filter(([start]) => start < index).at(-1) || spans[0] || (new RegExp(`^\\W*${SPAN}\\W*$`, 'i').test(passage.before) ? [0, passage.before] : null); return near && daysSaid(near[1]); };
  for (const time of timesIn(passage.words)) for (const hours of [...was].reverse()) {
    const keep = edges(hours).filter(edge => time.could.includes(edge.at % 1440)); if (!keep.length) continue;
    const days = named(time.index), near = days ? keep.filter(edge => days.includes(edge.day)) : [], mine = near.length ? near : keep, moved = keep.some(edge => at(edge) !== edge.at); if (!moved) continue;
    // A day beside it that hasn't moved settles a row of a table. In a sentence, it may only be the exception.
    if (mine.every(edge => at(edge) === edge.at)) { if (bare(passage, time.index)) break; out.push({ index: time.index, text: time.text, next: null, read: null, why: 'it names a day that hasn\'t changed' }); break; }
    const next = new Set(mine.map(at)), ends = new Set(mine.map(edge => edge.end)), [value] = next, single = next.size === 1 && value !== null, end = ends.size === 1 && mine.every(edge => edge.nth === (edge.end ? edge.count - 1 : 0)) ? mine[0].end : null, on = shortDays([...new Set(mine.map(edge => edge.day))]), text = single ? inShape(value, time.text) : null;
    out.push({ index: time.index, text: time.text, next: text, read: single && end !== null && (end ? closes : opens)(now, on) === text ? `facts.hours.${end ? 'closes' : 'opens'}('${on}')` : null }); break;
  }
  return out;
}
/** Amounts that used to be a thing's price. One that's plainly beside another thing on the price list is that thing's. */
function stalePrices(passage, was, prices) {
  const things = prices.map(thingOf).filter(Boolean), out = [];
  for (const match of passage.words.matchAll(new RegExp(MONEY, 'g'))) {
    const [from, to] = sentence(passage.words, match.index), own = passage.words.slice(from, match.index).toLowerCase(), after = passage.words.slice(match.index + match[0].length, to).toLowerCase(), whole = /\p{L}{2,}/u.test(`${own} ${after}`.replace(/\b(?:from|only|just|at|each|per)\b/g, '')) ? own : `${passage.before} ${own}`.toLowerCase(), beside = things.find(thing => new RegExp(`^\\s*(?:for|per|each|an?|the|our|\\s)*\\s*${quote(thing.toLowerCase())}`).test(after)) || things.map(thing => [thing, whole.lastIndexOf(thing.toLowerCase())]).filter(([, at]) => at >= 0).sort((a, b) => b[1] + b[0].length - a[1] - a[0].length || b[0].length - a[0].length)[0]?.[0];
    const could = was.filter(old => old.was === match[0]).map(old => ({ thing: old.price, next: amountOf(prices.find(line => thingOf(line) === old.price)) })).filter(old => old.next && old.next !== match[0]); if (!could.length) continue;
    const mine = could.filter(old => !beside || beside === old.thing), at = { index: match.index, text: match[0], next: null, read: null }, direct = beside && !whole.includes(beside.toLowerCase()), both = !direct && things.filter(thing => whole.includes(thing.toLowerCase())).length > 1 && could.some(old => whole.includes(old.thing.toLowerCase()));
    if (both) { out.push({ ...at, why: 'it names more than one thing at that price' }); continue; } if (!mine.length) { out.push({ ...at, apart: `it's the price of ${beside}` }); continue; }
    const { thing } = mine.at(-1); out.push(new Set(mine.map(old => old.next)).size === 1 ? { ...at, next: mine[0].next, read: prices.filter(line => line.toLowerCase().startsWith(thing.toLowerCase())).length === 1 ? `facts.price('${thing.replace(/'/g, "\\'")}')` : null } : at);
  }
  return out;
}
/** The record's own values, and how a page reads each. */
function known({ business: b }) {
  const { street, suburb, state, postcode } = b.address || {}, address = [street, [suburb, state, postcode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return new Map([[b.telephone && `tel:${dialled(b.telephone, b.address)}`, 'facts.phone.href'], [b.telephone, 'facts.phone.text'], [b.email, 'facts.email'], [street && address, 'facts.address']].filter(([value]) => value));
}
/** The files a visitor or a search engine reads something from. */
export function filesOf(project) {
  const chosen = readState(project).selection?.optionId;
  return [...listFiles(path.join(project, 'src'), 'src').filter(file => !/\.d\.ts$/.test(file) && !/^src\/(?:launch|motion|style-guide)\//.test(file) && !(file.startsWith('src/directions/') && !file.startsWith(`src/directions/${chosen}/`))), ...listFiles(path.join(project, 'public'), 'public')].filter(file => /\.(?:astro|[cm]?[jt]sx?|mdx?|json|ya?ml|html|txt|xml|webmanifest|css|svg|vcf|ics)$/.test(file));
}
/** In the record, only its sentences are typed. Its facts are the facts. */
export const typedIn = (file, passage) => file !== RECORD || /^(?:summary|description)$/.test(passage.key || '');
const QUOTED = 'it\'s somebody else\'s words';
/** The few words beside a short line that say which one it is. */
const label = (before, text) => { const near = show(before.replace(/[\u0000\u0003]/g, ' ')); return near && near.length < 40 && !/[.!?]/.test(near) && show(text).split(' ').length < 9 ? near : ''; };
const show = text => text.replace(/<[^>]*>/g, ' ').replace(/^[^<]*>|<[^>]*$/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&(?:ndash|mdash);/g, '–').replace(/&(?:rsquo|lsquo|apos|#39);|\\'/g, "'").replace(/&(?:ldquo|rdquo|quot);/g, '"').replace(/^\s*(?:[-*]|#+)\s/, ' ').replace(/\s+/g, ' ').replace(/ (?=[.,!?])/g, '').trim();
const named = file => (file === RECORD ? 'Your short description' : isPage(file) ? (routeOf(file) === '/' ? 'The home page' : `The ${spoken(routeOf(file).split('/').filter(Boolean).at(-1))} page`) : file.startsWith('public/') ? `The file ${path.basename(file)}` : `The "${spoken(partName(file))}" part`);

/** Every typed line that says something the record no longer does: { id, file, line, on, says, becomes, quote, items }. `becomes` is null when it needs new words. */
export function staleLines(project, site) {
  const { was } = readLedger(project), out = new Map(); if (!was.length) return [];
  const b = site?.business || {}, hours = was.filter(old => old.hours).map(old => old.hours), prices = was.filter(old => old.price), words = was.filter(old => old.from), facts = site?.business ? known(site) : new Map(), can = fs.existsSync(path.join(project, 'src/launch/facts.ts'));
  for (const file of filesOf(project)) {
    const text = fs.readFileSync(path.join(project, file), 'utf8'), seen = new Set();
    for (const passage of passages(file, text)) {
      if (!typedIn(file, passage)) continue;
      const items = [...(hours.length ? staleTimes(passage, hours, b.hours || []) : []), ...(prices.length ? stalePrices(passage, prices, b.prices || []) : []), ...words.flatMap(old => readIn(passage, old.from, old.to)).map(item => ({ ...item, read: facts.get(item.next) || null }))];
      for (const item of items) {
        const start = passage.start + item.index; if (seen.has(start)) continue; seen.add(start);
        const [from, to] = sentence(passage.words, item.index), key = `${file}:${passage.start + from}`, line = out.get(key) || { file, line: lineAt(text, start), from: passage.start + from, raw: passage.text.slice(from, to), link: /^tel:/.test(item.text), beside: label(passage.before, passage.text), apart: '', why: '', items: [] };
        if (passage.quoted(item.index, item.index + item.text.length)) line.apart = QUOTED; else if (item.apart && !line.items.length) line.apart ||= item.apart; else if (!item.apart && line.apart !== QUOTED) line.apart = ''; line.why ||= item.why || ''; if (item.apart && line.items.length) continue; line.items.push({ start, end: start + item.text.length, next: item.next, read: can && file !== RECORD ? item.read : null }); out.set(key, line);
      }
    }
  }
  let called = null; const placeName = file => { if (!isPage(file)) return named(file); try { called ||= namer(project); } catch { called = () => ''; } const name = called([routeOf(file)]); return /^the /.test(name) ? `The ${name.slice(4)}` : named(file); };
  const nth = new Map();
  return [...out.values()].map(({ from, raw, link, ...line }) => {
    const said = text => (link ? `the link that dials ${text.trim().replace(/^tel:/, '')}` : show(text)), next = line.items.every(item => item.next !== null) ? [...line.items].sort((a, z) => z.start - a.start).reduce((text, item) => text.slice(0, item.start - from) + item.next + text.slice(item.end - from), raw) : null, says = said(raw);
    const key = `${line.file}\n${line.beside}\n${says}`, count = nth.get(key) || 0; nth.set(key, count + 1);
    return { id: sha256(`${key}\n${count || ''}`).slice(0, 6), ...line, nth: count, on: placeName(line.file), says, becomes: next === null ? null : said(next) };
  });
}
const kept = (list, line) => list.some(item => item.file === line.file && item.says === line.says && (item.beside || '') === (line.beside || '') && (item.nth || 0) === (line.nth || 0) && Boolean(item.apart) === Boolean(line.apart));
const memory = ({ file, says, beside, nth }) => ({ file, says, ...(beside && { beside }), ...(nth && { nth }) });
/** The ones nobody has answered for. Somebody else's quote needs no answer. */
export async function unanswered(project) {
  try { if (!readLedger(project).was.length) return []; const site = await readRecord(project).catch(() => null), { leave } = readLedger(project); return staleLines(project, site).filter(line => !line.apart && !kept(leave, line)); } catch { return []; }
}
const cut = text => (text.length > 220 ? `${text.slice(0, 217)}...` : text), row = line => `${line.on}${line.beside ? `, beside "${line.beside}"` : ''}: "${cut(line.says)}"`;
/** One sentence for whatever reports on the site, naming every line. '' when there are none. */
export async function openQuestion(project) { const lines = await unanswered(project); return lines.length ? `${lines.length} ${one(lines.length, 'line', 'lines')} somebody typed still ${one(lines.length, 'says', 'say')} what your site said before a change: ${lines.map(row).join('; ')}. Shall I change ${one(lines.length, 'it, or is it', 'them, or are some')} about something else?` : ''; }

/** Changes these lines: tied to the record where the page can read it, retyped where it can't. Returns the files changed, and the retyped lines as they now read. */
function change(project, lines) {
  const files = new Set(), retyped = [];
  for (const file of new Set(lines.map(line => line.file))) {
    const mine = lines.filter(line => line.file === file), at = path.join(project, file), text = fs.readFileSync(at, 'utf8'), done = replaceIn(file, text, mine.flatMap(line => line.items));
    if (done.text !== text) { fs.writeFileSync(confined(project, file), done.text); files.add(file); } if (!done.tied) retyped.push(...mine.map(line => ({ ...memory(line), says: line.becomes })));
  }
  return { files: [...files], retyped };
}
/** After a fact has changed in the record: lines the owner has called theirs before follow it, and the rest become one question. */
export async function settle(project) {
  const site = await readRecord(project).catch(() => null), ledger = readLedger(project), lines = staleLines(project, site).filter(line => !kept(ledger.leave, line)), follow = lines.filter(line => !line.apart && line.becomes && kept(ledger.yours, line)), done = change(project, follow);
  if (follow.length) saveLedger(project, { ...ledger, yours: [...ledger.yours.filter(item => !kept(follow, item)), ...done.retyped] });
  const left = follow.length ? staleLines(project, site).filter(line => !kept(ledger.leave, line)) : lines, ask = left.filter(line => !line.apart), quotes = left.filter(line => line.apart);
  // Said once, so they aren't brought up at every change from then on.
  if (quotes.length) { const now = readLedger(project); saveLedger(project, { ...now, leave: [...now.leave, ...quotes.map(line => ({ ...memory(line), apart: line.apart }))] }); }
  return { changed: done.files, ...question(ask, quotes) };
}
function question(ask, quotes) {
  const plain = ({ id, file, line, on, beside, says, becomes, why, apart }) => ({ id, file, line, on, ...(beside && { beside }), says, becomes, ...(why && { why }), ...(apart && { apart }) }), reasons = [...new Set(quotes.map(line => line.apart))];
  return {
    ask: ask.map(plain), quotes: quotes.map(plain),
    say: [
      ...(ask.length ? [`${ask.length} ${one(ask.length, 'line was', 'lines were')} typed by hand and still ${one(ask.length, 'says', 'say')} the old one. I haven't changed ${one(ask.length, 'it', 'them')}, because only you know whether ${one(ask.length, 'it\'s', 'each one is')} about you. Shall I change ${one(ask.length, 'it', 'them all, or should some stay')}?`, ...ask.map((line, index) => `${index + 1}. ${row(line)} ${line.becomes ? `would become "${cut(line.becomes)}"` : `needs new words, because ${line.why || 'one time won\'t do any more'}`}`)] : []),
      ...reasons.map(why => `Left alone, because ${why}: ${quotes.filter(line => line.apart === why).map(row).join('; ')}`),
    ],
    next: ask.length ? 'Ask the owner about the lines in one question, with every one of them in it. Record what they say: {"lines":"all","said":"<their words>"}, and "leave":["<id>"] for any that stay. A line that needs new words is written with them, with its times from `facts`. Never answer for them.' : quotes.length ? 'If the owner says one in "quotes" is theirs after all, change it by its id: {"lines":["<id>"],"said":"<their words>"}.' : '',
  };
}
/** The owner's answer: { lines: 'all' | [ids], leave: [ids], said }. */
export async function answer(project, input) {
  if (typeof input.said !== 'string' || !input.said.trim()) fail('Record it in the owner\'s own words: {"lines":"all","said":"..."}. Never answer for them.');
  // One left alone as a quote can be changed too, when the owner names it.
  const open = await unanswered(project), apart = staleLines(project, await readRecord(project).catch(() => null)).filter(line => line.apart), wanted = input.lines === 'all' ? null : [input.lines ?? []].flat().map(String), leave = [input.leave ?? []].flat().map(String), strange = [...(wanted || []), ...leave].find(id => ![...open, ...apart].some(line => line.id === id));
  if (strange) fail(`No open line has the id "${strange}". ${open.length ? `The open ones are: ${open.map(line => `${line.id} ${row(line)}`).join('; ')}` : 'Nothing is waiting for an answer.'}`); if (!wanted && input.lines === undefined && !leave.length) fail('Say which lines: {"lines":"all"} or {"lines":["<id>"]}, and "leave":["<id>"] for any that stay.');
  const yes = [...open.filter(line => !leave.includes(line.id) && (!wanted || wanted.includes(line.id))), ...apart.filter(line => wanted?.includes(line.id))], can = yes.filter(line => line.becomes), words = yes.filter(line => !line.becomes), stay = open.filter(line => leave.includes(line.id)), finish = around(project), done = change(project, can), ledger = readLedger(project);
  saveLedger(project, { ...ledger, leave: [...ledger.leave, ...stay.map(line => ({ ...memory(line), said: input.said.trim() }))], yours: [...ledger.yours, ...done.retyped] });
  const built = done.files.length ? finish() : null, rest = await unanswered(project), said = [can.length && `${can.length} ${one(can.length, 'line', 'lines')} changed.`, stay.length && `${stay.length} ${one(stay.length, 'stays', 'stay')} as ${one(stay.length, 'it is', 'they are')}, and I won't ask about ${one(stay.length, 'it', 'them')} again.`, words.length && `${words.length} ${one(words.length, 'needs', 'need')} new words from you: ${words.map(row).join('; ')}`].filter(Boolean), waiting = rest.filter(line => !words.some(item => item.id === line.id));
  return { ok: !built?.failed && !words.length, say: [...said, ...(waiting.length ? [`Still waiting for your answer: ${waiting.map(row).join('; ')}`] : [])], changed: done.files, ...(built?.shows && { shows: tell(project, built.shows) }), ...(rest.length && { ask: question(rest, []).ask }), next: built?.failed ? `The site didn't build: ${built.failed} Put that right and build it again.` : `${done.files.length ? built ? 'Read the owner every line in "shows". ' : 'Build the site, then show the owner each page that changed. ' : ''}${words.length ? 'Write the new words with the owner, with times from `facts`, such as {facts.hours.closes(\'Mo-Fr\')}. ' : ''}Look at each page on a phone, to see nothing wrapped badly.` };
}
