// The count that stops a short run looking like a good one.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), env = { ...process.env, NODE_OPTIONS: '', NODE_TEST_CONTEXT: undefined, PALATE_TEST_PART: undefined };
const suite = (t, body) => { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'palate-counted-')); t.after(() => fs.rmSync(root, { recursive: true, force: true })); const file = path.join(root, 'made.test.mjs'); fs.writeFileSync(file, `import test from ${JSON.stringify(path.join(here, 'lib/counted.mjs'))};\nimport fs from 'node:fs';\nconst note = name => fs.appendFileSync(${JSON.stringify(path.join(root, 'ran'))}, name + '\\n');\n${body}`); return { file, ran: () => { try { return fs.readFileSync(path.join(root, 'ran'), 'utf8').trim().split('\n').sort(); } catch { return []; } } }; };
const run = (...args) => { const { status, stdout, stderr } = spawnSync(process.execPath, args, { env, encoding: 'utf8' }); return { status, text: stdout + stderr }; };
const TEN = "for (let i = 0; i < 10; i++) test(`one ${i}`, () => note(`n${i}`)); test.alone('by itself', () => note('alone'));";

test('three parts run every test once between them, and say so', t => {
  const { file, ran } = suite(t, TEN), { status, text } = run(path.join(here, 'parts.mjs'), '3', file); assert.equal(status, 0, text); assert.deepEqual(ran(), ['alone', ...Array.from({ length: 10 }, (_, i) => `n${i}`)]); assert.match(text, /ran 11 of the 11 tests in the suite$/m); assert.match(text, /^ℹ pass 11$/m);
});
test('whole, it runs them all, and one chosen by name is not called a short run', t => {
  const { file, ran } = suite(t, TEN); let out = run('--test', '--test-reporter=spec', file); assert.equal(out.status, 0, out.text); assert.equal(ran().length, 11); assert.match(out.text, /counted: 11 of 11 ran, 11 in the suite/);
  out = run('--test', '--test-reporter=spec', '--test-name-pattern=one 3', file); assert.equal(out.status, 0, out.text);
});
test('a part that fails, stops early or ends without a word fails the lot', t => {
  for (const [name, body] of [['fails', `${TEN} test('bad', () => { throw new Error('no'); });`], ['stops early', `${TEN} test('goes', () => process.exit(0)); test('after', () => note('after'));`]]) { const { status, text } = run(path.join(here, 'parts.mjs'), '3', suite(t, body).file); assert.notEqual(status, 0, name); assert.match(text, /did not finish well/, name); }
});
test('one left waiting for ever is stopped by the time limit, and that is not a pass', t => {
  const { status, text } = run(path.join(here, 'limit.mjs'), '6', process.execPath, path.join(here, 'parts.mjs'), '3', suite(t, `${TEN} test('waits', () => new Promise(() => {}));`).file); assert.equal(status, 124, text); assert.doesNotMatch(text, /tests in the suite$/m);
});
test('stopped from outside, it is not a pass', async t => {
  const { file } = suite(t, `${TEN} test('long', () => new Promise(resolve => setTimeout(resolve, 8000))); test('after', () => note('after'));`), child = spawn(process.execPath, ['--test', '--test-reporter=spec', file], { env }); let text = ''; child.stdout.on('data', data => { text += data; }); setTimeout(() => child.kill('SIGTERM'), 2500);
  const code = await new Promise(resolve => child.on('exit', (exit, signal) => resolve(exit ?? signal))); assert.notEqual(code, 0); assert.doesNotMatch(text, /^ℹ cancelled 0$/m);
});
