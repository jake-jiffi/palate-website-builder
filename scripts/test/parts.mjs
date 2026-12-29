// node parts.mjs <how many> <suite>: runs a long suite in that many parts at once, then whatever has to run by
// itself. It passes only when every part does and, between them, they ran every test in the suite once.
import { spawn } from 'node:child_process';

const [many, suite] = [Number(process.argv[2]), process.argv[3]], children = new Set(); let failed = 0, passed = 0, skipped = 0, ran = 0, whole = null;
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => { for (const child of children) child.kill(signal); process.exit(130); });
const go = part => new Promise(resolve => {
  const child = spawn(process.execPath, ['--test', '--test-reporter=spec', suite], { env: { ...process.env, NODE_OPTIONS: '', PALATE_TEST_PART: part }, stdio: ['ignore', 'pipe', 'pipe'] }); children.add(child); let text = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { text += data; });
  child.on('close', code => {
    children.delete(child); const number = what => Number(new RegExp(`^ℹ ${what} (\\d+)`, 'm').exec(text)?.[1] || 0), [, did, mine, all] = /counted: (\d+) of (\d+) ran, (\d+) in the suite/.exec(text) || [];
    process.stdout.write(`--- part ${part}\n${text}`); passed += Number(mine) ? number('pass') : 0; skipped += number('skipped'); ran += Number(did || 0);
    if (code || !all || did !== mine || (whole !== null && whole !== Number(all))) { failed += 1; console.log(`*** part ${part} did not finish well: exit ${code}, ${all ? `${did} of its ${mine} ran` : "it never said how many ran"}`); } if (all) whole = Number(all); resolve();
  });
});
await Promise.all(Array.from({ length: many }, (_, i) => go(`${i + 1}/${many}`))); await go('alone');
const all = whole !== null && ran === whole; console.log(`---\nℹ pass ${passed}\nℹ skipped ${skipped}\nran ${ran} of the ${whole ?? '?'} tests in the suite${all ? '' : ': NOT ALL OF THEM'}`); process.exit(failed || !all ? 1 : 0);
