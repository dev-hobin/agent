# Install the plugins

The repository is one marketplace named `hobin` for both hosts. Register the checkout
once, then install the plugins you use. Each host installs its own implementation:
Claude Code from `claude/plugins/`, Codex from `codex/plugins/`.

## Claude Code

```sh
claude plugin marketplace add /absolute/path/to/agent --scope user
claude plugin install hobin-review@hobin --scope user
claude plugin list --json
```

`user` scope applies across your projects; `project` and `local` scopes are Claude Code
options. Start a new session or run `/reload-plugins`. Skills are namespaced by plugin:

```text
/hobin-review:reviewing-code review this branch against main
/hobin-feature:developing-features add CSV export to the orders page
```

Claude also picks a skill on its own when a request fits its description; each
model-selectable capability's `triggers.yaml` fixes which requests should and should not
start it. During development, `claude --plugin-dir claude/plugins/<plugin>` loads one plugin
for a single session.

## Codex

```sh
codex plugin marketplace add /absolute/path/to/agent
codex plugin add hobin-review@hobin
codex plugin list --json
```

Start a new session and mention a skill with `$`, for example
`$hobin-review:reviewing-code review this branch against main`. Codex also picks a skill
on its own when a request fits its description.

The plugins bundle hooks that check results which must always hold (review reports,
learning results, the stances block, the acceptance-scenario record). Codex runs plugin
hooks only after you trust them: open `/hooks` in a session, review the hobin hooks, and
trust them, and do it again after each plugin update (an update needs a new trust). Until then
there is no session registry: the scripts that start or check a result (`scenarios.mjs`,
`check-report.mjs`, `stances.mjs check`, `output-contract.mjs`) stop and say the hooks are not
active, and their message names the flag that proceeds without a gate (refused while the
hooks are active). Once trusted, each
plugin's hooks create the registry (`.hobin-<plugin>/`, ignored by git) in the directory the
session started in, and Stop checks exactly the files the scripts and edit tools registered
there; run the scripts from that directory or below it.

## Model-free installation check

```sh
pnpm check:install -- claude
pnpm check:install -- codex
```

The probe creates a temporary HOME and configuration without credentials, installs every
catalog plugin plus a peer plugin with a same-named skill from two work directories,
checks the native inventories, and compares the entire installed package, including hooks and helpers, with staged distributable Git files. Ignored local eval output is excluded. It
sends no model request.

### Evidence recorded on 2026-10-30

| Host | Result |
| --- | --- |
| Claude Code 2.1.314 | All five plugins installed at user scope from both work directories; skill inventories match; installed files match the source |
| Codex CLI 0.165.0 | All five plugins installed; qualified names such as `hobin-review:reviewing-code` listed; a peer `reviewing-code` coexists under another plugin ID |

These are installation observations, not evidence of model behavior; that comes from
each implementation's eval suite.

## Session-control release cohort (0.8.0)

Update `hobin-feature`, `hobin-review`, `hobin-stances`, and `hobin-learning` together
to 0.8.0 through the host's plugin manager. Confirm all four installed versions, then
review and trust the updated hooks in Codex. `hobin-skill-eval` remains 0.3.0. Do not edit
installed caches or copy trust hashes to bypass review.

Earlier versions automatically clear the shared pause marker on prompt arrival. Mixing
them with 0.8.0 does not provide the new explicit-resume policy. When the agent pauses,
our validators yield silently and preserve records. Status questions keep them paused;
explicit work resumption uses the packaged pause helper with `--resume`. Other plugins
and host execution remain outside our validators' control. See the
[official-source audit](research/2026-11-08-session-lifecycle.md).
