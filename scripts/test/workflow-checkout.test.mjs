/**
 * A site's own workflows check out part of this package, and everything they run has to be in that part.
 *
 * THE FAULT THIS PINS. palate-sweep.yml and palate-contract.yml, which older sites carry in their own repository,
 * check out scripts and references. The index script then took a function from hooks/, so both workflows would
 * have stopped with ERR_MODULE_NOT_FOUND in every site that moved its pinned version on. Nothing here noticed,
 * because every other test runs from the whole package.
 *
 * Run: node --test scripts/test/workflow-checkout.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const PACKAGE = fileURLToPath(new URL("../../", import.meta.url));
const FLOWS = ["palate-sweep.yml", "palate-contract.yml"].map((name) => [name, fs.readFileSync(path.join(PACKAGE, "templates/github-workflows", name), "utf8")]);
/** The folders a workflow asks for, read from the workflow itself. */
const asked = (text) => /sparse-checkout: \|\n((?:[ \t]+[\w./-]+\n)+)/.exec(text)[1].trim().split(/\s+/);
const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "palate-checkout-")));
test.after(() => fs.rmSync(scratch, { recursive: true, force: true }));

/** An older site with that checkout beside it, as the workflow leaves them. */
function site(name, folders) {
  const root = path.join(scratch, name), write = (file, text) => { const at = path.join(root, file); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, text); };
  for (const folder of folders) fs.cpSync(path.join(PACKAGE, folder), path.join(root, ".palate-skill", folder), { recursive: true, filter: (from) => !/[\\/](?:node_modules|test)$/.test(from) });
  write("package.json", '{"name":"site"}'); write("src/pages/index.astro", "<h1>Site</h1>"); write("src/pages/about.astro", "<h1>About</h1>");
  write("build-manifest.json", JSON.stringify({ schema: 3, mcp_calls: [], files_written: [] })); // what an older Palate left
  return (script, ...args) => spawnSync(process.execPath, [`.palate-skill/scripts/${script}`, ...args], { cwd: root, encoding: "utf8", timeout: 60_000 });
}

for (const [name, text] of FLOWS) test(`${name}: the index and the plan run from what it checks out`, () => {
  const run = site(name, asked(text)), index = run("palate-index.mjs", ".", "--out", ".palate/index.json"); assert.equal(index.status, 0, index.stderr);
  const plan = run("palate-contract.mjs", ".", "--changed", "src/pages/about.astro", "--json"); assert.equal(plan.status, 0, plan.stderr); assert.deepEqual(JSON.parse(plan.stdout).routes, ["/about"]);
  assert.doesNotMatch(index.stderr + plan.stderr, /--init-legacy/, "no command is given that isn't there to run");
});

// The rest need a browser or a build, so what they import is followed instead of run.
for (const [name, text] of FLOWS) test(`${name}: nothing it runs reaches outside what it checks out`, () => {
  const inside = asked(text).map((folder) => path.join(PACKAGE, folder) + path.sep), scripts = path.join(PACKAGE, "scripts");
  const modules = fs.readdirSync(scripts, { recursive: true }).filter((file) => file.endsWith(".mjs") && !/(?:^|[\\/])(?:node_modules|test)[\\/]/.test(file));
  const queue = [...new Set([...text.matchAll(/\.palate-skill\/(scripts\/[\w./-]+\.(?:mjs|sh))/g)].map((m) => path.join(PACKAGE, m[1])))], seen = new Set(); assert.ok(queue.length > 1, "found what it runs");
  while (queue.length) {
    const file = queue.pop(); if (seen.has(file) || !fs.existsSync(file)) continue; seen.add(file);
    const source = fs.readFileSync(file, "utf8");
    if (file.endsWith(".sh")) { const code = source.replace(/^\s*#.*$/gm, ""); for (const [script] of code.matchAll(/[\w-]+\.mjs/g)) queue.push(...modules.filter((at) => path.basename(at) === script).map((at) => path.join(scripts, at))); continue; }
    for (const [, from, bare, later] of source.matchAll(/^\s*(?:import|export)\b[^;]*?\bfrom\s*["'](\.[^"']+)["']|^\s*import\s*["'](\.[^"']+)["']|\bimport\(\s*["'](\.[^"']+)["']\s*\)/gm)) {
      const next = path.resolve(path.dirname(file), from || bare || later);
      assert.ok(inside.some((folder) => next.startsWith(folder)), `${path.relative(PACKAGE, file)} needs ${path.relative(PACKAGE, next)}, which the workflow doesn't check out`); queue.push(next);
    }
  }
});
