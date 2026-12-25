// Keeping a finished site whole after the build. Hooks call `keep` when a session starts, when an
// edit is finished and before anything is published; every app can call it by hand.
//   start    what this site is and what is worth doing next. Changes nothing on the site.
//   edit     fixes what has one right answer, reports the rest. Reads source only, no build.
//   publish  the same, then a fresh build and the pages themselves. Fails closed.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { atomicJson, confined, fail, json, readState } from '../project.mjs';
import { readSource } from './parse.mjs';
import { checkSite, fixSite, keyOf, olderSite, recordBefore, readBefore } from './check.mjs';
import { scanSource, isPage, routeOf } from './source.mjs';
import { scanBuilt, readBuilt, staleBuild, isPlain, menuWords } from './built.mjs';
import { addToGuide, refreshGuideFiles } from './guide.mjs';
import { holdUp } from './compare.mjs';
import { checkFinish } from './finish.mjs';
import { readSystem } from './tokens.mjs';

const LAST = '.palate/keep/last.json';
const live = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const template = () => [path.join(live, '../template'), path.join(live, '../../templates/live-astro-project')].find(at => fs.existsSync(at));
const command = action => `node "${path.join(live, '../palate.mjs')}" ${action}`;
const built = project => ['dist/index.html', 'dist/client/index.html'].some(name => fs.existsSync(path.join(project, name)));
const readLast = project => { try { return json(confined(project, LAST)); } catch { return { keys: [], at: 0 }; } };
function saveLast(project, value) { fs.mkdirSync(confined(project, '.palate/keep'), { recursive: true }); atomicJson(confined(project, LAST), { ...readLast(project), ...value }); }
const routes = project => readBuilt(project, { heads: true }).pages.map(page => page.route);
function newest(project) { let last = 0; const walk = at => { const stat = fs.lstatSync(at); last = Math.max(last, stat.mtimeMs); if (stat.isDirectory()) for (const name of fs.readdirSync(at)) walk(path.join(at, name)); }; for (const name of ['src', 'public', 'astro.config.mjs', 'package.json']) { const at = path.join(project, name); if (fs.existsSync(at)) walk(at); } return last; }

const spoken = list => { const all = [...new Set(list)]; return all.length > 5 ? [...all.slice(0, 4), `And ${all.length - 4} more like these.`] : all; };
const plain = ({ rule, file, line, route, also, ask, say, todo, selector, property, value }) => ({ rule, file, line, ...(ask && { ask }), ...(route && { route }), ...(also?.length && { also }), selector, property, value, say, todo });
function report(fixed, result, project) {
  const loud = fixed.filter(item => !item.quiet), left = result.findings;
  const lines = [];
  if (loud.length) lines.push(`Already changed for you; say it to the owner in these words, and act on their answer:\n${spoken(loud.map(item => item.say)).map(line => `- ${line}`).join('\n')}`);
  const row = item => `- ${item.file}${item.line ? `:${item.line}` : ''}${item.route ? ` (${item.route})` : ''}: ${item.todo}`, rows = list => [...new Set(list)].slice(0, 20).join('\n'), asks = left.filter(item => item.ask), rest = left.filter(item => !item.ask);
  if (rest.length) lines.push(`Fix these now, without asking the owner to:\n${rows(rest.map(row))}`);
  if (asks.length) lines.push(`These stand out. If the owner asked for it, it stays: keep it by the route given and don't ask again. If they didn't, leave it as it is and ask them:\n${rows(asks.map(item => `- "${item.say}"\n  ${row(item).slice(2)}`))}`);
  if (result.notRun.length) lines.push(`Not checked, so not passed:\n${result.notRun.map(line => `- ${line}`).join('\n')}`);
  if (lines.length) lines.push(`What this site is made of: ${command('system guide')} --project "${project}". Something genuinely new: ${command('system add')} --project "${project}" --input <file>.`);
  return { say: spoken([...loud, ...left].map(item => item.say)), do: lines.join('\n\n'), fixed: fixed.map(plain), left: left.map(plain), notRun: result.notRun };
}

async function meet(project, chosen, { all }) {
  if (readState(project).keep || !olderSite(project)) return;
  const source = scanSource(project, { chosen }), at = built(project) ? fs.statSync(path.join(project, fs.existsSync(path.join(project, 'dist/index.html')) ? 'dist/index.html' : 'dist/client/index.html')).mtimeMs : 0;
  const findings = [...source.findings, ...(at ? scanBuilt(project, source).findings : [])];
  // Met part way through a change: only what the last build already had counts as "before".
  const old = findings.filter(item => { if (all) return true; const file = path.join(project, item.file); return !fs.existsSync(file) || fs.statSync(file).mtimeMs <= at; });
  await recordBefore(project, old.map(keyOf));
}

