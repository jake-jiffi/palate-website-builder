// The same promise kept with the real Chrome, on a Mac: however a check ends, it leaves no copy of Chrome behind.
// Anything else on this computer that starts Chrome makes copies too, so a count taken while that happened is
// thrown away and taken again. If it never comes clean, this says so and proves nothing. It deletes no copies.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { findBrowser, LIMITS, openBrowser } from '../live/motion/browser.mjs';
import { findBrowser as findOther, lookAt } from '../live/drift/browser.mjs';

const APP = /\/Google Chrome\.app\//, skip = process.platform !== 'darwin' ? 'only a Mac makes these copies' : !APP.test(findBrowser() || '') || !APP.test(findOther() || '') ? 'Google Chrome isn\'t the browser used here' : false;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms)), X = skip ? '' : path.join(path.dirname(spawnSync('getconf', ['DARWIN_USER_TEMP_DIR'], { encoding: 'utf8' }).stdout.trim().replace(/\/$/, '')), 'X');
const copies = () => { try { return fs.readdirSync(X).filter(name => name.endsWith('code_sign_clone')).flatMap(name => fs.readdirSync(path.join(X, name)).map(one => `${name}/${one}`)); } catch { return []; } };
/** Every Chrome running now, by number, and who started it. Names only: a command line can hold anything. */
const chromes = () => spawnSync('ps', ['-axo', 'pid=,ppid=,comm='], { encoding: 'utf8', maxBuffer: 1 << 26 }).stdout.split('\n').map(line => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line)).filter(found => found && /\/Google Chrome$/.test(found[3])).map(([, pid, by]) => ({ pid: Number(pid), by: Number(by) }));
async function left(work) {
  for (let turn = 0; turn < 4; turn++) {
    const before = new Set(copies()), known = new Set(chromes().map(one => one.pid)), mine = new Set(); let others = false;
    const watch = () => { for (const { pid, by } of chromes()) if (by === process.pid) mine.add(pid); else if (!known.has(pid) && !mine.has(pid)) others = true; }, clock = setInterval(watch, 120);
    await work(() => { watch(); return [...mine].at(-1); }); await wait(1500); watch(); clearInterval(clock); assert.ok(mine.size, 'it started Chrome');
    if (!others) return copies().filter(one => !before.has(one));
  }
  return null;
}
const never = (t, found) => { if (found === null) return t.skip('not a clean count: something else kept starting Chrome'); assert.deepEqual(found, [], 'copies left behind'); };
const site = t => { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'palate-copies-')); t.after(() => fs.rmSync(root, { recursive: true, force: true })); fs.writeFileSync(path.join(root, 'index.html'), '<h1>Home</h1>'); return root; };

test('an ordinary run leaves no copy', { skip }, async t => never(t, await left(async () => { const browser = await openBrowser(), page = await browser.newPage(); await page.goto('data:text/html,<p>Hello'); await browser.close(); })));
test("a finished site's look leaves no copy", { skip }, async t => { const root = site(t); never(t, await left(() => lookAt(root, ['/'], '() => document.title'))); });
test('a run that times out leaves no copy', { skip }, async t => { const root = site(t); never(t, await left(() => lookAt(root, ['/'], '() => new Promise(() => {})', null, { timeout: 4000 }).catch(() => {}))); });
test('a browser that goes silent, and is killed for it, leaves no copy', { skip }, async t => {
  const usual = { ...LIMITS }; Object.assign(LIMITS, { answer: 1000, alive: 500, leave: 500 }); t.after(() => Object.assign(LIMITS, usual));
  never(t, await left(async pid => { const browser = await openBrowser(); await wait(300); process.kill(pid(), 'SIGSTOP'); await assert.rejects(browser.newPage(), { code: 'BROWSER_LOST' }); await browser.close(); }));
});
