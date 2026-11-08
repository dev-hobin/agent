import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";

import { repositoryRoot } from "../scripts/check-agent-plugins.mjs";
import { tempRoot } from "./temp-root.mjs";

const temp = tempRoot(import.meta.url);
const exec = promisify(execFile);
const plugins = {
	feature: ["scenarios-stop-hook.mjs", "developing-features"],
	learning: ["output-contract-hook.mjs", "opensource-reading"],
	review: ["report-hook.mjs", "reviewing-code"],
	stances: ["stances-hook.mjs", "applying-stances"],
};
let serial = 0;
function fixture(host, names = Object.keys(plugins)) {
	const start = temp.dir("session with spaces");
	const id = `lifecycle-${process.pid}-${serial++}`;
	const marker = join(start, ".agent-session-control/sessions", `${id}.pause`);
	const root = (name) => join(repositoryRoot, host, "plugins", `hobin-${name}`);
	const registry = (name) => join(start, `.hobin-${name}/sessions`, `${id}.jsonl`);
	const env = (name, session = id) => ({ ...process.env,
		CLAUDE_PLUGIN_ROOT: "", PLUGIN_ROOT: "", CLAUDE_SKILL_DIR: "",
		CLAUDE_PLUGIN_DATA: join(start, "data", name), PLUGIN_DATA: join(start, "data", name),
		CODEX_SESSION_ID: host === "codex" ? session : "", CLAUDE_CODE_SESSION_ID: host === "claude" ? session : "",
	});
	const args = (name) => [join(root(name), "scripts", plugins[name][0]), host];
	const options = (name, event, extra = {}) => ({ cwd: start, env: env(name), encoding: "utf8",
		input: JSON.stringify({ session_id: id, cwd: start, hook_event_name: event, ...extra }),
	});
	const run = (name, event, extra) => spawnSync(process.execPath, args(name), options(name, event, extra));
	for (const name of names) {
		const result = run(name, "SessionStart", { source: "startup" });
		assert.equal(result.status, 0, result.stderr);
		writeFileSync(registry(name), `${JSON.stringify({ file: join(start, `missing-${name}.json`) })}\n`);
	}
	const helper = (name) => join(root(name), host === "claude" && name === "learning" ? "scripts" : `skills/${plugins[name][1]}/scripts`, "pause-session.mjs");
	const command = (name, extra = [], overrides = {}) => spawnSync(process.execPath, [helper(name), host, ...extra], { cwd: start, encoding: "utf8", env: { ...env(name), ...overrides } });
	const parallelStop = () => Promise.all(names.map((name) => new Promise((resolve, reject) => {
		const child = execFile(process.execPath, args(name), { cwd: start, encoding: "utf8", env: env(name) }, (error, stdout, stderr) => error ? reject(error) : resolve({ name, stdout, stderr }));
		child.stdin.end(options(name, "Stop").input);
	})));
	return { host, names, id, start, root, marker, registry, run, helper, command, parallelStop };
}

