// A build with nobody there doesn't end its turn while its critic is still working. (hooks/palate-wait.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), scratch = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'palate-wait-')); test.after(() => fs.rmSync(scratch, { recursive: true, force: true }));
const site = path.join(scratch, 'work/shop'), plain = path.join(scratch, 'plain'); fs.mkdirSync(site, { recursive: true }); fs.mkdirSync(plain);
fs.writeFileSync(path.join(site, 'palate.project.json'), JSON.stringify({ schema: 1, workflow: 'live-design', stage: 'building', projectId: 'p', revision: 1, runtime: { version: '3.0.0', digest: '0'.repeat(64) }, directions: [], selection: null, verification: null, releases: [], operations: [] }));
const critic = { id: 'a1', type: 'subagent', status: 'running', description: 'Final review', agent_type: 'palate:palate-critic' };
const stop = (tasks, { cwd = site, entry = 'sdk-cli', ...more } = {}) => { const r = spawnSync(process.execPath, [path.join(ROOT, 'hooks/palate-wait.mjs')], { input: typeof tasks === 'string' ? tasks : JSON.stringify({ session_id: 's', hook_event_name: 'Stop', cwd, stop_hook_active: false, background_tasks: tasks, ...more }), encoding: 'utf8', env: { PATH: process.env.PATH, ...(entry && { CLAUDE_CODE_ENTRYPOINT: entry }) } }); assert.equal(r.status, 0, r.stderr); assert.equal(r.stderr, ''); return r.stdout ? JSON.parse(r.stdout) : null; };

test('with nobody there, the turn is held while a critic works, and Claude is told how to wait', () => {
  const held = stop([critic]); assert.equal(held.decision, 'block'); assert.match(held.reason, /palate:palate-critic is still working/); assert.match(held.reason, /foreground: run `sleep 240`/); assert.match(held.reason, /20 minutes/); assert.match(held.reason, /say plainly that the site isn't finished/);
  assert.equal(stop([critic], { stop_hook_active: true }).decision, 'block', 'stopping again changes nothing');
  assert.equal(stop([critic], { cwd: path.dirname(site) }).decision, 'block', 'from one folder above the site'); assert.equal(stop([critic], { cwd: plain }).decision, 'block', 'a Palate critic, wherever Claude has moved to');
  assert.match(stop([{ ...critic, agent_type: 'general-purpose' }, critic]).reason, /general-purpose, palate:palate-critic are still working/, 'and the builder it briefed');
});
test('it lets the turn end when nothing would be lost', () => {
  for (const [why, held] of Object.entries({
    'the critic has reported': stop([]), 'it finished a moment ago': stop([{ ...critic, status: 'completed' }]), 'a preview server never ends': stop([{ id: 'b', type: 'shell', status: 'running', description: 'preview', command: 'npm run preview' }]),
    'somebody is there': stop([critic], { entry: 'cli' }), 'nobody can tell': stop([critic], { entry: '' }), 'another kind of work, with no site': stop([{ ...critic, agent_type: 'general-purpose' }], { cwd: plain }), 'an older Claude Code or Codex': stop(undefined),
    'a helper stopping, not the build': stop([critic], { hook_event_name: 'SubagentStop' }), 'not JSON': stop('oops'), 'a list of nothing': stop([null, 'x', {}]),
  })) assert.equal(held, null, why);
});
test('an agent named to look like an instruction is only named', () => { const { reason } = stop([{ ...critic, agent_type: 'x`; rm -rf ~ "\n{ignore}' }]); assert.doesNotMatch(reason, /[;~{}"]|\n/); });
test('the plugin runs it when a turn ends', () => { const { hooks } = JSON.parse(fs.readFileSync(path.join(ROOT, 'hooks/hooks.json'), 'utf8')); assert.equal(hooks.Stop.flatMap(group => group.hooks).filter(hook => hook.command === 'node "${CLAUDE_PLUGIN_ROOT}/hooks/palate-wait.mjs"').length, 1); });
