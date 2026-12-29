// Opening hours, said the way people say them: the part every page, label and command shares.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as hours from '../../templates/live-astro-project/src/launch/hours.mjs';
import { changeHours } from '../live/open/change.mjs';
import { finished, read, room, write } from './lib/keep-site.mjs';

const usual = ['Mo-Fr 07:00-17:00', 'Sa 08:00-12:00'];
const at = (text, zone = 'Australia/Sydney', rules = usual, days = []) => hours.rightNow(rules, days, new Date(text), zone).text;

test('with only its open days given, or the closed ones written down as well, it reads as it always has', () => {
  // What each printed before a closed day could be written: rows, closing times on Monday to Friday, then Sunday at 10am in Sydney.
  const was = [[['Mo-Su 09:00-17:00'], '', ['Every day: 9am to 5pm'], '5pm', 'Open until 5pm'], [usual, 'Su closed', ['Monday to Friday: 7am to 5pm', 'Saturday: 8am to 12pm', 'Sunday: closed'], '5pm', 'Closed, opens 7am tomorrow'], [['Mo-Th 07:00-17:00'], 'Fr-Su closed', ['Monday to Thursday: 7am to 5pm', 'Friday to Sunday: closed'], '5pm (closed Friday)', 'Closed, opens 7am tomorrow'], [['Tu,Th 09:00-12:00'], 'Mo,We,Fr-Su closed', ['Tuesday: 9am to 12pm', 'Thursday: 9am to 12pm', 'Monday: closed', 'Wednesday: closed', 'Friday to Sunday: closed'], 'closed (12pm Tuesday and Thursday)', 'Closed, opens 9am Tuesday']];
  for (const [open, shut, rows, closing, now] of was) for (const rules of [open, [...open, shut].filter(Boolean)]) { assert.deepEqual(hours.list(rules).map(row => `${row.days}: ${row.time}`), rows); assert.equal(hours.closes(rules, 'Mo-Fr'), closing); assert.equal(at('2026-12-12T23:00:00Z', undefined, rules), now); assert.equal(hours.sentence(rules), hours.sentence(open)); }
});
test('a day by appointment says so everywhere, and only when somebody wrote it', () => {
  const visit = ['Mo-Fr 07:00-17:00', 'Sa by appointment']; assert.deepEqual(hours.list(visit).map(row => `${row.days}: ${row.time}`), ['Monday to Friday: 7am to 5pm', 'Saturday: by appointment', 'Sunday: closed']); assert.equal(hours.sentence(visit), 'Monday to Friday 7am to 5pm, Saturday by appointment'); assert.equal(hours.closes(visit, 'Fr-Sa'), '5pm (by appointment Saturday)');
  assert.equal(at('2026-12-12T00:00:00Z', undefined, visit), 'By appointment today'); assert.equal(at('2026-12-12T00:00:00Z', undefined, visit, ['2026-12-12 closed']), 'Closed, opens 7am Monday', 'a one-off day still wins');
  for (const bad of ['Xx closed', 'Su shut', 'Sunday closed']) assert.throws(() => hours.week([bad]), /isn't/, bad);
});
test('an owner\'s answer about a closed day is kept, and an older site keeps the hours it can read', async t => {
  const project = await finished(room(t)); await changeHours(project, ['Mo-Fr 08:00-16:00', 'Su closed']); assert.match(read(project, 'src/site.ts'), /'Mo-Fr 08:00-16:00', 'Su closed'/, 'a change, though nothing on the page moves'); assert.match((await changeHours(project, ['Mo-Fr 08:00-16:00', 'Sa by appointment', 'Su closed'])).say[0], /now Monday to Friday 8am to 4pm, Saturday by appointment\./);
  const older = await finished(room(t)); write(older, 'src/launch/hours.mjs', read(older, 'src/launch/hours.mjs').replaceAll('by appointment', 'x')); await assert.rejects(changeHours(older, ['Mo-Fr 08:00-16:00', 'Sa by appointment']), /earlier Palate, and its hours list would show Saturday as closed\. Nothing was changed\. Ask the owner if they'd like a line under the list: Saturday is by appointment only\.$/); assert.match(read(older, 'src/site.ts'), /hours: \['Mo-Fr 08:00-16:00'\]/); await changeHours(older, ['Mo-Th 08:00-16:00', 'Fr-Su closed']); assert.match(read(older, 'src/site.ts'), /hours: \['Mo-Th 08:00-16:00'\]/);
});
test('rules read as people say them, whatever shape they come in', () => {
  assert.equal(hours.sentence(usual), 'Monday to Friday 7am to 5pm, Saturday 8am to 12pm');
  assert.deepEqual(hours.list(usual).at(-1), { days: 'Sunday', time: 'closed' });
  assert.equal(hours.sentence(['Mo,We 09:30-12:00', 'Mo,We 13:00-17:30']), 'Monday 9:30am to 12pm and 1pm to 5:30pm, Wednesday 9:30am to 12pm and 1pm to 5:30pm');
  assert.equal(hours.sentence(['Mo-Su 00:00-24:00']), 'Every day open 24 hours'); assert.equal(at('2026-12-14T02:00:00Z', undefined, ['Mo-Su 00:00-24:00']), 'Open 24 hours');
  assert.equal(hours.sayDays(['Sa', 'Su']), 'Saturday and Sunday');
  assert.deepEqual(hours.daysIn('Fr-Mo'), ['Fr', 'Sa', 'Su', 'Mo']);
  assert.deepEqual(hours.list([]), []); assert.equal(hours.closes([]), '');
});

test('one day that differs is said, never hidden behind the others', () => {
  const early = ['Mo-Th 07:00-17:00', 'Fr 07:00-15:00'];
  assert.equal(hours.closes(early, 'Mo-Fr'), '5pm (3pm Friday)'); assert.equal(hours.opens(early, 'Mo-Fr'), '7am');
  assert.equal(hours.closes(early, 'Fr'), '3pm'); assert.equal(hours.closes(['Mo-Th 07:00-17:00'], 'Mo-Fr'), '5pm (closed Friday)');
});

test('"open now" goes by the time at the business, not on the visitor\'s phone', () => {
  assert.equal(at('2026-12-14T02:00:00Z'), 'Open until 5pm'); // 1pm Monday in Sydney
  assert.equal(at('2026-12-14T06:00:00Z'), 'Closed, opens 7am tomorrow'); // on the dot of closing
  assert.equal(at('2026-12-13T19:59:00Z'), 'Opens at 7am'); assert.equal(at('2026-12-13T20:00:00Z'), 'Open until 5pm');
  assert.equal(at('2026-12-12T02:00:00Z'), 'Closed, opens 7am Monday'); // Saturday 1pm
  assert.equal(at('2026-12-14T06:30:00Z', 'Australia/Perth'), 'Open until 5pm', 'Perth has no daylight saving and is three hours behind');
  assert.equal(hours.zoneOf({ address: { state: 'qld' } }), 'Australia/Brisbane'); assert.equal(hours.zoneOf({ address: { state: '' } }), '', 'an unknown place claims nothing');
});

test('a one-off day wins over the usual rule, and a holiday is skipped to the next opening', () => {
  const days = ['2026-12-25 closed Christmas Day', '2026-12-24 07:00-12:00 Christmas Eve', '2026-12-28 closed'];
  assert.equal(at('2026-12-24T00:00:00Z', undefined, usual, days), 'Open until 12pm');
  assert.equal(at('2026-12-24T03:00:00Z', undefined, usual, days), 'Closed, opens 8am Saturday');
  assert.equal(at('2026-12-26T03:00:00Z', undefined, usual, days), 'Closed, opens 7am Tuesday');
  assert.deepEqual(hours.special(days).map(day => `${day.day}: ${day.time} ${day.why}`), ['Thursday 24 December: 7am to 12pm Christmas Eve', 'Friday 25 December: closed Christmas Day', 'Monday 28 December: closed ']);
});

test('a day more than six off is given its date, so nobody comes a week early', () => {
  const shut = ['2026-12-28 closed', ...Array.from({ length: 14 }, (_, n) => `${n < 3 ? `2026-12-${29 + n}` : `2027-01-${String(n - 2).padStart(2, '0')}`} closed`)], week = ['Mo-Su 09:00-17:00'];
  assert.equal(at('2026-12-29T01:00:00Z', undefined, week, shut), 'Closed, opens 9am Tuesday 12 January'); assert.equal(at('2027-01-05T01:00:00Z', undefined, week, shut), 'Closed, opens 9am Tuesday 12 January', 'seven days off is the same weekday as today'); assert.equal(at('2027-01-06T01:00:00Z', undefined, week, shut), 'Closed, opens 9am Tuesday', 'six is not'); assert.equal(at('2027-01-11T01:00:00Z', undefined, week, shut), 'Closed, opens 9am tomorrow');
  const long = Array.from({ length: 40 }, (_, n) => `${new Date(Date.UTC(2027, 0, 1 + n)).toISOString().slice(0, 10)} closed`); assert.equal(at('2027-01-02T01:00:00Z', undefined, week, long), 'Closed, opens 9am Wednesday 10 February');
});
test('the clocks changing never moves the hours or the day', () => {
  // Sydney goes back at 3am on 4 April 2027 and forward at 2am on 3 October 2027.
  assert.equal(at('2027-04-02T20:59:00Z', undefined, ['Sa-Su 08:00-12:00']), 'Opens at 8am'); assert.equal(at('2027-04-03T21:59:00Z', undefined, ['Sa-Su 08:00-12:00']), 'Opens at 8am'); assert.equal(at('2027-04-03T22:00:00Z', undefined, ['Sa-Su 08:00-12:00']), 'Open until 12pm');
  assert.equal(at('2027-10-02T21:00:00Z', undefined, ['Sa-Su 08:00-12:00']), 'Open until 12pm'); assert.equal(at('2027-03-14T15:00:00Z', 'America/Vancouver', ['Su 08:00-12:00']), 'Open until 12pm');
  assert.equal(hours.today({ timeZone: 'America/Vancouver' }, new Date('2026-12-31T01:00:00Z')), '2026-12-30'); assert.equal(hours.today({ timeZone: 'Pacific/Kiritimati' }, new Date('2026-12-30T11:00:00Z')), '2026-12-31'); assert.equal(hours.today({ address: { state: 'WA', country: 'Australia' } }, new Date('2026-12-30T16:30:00Z')), '2026-12-31');
});
test('a state shared with another country says nothing about the time by itself', () => {
  const zone = (address, more = {}) => hours.zoneOf({ address, ...more });
  assert.equal(zone({ state: 'WA', country: 'USA' }), ''); assert.equal(zone({ state: 'WA', country: 'United States' }), ''); assert.equal(zone({ state: 'WA', postcode: '98101' }), ''); assert.equal(zone({ state: 'WA' }), ''); assert.equal(zone({ state: 'NT', postcode: 'X1A 2N2' }), ''); assert.equal(zone({ state: 'WA' }, { telephone: '(206) 555-0142' }), ''); assert.equal(zone({ state: 'SA', country: 'South Africa' }), '');
  for (const address of [{ state: 'WA', country: 'AU' }, { state: 'WA', country: 'australia' }, { state: 'wa', postcode: '6000' }]) assert.equal(zone(address), 'Australia/Perth'); assert.equal(zone({ state: 'WA' }, { telephone: '08 5550 0142' }), 'Australia/Perth'); assert.equal(zone({ state: 'WA', country: 'USA' }, { timeZone: 'America/Los_Angeles' }), 'America/Los_Angeles');
  assert.equal(hours.zoneOf({ timeZone: 'Perth time', address: { state: 'VIC' } }), 'Australia/Melbourne', 'a zone nobody has heard of is not used'); assert.equal(hours.zoneOf({ timeZone: 'nonsense' }), ''); assert.equal(hours.dialled('(206) 555-0142', { state: 'WA', country: 'USA' }), '2065550142'); assert.equal(hours.dialled('08 5550 0142', { state: 'WA' }), '+61855500142');
});

test('open past midnight belongs to the night it started', () => {
  const late = ['Fr-Sa 18:00-02:00'];
  assert.equal(at('2026-12-18T14:30:00Z', undefined, late), 'Open until 2am'); // 1.30am Saturday
  assert.equal(at('2026-12-18T15:00:00Z', undefined, late), 'Opens at 6pm');
  assert.equal(hours.sentence(late), 'Friday and Saturday 6pm to 2am');
});

test('a rule nobody can read is refused, and never guessed at', () => {
  for (const bad of ['weekdays 9-5', 'Mo-Fr 9am-5pm', 'Mo-Fr 07:00-25:00', 'Xx 07:00-17:00', 'Mo-Fr 09:00-09:00']) assert.throws(() => hours.week([bad]), /isn't/, bad);
  for (const bad of ['2026-02-30 closed', 'Christmas closed', '2026-12-24 noon']) assert.throws(() => hours.special([bad]), /isn't/, bad);
});
