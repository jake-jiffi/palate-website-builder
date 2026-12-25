// Opening hours, one-off days and prices: change the record once, and every page that says it follows.
// Copies typed by hand are made to read the record first, when they can only be the business's own. Every other
// line that says the old time or price stays as it is, and the owner is asked about it.
import fs from 'node:fs';
import path from 'node:path';
import { fail } from '../project.mjs';
import { readSource, lineAt } from '../drift/parse.mjs';
import { DAYS, week, special, sentence, sayDays, today } from './hours.mjs';
import { RECORD, readRecord, setRecord } from './record.mjs';
import { TIME, inShape, minutesOf, pageFiles, swapTyped, timesIn } from './wording.mjs';
import { MONEY, passages, sentence as sentenceAt, thingOf } from './whose.mjs';
import { around, tell } from './shown.mjs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const time = at => `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
const nothing = (say, more = {}) => ({ ok: false, say: [...say, 'Nothing was changed.'], ...more });
/** A bare time or amount says nothing about whose it is. Null when `from` is anything else. */
export async function changeBare(project, { from, to }) {
  const given = String(from ?? '').trim(), next = String(to ?? '').trim(), is = pattern => new RegExp(`^${pattern}$`, 'i').test(given) && new RegExp(`^${pattern}$`, 'i').test(next);
  if (!is(TIME) && !is(MONEY)) return null; const site = await readRecord(project).catch(() => null); if (!site?.business) return null;
  if (is(MONEY)) {
    const priced = (site.business.prices || []).filter(line => new RegExp(MONEY).exec(line)?.[0] === given), places = found(project, site, passage => [...passage.text.matchAll(amountIn(given))].map(match => [match.index, given]));
    if (priced.length === 1) return changePrice(project, thingOf(priced[0]) || priced[0], next);
    if (priced.length) return nothing([`${given} is the price of ${priced.length} things: ${and(priced.map(line => thingOf(line) || line))}. Which one is changing?`], { next: 'Ask the owner, then run it for that one: {"price":"<the thing>","to":"..."}.' });
    // One place, and nobody's quote: there's only one thing it can mean.
    if (places.length < 2 && !places[0]?.quote) return null;
    return nothing([`${given} is on your site in ${places.length} ${places.length === 1 ? 'place, in somebody else\'s words' : 'places, and I can\'t tell which are the same price'}. Which should change?`], { ask: lines(places), next: 'Ask the owner, then edit those lines by hand.' });
  }
  const { hours = [] } = site.business, [old, now] = [given, next].map(minutesOf), all = week(hours), on = end => DAYS.filter(day => all[day].some(times => times[end] % 1440 === old % 1440)), opens = on(0), closes = on(1);
  if (opens.length && closes.length) return nothing([`${given} is when you close ${sayDays(closes)}, and when you open ${sayDays(opens)}. Which one is changing?`], { next: 'Ask the owner, then give the whole week as it will be: {"hours":[...]}.' });
  if (!opens.length && !closes.length) return nothing([`${given} isn't one of your opening or closing times${hours.length ? `, which are ${sentence(hours)}` : ''}.`], { ask: lines(found(project, site, passage => [...passage.words.matchAll(new RegExp(TIME, 'gi'))].filter(match => minutesOf(match[0]) === old).map(match => [match.index, match[0]]))), next: 'Read the lines in "ask" with the owner, and edit the ones they mean by hand.' });
  const moved = hours.map(rule => rule.replace(/(\d{1,2}:\d\d)-(\d{1,2}:\d\d)$/, (_, a, z) => [a, z].map(one => (minutesOf(one.padStart(5, '0')) % 1440 === old % 1440 ? time(now) : one)).join('-')));
  // 5pm to 5am is a slip far more often than a night shift.
  const late = rules => rules.filter(rule => { const [a, z] = /(\d{1,2}:\d\d)-(\d{1,2}:\d\d)$/.exec(rule).slice(1).map(one => minutesOf(one.padStart(5, '0'))); return z <= a; }).length; if (late(moved) > late(hours)) return nothing([`With ${next}, you'd close before you open. Is ${next} right?`], { next: 'Ask the owner, then give the whole week as it will be: {"hours":[...]}.' });
  return changeHours(project, moved);
}
const and = list => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`), amountIn = amount => new RegExp(`${amount.replace(/[$.]/g, '\\$&')}(?![\\d,]*\\d|\\.\\d)`, 'g');
/** One line for each place `look` finds: where it is, what's around it, and whether it's a quote. */
function found(project, site, look, files = pageFiles(project)) {
  const out = new Map(); for (const file of files) { const text = fs.readFileSync(path.join(project, file), 'utf8'); for (const passage of passages(file, text, site)) for (const [index, said] of look(passage, file)) { const item = placed(file, text, passage, index, said); out.set(`${file}:${passage.start + index}`, item); } } return [...out.values()];
}
/** The sentence it's in, cut down when it's a long one. */
function placed(file, text, passage, index, said) {
  const [from, to] = sentenceAt(passage.said, index), start = index - from > 110 ? passage.text.indexOf(' ', index - 110) + 1 : from, end = to - index > 90 ? passage.text.lastIndexOf(' ', index + 90) : to + 1;
  return { file, line: lineAt(text, passage.start + index), words: passage.text.slice(start, Math.max(end, index + said.length)).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(), ...(passage.quoted(index, index + said.length) && { quote: true }) };
}
/** The same line said once, however many times are in it. */
const lines = list => { const out = []; for (const item of list) if (!out.some(one => one.file === item.file && (one.words === item.words || (one.line === item.line && one.words.slice(0, 40) === item.words.slice(0, 40))))) out.push(item); return out; };

/** Changes the times still typed out by hand, each in its own shape, when they can only be the business's own. Every other line comes back. */
function changeTyped(project, site, before, after) {
  const was = week(before), now = week(after), edge = (all, day, end) => { const times = all[day]; return times.length ? times[end ? times.length - 1 : 0][end] : null; };
  const changed = [], ask = [], moved = at => DAYS.some(day => [0, 1].some(end => edge(was, day, end) !== null && edge(was, day, end) % 1440 === at % 1440 && edge(now, day, end) !== edge(was, day, end)));
  for (const file of [RECORD, ...pageFiles(project)]) {
    let text = fs.readFileSync(path.join(project, file), 'utf8'); const edits = [], seen = new Set();
    // In the record itself only the sentences count: the summary, the description.
    for (const passage of passages(file, text, site).filter(one => file !== RECORD || (/\s/.test(one.text) && !/^(?:[A-Z][a-z]\S*\s\S*\d:\d\d-|\d{4}-\d\d)/.test(one.text)))) for (const item of timesIn(passage, before)) {
      const start = passage.start + item.index; if (seen.has(start)) continue; seen.add(start);
      if (item.sure) {
        const next = new Set(item.days.map(day => edge(now, day, item.end)));
        if (item.days.every(day => edge(now, day, item.end) === edge(was, day, item.end))) continue; // these days haven't moved
        if (next.size === 1 && !next.has(null)) { edits.push({ start, end: start + item.text.length, text: inShape([...next][0], item.text) }); changed.push({ file, line: lineAt(text, start), was: item.text }); continue; }
      }
      if ((item.could || [minutesOf(item.text)]).some(moved)) ask.push(placed(file, text, passage, item.index, item.text));
    }
    for (const edit of edits.sort((a, b) => b.start - a.start)) text = text.slice(0, edit.start) + edit.text + text.slice(edit.end);
    if (edits.length) fs.writeFileSync(path.join(project, file), text);
  }
  return { changed, ask: lines(ask) };
}
/** What was left alone, in one line for the owner. */
export function leftAlone(ask, what) {
  const other = ask.filter(item => !item.quote), short = item => { const words = item.words.replace(/<[^>]*>/g, ' ').replace(/^[^<]*>|<[^>]*$/g, ' ').replace(/\s+/g, ' ').replace(/ (?=[.,!?])/g, '').trim().replace(/[,;:]$/, ''); return `"${words.length > 90 ? `${words.slice(0, 87)}...` : words}"`; };
  return ask.length ? [`${ask.length} other ${ask.length === 1 ? 'line says' : 'lines say'} ${what}, and could be about something else, so I've left ${ask.length === 1 ? 'it as it is' : 'them as they are'}${other.length ? `: ${other.slice(0, 4).map(short).join(', ')}${other.length > 4 ? ` and ${other.length - 4} more` : ''}` : ''}.${other.length < ask.length ? ` ${ask.length - other.length === 1 ? (ask.length === 1 ? 'It\'s' : 'One is') : `${ask.length - other.length} are`} in somebody else's words.` : ''} Should any of them change?`] : [];
}
/** Builds, and puts together what to tell the owner. */
function report(project, finish, say, { swapped = [], changed = [], ask = [], what = 'one of the old times', hint } = {}) {
  const built = finish(), shows = built?.shows ? tell(project, built.shows) : undefined;
  return {
    ok: !built?.failed, say: [...say, ...leftAlone(ask, what)], ...(shows && { shows }), ...(swapped.length && { nowReads: swapped }), ...(changed.length && { changed }), ...(ask.length && { ask }),
    next: [built?.failed ? `The site didn't build: ${built.failed} Put that right and build it again.` : built ? `Read the owner every line in "shows": it's what now reads differently on the finished pages${built.others ? ', with anything else changed since the last build' : ''}.` : 'Build the site, then show the owner each page that says it.',
      shows?.some(line => !/What Google is told/.test(line) && /\([^)]*(?:day|closed)[^)]*\)/.test(line.split('is now').pop())) && 'Where a line now carries a day in brackets, reword it so it reads well, with the times still from `facts`.',
      ask.length && 'Read the lines in "ask". Where one is plainly the business\'s own, make it read `facts`, or change the words themselves in src/site.ts. Ask the owner about the rest, in one question. Never change one marked "quote": it\'s somebody else\'s words.', hint, 'Look at each page on a phone, to see nothing wrapped badly.'].filter(Boolean).join(' '),
  };
}

