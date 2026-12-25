import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Instruction and packaging contracts only. These do not prove native model compliance.
// The person running the build reads briefing-the-critic.md. The critic reads its own file. Neither
// needs the other's, so each rule is pinned in the file of whoever has to follow it.
const root = process.env.PALATE_CRITIC_PACKAGE || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const entry = fs.existsSync(path.join(root, 'skills/palate-website-builder/SKILL.md'))
  ? 'skills/palate-website-builder/SKILL.md' : 'SKILL.md';
const skill = read(entry), live = read('references/live-build.md');
const protocol = read('references/briefing-the-critic.md'), critic = read('agents/palate-critic.md');

test('host skill, live workflow, commands and verifier resolve the same critic protocol, and it names the critic', () => {
  for (const file of [entry, 'references/live-build.md', 'commands/jury.md', 'commands/grade.md', 'agents/palate-verifier.md']) {
    const links = [...read(file).matchAll(/\]\(([^)]*briefing-the-critic\.md(?:#[^)]*)?)\)/g)];
    assert.ok(links.length, `${file} has no critic protocol link`);
    for (const [, target] of links) {
      assert.equal(path.resolve(root, path.dirname(file), target.split('#')[0]), path.join(root, 'references/briefing-the-critic.md'), file);
    }
  }
  assert.match(protocol, /\]\(\.\.\/agents\/palate-critic\.md\)/);
  assert.match(critic, /^---\nname: palate-critic\ndescription: [^\n]+\n---/);
  assert.match(read('commands/jury.md'), /^---\ndescription: [^\n]+\nargument-hint:/);
  assert.match(read('commands/README.md'), /:jury`/);
});

test('nobody reads the critic instructions twice', () => {
  assert.doesNotMatch(critic, /briefing-the-critic\.md/, 'the critic would load the coordinator\'s half as well');
  assert.match(protocol, /don't open them, and don't send it this page/);
});

test('every page the new-site route links to is in the package', () => {
  for (const file of [entry, 'references/live-build.md', 'references/release.md', 'references/briefing-the-critic.md', 'agents/palate-critic.md']) {
    for (const [, target] of read(file).matchAll(/\]\((?!https?:)([^)#]+)(?:#[^)]*)?\)/g)) assert.ok(fs.existsSync(path.resolve(root, path.dirname(file), target)), `${file} links to ${target}`);
  }
  const heading = read('references/live-build.md').match(/^## 5\. Prove it$/m), link = read('agents/palate-verifier.md').includes('live-build.md#5-prove-it');
  assert.ok(heading && link, 'the verifier links to a section that exists');
});

test('live checkpoints occur after selection and before final handover without delaying options', () => {
  const select = live.indexOf('Record it with `select`');
  const direction = live.indexOf('**selected-direction pass**');
  const fullSite = live.indexOf('Finish all promised routes');
  const final = live.indexOf('**final-site pass**');
  const handover = live.indexOf('Reopen the preview after the native session returns');
  assert.ok(select >= 0 && select < direction && direction < fullSite);
  assert.ok(fullSite < final && final < handover);
  assert.match(live, /after the initial live options were shared, not as a gate on every option/);
  assert.match(skill, /Small edits do not restart this process/);
  assert.match(skill, /jury entry point/);
  assert.match(skill, /takes precedence over the legacy build route/);
  assert.ok(skill.indexOf('Explicit jury review') < skill.indexOf('Existing local codebase without that marker'));
});

test('correction, escalation and final repair share one persistent allowance', () => {
  assert.match(protocol, /at most four builder rounds/);
  assert.match(protocol, /Corrections, jury revisions and final repairs all use it up/);
  assert.match(protocol, /two rounds in a row show no improvement/);
  assert.match(protocol, /Write the count in `\.palate\/critique\/` before you hand over each round, including one that gets interrupted/);
  assert.match(protocol, /new stage, command or session doesn't reset it/);
  assert.match(protocol, /Only a new direction or scope the person asks for/);
  assert.match(protocol, /target not met/);
});

test('coordinator escalates observed craft gaps without manual invocation or rating prerequisite', () => {
  assert.match(skill, /autonomously escalate/);
  assert.match(skill, /no manual jury request or rating event is needed/);
  assert.match(protocol, /The coordinator owns escalation/);
  assert.match(protocol, /Do not wait for a manual jury request, a ladder result or a rating event/);
  assert.match(protocol, /Design below 9, or Creativity or Motion below 8/);
  assert.match(protocol, /useful signals, not required triggers/);
  assert.match(protocol, /Do not merely list those gaps at handover/);
  assert.match(protocol, /arbitrary spacing tweaks for a missing creative idea/);
  assert.match(protocol, /proceed without routine approval pauses/);
  assert.match(protocol, /limit to report, not a reason to redesign/);
  assert.match(read('commands/jury.md'), /additional entry, not a prerequisite/);
  for (const text of [skill, live, protocol, critic, read('README.md')]) {
    assert.doesNotMatch(text, /at most one focused correction round|Explicitly requested through `jury`|without restarting aesthetic iteration|instead of starting another aesthetic loop/);
  }
});

test('actual independent delegation, completion and unavailable-tool outcomes are explicit', () => {
  for (const text of ["the host's own agent tool", 'a separate builder', "the task isn't finished when you delegate it", 'resolved, unresolved or regressed', 'fresh critic', 'independence was unavailable', 'In Codex, or without a registered agent', 'Respect review-only requests and explicit limits on testing or changes']) {
    assert.ok(protocol.includes(text), text);
  }
  assert.match(critic, /don't edit the site, change project state, deploy or start other agents/);
  assert.match(critic, /mark every finding resolved, unresolved or regressed/);
});

test('critic checkpoints do not fall through to the grading instrument or legacy verifier', () => {
  assert.match(critic, /Don't run it yourself/);
  // The critic is not the only judge: the local grade's ladder is a second one at final verification.
  assert.match(live, /Taste: the second judge, separate from the builder and the critic/);
  assert.match(live, /node scripts\/palate.mjs facts check/);
  assert.match(live, /node scripts\/palate.mjs release --input/);
  const grade = read('commands/grade.md');
  assert.ok(grade.indexOf('Their internal scores do not trigger') < grade.indexOf('## A site can always be graded'));
  assert.match(grade, /Preserve an explicit request for this grading instrument as a separate task/);
  const verifier = read('agents/palate-verifier.md');
  assert.ok(verifier.indexOf('Do not execute the legacy gate list below') < verifier.indexOf('## What to run'));
  assert.match(verifier, /Return the independent .* to the main coordinator/);
});

test('jury weights, separate motion and unverified core journeys cannot be averaged into a pass', () => {
  const weights = [...critic.matchAll(/^\| (Design|Usability|Creativity|Content) \| (\d+)% \|$/gm)]
    .map(([, name, value]) => [name, Number(value)]);
  assert.deepEqual(weights, [['Design', 40], ['Usability', 30], ['Creativity', 20], ['Content', 10]]);
  assert.equal(weights.reduce((sum, [, weight]) => sum + weight, 0), 100);
  assert.match(critic, /Functionality, Completeness, Accessibility and Motion separately/);
  assert.match(critic, /at least 8 in every category and overall, with Design at least 9/);
  assert.match(critic, /withhold the overall if a weighted one is unverified/);
  assert.match(critic, /main journey that is broken or unverified, prevents a pass whatever the scores say/);
  assert.match(critic, /Normal motion is the primary experience/);
  assert.match(critic, /already-open door, final transform or drawn line does not prove/);
});

test('references, product identity, evidence and project-state boundaries survive packaging', () => {
  for (const text of ['at least three outstanding ones', 'Keep the same set between rounds', "Keep the chosen direction, the client's identity and pictures, and important addresses", 'is a critical defect', 'going offline and coming back', 'Never send the business a message', '`sourceFingerprint`']) {
    assert.ok(critic.includes(text), text);
  }
  assert.match(protocol, /not runtime verification or a deployment receipt/);
  assert.match(read('commands/jury.md'), /preview URL without editable source permits critique only/);
});

test('commands send people to where the commands are', () => {
  for (const name of ['adopt', 'edit', 'handover', 'page', 'pick', 'preview', 'publish', 'rollback', 'status']) {
    const route = read(`commands/${name}.md`).split('\n# ')[0];
    assert.doesNotMatch(route, /live-build\.md` for the exact commands/, `${name}: that page no longer lists them`);
  }
  for (const name of ['adopt', 'handover', 'pick', 'rollback', 'status']) assert.match(read(`commands/${name}.md`), /palate\.mjs (?:\w+ )?--help/, name);
  assert.match(read('commands/preview.md'), /npm run preview:live/); assert.match(read('commands/publish.md'), /references\/release\.md/);
});

// Codex copies a command as it is written: it never fills in ${CLAUDE_PLUGIN_ROOT}, and it leaves out
// any command that is over about 3,500 characters or uses $ARGUMENTS (seen in codex-cli 0.167).
test('page, edit, check and publish work in Codex as well as in Claude Code', () => {
  for (const name of ['page', 'edit', 'check', 'publish']) {
    const text = read(`commands/${name}.md`), older = read(`references/older-sites/${name}.md`);
    assert.ok(text.length < 3000, `${name} is ${text.length} characters`); assert.doesNotMatch(text, /\$ARGUMENTS|!`/, name);
    assert.match(text, /If that's a name and not a path, it's the nearest folder above this file that holds `scripts\/`/); assert.equal(text.split('CLAUDE_PLUGIN_ROOT').length, 2, 'named once, where the way round it is');
    assert.match(text, new RegExp(`references/older-sites/${name}\\.md`)); assert.doesNotMatch(older, /CLAUDE_PLUGIN_ROOT|\$ARGUMENTS/, 'nothing fills those in there'); assert.match(older, /<package>/);
  }
});

test('a finished site keeps the rules, and going live has one order', () => {
  for (const name of ['page', 'edit']) assert.match(read(`commands/${name}.md`), /"Always" list in `SKILL\.md`/, name);
  assert.match(read('commands/edit.md'), /`palate fact`/);
  const release = read('references/release.md'), order = ['`keep --event publish`', '`option`', '`verify`, with', 'Deploy.', 'Record it.'].map(text => release.indexOf(text));
  assert.ok(order.every((at, i) => at > (order[i - 1] ?? -1)), order.join());
  assert.match(read('commands/check.md'), /offer/);
});

// What a normal new build loads, held to a number. A rule added to one of these pages has to take
// the place of another. The figures are words, and each has a little room and no more.
const ROOM = { [entry]: 620, 'references/live-build.md': 1500, 'references/interactive-motion.md': 420, 'references/site-system.md': 700, 'references/briefing-the-critic.md': 650, 'agents/palate-critic.md': 850, 'references/local-grade.md': 420, 'references/release.md': 310 };
test('the pages a new build reads stay short', () => {
  const words = file => read(file).split(/\s+/).filter(Boolean).length;
  const list = execFileSync(process.execPath, [new URL('../palate.mjs', import.meta.url).pathname, '--help'], { encoding: 'utf8' }).split(/\s+/).filter(Boolean).length;
  assert.ok(list <= 430, `--help is ${list} words: put what a build doesn't need in its own part`);
  for (const [file, most] of Object.entries(ROOM)) assert.ok(words(file) <= most, `${file} is ${words(file)} words and has room for ${most}: take something out before adding`);
});
