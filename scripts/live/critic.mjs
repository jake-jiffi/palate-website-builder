// How often the independent critic has looked at a site, and what it said that has to be answered for. It gets two
// looks at a new site in all, a look at a direction before the full build included. The critic records each one itself, with this command, and a third is refused. After the
// second the build makes its last repairs and checks them itself, in a file of its own, and `verify` says out loud what
// the critic never saw. More looks are the person's to ask for, in their own words.
import fs from 'node:fs';
import { RUNTIME_VERSION, atomicJson, confined, fail, fingerprint, json, listFiles, sha256 } from './project.mjs';
import { reasonGiven } from './guard.mjs';

export const LOOKS = 2, ANSWERS = '.palate/critique/answers.json', AFTER = '.palate/critique/after.json';
const FILE = '.palate/critique/looks.json', STARTS = '.palate/critique/starts.json';
const read = (project, file, or) => { try { return json(confined(project, file)); } catch { return or; } };
const list = value => (Array.isArray(value) ? value.filter(one => one && typeof one === 'object') : []);

const routeOf = name => `/${name.replace(/(?:^|\/)index\.html$/, '').replace(/\.html$/, '')}`.replace(/([^/])$/, '$1/');
const unhashed = text => text.replace(/([\w-]+)[._-][\w-]{8}(\.(?:css|js|mjs|woff2?|png|jpe?g|webp|avif|svg)\b)/g, '$1$2');
/** What each finished page is made of, its styles and scripts included. A file that was only given a new name hasn't changed. */
export function pagesOf(project) {
  const dist = confined(project, 'dist'), all = listFiles(dist), text = name => fs.readFileSync(`${dist}/${name}`, 'utf8'), known = new Map(), out = {};
  const file = name => { if (!known.has(name)) known.set(name, sha256(unhashed(text(name)))); return known.get(name); };
  for (const name of all.filter(one => one.endsWith('.html'))) { const html = text(name), uses = [...html.matchAll(/(?:href|src)="\/([^"?#]+\.(?:css|m?js))"/g)].map(([, href]) => href).filter(href => all.includes(href)); out[routeOf(name)] = sha256([unhashed(html), ...uses.map(file)].join('|')); }
  return out;
}

/** { looks, allowed, left, serious }: `serious` is what the critic raised and hasn't said is fixed. */
export function looksAt(project) {
  const kept = read(project, FILE, {}), looks = list(kept.looks), allowed = LOOKS + list(kept.asked).length;
  const fixed = new Set(looks.flatMap(one => one.fixed || [])); return { looks, allowed, left: Math.max(0, allowed - looks.length), serious: looks.flatMap(one => list(one.serious)).filter(one => !fixed.has(one.id)) };
}
export const NO_MORE = `The critic has had its two looks at this site, so don't start another. Make the last repairs in one go, run \`prove\` if anything has changed since it last ran, look at every repair yourself, and answer in ${AFTER} (\`critic --help\` has its shape). Then run \`verify\`. Anything serious you couldn't fix stays "open" there, and you say so when you hand over.`;
const ASK = 'If the person asks for another look, record it in their words first: critic again --input {"asked":"<their words>"}.';

/** For the hook that sees one being started: a sentence to refuse it with, or null. One start more than the looks left is let through, for a critic that never reported. */
export function mayStart(project) {
  const { allowed, left } = looksAt(project), starts = list(read(project, STARTS, {}).starts);
  if (!left || starts.length > allowed) return `${left ? `A critic has been started ${starts.length} times on this site and reported ${allowed - left}. ` : ''}${NO_MORE} ${ASK}`;
  let pages; try { pages = pagesOf(project); } catch { /* it can't be read, so there's nothing to hold the look against */ }
  fs.mkdirSync(confined(project, '.palate/critique'), { recursive: true }); atomicJson(confined(project, STARTS), { starts: [...starts, { at: new Date().toISOString(), version: RUNTIME_VERSION, pages }] }); return null;
}
/**
 * The pages a critic can be said to have seen: those that are now as they were when it started. One built again while it
 * was looking may have been seen before the change or after it, and nobody can tell which. With no note of its own start
 * (another tool, or another Palate's way of reading pages) there's nothing to compare, so it's what is there now.
 * `rebuilt` is a site that was there when it started and has no page left as it was: it saw a site, only not this one.
 */
function seenBy(project, looks) {
  const now = pagesOf(project), began = list(read(project, STARTS, {}).starts).at(-1), last = looks.at(-1);
  if (!began?.pages || began.version !== RUNTIME_VERSION || (last && Date.parse(began.at) < Date.parse(last.at))) return { pages: now };
  const pages = Object.fromEntries(Object.entries(now).filter(([page, made]) => began.pages[page] === made));
  return { pages, ...(Object.keys(began.pages).length && !Object.keys(pages).length && { rebuilt: true }) };
}

const SHAPE = 'Give {"by":"<your name>","serious":[{"page":"/about/","what":"<what is wrong>"}],"fixed":["S1"],"answers":[...]}. "serious" is every critical defect and broken journey, or [] when there are none.';
/** `critic --input`: one look, on the record. `critic again --input`: the person wants one more. */
export function critic(action, project, input) {
  const kept = read(project, FILE, {}), at = new Date().toISOString(), save = value => { fs.mkdirSync(confined(project, '.palate/critique'), { recursive: true }); atomicJson(confined(project, FILE), value); };
  if (action === 'again') {
    const asked = reasonGiven(input.asked); if (!asked) fail('Another look is the person\'s to ask for. Give {"asked":"<their words>"}.');
    save({ ...kept, asked: [...list(kept.asked), { asked, at }] }); return { ok: true, scope: 'critic', left: looksAt(project).left };
  }
  if (action) fail('Use critic --input, or critic again --input.');
  const now = looksAt(project);
  if (!Object.keys(input).length) return { ok: true, scope: 'critic', looks: now.looks.length, left: now.left, serious: now.serious, ...(!now.left && { next: NO_MORE }) };
  if (!now.left) fail(`${NO_MORE} ${ASK}`, 'NO_LOOKS_LEFT');
  const by = typeof input.by === 'string' ? input.by.trim() : ''; if (!by || /\b(?:builder|coordinator)\b/i.test(by)) fail(`The critic records its own look, and nobody else does. ${SHAPE}`);
  if (!Array.isArray(input.serious) || input.serious.some(one => !one || typeof one.page !== 'string' || !reasonGiven(one.what))) fail(`Say what is seriously wrong, or that nothing is. ${SHAPE}`);
  const known = list(kept.looks).flatMap(one => list(one.serious)).length, serious = input.serious.map(({ page, what }, n) => ({ id: `S${known + n + 1}`, page, what: what.trim() }));
  const fixed = Array.isArray(input.fixed) ? input.fixed : [], odd = fixed.filter(id => !now.serious.some(one => one.id === id)); if (odd.length) fail(`Nothing serious is still open under ${odd.join(', ')}. These are: ${now.serious.map(one => one.id).join(', ') || 'none'}.`);
  // What it answered last time stands until it says otherwise.
  const before = read(project, ANSWERS, {}), answers = new Map([...list(before.answers), ...list(input.answers)].map(one => [one.id, one]));
  let seen = { pages: {} }; try { seen = seenBy(project, now.looks); } catch { /* nothing is built yet: it looked at the chosen design */ }
  save({ ...kept, looks: [...list(kept.looks), { at, by, sourceFingerprint: fingerprint(project), ...seen, serious, fixed }] });
  atomicJson(confined(project, ANSWERS), { by, menu: input.menu ?? before.menu, scenes: input.scenes ?? before.scenes, answers: [...answers.values()] });
  const then = looksAt(project); return { ok: true, scope: 'critic', look: then.looks.length, left: then.left, serious: then.serious };
}

/**
 * What the last look means for handing a site over: { capped, after, why, tell }. `after` is what the build answered
 * itself once the looks ran out. Before that it counts for nothing. `pages` gives what the finished pages are made of now.
 */
export function afterLooks(project, { pages = pagesOf } = {}) {
  const { looks, left, serious } = looksAt(project), capped = looks.length > 0 && !left, after = capped ? read(project, AFTER, {}) : {}, why = [], tell = [];
  const mine = new Map(list(after.serious).filter(one => reasonGiven(one.why)).map(one => [one.id, one])), said = one => `${one.id} on ${one.page}: ${one.what}`;
  const open = serious.filter(one => mine.get(one.id)?.state !== 'fixed'), repaired = serious.filter(one => !open.includes(one));
  if (open.length) why.push(`The critic called ${open.length === 1 ? 'this' : 'these'} serious, and ${open.length === 1 ? "it isn't" : "they aren't"} fixed: ${open.map(one => `${said(one)}${mine.has(one.id) ? ` (${mine.get(one.id).why})` : ''}`).join(' ')} ${capped ? `Fix it and say how in ${AFTER}, or hand over saying it isn't finished, and what's still wrong.` : 'Fix it, then send it back for its second look.'}`);
  if (repaired.length) tell.push(`The critic raised ${repaired.length === 1 ? 'this' : 'these'} and never saw the repair: ${repaired.map(one => `${one.what} (${one.page}) ${mine.get(one.id).why}`).join(' ')}`);
  let now = {}; try { now = pages(project); } catch { /* no build */ }
  const last = looks.at(-1), seen = last?.pages || {}, changed = Object.keys(now).filter(page => now[page] !== seen[page]).sort();
  if (!last) tell.push('No independent critic has looked at this site.');
  else if (!Object.keys(seen).length && !last.rebuilt) tell.push('The critic saw the chosen design and never the finished site.');
  else if (changed.length) tell.push(`The critic hasn't seen the site as it is now. These pages have changed since it looked: ${changed.slice(0, 8).join(', ')}${changed.length > 8 ? ` and ${changed.length - 8} more` : ''}.`);
  return { capped, after, why, tell };
}
