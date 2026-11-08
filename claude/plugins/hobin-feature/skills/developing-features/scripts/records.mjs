// Finds record files (acceptance-scenarios*.json, control-decisions*.json) under a directory.
// Shared by scenarios.mjs, compile-control-model.mjs, and the plugin hooks so every caller sees
// the same set. Symbolic links are not followed: a link to an ancestor would never end (ELOOP)
// and a dangling one cannot be read (ENOENT). An entry that cannot be read is skipped, so one
// unreadable directory never hides the records elsewhere. Dot directories are searched (records
// often live in planning folders such as .plans/); node_modules and .git* are not.
import { existsSync, lstatSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export const SCENARIO_RECORD = /^acceptance-scenarios.*\.json$/;
export const CONTROL_RECORD = /^control-decisions.*\.json$/;
export const RECORD = /^(acceptance-scenarios|control-decisions).*\.json$/;

const skipped = (name) => name === "node_modules" || name.startsWith(".git");

// Paths (joined onto `dir`) of the regular files under `dir` whose name matches `pattern`.
export function findFiles(pattern, dir = ".") {
	const root = resolve(dir);
	// Automatic project checks must not rediscover ignored builds or sealed copies.
	// Explicit CLI record paths bypass discovery and remain fully checkable.
	const git = spawnSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--"], { cwd: root, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
	if (git.status === 0) return [...new Set(git.stdout.split("\0").filter(Boolean))].sort().filter((name) => {
		const parts = name.split("/");
		if (parts.some(skipped) || !pattern.test(parts.at(-1))) return false;
		const local = relative(root, resolve(root, name));
		if (isAbsolute(local) || local === ".." || local.startsWith(".." + sep)) return false;
		try {
			let path = root;
			for (let i = 0; i < parts.length; i++) {
				path = join(path, parts[i]);
				const info = lstatSync(path);
				if (i === parts.length - 1) return info.isFile();
				if (!info.isDirectory()) return false;
			}
		} catch { return false; }
		return false;
	}).map((name) => join(dir, name));
	return walk(pattern, dir);
}

// Non-Git discovery retains the packaged scanner's behavior without spawning
// Git once per descendant directory.
function walk(pattern, dir) {
	let entries;
	try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return []; }
	return entries.flatMap((entry) => {
		if (skipped(entry.name) || entry.isSymbolicLink()) return [];
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return walk(pattern, path);
		if (!pattern.test(entry.name)) return [];
		if (entry.isFile()) return [path];
		// Some file systems report no type; ask once, without following a link.
		try { return lstatSync(path).isFile() ? [path] : []; } catch { return []; }
	});
}

// The nearest ancestor of `dir` (itself included) that holds .git, or undefined. A record is
// checked against its repository: evidence paths such as src/lookup.js:10 resolve there.
export function gitRoot(dir) {
	for (let d = resolve(dir); ; d = dirname(d)) {
		if (existsSync(join(d, ".git"))) return d;
		if (d === dirname(d)) return undefined;
	}
}