export async function changeHours(project, hours) {
  if (!Array.isArray(hours) || hours.some(rule => typeof rule !== 'string')) fail('Give the whole week as it is now: {"hours":["Mo-Th 07:00-17:00","Fr 07:00-15:00"]}. A day left out is closed.');
  try { week(hours); } catch (error) { fail(error.message); }
  const site = await readRecord(project), before = site.business?.hours || [];
  if (same(week(before), week(hours))) return { ok: true, say: [`Those are already the hours: ${sentence(hours) || 'none given'}. Nothing was changed.`] };
  const finish = around(project), { swapped } = swapTyped(project, site), typed = changeTyped(project, site, before, hours);
  if (!setRecord(project, 'hours', hours)) fail(`There's no "hours" line in ${RECORD}, so the hours can't be changed in one place.`);
  return report(project, finish, [`Your hours are now ${sentence(hours) || 'not shown'}.`, ...(before.length ? [`They were ${sentence(before)}.`] : [])], { swapped, ...typed, hint: "Remind the owner that a Google Business Profile has its own hours, and that they change those there." });
}

const usual = /^(\d{4}-\d\d-\d\d)\s+(?:usual|normal)\b/;
export async function changeDay(project, given) {
  // A day of the week in front of the date is checked against it: the likeliest slip is the wrong date for "Friday".
  const days = [given].flat().map(one => { const [, name, rest] = /^\s*(?:([a-z]{3,9}),?\s+)?(\d{4}-.*)$/i.exec(one) || [, '', String(one)]; if (name) { const is = special([`${rest.slice(0, 10)} closed`])[0].day; if (!is.toLowerCase().startsWith(name.toLowerCase())) fail(`${rest.slice(0, 10)} is a ${is.split(' ')[0]}, not a ${name}. No change was made.`); } return rest.trim(); }), back = days.map(day => usual.exec(day)?.[1]).filter(Boolean);
  let added; try { added = special(days.filter(day => !usual.test(day))); } catch (error) { fail(error.message); }
  const site = await readRecord(project), now = site.business?.otherDays, from = today(site.business || {}), old = added.find(day => day.date < from); if (old) fail(`${old.day} has already been. No change was made.`);
  if (!Array.isArray(now)) fail('This site was made before one-off days had a place of their own. Say it on the page that shows the hours, and take it down afterwards.');
  const finish = around(project), dates = [...back, ...added.map(day => day.date)], keep = now.filter(day => day.slice(0, 10) >= from && !dates.includes(day.slice(0, 10)));
  setRecord(project, 'otherDays', [...keep, ...days.filter(day => !usual.test(day))].sort());
  // <Hours /> takes a day down by itself. A page that lists the days its own way keeps it until the next build.
  const pages = pageFiles(project).map(file => fs.readFileSync(path.join(project, file), 'utf8')), byItself = pages.some(text => /launch\/Hours\.astro/.test(text) && [...text.matchAll(/<Hours\b[^>]*>/g)].some(([tag]) => !/only=.?.?now/.test(tag))), byHand = pages.some(text => /hours\.otherDays/.test(text)), shown = byItself || byHand;
  const say = [...added.map(day => `${day.day} is now ${day.time === 'closed' ? 'closed' : day.time}${day.why ? ` (${day.why})` : ''}. Every other day stays the same${byItself && !byHand ? ', and it comes down by itself afterwards' : ''}.`), ...back.map(date => `${special([`${date} closed`])[0].day} is back to your usual hours.`)];
  if (!shown) say.push('Search engines will be told, but no page on your site lists it yet.'); else if (byHand && added.length) say.push('It has to be taken down afterwards. Shall I remind you?');
  return report(project, finish, say, { hint: `${added.length ? `Read the day back to the owner before you publish: ${added.map(day => day.day).join(', ')}. ` : ''}${shown ? '' : 'Put <Hours /> from src/launch/Hours.astro on the page with the hours, then build. '}Remind the owner to add the day to their Google Business Profile too.` });
}

