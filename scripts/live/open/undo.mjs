// Undo, in the same folder. The site's own files are kept as they stood after each change, on this
// computer only, so "put it back how it was" is one command. Undoing is itself kept, so it can be undone.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { atomicJson, confined, fail, fingerprint, listFiles, readState, sha256, sourceFiles, stable } from '../project.mjs';
import { isPage, partName, routeOf, words } from '../drift/source.mjs';
import { around, tell } from './shown.mjs';
import { keepNos, readLedger } from './lines.mjs';

const FOLDER = '.palate/undo', KEEP = 40;
const secret = name => /(?:^|\/)\.env|\.(?:pem|key)$|(?:^|\/)\.npmrc$/i.test(name);
const readList = project => { try { return JSON.parse(fs.readFileSync(path.join(project, FOLDER, 'list.json'), 'utf8')); } catch { return []; } };
/** What makes the site: its source, its settings, and what answers its form. Not the inbox: undoing a page must never stop enquiries. */
function site(project) {
  const names = [...sourceFiles(project), ...['api', 'functions', 'netlify'].flatMap(name => listFiles(path.join(project, name), name)), ...['vercel.json', '.palate/old-site.json', '.palate/facts.json'].filter(name => fs.existsSync(path.join(project, name)))];
  return Object.fromEntries([...new Set(names)].filter(name => !secret(name)).sort().map(name => [name, sha256(fs.readFileSync(confined(project, name)))]));
}
/** Keeps the site as it is now, unless it's the same as last time. */
export function remember(project, why = '') {
  const files = site(project), list = readList(project), last = list.at(-1); if (last && stable(last.files) === stable(files)) return last.id;
  const store = path.join(project, FOLDER, 'files'); fs.mkdirSync(store, { recursive: true }); fs.writeFileSync(path.join(project, FOLDER, '.gitignore'), '*\n'); confined(project, `${FOLDER}/files`);
  for (const [name, hash] of Object.entries(files)) { const at = path.join(store, hash); if (!fs.existsSync(at)) { const part = `${at}.${crypto.randomUUID()}`; fs.copyFileSync(path.join(project, name), part, fs.constants.COPYFILE_FICLONE); fs.renameSync(part, at); } }
  const entry = { id: crypto.randomUUID().slice(0, 8), at: new Date().toISOString(), why, files }, next = [...list, entry].slice(-KEEP), used = new Set(next.flatMap(one => Object.values(one.files)));
  atomicJson(path.join(project, FOLDER, 'list.json'), next); for (const name of fs.readdirSync(store)) if (!used.has(name)) fs.rmSync(path.join(store, name), { force: true });
  return entry.id;
}
/** What changed between two of them, as the owner would put it. */
function kinds(before, after) {
  const names = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(name => before[name] !== after[name]), page = name => { const route = routeOf(name); return route === '/' ? 'the home page' : `the ${words(route.split('/').filter(Boolean).at(-1))} page`; }, out = [];
  for (const name of names.filter(isPage)) out.push(!before[name] ? `${page(name)} was added` : !after[name] ? `${page(name)} was taken away` : `${page(name)} changed`);
  if (names.includes('src/site.ts')) out.push('a business fact changed'); if (names.some(name => /^src\/styles\//.test(name))) out.push('the colours or sizes changed'); if (names.some(name => /^public\//.test(name))) out.push('a picture or file changed');
  if (names.some(name => /^(?:\.palate\/old-site|src\/redirects)\.json$/.test(name))) out.push('where old links lead changed');
  const parts = names.filter(name => /^src\/(?:components|directions)\//.test(name) && /\.(?:astro|[jt]sx)$/.test(name)); if (parts.length && out.length < 3) out.push(parts.length === 1 ? `the "${words(partName(parts[0]))}" part changed` : `${parts.length} parts changed`);
  return out.length ? out : ['something behind the scenes changed'];
}
const between = (before, after) => { const out = kinds(before, after); return out.slice(0, 3).join(', ') + (out.length > 3 ? ` and ${out.length - 3} more` : ''); };
const when = at => new Date(at).toLocaleString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
/** The kept copies that differ from now, newest first, each with what has changed since. */
export function points(project) { const now = site(project), list = readList(project); return list.map((entry, index) => ({ id: entry.id, at: when(entry.at), before: between(entry.files, list[index + 1]?.files || now), same: stable(entry.files) === stable(now) })).reverse().filter(entry => !entry.same).map(({ same, ...entry }) => entry); }

export function undo(project, input = {}) {
  const list = readList(project), now = site(project), different = [...list].reverse().filter(entry => stable(entry.files) !== stable(now));
  if (input.look) return { ok: true, say: [different.length ? `I can put your site back to ${different.length} earlier ${different.length === 1 ? 'version' : 'versions'}.` : 'There\'s nothing to undo yet.'], points: points(project) };
  const target = input.to ? list.find(entry => entry.id === input.to) : different[0]; if (input.to && !target) fail('There\'s no kept version by that name. `undo` with {"look":true} lists them.');
  if (!target || stable(target.files) === stable(now)) return { ok: false, say: ['There\'s nothing to undo: no earlier version is kept, or your site is already the same as it.'] };
  const store = path.join(project, FOLDER, 'files'), missing = Object.values(target.files).find(hash => !fs.existsSync(path.join(store, hash)) || sha256(fs.readFileSync(path.join(store, hash))) !== hash);
  if (missing) fail('That kept version is damaged, so nothing was changed. Try an earlier one: `undo` with {"look":true} lists them.');
  // Changes made since the last copy can't be told apart by when they were made, so nobody guesses which one was meant.
  const names = [...new Set([...Object.keys(target.files), ...Object.keys(now)])].filter(name => target.files[name] !== now[name]), loose = kinds(target.files, now); if (input.only) for (const name of input.only) if (!names.includes(name)) fail(`${name} hasn't changed since then, so there's nothing to undo in it.`);
  if (!input.to && !input.all && !input.only && loose.length > 1 && !list.some(entry => stable(entry.files) === stable(now))) return { ok: false, say: [`${['Two', 'Three', 'Four', 'Five'][loose.length - 2] || loose.length} things have changed since the last copy I kept: ${loose.slice(0, -1).join(', ')}, and ${loose.at(-1)}. Shall I undo ${loose.length === 2 ? 'both' : 'them all'}, or just one?`], changed: names.sort(), next: 'Ask the owner. Then run it with {"all":true}, or with {"only":[...]} and the files in "changed" that belong to the one they mean.' };
  const back = input.only ? { ...now, ...Object.fromEntries(input.only.filter(name => name in target.files).map(name => [name, target.files[name]])) } : target.files; for (const name of input.only || []) if (!(name in target.files)) delete back[name];
  const live = readState(project).release, wasLive = live && live.production !== false && live.sourceFingerprint === fingerprint(project), said = between(back, now), finish = around(project), ledger = readLedger(project); remember(project, 'just before undoing');
  for (const [name, hash] of Object.entries(back)) if (now[name] !== hash) { const at = confined(project, name); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.copyFileSync(path.join(store, hash), at); }
  for (const name of Object.keys(now)) if (!(name in back)) fs.rmSync(confined(project, name));
  keepNos(project, ledger);
  // Kept as it now stands, so the next change is measured from here and not from what was just undone.
  const built = finish(); remember(project, 'after undoing'); let shows; if (built?.shows) shows = tell(project, built.shows);
  return { ok: !built?.failed, say: [input.only ? `That part is back to how it was on ${when(target.at)}, before ${said}. Nothing else moved.` : `Your site is back to how it was on ${when(target.at)}, before ${said}.`, ...(wasLive ? ['The live site still has the change until this is published.'] : [])], ...(shows && { shows }), earlier: points(project).slice(0, 6), next: `${built?.failed ? `The site didn't build: ${built.failed} ` : built ? '' : 'Build the site. '}Show the owner the page. To go back further, run it with {"to":"<id>"} from "earlier". To undo the undo, run it again.` };
}
