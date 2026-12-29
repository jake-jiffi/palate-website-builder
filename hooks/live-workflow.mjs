import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { siteNames, sitesIn } from "./live-site.mjs";
import { slugsRead } from "./tool-names.mjs";
import { hookWorkflow, reportRoute } from "../scripts/lib/workflow-route.mjs";

const STATUS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../scripts/palate.mjs");
/** What a session opening in a live project is told, or null anywhere else. */
export function liveSessionLine(payload) {
  const cwd = payload.cwd || process.cwd(), sites = sitesIn(cwd).filter((s) => !s.error);
  if (sites.length > 1) return { root: null, line: `[palate] Live design projects in this folder: ${siteNames(sites)}. Work inside the one the person means; run node scripts/palate.mjs status there to resume.` };
  if (!sites.length) return null;
  const [{ root, state }] = sites, below = hookWorkflow(payload).kind !== "live";
  // The package's own copy: one from an older site can't say whether it's finished.
  return { root, line: `[palate] Live design project${below ? ` in ${siteNames(sites)}` : ""}, ${state.stage}; run node "${STATUS}" status --project "${root}" to resume.${payload.source === "compact" ? " This session was summarised, so run it before anything else. Its `next` says what to read now, and what to open only when a later step comes." : ""}` };
}

/** Return true when the legacy hook must stop. No design gate runs on the live path. */
export function handleLiveWorkflow(payload, event, additional = []) {
  let result = hookWorkflow(payload, additional);
  // A library read names no file, and Claude may be one folder above the site, with other projects beside
  // it. With one live site there, the read is that site's.
  if (result.kind === "legacy" && String(payload.tool_name || "").startsWith("mcp__palate__")) {
    const sites = sitesIn(payload.cwd || process.cwd()).filter((s) => !s.error);
    if (sites.length === 1) result = hookWorkflow(payload, [sites[0].root]);
  }
  if (result.kind === "legacy") return false;
  if (result.kind === "unsupported") {
    reportRoute(result, event);
    if (event === "PreToolUse") process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse", permissionDecision: "deny",
        permissionDecisionReason: result.error,
      },
    }) + "\n");
    return true;
  }
  if (event === "PostToolUse" && payload.tool_use_id) {
    try {
      const folder = path.join(result.root, ".palate", "events");
      // Events are optional evidence, never a second semantic record. Refuse redirected output.
      for (const dir of [path.join(result.root, ".palate"), folder]) {
        if (fs.existsSync(dir) && fs.lstatSync(dir).isSymbolicLink()) return true;
      }
      fs.mkdirSync(folder, { recursive: true });
      const id = createHash("sha256").update(`${event}:${payload.tool_use_id}`).digest("hex");
      const record = {
        schema: 1, event, tool: payload.tool_name, toolUseId: payload.tool_use_id,
        recordedAt: new Date().toISOString(),
        paths: result.files.map(file => path.relative(result.root, file)),
      };
      // Which references a Palate call read, and whether it answered. This is what lets the
      // runtime refuse a "ready" option whose reference decisions name nothing actually read.
      if (String(payload.tool_name || "").startsWith("mcp__palate__")) {
        const response = payload.tool_response ?? payload.tool_output ?? null;
        record.slugs = slugsRead(payload.tool_input, response);
        const text = typeof response === "string" ? response : JSON.stringify(response ?? "");
        record.ok = Boolean(response) && !/"isError"\s*:\s*true|quota_exceeded/.test(text);
      }
      fs.writeFileSync(path.join(folder, `${id}.json`), JSON.stringify(record) + "\n", { flag: "wx", mode: 0o600 });
    } catch (error) {
      if (error.code !== "EEXIST") process.stderr.write("[palate] Optional hook evidence could not be saved; project commands remain available.\n");
    }
  }
  return true;
}
