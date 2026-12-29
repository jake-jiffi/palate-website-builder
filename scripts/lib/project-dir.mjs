/**
 * scripts/lib/project-dir.mjs - resolve ONE project directory, the same way in every hook.
 *
 * It's here and not in hooks/ because the workflows in people's sites check out scripts and references
 * only, and palate-index.mjs needs it there. hooks/project-dir.mjs hands on everything below.
 *
 * THE BUG THIS EXISTS FOR. The manifest hook wrote `build-manifest.json` into the SESSION
 * cwd while gate-done.sh derives the project from the manifest's own directory and then
 * looks for `dist/`, `verify-report.json` and `.palate-shots/` beside it. SKILL.md says to
 * build under `WORK_ROOT/{slug}-site` and nothing ever changes directory, so on a real build
 * those two answers are different directories. When they disagree the done gate hits "no
 * renderable preview" and SKIPS, which means the entire visual half of the gate suite
 * evaluates against nothing and reads, in the transcript, exactly like a clean pass.
 *
 * The live proof was this repo's own root: one `build-manifest.json` holding 188 files_written
 * spanning three unrelated repositories and /tmp, because the session cwd is a workspace root
 * and every project underneath it appended to the same file.
 *
 * THE RESOLUTION ORDER, most explicit first. Every rung is bounded and does no I/O beyond a
 * handful of stats, because this runs on every single tool call.
 *   1. PALATE_PROJECT_DIR   an explicit override. It wins outright, including over detection,
 *                           because the person who set it knows something we cannot detect.
 *   2. up from the HINT     the file the tool call is writing. This is the strongest signal
 *                           available: a write into src/pages/index.astro names its project
 *                           even when the session cwd is two levels above it.
 *   3. up from the START    the session cwd, for the case where the agent is already inside
 *                           the project.
 *   4. ONE level down       the SKILL.md shape exactly: cwd is WORK_ROOT and the project is
 *                           WORK_ROOT/{slug}-site. Only taken when EXACTLY ONE child qualifies;
 *                           two candidates is ambiguity, and guessing under ambiguity is how
 *                           telemetry ends up in the wrong repo.
 *   5. the start dir        unchanged from the old behaviour, so nothing that works today breaks.
 *
 * A "project" is a directory with BOTH package.json and src/pages. Both are required:
 * package.json alone matches every repo on the machine, and src/pages alone matches a docs
 * folder. Together they are the shape gate-done.sh and gate-shipready.mjs already assume.
 *
 * WHY THE MANIFEST PATH IS CHOSEN SEPARATELY (resolveBuildContext). A build diverges BEFORE it
 * scaffolds, so for the first half of a build there is no package.json and no src/pages and the
 * only honest answer is the cwd. If readers then flipped to the project directory the moment
 * the scaffold appeared, they would read an empty manifest and the DIVERGE wall would block the
 * first source write of a build that had already diverged. So readers use whichever candidate
 * ALREADY HOLDS a manifest, and only the writer (hooks/palate-manifest.mjs) moves it, once.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Deep enough for any real tree, bounded so a symlink cycle or a pathological path cannot spin.
const MAX_UP = 12;

/**
 * THE PLUGIN IS NOT A SITE, and nothing said so.
 *
 * Every gate defaults its project to "." and this resolver falls back to the start directory
 * when it detects nothing, so a gate run from the plugin checkout measured the plugin. Its
 * doctrine files QUOTE the tells the lint hunts, its templates carry {{PLACEHOLDER}} tokens on
 * purpose, and its repo root is not anybody's website: ux-lint read 314 of the plugin's own
 * files and returned 179 findings. The hooks did the same in the other direction, writing five
 * stray build-manifest.json files inside the repo, one recording 188 files_written spanning
 * three unrelated repositories.
 *
 * IT WALKS ANCESTORS, BOUNDED BY THE GIT TOPLEVEL. Checking the candidate alone left the fault
 * half open: a session standing in `scripts/test` or `templates/astro-project` still resolved a
 * project and the manifest hook still wrote `build-manifest.json` there, which is two of the
 * five stray locations and the habit (an agent cd-ing into a subdirectory of its own build) the
 * 2026-08-28 changelog already records. The walk stops at the directory holding `.git`, so it
 * cannot reach out of the repository it started in, and there is no environment escape hatch:
 * a test that needs a fixture linted copies it to a temporary directory first, which is what
 * most of the suites here already do.
 *
 * Returns the reason to refuse, or null when the directory is fair game.
 */
