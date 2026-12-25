import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { execute } from '../live/cli.mjs';
import { readState, readStatus, fingerprint, listFiles, sha256 } from '../live/project.mjs';

const cli = fileURLToPath(new URL('../palate.mjs', import.meta.url));
const projectModule = new URL('../live/project.mjs', import.meta.url).href;
const cliModule = new URL('../live/cli.mjs', import.meta.url).href;
const base = fs.realpathSync(os.tmpdir());
function setup(t) {
  const root = fs.mkdtempSync(path.join(base, 'palate-live-runtime-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return { root, project: path.join(root, 'site') };
}
function write(project, name, value) { const output = path.join(project, name); fs.mkdirSync(path.dirname(output), { recursive: true }); fs.writeFileSync(output, typeof value === 'string' ? value : JSON.stringify(value)); return output; }
async function mutate(project, command, input = {}, extra = {}) {
  const inputFile = path.join(path.dirname(project), `input-${crypto.randomUUID()}.json`); fs.writeFileSync(inputFile, JSON.stringify(input));
  return execute({ command, project, input: inputFile, expect: String(readState(project).revision), op: crypto.randomUUID(), ...extra });
}
async function initial(t) { const fixture = setup(t); await execute({ command: 'init', project: fixture.project, expect: '0', op: 'initial' }); return fixture; }
async function source(project) { return mutate(project, 'source', { productKind: 'service', platform: 'wordpress', facts: ['Source business'], routes: ['/'], journeys: ['enquiry'] }); }
async function ready(project, id = 'a') {
  write(project, `src/directions/${id}/index.astro`, `<h1>${id}</h1>`);
  return mutate(project, 'option', { id, status: 'ready', referenceDecisions: [{ slug: 'aesop' }], readsUnchecked: 'No hook runs in this test', label: id, previewUrl: `http://127.0.0.1:4321/_palate/directions/${id}` });
}
const liveDist = fileURLToPath(new URL('./fixtures/live-dist', import.meta.url));
/** A project whose stub astro builds .stub-dist (an SEO-clean site) into dist, with passing evidence for every scope. */
async function verifiable(t) {
  const fixture = await initial(t); const { project } = fixture;
  for (const [from, to] of [['site.ts', 'src/site.ts'], ['index.astro', 'src/pages/index.astro']]) fs.copyFileSync(fileURLToPath(new URL(`./fixtures/live-site/${from}`, import.meta.url)), path.join(project, to));
  await source(project); await ready(project); await mutate(project, 'select', { optionId: 'a' });
  write(project, '.palate/old-site.json', { none: 'the old one had a single page' });
  // A stub astro keeps the real "astro check" / "astro build" scripts without installing Astro.
  const astro = write(project, 'node_modules/.bin/astro', '#!/bin/sh\ncase "$1" in check) exit 0;; build) rm -rf dist && cp -R .stub-dist dist;; *) exit 1;; esac\n');
  fs.chmodSync(astro, 0o755); fs.cpSync(liveDist, path.join(project, '.stub-dist'), { recursive: true });
  write(project, '.palate/evidence/browser.json', { cases: [{ name: 'enquiry journey', result: 'passed' }] });
  write(project, '.palate/evidence/facts.json', { opening: { fact: 'Seven days a week', source: 'client brief', words: 'seven days a week' }, claims: [{ page: '/', quote: 'Harbour Drain Co clears blocked drains in Newcastle, seven days a week.', source: 'profile', verdict: 'supported' }] });
  write(project, '.palate/grade/local-grade.json', { ladder: { applicable: true, rung: 'comparable' }, flattery: { risk: false } });
  write(project, 'src/styles/system.css', 'h1{font-size:var(--h1)}h2{font-size:var(--h2)}h3{font-size:var(--h3)}h4{font-size:var(--h4)}h5{font-size:var(--h5)}h6{font-size:var(--h6)}.padding-global{}.container-large{}.padding-section-large{}.heading-style-h1{}.heading-style-h2{}.heading-style-h3{}.heading-style-h4{}.heading-style-h5{}.heading-style-h6{}.text-size-regular{}'); await ready(project);
  return fixture;
}
const run = (scope, ...argv) => ({ scope, argv });
const verifyInput = {
  commands: [run('check', 'npm', 'run', 'check'), run('build', 'npm', 'run', 'build'), run('system', 'node', 'scripts/palate.mjs', 'system', 'check'), run('seo', 'node', 'scripts/palate.mjs', 'seo', 'check'), run('facts', 'node', 'scripts/palate.mjs', 'facts', 'check')],
  reviews: [{ scope: 'browser', path: '.palate/evidence/browser.json', result: 'passed' }, { scope: 'taste', path: '.palate/grade/local-grade.json', result: 'passed' }],
};
function child(args) {
  return new Promise(resolve => { const proc = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] }); let stdout = '', stderr = ''; proc.stdout.on('data', data => stdout += data); proc.stderr.on('data', data => stderr += data); proc.on('exit', (code, signal) => resolve({ code, signal, stdout, stderr })); });
}
test('neutral creation is empty-target only and the pinned wrapper works without a host', async t => {
  const { root, project } = await initial(t);
  const state = readState(project); assert.equal(state.profile, null); assert.equal(state.stage, 'initialising'); assert.deepEqual(state.directions, []);
  const result = spawnSync(process.execPath, [path.join(project, 'scripts/palate.mjs'), 'status'], { cwd: root, env: { PATH: process.env.PATH }, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr); assert.equal(JSON.parse(result.stdout).state.projectId, state.projectId);
  assert.equal((await execute({ command: 'init', project, expect: '0', op: 'initial' })).projectId, state.projectId);
  const occupied = path.join(root, 'occupied'); write(occupied, 'AGENTS.md', 'Keep me');
  await assert.rejects(execute({ command: 'init', project: occupied, expect: '0', op: 'other' }), /empty/); assert.equal(fs.readFileSync(path.join(occupied, 'AGENTS.md'), 'utf8'), 'Keep me');
  fs.appendFileSync(path.join(project, '.palate/runtime/live/project.mjs'), '\n// altered');
  const changed = spawnSync(process.execPath, [path.join(project, 'scripts/palate.mjs'), 'status'], { encoding: 'utf8' }); assert.equal(changed.status, 1); assert.match(changed.stderr, /runtime content changed/i);
});
test('operation replay is stable and conflicting payload or revision preserves state bytes', async t => {
  const { project, root } = await initial(t);
  const input = write(root, 'source.json', { productKind: 'service', platform: 'wordpress' });
  const args = { command: 'source', project, input, expect: '1', op: 'source-1' };
  const first = await execute(args), bytes = fs.readFileSync(path.join(project, 'palate.project.json'));
  assert.deepEqual(await execute(args), first);
  write(root, 'source.json', { productKind: 'portfolio', platform: 'wordpress' }); await assert.rejects(execute(args), /different input/);
  await assert.rejects(execute({ ...args, op: 'stale' }), /Revision conflict/); assert.deepEqual(fs.readFileSync(path.join(project, 'palate.project.json')), bytes);
});
test('isolated directions keep evidence while shared and source-profile changes invalidate it', async t => {
  const { project } = await initial(t); await source(project); await ready(project);
  const first = fingerprint(project, 'a'); await ready(project, 'b'); assert.equal(fingerprint(project, 'a'), first); assert.equal(readStatus(project).validity.directions[0].current, true);
  await mutate(project, 'select', { optionId: 'a' });
  write(project, 'src/shared.css', 'body{color:navy}'); assert.equal(readStatus(project).validity.selectionCurrent, false);
  await assert.rejects(mutate(project, 'select', { optionId: 'a' }), /changed/);
  await ready(project); assert.equal(readStatus(project).validity.selectionCurrent, true);
  await mutate(project, 'source', { productKind: 'service', platform: 'unknown', facts: ['New facts'] }); assert.equal(readStatus(project).validity.selectionCurrent, false);
});
test('intake provenance and option proposals survive late brand updates and a fresh restored wrapper', async t => {
  const { project, root } = await initial(t);
  const wrapperStatus = target => {
    const result = spawnSync(process.execPath, [path.join(target, 'scripts/palate.mjs'), 'status'], { cwd: root, env: { PATH: process.env.PATH }, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr); return JSON.parse(result.stdout);
  };
  const empty = { productKind: 'unknown', platform: 'unknown', facts: [], identity: [], assets: [], routes: [], journeys: [], integrations: [], unresolved: [], artefacts: [] };
  await mutate(project, 'source', empty); assert.deepEqual(wrapperStatus(project).state.profile, empty);
  write(project, '.palate/evidence/intake.json', { origin: 'supplied guide', inspected: true });
  const profile = {
    ...empty, productKind: 'service',
    facts: ['Legacy text remains valid', { status: 'supplied', value: 'Acoustic panels for studios', basis: { file: 'guide.pdf', page: 1 } }],
    identity: [{ status: 'supplied', value: { colour: '#003C46' }, basis: 'guide.pdf page 2' }, { status: 'supplied', value: 'Keep the logo proportions', basis: 'guide.pdf page 3' }],
    assets: [{ status: 'supplied', value: 'logo.svg', basis: { visibility: 'public', source: 'client attachment' } }],
    routes: [{ status: 'proposed', value: '/', basis: 'one-page studio brief' }],
    journeys: [{ status: 'supplied', value: 'Explore panels and enquire', basis: 'user brief' }],
    integrations: [{ status: 'unknown', value: 'Enquiry delivery', basis: 'no backend supplied' }],
    unresolved: [{ status: 'unknown', value: 'Font licence availability', basis: 'guide omits licence details' }],
    artefacts: ['.palate/evidence/intake.json'],
  };
  await mutate(project, 'source', profile);
  const proposals = { a: 'Proposed identity: editorial serif and sliding panel composition.', b: 'Proposed identity: geometric sans and spatial tile composition.' };
  for (const id of ['a', 'b']) {
    write(project, `src/directions/${id}/index.astro`, `<h1>Studio ${id}</h1>`);
    await mutate(project, 'option', { id, status: 'ready', referenceDecisions: [{ slug: 'aesop' }], readsUnchecked: 'No hook runs in this test', rationale: proposals[id], previewUrl: `http://127.0.0.1:4321/_palate/directions/${id}` });
    assert.equal(readStatus(project).validity.directions.find(direction => direction.id === 'a').current, true);
    assert.deepEqual(readState(project).profile, profile);
  }
  await mutate(project, 'select', { optionId: 'a' });
  const selected = wrapperStatus(project), choice = selected.state.selection;
  assert.equal(choice.optionId, 'a'); assert.equal(selected.validity.selectionCurrent, true);
  const newColour = { status: 'supplied', value: { colour: '#174C3C' }, basis: 'later explicit user instruction, supersedes guide.pdf page 2' };
  const chosenProposal = { status: 'proposed', value: 'Editorial serif', basis: 'selected option a' };
  const merged = { ...selected.state.profile, identity: [newColour, ...selected.state.profile.identity.slice(1), chosenProposal] };
  await mutate(project, 'source', merged);
  const expected = { ...profile, identity: [newColour, profile.identity[1], chosenProposal] };
  const stale = wrapperStatus(project);
  assert.deepEqual(stale.state.profile, expected); assert.deepEqual(stale.state.selection, choice);
  assert.equal(stale.validity.selectionCurrent, false); assert.ok(stale.validity.directions.every(direction => !direction.current));
  await mutate(project, 'option', { id: 'a', status: 'ready', referenceDecisions: [{ slug: 'aesop' }], readsUnchecked: 'No hook runs in this test' });
  const refreshed = wrapperStatus(project);
  assert.equal(refreshed.validity.selectionCurrent, true);
  assert.equal(refreshed.validity.directions.find(direction => direction.id === 'b').current, false);
  assert.deepEqual(refreshed.state.selection, choice); assert.deepEqual(refreshed.state.profile, expected);
  assert.deepEqual(Object.fromEntries(refreshed.state.directions.map(direction => [direction.id, direction.rationale])), proposals);
  const checkpoint = await mutate(project, 'checkpoint', {}, { action: 'create' });
  const into = path.join(root, 'restored-intake');
  await execute({ command: 'checkpoint', action: 'restore', project, id: checkpoint.checkpoint.id, into, expect: String(readState(project).revision), op: 'restore-intake' });
  const restored = wrapperStatus(into);
  assert.deepEqual(restored.state.profile, expected); assert.deepEqual(restored.state.selection, choice);
  assert.deepEqual(Object.fromEntries(restored.state.directions.map(direction => [direction.id, direction.rationale])), proposals);
  assert.equal(restored.validity.selectionCurrent, false);
  assert.ok(restored.state.directions.every(direction => direction.status === 'pending' && !direction.previewUrl));
  assert.ok(restored.validity.directions.every(direction => !direction.current));
  const marker = path.join(into, 'palate.project.json'), before = fs.readFileSync(marker);
  const unsafe = write(root, 'unsafe-intake.json', { ...restored.state.profile, integrations: [...restored.state.profile.integrations, { basis: { attachment: [{ accessToken: 'synthetic-test-value' }] } }] });
  const rejected = spawnSync(process.execPath, [path.join(into, 'scripts/palate.mjs'), 'source', '--input', unsafe, '--expect', String(restored.state.revision), '--op', 'unsafe-intake'], { cwd: root, env: { PATH: process.env.PATH }, encoding: 'utf8' });
  assert.equal(rejected.status, 1); assert.match(rejected.stderr, /Credentials do not belong/);
  assert.deepEqual(fs.readFileSync(marker), before); assert.deepEqual(wrapperStatus(into).state, restored.state);
});
test('two native processes cannot both select at the same revision', async t => {
  const { project, root } = await initial(t); await source(project); await ready(project); await ready(project, 'b');
  const revision = String(readState(project).revision), a = write(root, 'a.json', { optionId: 'a' }), b = write(root, 'b.json', { optionId: 'b' });
  const results = await Promise.all([a, b].map((input, index) => child([cli, 'select', '--project', project, '--input', input, '--expect', revision, '--op', `select-${index}`])));
  assert.deepEqual(results.map(result => result.code).sort(), [0, 1]); assert.equal(readState(project).revision, Number(revision) + 1); assert.match(results.find(result => result.code === 1).stderr, /REVISION_CONFLICT/);
});
test('a killed writer leaves valid old state and its proven-dead claim can be recovered', async t => {
  const { project, root } = await initial(t); const before = fs.readFileSync(path.join(project, 'palate.project.json'));
  const input = write(root, 'source.json', { productKind: 'service', platform: 'wordpress' });
  const script = `import fs from 'node:fs'; import {execute} from ${JSON.stringify(cliModule)}; const rename=fs.renameSync; fs.renameSync=(a,b)=>{if(b===${JSON.stringify(path.join(project, 'palate.project.json'))}) process.kill(process.pid,'SIGKILL'); return rename(a,b)}; await execute(${JSON.stringify({ command: 'source', project, input, expect: '1', op: 'crash' })});`;
  const killed = await child(['--input-type=module', '-e', script]); assert.equal(killed.signal, 'SIGKILL'); assert.deepEqual(fs.readFileSync(path.join(project, 'palate.project.json')), before);
  await source(project); assert.equal(readState(project).revision, 2); assert.equal(fs.readdirSync(path.join(project, '.palate/locks')).filter(name => /^\d+\.json$/.test(name)).length, 2);
});
test('an active lock cannot be stolen even when the wait expires', async t => {
  const { project } = await initial(t);
  const proc = spawn(process.execPath, ['--input-type=module', '-e', `import {acquireLock} from ${JSON.stringify(projectModule)}; await acquireLock(${JSON.stringify(project)}); process.stdout.write('ready'); setInterval(()=>{},1000);`], { stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => proc.kill('SIGKILL'));
  await new Promise((resolve, reject) => { proc.stdout.once('data', resolve); proc.once('error', reject); });
  const { acquireLock } = await import(projectModule); await assert.rejects(acquireLock(project, 60), /live process/); assert.equal(readState(project).revision, 1);
});
test('unknown, corrupt, nested and symlinked projects refuse mutation before side effects', async t => {
  const { project, root } = await initial(t); const marker = path.join(project, 'palate.project.json'), original = fs.readFileSync(marker);
  const state = readState(project); state.schema = 999; fs.writeFileSync(marker, JSON.stringify(state));
  const before = listFiles(project); await assert.rejects(execute({ command: 'source', project, expect: '1', op: 'bad' }), /Unsupported/); assert.deepEqual(listFiles(project), before);
  fs.writeFileSync(marker, '{'); await assert.rejects(execute({ command: 'status', project }), /valid JSON/); fs.writeFileSync(marker, original);
  write(project, 'palate.manifest.json', '{}'); await assert.rejects(execute({ command: 'status', project }), /Both legacy/); fs.unlinkSync(path.join(project, 'palate.manifest.json'));
  for (const marker of ['.palate-skill-state.json', 'build-manifest.json']) { write(project, marker, '{}'); await assert.rejects(execute({ command: 'status', project }), /Both legacy/); fs.unlinkSync(path.join(project, marker)); }
  await assert.rejects(execute({ command: 'init', project: path.join(project, 'nested'), expect: '0', op: 'nested' }), /inside another/);
  fs.symlinkSync(project, path.join(root, 'alias')); await assert.rejects(execute({ command: 'status', project: path.join(root, 'alias') }), /Symlinked/);
  fs.symlinkSync(path.join(root, 'outside'), path.join(project, 'src', 'escape')); await assert.rejects(execute({ command: 'status', project }), /Symlinked/);
});
test('verification distinguishes executed commands from reviews and expires after source or build edits', async t => {
  const { project } = await verifiable(t); const input = verifyInput;
  const verification = await mutate(project, 'verify', input); assert.equal(verification.verification.result, 'passed', JSON.stringify(verification.verification.checks)); assert.deepEqual(verification.verification.checks.map(check => check.kind), ['executed-command', 'executed-command', 'executed-command', 'executed-command', 'executed-command', 'supplied-review', 'supplied-review']);
  assert.equal((await execute({ command: 'verify', project, check: true })).verified, true);
  write(project, '.palate/evidence/browser.json', { cases: [{ name: 'enquiry journey', result: 'passed' }], changed: true }); await assert.rejects(execute({ command: 'verify', project, check: true }), /No current/); await mutate(project, 'verify', input);
  write(project, 'dist/index.html', 'different build'); await assert.rejects(execute({ command: 'verify', project, check: true }), /No current/);
  await mutate(project, 'verify', input); write(project, 'src/new.txt', 'new'); await assert.rejects(execute({ command: 'verify', project, check: true }), /No current/);
  await assert.rejects(mutate(project, 'verify', { commands: [], reviews: [{ scope: 'check', path: '.palate/evidence/browser.json', result: 'passed' }] }), /cannot be a supplied review/);
  await assert.rejects(mutate(project, 'verify', { ...input, commands: [...input.commands, { scope: 'browser', argv: ['true'] }] }), /browser scope is the journeys/);
  write(project, '.palate/evidence/browser.json', { cases: [{ name: 'enquiry journey', result: 'failed' }] });
  await assert.rejects(mutate(project, 'verify', input), /a case in it failed/);
  write(project, '.palate/evidence/browser.json', {});
  await assert.rejects(mutate(project, 'verify', input), /needs "cases"/);
  const pkg = JSON.parse(fs.readFileSync(path.join(project, 'package.json')));
  for (const fake of ['true', 'astro check || true', 'node -e "process.exit(0)"']) {
    write(project, 'package.json', { ...pkg, scripts: { ...pkg.scripts, check: fake } });
    await assert.rejects(mutate(project, 'verify', input), /must run astro check/);
  }
});
test('checkpoint restore preserves the original, excludes private data and carries a working runtime', async t => {
  const { project, root } = await initial(t); await source(project); await ready(project); await mutate(project, 'select', { optionId: 'a' });
  write(project, '.env.local', 'PRIVATE_EXCLUDED_VALUE'); write(project, '.palate/submissions/one.json', 'private enquiry'); write(project, 'src/pages/cart/index.astro', '<p>cart code is source</p>'); await ready(project);
  const checkpoint = await mutate(project, 'checkpoint', {}, { action: 'create' });
  const before = fs.readFileSync(path.join(project, 'palate.project.json')), files = listFiles(project).filter(name => !name.startsWith('.palate/locks/')).map(name => [name, sha256(fs.readFileSync(path.join(project, name)))]);
  const into = path.join(root, 'restored'), args = { command: 'checkpoint', action: 'restore', project, id: checkpoint.checkpoint.id, into, expect: String(readState(project).revision), op: 'restore-one' };
  const restored = await execute(args); assert.deepEqual(await execute(args), restored); assert.deepEqual(fs.readFileSync(path.join(project, 'palate.project.json')), before);
  assert.deepEqual(listFiles(project).filter(name => !name.startsWith('.palate/locks/')).map(name => [name, sha256(fs.readFileSync(path.join(project, name)))]), files);
  assert.equal(fs.existsSync(path.join(into, '.env.local')), false); assert.equal(fs.existsSync(path.join(into, '.palate/submissions/one.json')), false); assert.equal(fs.existsSync(path.join(into, 'src/pages/cart/index.astro')), true); assert.equal(fs.existsSync(path.join(into, 'vercel.json')), true, 'host settings and old addresses come back too');
  assert.notEqual(readState(into).projectId, readState(project).projectId); assert.equal(readState(into).selection.decisionId, readState(project).selection.decisionId); assert.deepEqual(readState(into).verification, []);
  const wrapper = spawnSync(process.execPath, [path.join(into, 'scripts/palate.mjs'), 'status'], { cwd: root, env: { PATH: process.env.PATH }, encoding: 'utf8' }); assert.equal(wrapper.status, 0, wrapper.stderr); assert.equal(JSON.parse(wrapper.stdout).validity.verificationCurrent, false);
  const archive = path.join(project, checkpoint.checkpoint.path), value = JSON.parse(fs.readFileSync(archive)); value.files[0].path = '../outside'; fs.writeFileSync(archive, JSON.stringify(value));
  await assert.rejects(execute({ ...args, into: path.join(root, 'unsafe'), op: 'restore-bad' }), /Unsafe/); assert.equal(fs.existsSync(path.join(root, 'unsafe')), false);
});
test('changed selection checkpoints first and stale worker registration cannot replace it', async t => {
  const { project } = await initial(t); await source(project); await ready(project); await ready(project, 'b'); await mutate(project, 'select', { optionId: 'a' });
  const oldDecision = readState(project).selection.decisionId, oldRevision = String(readState(project).revision);
  const changed = await mutate(project, 'select', { optionId: 'b' }); assert.equal(changed.stage, 'building'); assert.ok(changed.checkpoint.id); assert.equal(changed.selection.parentDecision, oldDecision);
  await assert.rejects(mutate(project, 'option', { id: 'a', status: 'ready', referenceDecisions: [{ slug: 'aesop' }], readsUnchecked: 'No hook runs in this test' }, { expect: oldRevision }), /Revision conflict/); assert.equal(readState(project).selection.optionId, 'b');
});
test('restore interruption retains owned staging and the original is unchanged', async t => {
  const { project, root } = await initial(t); await source(project); await ready(project);
  const checkpoint = await mutate(project, 'checkpoint', {}, { action: 'create' });
  for (const afterState of [false, true]) {
    const before = fs.readFileSync(path.join(project, 'palate.project.json'));
    const into = path.join(root, afterState ? 'crash-after-state' : 'crash-before-state');
    const args = { command: 'checkpoint', action: 'restore', project, id: checkpoint.checkpoint.id, into, expect: String(readState(project).revision), op: `restore-crash-${afterState}` };
    const script = `import fs from 'node:fs'; import path from 'node:path'; import {execute} from ${JSON.stringify(cliModule)}; const write=fs.writeFileSync; fs.writeFileSync=(file,...rest)=>{ const target=typeof file==='string' && path.basename(file)==='palate.project.json' && file.includes(${JSON.stringify(`.${path.basename(into)}-restore-`)}); if(target && !${afterState}) process.kill(process.pid,'SIGKILL'); const result=write(file,...rest); if(target && ${afterState}) process.kill(process.pid,'SIGKILL'); return result; }; await execute(${JSON.stringify(args)});`;
    const result = await child(['--input-type=module', '-e', script]); assert.equal(result.signal, 'SIGKILL'); assert.equal(fs.existsSync(into), false); assert.deepEqual(fs.readFileSync(path.join(project, 'palate.project.json')), before);
    const stagingName = fs.readdirSync(root).find(name => name.startsWith(`.${path.basename(into)}-restore-`)); assert.ok(stagingName);
    await mutate(project, 'checkpoint', {}, { action: 'discard-staging', into: path.join(root, stagingName) }); assert.equal(fs.existsSync(path.join(root, stagingName)), false);
    // The explicit cleanup records a normal operation; the interrupted restore itself did not.
    if (!afterState) { const restored = await execute({ ...args, into: path.join(root, 'recovered'), expect: String(readState(project).revision), op: 'restore-recovered' }); assert.ok(restored.restored.projectId); }
  }
});
test('compatibility policy refuses new creation without touching the target, while existing projects still run', async t => {
  const { root, project } = await initial(t);
  const packageRoot = path.join(root, 'rollback-package');
  fs.mkdirSync(path.join(packageRoot, 'scripts'), { recursive: true });
  fs.cpSync(fileURLToPath(new URL('../live', import.meta.url)), path.join(packageRoot, 'scripts/live'), { recursive: true });
  fs.copyFileSync(cli, path.join(packageRoot, 'scripts/palate.mjs'));
  write(packageRoot, 'live-policy.json', { schema: 1, newProjects: false });
  const target = path.join(root, 'new-site'); fs.mkdirSync(target);
  const denied = await child([path.join(packageRoot, 'scripts/palate.mjs'), 'init', '--project', target, '--expect', '0', '--op', 'paused']);
  assert.equal(denied.code, 1); assert.match(denied.stderr, /NEW_PROJECTS_PAUSED/); assert.deepEqual(fs.readdirSync(target), []); assert.equal(fs.readdirSync(root).some(name => name.startsWith('.new-site-')), false);
  const status = await child([path.join(packageRoot, 'scripts/palate.mjs'), 'status', '--project', project]); assert.equal(status.code, 0, status.stderr);
  const pinnedInit = await child([path.join(project, 'scripts/palate.mjs'), 'init', '--project', target, '--expect', '0', '--op', 'pinned']); assert.equal(pinnedInit.code, 1); assert.match(pinnedInit.stderr, /INSTALLED_PACKAGE_REQUIRED/);
  const help = await child([cli, '--help']); assert.equal(help.code, 0); assert.match(help.stdout, /"productKind":"service"/);
  // Asked about one command, it prints that command's part and nothing else. Every command has one.
  for (const name of ['init', 'status', 'source', 'option', 'select', 'verify', 'release', 'checkpoint', 'media', 'system', 'seo', 'audit', 'facts', 'fact', 'open', 'old-site', 'undo', 'keep', 'palette', 'motion', 'look', 'online']) {
    const part = await child([cli, name, '--help']); assert.equal(part.code, 0, name);
    assert.ok(part.stdout.includes(`palate.mjs ${name}`) || part.stdout.startsWith(`${name}:`), `${name} has no part of its own`); assert.ok(part.stdout.length < help.stdout.length / 2, name);
    assert.equal((await child([cli, 'help', name])).stdout, part.stdout, name); assert.ok(help.stdout.includes(name), `${name} isn't named in the list`);
  }
  assert.doesNotMatch(help.stdout, /media consent|checkpoint restore/); assert.equal((await child([cli, 'nonsense', '--help'])).stdout, help.stdout);
});

test('a ready option is grounded in references actually read, or says why it is not', async t => {
  const { project } = await initial(t);
  await source(project);
  write(project, 'src/directions/a/index.astro', '<h1>a</h1>');
  const preview = 'http://127.0.0.1:4321/_palate/directions/a';
  await assert.rejects(mutate(project, 'option', { id: 'a', status: 'ready', label: 'a', previewUrl: preview }), /UNGROUNDED|at least one reference decision/);
  await assert.rejects(mutate(project, 'option', { id: 'a', status: 'ready', label: 'a', previewUrl: preview, referenceDecisions: ['aesop'] }), /slug/);
  await mutate(project, 'option', { id: 'a', status: 'ready', label: 'a', previewUrl: preview, ungrounded: 'The Palate library was unreachable' });
  assert.equal(readState(project).directions.find(d => d.id === 'a').ungrounded, 'The Palate library was unreachable');
  // With no record of any Palate read, a named reference is a claim nobody checked. It is refused, and
  // where no record can exist the option says so instead of passing as checked.
  const invented = { id: 'a', status: 'ready', label: 'a', previewUrl: preview, referenceDecisions: [{ slug: 'totally-invented-reference' }] };
  await assert.rejects(mutate(project, 'option', invented), /no record/);
  await assert.rejects(mutate(project, 'option', { ...invented, readsUnchecked: ' ' }), /no record/);
  await mutate(project, 'option', { ...invented, readsUnchecked: 'Codex keeps no record of library reads' });
  assert.equal(readState(project).directions.find(d => d.id === 'a').readsUnchecked, 'Codex keeps no record of library reads');
  // One event of any kind means a hook runs here, so "nothing is recorded" is not an excuse.
  write(project, '.palate/events/zero.json', { schema: 1, event: 'PostToolUse', tool: 'Write', paths: ['src/directions/a/index.astro'] });
  await assert.rejects(mutate(project, 'option', { ...invented, readsUnchecked: 'I would rather not say' }), /no record/);
  // Where the hook recorded Palate calls, a decision must name a reference that was actually read.
  write(project, '.palate/events/one.json', { schema: 1, event: 'PostToolUse', tool: 'mcp__palate__refs_get', slugs: ['linear'], ok: true });
  write(project, '.palate/events/two.json', { schema: 1, event: 'PostToolUse', tool: 'mcp__palate__refs_get', slugs: ['aesop'], ok: false });
  await assert.rejects(mutate(project, 'option', { id: 'a', status: 'ready', label: 'a', previewUrl: preview, referenceDecisions: [{ slug: 'aesop' }] }), /never read: aesop/);
  await assert.rejects(mutate(project, 'option', { ...invented, readsUnchecked: 'I would rather not say' }), /never read: totally-invented-reference/, 'no way round a record that exists');
  await mutate(project, 'option', { id: 'a', status: 'ready', label: 'a', previewUrl: preview, referenceDecisions: [{ slug: 'linear', observed: 'sticky product stage', uses: 'pinned hero' }] });
  const a = readState(project).directions.find(d => d.id === 'a');
  assert.equal(a.ungrounded, undefined, 'a grounded option drops the ungrounded label');
  assert.equal(a.readsUnchecked, undefined, 'and the unchecked one');
});
test('seo, facts and taste bind verification, and release needs a verified build answering at its URL', async t => {
  const { project } = await verifiable(t);
  const failed = async (scope, pattern) => {
    const result = (await mutate(project, 'verify', verifyInput)).verification;
    assert.equal(result.result, 'failed', `${scope} should fail verification`);
    const check = result.checks.find(c => c.scope === scope); assert.equal(check.result, 'failed');
    if (pattern) assert.match(JSON.parse(fs.readFileSync(path.join(project, check.path), 'utf8')).stdout, pattern);
  };
  // seo and facts read the build, so they cannot run before it.
  await assert.rejects(mutate(project, 'verify', { ...verifyInput, commands: [verifyInput.commands[3], ...verifyInput.commands] }), /after build/);
  // SEO: a built page with no canonical fails.
  const clean = fs.readFileSync(path.join(project, '.stub-dist/index.html'), 'utf8');
  write(project, '.stub-dist/index.html', clean.replace(/<link rel="canonical"[^>]*>/, '')); await failed('seo');
  write(project, '.stub-dist/index.html', clean);
  // Facts: an unsupported claim, a quote the page does not carry, and an unexplained disagreement each fail.
  write(project, '.palate/evidence/facts.json', { opening: { fact: 'Seven days a week', source: 'client brief', words: 'seven days a week' }, claims: [{ page: '/', quote: 'Harbour Drain Co clears blocked drains in Newcastle, seven days a week.', source: 'nothing says so', verdict: 'unsupported' }] }); await failed('facts', /unsupported/);
  write(project, '.palate/evidence/facts.json', { opening: { fact: 'Seven days a week', source: 'client brief', words: 'seven days a week' }, claims: [{ page: '/', quote: 'Family owned since 1990', source: 'profile', verdict: 'supported' }] }); await failed('facts', /does not appear/);
  write(project, '.palate/evidence/facts.json', { opening: { fact: 'Seven days a week', source: 'client brief', words: 'seven days a week' }, claims: [] }); await failed('facts', /noClaims/);
  fs.rmSync(path.join(project, '.palate/evidence/facts.json')); await failed('facts', /facts\.json/);
  write(project, '.stub-dist/about/index.html', clean.replace('<body>', '<body><p>We are rated 4.9 stars across 42 reviews.</p>'));
  write(project, '.stub-dist/contact/index.html', clean.replace('<body>', '<body><p>We are rated 4.8 stars across 41 reviews.</p>'));
  write(project, '.palate/evidence/facts.json', { opening: { fact: 'Seven days a week', source: 'client brief', words: 'seven days a week' }, claims: [{ page: '/', quote: 'Harbour Drain Co clears blocked drains in Newcastle, seven days a week.', source: 'profile', verdict: 'supported' }] });
  assert.equal(spawnSync('npm', ['run', 'build'], { cwd: project }).status, 0);
  const factsCheck = () => spawnSync(process.execPath, [path.join(project, 'scripts/palate.mjs'), 'facts', 'check'], { cwd: project, encoding: 'utf8' });
  const disagree = factsCheck(); assert.equal(disagree.status, 1); assert.match(disagree.stdout, /two values for \\"rating\\"/); assert.match(disagree.stdout, /two values for \\"reviews\\"/);
  write(project, '.palate/evidence/facts.json', { opening: { fact: 'Seven days a week', source: 'client brief', words: 'seven days a week' }, claims: [{ page: '/', quote: 'Harbour Drain Co clears blocked drains in Newcastle, seven days a week.', source: 'profile', verdict: 'supported' }], disagreements: [{ label: 'rating', reason: 'Two branches, rated separately.' }] });
  assert.equal(factsCheck().status, 1, 'one explained disagreement does not excuse the other');
  write(project, '.palate/evidence/facts.json', { opening: { fact: 'Seven days a week', source: 'client brief', words: 'seven days a week' }, claims: [{ page: '/', quote: 'Harbour Drain Co clears blocked drains in Newcastle, seven days a week.', source: 'profile', verdict: 'supported' }], disagreements: [{ label: 'rating', reason: 'Two branches, rated separately.' }, { label: 'reviews', reason: 'Two branches, rated separately.' }] });
  assert.equal(factsCheck().status, 0, factsCheck().stdout);
  fs.rmSync(path.join(project, '.stub-dist/about'), { recursive: true }); fs.rmSync(path.join(project, '.stub-dist/contact'), { recursive: true });
  write(project, '.palate/evidence/facts.json', { opening: { fact: 'Seven days a week', source: 'client brief', words: 'seven days a week' }, claims: [{ page: '/', quote: 'Harbour Drain Co clears blocked drains in Newcastle, seven days a week.', source: 'profile', verdict: 'supported' }] });
  // Taste: a worse rung or flattery risk cannot be marked passed; a ladder that did not run must say why.
  assert.equal((await mutate(project, 'verify', { ...verifyInput, reviews: [verifyInput.reviews[0]] })).verification.result, 'failed', 'taste is required');
  const short = (await mutate(project, 'verify', { ...verifyInput, commands: verifyInput.commands.slice(0, 4) })).verification; assert.equal(short.result, 'failed', 'facts is required'); assert.match(short.why.join(' '), /facts was not run/);
  for (const grade of [{ ladder: { applicable: true, rung: 'somewhat_worse' }, flattery: { risk: false } }, { ladder: { applicable: true, rung: 'comparable' }, flattery: { risk: true } }]) {
    write(project, '.palate/grade/local-grade.json', grade); await assert.rejects(mutate(project, 'verify', verifyInput), /cannot be marked passed/);
  }
  write(project, '.palate/grade/local-grade.json', { ladder: { applicable: false, reason: 'no exemplars' } });
  await assert.rejects(mutate(project, 'verify', verifyInput), /did not run/);
  const unjudged = { ...verifyInput, reviews: [verifyInput.reviews[0], { ...verifyInput.reviews[1], unjudged: 'The library was unreachable.' }] };
  const judged = (await mutate(project, 'verify', unjudged)).verification;
  // It ran and nobody could judge. That's no more a grade than one that never ran.
  assert.equal(judged.result, 'failed'); assert.deepEqual(judged.why, ["taste wasn't judged: The library was unreachable."]); assert.equal(judged.checks.find(c => c.scope === 'taste').unjudged, 'The library was unreachable.');
  // A grade that never started leaves no file. Saying why is recorded, and the site still isn't verified.
  const never = { ...verifyInput, reviews: [verifyInput.reviews[0], { scope: 'taste', unjudged: 'The model could not be downloaded.' }] };
  const unread = (await mutate(project, 'verify', never)).verification;
  assert.equal(unread.result, 'failed'); assert.deepEqual(unread.why, ["taste wasn't judged: The model could not be downloaded."]);
  await assert.rejects(mutate(project, 'verify', { ...never, reviews: [never.reviews[0], { scope: 'taste', unjudged: ' ' }] }), /passed or failed/);
  await assert.rejects(mutate(project, 'verify', { ...never, reviews: [{ scope: 'browser', unjudged: 'No browser.' }] }), /passed or failed/);
  // It can still go live, if somebody says so in as many words. The record says it wasn't graded.
  const web = await (await import('node:http')).createServer((req, res) => res.end('ok')); await new Promise(resolve => web.listen(0, '127.0.0.1', resolve)); t.after(() => web.close());
  const put = { url: `http://127.0.0.1:${web.address().port}/`, host: 'vercel', production: false };
  write(project, 'src/ungraded.txt', 'a site that has never passed'); await ready(project); const alone = (await mutate(project, 'verify', never)).verification; assert.deepEqual(alone.why, ["taste wasn't judged: The model could not be downloaded."]);
  await assert.rejects(mutate(project, 'release', put), /only thing missing is the taste grade.*"ungraded":true.*wasn't graded/s);
  const gone = await mutate(project, 'release', { ...put, ungraded: true });
  assert.equal(gone.release.ungraded, 'The model could not be downloaded.'); assert.match(gone.tell.join(' '), /wasn't graded/); assert.equal(gone.stage, 'building', 'a preview of an unverified site is still being built');
  // The other way round to no grade: it ran, and couldn't judge. Nobody goes live ungraded without hearing it.
  write(project, 'src/ungraded.txt', 'again'); await ready(project); assert.equal((await mutate(project, 'verify', unjudged)).verification.result, 'failed');
  await assert.rejects(mutate(project, 'release', put), /only thing missing is the taste grade.*library was unreachable/s); const other = await mutate(project, 'release', { ...put, ungraded: true }); assert.equal(other.release.ungraded, 'The library was unreachable.'); assert.match(other.tell.join(' '), /wasn't graded/);
  // It excuses the grade and nothing else.
  await ready(project); await mutate(project, 'verify', { ...never, reviews: [never.reviews[1]] }); await assert.rejects(mutate(project, 'release', { ...put, ungraded: true }), /current passing verification/, 'the journeys were never walked');
  await ready(project); await mutate(project, 'verify', never); write(project, 'src/late.txt', 'late'); await assert.rejects(mutate(project, 'release', { ...put, ungraded: true }), /current passing verification/, 'changed since'); fs.rmSync(path.join(project, 'src/late.txt'));
  // Release: refused without a current verification, refused when the URL does not answer, recorded when it does.
  const http = await import('node:http');
  const server = http.createServer((req, res) => { res.statusCode = req.url === '/' ? 200 : 404; res.end('ok'); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); t.after(() => server.close());
  const origin = `http://127.0.0.1:${server.address().port}`;
  write(project, 'src/new.txt', 'new');
  await assert.rejects(mutate(project, 'release', { url: `${origin}/`, host: 'vercel', production: false }), /current passing verification/);
  await ready(project); write(project, '.palate/grade/local-grade.json', { ladder: { applicable: true, rung: 'comparable' }, flattery: { risk: false } }); const fine = (await mutate(project, 'verify', verifyInput)).verification; assert.equal(fine.result, 'passed');
  assert.equal(fine.why, undefined); fs.appendFileSync(path.join(project, 'src/site.ts'), '\n// a small edit\n');
  const stale = (await mutate(project, 'verify', verifyInput)).verification; assert.equal(stale.result, 'failed'); assert.match(stale.why.join(' '), /chosen direction has changed since it was last looked at.*`option`/); await ready(project); await mutate(project, 'verify', verifyInput);
  await assert.rejects(mutate(project, 'release', { url: `${origin}/missing`, host: 'vercel', production: false }), /answered 404/);
  await assert.rejects(mutate(project, 'release', { url: 'http://example.com/', host: 'vercel' }), /https/);
  // An address only this computer can open is never a release, whether or not production is spelt out.
  await assert.rejects(mutate(project, 'release', { url: `${origin}/`, host: 'vercel', production: true }), /only opens on this computer/);
  await assert.rejects(mutate(project, 'release', { url: `${origin}/`, host: 'vercel' }), /only opens on this computer/);
  const preview = await mutate(project, 'release', { url: `${origin}/`, host: 'vercel', production: false });
  assert.equal(preview.stage, 'verified', 'a preview is not a released site'); assert.equal(readState(project).release.production, false);
  assert.equal(readState(project).release.url, `${origin}/`); assert.equal(readState(project).release.buildFingerprint, readStatus(project).validity.buildFingerprint);
});
