// Lines somebody typed that say a fact which has since changed. Palate never changes one on its own: "We're open
// until 5pm" can be a second shop, the bakery's answer in an interview, or the owner's. So the owner is asked,
// with every line in front of them. An answer covers the lines that question showed, as they stood when it was
// asked: each is kept with its words and what's around it, and one that no longer matches in exactly one place is
// left alone and asked about again. Nothing is ever told apart by where it sits in a file.
import fs from 'node:fs';
import path from 'node:path';
import { atomicJson, confined, fail, listFiles, readState, sha256 } from '../project.mjs';
import { lineAt, readSource } from '../drift/parse.mjs';
import { isPage, partName, routeOf, siteGraph, words as spoken } from '../drift/source.mjs';
import { DAYS, week, dialled, opens, closes } from './hours.mjs';
import { MONEY, SPAN, TIME, passages, sentence } from './passages.mjs';
import { RECORD, readRecord } from './record.mjs';
import { daysSaid, inShape, replaceIn, shortDays, timesIn } from './wording.mjs';
import { around as around_, namer, tell } from './shown.mjs';

export const LEDGER = '.palate/facts.json';
const quote = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), one = (count, single, many) => (count === 1 ? single : many);
/** `was` holds what each fact used to be. `files` says which change each file was first here for. `asked` is the last question, and `leave` the lines that stay. */
export const readLedger = project => { let kept = {}; try { kept = JSON.parse(fs.readFileSync(path.join(project, LEDGER), 'utf8')); } catch { /* nothing has changed yet */ } return { n: 0, was: [], files: {}, asked: [], leave: [], ...kept }; };
const saveLedger = (project, kept) => { fs.mkdirSync(confined(project, '.palate'), { recursive: true }); atomicJson(confined(project, LEDGER), { ...kept, was: kept.was.slice(-60) }); };
/** An undo puts the words back, and what was asked. A no was never one of the changes, so it stays said. */
export function keepNos(project, before) { const now = readLedger(project), nos = before.leave.filter(entry => !entry.apart), has = entry => now.leave.some(one => JSON.stringify(one) === JSON.stringify(entry)); if (nos.some(entry => !has(entry))) saveLedger(project, { ...now, leave: [...now.leave, ...nos.filter(entry => !has(entry))] }); }
/** Keeps what a fact used to be: { hours }, { price, was } or { from, to }. An old value is only looked for in files that were here when it changed. */
export function note(project, entry) {
  const kept = readLedger(project), n = kept.n + 1, was = kept.was.filter(old => !(entry.from && (old.from === entry.to || old.from === entry.from))).map(old => (entry.from && old.to === entry.from ? { ...old, to: entry.to } : old));
  saveLedger(project, { ...kept, n, was: [...was, { ...entry, n }], files: Object.fromEntries(filesOf(project).map(file => [file, kept.files[file] || n])) });
}