export async function changePrice(project, thing, to) {
  const site = await readRecord(project), prices = site.business?.prices || [], money = /[$£€]\s?\d[\d,.]*(?<=\d)/;
  if (!money.test(String(to || '')) || String(to).trim() !== money.exec(String(to))[0]) fail('Give the new price like this: {"price":"Blocked drain","to":"$195"}.');
  const mine = prices.filter(line => line.toLowerCase().includes(String(thing).toLowerCase()) && money.test(line));
  if (mine.length !== 1) fail(mine.length ? `More than one price says "${thing}": ${mine.join('; ')}. Use more of the words.` : `There's no price for "${thing}". The prices are: ${prices.join('; ') || 'none yet'}.`);
  const [line] = mine, was = money.exec(line)[0], finish = around(project), { swapped } = swapTyped(project, site);
  setRecord(project, 'prices', prices.map(one => (one === line ? line.replace(was, to.trim()) : one)));
  // The same amount elsewhere may be another thing's price, so it is shown and never changed blind.
  const own = prices.filter(one => one !== line), ask = lines(found(project, site, (passage, file) => (file === RECORD && own.concat(line.replace(was, to.trim())).includes(passage.text) ? [] : [...passage.text.matchAll(amountIn(was))].map(match => [match.index, was])), [RECORD, ...pageFiles(project)]));
  return report(project, finish, [`${line} is now ${line.replace(was, to.trim())}.`], { swapped, ask, what: `the old price, ${was}` });
}
