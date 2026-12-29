/**
 * hooks/wall-notice.mjs - show the person the upgrade link ITSELF, not through the model.
 *
 * When a deep read is refused, the person cannot see the tool error, and the assistant often
 * withholds a signed link ("buying is your call"). So the plugin writes the line to the person
 * directly, as a hook systemMessage. A refusal inside a subagent raises PostToolUseFailure there,
 * but a subagent's systemMessage is not shown; a Stop hook's is. So the refusal is RECORDED
 * (per session, in the OS temp directory) and the Stop hook shows it once.
 *
 * The link identifies one customer. It is never written into the project, the manifest,
 * .palate/events or any log, and it is only shown when it is one of the exact shapes Palate sends:
 * this text goes straight to a person, so a tampered tool result must not be able to put another
 * URL, or any other words, there. Everything that comes from a tool result and reaches the person
 * or the model is read from a bounded slice, checked against a narrow shape and kept to one line.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DAY_MS = 86_400_000;
/** A refusal is a sentence or two and a link. Nothing past this is read for words or links. */
export const TEXT_CAP = 16 * 1024;

/** The slice of tool text the hook reads for words and links. */
export function bounded(text) {
  return typeof text === "string" ? text.slice(0, TEXT_CAP) : "";
}

/**
 * One printable line, capped. Control characters, direction overrides, zero-width and other
 * invisible format characters are removed, and any run of whitespace (a newline included) becomes
 * one space, so nothing from a tool can start a new line in a directive or a notice.
 */
export function plain(value, max = 240) {
  if (typeof value !== "string") return "";
  const cleaned = bounded(value)
    .replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff9-\ufffb]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.slice(0, max);
}

/**
 * The link exactly as received, or null. Only the exact shapes the server sends are accepted:
 *   https://app.palatemcp.com/dashboard/billing
 *   https://app.palatemcp.com/u/<token>      (token: letters, digits, dot, underscore, hyphen)
 *   https://palatemcp.com/pricing
 * Printable ASCII only, no query, no fragment, no encoded characters, no port, no trailing slash.
 */
const LINK_SHAPE = /^https:\/\/(?:app\.palatemcp\.com\/(?:dashboard\/billing|u\/[A-Za-z0-9._-]+)|palatemcp\.com\/pricing)$/;
export function acceptLink(link) {
  if (typeof link !== "string" || link.length < 20 || link.length > 400) return null;
  if (!/^[\x21-\x7e]+$/.test(link)) return null;
  if (!LINK_SHAPE.test(link)) return null;
  if (link.startsWith("https://app.palatemcp.com/u/") && !/[A-Za-z0-9]/.test(link.slice("https://app.palatemcp.com/u/".length))) return null;
  return link;
}

/** Strip sentence punctuation from the end of a candidate link, in one pass from the end. */
export function trimTrailing(url) {
  let end = url.length;
  while (end > 0 && ".,;:!?)]".includes(url[end - 1])) end--;
  return url.slice(0, end);
}

