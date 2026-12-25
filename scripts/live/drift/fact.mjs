// Change a fact once, in the record. Every page that reads it follows, and a line somebody typed becomes a
// question for the owner. A phone number is written several ways on one site (as people read it, and in the link
// that dials it), so it goes by its digits.
import fs from 'node:fs';
import path from 'node:path';
import { fail, readState } from '../project.mjs';
import { lineAt, readSource } from './parse.mjs';
import { scanSource, routeOf, isPage } from './source.mjs';
import { around } from '../open/shown.mjs';
import { changeBare, changeDay, changeHours, changePrice, report } from '../open/change.mjs';
import { answer, filesOf, isPhone, note, readIn, wordsIn } from '../open/lines.mjs';
import { passages, MONEY, TIME } from '../open/passages.mjs';

/** Opening hours, a one-off day and a price have a line of their own in the record. Anything else is changed by its words. */
export async function changeFact(project, input) {
  if (input.lines !== undefined || input.leave !== undefined) return answer(project, input);
  if (input.hours !== undefined) return changeHours(project, input.hours);
  if (input.day !== undefined) return changeDay(project, input.day);
  if (input.price !== undefined) return changePrice(project, input.price, input.to);
  return (input.to !== undefined && await changeBare(project, input)) || changeWords(project, input);
}
async function changeWords(project, input) {
  const from = String(input.from || '').trim(), to = input.to === undefined ? null : String(input.to).trim();
  if (!from) fail('Say which fact: {"from":"02 5550 0100","to":"02 5550 0199"}. Leave "to" out to see where it appears.');
  if (to !== null && !to) fail('The new value is empty. To remove a fact, edit the page that shows it.');
  const phone = isPhone(from); if (phone && to !== null && !isPhone(to)) fail(`${from} is a phone number and "${to}" is not. No change was made.`);
  if (!phone && from.length < 4 && !new RegExp(`^(?:${MONEY}|${TIME})$`, 'i').test(from)) fail(`"${from}" is too short to look for everywhere. Give more of the words around it.`);
  // One everyday word is in half the sentences on a site.
  if (!phone && to !== null && /^[a-z]+$/.test(from)) fail(`"${from}" is an everyday word, so it would find the wrong things. Give the words around it.`);
  if (to === null) return look(project, from);
  const found = where(project, from); if (!found.length) return { ok: false, changed: [], say: [`"${from}" isn't written anywhere on your site.`] };
  const finish = around(project), record = inRecord(project, from, to); note(project, { from, to });
  const pictures = filesOf(project).length && fs.existsSync(path.join(project, 'public')) && fs.readdirSync(path.join(project, 'public'), { recursive: true }).some(file => /(?:og|social|share)[^/]*\.(?:png|jpe?g|webp)$/i.test(String(file)));
  const done = await report(project, finish, [record ? `"${to}" is on record now, in place of "${from}". Everything that reads the record follows.` : `"${from}" isn't one of the facts on record, so nothing follows by itself.`, ...(pictures ? ['If the old one is printed inside a picture, that picture still needs replacing.'] : [])]);
  return { ...done, changed: [...(record ? ['src/site.ts'] : []), ...(done.changed || [])] };
}
/** Changes it in the record's facts, and leaves the record's sentences to the owner. */
function inRecord(project, from, to) {
  const at = path.join(project, 'src/site.ts'); if (!fs.existsSync(at)) return false; let text = fs.readFileSync(at, 'utf8'); const { code } = readSource('site.ts', text), edits = [];
  for (const [i, token] of code.entries()) if (token.type === 'string' && !/^(?:summary|description)$/.test(code[i - 2]?.value)) for (const item of wordsIn(token.value, from, to)) edits.push({ start: token.start + 1 + item.index, end: token.start + 1 + item.index + item.text.length, next: item.next.replaceAll(text[token.start], `\\${text[token.start]}`) });
  for (const edit of edits.reverse()) text = text.slice(0, edit.start) + edit.next + text.slice(edit.end); if (edits.length) fs.writeFileSync(at, text); return edits.length > 0;
}
/** Every place some words are written, in what people and machines read. */
function where(project, from) {
  const out = new Map(); for (const file of filesOf(project)) { const text = fs.readFileSync(path.join(project, file), 'utf8'); for (const passage of passages(file, text)) for (const item of readIn(passage, from, from)) out.set(`${file}:${passage.start + item.index}`, { file, line: lineAt(text, passage.start + item.index), was: item.text.replace(/^tel:/, '') }); }
  return [...out.values()];
}
function look(project, from) {
  const places = where(project, from), chosen = readState(project).selection?.optionId, source = chosen ? scanSource(project, { chosen }) : null, files = new Set(places.map(place => place.file));
  const routes = source ? [...source.texts.keys()].filter(file => isPage(file) && !/\/(?:404|500)\.astro$/.test(file)).filter(page => { const reach = source.graph.reach([page]); return [...files].some(file => reach.has(file)); }).map(routeOf) : [];
  return { ok: places.length > 0, changed: [], places, routes, say: [places.length ? `"${from}" is written in ${places.length} ${places.length === 1 ? 'place' : 'places'}, and shows on ${routes.length} ${routes.length === 1 ? 'page' : 'pages'}.` : `"${from}" isn't written anywhere on your site.`] };
}
