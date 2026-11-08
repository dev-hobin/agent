# Shared session validation 0.8.0 (2026-11-08)

| Plugin | Previous | Current |
| --- | --- | --- |
| hobin-feature | 0.6.2 | 0.8.0 |
| hobin-review | 0.7.1 | 0.8.0 |
| hobin-stances | 0.7.1 | 0.8.0 |
| hobin-learning | 0.7.1 | 0.8.0 |

Both Claude Code and Codex packages use these versions. hobin-skill-eval remains 0.3.0.

The [official-source audit](../research/2026-11-08-session-lifecycle.md) traces the Stop contract through both hosts' documentation, OpenAI's implementation and vendor-owned plugin catalogs. The problem was overlapping global-control responsibility and incomplete composition/installation verification, not the self-contained packaging of common source.

Paused result validators now yield silently rather than telling the host to terminate globally. Prompt arrival starts a new turn without resuming validation; explicit user-requested work resumption uses `pause-session.mjs <host> --resume`. Existing pause invocation and timestamp markers remain supported. Unfinished results and registries are preserved. Skill instructions use the documented host path substitution rather than assuming hook-only environment variables in model shell tools.

Upgrade all four plugins together: older installed versions still automatically clear the shared marker. This release does not override unrelated plugins that ask the host to continue. Review the updated Codex hooks after updating; content-based trust cannot be bypassed by matching version numbers.

Verification adds concurrent hook composition, standalone/subset operation, separate plugin data, prompt/explicit-resume boundaries, invalid helper inputs, session isolation, preservation and unchanged packaged code. Native installation now stages distributable Git files and compares the full installed package, including hooks and helpers, while excluding ignored eval output. The seven acceptance scenarios and the control-model comparison are in `docs/plans/*session-lifecycle.json`.

Independent verification found no must-fix items: 224 tests, Claude validation, and both model-free native installation probes passed. Live model behavior and trigger/benchmark evaluations were not run. No installed cache or trust settings are changed by this repository release.
