// What an old site can't be trusted on: facts that argue with each other, things whose day has passed, words nobody
// ever filled in. Each argument is settled the likeliest way, so a build with nobody to ask can carry on, and at most
// three go to the owner.
import { bare, flat, isFiller, quoted } from './old-page.mjs';
import { sayHours } from './old-facts.mjs';

const said = list => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`), where = pages => (pages.length > 3 ? `${pages.length} pages` : said(pages.map(page => (page === '/' ? 'the home page' : page))));
const says = one => (one.pages.length > 1 ? 'say' : 'says');
/** How sure the site is of one: every page's footer beats one old paragraph, and a contact page beats a story. */
const weight = fact => fact.pages.length + (fact.on.data ? 3 : 0) + (fact.on.footer || fact.on.header ? 2 : 0) + (fact.pages.some(page => /contact|visit|find/i.test(page)) ? 1.5 : 0);
const best = list => [...list].sort((a, b) => weight(b) - weight(a))[0];
const NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], clock = time => { const [h, m] = time.split(':').map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 || h === 24 ? 'am' : 'pm'}`; };
const day = value => (!value || !/\d/.test(value) ? value || 'nothing said' : value === '00:00-24:00' ? 'open all day' : said(value.split(',').map(one => one.split('-').map(clock).join(' to '))));

/** A week in Palate's own words, shut days and all. A day the page never mentioned isn't in it. */
export const wholeWeek = ({ rules, days = {} }) => [sayHours(rules), ...NAMES.map((name, one) => (days[one] && !/\d/.test(days[one]) ? `${name}: ${days[one]}` : '')).filter(Boolean)].join(', ');

