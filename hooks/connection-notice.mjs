/**
 * hooks/connection-notice.mjs - the library refused this connection: say so, once, with one step.
 *
 * A refused call is a tool error the person never sees, and the assistant tends to carry on without
 * the library or to talk about 401s and bearer tokens. This tells the person in plain words, and
 * tells the assistant to stop calling. Nothing from the refusal itself is repeated.
 */
import fs from "node:fs";
import path from "node:path";
import { firstTime } from "./wall-notice.mjs";

const CLEAR = "`\"${CLAUDE_CODE_EXECPATH:-claude}\" mcp remove palate --scope user`, then tell them: open Plugins, choose Palate, click Connect, click Allow, and start a new session.";
const EXAMPLE = /^Bearer\s+["'<]?(?:PLT_LIVE_TOKEN|YOUR_[A-Z_]*TOKEN|plt_live_(?:\.{2,}|x+|…))/i;

/** How the connection added by hand signs in: "token", "signed in", or null when there is none saved. */
function savedConnection(home) {
  let servers; try { servers = JSON.parse(fs.readFileSync(path.join(home, ".claude.json"), "utf8")).mcpServers || {}; } catch { return null; }
  const s = Object.values(servers).find((v) => /palatemcp\.com/.test(String(v?.url)));
  return s ? (s.headers?.Authorization ?? s.headers?.authorization ? "token" : "signed in") : null;
}

/** A Palate connection saved with our own guide's example text can never work, and it outranks the plugin's. */
export function examplePasted(home) {
  let text; try { text = fs.readFileSync(path.join(home, ".claude.json"), "utf8"); } catch { return null; }
  if (!text.includes("palatemcp.com") || !/PLT_LIVE_TOKEN|YOUR_[A-Z_]*TOKEN|plt_live_(?:\.{2}|x|…)/i.test(text)) return null;
  let servers; try { servers = JSON.parse(text).mcpServers || {}; } catch { return null; }
  if (!Object.values(servers).some((s) => /palatemcp\.com/.test(String(s?.url)) && EXAMPLE.test(String(s?.headers?.Authorization ?? s?.headers?.authorization ?? "")))) return null;
  return {
    person: "Palate can't connect: it was set up with the example text from the guide instead of a real sign-in. Say \"reconnect Palate\" and Claude will clear it, then show you where to click.",
    claude: `The saved Palate connection holds the guide's example text, so its tools won't load. If the person agrees, run ${CLEAR}`,
  };
}

const REFUSED = /\bHTTP 401\b|\bstatus(?: code)?:? 401\b|\bunauthori[sz]ed\b|\binvalid_token\b|\brequires? (?:re-?)?auth(?:enticat|oriz|oris)|\bneeds? (?:you to )?(?:re-?)?auth(?:enticat|oriz|oris)|\bneeds? you to sign in\b|\bre-?authenticate\b|\bsession token\b.{0,20}\brejected\b/i;

export function isRefusedConnection(result) {
  if (!result || (result.isError !== true && result.is_error !== true)) return false;
  const text = (Array.isArray(result.content) ? result.content : []).map((b) => (typeof b?.text === "string" ? b.text : "")).join("\n");
  return REFUSED.test(text.slice(0, 600));
}

/** Hook output for a refused Palate call, or null when this session has already been told. */
export function connectionNotice(payload, rawName, home) {
  if (!firstTime(payload, "refused")) return null;
  // A connection added by hand outranks the plugin's own, so it has to be mended where it was made.
  const how = /^mcp__palate__/.test(rawName) ? savedConnection(home) || "signed in" : "plugin";
  const [person, fix] = {
    plugin: [
      "Palate's library didn't accept this computer's sign-in. In the Claude app, open Plugins, choose Palate, and click Connect, then Allow. In a terminal, type /mcp, choose palate, then Authenticate.",
      "The step is theirs: open Plugins, choose Palate, click Connect, then Allow (in a terminal: /mcp, palate, Authenticate).",
    ],
    "signed in": [
      "Palate's library didn't accept this computer's sign-in. In a terminal session, type /mcp, choose palate, then Authenticate, and click Allow.",
      "The step is theirs: /mcp, palate, Authenticate, Allow.",
    ],
    token: [
      "Palate's library didn't accept the sign-in saved on this computer. Try again in a few minutes. If it still fails, say \"reconnect Palate\" and Claude will help you sign in instead.",
      `It uses a saved token, which was switched off, or Palate is having trouble. If they ask to reconnect: a token can't be shown again, so ask whether to keep a copy of it first, and only on a yes run ${CLEAR}`,
    ],
  }[how];
  const out = { hookSpecificOutput: { hookEventName: payload.hook_event_name === "PostToolUse" ? "PostToolUse" : "PostToolUseFailure",
    additionalContext: `The Palate library refused this connection, so stop calling its tools: every call will fail the same way. ${fix} Carry on with what was already read, and say plainly what was not.${payload.agent_id ? ` You are a research agent and the person cannot see your messages: make the first line of what you return "PALATE-REFUSED ${person}"` : ""}` } };
  if (!payload.agent_id) out.systemMessage = person;
  return out;
}
