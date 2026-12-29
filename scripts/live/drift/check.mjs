// One check over a site: its source, then its built pages. `fixSite` applies every fix that has one
// right answer and checks again. Findings that were there before this check existed are kept apart,
// so a small edit to an older site is never answered with its whole history.
import fs from 'node:fs';
import path from 'node:path';
import { atomicJson, confined, json, readState, sha256, stable, acquireLock, MARKER } from '../project.mjs';
import { scanSource, applyEdits, hasTailwind } from './source.mjs';
import { scanBuilt, staleBuild } from './built.mjs';
import { addToGuide, guideFindings } from './guide.mjs';
import { attribute, inside } from './parse.mjs';
import { imageSize } from './images.mjs';

export const BEFORE = '.palate/keep/before.json';
const LAST = '.palate/keep/last.json';
/** What the last look at this site found and said. On this computer only: it is never part of the site. */
export const readLast = project => { try { return json(confined(project, LAST)); } catch { return { keys: [], at: 0 }; } };
export function saveLast(project, value) { fs.mkdirSync(confined(project, '.palate/keep'), { recursive: true }); atomicJson(confined(project, LAST), { ...readLast(project), ...value }); }
/** Once a site has been finished, something different on it may be what its owner asked for. Until then it is only unfinished. */
/** Verified once, or released. Nothing else: not a chosen design, a build, or the folder this keeps its notes in. */
export const wasFinished = state => ['verified', 'released'].includes(state.stage) || Boolean(state.release && state.release.production !== false && !state.release.waitingFor) || (state.verification || []).some(item => item.result === 'passed');
/** A site from an older copy, built and chosen, that nobody ever recorded. Most of them have been online for months. */
export const unrecorded = (project, state) => !wasFinished(state) && !state.online && Boolean(state.selection) && olderSite(project) && ['dist/index.html', 'dist/client/index.html'].some(name => fs.existsSync(path.join(project, name)));
export const isFinished = (project, state) => wasFinished(state) || state.online?.yes === true || unrecorded(project, state);
/** The owner's answer to "is this already online?" */
export async function recordOnline(project, yes) {
  const release = await acquireLock(project);
  try { const state = readState(project); state.online = { yes, at: new Date().toISOString() }; atomicJson(path.join(project, MARKER), state); return state; } finally { release(); }
}
export const keyOf = item => [item.rule, item.file, item.selector || item.name || '', item.property || '', item.value || '', item.route || ''].join('|');

/** Findings recorded when this check first met an older site. Its hash sits in the project record, so
 * the list cannot be rewritten to excuse a later mistake: a changed or missing list excuses nothing. */
export function readBefore(project, state = readState(project)) {
  if (!state.keep) return null;
  try { const value = json(confined(project, BEFORE)); return sha256(stable(value.keys)) === state.keep.before ? new Set(value.keys) : new Set(); } catch { return new Set(); }
}
/** Older sites pin a runtime without this check. Newer ones were held to it from the start. */
export function olderSite(project) { try { return !json(confined(project, '.palate/runtime/digest.json')).files.some(file => file.path === 'live/drift/keep.mjs'); } catch { return false; } }
export async function recordBefore(project, keys, at = Date.now()) {
  const release = await acquireLock(project);
  try {
    const state = readState(project); if (state.keep) return;
    fs.mkdirSync(confined(project, '.palate/keep'), { recursive: true });
    const list = [...new Set(keys)].sort(); atomicJson(confined(project, BEFORE), { at: new Date(at).toISOString(), note: 'What was already on this site when Palate began checking it.', keys: list });
    state.keep = { before: sha256(stable(list)), at: new Date(at).toISOString() }; atomicJson(path.join(project, MARKER), state);
  } finally { release(); }
}

