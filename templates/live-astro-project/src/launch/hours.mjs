// Opening hours, read from the rules in src/site.ts and said the way people say them. The pages, the
// labels search engines read and Palate's own commands all use this, so they can't disagree.
//   a rule          'Mo-Fr 07:00-17:00', 'Sa 08:00-12:00', 'Mo,We 09:00-12:00', 'Sa by appointment', 'Su closed'. A day left out shows as closed
//   a one-off day   '2026-12-24 07:00-12:00 Christmas Eve', '2026-12-25 closed Christmas Day'
export const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Where a business is says what time it is there, for the states that keep one time. */
const ZONES = /** @type {Record<string, string>} */ ({ NSW: 'Australia/Sydney', ACT: 'Australia/Sydney', VIC: 'Australia/Melbourne', TAS: 'Australia/Hobart', QLD: 'Australia/Brisbane', SA: 'Australia/Adelaide', NT: 'Australia/Darwin', WA: 'Australia/Perth' });

/** @param {string} text */
const minutes = text => { const [hour, minute] = text.split(':').map(Number); return hour <= 24 && minute < 60 ? hour * 60 + minute : NaN; };
/** 1020 becomes '5pm'. @param {number} at */
export function clock(at) {
  const time = at % 1440, hour = Math.floor(time / 60), minute = time % 60;
  if (!time) return 'midnight';
  return `${hour % 12 || 12}${minute ? `:${String(minute).padStart(2, '0')}` : ''}${hour < 12 ? 'am' : 'pm'}`;
}
/** The days a rule covers. 'Mo-Fr' or 'Mo,We'; a range can run over the weekend. @param {string} text @returns {string[]} */
export function daysIn(text) {
  return text.split(',').flatMap(part => {
    const [from, to = from] = part.trim().split('-').map(day => DAYS.indexOf(day.trim()));
    if (from < 0 || to < 0) throw new Error(`"${text}" isn't a day or a range of days, like Mo-Fr or Sa.`);
    return Array.from({ length: ((to - from + 7) % 7) + 1 }, (_, step) => DAYS[(from + step) % 7]);
  });
}
/** @param {string} text @returns {[number, number]} */
function period(text) {
  const found = /^(\d{1,2}:\d\d)-(\d{1,2}:\d\d)$/.exec(text), opens = minutes(found?.[1] ?? 'x'), closes = minutes(found?.[2] ?? 'x');
  if (Number.isNaN(opens) || Number.isNaN(closes) || opens === closes) throw new Error(`"${text}" isn't an opening and a closing time, like 07:00-17:00.`);
  return [opens, closes < opens ? closes + 1440 : closes]; // open past midnight
}
/** A rule for days with no times of their own. */
const SHUT = /^\s*([A-Za-z,\s-]+?)\s+(closed|by appointment)\s*$/i;
/** Every day's opening times, in order. @param {readonly string[]} rules @returns {Record<string, [number, number][]>} */
export function week(rules) {
  const out = /** @type {Record<string, [number, number][]>} */ (Object.fromEntries(DAYS.map(day => [day, []])));
  for (const rule of rules) {
    const shut = SHUT.exec(rule); if (shut) { daysIn(shut[1]); continue; }
    const found = /^\s*([A-Za-z,\s-]+?)\s+(\S+)\s*$/.exec(rule);
    if (!found) throw new Error(`"${rule}" isn't an opening hours rule. Write it like Mo-Fr 07:00-17:00.`);
    for (const day of daysIn(found[1])) out[day].push(period(found[2]));
  }
  for (const day of DAYS) out[day].sort((a, b) => a[0] - b[0]);
  return out;
}
/** What the record says of each day without times: 'closed' or 'by appointment'. @param {readonly string[]} rules */
export function shutDays(rules) {
  const all = week(rules), out = /** @type {Map<string, string>} */ (new Map());
  for (const rule of rules) { const shut = SHUT.exec(rule); if (shut) for (const day of daysIn(shut[1])) if (!all[day].length) out.set(day, shut[2].toLowerCase()); }
  return out;
}
/** @param {readonly string[]} list */
const and = list => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
/** 'Monday to Friday'. @param {readonly string[]} days */
export function sayDays(days) {
  const at = DAYS.map((day, index) => (days.includes(day) ? index : -1)).filter(index => index >= 0), runs = /** @type {number[][]} */ ([]);
  if (at.length === 7) return 'Every day';
  for (const index of at) { const run = runs[runs.length - 1]; if (run && run[run.length - 1] === index - 1) run.push(index); else runs.push([index]); }
  return and(runs.flatMap(run => (run.length > 2 ? [`${NAMES[run[0]]} to ${NAMES[run[run.length - 1]]}`] : run.map(index => NAMES[index]))));
}
/** @param {readonly [number, number][]} times */
const allDay = times => times.length === 1 && times[0][1] - times[0][0] === 1440;
/** @param {readonly [number, number][]} times */
const sayTimes = times => (allDay(times) ? 'open 24 hours' : times.length ? and(times.map(([from, to]) => `${clock(from)} to ${clock(to)}`)) : 'closed');
/** One line for each run of days that share the same hours, closed days last of all. @param {readonly string[]} rules */
export function list(rules) {
  if (!rules.length) return [];
  const all = week(rules), shut = shutDays(rules), groups = /** @type {{ keys: string[], time: string }[]} */ ([]);
  for (const day of DAYS) { const time = shut.get(day) || sayTimes(all[day]), last = groups[groups.length - 1]; if (last?.time === time) last.keys.push(day); else groups.push({ keys: [day], time }); }
  return [...groups.filter(group => group.time !== 'closed'), ...groups.filter(group => group.time === 'closed')].map(group => ({ days: sayDays(group.keys), time: group.time }));
}
/** @param {readonly string[]} rules */
export const sentence = rules => list(rules).filter(row => row.time !== 'closed').map(row => `${row.days} ${row.time}`).join(', ');

