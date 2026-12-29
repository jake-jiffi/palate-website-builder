// `palate.mjs prove`: one build, every check on it, and everything they found in one answer, so it's all repaired in
// one go. What reads files runs beside `look`. `motion check` times the page as it moves, so it waits until nothing
// else is running. A check that stops partway says so and doesn't take the others with it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { factsCheck, seoCheck } from './gates.mjs';
import { look } from './look.mjs';
import { findBrowser } from './motion/browser.mjs';
import { motionCheck } from './motion/check.mjs';
import { system } from './system.mjs';
import { within } from './guard.mjs';
import { RUNTIME_VERSION, atomicJson, buildFingerprint, confined, fileHashes, json, listFiles, readState, sha256, stable } from './project.mjs';

/** Runs one of the project's own scripts: { ok, output }, and the output only when it failed. */
const script = (project, name) => new Promise(resolve => {
  const child = spawn('npm', ['run', name], { cwd: project, stdio: ['ignore', 'pipe', 'pipe'] }), timer = setTimeout(() => child.kill('SIGKILL'), 10 * 60_000); let text = ''; for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { text += data; });
  child.on('error', error => { clearTimeout(timer); resolve({ ok: false, output: error.message }); }); child.on('close', code => { clearTimeout(timer); resolve(code === 0 ? { ok: true } : { ok: false, output: text.trim().split('\n').slice(-40).join('\n') }); });
});
const RUN = { check: project => script(project, 'check'), build: project => script(project, 'build'), system: project => system('check', project, {}), seo: seoCheck, facts: async project => factsCheck(project), look: (project, tell, over) => look(project, { tell, over }), motion: (project, tell, over) => motionCheck(project, { tell, over }) };

/**
 * What `look` and `motion check` passed on this very build, so that running `prove` again doesn't repeat minutes of
 * work on a site that hasn't changed. Only a plain pass is kept: a fault, or something that couldn't be told, is looked
 * at again every time. It's used again only when all of these are as they were: the build, every file of the Palate that
 * checked it, the browser, the record `verify` goes by, and every picture the answer names. An answer that leaned on
 * another website, or came from inside a sandbox, isn't kept, because nobody can tell when that has changed.
 * Somebody could write an answer here by hand and `prove` would believe it. `verify` never reads it, so it can't pass a site.
 */
const LIVE = path.dirname(fileURLToPath(import.meta.url)), SLOW = ['look', 'motion'], PASSED = '.palate/look/prove.json';
const recordOf = name => `.palate/checks/${name}.json`, answerOf = name => `.palate/${name}/answer.json`; // beside its pictures: what is in .palate/checks/ is for the critic to answer
const evidence = (project, name, answer) => fileHashes(project, [recordOf(name), ...(JSON.stringify(answer).match(/\.palate\/(?:look|motion)\/[\w-]+\.png/g) || [])]);
const save = (project, file, value) => { fs.mkdirSync(path.dirname(confined(project, file)), { recursive: true }); atomicJson(confined(project, file), value); };
/** What an answer depends on, or null when it can't be told, and then nothing is used again. */
function basis(project) {
  try { const build = buildFingerprint(project), browser = findBrowser(); return build && RUNTIME_VERSION ? { build, version: RUNTIME_VERSION, code: sha256(stable(fileHashes(LIVE, listFiles(LIVE)))), browser: browser && [browser, fs.statSync(browser).mtimeMs] } : null; } catch { return null; }
}
function answered(project, name, on) {
  try { const kept = json(confined(project, answerOf(name))); return kept.answer.ok === true && stable(kept.on) === stable(on) && stable(kept.evidence) === stable(evidence(project, name, kept.answer)) ? { ...kept.answer, reused: kept.at } : null; } catch { return null; }
}
function keepAnswer(project, name, on, answer) {
  if (answer.ok !== true) return;
  try { const record = json(confined(project, recordOf(name))); if (record.build === on.build && record.alone === true) save(project, answerOf(name), { at: new Date().toISOString(), on, evidence: evidence(project, name, answer), answer }); } catch { /* not kept, so it's looked at again next time */ }
}
/**
 * When `prove` last passed on the build that's there now, or null: nothing failed, nothing was left to judge, neither long
 * check has run by itself since, and the site still has the Palate that passed it. That's the site's own copy, which can be
 * older than the plugin asking.
 */
export function passedAt(project) {
  try { const kept = json(confined(project, PASSED)); return kept.version === readState(project).runtime.version && kept.build === buildFingerprint(project) && stable(kept.records) === stable(fileHashes(project, SLOW.map(recordOf))) ? Date.parse(kept.at) || null : null; } catch { return null; }
}

export async function prove(project, { tell = () => {}, run = RUN, minutes = 15 } = {}) {
  const began = new Date().toISOString(); fs.rmSync(confined(project, PASSED), { force: true });
  let on = null; const checks = {}, go = async name => {
    const slow = on && SLOW.includes(name), before = slow && answered(project, name, on);
    tell(before ? `Nothing has changed since ${name} last ran, so its answer is used again.` : `Running ${name}.`);
    // One that ran out of time may still finish later. By then its answer has been given, and it wasn't a pass, so it leaves no record and no answer.
    try { checks[name] = before || await within(minutes * 60_000, async over => { const answer = await run[name](project, tell, over); if (slow && !over()) keepAnswer(project, name, on, answer); return answer; }, () => ({ ok: null, gaveUp: true, says: `It took longer than ${minutes} minutes, so it wasn't checked.` })); } catch (error) { checks[name] = { ok: false, stopped: error.message, ...(error.code && { code: error.code }) }; }
    // Said as it's known, so a run that's cut off has still told what it found. A pass is given in full once, at the end.
    tell(checks[name].ok ? `${name} passed.${checks[name].asks ? ` One thing to decide: ${checks[name].asks.join(' ')}` : ''}` : `${name}: ${JSON.stringify(checks[name])}`);
  };
  await go('build'); if (checks.build.ok) on = basis(project);
  if (checks.build.ok) { await Promise.all([go('look'), (async () => { for (const name of ['check', 'system', 'facts', 'seo']) await go(name); })()]); await go('motion'); }
  const names = Object.keys(checks), failed = names.filter(name => checks[name].ok === false), unsure = names.filter(name => checks[name].ok === null);
  if (on && names.every(name => checks[name].ok === true)) try { save(project, PASSED, { at: began, version: on.version, build: on.build, records: fileHashes(project, SLOW.map(recordOf)) }); } catch { /* it passed all the same */ }
  return { ok: failed.length ? false : unsure.length ? null : true, scope: 'prove', failed, unsure, next: !checks.build.ok ? 'The build failed, so nothing else ran.' : failed.length ? 'Fix these in one go, build (previews need none), and try each with its check (look and motion take --page). Then run prove once more: nothing less counts. Open the pictures from look, and from motion under "look".' : unsure.length ? 'Nothing failed. Open the pictures of what it couldn\'t tell: those are for the critic, or for you once its two looks are done.' : 'Nothing failed. Open the pictures from look.', checks };
}
