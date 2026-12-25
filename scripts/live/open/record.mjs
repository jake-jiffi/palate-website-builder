// The business's record, src/site.ts: read as it stands, and changed one line at a time.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fail } from '../project.mjs';
import { readSource } from '../drift/parse.mjs';

export const RECORD = 'src/site.ts';
const at = project => path.join(project, RECORD);
let reads = 0;
export async function readRecord(project) {
  if (!fs.existsSync(at(project))) fail("This site keeps no record of the business's facts, so there's nothing to change once. Change the words on the page.");
  try { return (await import(`${pathToFileURL(at(project)).href}?at=${fs.statSync(at(project)).mtimeMs}-${reads++}`)).site; } catch (error) { fail(`The business's facts can't be read: ${error.message}`); }
}
/** The values given to a name in the record, wherever it sits: [start, end) of the list or the string. */
function spot(text, name) {
  const { code } = readSource('site.ts', text), i = code.findIndex((token, index) => token.type === 'name' && token.value === name && code[index + 1]?.value === ':' && /^[{,]$/.test(code[index - 1]?.value));
  if (i < 0) return null; const first = code[i + 2];
  if (first.type === 'string' || first.type === 'template') return { start: first.start, end: first.end, line: code[i].start };
  if (first.value !== '[') return null;
  const last = code.findIndex((token, index) => index > i + 2 && token.value === ']'); return { start: first.start, end: code[last].end, line: code[i].start };
}
const written = value => (Array.isArray(value) ? `[${value.map(written).join(', ')}]` : `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`);
/** Sets one fact. False when this record has no such line. */
export function setRecord(project, name, value) {
  const text = fs.readFileSync(at(project), 'utf8'), found = spot(text, name); if (!found) return false;
  fs.writeFileSync(at(project), text.slice(0, found.start) + written(value) + text.slice(found.end)); return true;
}
