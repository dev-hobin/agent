#!/usr/bin/env node
// Record an explicit user-requested pause in the current agent session.
import { dirname } from "node:path";
import { hookSession, registryFor } from "./session-registry.mjs";

const host = process.argv[2];
const id = host === "codex" ? process.env.CODEX_SESSION_ID : host === "claude" ? process.env.CLAUDE_CODE_SESSION_ID : undefined;
if (!id) {
  console.error("Usage: node pause-session.mjs <codex|claude> (inside an agent session)");
  process.exitCode = 2;
} else {
  const names = [".hobin-feature", ".hobin-learning", ".hobin-review", ".hobin-stances"];
  const found = names.map((name) => ({ name, path: registryFor({ name, sessionId: id }) })).find((item) => item.path);
  if (!found) {
    console.error("No hobin session registry found above the current directory; pause was not recorded.");
    process.exitCode = 2;
  } else {
    const startDir = dirname(dirname(dirname(found.path)));
    hookSession({ session_id: id, cwd: startDir }, { name: found.name, host }).pause();
    console.log(`Paused session ${id} at ${startDir}. Incomplete records remain registered.`);
  }
}
