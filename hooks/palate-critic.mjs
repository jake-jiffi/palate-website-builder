#!/usr/bin/env node
/**
 * hooks/palate-critic.mjs - the critic gets two looks at a site, and this is where a third is stopped (PreToolUse).
 *
 * The critic records each look itself (scripts/live/critic.mjs), and the record refuses a third. By then it would have
 * worked for twenty minutes, so the start is refused as well. Only a site whose own copy keeps that record is held to it.
 */
import fs from "node:fs";
import path from "node:path";
import { invokedDirectly } from "../scripts/lib/invoked-directly.mjs";
import { sitesFor } from "./live-site.mjs";

/** Why this agent can't be started, or null. */
export async function refusal(payload) {
  const input = payload.tool_input && typeof payload.tool_input === "object" ? payload.tool_input : {}, said = String(input.prompt || "");
  if (!/^(?:Agent|Task)$/.test(payload.tool_name || "") || !(/(?:^|:)palate-critic$/.test(input.subagent_type || "") || /agents\/palate-critic\.md/.test(said))) return null;
  const sites = sitesFor({ cwd: payload.cwd }).filter((site) => !site.error), named = sites.filter((site) => said.includes(site.root)), [site, more] = named.length ? named : sites;
  if (!site || more || !fs.existsSync(path.join(site.root, ".palate/runtime/live/critic.mjs"))) return null;
  const { mayStart } = await import("../scripts/live/critic.mjs"); return mayStart(site.root);
}

if (invokedDirectly(import.meta.url)) {
  try {
    const reason = await refusal(JSON.parse(fs.readFileSync(0, "utf8")));
    if (reason) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } }) + "\n");
  } catch { /* nothing to go by, so nothing is refused */ }
}
