#!/usr/bin/env node
// Pause or explicitly resume this session's result validation, without controlling the host loop.
import { dirname } from "node:path";
import { hookSession, registryFor } from "./session-registry.mjs";

const host = process.argv[2];
const resume = process.argv[3] === "--resume";
const id = host === "codex" ? process.env.CODEX_SESSION_ID : host === "claude" ? process.env.CLAUDE_CODE_SESSION_ID : undefined;
if (!id || process.argv.length > 4 || (process.argv[3] !== undefined && !resume)) {
  console.error("Usage: node pause-session.mjs <codex|claude> [--resume] (inside an agent session)");
  process.exitCode = 2;
} else {
  const names = [".hobin-feature", ".hobin-learning", ".hobin-review", ".hobin-stances"];
  const found = names.map((name) => ({ name, path: registryFor({ name, sessionId: id }) })).find((item) => item.path);
  if (!found) {
    console.error("No hobin session registry found above the current directory; session validation state was not changed.");
    process.exitCode = 2;
  } else {
    const startDir = dirname(dirname(dirname(found.path)));
    const session = hookSession({ session_id: id, cwd: startDir }, { name: found.name, host });
    if (resume) session.resume();
    else session.pause();
    console.log(`${resume ? "Resumed validation for" : "Paused validation for"} session ${id} at ${startDir}. Incomplete records remain registered.`);
  }
}
