import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { findFiles, SCENARIO_RECORD } from "../core/developing-features/scripts/records.mjs";
import { tempRoot } from "./temp-root.mjs";

const temp = tempRoot(import.meta.url);
const git = (dir, ...args) => execFileSync("git", args, { cwd: dir, stdio: "pipe" });
const put = (dir, name) => writeFileSync(join(dir, name), "{}");

test("Git discovery includes tracked ignored records and untracked current records, skipping ignored copies and links", () => {
	const dir = temp.dir("records-git");
	git(dir, "init", "-q");
	mkdirSync(join(dir, "archive"));
	mkdirSync(join(dir, "plans"));
	put(dir, "archive/acceptance-scenarios-tracked.json");
	git(dir, "add", "archive/acceptance-scenarios-tracked.json");
	writeFileSync(join(dir, ".gitignore"), "archive/\n");
	put(dir, "archive/acceptance-scenarios-ignored.json");
	put(dir, "plans/acceptance-scenarios-current.json");
	symlinkSync(join(dir, "plans/acceptance-scenarios-current.json"), join(dir, "acceptance-scenarios-link.json"));
	assert.deepEqual(findFiles(SCENARIO_RECORD, dir), [
		join(dir, "archive/acceptance-scenarios-tracked.json"),
		join(dir, "plans/acceptance-scenarios-current.json"),
	]);
	assert.deepEqual(findFiles(SCENARIO_RECORD, join(dir, "plans")), [join(dir, "plans/acceptance-scenarios-current.json")]);
});

test("non-Git discovery retains dot plans and skips broken or cyclic links and dependencies", () => {
	const dir = temp.dir("records-no-git");
	mkdirSync(join(dir, ".plans"));
	mkdirSync(join(dir, "node_modules"));
	put(dir, ".plans/acceptance-scenarios.json");
	put(dir, "node_modules/acceptance-scenarios.json");
	symlinkSync(dir, join(dir, "cycle"));
	symlinkSync(join(dir, "missing"), join(dir, "acceptance-scenarios-broken.json"));
	assert.deepEqual(findFiles(SCENARIO_RECORD, dir), [join(dir, ".plans/acceptance-scenarios.json")]);
});
