// Keeping a finished site whole after the build. Hooks call `keep` when a session starts, when an
// edit is finished and before anything is published; every app can call it by hand.
//   start    what this site is and what is worth doing next. Changes nothing on the site.
//   edit     fixes what has one right answer, reports the rest. Reads source only, no build.
//   publish  the same, then a fresh build and the pages themselves. Fails closed.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fail, readState } from '../project.mjs';
import { readSource } from './parse.mjs';
import { fingerprint, atomicJson, confined, json, sha256, stable } from '../project.mjs';
import { checkSite, fixSite, keyOf, olderSite, recordBefore, readBefore, readLast, saveLast, swapFixes, isFinished, unrecorded } from './check.mjs';
import { scanSource, isPage, routeOf, partName, words as spell } from './source.mjs';
import { scanBuilt, readBuilt, staleBuild, isPlain, menuWords, wordsOn, labelled } from './built.mjs';
import { addToGuide, refreshGuideFiles } from './guide.mjs';
import { holdUp } from './compare.mjs';
import { checkFinish } from './finish.mjs';
import { readSystem } from './tokens.mjs';
import { couldnt, decide, reasonGiven, wayPast, within } from '../guard.mjs';
import { WORDS } from '../audit/words.mjs';
import { judge, heldToIt, offer, row, todo, keysIn, keyWords } from '../audit/publish.mjs';

const live = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const template = () => [path.join(live, '../template'), path.join(live, '../../templates/live-astro-project')].find(at => fs.existsSync(at));
const command = action => `node "${path.join(live, '../palate.mjs')}" ${action}`;
const built = project => ['dist/index.html', 'dist/client/index.html'].some(name => fs.existsSync(path.join(project, name)));
const routes = project => readBuilt(project, { heads: true }).pages.map(page => page.route);
function newest(project) { let last = 0; const walk = at => { const stat = fs.lstatSync(at); last = Math.max(last, stat.mtimeMs); if (stat.isDirectory()) for (const name of fs.readdirSync(at)) walk(path.join(at, name)); }; for (const name of ['src', 'public', 'astro.config.mjs', 'package.json']) { const at = path.join(project, name); if (fs.existsSync(at)) walk(at); } return last; }

const spoken = list => { const all = [...new Set(list)]; return all.length > 5 ? [...all.slice(0, 4), `And ${all.length - 4} more like these.`] : all; };
const plain = ({ rule, file, line, route, also, ask, say, todo, selector, property, value }) => ({ rule, file, line, ...(ask && { ask }), ...(route && { route }), ...(also?.length && { also }), selector, property, value, say, todo });
/** What to say and do. `left` is only what hasn't been said before: an open question isn't put twice. */
function report(fixed, result, project, left = result.findings) {
  const loud = fixed.filter(item => !item.quiet), lines = [];
  if (loud.length) lines.push(`Already changed for you. If the owner chose the old one, say this in these words and act on their answer. If you chose it, say nothing:\n${spoken(loud.map(item => item.say)).map(line => `- ${line}`).join('\n')}`);
  const row = item => `- ${item.file}${item.line ? `:${item.line}` : ''}${item.route ? ` (${item.route})` : ''}: ${item.todo}`, rows = list => [...new Set(list)].slice(0, 20).join('\n'), asks = left.filter(item => item.ask), rest = left.filter(item => !item.ask);
  if (rest.length) lines.push(`Fix these now, without asking the owner to:\n${rows(rest.map(row))}`);
  if (asks.length) lines.push(`These are different from the rest of the site. For each one:\n- the owner asked for it: keep it, by the route given, and don't ask;\n- you chose it yourself: match it now and say nothing;\n- you can't tell: leave it and ask them once, in the words given.\n${rows(asks.map(item => `- "${item.say}"\n  ${row(item).slice(2)}`))}`);
  if (result.notRun.length) lines.push(`Not checked, so not passed:\n${result.notRun.map(line => `- ${line}`).join('\n')}`);
  if (lines.length) lines.push(`What this site is made of: ${command('system guide')} --project "${project}". Something genuinely new: ${command('system add')} --project "${project}" --input <file>.`);
  return { say: spoken([...loud, ...rest.filter(item => !item.quiet)].map(item => item.say)), do: lines.join('\n\n'), fixed: fixed.map(plain), left: left.map(plain), asked: (result.asked || []).map(plain), notRun: result.notRun };
}
/** How much is left for Claude to put right. A question put to it on a finished site isn't owed. */
const owing = (project, list) => list.filter(item => !(item.ask && isFinished(project, readState(project)))).length;
/** The questions put so far that are still open, with these. One that was settled is forgotten, so it can be put again. */
const nowAsked = (project, result, more, { pages }) => { const open = new Set([...result.asked, ...more].map(keyOf)); if (!pages) for (const key of readLast(project).asked || []) if (!key.endsWith('|')) open.add(key); return [...open]; };