/** Facts that can't all be true: [{ kind, what, use, not, question, otherwise }]. */
export function disagreements(facts) {
  const out = [], of = kind => facts.filter(one => one.kind === kind), add = (kind, list, question, otherwise, keep = best(list)) => out.push({ kind, what: list.map(one => ({ id: one.id, value: one.shown, pages: one.pages })), use: keep.id, not: list.filter(one => one !== keep).map(one => one.id), question: question(keep), otherwise: otherwise(keep) });
  const plain = one => !one.label || /^(?:(?:head )?office|phone|sales|bookings?)$/i.test(one.label), phones = of('phone').filter(plain); if (phones.length > 1 && !phones.every(one => one.pages.join() === phones[0].pages.join() && phones[0].pages.length > 1)) add('phone', phones, () => `Which phone number is right: ${phones.slice(0, 3).map(one => `${one.shown} (on ${where(one.pages)})`).join(', or ')}?`, keep => `Use ${keep.shown}, which is on ${where(keep.pages)}.`);
  // Two faxes, or two numbers for one person. Side by side on a page they're two lines. On pages that never meet, one is out of date.
  const jobs = new Map(); for (const one of of('phone')) if (!plain(one)) jobs.set(bare(one.label), [...(jobs.get(bare(one.label)) || []), one]);
  for (const list of jobs.values()) if (list.length > 1 && !list.some(one => list.some(other => other !== one && one.pages.some(page => other.pages.includes(page))))) add('phone', list, () => `The old site has more than one number marked ${quoted(list[0].label)}: ${said(list.slice(0, 3).map(one => `${one.shown} (on ${where(one.pages)})`))}. Which is right?`, keep => `Use ${keep.shown}, which is on ${where(keep.pages)}.`);
  const hours = of('hours'); if (hours.length > 1) { const keep = best(hours), other = hours.find(one => one !== keep && Object.keys(one.days).some(key => keep.days[key] !== undefined && keep.days[key] !== one.days[key])), key = other && Object.keys(other.days).find(one => keep.days[one] !== undefined && keep.days[one] !== other.days[one]); if (key) add('hours', hours.filter(one => one === keep || Object.keys(one.days).some(d => keep.days[d] !== undefined && keep.days[d] !== one.days[d])), () => `What are your hours now? For ${NAMES[key]}, ${where(keep.pages)} ${says(keep)} ${day(keep.days[key])}, and ${where(other.pages)} ${says(other)} ${day(other.days[key])}.`, () => `Use the hours on ${where(keep.pages)}: ${keep.rules.join(', ')}.`, keep); }
  // Two addresses side by side are two shops. Two that never meet are one that moved.
  const places = of('address'), alone = places.filter(one => !places.some(other => other !== one && one.pages.some(page => other.pages.includes(page)))); if (places.length > 1 && alone.length === places.length) add('address', places, () => `Where are you now: ${places.slice(0, 3).map(one => `${quoted(one.shown)} (on ${where(one.pages)})`).join(', or ')}?`, keep => `Use ${quoted(keep.shown)}.`);
  const things = new Map(); for (const one of of('price')) if (one.thing && !one.loose) things.set(bare(one.thing), [...(things.get(bare(one.thing)) || []), one]);
  for (const list of things.values()) if (new Set(list.map(one => one.amountKey)).size > 1 && !list.every(one => one.pages.join() === list[0].pages.join())) add('price', list, () => `What does ${quoted(list[0].thing)} cost now: ${list.slice(0, 3).map(one => `${one.shown} (on ${where(one.pages)})`).join(', or ')}?`, keep => `Use ${keep.shown}, and say so in your report.`);
  const years = of('claim').filter(one => /^(?:since |est\w*\.? |founded )/i.test(one.shown) || /^(?:established|founded)/i.test(one.shown)); const year = one => /(?:19|20)\d\d/.exec(one.shown)?.[0]; const firm = years.filter(one => !/\bregular\b/i.test(one.words || '') && /\b(?:we|our|us|established|est|founded|family|business|serving|trading|in business)\b/i.test(one.words || '')); if (new Set(firm.map(year)).size > 1) add('claim', firm, () => `Which year did you start: ${[...new Set(firm.map(year))].slice(0, 3).join(' or ')}?`, keep => `Use ${year(keep)}.`);
  return out;
}
const PASSED = /\b(?:christmas|xmas|easter|new year|holiday|summer|winter|autumn|spring|sale|offer|special|event|workshop|closed|closing|shut|until|ends?|expires?|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\b[^.!?\n]{0,40}\b(20\d\d)\b/i, SICK = /\bcovid|coronavirus|\bpandemic\b|social(?:ly)? distanc|lockdown/i, SOON = /\b(?:coming soon|under construction|watch this space|opening soon|launching soon)\b/i;
/** Things on the page whose day has passed, or that were never written: { stale: [{ page, words, why }], filler: [...] }. */
export function outOfDate(pages, now = new Date()) {
  const year = now.getFullYear(), stale = [], filler = [], soon = []; let copyright = 0;
  for (const page of pages) {
    const old = PASSED.exec(page.title); let told = false; if (old && Number(old[1]) < year) { stale.push({ page: page.key, words: page.title, why: `it's about ${old[1]}` }); told = true; }
    for (const block of page.blocks) { if (!block.text || block.hidden) continue; const text = flat(block.text), mark = /(?:©|\(c\)|copyright)\s*(?:20\d\d\s*[-–]\s*)?(20\d\d)/i.exec(text); if (mark && block.at === 'footer') copyright = Math.max(copyright, Number(mark[1]));
      if (isFiller(text)) filler.push({ page: page.key, words: text.slice(0, 80) }); else if (block.at === 'main' && !told) { const found = PASSED.exec(text); if (found && Number(found[1]) < year && !/\b(?:since|established|founded|built|opened|published|posted|updated|reviewed|effective|won|award|completed|graduated|joined|born|©|copyright)\b/i.test(text) && !/^\/(?:blog|news|journal|posts?|articles?)\/|legal|privacy|terms|polic/i.test(page.key)) { stale.push({ page: page.key, words: text.slice(0, 120), why: `it's about ${found[1]}` }); told = true; } else if (SICK.test(text)) { stale.push({ page: page.key, words: text.slice(0, 120), why: 'it\'s about the pandemic' }); told = true; } else if (SOON.test(text) && text.split(' ').length < 12) soon.push({ page: page.key, words: text.slice(0, 80) }); } }
  }
  return { stale, filler, soon, ...(copyright && copyright < year - 1 && { copyright }) };
}
export { where, said };