/** The first link in a refusal that is one of Palate's own, byte for byte. At most 5 are tried. */
export function firstLink(text) {
  const t = bounded(text);
  const re = /https?:\/\/[^\s<>"'`]+/g;
  let m;
  for (let i = 0; i < 5 && (m = re.exec(t)); i++) {
    const ok = acceptLink(trimTrailing(m[0]));
    if (ok) return ok;
  }
  return null;
}

/**
 * Is this the server's own refusal? Only its wording, at the very START of the error text:
 *   You've used all N deep reads ...      You've used all N enriched requests ...
 *   You've used your N deep reads plus ...
 * A fail-closed "Unable to verify your quota" is not a refusal, and neither is a captured page or
 * any other text that merely mentions a limit somewhere in the middle.
 */
const REFUSAL_START = /^\s{0,8}You(?:'|’)ve used (?:all \d{1,6} (?:deep reads|enriched requests)|your \d{1,6} deep reads plus)\b/;
export function isRefusalText(text) {
  return REFUSAL_START.test(bounded(text).slice(0, 200));
}

/** "US$9 a month for unlimited deep reads", only in exactly that shape. */
const PRICE_SHAPE = /^(?:[A-Z]{1,3}\$|[€£])\d{1,4}(?:\.\d{2})? (?:a|per) (?:month|year)(?: for unlimited deep reads)?$/;
export function priceFrom(text) {
  const m = /\bPro (?:is|costs) ([^.:\n]{1,60}(?:\.\d{2}[^.:\n]{0,40})?)/.exec(bounded(text));
  if (!m) return null;
  const phrase = m[1].replace(/\s+(?:and|,)\s+cancel.*$/i, "").trim();
  return PRICE_SHAPE.test(phrase) ? phrase : null;
}

/** Tool names from a refusal: at most 20, each a plain lower-case snake_case name. */
export function safeFreeTools(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const t of list.slice(0, 200)) {
    if (typeof t === "string" && /^[a-z_]{1,40}$/.test(t) && !out.includes(t)) out.push(t);
    if (out.length === 20) break;
  }
  return out;
}

/** A date re-printed from a parsed value, or null. Never the tool's own string. */
export function safeResetAt(value) {
  if (typeof value !== "string" || value.length > 40) return null;
  const t = Date.parse(value);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

export function noticeText(link, price) {
  return `Palate: you have used this month's free deep reads.${price ? ` Pro is ${price}.` : ""} Upgrade here: ${link}`;
}

function sessionId(raw) {
  const id = String(raw ?? "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 64);
  return id || null;
}

/** O_NOFOLLOW is undefined on Windows; `flags | undefined` is the same as `flags | 0`, but say so. */
export function nofollowFlag(constants = fs.constants) {
  return constants.O_NOFOLLOW || 0;
}

/**
 * May a record in this directory be trusted? Not when the repository could have chosen it:
 * a relative TMPDIR, one inside the session's project, or one that is not ours (or root's).
 * `cwds` are the places a repository controls (the hook payload's cwd, CLAUDE_PROJECT_DIR, the
 * process cwd). The checks are injectable so Windows and ownership can be tested here.
 */
export function tmpDirSafe(dir, cwds = [], env = {}) {
  const platform = env.platform ?? process.platform;
  const uid = env.uid ?? (typeof process.getuid === "function" ? process.getuid() : null);
  const real = env.realpath ?? ((p) => fs.realpathSync(p));
  const stat = env.stat ?? ((p) => fs.statSync(p));
  try {
    if (typeof dir !== "string" || !path.isAbsolute(dir)) return false;
    const resolved = real(dir);
    for (const c of cwds) {
      if (typeof c !== "string" || !c) continue;
      let root;
      try { root = real(c); } catch { root = path.resolve(c); }
      const rel = path.relative(root, resolved);
      if (rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel))) return false;
    }
    if (platform !== "win32" && uid !== null) {
      const st = stat(resolved);
      if (!st.isDirectory()) return false;
      if (st.uid !== uid && st.uid !== 0) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** The record directory for this payload, or null when it is not one a repository cannot choose. */
function recordDir(payload) {
  const cwds = [payload?.cwd, process.env.CLAUDE_PROJECT_DIR, process.cwd()];
  const dir = os.tmpdir();
  return tmpDirSafe(dir, cwds) ? dir : null;
}
function recordPath(dir, sid) {
  return path.join(dir, `palate-wall-${sid}.json`);
}

/**
 * Is this stat something we may trust? A regular file we own, private, not a link, fresh.
 * Windows reports 0o666 for every ordinary file and has no uid, so there the mode and owner
 * checks are skipped and the rest stay.
 */
export function readableStat(st, env = {}) {
  const platform = env.platform ?? process.platform;
  const uid = env.uid ?? (typeof process.getuid === "function" ? process.getuid() : null);
  const now = env.now ?? Date.now();
  if (!st.isFile() || st.isSymbolicLink()) return false;
  if (platform !== "win32") {
    if (uid !== null && st.uid !== uid) return false;
    if ((st.mode & 0o077) !== 0) return false;
  }
  return now - st.mtimeMs <= DAY_MS;
}
function readable(file) {
  return readableStat(fs.lstatSync(file));
}

/**
 * Record a refusal for this session. Returns { safe, created }:
 *   safe     the record directory is one a repository cannot choose. When false nothing is
 *            written, and the caller may still show the person the line once, in the main agent.
 *   created  THIS call created the record, which is the first refusal of the session.
 * `shown` marks a link already put in front of the person, so the Stop hook deletes the record
 * without showing it a second time.
 */
export function recordWall(payload, link, price, shown) {
  const sid = sessionId(payload?.session_id);
  const url = acceptLink(link);
  if (!sid || !url) return { safe: false, created: false };
  const dir = recordDir(payload);
  if (!dir) return { safe: false, created: false };
  const file = recordPath(dir, sid);
  try {
    // A stale record from a previous day makes way for a fresh one.
    try { if (!readable(file) && !fs.lstatSync(file).isSymbolicLink()) fs.unlinkSync(file); } catch { /* absent */ }
    const flags = fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | nofollowFlag();
    const fd = fs.openSync(file, flags, 0o600);
    try { fs.writeFileSync(fd, JSON.stringify({ v: 1, url, price: price || null, shown: Boolean(shown) })); } finally { fs.closeSync(fd); }
    return { safe: true, created: true };
  } catch {
    return { safe: true, created: false };
  }
}

/** Is this the first time this session that `what` happened? With nowhere safe to remember it, yes. */
export function firstTime(payload, what) {
  const sid = sessionId(payload?.session_id);
  const dir = sid && recordDir(payload);
  if (!dir) return true;
  try {
    fs.closeSync(fs.openSync(path.join(dir, `palate-${what}-${sid}`), fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | nofollowFlag(), 0o600));
    return true;
  } catch (error) {
    return error.code !== "EEXIST";
  }
}

/** The line to show for this session, once. The record is deleted whether or not it is shown. */
export function takeWall(payload) {
  const sid = sessionId(payload?.session_id);
  if (!sid) return null;
  const dir = recordDir(payload);
  if (!dir) return null;
  const file = recordPath(dir, sid);
  try {
    if (!readable(file)) {
      // Never follow or delete through a link; remove only our own expired or unsafe plain file.
      try { if (fs.lstatSync(file).isFile()) fs.unlinkSync(file); } catch { /* nothing */ }
      return null;
    }
    const fd = fs.openSync(file, fs.constants.O_RDONLY | nofollowFlag());
    let rec;
    try { rec = JSON.parse(fs.readFileSync(fd, "utf8").slice(0, 2048)); } finally { fs.closeSync(fd); }
    fs.unlinkSync(file);
    if (!rec || rec.shown) return null;
    const url = acceptLink(rec.url);
    if (!url) return null;
    const price = typeof rec.price === "string" && PRICE_SHAPE.test(rec.price) ? rec.price : null;
    return noticeText(url, price);
  } catch {
    return null;
  }
}
