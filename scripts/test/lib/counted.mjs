// `test`, for a suite that makes its tests in a loop. It counts what it made and what ran, says both, and
// fails when they differ, so a run that stopped early can't look like a good one.
//
// Set PALATE_TEST_PART to 2/3 and only the second third is run, which is how ../parts.mjs runs a long suite
// side by side. Every test belongs to exactly one part. `test.alone` is for one that others would disturb.
import node from 'node:test';

const [, part, of] = /^(\d+)\/(\d+)$/.exec(process.env.PALATE_TEST_PART || '') || [], alone = process.env.PALATE_TEST_PART === 'alone', split = Boolean(part) || alone;
const picked = [...process.execArgv, ...process.argv, process.env.NODE_OPTIONS || ''].some(text => /--test-(?:name-pattern|skip-pattern|only)/.test(text)); // somebody asked for only some of them
let made = 0, shared = 0, mine = 0, ran = 0;
const add = (byItself, name, options, act) => {
  if (typeof options === 'function') [options, act] = [{}, options];
  made += 1; const here = !split || (byItself ? alone : !alone && shared % Number(of) === Number(part) - 1); if (!byItself) shared += 1; if (!here) return undefined;
  mine += 1; if (options.skip) { ran += 1; return node(name, options, act); } // node says it was skipped, and why
  return node(name, options, async t => { try { return await act(t); } finally { ran += 1; } });
};
export const test = Object.assign((...given) => add(false, ...given), { alone: (...given) => add(true, ...given), before: node.before, after: node.after, beforeEach: node.beforeEach, afterEach: node.afterEach });
process.on('exit', () => {
  console.log(`counted: ${ran} of ${mine} ran, ${made} in the suite`);
  if (!picked && ran !== mine) { console.log('*** It stopped before the end, so this is not a pass.'); process.exitCode = 1; }
});
export default test;