export function pluginRootRefusal(dir) {
  let resolved;
  try {
    resolved = path.resolve(dir);
  } catch {
    return null; // an unresolvable path is somebody else's error, not a plugin
  }
  const root = process.env.CLAUDE_PLUGIN_ROOT;
  if (root && root.trim()) {
    try {
      const abs = path.resolve(root.trim());
      if (resolved === abs) return `${resolved} is CLAUDE_PLUGIN_ROOT, the Palate plugin itself, not a site`;
      if (resolved.startsWith(abs + path.sep)) return `${resolved} is inside CLAUDE_PLUGIN_ROOT (${abs}), so it is part of the Palate plugin, not a site`;
    } catch {
      /* an unresolvable override is not a reason to refuse a real project */
    }
  }

  let cur = resolved;
  for (let i = 0; i < MAX_UP; i++) {
    let isPlugin = false;
    try {
      isPlugin = fs.statSync(path.join(cur, ".claude-plugin", "plugin.json")).isFile();
    } catch {
      /* not a plugin checkout at this level */
    }
    if (isPlugin) {
      return cur === resolved
        ? `${resolved} carries .claude-plugin/plugin.json, so it is a Claude Code plugin checkout, not a site`
        : `${resolved} is inside the Claude Code plugin checkout at ${cur} (.claude-plugin/plugin.json), not a site`;
    }
    // The repository root is the ceiling. `.git` is a directory in a clone and a FILE in a
    // worktree, so existsSync rather than a directory test.
    let atRepoRoot = false;
    try {
      atRepoRoot = fs.existsSync(path.join(cur, ".git"));
    } catch {
      /* unreadable: treat as not a root and keep the MAX_UP bound */
    }
    if (atRepoRoot) break;
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return null;
}

/** A directory with both package.json and src/pages: the shape the gates already assume. */
export function isProjectDir(dir) {
  try {
    if (!fs.statSync(path.join(dir, "package.json")).isFile()) return false;
    return fs.statSync(path.join(dir, "src", "pages")).isDirectory();
  } catch {
    return false;
  }
}

function walkUp(from) {
  let dir;
  try {
    dir = path.resolve(from);
  } catch {
    return null;
  }
  for (let i = 0; i < MAX_UP; i++) {
    if (isProjectDir(dir)) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

// Exactly one qualifying child, or nothing. Ambiguity (a monorepo of sites) returns null on
// purpose: a wrong confident answer here files a build's telemetry under a different site.
// Budgeted, because this runs on every tool call and the session cwd can be anything: a
// directory big enough to exhaust the budget gives no answer rather than a slow one.
const SCAN_BUDGET = 400;
function singleChildProject(dir) {
  let ents;
  try {
    ents = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  let hit = null;
  let budget = SCAN_BUDGET;
  for (const e of ents) {
    if (!e.isDirectory()) continue;
    if (e.name === "node_modules" || e.name.startsWith(".")) continue;
    if (budget-- <= 0) return null;
    const p = path.join(dir, e.name);
    if (!isProjectDir(p)) continue;
    if (hit) return null; // two candidates: ambiguous, say nothing
    hit = p;
  }
  return hit;
}

// A hint is the path of the file a tool call touched. It may not exist yet (PreToolUse) and it
// may be relative, so resolve it against the start dir and step up to its directory.
function hintDir(hint, startDir) {
  if (typeof hint !== "string" || !hint.trim()) return null;
  let abs;
  try {
    abs = path.isAbsolute(hint) ? hint : path.resolve(startDir, hint);
  } catch {
    return null;
  }
  try {
    if (fs.statSync(abs).isDirectory()) return abs;
  } catch {
    /* does not exist yet: treat it as a file path */
  }
  return path.dirname(abs);
}

/**
 * The project directory for this tool call.
 * Returns { dir, how } where `how` is one of env | hint | cwd | child | fallback | refused.
 * `how === "fallback"` means NOTHING was detected: callers must not treat that as knowledge.
 * `how === "refused"` means the candidate is the Palate plugin itself: `dir` is null and
 * `reason` says why. A caller must do NOTHING with a refusal, never fall back to the cwd.
 */
export function resolveProjectDir(startDir, opts = {}) {
  const start = (() => {
    try {
      return path.resolve(startDir || process.cwd());
    } catch {
      return process.cwd();
    }
  })();

  // Refused before every rung, the env override included: an override pointing into the plugin
  // is a mistake, not an instruction, and it is the one place where honouring it writes a
  // client's telemetry into the tool.
  const refuse = (reason) => ({ dir: null, how: "refused", reason });
  const startRefusal = pluginRootRefusal(start);
  if (startRefusal) return refuse(startRefusal);

  const env = process.env.PALATE_PROJECT_DIR;
  if (env && env.trim()) {
    try {
      const dir = path.resolve(env.trim());
      if (fs.statSync(dir).isDirectory()) {
        const r = pluginRootRefusal(dir);
        return r ? refuse(r) : { dir, how: "env" };
      }
    } catch {
      /* an override pointing at nothing is not a reason to stop: fall through to detection */
    }
  }

  const fromHint = walkUp(hintDir(opts.hint, start) || "");
  if (fromHint) {
    const r = pluginRootRefusal(fromHint);
    return r ? refuse(r) : { dir: fromHint, how: "hint" };
  }

  const fromCwd = walkUp(start);
  if (fromCwd) {
    const r = pluginRootRefusal(fromCwd);
    return r ? refuse(r) : { dir: fromCwd, how: "cwd" };
  }

  const child = singleChildProject(start);
  if (child) {
    const r = pluginRootRefusal(child);
    return r ? refuse(r) : { dir: child, how: "child" };
  }

  return { dir: start, how: "fallback" };
}

const MANIFEST_NAME = "build-manifest.json";

function hasManifest(dir) {
  try {
    return fs.statSync(path.join(dir, MANIFEST_NAME)).isFile();
  } catch {
    return false;
  }
}

/**
 * DID PALATE SET THIS PROJECT UP? Asked before any hook writes, moves, deletes, runs a gate or speaks.
 *
 * THE FAULT THIS EXISTS FOR. An ordinary app keeps a build-manifest.json of its own, and any folder with
 * package.json and src/pages was taken for a Palate build, so the recorder rewrote the app's file on every
 * edit. The check before this one looked for evidence by name (`library`, `sections`, verify-report.json),
 * which other tools use too, and never looked at all once a project shape was found.
 *
 * So a name is never enough. What counts is what Palate's own set-up wrote:
 *   start    build-manifest.json started by `--init-legacy`, or its journal once that file has been lost
 *   state    the state file scripts/state-init.sh or brand-state-init.sh writes, naming the skill
 *   adopted  the design lock and notes `adopt` writes. An index alone isn't one: any command leaves that, even one
 *            that was only asked a question
 * A live-design site has a record of its own, and hooks/live-workflow.mjs answers for it first.
 */
export const STARTED = "explicit-legacy";
const SKILL = /^(?:palate|jiffi)-(?:website-builder|brand-as-code)$/; // jiffi: what the first releases called it
const readJSON = (file) => { try { const v = JSON.parse(fs.readFileSync(file, "utf8")); return v && typeof v === "object" ? v : null; } catch { return null; } };
const lines = (file) => { try { return fs.readFileSync(file, "utf8").split("\n"); } catch { return []; } };
const parsed = (line) => { try { return JSON.parse(line); } catch { return null; } };

const stateOf = (dir, name) => { const state = readJSON(path.join(dir, name)); return SKILL.test(state?.skill?.name) ? state : null; };

/**
 * What Palate's set-up left in this very folder: { by, slug }, or null. The slug is the build's own, from its state
 * file, and it's given whichever mark comes first: it's the only thing that says what the site will be called.
 */
export function markOf(dir) {
  const m = readJSON(path.join(dir, MANIFEST_NAME)), site = stateOf(dir, ".palate-skill-state.json"), named = site?.client?.slug, slug = typeof named === "string" && !/[\\/]/.test(named) ? named : "";
  if (m?.started === STARTED || m?.project_resolved_by === STARTED) return { by: "start", slug };
  if (site || stateOf(dir, ".palate-brand-state.json")) return { by: "state", slug };
  const own = path.join(dir, ".palate");
  if (!fs.existsSync(own)) return null;
  if (lines(path.join(own, "mcp-journal.jsonl")).some((line) => line.includes('"set_up":true') && parsed(line)?.set_up === true)) return { by: "start", slug };
  return fs.existsSync(path.join(own, "tokens.lock.md")) && fs.existsSync(path.join(own, "brain")) ? { by: "adopted" } : null;
}

/** Whether a Palate command has been run on this site: its index, or a check's ledger. Enough to tell somebody it's behind, and not to write anything. */
export function usedByPalate(dir) {
  const index = readJSON(path.join(dir, ".palate", "index.json"));
  if (index?.version === 1 && typeof index.projectDir === "string" && Array.isArray(index.routes)) return true;
  return typeof parsed(lines(path.join(dir, ".palate", "ledger.jsonl"))[0])?.verdict === "string";
}

/** Shaped like the manifest the recorder writes. Somebody else's file of the same name isn't. */
export const isRecorded = (m) => Number.isInteger(m?.schema) && Array.isArray(m.mcp_calls);

export const startedOrRecorded = (file) => { const m = readJSON(file); return m?.started === STARTED || m?.project_resolved_by === STARTED || isRecorded(m); };

/** The build somebody started in this folder, or null. A mark in the home folder, or above it, is nobody's. */
function buildIn(place) {
  const home = homeDir();
  if (home && (place === home || home.startsWith(place + path.sep))) return null;
  const mark = markOf(place);
  return mark && mark.by !== "adopted" ? mark : null;
}

/** The same folder, however it's written. On a Mac `Harbour-site` and `harbour-site` are one folder, and on Linux they're two. */
export function sameFolder(a, b) {
  if (real(a) === real(b)) return true;
  try {
    const [x, y] = [a, b].map((at) => fs.statSync(at, { bigint: true }));
    return x.ino === y.ino && x.dev === y.dev;
  } catch {
    return false;
  }
}

/**
 * The apps somebody has said aren't the site of a build started in `place`: { name, slug }, the app's folder and the
 * build it was said about. It's kept with the build, because those apps aren't Palate's to write in. The slug counts,
 * because the next build can start in the same folder, and one of them can be that build's site.
 */
export const OTHER_APPS = path.join(".palate", "other-apps.json");
export const otherApps = (place) => { const { apps } = readJSON(path.join(place, OTHER_APPS)) ?? {}; return Array.isArray(apps) ? apps.filter((app) => typeof app?.name === "string" && app.name && app.name === path.basename(app.name)) : []; };
const saidNo = (place, dir, build) => otherApps(place).some(({ name, slug }) => slug === build.slug && sameFolder(path.join(place, name), dir));

/** What this app's record says about being the site of a build started in `place`: { slug, before, log }, or null. */
function linkIn(place, dir) {
  const from = readJSON(path.join(dir, MANIFEST_NAME))?.started_from;
  return typeof from?.folder === "string" && sameFolder(path.resolve(dir, from.folder), place) ? { slug: String(from.slug || ""), before: from.before, log: from.log } : null;
}

/**
 * Whether `dir` is the site of the build started in `place`. A build is set up in the folder it starts from and its
 * site is made one level down, as {slug}-site. So it's that exact name, or its record says so: `--from` writes that, and
 * so does the recorder, for a site that's renamed later. The slug is part of it, because the next build can start in the
 * same folder. Being the only app there says nothing, and nor does a name that starts the same way: people keep other
 * apps beside a build, often for the same client. Whatever it's called, somebody saying it isn't the site settles it.
 *
 * A build with no slug has only what the record says. Once its own record has moved into its site, a build in that
 * folder is another one, so an app it moved into doesn't count.
 */
function isSiteOf(place, dir, build = buildIn(place)) {
  if (!build || saidNo(place, dir, build)) return false;
  if (build.slug && sameFolder(path.join(place, `${build.slug}-site`), dir)) return true;
  const link = linkIn(place, dir);
  return link?.slug === build.slug && Boolean(build.slug || link.before !== "nothing");
}

/** The link to this build that `--from` or the recorder left in the app's record, or null. The last build's doesn't count. */
export function linkTo(place, dir) {
  const link = linkIn(place, dir), build = buildIn(place);
  return link && (!build || link.slug === build.slug) ? link : null;
}

/** For `--from`: { slug } of the build this app can be named the site of, or { why } it can't. */
export function canLink(place, dir) {
  if (path.dirname(dir) !== place) return { why: "this project isn't directly inside the --from folder" };
  const build = buildIn(place), site = build && siteHere(place, build);
  if (!build) return { why: "no Palate build was started in the --from folder" };
  if (fs.existsSync(path.join(place, "src"))) return { why: "the --from folder is a site itself" };
  if (!isProjectDir(dir)) return { why: "this project isn't a site yet. It needs a package.json and a src/pages folder" };
  if (site && !sameFolder(site, dir)) return { why: `this build already has its site, ${path.basename(site)}. If that's wrong, run this first, then try again:\n${command("--not-the-site", site, place)}` };
  return { slug: build.slug };
}

/** The site of the build started in `place`, once it's there. */
function siteOf(place, build) {
  try {
    return fs.readdirSync(place, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name !== "node_modules" && !e.name.startsWith(".")).slice(0, SCAN_BUDGET)
      .map((e) => path.join(place, e.name)).find((dir) => isProjectDir(dir) && isSiteOf(place, dir, build)) || null;
  } catch {
    return null;
  }
}

/** The same, or a folder with its name that has nothing in it yet. */
function siteHere(place, build) {
  const named = path.join(place, `${build.slug}-site`);
  return siteOf(place, build) || (build.slug && fs.existsSync(named) && path.dirname(real(named)) === real(place) && !saidNo(place, named, build) ? named : null);
}

/** The mark in the folder above, when this is that build's site and its manifest isn't somebody else's. */
function markAbove(place, dir) {
  const build = buildIn(place), file = path.join(dir, MANIFEST_NAME);
  if (!isSiteOf(place, dir, build) || (fs.existsSync(file) && !isRecorded(readJSON(file)))) return null;
  return { ...build, above: place };
}

/** The path with its links followed, for a file that may not be there yet. */
export function real(at) {
  for (let dir = path.resolve(at), rest = ""; ; rest = path.join(path.basename(dir), rest), dir = path.dirname(dir)) {
    try { return path.join(fs.realpathSync(dir), rest); } catch { if (path.dirname(dir) === dir) return path.resolve(at); }
  }
}

/**
 * Whether a file belongs to the build in `place`: it's in that folder and not in another app there. A folder down there
 * is an app when it has a package.json or a src of its own. Where `place` has a src, it's the site itself: a package
 * inside it is still the site's, and only a whole site of its own is another app.
 */
export function landsIn(place, file) {
  const root = real(place), at = real(path.resolve(place, file)), build = buildIn(root), whole = fs.existsSync(path.join(root, "src"));
  if (!at.startsWith(root + path.sep)) return false;
  let another = false;
  for (let below = at, dir = path.dirname(at); dir !== root; below = dir, dir = path.dirname(dir)) {
    if (isSiteOf(root, dir, build)) return true;
    if (whole ? isProjectDir(dir) : path.basename(below) === "src" || fs.existsSync(path.join(dir, "package.json"))) another = true;
  }
  return !another;
}

/** What says Palate set up the project in this context, or null when nothing does and every hook leaves it alone. */
export function setUpByPalate(ctx, startDir) {
  if (!ctx?.dir) return null;
  const own = markOf(ctx.dir);
  // A site Palate took on later can have a build-manifest.json of its own from before. That stays its own.
  if (own?.by === "adopted" && hasManifest(ctx.dir) && !isRecorded(readJSON(path.join(ctx.dir, MANIFEST_NAME)))) return null;
  if (own) return own;
  const above = [path.dirname(ctx.dir)];
  try {
    const start = path.resolve(startDir || process.cwd());
    if (ctx.dir.startsWith(start + path.sep)) above.push(start);
  } catch {
    /* the folder above is still asked */
  }
  for (const place of new Set(above)) {
    const mark = place === ctx.dir ? null : markAbove(place, ctx.dir);
    if (mark) return mark;
  }
  return null;
}

/** The hook that keeps the record. A checkout with only the scripts doesn't have it. */
const RECORDER = fileURLToPath(new URL("../../hooks/palate-manifest.mjs", import.meta.url));
const quoted = (text) => `'${text.replaceAll("'", "'\\''")}'`;
/** A command to copy and paste as it is, from any folder. */
export const command = (what, dir, place) => `node ${quoted(RECORDER)} ${what} --project ${quoted(dir)}${place ? ` --from ${quoted(place)}` : ""}`;

/**
 * What to ask when a build was started in the folder above, its site isn't there under its own name, and this app could
 * be it. Only a person knows, so it gives a command for each answer, and what happens with neither. null when there's
 * nothing to ask.
 */
export function whichSite(dir) {
  const place = path.dirname(dir), build = buildIn(place), file = path.join(dir, MANIFEST_NAME);
  if (!build || !(build.slug || build.by === "start") || !fs.existsSync(RECORDER) || markOf(dir) || saidNo(place, dir, build)) return null;
  if (path.dirname(real(dir)) !== real(place)) return null; // a link to an app that's kept somewhere else
  if (fs.existsSync(file) && !isRecorded(readJSON(file))) return null; // somebody else's
  if (fs.existsSync(path.join(place, "src")) || siteHere(place, build)) return null; // the build has its site
  const name = path.basename(dir);
  return [
    `Palate can't tell if ${name} is the site for the build started in ${place}. If you ignore this, Palate won't keep a history of ${name} or run quality checks on it, and it'll ask again next session.`,
    `If ${name} is the site, run:`, command("--init-legacy", dir, place),
    `If it isn't, run this and Palate won't ask about ${name} again for this build:`, command("--not-the-site", dir, place),
  ].join("\n");
}

/**
 * One line for somebody who has just run a Palate command on a site an older Palate built, where nothing says it was
 * set up. The hooks leave it alone, and without this nobody would know. null when there's nothing to say. It never
 * turns anything on: that's theirs to do. Where the command it gives isn't there to run, as in a site's own workflows, it
 * says nothing.
 */
export function notRecording(dir) {
  if (!fs.existsSync(RECORDER) || fs.existsSync(path.join(dir, "palate.project.json")) || pluginRootRefusal(dir) || setUpByPalate({ dir }, dir)) return null;
  const unclear = whichSite(dir);
  if (unclear) return unclear;
  const older = hasManifest(dir) ? isRecorded(readJSON(path.join(dir, MANIFEST_NAME))) : ["mcp-journal.jsonl", "donors.json"].some((name) => fs.existsSync(path.join(dir, ".palate", name)));
  if (!older) return null;
  return `Palate isn't keeping records of this site. To turn that on: ${command("--init-legacy", dir)}`;
}

/**
 * Where this build's manifest is, and where it BELONGS.
 *
 * Readers use `manifest` and get the file that actually exists, so a build mid-scaffold is
 * never read as a build with no history. The writer additionally sees `detected` and `stale`
 * so it can move the file once, at the moment the project directory first appears.
 *
 *   dir        the project directory to resolve artefacts against (dist/, .palate-shots/, ...)
 *   manifest   the manifest path to READ (the one that exists, when only one does)
 *   detected   the project directory, or null when nothing was detected (how === "fallback")
 *   stale      a manifest at the start dir that belongs in `detected` and has not moved yet
 */

/**
 * The nearest EXISTING manifest at or above a directory, or null.
 *
 * THE BUG THIS EXISTS FOR, seen on a live client build. An agent `cd`s into a subdirectory
 * during a build (reading donors under `.palate/harvest`, say), the Palate calls it makes from
 * there resolve to that subdirectory because no project shape is detectable inside it, and both
 * the manifest AND the journal get written there instead. The build's real manifest, sitting two
 * levels up with everything else in it, is ignored. The depth gate then reported "0 references
 * surveyed" on a build that had made 23 calls, and the agent had to hand-write a script to merge
 * three scattered journals back together before it could proceed.
 *
 * A build's manifest is at or above the working directory essentially always, so look up before
 * falling back to the cwd. BOUNDED so it cannot reach into an unrelated project: it stops at a
 * repository root (the directory holding `.git` is checked, nothing above it is), at the HOME
 * directory (never checked: a manifest in `~` or above it belongs to nobody), and at MAX_UP
 * either way.
 *
 * THE HOME CEILING WAS MISSING, AND A REAL BUILD LOST ITS SURVEY TO IT. A client build ran in a
 * plain folder under ~/dev with no `.git`, so the repo-root ceiling never applied, the walk
 * reached `~/build-manifest.json` (a stray one that had been absorbing calls from every
 * repo-less session since June) and recorded every survey call of the build there, under
 * `project: /Users/<user>`. The build's own directory held no manifest and no journal, so the
 * depth gate would have read 66 calls as zero.
 */
function homeDir() {
  try {
    return path.resolve(os.homedir());
  } catch {
    return null;
  }
}

function manifestAbove(from) {
  let dir;
  try {
    dir = path.resolve(from);
  } catch {
    return null;
  }
  const home = homeDir();
  for (let i = 0; i < MAX_UP; i++) {
    // HOME (or anything above it) is never a build: stop BEFORE looking there.
    if (home && (dir === home || home.startsWith(dir + path.sep) || path.dirname(dir) === dir)) return null;
    if (hasManifest(dir)) return dir;
    // A repo root is the ceiling: a manifest above it belongs to something else.
    let atRepoRoot = false;
    try {
      atRepoRoot = fs.existsSync(path.join(dir, ".git"));
    } catch {
      /* unreadable: treat as not a root and keep the MAX_UP bound */
    }
    if (atRepoRoot) return null;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
  return null;
}

export function resolveBuildContext(startDir, opts = {}) {
  const start = (() => {
    try {
      return path.resolve(startDir || process.cwd());
    } catch {
      return process.cwd();
    }
  })();
  let { dir, how, reason } = resolveProjectDir(start, opts);
  // In the folder a build was started from, and nothing named the project: it's that build's own site, or the folder
  // itself until the site is there. The one app that happens to be beside it was a guess.
  if (how === "child" || how === "fallback") {
    const build = buildIn(start), site = build && siteOf(start, build);
    if (site && !pluginRootRefusal(site)) [dir, how] = [site, "child"];
    else if (build && how === "child" && (build.by === "start" || !markOf(dir))) [dir, how] = [start, "fallback"];
  }
  // A refusal is not a project with a caveat, it is the absence of one. Hand back nothing to
  // read and nothing to write, so a caller that ignores `how` still cannot touch the plugin.
  if (how === "refused") return { dir: null, how, reason, detected: null, manifest: null, stale: null };
  const detected = how === "fallback" ? null : dir;

  // An explicit override is an instruction, not a guess: never second-guess it with the cwd.
  if (how === "env") {
    return { dir, how, detected, manifest: path.join(dir, MANIFEST_NAME), stale: null };
  }

  // Only for the build's own site, and only a manifest Palate started there. A workspace can keep a file of that name for itself.
  if (detected && detected !== start && !hasManifest(detected) && hasManifest(start) && isSiteOf(start, detected) && startedOrRecorded(path.join(start, MANIFEST_NAME))) {
    // The project exists but its manifest has not moved there yet. Read the one that exists;
    // the writer moves it. Reporting `dir` as the project (not the start dir) is deliberate:
    // artefacts already live beside the project, and that is the disagreement being closed.
    return {
      dir,
      how,
      detected,
      manifest: path.join(start, MANIFEST_NAME),
      stale: path.join(start, MANIFEST_NAME),
    };
  }

  // NOTHING WAS DETECTED and the cwd holds no manifest: before accepting the cwd, look UP for one
  // that already exists. This is the case where an agent has stepped into a subdirectory of its
  // own build, and writing a second manifest there fragments the evidence the gates read.
  if (how === "fallback" && !hasManifest(dir)) {
    const above = manifestAbove(dir);
    if (above && above !== dir) {
      return { dir: above, how: "ancestor", detected: above, manifest: path.join(above, MANIFEST_NAME), stale: null };
    }
  }

  return { dir, how, detected, manifest: path.join(dir, MANIFEST_NAME), stale: null };
}