/** The opening or closing time on some days. When they aren't all the same, the odd ones out follow in
 * brackets: '5pm (3pm Friday)'. @param {readonly string[]} rules @param {string} days @param {0 | 1} end */
function edge(rules, days, end) {
  const all = week(rules), shut = shutDays(rules), asked = days ? daysIn(days) : DAYS.filter(day => all[day].length), said = new Map();
  for (const day of asked) { const times = all[day], text = times.length ? clock(times[end ? times.length - 1 : 0][end]) : shut.get(day) || 'closed'; said.set(text, [...(said.get(text) || []), day]); }
  const [main, ...others] = [...said].sort((a, b) => b[1].length - a[1].length);
  return main ? `${main[0]}${others.length ? ` (${others.map(([text, which]) => `${text} ${sayDays(which)}`).join(', ')})` : ''}` : '';
}
/** @param {readonly string[]} rules @param {string} [days] */
export const opens = (rules, days = '') => edge(rules, days, 0);
/** @param {readonly string[]} rules @param {string} [days] */
export const closes = (rules, days = '') => edge(rules, days, 1);

/** Days that are different, once each, in order. @param {readonly string[]} days */
export function special(days) {
  return days.map(day => {
    const found = /^(\d{4})-(\d\d)-(\d\d)\s+(closed|\S+-\S+)(?:\s+(.+))?$/.exec(day.trim()), date = found && new Date(Date.UTC(+found[1], +found[2] - 1, +found[3]));
    if (!found || !date || date.getUTCDate() !== +found[3]) throw new Error(`"${day}" isn't a one-off day. Write it like 2026-12-24 07:00-12:00 Christmas Eve, or 2026-12-25 closed Christmas Day.`);
    const times = found[4] === 'closed' ? [] : [period(found[4])], key = `${found[1]}-${found[2]}-${found[3]}`;
    return { date: key, times, why: found[5] || '', day: `${NAMES[(date.getUTCDay() + 6) % 7]} ${+found[3]} ${MONTHS[+found[2] - 1]}`, time: sayTimes(times) };
  }).sort((a, b) => a.date.localeCompare(b.date));
}

