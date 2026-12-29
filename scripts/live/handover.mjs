// What `verify` asks about how a finished site looks and moves. `look` and `motion check` each leave a record
// of the build they saw. It has to be this build. Their faults stop it, and only the critic can call one a
// false alarm: by name, with a reason, and it's said out loud. What they couldn't tell needs the critic's
// answer, or the build's own once the critic has had its two looks (critic.mjs). A site that's already live answers
// for what changed since it was last passed, and nothing older.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { atomicJson, confined, json, sha256 } from './project.mjs';
import { ANSWERS, NO_MORE, afterLooks, pagesOf } from './critic.mjs';
import { reasonGiven } from './guard.mjs';

const RECORDS = '.palate/checks', NAMES = { look: '`look`', motion: '`motion check`' };
export const HOW = `The critic answers these when it records its look, with \`critic --input\`: {"by":"<its name>","serious":[],"menu":"<how the open phone menu looks>","scenes":"<what each stop adds, in any part that stays put, and whether it's worth the scrolling>","answers":[{"id":"<id>","verdict":"fine, fault or false alarm","why":"<what it saw>"}]}. "false alarm" is for something marked as a fault.`;

/** One finding, whatever the numbers in it: the same words cut off a little further down the page are the same finding. */
export const idOf = ({ code, pages, says, same }) => sha256(`${code}|${pages.length === 1 ? pages[0] : ''}|${String(same || says).replace(/, and \d+ more like it/g, '').replace(/[\d.,]+/g, '#')}`).slice(0, 8);
/** Called by each check when it has seen the whole site. `found` is [{ code, pages, says, sure, rule }]. */
export function keepRecord(project, name, build, { found, ...more }) {
  fs.mkdirSync(confined(project, RECORDS), { recursive: true });
  atomicJson(confined(project, `${RECORDS}/${name}.json`), { at: new Date().toISOString(), build, pages: pagesOf(project), found: found.map(item => ({ id: idOf(item), ...item })), ...more, how: HOW });
}
/** What the critic said, and who signed it. One the builder signed is nobody's answer: whoever made it doesn't pass it. */
function criticSaid(project) {
  let said = {}; try { said = json(confined(project, ANSWERS)) || {}; } catch { /* nothing was answered */ }
  const by = typeof said.by === 'string' && !/\b(?:builder|coordinator)\b/i.test(said.by) ? said.by.trim() : '';
  return { said, by, answers: reasoned(by && said.answers) };
}
const reasoned = answers => new Map((Array.isArray(answers) ? answers : []).filter(one => one && reasonGiven(one.why)).map(one => [one.id, one]));
/** The questions already settled, by the same rule `verify` goes by: the critic called it fine, or the build answered once the critic's two looks were done. */
export function calledFine(project) {
  const { answers } = criticSaid(project), own = reasoned(afterLooks(project).after.answers), said = id => answers.get(id)?.verdict, ours = id => own.get(id)?.verdict;
  return new Set([...answers.keys(), ...own.keys()].filter(id => said(id) === 'fine' || ours(id) === 'fixed' || (said(id) !== 'fault' && ours(id) === 'fine')));
}
const readRecord = (project, file) => { try { const record = json(confined(project, file)); return Array.isArray(record.found) && record.build ? record : null; } catch { return null; } };

/** Passed and not online yet isn't live: nobody but its maker has met what's on it. */
const isLive = state => Boolean((state.release && state.release.production !== false && !state.release.waitingFor) || state.online?.yes === true);
/** Which findings were there before: known by name, or on pages that haven't changed since. Null when the site isn't live. */
function before(project, state, name, now) {
  if (!isLive(state)) return null;
  const records = state.verification || [], passed = records.find(item => item.id && item.id === state.release?.verificationId) || [...records].reverse().find(item => item.result === 'passed') || [...records].reverse().find(item => state.release && item.buildFingerprint === state.release.buildFingerprint);
  const kept = passed?.checks.find(check => check.scope === name && check.path); let then = null;
  if (kept) { try { if (sha256(fs.readFileSync(confined(project, kept.path))) === kept.sha256) then = readRecord(project, kept.path); } catch { /* gone */ } if (!then) return { old: () => false }; }
  if (then) { const ids = new Set(then.found.map(item => item.id)), same = page => then.pages[page] && then.pages[page] === now.pages[page]; return { old: item => ids.has(item.id) || item.pages.every(same), menu: Boolean(then.menu?.path), scenes: (then.scenes || []).map(scene => `${scene.page}|${scene.name}`) }; }
  // Live since before any of this was kept. The pages edited after it went out are the ones to answer for.
  const since = Date.parse(state.release?.at || state.online?.at || 0), sources = Object.keys(now.pages).map(page => { const at = `src/pages${page}`.replace(/\/$/, ''), file = [`${at}/index.astro`, `${at}.astro`, `${at}/index.md`, `${at}.md`].map(one => confined(project, one)).find(one => fs.existsSync(one)); return [page, file ? fs.statSync(file).mtimeMs > since : false]; });
  const edited = sources.filter(([, newer]) => newer).map(([page]) => page), lost = edited.length > 0 && edited.length === sources.length;
  return { old: item => lost || !item.pages.some(page => edited.includes(page)), menu: true, lost };
}

