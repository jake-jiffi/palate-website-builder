// A small finished site for an invented business, for the drift suites. `finished` makes the project
// through the real commands; `built` also installs the starter's packages (once per run) and builds.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { execute } from '../../live/cli.mjs';
import { readState } from '../../live/project.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), overlay = path.join(here, '../fixtures/keep-site'), template = path.resolve(here, '../../../templates/live-astro-project');
const base = fs.realpathSync(os.tmpdir());
export const write = (project, name, value) => { const file = path.join(project, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, value); };
export const read = (project, name) => fs.readFileSync(path.join(project, name), 'utf8');
export const edit = (project, name, from, to) => { const text = read(project, name); if (!text.includes(from)) throw new Error(`${name} has no "${from}"`); write(project, name, text.replace(from, to)); };
export async function mutate(project, command, value) {
  const file = path.join(path.dirname(project), `in-${crypto.randomUUID()}.json`); fs.writeFileSync(file, JSON.stringify(value));
  return execute({ command, project, input: file, expect: String(readState(project).revision), op: crypto.randomUUID() });
}
export function room(t) { const root = fs.mkdtempSync(path.join(base, 'palate-keep-')); t.after(() => fs.rmSync(root, { recursive: true, force: true })); return root; }
export async function finished(root) {
  const project = path.join(root, 'site');
  await execute({ command: 'init', project, expect: '0', op: 'init' });
  await mutate(project, 'source', { productKind: 'service', platform: 'wordpress', routes: ['/'], journeys: ['enquiry'] });
  for (const id of ['a', 'b']) { write(project, `src/directions/${id}/index.astro`, `<h1>${id}</h1>`); await mutate(project, 'option', { id, status: 'ready', referenceDecisions: [{ slug: 'aesop' }], readsUnchecked: 'a test fixture reads no library', label: id, previewUrl: `http://127.0.0.1:4321/_palate/directions/${id}` }); }
  await mutate(project, 'select', { optionId: 'a' });
  fs.cpSync(overlay, project, { recursive: true });
  // Verified once. The checks themselves are tested elsewhere.
  const file = path.join(project, 'palate.project.json'), state = JSON.parse(fs.readFileSync(file, 'utf8')); fs.writeFileSync(file, JSON.stringify({ ...state, stage: 'verified' }));
  return project;
}
let packages = null;
/** The starter's own packages. PALATE_TEST_MODULES points at an installed copy, to save the download. */
export function modules() {
  if (packages) return packages;
  if (process.env.PALATE_TEST_MODULES) return packages = process.env.PALATE_TEST_MODULES;
  const root = fs.mkdtempSync(path.join(base, 'palate-modules-')); process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }));
  for (const name of ['package.json', 'package-lock.json']) fs.copyFileSync(path.join(template, name), path.join(root, name));
  const run = spawnSync('npm', ['ci', '--no-audit', '--no-fund', '--ignore-scripts'], { cwd: root, encoding: 'utf8', timeout: 600000 });
  if (run.status !== 0) throw new Error(`The starter's packages did not install: ${run.stderr.slice(-600)}`);
  return packages = path.join(root, 'node_modules');
}
export function build(project) {
  const run = spawnSync('npm', ['run', 'build'], { cwd: project, encoding: 'utf8', timeout: 300000, env: { ...process.env, SITE_URL: 'https://wattlestreet.example', ASTRO_TELEMETRY_DISABLED: '1' } });
  if (run.status !== 0) throw new Error(`Build failed: ${(run.stderr + run.stdout).slice(-1500)}`);
}
// Packages are shared, but each site keeps its own node_modules folder: builds cache in there, and two
// suites running at once would trip over one another's.
export function link(project) { const to = path.join(project, 'node_modules'); fs.mkdirSync(to); for (const name of fs.readdirSync(modules())) if (!/^\.(?:astro|vite)/.test(name)) fs.symlinkSync(path.join(modules(), name), path.join(to, name)); }
export async function built(root) { const project = await finished(root); link(project); build(project); return project; }
/** A second copy of a built site, so each fault starts from the same good one. */
export function copy(project, root, name) { const to = path.join(root, name); fs.cpSync(project, to, { recursive: true, preserveTimestamps: true, verbatimSymlinks: true }); return to; }
