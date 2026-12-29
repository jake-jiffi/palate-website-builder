import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { READ } from '../live/carry-on.mjs';
import { afterLooks } from '../live/critic.mjs';

// Instruction and packaging contracts only. These do not prove native model compliance.
// The person running a build reads the critic's part in live-build.md, and a jury review reads the same words in
// briefing-the-critic.md. The critic reads its own file, so each rule is pinned in the file of whoever has to follow it.
const root = process.env.PALATE_CRITIC_PACKAGE || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const entry = fs.existsSync(path.join(root, 'skills/palate-website-builder/SKILL.md'))
  ? 'skills/palate-website-builder/SKILL.md' : 'SKILL.md';
const skill = read(entry), live = read('references/live-build.md');
const words = text => text.split(/\s+/).filter(Boolean).length, body = text => text.replace(/^---\n[^]*?\n---\n/, '');
/** One part of a page, by its heading or its number, down to the next heading of its own size. */
const partOf = (page, name) => { const text = read(page), head = new RegExp(`^(#{2,3}) ${typeof name === 'number' ? `${name}\\. .*` : name}$`, 'm').exec(text); assert.ok(head, `${page} has no part called ${name}`); const after = text.slice(head.index + head[0].length), end = new RegExp(`^#{2,${head[1].length}} `, 'm').exec(after); return head[0] + (end ? after.slice(0, end.index) : after); };
const protocol = read('references/briefing-the-critic.md'), critic = read('agents/palate-critic.md');