export async function keep(project, event, { build = runBuild, look = checkFinish } = {}) {
  if (!['start', 'edit', 'publish'].includes(event)) fail('Use keep --event start, edit or publish.');
  const state = readState(project), chosen = state.selection?.optionId;
  const idle = { ok: true, active: false, repeat: false, say: [], do: '', fixed: [], left: [], notRun: [] };
  // Still being designed, or not built for the first time yet. A failed build later empties the built
  // site, and that is no reason to stop checking a finished one.
  if (event !== 'publish' && (!chosen || (!built(project) && !(event === 'edit' && readLast(project).known)))) return idle;
  if (event === 'publish' && !chosen) return { ...idle, ok: false, active: true, say: ['This site has no chosen design yet, so it isn\'t ready to go live.'], do: 'Select a direction and build the site before publishing.', notRun: ['No direction is chosen yet.'] };
  if (event === 'start') { await meet(project, chosen, { all: true }); if (!readLast(project).known) saveLast(project, { known: routes(project) }); return welcome(project, readState(project), chosen); }

  await meet(project, chosen, { all: false });
  const last = readLast(project), changedAt = newest(project);
  // Nothing has changed since the last look. What it left open is still open, so this isn't a pass, only not worth saying twice.
  if (event === 'edit' && last.at >= changedAt) return last.keys.length || last.unbuilt ? { ...idle, ok: false, active: true, repeat: true, do: `Nothing has changed since the last check, and it left things open. See them: ${command('system check')} --project "${project}".` } : { ...idle, active: true };
  // A site from before the generated guide gets one, filled from the parts its pages use.
  if (olderSite(project)) { refreshGuideFiles(project, template()); const source = scanSource(project, { chosen }), before = readBefore(project) || new Set(); addToGuide(project, source.findings.filter(item => item.rule === 'part-not-in-guide' && before.has(keyOf(item))), source); }

  if (event === 'edit') {
    const { fixed, result } = fixSite(project, { pages: false });
    // A part made for the guide first is not on a page yet. That is the right order, so it waits for publishing.
    result.findings = result.findings.filter(item => item.rule !== 'unused-part'); const unbuilt = !built(project); if (unbuilt) result.notRun.push('The last build failed and left no finished pages, so titles, links, pictures and motion were not looked at. Run npm run build and fix what stops it.');
    result.ok = !result.findings.length && !result.notRun.length;
    const keys = result.findings.map(keyOf), told = fixed.some(item => !item.quiet), again = (keys.length > 0 || unbuilt) && keys.every(key => last.keys.includes(key)) && (!unbuilt || Boolean(last.unbuilt)) && !told;
    saveLast(project, { at: Math.max(Date.now(), newest(project)), keys, unbuilt });
    const answer = report(fixed, result, project); if (unbuilt) answer.say = [...answer.say, 'The site didn\'t finish building, so I haven\'t been able to check the finished pages yet.'];
    return { ok: result.ok && !told, active: true, repeat: again, ...answer };
  }
  let { fixed, result } = fixSite(project, { pages: false });
  const finish = value => { saveLast(project, { at: Date.now(), keys: value.findings.map(keyOf), unbuilt: !built(project) }); return { ok: value.ok, active: true, repeat: false, ...report(fixed, value, project) }; };
  if (result.findings.length || result.notRun.length) return finish(result);
  for (let round = 0; round < 2; round++) {
    if (staleBuild(project, chosen)) { const problem = await build(project); if (problem) return finish({ ...result, ok: false, notRun: [problem] }); }
    const after = fixSite(project); fixed = [...fixed, ...after.fixed]; result = after.result;
    if (!after.fixed.length) break;
    result.notRun = ['The site was just corrected and needs building once more.'];
  }
  if (staleBuild(project, chosen)) { const problem = await build(project); result = problem ? { ...result, ok: false, notRun: [problem] } : checkSite(project); }
  const done = finish(result); if (!done.ok || !last.known) return done;
  // A page nobody has published before is held once against its siblings. Once: a small page can be what the owner wants.
  const held = last.held || [], fresh = result.pages.filter(page => !last.known.includes(page.route) && !held.includes(page.route) && !page.noindex && !page.error && !isPlain(page.route)).slice(0, 3), notes = [];
  for (const page of fresh) { const made = await holdUp(project, readSystem(project), page.route, look); const found = [...made.short, ...made.finish].map(item => `- ${item.todo}`); if (found.length) notes.push(`${page.route} doesn't hold up beside its siblings yet:\n${found.join('\n')}`); if (made.notRun.length) notes.push(`${page.route}: ${made.notRun.join(' ')} Look at it yourself beside two others.`); }
  if (!notes.length) { saveLast(project, { known: routes(project) }); return done; }
  saveLast(project, { held: [...held, ...fresh.map(page => page.route)] });
  return { ...done, ok: false, do: `${notes.join('\n\n')}\n\nFix what is right for this page, build and publish again. It won't be held for this twice.` };
}
function runBuild(project) {
  if (!fs.existsSync(path.join(project, 'node_modules'))) return 'The site\'s packages are not installed, so it could not be built. Run npm install, then try again.';
  const run = spawnSync('npm', ['run', 'build'], { cwd: project, encoding: 'utf8', timeout: 160000, maxBuffer: 32 * 1024 * 1024 });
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
function welcome(project, state, chosen) {
  const { pages } = readBuilt(project, { heads: true }), shown = pages.filter(page => !page.redirect && !page.error && !page.noindex), facts = siteFacts(project);
  const clean = text => text.replace(/&amp;/g, '&').replace(/&(?:#39|rsquo|apos);/g, '’').split(/\s+[|·–—]\s+/)[0].trim();
  const home = shown.find(page => page.route === '/'), name = facts.name && facts.name !== 'Website project' ? facts.name : clean(home?.title || 'Your site');
  const menu = menuWords(home);
  const rest = shown.filter(page => page !== home && !isPlain(page.route)).map(page => menu.get(page.route) || clean(page.title)).filter(Boolean);
  const list = rest.length ? `: home${rest.length > 4 ? `, ${rest.slice(0, 4).join(', ')} and ${rest.length - 4} more` : `, ${rest.join(', ')}`}` : '';
  // A preview is recorded too, and is not a live site.
  const release = state.release?.production === false ? null : state.release, changed = release && newest(project) > Date.parse(release.at) + 1000;
  const say = [`${name} has ${shown.length} ${shown.length === 1 ? 'page' : 'pages'}${list}.`];
  say.push(!release ? 'It\'s finished here, and I have no record of it being published.' : `It's live at ${new URL(release.url).host}, last published ${day(release.at)}. ${changed ? 'There are changes since then that aren\'t online yet.' : 'Everything you\'ve done is online.'}`);
  const routes = shown.map(page => page.route).join(' '), text = shown.map(page => page.title).join(' '), next = [];
  if (!release) next.push('put it online'); else if (changed) next.push('publish the changes that are waiting');
  const missing = (state.profile?.unresolved || []).map(item => typeof item === 'string' ? item : item?.question || item?.label || '').find(item => item && item.length < 110 && !/[`/{}_<>]|--/.test(item));
  if (missing) next.push(`settle what was left open last time (${missing.replace(/[.\s]+$/, '')})`);
  if (!/faq|question|answers/i.test(routes + text) && !shown.some(page => /FAQPage/.test(page.html))) next.push('add answers to the questions customers ask you most');
  if (['service', 'portfolio', 'hybrid'].includes(state.profile?.productKind) && !/work|project|case|gallery|portfolio/i.test(routes + text)) next.push('add a page showing recent work');
  if (!/about|team|story|people/i.test(routes + text)) next.push('add a page about who you are');
  if (release && Date.now() - Date.parse(release.at) > 60 * 864e5) next.push('check your prices, hours and photos are still right');
  if (next.length) say.push(`Worth doing next: ${next.slice(0, 3).join('; ')}.`);
  const waiting = readBefore(project, state)?.size || 0;
  return { ok: true, active: true, repeat: false, say, fixed: [], left: [], notRun: [], do: `This is a finished Palate site. Before adding or changing anything, run ${command('system guide')} --project "${project}" and build only from what it lists: its colours, sizes, parts, motion and way of talking. A new part goes into the style guide first. When you finish an edit run ${command('keep --event edit')} --project "${project}", and before publishing the same with --event publish, unless a hook has just done it. Speak to the owner in plain words.${waiting ? ` ${waiting} older departures from the style guide are on record and are not yours to fix unless asked.` : ''}` };
}
export { isPage, routeOf };