for (const host of ["claude", "codex"]) {
	test(`composition ${host}: concurrent paused validators yield silently and preserve all unfinished records`, async () => {
		const f = fixture(host);
		const originals = f.names.map((n) => readFileSync(f.registry(n), "utf8"));
		assert.equal(f.command("feature").status, 0);
		for (let pass = 0; pass < 2; pass++) for (const result of await f.parallelStop()) {
			assert.equal(result.stdout, "", result.name);
			assert.equal(result.stderr, "", result.name);
		}
		assert.deepEqual(f.names.map((n) => readFileSync(f.registry(n), "utf8")), originals);
		assert.ok(existsSync(f.marker));
	});

	test(`prompt ${host}: questions, waiting requests and host continuations do not resume validation`, () => {
		const f = fixture(host);
		assert.equal(f.command("feature").status, 0);
		for (const prompt of ["상태만 알려줘", "아직 기다려", "", "Fix the registered result before finishing."]) {
			for (const name of f.names) {
				assert.equal(f.run(name, "UserPromptSubmit", { prompt }).status, 0);
				assert.equal(f.run(name, "Stop").status, 0);
			}
			assert.ok(existsSync(f.marker));
		}
	});

	test(`resume ${host}: explicit resume restores every plugin's unfinished-record gate`, () => {
		const f = fixture(host);
		assert.equal(f.command("feature").status, 0);
		assert.equal(f.command("review", ["--resume"]).status, 0);
		assert.equal(existsSync(f.marker), false);
		for (const name of f.names) assert.equal(f.run(name, "Stop").status, 2, name);
	});

	test(`invalid ${host}: absent sessions, unknown options and extra arguments leave the pause intact`, () => {
		const f = fixture(host);
		assert.equal(f.command("feature").status, 0);
		const before = readFileSync(f.marker, "utf8");
		for (const args of [["--unknown"], ["--resume", "extra"]]) assert.equal(f.command("feature", args).status, 2);
		assert.equal(f.command("feature", ["--resume"], { CODEX_SESSION_ID: "", CLAUDE_CODE_SESSION_ID: "" }).status, 2);
		assert.equal(readFileSync(f.marker, "utf8"), before);
	});

	test(`isolation ${host}: every plugin can operate alone; a different session remains active`, () => {
		for (const name of Object.keys(plugins)) {
			const f = fixture(host, [name]);
			assert.equal(f.command(name).status, 0, name);
			assert.equal(f.run(name, "Stop").status, 0, name);
			const other = `${f.id}-other`;
			assert.equal(f.run(name, "SessionStart", { source: "startup", session_id: other }).status, 0);
			const path = join(f.start, `.hobin-${name}/sessions`, `${other}.jsonl`);
			writeFileSync(path, `${JSON.stringify({ file: join(f.start, "other-missing.json") })}\n`);
			assert.equal(f.run(name, "Stop", { session_id: other }).status, 2, name);
		}
	});

	test(`lifecycle ${host}: interruption, SessionEnd and resume retain records without modifying packaged code`, () => {
		const f = fixture(host);
		const packaged = f.names.flatMap((name) => [f.helper(name), join(f.root(name), "scripts", plugins[name][0])]);
		const hashes = () => packaged.map((p) => createHash("sha256").update(readFileSync(p)).digest("hex"));
		const before = hashes();
		const event = host === "codex" ? "Interrupt" : "StopFailure";
		for (const name of f.names) {
			assert.equal(f.run(name, event).status, 0);
			assert.equal(f.run(name, "Stop").status, 0);
			assert.equal(f.run(name, "SessionEnd").status, 0);
			assert.ok(existsSync(f.registry(name)));
		}
		assert.equal(f.command("stances", ["--resume"]).status, 0);
		for (const name of f.names) {
			for (let i = 0; i < 3; i++) assert.equal(f.run(name, "Stop", { stop_hook_active: i > 0 }).status, 2);
			assert.equal(f.run(name, "Stop", { stop_hook_active: true }).status, 0);
		}
		assert.deepEqual(hashes(), before);
	});

	test(`packaging ${host}: documented helpers run with hook-only shell variables absent`, async () => {
		const f = fixture(host);
		for (const name of f.names) {
			const skillDir = join(f.root(name), "skills", plugins[name][1]);
			const text = readFileSync(join(skillDir, "SKILL.md"), "utf8").split("## Pause and resume")[1];
			const command = text.match(/`(node [^`]*pause-session\.mjs[^`]*)`/)?.[1];
			assert.ok(command, name);
			// These are documented host substitutions, not variables inherited by the Bash tool.
			const resolved = command.replaceAll("${CLAUDE_PLUGIN_ROOT}", f.root(name)).replaceAll("<this skill's directory>", `"${skillDir}"`);
			const env = { ...process.env, CODEX_SESSION_ID: host === "codex" ? f.id : "", CLAUDE_CODE_SESSION_ID: host === "claude" ? f.id : "" };
			delete env.PLUGIN_ROOT; delete env.CLAUDE_PLUGIN_ROOT; delete env.CLAUDE_SKILL_DIR;
			await exec("sh", ["-c", resolved], { cwd: f.start, env });
			assert.ok(existsSync(f.marker));
			await exec("sh", ["-c", `${resolved} --resume`], { cwd: f.start, env });
			assert.equal(existsSync(f.marker), false);
		}
	});
}
