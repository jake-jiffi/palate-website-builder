// hooks/palate-guide.mjs: a session that has loaded the skill isn't handed a second guide.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HOOK = fileURLToPath(new URL('../../hooks/palate-guide.mjs', import.meta.url));
const { hooks } = JSON.parse(fs.readFileSync(new URL('../../hooks/hooks.json', import.meta.url), 'utf8'));
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'palate-guide-')); test.after(() => fs.rmSync(folder, { recursive: true, force: true }));
const line = text => `${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] } })}\n`;
const SKILL = line('Base directory for this skill: /plugins/palate/3.0.0/skills/palate-website-builder\n\n# Palate website builder'), other = line('Something else. '.repeat(40));
let n = 0;
const ask = (transcript, tool = 'mcp__palate__palate_guide', event = 'PreToolUse') => {
  const file = path.join(folder, `${n++}.jsonl`); if (transcript !== null) fs.writeFileSync(file, transcript);
  const result = spawnSync(process.execPath, [HOOK], { encoding: 'utf8', input: JSON.stringify({ hook_event_name: event, tool_name: tool, tool_input: {}, transcript_path: file, cwd: folder }) });
  assert.equal(result.status, 0, result.stderr); return result.stdout ? JSON.parse(result.stdout).hookSpecificOutput : null;
};
test('once the skill is loaded, palate_guide is answered with where to go', () => {
  const answer = ask(other + SKILL + other);
  assert.equal(answer.permissionDecision, 'deny'); assert.match(answer.permissionDecisionReason, /skill you've loaded is the guide/); assert.ok(answer.permissionDecisionReason.split(' ').length < 25);
  assert.equal(ask(SKILL, 'mcp__plugin_palate-website-builder_palate__palate_guide').permissionDecision, 'deny');
  assert.equal(ask(line('Base directory for this skill: /Users/someone/kits/fc33\n\n# Palate website builder\n\nThis page is the guide')).permissionDecision, 'deny', 'whatever its folder is called');
  assert.equal(ask(line('Base directory for this skill: C:\\Users\\someone\\palate\n\n# Palate website builder\n')).permissionDecision, 'deny', 'on Windows');
  assert.equal(ask(SKILL + other.repeat(6000)).permissionDecision, 'deny', 'a long session, with the skill at the very start');
});
test('anyone else gets the guide', () => {
  assert.equal(ask(other), null, 'the skill was never loaded'); assert.equal(ask(null), null, 'no transcript to read');
  assert.equal(ask(line('Base directory for this skill: /skills/brand')), null, 'another skill');
  assert.equal(ask(line('Base directory for this skill: /skills/brand\n\n# Brand kit\n\nUse palate-website-builder for sites.\n\n# Palate website builder\n')), null, 'a skill that mentions this one');
  assert.equal(ask(line('Base directory for this skill: /plugins/palate-website-builder/skills/other\n\n# Another skill')), null, 'a folder with the name in it');
  assert.equal(ask(SKILL, 'mcp__palate__refs_search'), null); assert.equal(ask(SKILL, 'mcp__notes__palate_guide'), null, 'somebody else\'s tool'); assert.equal(ask(SKILL, undefined, 'PostToolUse'), null);
});
test('hooks.json runs it for the guide and nothing else', () => {
  const at = hooks.PreToolUse.filter(entry => entry.hooks.some(hook => hook.command.includes('palate-guide.mjs'))); assert.equal(at.length, 1);
  const matches = new RegExp(at[0].matcher); assert.ok(matches.test('mcp__palate__palate_guide')); assert.ok(!matches.test('mcp__palate__refs_get')); assert.ok(!matches.test('Bash'));
});
