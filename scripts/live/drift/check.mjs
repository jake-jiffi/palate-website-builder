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
const PAGES = new Set(['missing-title', 'missing-social-image', 'unlinked-page', 'image-no-size', 'still-page']);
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
  if (!chosen) return { ok: false, chosen: null, findings: [], already: [], notRun: ['No direction is chosen yet, so there is no style guide to check against.'], pages: [] };
  const source = scanSource(project, { chosen }), notRun = source.unreadable.map(item => `Couldn't read ${item.file}: ${item.why}.`);
  let built = { findings: [], pages: [] };
  if (pages) { const why = staleBuild(project, chosen); if (why) notRun.push(`${why} Titles, sharing pictures, links, picture sizes and motion are read from the built site: run npm run build, then check again.`); else built = scanBuilt(project, source); }
  const before = readBefore(project, state) || new Set(), all = [...source.findings, ...guideFindings(project, source), ...built.findings];
  const findings = all.filter(item => !before.has(keyOf(item))), already = all.filter(item => before.has(keyOf(item)));
  return { ok: !findings.length && !notRun.length, chosen, findings, already, notRun, source, pages: built.pages };
}

/** Pictures in public/ with no size: read it from the file, where doing so cannot stretch them. */
function sizeImages(project, source, findings) {
  const wanted = new Set(findings.filter(item => item.rule === 'image-no-size').map(item => item.value)); if (!wanted.size) return { edits: [], done: [] };
  const css = [...source.texts].filter(([file]) => /\.(?:css|astro)$/.test(file)).map(([, text]) => text).join('\n');
  const flexible = /(?:^|[\s,}>])img\b[^{}]*\{[^}]*height\s*:\s*auto/.test(css), edits = [], done = new Set();
  for (const [file, doc] of source.docs) for (const element of doc.elements) {
    if (element.name !== 'img' || inside(element, 'noscript')) continue;
    const src = attribute(element, 'src'); if (typeof src !== 'string' || !wanted.has(src) || !src.startsWith('/')) continue;
    if (element.attributes.some(attr => ['width', 'height', '...'].includes(attr.name))) continue;
    const names = String(attribute(element, 'class') || '').split(/\s+/).filter(Boolean);
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector]) => selector.split(',').some(part => /(?:^|[\s>+~])img(?:[.:[][^\s]*)?$/.test(part.trim()) || names.some(name => new RegExp(`\\.${name}(?![\\w-])[^\\s]*$`).test(part.trim()))));
    if (!flexible || rules.some(([, , body]) => /(?:^|;)\s*height\s*:\s*(?!auto|100%)/.test(body) && !/(?:^|;)\s*width\s*:/.test(body))) continue;
    const size = imageSize(path.join(project, 'public', decodeURIComponent(src.split(/[?#]/)[0]))); if (!size) continue;
    const at = element.start + 1 + element.name.length; edits.push({ file, start: at, end: at, text: ` width="${size.width}" height="${size.height}"` }); done.add(src);
  }
  return { edits, done: findings.filter(item => item.rule === 'image-no-size' && done.has(item.value)) };
}

/** Fixes what has one right answer. Returns what was fixed and the check as it stands afterwards. */
export function fixSite(project, options = {}) {
  let result = checkSite(project, options); const fixed = [], left = new Set();
  for (let round = 0; round < 3 && result.chosen; round++) {
    const direct = result.findings.filter(item => item.edits?.some(Boolean) && !left.has(keyOf(item))), images = sizeImages(project, result.source, result.findings);
    const guide = addToGuide(project, result.findings.filter(item => item.rule === 'part-not-in-guide'), result.source);
    if (!direct.length && !images.edits.length && !guide.length) break;
    const undone = new Set(applyEdits(project, [...direct.flatMap(item => item.edits), ...images.edits])); for (const item of direct) if (undone.has(item.file)) left.add(keyOf(item));
    fixed.push(...direct.filter(item => !undone.has(item.file)), ...images.done.filter(item => !undone.has(item.file)), ...guide);
    // The pages were read from the build before these edits, so only the source is checked again here.
    const pageFindings = result.findings.filter(item => item.route && !images.done.includes(item)), { pages, notRun } = result;
    result = checkSite(project, { pages: false }); result.findings.push(...pageFindings); result.pages = pages; result.notRun = [...new Set([...notRun, ...result.notRun])]; result.ok = !result.findings.length && !result.notRun.length;
  }
  return { fixed, result };
}
export { hasTailwind };