const NUMBER = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];
/** One sentence for the owner about what went live different from the rest, because nobody answered. */
function leftAlone(project, items) {
  if (!items.length) return undefined;
  const { pages } = readBuilt(project, { heads: true }), label = labelled(menuWords(pages.find(page => page.route === '/')));
  const place = item => { const route = item.route || (isPage(item.file) && routeOf(item.file)), page = route && pages.find(one => one.route === route); return page ? `The ${label(page)}` : isPage(item.file) ? 'One page' : `The "${spell(partName(item.file))}" part`; };
  const places = [...new Set(items.map(place))], things = [...new Set(items.map(item => item.thing || 'something'))], many = things.length > 1 || places.length > 1;
  const sort = things.every(thing => /^an? (?:font|text )/.test(thing)) ? 'text styles' : items.every(item => /colour/.test(item.rule)) ? 'colours' : 'things';
  const what = things.length > 3 ? 'a few things' : things.length > 1 ? `${things.slice(0, -1).join(', ')} and ${things.at(-1)}` : things[0];
  return `${places.length > 1 ? `${NUMBER[places.length] || places.length} parts of your site have ${sort} the rest of it doesn't use.` : `${places[0]} has ${what} the rest of your site doesn't use.`} I've left ${many ? 'them as they are' : 'it as it is'}. Want ${many ? 'them' : 'it'} matched?`;
}

async function meet(project, chosen, { all }) {
  if (readState(project).keep || !olderSite(project)) return;
  const source = scanSource(project, { chosen }), at = built(project) ? fs.statSync(path.join(project, fs.existsSync(path.join(project, 'dist/index.html')) ? 'dist/index.html' : 'dist/client/index.html')).mtimeMs : 0;
  const findings = [...source.findings, ...(at ? scanBuilt(project, source).findings : [])];
  // Met part way through a change: only what the last build already had counts as "before".
  const old = findings.filter(item => { if (all) return true; const file = path.join(project, item.file); return !fs.existsSync(file) || fs.statSync(file).mtimeMs <= at; });
  await recordBefore(project, old.map(keyOf));
}

const LIMIT = 150000; // the publish hook gives up at 180 seconds
/** Puts back the finished copy that was set aside, if a look-over was cut off before it could. */
function putBack(project) { const [aside, dist] = [confined(project, '.palate/keep/dist'), confined(project, 'dist')]; if (!fs.existsSync(aside)) return; fs.rmSync(dist, { recursive: true, force: true }); fs.renameSync(aside, dist); }
/** The audit, on the site as its host would build it. A site from an older copy is built once more for
 * that, with its finished copy set aside: that is the one its verification is about. */
async function outgoing(project, { build, spent, took, until }) {
  if (heldToIt(project)) return judge(project, { asLive: true, address: true, until });
  const release = readState(project).release, address = process.env.SITE_URL || (release && release.production !== false ? new URL(release.url).origin : null);
  if (spent + took * 1.3 > LIMIT) return { stops: [], newer: [], tell: "I skipped looking the site over for being hidden from search or for forms that go nowhere, because it takes too long to build. It's still going out. Want me to look it over now?", skipped: "The site takes too long to build for it to be looked over as its host would build it, so it couldn't be checked for being hidden from search or for forms that go nowhere." };
  fs.mkdirSync(confined(project, '.palate/keep'), { recursive: true }); fs.renameSync(confined(project, 'dist'), confined(project, '.palate/keep/dist'));
  try {
    const problem = await build(project, { SITE_ENV: 'production', ...(address && { SITE_URL: address }) });
    if (problem) throw new Error(problem);
    return await judge(project, { asLive: true, address, until });
  } finally { putBack(project); }
}

