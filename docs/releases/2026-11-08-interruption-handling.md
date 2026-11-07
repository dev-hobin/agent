# Interruption handling (2026-11-08)

| Plugin | Previous | Current |
|---|---:|---:|
| `hobin-feature` | 0.6.0 | 0.6.1 |
| `hobin-learning` | 0.7.0 | 0.7.1 |
| `hobin-review` | 0.7.0 | 0.7.1 |
| `hobin-stances` | 0.7.0 | 0.7.1 |

The Claude Code and Codex implementations now distinguish an explicit pause from a completed session. A user-requested pause keeps the session registry and unfinished records for resumption. A later user prompt resumes the session. SessionEnd preserves unfinished work after an unexpected interruption; a successful Stop marks completion and permits cleanup. Stop hooks skip completion checks while paused, and the feature hook no longer treats reading its skill as proof that feature work started.

Use the installed `pause-session.mjs <claude|codex>` script from the session's starting directory when honoring an explicit pause request. The session's pause marker is local and ignored by Git.

The acceptance scenarios are in `docs/plans/acceptance-scenarios-interruption.json`. Structural and installation checks are run before release; host model evaluations are not part of this patch release.
