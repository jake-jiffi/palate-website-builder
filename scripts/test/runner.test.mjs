// scripts/test/run.sh: a suite that hangs is stopped, and one that ran nothing is never called a pass.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
function suites(t, files, env = {}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'palate-runner-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  for (const name of ['run.sh', 'limit.mjs']) fs.copyFileSync(path.join(here, name), path.join(folder, name));
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(folder, name), text);
  const bare = { ...process.env }; delete bare.NODE_TEST_CONTEXT; const began = Date.now(), result = spawnSync('bash', [path.join(folder, 'run.sh'), '--fast'], { encoding: 'utf8', env: { ...bare, ...env } });
  return { code: result.status, out: result.stdout, seconds: (Date.now() - began) / 1000, line: name => result.stdout.split('\n').find(line => line.trim().startsWith(name)) || '' };
}
const good = "import test from 'node:test'; test('one', () => {});", allSkipped = "import test from 'node:test'; test('one', { skip: 'no browser' }, () => {}); test('two', { skip: 'no browser' }, () => {});";
test('a good run passes, and says what it ran', t => {
  const { code, out, line } = suites(t, { 'a.test.mjs': good, 'b.test.sh': 'echo fine' }); assert.equal(code, 0, out); assert.match(line('a '), /PASS$/); assert.match(line('b '), /PASS$/); assert.match(out, /passed=2 failed=0/);
});
test('a suite skipped whole is not a pass, whichever way node prints it', t => {
  for (const reporter of ['', 'tap', 'spec']) { const { out, line } = suites(t, { 'a.test.mjs': allSkipped, 'z.test.mjs': good }, reporter ? { NODE_OPTIONS: `--test-reporter=${reporter}` } : {}); assert.match(line('a '), /NOT RUN: no browser/, `${reporter}: ${out}`); assert.match(out, /passed=1 failed=0 skipped=1/); }
  const quiet = suites(t, { 'a.test.mjs': allSkipped.replaceAll("'no browser'", 'true'), 'z.test.mjs': good }); assert.match(quiet.line('a '), /NOT RUN/, 'skipped without a reason');
  assert.match(suites(t, { 'a.test.mjs': '', 'z.test.mjs': good }).line('a '), /NOT RUN|FAIL/, 'a file with no tests in it');
  assert.match(suites(t, { 'a.test.mjs': "console.log('passed=21 failed=0')", 'z.test.mjs': good }).line('a '), /PASS$/, 'one that keeps its own count');
  assert.match(suites(t, { 'a.test.mjs': "console.log('passed=0 failed=0')", 'z.test.mjs': good }).line('a '), /NOT RUN/, 'and counted none');
});
test('a suite that never ends is stopped, with everything it started, and fails', t => {
  const mark = path.join(os.tmpdir(), `palate-hang-${process.pid}`); t.after(() => fs.rmSync(mark, { force: true }));
  const { code, seconds, line } = suites(t, { 'a.test.sh': `(sleep 60; echo x > "${mark}") & echo $! > "${mark}.pid"; sleep 60`, 'z.test.mjs': good }, { PALATE_TEST_LIMIT: '2' });
  assert.equal(code, 1); assert.ok(seconds < 20, `${seconds} seconds`); assert.match(line('a '), /FAIL.*stopped after 2 seconds/); assert.match(line('z '), /PASS/, 'the rest still run');
  const child = Number(fs.readFileSync(`${mark}.pid`, 'utf8')); fs.rmSync(`${mark}.pid`); assert.throws(() => process.kill(child, 0), 'what it started is gone too');
});
test('an empty folder is not a pass', t => { const { code, out } = suites(t, {}); assert.equal(code, 1, out); assert.match(out, /Nothing ran/); });