async function check(project, event, { build: make = runBuild, look = checkFinish, inspect = outgoing, until, settled = () => {} } = {}) {
  const began = Date.now(); let took = 0; const build = async (...given) => { const from = Date.now(); try { return await make(...given); } finally { took = Math.max(took, Date.now() - from); } };
  if (!['start', 'edit', 'publish'].includes(event)) fail('Use keep --event start, edit or publish.');
  putBack(project);
  const state = readState(project), chosen = state.selection?.optionId;
  const idle = { ok: true, active: false, repeat: false, say: [], do: '', fixed: [], left: [], asked: [], notRun: [] };
  // Still being designed, or not built for the first time yet. A failed build later empties the built
  // site, and that is no reason to stop checking a finished one.
  if (event !== 'publish' && (!chosen || (!built(project) && !(event === 'edit' && readLast(project).known)))) return idle;
  if (event === 'publish' && !chosen) return { ...idle, ok: false, active: true, say: ['This site has no chosen design yet, so it isn\'t ready to go live.'], do: 'Select a direction and build the site before publishing.', notRun: ['No direction is chosen yet.'] };
  // Chosen and built isn't finished. Whoever comes back to it carries on where the checks are still to do.
  if (event === 'start' && !isFinished(project, state)) { const name = siteName(project); return { ...idle, active: true, finished: false, say: [`${name} isn't finished yet. The design is chosen and it's built, and the final checks haven't passed.`], do: `This site isn't finished, so it isn't ready to publish. Run ${command('status')} --project "${project}", then carry on where its \`next\` says, in references/live-build.md in the Palate package. What's left may be pages, the independent critic, the facts, each journey in a browser, and \`verify\`. Speak to the owner in plain words.` }; }
  if (event === 'start') { await meet(project, chosen, { all: true }); if (!readLast(project).known) saveLast(project, { known: routes(project) }); const answer = welcome(project, readState(project), chosen); saveLast(project, { askedOnline: true, toldUngraded: true }); return answer; }

  await meet(project, chosen, { all: false });
  const last = readLast(project), changedAt = newest(project);
  // Nothing has changed since the last look. What it left open is still open, so this isn't a pass, only not worth saying twice.
  if (event === 'edit' && last.at >= changedAt) return (last.owed ?? last.keys.length) || last.unbuilt ? { ...idle, ok: false, active: true, repeat: true, do: `Nothing has changed since the last check, and it left things open. See them: ${command('system check')} --project "${project}".` } : { ...idle, active: true };
  // A site from before the generated guide gets one, filled from the parts its pages use.
  if (olderSite(project)) { refreshGuideFiles(project, template()); const source = scanSource(project, { chosen }), before = readBefore(project) || new Set(); addToGuide(project, source.findings.filter(item => item.rule === 'part-not-in-guide' && before.has(keyOf(item))), source); }

  if (event === 'edit') {
    const { fixed, result } = fixSite(project, { pages: false });
    // A part made for the guide first is not on a page yet. That is the right order, so it waits for publishing.
    result.findings = result.findings.filter(item => item.rule !== 'unused-part'); const unbuilt = !built(project); if (unbuilt) result.notRun.push('The last build failed and left no finished pages, so titles, links, pictures and motion were not looked at. Run npm run build and fix what stops it.');
    result.ok = !result.findings.length && !result.notRun.length;
    const keys = result.findings.map(keyOf), told = fixed.some(item => !item.quiet), fresh = result.findings.filter(item => !last.keys.includes(keyOf(item))), again = !told && !fresh.length && (keys.length > 0 || unbuilt) && (!unbuilt || Boolean(last.unbuilt));
    saveLast(project, { at: Math.max(Date.now(), newest(project)), keys, unbuilt, owed: owing(project, result.findings), asked: nowAsked(project, result, result.findings.filter(item => item.ask), { pages: false }) });
    const answer = report(fixed, again ? { ...result, notRun: [] } : result, project, fresh); if (unbuilt && !again) answer.say = [...answer.say, 'The site didn\'t finish building, so I haven\'t been able to check the finished pages yet.'];
    return { ok: result.ok && !told, active: true, repeat: again, ...answer, notRun: result.notRun };
  }
  let { fixed, result } = fixSite(project, { pages: false });
  const finish = value => { const asks = value.findings.filter(item => item.ask); saveLast(project, { at: Date.now(), keys: value.findings.map(keyOf), unbuilt: !built(project), owed: owing(project, value.findings), asked: nowAsked(project, value, asks, { pages: value.pages?.length > 0 }), held: [...new Set([...(readLast(project).held || []), ...asks.map(keyOf)])] }); return { ok: value.ok, active: true, repeat: false, ...report(fixed, value, project) }; };
  if (result.findings.length || result.notRun.length) return finish(result);
  // Every fix since the last time is taken out, the site is built, and its words are written down. Then
  // the fixes go back in, and the words on the pages that would go live have to be the same.
  // The words are kept until the site is through, because a slow site can be cut off between the two builds.
  const pending = readLast(project).pending || [], kept = confined(project, '.palate/keep/words.json'); let words = null;
  const now = pending.length ? sha256(stable({ pending, source: fingerprint(project, chosen) })) : null;
  try { const saved = json(kept); if (now && saved.of === now) words = new Map(saved.words); } catch { /* none kept */ }
  if (pending.length && !words) {
    const out = swapFixes(project, pending, 'was');
    if (out.length) { let problem; try { problem = await build(project); if (!problem) { words = wordsOn(project); atomicJson(kept, { of: now, words: [...words] }); } } finally { swapFixes(project, out, 'now'); } if (problem) return finish({ ...result, ok: false, notRun: [problem] }); }
  }
  for (let round = 0; round < 2; round++) {
    if ((words && !round) || staleBuild(project, chosen)) { const problem = await build(project); if (problem) return finish({ ...result, ok: false, notRun: [problem] }); }
    const after = fixSite(project); fixed = [...fixed, ...after.fixed]; result = after.result;
    if (!after.fixed.length) break;
    result.notRun = ['The site was just corrected and needs building once more.'];
  }
  if (staleBuild(project, chosen)) { const problem = await build(project); result = problem ? { ...result, ok: false, notRun: [problem] } : checkSite(project); }
  if (words && !result.notRun.length) {
    if (changedWords(words, wordsOn(project), pending)) {
      swapFixes(project, pending, 'was'); saveLast(project, { pending: [], byHand: [...new Set([...(readLast(project).byHand || []), ...pending.map(fix => fix.key)])] });
      const problem = await build(project); fixed = []; result = fixSite(project).result; if (problem) result = { ...result, ok: false, notRun: [problem] };
      return finish(result);
    }
  }
  if (!result.notRun.length) { saveLast(project, { pending: [] }); fs.rmSync(kept, { force: true }); }
  // Questions nobody has answered are listed once more, for whoever is editing. After that the silence stands.
  const silent = (result.asked || []).filter(item => !(last.held || []).includes(keyOf(item)));
  const done = finish(result); if (!done.ok) return done;
  if (silent.length) { saveLast(project, { held: [...new Set([...(readLast(project).held || []), ...silent.map(keyOf)])] }); return { ...done, ok: false, do: `${report([], result, project, silent).do}\n\nThen publish again. What is left as it is by then goes live that way, and won't hold it again.`, once: true }; }
  // The site as visitors and search engines will meet it. An audit that breaks is said, and stops nobody.
  const found = keysIn(project); if (found.length) return holdKeys(done, found);
  let sent; try { sent = await inspect(project, { build, spent: Date.now() - began, took: Math.max(took, last.took || 0), until }); } catch (error) { sent = { stops: [], newer: [], tell: [couldnt('whether this site can be found in search and its forms send', "Open it once it's up, and ask me to look it over.")], skipped: `The finished site couldn't be checked for being hidden from search or for forms that go nowhere: ${error.message}` }; }
  saveLast(project, { took, at: Date.now() });
  const late = sent.stops.filter(item => /^(?:secret|settings)_published$/.test(item.code)); if (late.length) return holdKeys(done, late);
  if (sent.stops.length) return { ...done, ok: false, stops: sent.stops, do: `This has to be fixed before the site goes live:\n${todo(sent.stops)}\n\nFix each one, build and publish again. If the owner means a page to stay out of search, record that: ${command('audit details')} --project "${project}" names it.` };
  const heard = readLast(project).heard || [], name = item => `${item.code}|${item.page || ''}`, newer = sent.newer.filter(item => !heard.includes(name(item))), offered = offer(newer);
  const context = [offered && `The person has been told about these and asked if they want them fixed. Fix them if they say yes:\n${newer.slice(0, 40).map(row).join('\n')}\nAll of it: ${command('audit details')} --project "${project}"`, sent.unsure && !heard.includes('unsure') && "Couldn't tell whether search engines can find this site, because its address isn't recorded. Open it once it's live and look at /robots.txt.", sent.skipped].filter(Boolean).join('\n\n');
  // Whatever couldn't be told, or needs doing, in the owner's own words. Once each.
  const said = [sent.tell || []].flat().filter(line => !heard.includes(`tell|${line}`)), worry = [...said, ...(sent.unsure && !heard.includes('unsure') ? [couldnt('whether Google can find this site, because its address was never recorded', "Once it's up, tell me the address and I'll look.")] : [])];
  const hear = () => saveLast(project, { heard: [...heard, ...newer.map(name), ...(sent.unsure ? ['unsure'] : []), ...said.map(line => `tell|${line}`)] });
  // What nobody answered goes live as it is. The owner hears about it, once.
  const told = readLast(project).told || [], alone = (result.asked || []).filter(item => !told.includes(keyOf(item))), left = leftAlone(project, alone), live = [...worry, left, offered].filter(Boolean).join(' ') || undefined, before = done.say;
  if (live || context) { saveLast(project, { told: [...told, ...alone.map(keyOf)] }); hear(); Object.assign(done, { ...(live && { live, say: [...done.say, ...[...worry, left, offered].filter(Boolean)] }), ...(context && { context }) }); }
  if (!last.known) return done;
  // A page nobody has published before is held once against its siblings. Once: a small page can be what the owner wants.
  const held = last.held || [], fresh = result.pages.filter(page => !last.known.includes(page.route) && !held.includes(page.route) && !page.noindex && !page.error && !isPlain(page.route)).slice(0, 3), notes = [];
  // All that's left is a look at new pages beside the others. If there's no time for that, what was found still stands.
  if (fresh.length) settled({ ...done, context: [done.context, "There wasn't time to hold the new pages up beside the others. Look at them yourself, beside two others."].filter(Boolean).join('\n\n') });
  for (const page of fresh) { const made = await holdUp(project, readSystem(project), page.route, look); const found = [...made.short, ...made.finish].map(item => `- ${item.todo}`); if (found.length) notes.push(`${page.route} doesn't hold up beside its siblings yet:\n${found.join('\n')}`); if (made.notRun.length) notes.push(`${page.route}: ${made.notRun.join(' ')} Look at it yourself beside two others.`); }
  if (!notes.length) { saveLast(project, { known: routes(project) }); return done; }
  // Held after all, so nothing has gone live to tell anybody about yet.
  saveLast(project, { held: [...held, ...fresh.map(page => page.route)], told, heard });
  return { ...done, live: undefined, context: undefined, say: before, ok: false, once: true, do: `${notes.join('\n\n')}\n\nFix what is right for this page, build and publish again. It won't be held for this twice.` };
}
/** A private key stops it for good. A settings file with none in it is the owner's to choose. */
function holdKeys(done, found) {
  const locked = found.some(item => item.code === 'secret_published'), words = locked ? keyWords(found) : `${WORDS.settings_published.wrong} (${found.map(item => item.detail).slice(0, 4).join('; ')}) ${WORDS.settings_published.why}`;
  return { ...done, ok: false, locked, stops: found, say: [...done.say, words], do: `This has to be fixed before the site goes live. Tell the owner, and never repeat what it holds:\n${words}\n\nTake it out of the source and build again. If the site needs it, it belongs in the host's settings, read on the server.` };
}
const ANYWAY = '.palate/keep/anyway.json', PUBLISH = 160_000, SPARE = 15_000; // the hook gives up at 180 seconds, and the forms stop in time for the rest
/** Before going live. What it found is settled by the one rule in guard.mjs. */
export async function keep(project, event, { anyway, limit = PUBLISH, ...options } = {}) {
  if (event !== 'publish') return check(project, event, options);
  let found = null; const until = Date.now() + limit - SPARE, answer = await within(limit, () => check(project, event, { until, settled: value => { found = value; }, ...options }), () => { putBack(project); return found || { gaveUp: true, ok: false, active: true, repeat: false, say: [], do: '', fixed: [], left: [], asked: [], notRun: ["Couldn't finish: it took too long."] }; });
  if (answer.ok) return answer;
  const keys = keysIn(project), locked = answer.locked || keys.some(item => item.code === 'secret_published'); if (locked && !answer.locked) return holdKeys(answer, keys);
  const unsure = answer.notRun.length > 0 && !answer.left.length && !answer.stops && answer.notRun.every(line => /^Couldn't /.test(line));
  const now = sha256(stable({ source: fingerprint(project), stops: (answer.stops || []).map(item => `${item.code}|${item.page || ''}`).sort() })); let saved = null; try { saved = json(confined(project, ANYWAY)); } catch { /* nobody has chosen that */ }
  const reason = reasonGiven(anyway) || (saved?.of === now ? saved.reason : ''), sentence = text => (/[.!?]$/.test(text) ? text : `${text}.`);
  const stops = unsure ? [] : [...new Set([...(answer.stops || []).map(item => WORDS[item.code]?.wrong || item.code), ...answer.left.map(item => item.say), ...(answer.stops ? [] : answer.notRun), ...(answer.stops || answer.left.length || answer.notRun.length ? [] : answer.say)].filter(Boolean).map(sentence))].slice(0, 4);
  const why = unsure ? answer.notRun[0].replace(/^Couldn't \w+: /, '').split('. ')[0].replace(/\.$/, '') : '';
  const settled = decide({ stops: stops.length || unsure ? stops : ['Something was left to finish.'], unsure: unsure ? [couldnt(`this site before it went live, because ${why}`, "Open it once it's up, and ask me to look it over.")] : [], locked, reason });
  if (!settled.go) return settled.past && !answer.once ? { ...answer, do: `${answer.do}\n\n${wayPast(`${command('keep --event publish')} --project "${project}" --anyway "<their reason>"`)}` } : answer;
  if (reasonGiven(anyway)) { fs.mkdirSync(confined(project, '.palate/keep'), { recursive: true }); atomicJson(confined(project, ANYWAY), { of: now, reason, at: new Date().toISOString(), left: stops }); }
  return { ...answer, ok: true, do: '', live: settled.tell.join(' '), say: settled.tell };
}
/** Did a fix reach the words? Pages can differ between builds for reasons of their own (a clock, a quote of the day), so the difference has to hold something the fixes wrote or took out. */
function changedWords(before, after, fixes) {
  const value = text => text.slice(text.indexOf(':') + 1).replace(/!important/i, '').trim(), marks = [...new Set(fixes.flatMap(fix => [value(fix.was), value(fix.now), ...value(fix.now).match(/--[\w-]+/g) || []]))];
  const count = (list, mark) => list.reduce((sum, line) => sum + line.split(mark).length - 1, 0);
  for (const route of new Set([...before.keys(), ...after.keys()])) { const x = before.get(route) || [], y = after.get(route) || []; if (x.join('\n') !== y.join('\n') && marks.some(mark => count(x, mark) !== count(y, mark))) return true; }
  return false;
}
function runBuild(project, settings = {}) {
  if (!fs.existsSync(path.join(project, 'node_modules'))) return "Couldn't build: the site's packages are not installed. Run npm install, then try again.";
  const run = spawnSync('npm', ['run', 'build'], { cwd: project, encoding: 'utf8', timeout: 160000, env: { ...process.env, ...settings }, maxBuffer: 32 * 1024 * 1024 });
  if (run.error?.code === 'ETIMEDOUT') return "Couldn't build: it took too long.";
  return run.status === 0 ? null : `The site did not build: ${`${run.stderr || ''}\n${run.stdout || ''}`.replace(/\u001b\[[\d;]*m/g, '').trim().split('\n').filter(line => /error|fail|cannot|unexpected/i.test(line)).slice(0, 4).join(' ') || run.error?.message || 'no reason given'}`;
}

// ---- Coming back ---------------------------------------------------------------------------------

function siteFacts(project) {
  const file = path.join(project, 'src/site.ts'); if (!fs.existsSync(file)) return {};
  const { code } = readSource('site.ts', fs.readFileSync(file, 'utf8')), facts = {};
  for (let i = 0; i + 2 < code.length; i++) if (code[i].type === 'name' && code[i + 1].value === ':' && code[i + 2].type === 'string' && !(code[i].value in facts)) facts[code[i].value] = code[i + 2].value;
  return facts;
}
const day = value => new Date(value).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
const cleanTitle = text => text.replace(/&amp;/g, '&').replace(/&(?:#39|rsquo|apos);/g, '’').split(/\s+[|·–—]\s+/)[0].trim();
/** What the owner would call it. */
function siteName(project, home = readBuilt(project, { heads: true }).pages.find(page => page.route === '/')) { const { name } = siteFacts(project); return name && name !== 'Website project' ? name : cleanTitle(home?.title || 'Your site'); }
function welcome(project, state, chosen) {
  const { pages } = readBuilt(project, { heads: true }), shown = pages.filter(page => !page.redirect && !page.error && !page.noindex), clean = cleanTitle, home = shown.find(page => page.route === '/'), name = siteName(project, home);
  const menu = menuWords(home);
  const rest = shown.filter(page => page !== home && !isPlain(page.route)).map(page => menu.get(page.route) || clean(page.title)).filter(Boolean);
  const list = rest.length ? `: home${rest.length > 4 ? `, ${rest.slice(0, 4).join(', ')} and ${rest.length - 4} more` : `, ${rest.join(', ')}`}` : '';
  // A preview is recorded too, and is not a live site.
  const release = state.release?.production === false ? null : state.release, changed = release && newest(project) > Date.parse(release.at) + 1000;
  const say = [`${name} has ${shown.length} ${shown.length === 1 ? 'page' : 'pages'}${list}.`];
  const guess = unrecorded(project, state), ask = guess && !readLast(project).askedOnline;
  say.push(!release ? ask ? "I can't tell whether it's already online. Is it?" : state.online?.yes ? "It's online, and I have no record of when it was last published." : guess ? 'I have no record of when it was published.' : 'It\'s finished here, and I have no record of it being published.' : `It's live at ${new URL(release.url).host}, last published ${day(release.at)}. ${changed ? 'There are changes since then that aren\'t online yet.' : 'Everything you\'ve done is online.'}`);
  const routes = shown.map(page => page.route).join(' '), text = shown.map(page => page.title).join(' '), next = [];
  if (release?.ungraded && !readLast(project).toldUngraded) say.push(`It went out without a taste grade, so its design wasn't graded: ${release.ungraded.replace(/\.$/, '')}. Want me to try the grade again?`);
  if (!release) { if (!guess && !state.online?.yes) next.push('put it online'); } else if (changed) next.push('publish the changes that are waiting');
  const missing = (state.profile?.unresolved || []).map(item => typeof item === 'string' ? item : item?.question || item?.label || '').find(item => item && item.length < 110 && !/[`/{}_<>]|--/.test(item));
  if (missing) next.push(`settle what was left open last time (${missing.replace(/[.\s]+$/, '')})`);
  if (!/faq|question|answers/i.test(routes + text) && !shown.some(page => /FAQPage/.test(page.html))) next.push('add answers to the questions customers ask you most');
  if (['service', 'portfolio', 'hybrid'].includes(state.profile?.productKind) && !/work|project|case|gallery|portfolio/i.test(routes + text)) next.push('add a page showing recent work');
  if (!/about|team|story|people/i.test(routes + text)) next.push('add a page about who you are');
  if (release && Date.now() - Date.parse(release.at) > 60 * 864e5) next.push('check your prices, hours and photos are still right');
  if (next.length) say.push(`Worth doing next: ${next.slice(0, 3).join('; ')}.`);
  const waiting = readBefore(project, state)?.size || 0;
  return { ok: true, active: true, repeat: false, say, fixed: [], left: [], asked: [], notRun: [], do: `${ask ? `When they say whether it's online, record it: ${command('online yes')} --project "${project}", or online no. ` : ''}This is a finished Palate site. Before adding or changing anything, run ${command('system guide')} --project "${project}" and build only from what it lists: its colours, sizes, parts, motion and way of talking. A new part goes into the style guide first. When you finish an edit run ${command('keep --event edit')} --project "${project}", and before publishing the same with --event publish, unless a hook has just done it. Speak to the owner in plain words.${waiting ? ` ${waiting} older departures from the style guide are on record and are not yours to fix unless asked.` : ''}` };
}
export { isPage, routeOf };
