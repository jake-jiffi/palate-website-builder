// Opening hours, one-off days and prices: change the record once, and every page that reads it follows. A line
// somebody typed is never changed here. It goes to the owner as a question (lines.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { fail } from '../project.mjs';
import { DAYS, week, shutDays, readsShut, special, sentence, sayDays, today } from './hours.mjs';
import { readRecord, setRecord } from './record.mjs';
import { inShape, minutesOf } from './wording.mjs';
import { MONEY, TIME } from './passages.mjs';
import { amountOf, filesOf, note, settle, thingOf } from './lines.mjs';
import { around, tell } from './shown.mjs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), and = list => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
const nothing = (say, next) => ({ ok: false, say: [say, 'Nothing was changed.'], next });
/** A bare time or amount says nothing about which fact it is. Null when it isn't one of the business's own. */
export async function changeBare(project, { from, to }) {
  const given = String(from ?? '').trim(), next = String(to ?? '').trim(), is = pattern => [given, next].every(text => new RegExp(`^${pattern}$`, 'i').test(text)), { business: b } = await readRecord(project).catch(() => ({}));
  if (!b || (!is(TIME) && !is(MONEY))) return null;
  if (is(MONEY)) {
    const lines = (b.prices || []).filter(line => amountOf(line) === given); if (!lines.length) return null;
    return lines.length === 1 ? changePrice(project, thingOf(lines[0]) || lines[0], next) : nothing(`${given} is the price of ${lines.length} things: ${and(lines.map(line => thingOf(line) || line))}. Which one is changing?`, 'Ask the owner, then run it for that one: {"price":"<the thing>","to":"..."}.');
  }
  const { hours = [] } = b, [old, now] = [given, next].map(minutesOf), all = week(hours), on = end => DAYS.filter(day => all[day].some(times => times[end] % 1440 === old % 1440)), opens = on(0), closes = on(1);
  if (!opens.length && !closes.length) return null;
  if (opens.length && closes.length) return nothing(`${given} is when you close ${sayDays(closes)}, and when you open ${sayDays(opens)}. Which one is changing?`, 'Ask the owner, then give the whole week as it will be: {"hours":[...]}.');
  const moved = hours.map(rule => rule.replace(/(\d{1,2}:\d\d)-(\d{1,2}:\d\d)$/, (_, a, z) => [a, z].map(one => (minutesOf(one.padStart(5, '0')) % 1440 === old % 1440 ? inShape(now, '00:00') : one)).join('-')));
  // 5pm to 5am is a slip far more often than a night shift.
  const late = rules => rules.filter(rule => /\d$/.test(rule)).filter(rule => { const [a, z] = /(\d{1,2}:\d\d)-(\d{1,2}:\d\d)$/.exec(rule).slice(1).map(one => minutesOf(one.padStart(5, '0'))); return z <= a; }).length; if (late(moved) > late(hours)) return nothing(`With ${next}, you'd close before you open. Is ${next} right?`, 'Ask the owner, then give the whole week as it will be: {"hours":[...]}.');
  return changeHours(project, moved);
}
/** Asks about the typed lines, builds, and puts together what to tell the owner. */
export async function report(project, finish, say, hint = '') {
  const asked = await settle(project), built = finish(), shows = built?.shows ? tell(project, built.shows) : undefined;
  return {
    ok: !built?.failed, say: [...say, ...asked.say], ...(shows && { shows }), ...(asked.ask.length && { ask: asked.ask }), ...(asked.quotes.length && { quotes: asked.quotes }), ...(asked.theirs.length && { theirs: asked.theirs }),
    next: [built?.failed ? `The site didn't build: ${built.failed} Put that right and build it again.` : built ? `Read the owner every line in "shows": it's what now reads differently on the finished pages${built.others ? ', with anything else changed since the last build' : ''}.` : 'Build the site, then show the owner each page that says it.',
      shows?.some(line => !/What Google is told/.test(line) && /\([^)]*(?:day|closed)[^)]*\)/.test(line.split('is now').pop())) && 'Where a line now carries a day in brackets, reword it so it reads well, with the times still from `facts`.', asked.next, hint, 'Look at each page on a phone, to see nothing wrapped badly.'].filter(Boolean).join(' '),
  };
}

