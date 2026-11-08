import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { repositoryRoot } from "../scripts/check-agent-plugins.mjs";
import { tempRoot } from "./temp-root.mjs";

const temp = tempRoot(import.meta.url);

const PLUGINS = {
	"hobin-feature": { script: "scenarios-stop-hook.mjs", registry: ".hobin-feature" },
	"hobin-learning": { script: "output-contract-hook.mjs", registry: ".hobin-learning" },
	"hobin-review": { script: "report-hook.mjs", registry: ".hobin-review" },
	"hobin-stances": { script: "stances-hook.mjs", registry: ".hobin-stances" },
};
let count = 0;
function fixture(host = "codex") {
	const start = temp.dir("hobin-interrupt");
	const data = join(start, "data");
	const id = `pause-${process.pid}-${count++}`;
	const env = { ...process.env, CLAUDE_PLUGIN_DATA: data, PLUGIN_DATA: data, CLAUDE_CODE_SESSION_ID: host === "claude" ? id : "", CODEX_SESSION_ID: host === "codex" ? id : "" };
	const root = (plugin) => join(repositoryRoot, host, "plugins", plugin);
	const registry = (plugin) => join(start, PLUGINS[plugin].registry, "sessions", `${id}.jsonl`);
	const run = (plugin, hook_event_name, extra = {}) => spawnSync("node", [join(root(plugin), "scripts", PLUGINS[plugin].script), host], {
		cwd: start, env, encoding: "utf8", input: JSON.stringify({ session_id: id, cwd: start, hook_event_name, ...extra }),
	});
	const startPlugin = (plugin) => {
		assert.equal(run(plugin, "SessionStart", { source: "startup" }).status, 0);
		const missing = join(start, `missing-${plugin}.json`);
		writeFileSync(registry(plugin), `${JSON.stringify({ file: missing, at: new Date().toISOString() })}\n`);
	};
	const pause = (...args) => spawnSync("node", [join(root("hobin-feature"), "skills/developing-features/scripts/pause-session.mjs"), host, ...args], { cwd: start, env, encoding: "utf8" });
	return { start, data, id, env, root, registry, run, startPlugin, pause };
}

test("P1 reading the Codex skill for planning creates no obligation", () => {
	const f = fixture();
	const skill = join(f.root("hobin-feature"), "skills/developing-features/SKILL.md");
	assert.equal(f.run("hobin-feature", "SessionStart", { source: "startup" }).status, 0);
	assert.equal(f.run("hobin-feature", "PostToolUse", { tool_name: "Bash", tool_input: { command: `cat ${skill}` } }).status, 0);
	assert.equal(f.run("hobin-feature", "Stop").status, 0);
	assert.equal(existsSync(join(f.data, "hobin-feature-sessions", `obligation-${f.id}`)), false);
});

test("P2 every plugin allows an explicit pause without completing its records", () => {
	const f = fixture();
	for (const plugin of Object.keys(PLUGINS)) f.startPlugin(plugin);
	for (const plugin of Object.keys(PLUGINS)) assert.equal(f.run(plugin, "Stop").status, 2, plugin);
	assert.equal(f.pause().status, 0);
	for (const plugin of Object.keys(PLUGINS)) {
		const result = f.run(plugin, "Stop");
		assert.equal(result.status, 0, plugin);
		assert.equal(result.stdout, "", plugin);
		assert.equal(existsSync(f.registry(plugin)), true, plugin);
	}
});

test("P3 a resumed prompt restores ordinary incomplete-record gates", () => {
	const f = fixture();
	for (const plugin of Object.keys(PLUGINS)) f.startPlugin(plugin);
	assert.equal(f.pause().status, 0);
	for (const plugin of Object.keys(PLUGINS)) assert.equal(f.run(plugin, "UserPromptSubmit", { prompt: "계속 진행" }).status, 0);
	assert.equal(f.pause("--resume").status, 0);
	for (const plugin of Object.keys(PLUGINS)) assert.equal(f.run(plugin, "Stop").status, 2, plugin);
});

test("P4 SessionEnd preserves unfinished registries and resume keeps the original start directory", () => {
	const f = fixture("claude");
	f.startPlugin("hobin-feature");
	assert.equal(f.pause().status, 0);
	assert.equal(f.run("hobin-feature", "SessionEnd", { reason: "other" }).status, 0);
	assert.equal(existsSync(f.registry("hobin-feature")), true);
	const moved = join(f.start, "moved");
	mkdirSync(moved);
	assert.equal(f.run("hobin-feature", "SessionStart", { source: "resume", cwd: moved }).status, 0);
	assert.equal(existsSync(join(moved, ".hobin-feature")), false);
	assert.equal(f.run("hobin-feature", "Stop").status, 0);
	assert.equal(f.run("hobin-feature", "UserPromptSubmit", { prompt: "continue" }).status, 0);
	assert.equal(f.pause("--resume").status, 0);
	assert.equal(f.run("hobin-feature", "Stop").status, 2);
});

test("P5 a completed session removes its registry on SessionEnd", () => {
	const f = fixture();
	assert.equal(f.run("hobin-feature", "SessionStart", { source: "startup" }).status, 0);
	assert.equal(f.run("hobin-feature", "Stop").status, 0);
	assert.equal(f.run("hobin-feature", "SessionEnd", { reason: "other" }).status, 0);
	assert.equal(existsSync(f.registry("hobin-feature")), false);
});

test("P6 Codex Interrupt records a pause without blocking or restarting", () => {
	const f = fixture();
	f.startPlugin("hobin-feature");
	const interrupted = f.run("hobin-feature", "Interrupt", { turn_id: "turn-1" });
	assert.equal(interrupted.status, 0);
	assert.equal(interrupted.stdout, "");
	assert.equal(f.run("hobin-feature", "Stop").stdout, "");
});

test("P7 a new turn gets a fresh validation-feedback limit", () => {
	const f = fixture();
	f.startPlugin("hobin-feature");
	assert.equal(f.run("hobin-feature", "Stop", { stop_hook_active: false }).status, 2);
	assert.equal(f.run("hobin-feature", "Stop", { stop_hook_active: true }).status, 2);
	assert.equal(f.run("hobin-feature", "Stop", { stop_hook_active: false }).status, 2);
	assert.equal(f.run("hobin-feature", "Stop", { stop_hook_active: true }).status, 2);
	assert.equal(f.run("hobin-feature", "Stop", { stop_hook_active: true }).status, 2);
	const limited = f.run("hobin-feature", "Stop", { stop_hook_active: true });
	assert.equal(limited.status, 0);
	assert.match(JSON.parse(limited.stdout).systemMessage, /still incomplete/);
});