/** What day and time it is at the business. @param {Date} now @param {string} zone */
export function there(now, zone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(now).map(part => [part.type, part.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, at: Number(parts.hour) * 60 + Number(parts.minute) };
}
/** @param {string} date @param {number} step */
const shift = (date, step) => new Date(Date.parse(`${date}T00:00:00Z`) + step * 864e5).toISOString().slice(0, 10);
/** 'Open until 5pm', 'Opens at 7am' or 'Closed, opens 7am Monday'. @param {readonly string[]} rules @param {readonly string[]} days @param {Date} now @param {string} zone */
export function rightNow(rules, days, now, zone) {
  const all = week(rules), odd = new Map(special(days).map(day => [day.date, day])), { date, at } = there(now, zone);
  /** @param {string} on */
  const on = on => odd.get(on)?.times ?? all[DAYS[(new Date(`${on}T00:00:00Z`).getUTCDay() + 6) % 7]];
  const late = on(shift(date, -1)).find(([, to]) => at < to - 1440), open = late ? /** @type {const} */ ([0, late[1]]) : on(date).find(([from, to]) => at >= from && at < to);
  if (open && allDay(on(date))) return { open: true, text: 'Open 24 hours' };
  if (open) return { open: true, text: `Open until ${clock(open[1])}` };
  const later = on(date).find(([from]) => from > at); if (later) return { open: false, text: `Opens at ${clock(later[0])}` };
  if (!odd.has(date) && shutDays(rules).get(DAYS[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7]) === 'by appointment') return { open: false, text: 'By appointment today' };
  for (let step = 1; step < 100; step++) {
    const next = shift(date, step), [first] = on(next), day = new Date(`${next}T00:00:00Z`), name = NAMES[(day.getUTCDay() + 6) % 7];
    // 'Monday' is the next one. Any later Monday needs its date.
    if (first) return { open: false, text: `Closed, opens ${clock(first[0])} ${step === 1 ? 'tomorrow' : step < 7 ? name : `${name} ${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]}`}` };
  }
  return { open: false, text: 'Closed' };
}
/** Is the business in Australia? A state alone settles it only where no other country has one by that name: WA is
 * Washington too, and NT is in Canada. @param {{ state?: string, country?: string, postcode?: string }} address @param {string} telephone */
function australian({ state = '', country = '', postcode = '' }, telephone) {
  if (country.trim()) return /^(?:au|aus|australia)$/i.test(country.trim());
  if (!(state.toUpperCase() in ZONES) || (postcode && !/^\s*\d{4}\s*$/.test(postcode)) || /^\s*\+(?!\s*61)/.test(telephone)) return false;
  return !/^(?:WA|NT)$/i.test(state) || Boolean(postcode) || /^(?:\+61|0)/.test(telephone.replace(/[^\d+]/g, ''));
}
/** The number a phone dials. An Australian one gets its country code, so it works from anywhere. Any other is dialled as it's written.
 * @param {string} text @param {{ state?: string, country?: string, postcode?: string }} [address] */
export function dialled(text, address = {}) {
  const digits = text.replace(/[^\d+]/g, '');
  return digits.startsWith('0') && australian(address, text) ? `+61${digits.slice(1)}` : digits;
}
/** The time zone the business keeps, or '' when nobody has said. @param {{ timeZone?: string, telephone?: string, address?: { state?: string, country?: string, postcode?: string } }} business */
export function zoneOf(business) {
  try { if (business.timeZone) return new Intl.DateTimeFormat('en', { timeZone: business.timeZone }).resolvedOptions().timeZone && business.timeZone; } catch { /* not a time zone */ }
  const address = business.address || {}; return australian(address, business.telephone || '') ? ZONES[(address.state || '').toUpperCase()] || '' : '';
}
/** Today's date where the business is, or on this computer when nobody has said where that is. @param {Parameters<typeof zoneOf>[0]} business */
export const today = (business, now = new Date()) => there(now, zoneOf(business) || Intl.DateTimeFormat().resolvedOptions().timeZone).date;
