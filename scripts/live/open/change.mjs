// Opening hours, one-off days and prices: change the record once, and every page that says it follows.
// Copies typed by hand are made to read the record first. What can't be settled is listed, never guessed.
import fs from 'node:fs';
import path from 'node:path';
import { fail } from '../project.mjs';
import { readSource, lineAt } from '../drift/parse.mjs';
import { DAYS, week, special, sentence } from './hours.mjs';
import { RECORD, readRecord, setRecord } from './record.mjs';
import { TIME, inShape, minutesOf, pageFiles, swapTyped, timesIn } from './wording.mjs';
import { around, tell } from './shown.mjs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const time = at => `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
/** `{"from":"5pm","to":"4pm"}` means the hours when the record opens or closes then. Otherwise null. */
export async function asHours(project, { from, to }) {
  const whole = new RegExp(`^${TIME}$`, 'i'); if (!whole.test(String(from).trim()) || !whole.test(String(to).trim()) || !fs.existsSync(path.join(project, RECORD))) return null;
  const { hours = [] } = (await readRecord(project)).business || {}, [old, next] = [from, to].map(text => minutesOf(String(text).trim()));
  const moved = hours.map(rule => rule.replace(/(\d{1,2}:\d\d)-(\d{1,2}:\d\d)$/, (_, opens, closes) => [opens, closes].map(one => (minutesOf(one.padStart(5, '0')) === old ? time(next) : one)).join('-')));
  return same(moved, hours) ? null : moved;
}

/** Changes the times still typed out by hand, each in its own shape. The ones that could mean two things come back. */
function changeTyped(project, before, after) {
  const was = week(before), now = week(after), edge = (all, day, end) => { const times = all[day]; return times.length ? times[end ? times.length - 1 : 0][end] : null; };
  const changed = [], ask = [];
  for (const file of [RECORD, ...pageFiles(project)]) {
    let text = fs.readFileSync(path.join(project, file), 'utf8'); const own = file === RECORD, edits = [];
    // In the record itself only the sentences count: the summary, the description.
    const spans = own ? readSource(file, text).code.filter(token => token.type === 'string' && /\s/.test(token.value) && !/^(?:[A-Z][a-z]\S*\s\S*\d:\d\d-|\d{4}-\d\d)/.test(token.value)).map(token => [token.start + 1, token.value]) : [[0, text]];
    for (const [from, words] of spans) for (const item of timesIn(words, before)) {
      const start = from + item.index, line = lineAt(text, start), said = words.slice(Math.max(0, item.index - 60), item.index + item.text.length + 30).replace(/\s+/g, ' ').trim();
      if (item.sure) {
        const next = new Set(item.days.map(day => edge(now, day, item.end)));
        if (item.days.every(day => edge(now, day, item.end) === edge(was, day, item.end))) continue; // these days haven't moved
        if (next.size === 1 && !next.has(null)) { edits.push({ start, end: start + item.text.length, text: inShape([...next][0], item.text) }); changed.push({ file, line, was: item.text }); continue; }
      }
      const moved = DAYS.some(day => [0, 1].some(end => edge(was, day, end) !== null && edge(was, day, end) % 1440 === minutesOf(item.text) % 1440 && edge(now, day, end) !== edge(was, day, end)));
      if (moved) ask.push({ file, line, words: said });
    }
    for (const edit of edits.sort((a, b) => b.start - a.start)) text = text.slice(0, edit.start) + edit.text + text.slice(edit.end);
    if (edits.length) fs.writeFileSync(path.join(project, file), text);
  }
  return { changed, ask };
}
/** Builds, and puts together what to tell the owner. */
function report(project, finish, say, { swapped = [], changed = [], ask = [], hint } = {}) {
  const built = finish(), shows = built?.shows ? tell(project, built.shows) : undefined;
  return {
    ok: !built?.failed, say, ...(shows && { shows }), ...(swapped.length && { nowReads: swapped }), ...(changed.length && { changed }), ...(ask.length && { ask }),
    next: [built?.failed ? `The site didn't build: ${built.failed} Put that right and build it again.` : built ? `Read the owner every line in "shows": it's what now reads differently on the finished pages${built.others ? ', with anything else changed since the last build' : ''}.` : 'Build the site, then show the owner each page that says it.',
      shows?.some(line => !/What Google is told/.test(line) && /\([^)]*(?:day|closed)[^)]*\)/.test(line.split('is now').pop())) && 'Where a line now carries a day in brackets, reword it so it reads well, with the times still from `facts`.',
      ask.length && 'The lines in "ask" say one of the old times and may mean something else. Read each one, and change it or leave it. If you can\'t tell, ask the owner.', hint, 'Look at each page on a phone, to see nothing wrapped badly.'].filter(Boolean).join(' '),
  };
}

