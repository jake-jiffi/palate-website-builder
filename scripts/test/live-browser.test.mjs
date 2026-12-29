// What happens when the browser itself goes wrong: every wait ends, the command ends too, and it never passes.
// A stand-in goes wrong on purpose, so this needs no browser. A check once sat for 36 minutes using no power.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const skip = process.platform === 'win32' ? 'the stand-in is a script, which Windows will not run as a browser' : false;
const standIn = fileURLToPath(new URL('./fixtures/browsers/stand-in.mjs', import.meta.url)), at = name => JSON.stringify(new URL(name, import.meta.url).href);
const SHORT = `const { LIMITS } = await import(${at('../live/motion/browser.mjs')}); if (LIMITS) Object.assign(LIMITS, { start: 1500, connect: 700, open: 1500, answer: 700, alive: 400, leave: 700 });`;
/** Runs a script in a process of its own, because half of what's tested is that the process ends. */
const run = (how, script, { later = false, most = 14000 } = {}) => new Promise(resolve => {
  const began = Date.now(); let out = '', stopped = false;
  const child = spawn(process.execPath, ['--input-type=module', '-e', `${SHORT} try { ${script} } catch (error) { console.log(JSON.stringify({ code: error.code, message: error.message })); }`], { env: { ...process.env, PALATE_BROWSER: standIn, PALATE_STAND_IN: how, ...(later ? { PALATE_STAND_IN_LATER: '1' } : {}) } });
  child.stdout.on('data', data => { out += data; }); child.stderr.on('data', data => { out += data; });
  const clock = setTimeout(() => { stopped = true; child.kill('SIGKILL'); }, most);
  child.on('exit', () => { clearTimeout(clock); resolve({ out: out.trim(), stopped, took: Date.now() - began }); });
});
const OPEN = `const { openBrowser } = await import(${at('../live/motion/browser.mjs')}); const browser = await openBrowser();`;
const plain = ({ out, stopped }, what) => {
  assert.equal(stopped, false, `${what}: it was still going`); assert.doesNotMatch(out, /PASSED/, what);
  const { code, message } = JSON.parse(out); assert.match(code, /^(?:NO_BROWSER|BROWSER_LOST)$/, what); assert.equal(message.split('\n').length, 1); return message;
};
test('the stand-in can open, so these tests can tell', { skip }, async () => {
  assert.equal((await run('well', `${OPEN} const page = await browser.newPage(); await page.goto('http://127.0.0.1/'); await browser.close(); console.log('PASSED');`)).out, 'PASSED');
});
for (const [how, what] of [['mute', 'never starts'], ['deaf', 'starts and never picks up'], ['silent', 'picks up and goes silent']]) test(`a browser that ${what} is given up on, in plain words`, { skip }, async () => {
  assert.match(plain(await run(how, `${OPEN} console.log('PASSED');`), what), /couldn't be checked, and it doesn't count as a pass/);
});
for (const how of ['dies', 'clings']) test(`a browser that is gone before it opens anything is not a pass, and nothing it leaves behind holds the command up (${how})`, { skip }, async () => {
  assert.match(plain(await run(how, `${OPEN} console.log('PASSED');`), how), /could not be used/);
});
for (const [how, what] of [['dies', 'closed'], ['clings', 'closed'], ['silent', 'stopped answering']]) test(`a browser that goes wrong half way ends everything that was waiting on it, once (${how})`, { skip }, async t => {
  // Three things wait at once, and each has more to ask. None of them gets a wait of its own.
  const result = await run(how, `${OPEN} const all = await Promise.allSettled([1, 2, 3].map(async () => { const page = await browser.newPage(); await page.goto('http://127.0.0.1/'); await page.shot(); })); const again = Date.now(); await browser.newPage().catch(() => {}); if (Date.now() - again > 200) console.log('WAITED AGAIN'); await browser.close(); if (all.some(one => one.status === 'fulfilled')) console.log('PASSED'); throw all[0].reason;`, { later: true });
  assert.match(plain(result, how), new RegExp(`^The browser ${what}.*, so this couldn't be checked, and it doesn't count as a pass`));
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'palate-lost-'))); t.after(() => fs.rmSync(project, { recursive: true, force: true })); fs.mkdirSync(path.join(project, 'dist')); fs.writeFileSync(path.join(project, 'dist/index.html'), '<h1>Home</h1>');
  assert.match(plain(await run(how, `const { look } = await import(${at('../live/look.mjs')}); await look(${JSON.stringify(project)}); console.log('PASSED');`, { later: true }), 'look'), /couldn't be checked/);
  assert.match(plain(await run(how, `const { motionCheck } = await import(${at('../live/motion/check.mjs')}); await motionCheck(${JSON.stringify(project)}); console.log('PASSED');`, { later: true, most: 25000 }), 'motion'), /couldn't be checked/);
});
// On a Mac every start of Chrome copies the whole app into a folder nobody looks in, and only a Chrome that
// closes itself takes its copy away. Thousands of them filled a disk.
const LOOK = `const { lookAt } = await import(${at('../live/drift/browser.mjs')}); await lookAt(${JSON.stringify(os.tmpdir())}, ['/'], '() => 1', null, { timeout: 4000 });`;
for (const [what, script] of [['the checks', `${OPEN} await browser.close();`], ["a finished site's look", LOOK]]) {
  const heard = async (t, how) => { const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'palate-said-')), 'said'); t.after(() => fs.rmSync(path.dirname(file), { recursive: true, force: true })); process.env.PALATE_STAND_IN_SAID = file; t.after(() => { delete process.env.PALATE_STAND_IN_SAID; }); const { stopped, took } = await run(how, script); assert.equal(stopped, false); return { lines: fs.readFileSync(file, 'utf8').trim().split('\n'), took }; };
  test(`${what}: Chrome is told not to copy itself, and is asked to close before it's made to`, { skip }, async t => {
    const { lines } = await heard(t, 'well'), off = lines.filter(line => line.startsWith('--disable-features')); assert.equal(off.length, 1, 'a second one would undo the first'); assert.ok(off[0].split('=')[1].split(',').includes('MacAppCodeSignClone'));
    assert.ok(lines.includes('was asked to close')); assert.ok(!lines.includes('was killed'));
  });
  test(`${what}: a browser that won't close when it's asked is still made to`, { skip }, async t => { const { lines } = await heard(t, 'stays'); assert.ok(lines.includes('was asked to close')); assert.equal(lines.at(-1), what === 'the checks' ? 'was killed' : 'was asked to close'); });
}
test("the finished site's own look ends as well, whatever the browser leaves behind", { skip }, async () => {
  for (const how of ['dies', 'clings', 'silent']) { const { out, stopped } = await run(how, `const { lookAt } = await import(${at('../live/drift/browser.mjs')}); await lookAt(${JSON.stringify(os.tmpdir())}, ['/'], '() => 1', null, { timeout: 1500 }); console.log('PASSED');`); assert.equal(stopped, false, how); assert.doesNotMatch(out, /PASSED/); }
});
