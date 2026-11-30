#!/usr/bin/env node
/**
 * hooks/palate-wall-stop.mjs - the Stop hook that shows a recorded upgrade link to the person.
 *
 * Its own entry, not a branch of palate-stop.mjs, so that it runs whatever the build gates decide:
 * in a project that is not a Palate build, and when the other Stop hook blocks or exits early.
 * It reads no project files and writes nothing but the removal of its own session record.
 */
import fs from "node:fs";
import { takeWall } from "./wall-notice.mjs";

try {
  const raw = fs.readFileSync(0, "utf8");
  const p = raw.trim() ? JSON.parse(raw) : null;
  const line = p ? takeWall(p.session_id) : null;
  if (line) process.stdout.write(JSON.stringify({ systemMessage: line }) + "\n");
} catch { /* never wedge a stop */ }
process.exit(0);