export function checkSite(project, { pages = true } = {}) {
  const state = readState(project), chosen = state.selection?.optionId;
  if (!chosen) return { ok: false, chosen: null, findings: [], asked: [], already: [], notRun: ['No direction is chosen yet, so there is no style guide to check against.'], pages: [] };
  const source = scanSource(project, { chosen }), notRun = source.unreadable.map(item => `Couldn't read ${item.file}: ${item.why}.`);
  let built = { findings: [], pages: [] };
  if (pages) { const why = staleBuild(project, chosen); if (why) notRun.push(`${why} Titles, sharing pictures, links, picture sizes and motion are read from the built site: run npm run build, then check again.`); else built = scanBuilt(project, source); }
  const before = readBefore(project, state) || new Set(), all = [...source.findings, ...guideFindings(project, source), ...built.findings];
  // A question already put stays open without failing the site. It is kept in sight as `asked`.
  const put = new Set(isFinished(project, state) ? readLast(project).asked : []), open = item => item.ask && put.has(keyOf(item));
  const fresh = all.filter(item => !before.has(keyOf(item))), findings = fresh.filter(item => !open(item)), asked = fresh.filter(open), already = all.filter(item => before.has(keyOf(item)));
  pictureSizes(project, source, findings);
  return { ok: !findings.length && !notRun.length, chosen, findings, asked, already, notRun, source, pages: built.pages };
}

/** Pictures in public/ with no size: read it from the file, and hand over the numbers where they can't stretch it. */
function pictureSizes(project, source, findings) {
  const wanted = findings.filter(item => item.rule === 'image-no-size'); if (!wanted.length) return;
  const css = [...source.texts].filter(([file]) => /\.(?:css|astro)$/.test(file)).map(([, text]) => text).join('\n');
  const flexible = /(?:^|[\s,}>])img\b[^{}]*\{[^}]*height\s*:\s*auto/.test(css);
  for (const [file, doc] of source.docs) for (const element of doc.elements) {
    const src = element.name === 'img' && !inside(element, 'noscript') && attribute(element, 'src'); if (typeof src !== 'string' || !src.startsWith('/')) continue;
    const mine = wanted.filter(item => item.value === src); if (!mine.length) continue;
    const size = imageSize(path.join(project, 'public', decodeURIComponent(src.split(/[?#]/)[0]))); if (size) for (const item of mine) item.todo = `Give the picture ${src.slice(0, 120)} in ${file} its size: width="${size.width}" height="${size.height}".${flexible ? '' : ' Its CSS needs height: auto as well, so it isn\'t stretched.'}`;
  }
}

/** Fixes what has one right answer, in CSS and in the hidden style guide and nowhere else. Returns
 * what was fixed and the check as it stands afterwards. Each change is written down until the words
 * on the built pages have been compared with and without it. */
export function fixSite(project, options = {}) {
  let result = checkSite(project, options); const fixed = [];
  for (let round = 0; round < 3 && result.chosen; round++) {
    const byHand = new Set(readLast(project).byHand), direct = result.findings.filter(item => item.edits?.length && !byHand.has(keyOf(item)));
    const guide = addToGuide(project, result.findings.filter(item => item.rule === 'part-not-in-guide'), result.source);
    if (!direct.length && !guide.length) break;
    if (direct.length) saveLast(project, { pending: [...(readLast(project).pending || []), ...applyEdits(project, direct.flatMap(item => item.edits.map(edit => ({ ...edit, key: keyOf(item) }))))] });
    fixed.push(...direct, ...guide);
    // The pages were read from the build before these edits, so only the source is checked again here.
    const pageFindings = result.findings.filter(item => item.route), { pages, notRun } = result;
    result = checkSite(project, { pages: false }); result.findings.push(...pageFindings); result.pages = pages; result.notRun = [...new Set([...notRun, ...result.notRun])]; result.ok = !result.findings.length && !result.notRun.length;
  }
  const byHand = new Set(readLast(project).byHand); for (const item of result.findings) if (item.edits?.length && byHand.has(keyOf(item))) item.todo = `A fix here changed words on a page, so it was put back. Do it by hand, and leave the words as they are. ${item.todo}`;
  return { fixed, result };
}
/** Swaps the written-down fixes out (`was`) or back in (`now`). Returns the ones it found; an edit since then may have moved on. */
export function swapFixes(project, list, to) {
  const from = to === 'was' ? 'now' : 'was', done = [];
  for (const fix of to === 'was' ? [...list].reverse() : list) {
    const file = path.join(project, fix.file); if (!fs.existsSync(file)) continue; const text = fs.readFileSync(file, 'utf8');
    let at = -1; for (let i = text.indexOf(fix[from]); i >= 0; i = text.indexOf(fix[from], i + 1)) if (at < 0 || Math.abs(i - fix.at) < Math.abs(at - fix.at)) at = i;
    if (at < 0) continue; fs.writeFileSync(file, text.slice(0, at) + fix[to] + text.slice(at + fix[from].length)); done.push(fix);
  }
  return to === 'was' ? done.reverse() : done;
}
export { hasTailwind };