test('host skill, live workflow, commands and verifier resolve the same critic protocol, and it names the critic', () => {
  for (const file of ['commands/jury.md', 'commands/grade.md', 'agents/palate-verifier.md']) {
    const links = [...read(file).matchAll(/\]\(([^)]*briefing-the-critic\.md(?:#[^)]*)?)\)/g)];
    assert.ok(links.length, `${file} has no critic protocol link`);
    for (const [, target] of links) {
      assert.equal(path.resolve(root, path.dirname(file), target.split('#')[0]), path.join(root, 'references/briefing-the-critic.md'), file);
    }
  }
  assert.match(protocol, /follow the package's `agents\/palate-critic\.md`/); assert.doesNotMatch(protocol, /\]\([^)]*palate-critic\.md/, 'a link to it is an invitation to open it');
  assert.match(critic, /^---\nname: palate-critic\ndescription: [^\n]+\n---/);
  assert.match(read('commands/jury.md'), /^---\ndescription: [^\n]+\nargument-hint:/);
  assert.match(read('commands/README.md'), /:jury`/);
});

test('nobody reads the critic instructions twice', () => {
  assert.doesNotMatch(critic, /briefing-the-critic\.md/, 'the critic would load the coordinator\'s half as well');
  assert.match(protocol, /has a page of its own, already loaded\. Never open it, and don't send it this one/);
});

test('the pages changed since the critic looked are named in the same order, whatever order they come back in', t => {
  const project = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'palate-order-')); t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  fs.mkdirSync(path.join(project, '.palate/critique'), { recursive: true }); fs.writeFileSync(path.join(project, '.palate/critique/looks.json'), JSON.stringify({ looks: [{ at: '2026-12-29T00:00:00.000Z', by: 'palate-critic', serious: [], pages: { '/': 'before', '/kept/': 'same' } }] }));
  const told = routes => afterLooks(project, { pages: () => ({ '/kept/': 'same', ...Object.fromEntries(routes.map(route => [route, 'now'])) }) }).tell.join(' '), few = ['/', '/about/', '/late/'], many = Array.from({ length: 10 }, (_, i) => `/p${i}/`);
  for (const [routes, words] of [[few, /changed since it looked: \/, \/about\/, \/late\/\./], [many, /changed since it looked: \/p0\/, .*\/p7\/ and 2 more\./]]) for (const order of [routes, [...routes].reverse()]) assert.match(told(order), words);
});
// Some builds read four pages again after a summary, because all they were told was which page to go back to.
test('a session that lost its place is sent to parts of one page, and every part it can be sent to is there', () => {
  assert.match(skill, /Read each page once\.\*\* If you lose your place, or the session was summarised, run `status`: its `next` names what to read now and at each later step/);
  const everything = ({ now, after }) => [...now, ...after.flatMap(([, ...parts]) => parts)], names = all => new Set(all.flatMap(([page, ...parts]) => (parts.length ? parts.map(part => `${page} ${part}`) : [page])));
  for (const [state, all] of Object.entries(READ)) {
    for (const [page, ...parts] of everything(all)) for (const part of parts) assert.ok(words(partOf(page, part)) > 20, `${state}: ${part} of ${page}`);
    // Whatever is left to do, each part it needs is on the list. Before a choice that's every part there is.
    const has = names(everything(all)), needs = [...(/a shop/.test(state) ? ['live-commerce.md'] : []), 'live-build.md Questions', 'live-build.md 1', 'live-build.md 4', 'live-build.md 5', 'live-build.md 6', 'live-build.md On every page', 'site-system.md', ...[2, 3, 4, 5].map(n => `design.md ${n}`), ...(/start|direction|options/.test(state) ? ['live-build.md 2', 'live-build.md 3', 'design.md 1'] : []), ...(/no plan/.test(state) ? ['design.md 1'] : [])];
    for (const one of needs) assert.ok(has.has(`references/${one}`), `"${state}" never names ${one}`);
    // The critic needs the preview's address, and what runs it is only in a section that's long past by then. What it asked for is a redesign first.
    for (const [step, ...parts] of all.after) if (/critic/.test(step)) { assert.ok(names(parts).has('references/live-build.md 6'), `${state}: ${step}`); if (/pass/.test(step)) assert.match(step, /npm run preview:live/, state); }
    assert.ok(names(all.now).has('references/live-build.md 1'), `"${state}" reads section 1 straight away: how to run Palate, and what never to do`);
  }
  // The rules those parts are named for, each in the part that's named.
  for (const [part, rules] of [[1, ['use the project\'s own `node scripts/palate.mjs`', 'never edit the state', 'Keep private guides out of library searches and `public/`', '](live-commerce.md)', '--help` gives a command\'s exact input']], [2, ['never another site\'s name, words, fonts or pictures', 'must start with https://app.palatemcp.com/']], ['On every page', ['These turn up when nobody chose', 'Leave `aria-label` off when there are words']]]) for (const rule of rules) assert.ok(partOf('references/live-build.md', part).includes(rule), rule);
  for (const [part, rules] of [[2, ['every main button goes there', 'three or four fields with the phone number beside it', 'Never make up a reassurance', '**Show the range:**']], [3, ['**holds the content or shapes it**', 'a stranger should still know whose site it is', '**Their own good photographs come first, and large,**', '**One action,**']], [4, ['**The first frame is a finished picture**']]]) for (const rule of rules) assert.ok(partOf('references/design.md', part).includes(rule), rule);
  assert.ok(live.indexOf('These turn up when nobody chose') < live.indexOf('Share the first link'), 'what gives a machine away comes before anything is shown');
  // What it says to do in section 4 follows these steps.
  assert.match(live, /\n1\. Record it with `select`\. Ask once for what's still open: missing details [^\n]*where it will be hosted [^\n]*whether anyone edits it [^\n]*where enquiries go/); assert.match(live, /\n6\. \*\*Refresh the `option`, then run `verify`\.\*\* Say what's in its `tell`\./);
  assert.match(live, /\n2\. Turn the chosen design into the system before any other page/); assert.match(live, /\n4\. Finish all promised routes and journeys\. First add each kind of inner page to the plan, section by section, starting with what the home page doesn't say\./, 'once one is chosen, and not for designs nobody picks');
});
test('the home page is looked at in the preview, with nothing built for it', () => { assert.match(partOf('references/live-build.md', 4), /\n3\. Build the rest of the home page from its plan, look at every stop with `look --page <preview address>` and redo the weakest\./, 'how as well: a summarised build is sent here and not to section 3'); });
test('a repair is checked by itself, and the whole of prove still has the last word', () => { assert.match(partOf('references/live-build.md', 5), /\n3\. [^\n]*Fix everything, check each repair by itself, then run `prove` once more\.\n4\. Run the \*\*final-site pass/); assert.match(live, /so don't run them one by one/, 'the first time through'); });
test('what changes the finished pages comes before they are proved', () => {
  assert.match(partOf('references/live-build.md', 4), /with `open inbox`, before `prove`\./); const proving = partOf('references/live-build.md', 5), audit = proving.indexOf('Run `npm audit`, and again if packages change.');
  assert.ok(audit > 0 && audit < proving.indexOf('**Run `prove`.**')); assert.equal(live.split('npm audit').length, 2, 'said once');
});
// One page fewer for a build to open, and to open again for its second look.
test('a build has the critic\'s part on the page it is already reading, in the same words a jury review gets', () => {
  const part = live.slice(live.indexOf('## 6. The critic\n') + 17), page = protocol.slice(protocol.indexOf('# The independent critic\n') + 25); assert.ok(part.length > 2000);
  assert.equal(part.replace(/^### /gm, '## ').trim(), page.trim()); for (const text of [skill, live]) assert.doesNotMatch(text, /briefing-the-critic\.md/, 'a build has no reason to open it');
});
test('every page the new-site route links to is in the package', () => {
  for (const file of [entry, 'references/live-build.md', 'references/release.md', 'references/client-guides.md', 'references/hosting-vercel.md', 'references/briefing-the-critic.md', 'agents/palate-critic.md']) {
    for (const [, target] of read(file).matchAll(/\]\((?!https?:)([^)#]+)(?:#[^)]*)?\)/g)) assert.ok(fs.existsSync(path.resolve(root, path.dirname(file), target)), `${file} links to ${target}`);
  }
  const heading = read('references/live-build.md').match(/^## 5\. Prove it$/m), link = read('agents/palate-verifier.md').includes('live-build.md#5-prove-it');
  assert.ok(heading && link, 'the verifier links to a section that exists');
});

test('the jury command says what a jury pass is, on its own page', () => {
  const jury = read('commands/jury.md'); assert.doesNotMatch(jury, /jury mode/); assert.match(jury, /\*\*jury pass\*\*\. That means three things\./); assert.match(jury, /at least three outstanding sites/); assert.match(critic, /final-site or jury pass/, 'the words the critic knows it by');
});
test("a client's guides stay private, and a build knows what to do when one won't open or two disagree", () => {
  assert.match(partOf('references/live-build.md', 1), /never upload them\. When one or its font won't open, or two disagree: \[client-guides\.md\]\(client-guides\.md\)/); const guides = read('references/client-guides.md');
  for (const text of ['Never upload one to a service that converts or reads files', 'Never say you followed a guide you didn\'t open', 'What the client says now comes first', 'the order the files came in, shows nothing', 'ask one question', 'Tell the person which font stands in for which']) assert.ok(guides.includes(text), text);
});
// SKILL.md says to leave shut any page the route doesn't link to, so a choice the route offers has to link to its page.
test('a page only some sites need is linked where the need comes up, and says what holds for this kind of site', () => {
  assert.match(partOf('references/live-build.md', 4), /or \[Sanity\]\(cms-and-draft-preview\.md\) if they do/); assert.match(read('references/release.md'), /Vercel's settings and domains: \[hosting-vercel\.md\]\(hosting-vercel\.md\)/); assert.doesNotMatch(skill, /cms-and-draft|hosting-vercel|client-guides/, 'nobody is sent to them before that');
  for (const name of ['cms-and-draft-preview', 'hosting-vercel']) assert.ok(read(`references/${name}.md`).slice(0, 200).includes('`palate.project.json`'), name);
});
test('live checkpoints occur after selection and before final handover without delaying options', () => {
  const select = live.indexOf('Record it with `select`');
  const direction = live.indexOf('**selected-direction pass**');
  const fullSite = live.indexOf('Finish all promised routes');
  const final = live.indexOf('**final-site pass**');
  const handover = live.indexOf('Reopen the preview after the native session returns');
  assert.ok(select >= 0 && select < direction && direction < fullSite);
  assert.ok(fullSite < final && final < handover);
  assert.match(live, /isn't a gate on every option/);
  assert.match(skill, /Small edits do not restart this process/);
  assert.match(skill, /jury entry point/);
  assert.match(skill, /takes precedence over the legacy build route/);
  assert.ok(skill.indexOf('Explicit jury review') < skill.indexOf('Existing local codebase without that marker'));
});

test('the critic looks twice and no more, and the pages say what happens to the last repairs', () => {
  assert.match(protocol, /That's all a new site gets, and Palate counts\.\*\* A third is refused/); assert.match(protocol, /new direction, stage, command or session doesn't reset it/); assert.match(protocol, /Only the person asking for another look does/);
  assert.match(protocol, /make the last repairs in one go and check each one yourself/); assert.match(protocol, /Never wave through anything the critic called serious:\*\* fix it, or hand over saying it isn't fixed\. Tell the person what the critic never saw/); assert.match(protocol, /target not met/);
  assert.match(live, /second and last look, in section 6/); assert.match(live, /The critic doesn't look again/); assert.match(critic, /You look twice at most/); assert.match(critic, /record your look: `node scripts\/palate\.mjs critic --input/); assert.match(skill, /critic\*\* looks twice/);
  for (const text of [skill, live, protocol, critic, read('README.md'), read('commands/jury.md'), read('commands/README.md')]) assert.doesNotMatch(text, /four(?: shared|-round| builder)? ?rounds?|while rounds remain|shared rounds/i);
});
test('a build runs every check with one command, and never reads a page twice to finish', () => {
  assert.match(live, /\*\*Run `prove`\.\*\* It builds once and runs every check, so don't run them one by one/); assert.match(live, /then run `verify`/);
  const hook = read('hooks/palate-wait.mjs').replace(/\/\*\*?[^]*?\*\//g, ''); assert.doesNotMatch(hook, /references\/|section \d/, 'the hook says what to do, and sends nobody to a page');
});

test('coordinator escalates observed craft gaps without manual invocation or rating prerequisite', () => {
  assert.match(skill, /autonomously escalate/);
  assert.match(protocol, /You own escalation/);
  assert.match(protocol, /Do not wait for a manual jury request, a ladder result or a rating event/);
  assert.match(protocol, /Design below 9, or Creativity or Motion below 8/);
  assert.match(protocol, /useful signals, not required triggers/);
  assert.match(protocol, /don't just list it at handover/);
  assert.match(protocol, /arbitrary spacing tweaks for a missing creative idea/);
  assert.match(protocol, /proceed without routine approval pauses/);
  assert.match(protocol, /limit to report, not a reason to redesign/);
  assert.match(read('commands/jury.md'), /additional entry, not a prerequisite/);
  for (const text of [skill, live, protocol, critic, read('README.md')]) {
    assert.doesNotMatch(text, /at most one focused correction round|Explicitly requested through `jury`|without restarting aesthetic iteration|instead of starting another aesthetic loop/);
  }
});

test('actual independent delegation, completion and unavailable-tool outcomes are explicit', () => {
  for (const text of ["the host's own agent tool", 'a separate builder', "the task isn't finished when you delegate it", 'fresh critic', 'independence was unavailable', 'In Codex, or without a registered agent', 'Respect review-only requests and explicit limits on testing or changes']) {
    assert.ok(protocol.includes(text), text);
  }
  assert.match(critic, /don't edit the site, change project state, deploy or start other agents/);
  assert.match(critic, /mark every finding resolved, unresolved or regressed/);
});

// Claude Code stops background agents ten minutes after the last turn when nobody is there, and loses what they found.
test('a build with nobody there waits for its critic, and says so when it could not', () => {
  assert.match(protocol, /With nobody there, never end your turn while an agent is working.*foreground \(`run_in_background: false` in Claude Code\).*10 to 20 minutes.*the site isn't finished/);
  assert.match(live, /With nobody there, never end your turn while an agent is working.*say first that the site isn't finished/s);
  assert.match(critic, /missing pages aren't failures/, 'said once, to the one who needs it');
});
test('critic checkpoints do not fall through to the grading instrument or legacy verifier', () => {
  assert.match(critic, /Don't run the local grade/);
  // Nobody grades a site unless the person wants it, and an ungraded one says so.
  assert.match(live, /design isn't graded unless the person asks/); assert.match(live, /\.palate\/evidence\/facts\.json/);
  assert.match(live, /only `release` marks a site released/);
  const grade = read('commands/grade.md');
  assert.ok(grade.indexOf('Their internal scores do not trigger') < grade.indexOf('## A site can always be graded'));
  assert.match(grade, /Preserve an explicit request for this grading instrument as a separate task/);
  const verifier = read('agents/palate-verifier.md');
  assert.ok(verifier.indexOf('Do not execute the legacy gate list below') < verifier.indexOf('## What to run'));
  assert.match(verifier, /Return the independent .* to the main coordinator/);
});

test('jury weights, separate motion and unverified core journeys cannot be averaged into a pass', () => {
  const weights = [...critic.match(/The overall is ([^.]+)\./)[1].matchAll(/(\w+) (\d+)%/g)]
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
  for (const text of ['at least three outstanding ones', 'Keep the same set between looks', "Keep the chosen direction, the client's identity and pictures, and important addresses", 'is a critical defect', 'going offline and coming back', 'Never send the business a message']) {
    assert.ok(critic.includes(text), text);
  }
  assert.match(protocol, /not runtime verification or a deployment receipt/); assert.match(critic, /Could another trade use it unchanged\?/); assert.match(critic, /Does it show what its caption says\?/);
  assert.match(read('commands/jury.md'), /preview URL without editable source permits critique only/);
});

// Tried on a made-up site of two pages: a critic that wasn't told what to look for named the repeat first.
test('the critic asks what each inner page adds', () => { assert.match(critic, /\*\*Inner pages\.\*\* What does each one add\? Telling the home page's story again is a defect\./); });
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
  const release = read('references/release.md'), order = ['`keep --event publish`', '`option`', '`prove`, then `verify`', 'Deploy.', 'Record it.'].map(text => release.indexOf(text));
  assert.ok(order.every((at, i) => at > (order[i - 1] ?? -1)), order.join());
  assert.match(read('commands/check.md'), /offer/);
});

// What a new build is told, held to a number: each page as it stands, front matter and all, the critic's page once more
// for its second look, and every command's help a build can ask for. A rule added here has to take another's place.
// Each page has its own limit as well, so one can't fill up with what another gave back.
const ROOM = { [entry]: 550, 'references/live-build.md': 1795, 'references/design.md': 985, 'references/site-system.md': 430, 'agents/palate-critic.md': 825, 'references/briefing-the-critic.md': 505, 'references/finished-site.md': 260, 'references/local-grade.md': 420, 'references/release.md': 310 };
const CORE = [entry, 'references/live-build.md', 'references/design.md', 'references/site-system.md', 'agents/palate-critic.md'], ASKED = ['', 'init', 'source', 'option', 'select', 'palette', 'system', 'seo', 'facts', 'look', 'motion', 'prove', 'critic', 'verify', 'open'];
test('everything a new build is told comes to 6,200 words or fewer, and no page outgrows its own room', t => {
  const help = Object.fromEntries(ASKED.map(name => [name || 'the list', words(execFileSync(process.execPath, [new URL('../palate.mjs', import.meta.url).pathname, ...(name ? [name] : []), '--help'], { encoding: 'utf8' }))])), pages = Object.fromEntries(CORE.map(file => [file, words(read(file))])), sum = all => Object.values(all).reduce((total, one) => total + one, 0), again = words(body(read('agents/palate-critic.md')));
  const total = sum(pages) + again + sum(help); t.diagnostic(`${total} words: ${Object.entries(pages).map(([file, n]) => `${file} ${n}`).join(', ')}, the critic's page again ${again}, help ${sum(help)}`);
  assert.ok(total <= 6200, `a build is told ${total} words: take something out before adding`); for (const [name, n] of Object.entries(help)) assert.ok(n <= 120, `${name} --help is ${n} words`);
  // And what a lost place costs on top, wherever it happens. Being summarised is the ordinary thing, so what's read at once
  // is held to 700. The rest is for when each step comes, and only if it's needed again, so that is counted and said.
  const cost = all => { const parts = new Map(); for (const [page, ...named] of all) for (const part of named.length ? named : ['']) parts.set(`${page} ${part}`, words(part === '' ? read(page) : partOf(page, part))); if (parts.has('references/live-build.md 3')) parts.delete('references/live-build.md On every page'); return [...parts.values()].reduce((sum, n) => sum + n, 0); };
  for (const [state, { now, after }] of Object.entries(READ)) { const first = cost(now), most = cost([...now, ...after.flatMap(([, ...parts]) => parts)]); t.diagnostic(`${state}: ${first} words at once, ${most} named in all`); assert.ok(first <= 700, `"${state}" reads ${first} words straight away`); }
  for (const [file, most] of Object.entries(ROOM)) assert.ok(words(read(file)) <= most, `${file} is ${words(read(file))} words and has room for ${most}: take something out before adding`);
  // Somebody with a website already is sent to one command, and what it needs said is in that command's own help and answers.
  const old = execFileSync(process.execPath, [new URL('../palate.mjs', import.meta.url).pathname, 'old-site', '--help'], { encoding: 'utf8' }); assert.ok(partOf('references/live-build.md', 1).includes('**A website already? Run `old-site --help` first.**')); assert.ok(!ASKED.includes('old-site')); t.diagnostic(`old-site --help: ${words(old)} words more, with an old website`); assert.ok(words(old) <= 160, `old-site --help is ${words(old)} words`);
});
// The list is read in Claude from one page and in every other tool from the other.
test('the list of what gives a machine away is the same wherever it is read', () => {
  const list = file => read(file).match(/These turn up when nobody chose\.[^]*?(\n- \*\*Type:[^]*?)\n\n/)?.[1];
  assert.ok(list('references/live-build.md')?.split('\n- ').length === 7, 'type, colour, layout, pictures, movement and words'); assert.equal(list('references/core-doctrine.md'), list('references/live-build.md'));
});
test('a direction is planned to the footer before it is drawn, words before shapes', () => {
  const design = read('references/design.md'); assert.match(live, /\]\(design\.md\) now/);
  for (const text of ['one inner page, the form with its mistakes and its thank you, and the footer', 'data-signature="what it is"', '`--phone-bar`', '`word-spacing`']) assert.ok(design.includes(text), text);
  assert.match(partOf('references/design.md', 2), /Write the answers first, in the words the page will show, and shape each to fit: one line is a strip or joins the next, never by itself in a part that stays put\. Later directions reuse the answers\. Save it in/);
});