export async function changeHours(project, hours) {
  if (!Array.isArray(hours) || hours.some(rule => typeof rule !== 'string')) fail('Give the whole week as it is now: {"hours":["Mo-Th 07:00-17:00","Fr 07:00-15:00"]}. A day left out is closed.');
  try { week(hours); } catch (error) { fail(error.message); }
  if (!readsShut(project)) { const by = [...shutDays(hours)].filter(([, said]) => said === 'by appointment').map(([day]) => day); if (by.length) fail(`This site was made by an earlier Palate, and its hours list would show ${sayDays(by)} as closed. Nothing was changed. Ask the owner if they'd like a line under the list: ${sayDays(by)} ${by.length === 1 ? 'is' : 'are'} by appointment only.`); hours = hours.filter(rule => /\d/.test(rule)); }
  const site = await readRecord(project), before = site.business?.hours || [], whole = rules => [week(rules), [...shutDays(rules)].sort()];
  if (same(whole(before), whole(hours))) return { ok: true, say: [`Those are already the hours: ${sentence(hours) || 'none given'}. Nothing was changed.`] };
  const finish = around(project); if (!setRecord(project, 'hours', hours)) fail("There's no \"hours\" line in src/site.ts, so the hours can't be changed in one place."); if (before.length) note(project, { hours: before });
  return report(project, finish, [`Your hours are now ${sentence(hours) || 'not shown'}.`, ...(before.length ? [`They were ${sentence(before)}.`] : [])], 'Remind the owner that a Google Business Profile has its own hours, and that they change those there.');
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
  const pages = filesOf(project).map(file => fs.readFileSync(path.join(project, file), 'utf8')), byItself = pages.some(text => /launch\/Hours\.astro/.test(text) && [...text.matchAll(/<Hours\b[^>]*>/g)].some(([tag]) => !/only=.?.?now/.test(tag))), byHand = pages.some(text => /hours\.otherDays/.test(text)), shown = byItself || byHand;
  const say = [...added.map(day => `${day.day} is now ${day.time === 'closed' ? 'closed' : day.time}${day.why ? ` (${day.why})` : ''}. Every other day stays the same${byItself && !byHand ? ', and it comes down by itself afterwards' : ''}.`), ...back.map(date => `${special([`${date} closed`])[0].day} is back to your usual hours.`)];
  if (!shown) say.push('Search engines will be told, but no page on your site lists it yet.'); else if (byHand && added.length) say.push('It has to be taken down afterwards. Shall I remind you?');
  return report(project, finish, say, `${added.length ? `Read the day back to the owner before you publish: ${added.map(day => day.day).join(', ')}. ` : ''}${shown ? '' : 'Put <Hours /> from src/launch/Hours.astro on the page with the hours, then build. '}Remind the owner to add the day to their Google Business Profile too.`);
}

export async function changePrice(project, thing, to) {
  const site = await readRecord(project), prices = site.business?.prices || [], next = String(to || '').trim();
  if (!amountOf(next) || amountOf(next) !== next) fail('Give the new price like this: {"price":"Blocked drain","to":"$195"}.');
  const mine = prices.filter(line => line.toLowerCase().includes(String(thing).toLowerCase()) && amountOf(line));
  if (mine.length !== 1) fail(mine.length ? `More than one price says "${thing}": ${mine.join('; ')}. Use more of the words.` : `There's no price for "${thing}". The prices are: ${prices.join('; ') || 'none yet'}.`);
  const [line] = mine, was = amountOf(line), finish = around(project); setRecord(project, 'prices', prices.map(one => (one === line ? line.replace(was, next) : one))); if (thingOf(line)) note(project, { price: thingOf(line), was });
  return report(project, finish, [`${line} is now ${line.replace(was, next)}.`]);
}