export const thingOf = line => { const [amount] = new RegExp(MONEY).exec(line) || [], thing = amount && line.slice(0, line.indexOf(amount)).replace(/\b(?:from|starts?(?: at)?|is|at|for|only)\s*$/i, '').replace(/[\s:,–-]+$/, '').trim(); return thing && thing.length > 2 ? thing : null; };
export const amountOf = line => new RegExp(MONEY).exec(line || '')?.[0] || null;
/** What people write on a page while its form goes nowhere. "We never send your details to anyone" isn't one. */
const NOT = "(?:n['’]t|n&(?:rsquo|apos|#39|#8217);t|\\bnot)", NOT_YET = new RegExp(`\\b(?:form|enquir\\w+|inquir\\w+|bookings?|messages?)\\b[^.!?]{0,70}${NOT}(?: yet)?\\s+(?:be )?(?:connected|set up|switched on|hooked up|working|live|send|sent|go anywhere|arrive|reach)\\b(?![^.!?]*\\b(?:any(?:one|body)|third|others?)\\b)|\\b(?:demo|demonstration|placeholder)\\s+form\\b|\\bform is (?:just |only )?(?:a )?(?:demo|demonstration|placeholder)\\b`, 'gi'), OUT = '(the line comes out)';
/** Those lines, each a whole sentence. One with a link or another part inside it is rewritten with the owner. */
function stillUnconnected(passage) {
  return [...passage.words.matchAll(NOT_YET)].map(match => { const [from, to] = sentence(passage.words, match.index), lead = /^[^\p{L}\p{N}]*/u.exec(passage.words.slice(from, to))[0].length, text = passage.text.slice(from + lead, to); return { index: from + lead, text, next: /[<>{}]/.test(text) ? null : '', read: null, why: 'there\'s a link or something else inside it' }; });
}
/** The form has somewhere to go now, so a line somebody typed saying it hasn't is asked about, like any other. */
export async function connected(project) {
  const kept = readLedger(project); if (kept.was.some(old => old.connected)) saveLedger(project, { ...kept, was: kept.was.filter(old => !old.connected) }); note(project, { connected: true }); return settle(project);
}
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
const show = text => text.replace(/<[^>]*>/g, ' ').replace(/^[^<]*>|<[^>]*$/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&(?:ndash|mdash);/g, '–').replace(/&(?:rsquo|lsquo|apos|#39);|\\'/g, "'").replace(/&(?:ldquo|rdquo|quot);/g, '"').replace(/^\s*(?:[-*]|#+)\s/, ' ').replace(/\s+/g, ' ').replace(/ (?=[.,!?])/g, '').trim();
const flat = text => show(text.replace(/[\u0000\u0003]/g, ' ')), NEAR = 240;
/** What each file is to the owner: the page it is, or the pages that show it. Worked out when there's something to say. */
function placer(project) {
  let graph = null, pages = [], called = () => ''; try { called = namer(project); } catch { /* not built yet */ }
  const page = file => { const name = called([routeOf(file)]); return /^the /.test(name) ? name : routeOf(file) === '/' ? 'the home page' : `the ${spoken(routeOf(file).split('/').filter(Boolean).at(-1))} page`; };
  const showing = file => { if (!graph) try { const all = filesOf(project).filter(name => name.startsWith('src/')), docs = new Map(); for (const name of all) try { docs.set(name, readSource(name, fs.readFileSync(path.join(project, name), 'utf8'))); } catch { docs.set(name, { elements: [], code: [] }); } graph = siteGraph(project, all, docs); pages = all.filter(isPage); } catch { return []; } return pages.filter(name => graph.reach([name]).has(file)); };
  return file => {
    const up = text => text[0].toUpperCase() + text.slice(1); if (file === RECORD) return 'Your short description'; if (isPage(file)) return up(page(file)); if (file.startsWith('public/')) return `The file ${path.basename(file)}`;
    const on = showing(file), what = `"${spoken(partName(file))}"`; return !on.length ? `The ${what} ${/\.(?:json|ya?ml|ts|mjs|js)$/.test(file) ? 'list' : 'part'}` : on.length > 3 ? `${on.length} pages, in ${what}` : `${up(on.map(page).join(' and '))}, in ${what}`;
  };
}

/** 5pm can be anybody's. An old phone number or email address was only ever the business's, so it's looked for on every page, whenever that was written. */
const lasting = old => Boolean(old.from) && (isPhone(old.from) || /\S@\S/.test(old.from));
/** Every typed line that says something the record no longer does. `becomes` is null when it needs new words, and `apart` says why a line isn't one to ask about. */
export function staleLines(project, site) {
  const ledger = readLedger(project), out = []; if (!ledger.was.length) return out;
  const b = site?.business || {}, facts = site?.business ? known(site) : new Map(), can = fs.existsSync(path.join(project, 'src/launch/facts.ts'));
  for (const file of filesOf(project)) {
    const since = ledger.files[file], was = ledger.was.filter(old => !since || old.n >= since || lasting(old)); if (!was.length) continue;
    const text = fs.readFileSync(path.join(project, file), 'utf8'), all = passages(file, text), seen = new Set(), here = new Map(), hours = was.filter(old => old.hours).map(old => old.hours), prices = was.filter(old => old.price), words = was.filter(old => old.from), joined = was.some(old => old.connected);
    for (const [at, passage] of all.entries()) {
      if (!typedIn(file, passage)) continue;
      const items = [...(hours.length ? staleTimes(passage, hours, b.hours || []) : []), ...(prices.length ? stalePrices(passage, prices, b.prices || []) : []), ...(joined ? stillUnconnected(passage) : []), ...words.flatMap(old => readIn(passage, old.from, old.to).map(item => ({ ...item, read: facts.get(item.next) || null, lasting: lasting(old) })))];
      for (const item of items) {
        const start = passage.start + item.index; if (seen.has(start)) continue; seen.add(start);
        const [from, to] = sentence(passage.words, item.index), begins = passage.start + from, line = here.get(begins) || { file, line: lineAt(text, start), start: begins, raw: passage.text.slice(from, to), link: /^tel:/.test(item.text), at, from, to, fresh: !since, apart: '', why: '', items: [] };
        if (passage.quoted(item.index, item.index + item.text.length)) line.apart = QUOTED; else if (item.apart && !line.items.length) line.apart ||= item.apart; else if (!item.apart && line.apart !== QUOTED) line.apart = ''; line.why ||= item.why || ''; if (item.lasting) line.fresh = false; if (item.apart && line.items.length) continue; line.items.push({ start, end: start + item.text.length, next: item.next, read: can && file !== RECORD ? item.read : null }); here.set(begins, line);
      }
    }
    const mine = [...here.values()].map(({ at, from, to, link, ...line }) => {
      const passage = all[at], near = (step, own) => { let said = own; for (let i = at + step; said.length < NEAR && all[i]; i += step) said = step < 0 ? `${flat(all[i].words)} ${said}` : `${said} ${flat(all[i].words)}`; return flat(step < 0 ? said.slice(-NEAR) : said.slice(0, NEAR)); };
      const over = passage.under.map(flat), before = flat(passage.before), beside = before && before.length < 40 && !/[.!?]/.test(before) && !over.includes(before) && flat(line.raw).split(' ').length < 9 ? before : '';
      return { ...line, text, over, under: (file === RECORD || (isPage(file) && over.length < 2) ? '' : over.at(-1)) || '', beside, above: near(-1, flat(passage.words.slice(0, from))), below: near(1, flat(passage.words.slice(to))), ...wording(line.raw, line.start, line.items, link) };
    });
    // Its words, and everything round it, are all there is to know it by.
    for (const line of mine) { const like = mine.filter(other => other.raw === line.raw); line.count = like.length; line.twin = like.filter(other => around(other) === around(line)).length > 1; line.id = sha256(`${file}\n${line.raw}\n${around(line)}`).slice(0, 6); }
    out.push(...mine);
  }
  return out;
}
const around = line => JSON.stringify([line.over, line.above, line.below]);
/** The line as it is and as it would be, whole. A very long one keeps what's round each change, so the two never look the same. */
function wording(raw, start, items, link) {
  const list = [...items].sort((a, z) => a.start - z.start), ready = list.every(item => item.next !== null), said = text => (link ? `the link that dials ${text.trim().replace(/^tel:/, '')}` : flat(text));
  const put = (from, to, changed) => { let text = '', at = from; for (const item of list) { const [a, z] = [item.start - start, item.end - start]; if (a < from || z > to) continue; text += raw.slice(at, a) + (changed ? item.next : raw.slice(a, z)); at = z; } return text + raw.slice(at, to); };
  const windows = []; if (flat(raw).length > 420) for (const item of list) { const a = Math.max(0, raw.lastIndexOf(' ', Math.max(0, item.start - start - 90)) + 1), end = raw.indexOf(' ', item.end - start + 90), z = end < 0 ? raw.length : end; if (windows.length && a <= windows.at(-1)[1]) windows.at(-1)[1] = z; else windows.push([a, z]); } else windows.push([0, raw.length]);
  const view = changed => windows.map(([a, z]) => `${a ? '... ' : ''}${said(put(a, z, changed))}${z < raw.length ? ' ...' : ''}`).join(' ').replaceAll('... ...', '...'); return { says: view(false), becomes: ready ? view(true) || OUT : null };
}
/** A line as it stood, for the ledger. */
const kept = ({ id, file, raw, over, above, below, count, says, becomes, apart, twin }) => ({ id, file, raw, over, above, below, count, says, becomes, ...(apart && { apart }), ...(twin && { twin }) });
/** Is this that line, with nothing about it changed? Two that can't be told apart are neither of them. */
const same = (entry, line) => !line.twin && !entry.twin && entry.file === line.file && entry.raw === line.raw && entry.count === line.count && Boolean(entry.apart) === Boolean(line.apart) && around(entry) === around(line);
/**
 * Is this the line they said no to? A no only ever leaves a line alone, so it can last through an edit beside it:
 * the same words under the same headings, with one side as it was. Two that fit and neither as it stood, and it's asked about again.
 */
const fits = (entry, line) => entry.file === line.file && entry.raw === line.raw && Boolean(entry.apart) === Boolean(line.apart) && JSON.stringify(entry.over) === JSON.stringify(line.over) && [entry, ...(entry.stood || [])].some(one => one.above === line.above || one.below === line.below);
const refused = (entry, line, lines) => same(entry, line) || (fits(entry, line) && lines.filter(one => fits(entry, one)).length === 1);
/** A page can be renamed. A no goes with its line when the old file is gone and one line, with everything round it, is just as it was. */
const follow = (project, entries, lines) => entries.map(entry => { if (fs.existsSync(path.join(project, entry.file))) return entry; const found = lines.filter(line => same({ ...entry, file: line.file }, line)); return found.length === 1 ? { ...entry, file: found[0].file } : entry; });
/** The lines they've said no to, as they stand now. */
const staying = (lines, { leave }) => lines.filter(line => !line.apart && !line.twin && leave.some(entry => refused(entry, line, lines)));
const only = (entry, lines) => { const found = lines.filter(line => same(entry, line)); return found.length === 1 ? found[0] : null; };
/**
 * The ones nobody has answered for. A quote needs no answer. On a page written since the fact changed, an old
 * time or price is that page's own business, unless it's a line already being asked about that has moved there.
 */
const waiting = (lines, { asked, leave }) => lines.filter(line => !line.apart && !leave.some(entry => refused(entry, line, lines)) && (!line.fresh || asked.some(entry => !entry.apart && entry.raw === line.raw)));
async function look(project) { const site = await readRecord(project).catch(() => null); return staleLines(project, site); }
export async function unanswered(project) { try { const ledger = readLedger(project); if (!ledger.was.length) return []; const lines = await look(project); return waiting(lines, { ...ledger, leave: follow(project, ledger.leave, lines) }); } catch { return []; } }

/** Each line as the owner is told it: where it is, and its words. Two that would read the same say what comes before them, or after. Any that still do can't be told apart by anybody. */
function rowsOf(project, lines) {
  const place = lines.length ? placer(project) : null, tail = text => (text.length > 60 ? `...${text.slice(text.indexOf(' ', text.length - 60))}` : text), head = text => (text.length > 60 ? `${text.slice(0, text.lastIndexOf(' ', 60))} ...` : text);
  const base = line => `${place(line.file)}${line.under ? `, under "${line.under}"` : ''}${line.beside ? `, beside "${line.beside}"` : ''}`, more = [() => '', line => (line.above ? `, after "${tail(line.above)}"` : ', first of all'), line => `, after "${tail(line.above)}" and before "${head(line.below)}"`];
  let rows = lines.map(line => `${base(line)}: "${line.says}"`); for (const extra of more.slice(1)) rows = rows.map((row, i) => (rows.filter(other => other === row).length > 1 ? `${base(lines[i])}${extra(lines[i])}: "${lines[i].says}"` : row));
  for (const [i, line] of lines.entries()) if (rows.filter(row => row === rows[i]).length > 1) line.twin = true;
  return rows;
}
const still = count => `${count} ${one(count, 'line', 'lines')} somebody typed still ${one(count, 'says', 'say')} what your site said before a change`, shall = count => `Shall I change ${one(count, 'it, or is it', 'them, or are some')} about something else?`;
/** One sentence for whatever reports on the site, naming every line. '' when there are none. */
export async function openQuestion(project) { const lines = await unanswered(project); return lines.length ? `${still(lines.length)}: ${rowsOf(project, lines).join('; ')}. ${shall(lines.length)}` : ''; }
/** The same as a list, for the owner's page. */
export async function openList(project) { const lines = await unanswered(project); return lines.length ? [`${still(lines.length)}. ${shall(lines.length)}`, ...rowsOf(project, lines)] : []; }

/** Changes these lines: tied to the record where the page can read it, retyped where it can't. Returns the files changed, and where an untouched place in one is now. */
function change(project, lines) {
  const files = [], moved = new Map();
  for (const file of new Set(lines.map(line => line.file))) {
    const mine = lines.filter(line => line.file === file), done = replaceIn(file, mine[0].text, mine.flatMap(line => line.items));
    if (done.text !== mine[0].text) { fs.writeFileSync(confined(project, file), done.text); files.push(file); moved.set(file, done.moved); }
  }
  return { files, moved: (file, at) => (moved.get(file) || (place => place))(at) };
}
/** After a fact has changed in the record: every typed line that says the old one becomes one question. */
export async function settle(project) {
  const lines = await look(project), old = readLedger(project), ledger = { ...old, leave: follow(project, old.leave, lines) }, ask = waiting(lines, ledger), apart = lines.filter(line => line.apart && !line.fresh && !ledger.leave.some(entry => refused(entry, line, lines))), theirs = ask.length ? staying(lines, ledger) : [], told = question(project, ask, apart, theirs);
  // What's left alone is said once, so it isn't brought up at every change from then on.
  saveLedger(project, { ...ledger, asked: [...ask, ...apart, ...theirs].map(kept), leave: [...ledger.leave, ...apart.filter(line => !line.twin).map(kept)] }); return told;
}
function question(project, ask, apart, theirs = []) {
  const all = [...ask, ...apart, ...theirs], said = rowsOf(project, all), row = line => said[all.indexOf(line)], place = ({ id, file, line, under, beside, says, becomes, why, apart: left, twin }) => ({ id, file, line, ...(under && { under }), ...(beside && { beside }), says, becomes, ...(why && { why }), ...(left && { apart: left }), ...(twin && { twin }) }), clear = ask.filter(line => !line.twin), alike = ask.filter(line => line.twin);
  return {
    ask: ask.map(place), quotes: apart.map(place), theirs: theirs.map(place),
    say: [
      ...(clear.length ? [`${clear.length} ${one(clear.length, 'line was', 'lines were')} typed by hand and still ${one(clear.length, 'says', 'say')} the old one. I haven't changed ${one(clear.length, 'it', 'them')}, because only you know whether ${one(clear.length, 'it\'s', 'each one is')} about you. Shall I change ${one(clear.length, 'it', 'them all, or should some stay')}?`, ...clear.map((line, index) => `${index + 1}. ${row(line)} ${line.becomes === OUT ? 'would come out' : line.becomes ? `would become "${line.becomes}"` : `needs new words, because ${line.why || 'one time won\'t do any more'}`}`)] : []),
      ...(alike.length ? [`I can't tell these apart, so I won't change any of them until you say what's different about each: ${[...new Set(alike.map(row))].map(text => `${text} (${alike.filter(line => row(line) === text).length} times)`).join('; ')}`] : []),
      ...(theirs.length ? [`You said ${one(theirs.length, 'this isn\'t yours, so it stays', 'these aren\'t yours, so they stay')}: ${theirs.map(row).join('; ')}`] : []),
      ...[...new Set(apart.map(line => line.apart))].map(why => `Left alone, because ${why}: ${apart.filter(line => line.apart === why).map(row).join('; ')}`),
    ],
    next: [clear.length && 'Ask the owner about the lines in one question, with every one of them in it. Record what they say: {"lines":"all","said":"<their words>"}, and "leave":["<id>"] for any that stay. It covers these lines and no others, and never one in "theirs": that changes only when they name it. A line that needs new words is written with them, with its times from `facts`. Never answer for them.', alike.length && 'Lines that read the same with the same words round them are changed by hand, once the owner has said which is which.', !clear.length && apart.length && 'If the owner says one in "quotes" is theirs after all, change it by its id: {"lines":["<id>"],"said":"<their words>"}.'].filter(Boolean).join(' '),
  };
}
/** The owner's answer to the last question: { lines: 'all' | [ids], leave: [ids], said }. It reaches the lines that question showed, where they still stand as they did. */
export async function answer(project, input) {
  if (typeof input.said !== 'string' || !input.said.trim()) fail('Record it in the owner\'s own words: {"lines":"all","said":"..."}. Never answer for them.');
  // A line they said no to can be named at any time, whether or not the last question had it.
  const now = await look(project), old = readLedger(project), ledger = { ...old, leave: follow(project, old.leave, now) }, more = now.filter(line => !line.twin && !ledger.asked.some(entry => entry.id === line.id) && ledger.leave.some(entry => refused(entry, line, now))).map(kept), asked = [...ledger.asked, ...more], wanted = input.lines === 'all' ? null : [input.lines ?? []].flat().map(String), leave = [input.leave ?? []].flat().map(String), strange = [...(wanted || []), ...leave].find(id => !asked.some(entry => entry.id === id));
  if (strange) fail(`The last question had no line with the id "${strange}". ${asked.length ? `You can answer for: ${asked.map(entry => `${entry.id} "${entry.says}"`).join('; ')}` : 'Nothing is waiting for an answer.'}`); if (!wanted && input.lines === undefined && !leave.length) fail('Say which lines: {"lines":"all"} or {"lines":["<id>"]}, and "leave":["<id>"] for any that stay.');
  // One left alone as a quote can be changed too, when the owner names it.
  const found = entry => only(entry, now), theirs = asked.filter(entry => !entry.apart && [...old.leave, ...ledger.leave].some(no => fits(no, entry))), yes = asked.filter(entry => !entry.twin && !leave.includes(entry.id) && (wanted ? wanted.includes(entry.id) : !entry.apart && !theirs.includes(entry))), skipped = wanted ? 0 : theirs.filter(entry => !leave.includes(entry.id) && !more.includes(entry)).length, no = follow(project, asked.filter(entry => leave.includes(entry.id) && !entry.twin), now), ready = yes.filter(entry => entry.becomes), good = ready.filter(entry => found(entry)?.becomes === entry.becomes), stay = no.filter(entry => now.some(line => refused(entry, line, now))), lost = [...ready.filter(entry => !good.includes(entry)), ...no.filter(entry => !stay.includes(entry))];
  const finish = around_(project), unsaid = yes.length - ready.length, stays = [...ledger.leave.filter(no => !good.some(entry => fits(no, entry) && !now.some(line => same(no, line) && line !== found(entry)))), ...stay.map(kept)], stood = stays.map(entry => [entry, now.find(line => refused(entry, line, now))]), done = change(project, good.map(found)), after = await look(project);
  // A line that stays is known by what's round it, and that may be what has just changed.
  const still = stood.map(([entry, line]) => { const place = line && after.find(one => one.file === line.file && one.start === done.moved(line.file, line.start)); return place ? { ...kept(place), stood: [...(entry.stood || []), { above: entry.above, below: entry.below }].filter((one, i, all) => all.findIndex(other => other.above === one.above && other.below === one.below) === i).slice(-6) } : entry; }), next = { ...readLedger(project), leave: still }, rest = waiting(after, next), held = staying(after, next), shown = rest.length ? held : [], again = question(project, rest, [], shown); saveLedger(project, { ...next, asked: [...rest, ...shown].map(kept) });
  const built = done.files.length ? finish() : null;
  return {
    ok: !built?.failed && !unsaid,
    say: [[good.length && `${good.length} ${one(good.length, 'line', 'lines')} changed.`, stay.length && `${stay.length} ${one(stay.length, 'stays as it is', 'stay as they are')}, and I won't ask about ${one(stay.length, 'it', 'them')} again.`, skipped && `${skipped} ${one(skipped, 'stays, because you said it isn\'t yours', 'stay, because you said they aren\'t yours')}.`, lost.length && `${lost.length} ${one(lost.length, 'has', 'have')} changed since I asked, so I left ${one(lost.length, 'it', 'them')} alone.`, unsaid && `${unsaid} ${one(unsaid, 'needs', 'need')} new words from you.`].filter(Boolean).join(' '), ...again.say].filter(Boolean),
    changed: done.files, ...(built?.shows && { shows: tell(project, built.shows) }), ...(rest.length && { ask: again.ask }), ...(held.length && { theirs: held.map(({ id, says, becomes }) => ({ id, says, becomes })) }),
    next: [built?.failed ? `The site didn't build: ${built.failed} Put that right and build it again.` : done.files.length ? built ? 'Read the owner every line in "shows".' : 'Build the site, then show the owner each page that changed.' : '', again.next, held.length && 'If the owner says one in "theirs" is theirs after all, change it by its id: {"lines":["<id>"],"said":"<their words>"}.', 'Look at each page on a phone, to see nothing wrapped badly.'].filter(Boolean).join(' '),
  };
}