/** { checks, why, tell }: one check for each record, why it doesn't pass, and what to say out loud. */
export function handover(project, state, build) {
  const checks = [], why = [], tell = [], { said, by, answers } = criticSaid(project);
  // What a live site's critic said once was settled when it went out.
  const looks = afterLooks(project), { capped, after } = looks, own = reasoned(after.answers); if (!isLive(state)) tell.push(...looks.tell);
  const list = items => `${items.slice(0, 6).map(item => `${item.id} ${item.pages[0]}: ${item.says}`).join(' ')}${items.length > 6 ? ` And ${items.length - 6} more.` : ''}`;
  for (const name of ['look', 'motion']) {
    const file = `${RECORDS}/${name}.json`, record = readRecord(project, file), wrong = name === 'look' && !isLive(state) ? [...looks.why] : []; // what the critic called serious is held with what it looked at
    if (!record) { checks.push({ scope: name, kind: 'executed-command', result: 'failed' }); why.push(`${NAMES[name]} hasn't run on this build.`); continue; }
    if (record.build !== build) wrong.push(`${NAMES[name]} ran on an older build, and the site has been built again since. Run it on this one.`);
    else {
      const past = before(project, state, name, record), old = record.found.filter(item => past?.old(item)), mine = record.found.filter(item => !old.includes(item)), verdict = item => answers.get(item.id)?.verdict;
      const rules = mine.filter(item => item.sure && item.rule), faults = mine.filter(item => item.sure && !item.rule && verdict(item) !== 'false alarm'), waved = mine.filter(item => item.sure && !item.rule && verdict(item) === 'false alarm');
      const asked = mine.filter(item => !item.sure), ours = item => own.get(item.id)?.verdict, unanswered = asked.filter(item => !['fine', 'fault'].includes(verdict(item))), against = asked.filter(item => verdict(item) === 'fault');
      const open = unanswered.filter(item => !['fine', 'fixed'].includes(ours(item))), called = against.filter(item => ours(item) !== 'fixed'), settled = [...unanswered, ...against].filter(item => !open.includes(item) && !called.includes(item));
      if (rules.length) wrong.push(`Accessibility rules are broken, and there's no way past these: ${list(rules)}`);
      if (faults.length) wrong.push(`${NAMES[name]} found faults. Fix them${capped ? '' : ', or the critic says which is a false alarm and why'}: ${list(faults)}`);
      if (called.length) wrong.push(`The critic calls this a fault: ${called.map(item => `${item.says} "${answers.get(item.id).why}"`).join(' ')}`);
      if (open.length) wrong.push(`${capped ? "Nobody has" : "The critic hasn't"} answered ${open.length} ${open.length === 1 ? 'thing' : 'things'} ${NAMES[name]} couldn't tell: ${list(open)}`);
      const menu = record.menu?.path && !past?.menu && !(by && reasonGiven(said.menu)); if (menu && !reasonGiven(after.menu)) wrong.push(`${capped ? 'Nobody has' : "The critic hasn't"} said how the open phone menu looks: ${record.menu.path}.`);
      const scenes = (record.scenes || []).filter(scene => !past?.scenes?.includes(`${scene.page}|${scene.name}`)); const unsaid = scenes.length > 0 && !(by && reasonGiven(said.scenes)); if (unsaid && !reasonGiven(after.scenes)) wrong.push(`${capped ? 'Nobody has said what they think' : "The critic hasn't said what it thinks"} of the part that stays put: ${scenes.map(({ name, page, screens, path: at }) => `"${name}" on ${page}, ${Object.entries(screens).map(([where, long]) => `${long} screens on a ${where}`).join(' and ')} (${at})`).join('; ')}.`);
      if (capped ? open.length || called.length || (menu && !reasonGiven(after.menu)) || (unsaid && !reasonGiven(after.scenes)) : wrong.some(line => /critic/.test(line))) wrong.push(capped ? NO_MORE : HOW);
      if (settled.length) tell.push(`The critic never saw how ${settled.length === 1 ? 'this' : 'these'} ended up, so the build judged ${settled.length === 1 ? 'it' : 'them'} itself: ${settled.map(item => `${item.says} "${own.get(item.id).why}"`).join(' ')}`);
      for (const [due, what] of [[menu, 'menu'], [unsaid, 'scenes']]) if (due && reasonGiven(after[what])) tell.push(`The critic didn't say how the ${what === 'menu' ? 'open phone menu' : 'part that stays put'} looks. The build's own view: ${after[what]}`);
      for (const item of waved) tell.push(`${NAMES[name].replaceAll('`', '')} said "${item.says}" The critic (${by}) called that a false alarm: ${answers.get(item.id).why}`);
      if (old.length) tell.push(`These were already on the site and don't hold this up: ${old.slice(0, 4).map(item => `${item.says} (${item.pages[0]})`).join(' ')}${old.length > 4 ? ` And ${old.length - 4} more.` : ''} Want them fixed?`);
      if (past?.lost) tell.push("I couldn't tell which pages were edited since the site went live, so nothing found on them held it up.");
      tell.push(...(record.tell || []));
    }
    // Its own copy, so running the check again later doesn't undo this record.
    const copy = `.palate/verification/${crypto.randomUUID()}.json`; fs.mkdirSync(confined(project, '.palate/verification'), { recursive: true }); fs.copyFileSync(confined(project, file), confined(project, copy));
    checks.push({ scope: name, kind: 'executed-command', result: wrong.length ? 'failed' : 'passed', path: copy, sha256: sha256(fs.readFileSync(confined(project, copy))) }); why.push(...wrong);
  }
  return { checks, why: [...new Set(why)], tell: [...new Set(tell)] };
}