export async function changeHours(project, hours) {
  if (!Array.isArray(hours) || hours.some(rule => typeof rule !== 'string')) fail('Give the whole week as it is now: {"hours":["Mo-Th 07:00-17:00","Fr 07:00-15:00"]}. A day left out is closed.');
  try { week(hours); } catch (error) { fail(error.message); }
  const site = await readRecord(project), before = site.business?.hours || [];
  if (same(week(before), week(hours))) return { ok: true, say: [`Those are already the hours: ${sentence(hours) || 'none given'}. Nothing was changed.`] };
  const finish = around(project), { swapped } = swapTyped(project, site), typed = changeTyped(project, before, hours);
  if (!setRecord(project, 'hours', hours)) fail(`There's no "hours" line in ${RECORD}, so the hours can't be changed in one place.`);
  return report(project, finish, [`Your hours are now ${sentence(hours) || 'not shown'}.`, ...(before.length ? [`They were ${sentence(before)}.`] : [])], { swapped, ...typed, hint: "Remind the owner that a Google Business Profile has its own hours, and that they change those there." });
}

const usual = /^(\d{4}-\d\d-\d\d)\s+(?:usual|normal)\b/;
export async function changeDay(project, given) {
  const days = [given].flat().map(String), today = new Date().toISOString().slice(0, 10), back = days.map(day => usual.exec(day)?.[1]).filter(Boolean);
  let added; try { added = special(days.filter(day => !usual.test(day))); } catch (error) { fail(error.message); }
  const old = added.find(day => day.date < today); if (old) fail(`${old.day} has already been. No change was made.`);
  const site = await readRecord(project), now = site.business?.otherDays;
  if (!Array.isArray(now)) fail('This site was made before one-off days had a place of their own. Say it on the page that shows the hours, and take it down afterwards.');
  const finish = around(project), dates = [...back, ...added.map(day => day.date)], keep = now.filter(day => day.slice(0, 10) >= today && !dates.includes(day.slice(0, 10)));
  setRecord(project, 'otherDays', [...keep, ...days.filter(day => !usual.test(day))].sort());
  const shown = pageFiles(project).some(file => /launch\/Hours\.astro|hours\.otherDays/.test(fs.readFileSync(path.join(project, file), 'utf8')));
  const say = [...added.map(day => `${day.day} is now ${day.time === 'closed' ? 'closed' : day.time}${day.why ? ` (${day.why})` : ''}. Every other day stays the same, and it comes down by itself afterwards.`), ...back.map(date => `${special([`${date} closed`])[0].day} is back to your usual hours.`)];
  if (!shown) say.push('Search engines have been told, but no page on your site shows it yet.');
  return report(project, finish, say, { hint: `${shown ? '' : 'Put <Hours /> from src/launch/Hours.astro on the page with the hours, then build. '}Remind the owner to add the day to their Google Business Profile too.` });
}

export async function changePrice(project, thing, to) {
  const site = await readRecord(project), prices = site.business?.prices || [], money = /[$£€]\s?\d[\d,.]*(?<=\d)/;
  if (!money.test(String(to || '')) || String(to).trim() !== money.exec(String(to))[0]) fail('Give the new price like this: {"price":"Blocked drain","to":"$195"}.');
  const mine = prices.filter(line => line.toLowerCase().includes(String(thing).toLowerCase()) && money.test(line));
  if (mine.length !== 1) fail(mine.length ? `More than one price says "${thing}": ${mine.join('; ')}. Use more of the words.` : `There's no price for "${thing}". The prices are: ${prices.join('; ') || 'none yet'}.`);
  const [line] = mine, was = money.exec(line)[0], finish = around(project), { swapped } = swapTyped(project, site), ask = [];
  setRecord(project, 'prices', prices.map(one => (one === line ? line.replace(was, to.trim()) : one)));
  // The same amount elsewhere may be another thing's price, so it is shown and never changed blind.
  const amount = new RegExp(`${was.replace(/[$.]/g, '\\$&')}(?![\\d,]*\\d|\\.\\d)`, 'g');
  for (const file of [RECORD, ...pageFiles(project)]) { const text = fs.readFileSync(path.join(project, file), 'utf8'); for (const match of text.matchAll(amount)) if (!(file === RECORD && prices.some(one => one !== line && text.slice(Math.max(0, match.index - one.length), match.index + one.length).includes(one)))) ask.push({ file, line: lineAt(text, match.index), words: text.slice(Math.max(0, match.index - 60), match.index + 30).replace(/\s+/g, ' ').trim() }); }
  return report(project, finish, [`${line} is now ${line.replace(was, to.trim())}.`], { swapped, ask });
}
