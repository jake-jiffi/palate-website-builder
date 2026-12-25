// Change a fact once, everywhere. A phone number is written several ways on one site (as people read
// it, in the link that dials it, in the record search engines read), so it is matched by its digits.
import fs from 'node:fs';
import path from 'node:path';
import { fail, listFiles, readState } from '../project.mjs';
import { lineAt } from './parse.mjs';
import { scanSource, routeOf, isPage } from './source.mjs';
import { around, tell } from '../open/shown.mjs';
import { changeBare, changeDay, changeHours, changePrice, leftAlone } from '../open/change.mjs';
import { quotedIn } from '../open/whose.mjs';
import { readRecord } from '../open/record.mjs';

const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const digits = text => { const plain = text.replace(/\D/g, ''); return /^\s*\+/.test(text) ? { country: plain.slice(0, 2), rest: plain.slice(2) } : { country: '61', rest: plain.replace(/^0/, '') }; };
const isPhone = text => /^[\s+()\d.-]+$/.test(text) && text.replace(/\D/g, '').length >= 8;

/** Opening hours, a one-off day and a price have a line of their own in the record. Anything else is changed by its words. */
export async function changeFact(project, input) {
  if (input.hours !== undefined) return changeHours(project, input.hours);
  if (input.day !== undefined) return changeDay(project, input.day);
  if (input.price !== undefined) return changePrice(project, input.price, input.to);
  const bare = input.to !== undefined && await changeBare(project, input); if (bare) return bare;
  return changeWords(project, input, await readRecord(project).catch(() => null) || { name: '', business: {} });
}
function changeWords(project, input, site) {
  const from = String(input.from || '').trim(), to = input.to === undefined ? null : String(input.to).trim();
  if (!from) fail('Say which fact: {"from":"02 5550 0100","to":"02 5550 0199"}. Leave "to" out to see where it appears.');
  if (to !== null && !to) fail('The new value is empty. To remove a fact, edit the page that shows it.');
  const phone = isPhone(from); if (phone && to !== null && !isPhone(to)) fail(`${from} is a phone number and "${to}" is not. No change was made.`);
  if (!phone && from.length < (/^[$£€]/.test(from) ? 2 : 4)) fail(`"${from}" is too short to change safely everywhere. Give more of the words around it.`);
  // One everyday word is in the code as often as on the page. Changing it blind renames things that work.
  if (!phone && to !== null && /^[a-z]+$/.test(from)) fail(`"${from}" is an everyday word, so changing it everywhere would change the wrong things. Give the words around it.`);
  const old = digits(from), next = to && digits(to);
  const pattern = phone
    ? new RegExp(`(?<![\\d+])\\(?(?:\\+?${old.country}[\\s().-]*0?|0)?[\\s().-]*?${[...old.rest].join('[\\s().-]*')}(?!\\d)`, 'g')
    : new RegExp(`(?<![\\w@.$-])(?:${escape(from)}|${escape(from.replace(/&/g, '&amp;'))})(?![\\w@])`, 'g');
  const finish = to === null ? null : around(project), chosen = readState(project).selection?.optionId, files = [
    ...listFiles(path.join(project, 'src'), 'src').filter(file => !(file.startsWith('src/directions/') && !file.startsWith(`src/directions/${chosen}/`))),
    ...listFiles(path.join(project, 'public'), 'public'),
  ].filter(file => /\.(?:astro|[cm]?[jt]sx?|mdx?|json|ya?ml|html|txt|xml|webmanifest|css|svg|vcf|ics)$/.test(file));
  const places = [], ask = [], changed = new Set();
  for (const file of files) {
    const target = path.join(project, file), text = fs.readFileSync(target, 'utf8'), quoted = to !== null && /^src\//.test(file) ? quotedIn(file, text, { ...site, business: site.business || {} }) : () => false;
    const updated = text.replace(pattern, (match, ...rest) => {
      const offset = rest.find(item => typeof item === 'number'), open = match.startsWith('(') && !match.includes(')') ? '(' : '', lead = open + (/^\s*/.exec(match.slice(open.length))[0]), body = match.slice(lead.length);
      // What somebody else said stays as they said it.
      if (to !== null && quoted(offset, offset + match.length)) { ask.push({ file, line: lineAt(text, offset), words: text.slice(Math.max(0, offset - 90), offset + match.length + 60).replace(/\s+/g, ' ').trim(), quote: true }); return match; }
      places.push({ file, line: lineAt(text, offset), was: body });
      if (to === null) return match;
      if (!phone) return lead + (body.includes('&amp;') ? to.replace(/&/g, '&amp;') : to);
      const machine = /tel:$/.test(text.slice(0, offset + lead.length).slice(-4)) || !/[\s().-]/.test(body);
      return lead + (body.startsWith('+') ? (machine ? `+${next.country}${next.rest}` : `+${next.country} ${to.replace(/^\s*(?:\+\d{2}|0)\s*/, '')}`) : machine ? `0${next.rest}` : to);
    });
    if (to !== null && updated !== text) { fs.writeFileSync(target, updated); changed.add(file); }
  }
  const source = chosen ? scanSource(project, { chosen }) : null, touched = [...new Set(places.map(place => place.file))];
  const routes = source ? [...source.texts.keys()].filter(file => isPage(file) && !/\/(?:404|500)\.astro$/.test(file)).filter(page => { const reach = source.graph.reach([page]); return touched.some(file => reach.has(file)); }).map(routeOf) : [];
  const count = `${places.length} ${places.length === 1 ? 'place' : 'places'}`;
  const say = !places.length && ask.length ? [`"${from}" is only in somebody else's words, so nothing was changed.`] : !places.length ? [`"${from}" isn't written anywhere on your site.`] : to === null ? [`"${from}" is written in ${count}, and shows on ${routes.length} ${routes.length === 1 ? 'page' : 'pages'}.`] : [`Changed in ${count}. It shows on ${routes.length} ${routes.length === 1 ? 'page' : 'pages'}.${ask.length ? '' : ` "${from}" is gone in that wording.`}`, ...leftAlone(ask, `"${from}"`)];
  if (to !== null && places.length && /\d(?::\d\d)?\s*(?:am|pm)\b/i.test(from)) say.push('If it is a time, check the opening hours search engines read: they are written the 24-hour way.');
  // A fact baked into a picture is the one place this cannot reach.
  const pictures = files.length && listFiles(path.join(project, 'public'), 'public').filter(file => /(?:og|social|share)[^/]*\.(?:png|jpe?g|webp)$/i.test(file));
  if (to !== null && places.length && pictures.length) say.push('If the old one is printed inside a picture, that picture still needs replacing.');
  const built = changed.size ? finish?.() : null;
  return { ok: places.length > 0, changed: [...changed], places, routes, say, ...(ask.length && { ask }), ...(built?.shows && { shows: tell(project, built.shows) }), next: to !== null && changed.size ? `${built?.failed ? `The site didn't build: ${built.failed} Put that right, then` : built ? 'Show the owner each line in `shows`, then' : 'Rebuild, then'} open each route to check nothing wrapped or overflowed.` : undefined };
}
