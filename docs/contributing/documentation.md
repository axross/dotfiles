---
type: Convention
title: Placing a documentation change
description: Which document owns a new or changed claim about this repository, and how the docs are checked.
---

# Placing a documentation change

The documentation is read in the checkout only; no separate manual is
published. `docs/` is an [OKF v0.3](https://github.com/open-knowledge-format/open-knowledge-format/blob/527e81aff55992be21507e97004286789126f88c/SPEC.md)
bundle maintained with the project's `living-project-documentation` skill.

## Choose the owner

Put a claim where the person who needs it would look:

- **`README.md`** introduces the repository and links into `docs/`. It holds only the first commands of a setup and no rule that `docs/` also states.
- **`AGENTS.md`** holds obligations for agents on any host: what an agent must or must not do in this repository, and the checks it runs. When a rule needs an explanation or a procedure, `AGENTS.md` links to the page in `docs/` that owns it.
- **`CLAUDE.md`** imports `AGENTS.md` and holds only what differs for Claude Code, such as how its tools start a subagent.
- **`docs/`** owns how the repository and its tools behave, the procedures for operating them, and the reasons for its design.

Within `docs/`:

- Setting up a machine and the profile layout are owned by the root pages.
- What each installer runs, and how each package plugin behaves, is owned by [Installation](../installation/index.md). A rule shared by all plugins goes in [Package plugin design](../installation/plugin-design.md); a rule that holds for one plugin goes on that plugin's page.
- Which skills exist, where they are recorded and how they are changed is owned by [Agent skills](../agent-skills/index.md). How the skills plugin restores the global set is owned by the [skills plugin](../installation/skills.md) page.

Keep a decision's reason beside the decision. A claim that was observed
with a specific tool version names that version.

## Check the docs

From the repository root, prepare the skill's checks in the scratch location
of your choice, then run the whole-root check:

```sh
skill_dir="$PWD/.agents/skills/living-project-documentation"
check_rc=2
validator_tmp=$(mktemp -d "${TMPDIR:-/tmp}/living-project-documentation.XXXXXXXX") &&
  validator_tmp=$(cd "$validator_tmp" && pwd -P) &&
  cp -R "$skill_dir/scripts" "$validator_tmp/" &&
  npm ci --prefix "$validator_tmp/scripts" --ignore-scripts &&
  python3 -m venv "$validator_tmp/venv" &&
  "$validator_tmp/venv/bin/pip" install PyYAML==6.0.3 &&
  curl -fsSL https://raw.githubusercontent.com/open-knowledge-format/open-knowledge-format/527e81aff55992be21507e97004286789126f88c/skills/okf-generate/scripts/validate.py -o "$validator_tmp/venv/validate-okf-v0.3.py" &&
  { PATH="$validator_tmp/venv/bin:$PATH" node "$validator_tmp/scripts/check-docs.mjs" --validator "$validator_tmp/venv/validate-okf-v0.3.py" --source-root . docs; check_rc=$?; }
[ -n "$validator_tmp" ] && rm -rf "$validator_tmp"
(exit "$check_rc")
```

The block works in bash and zsh, also when run again in the same shell, and
ends with the check's own exit status: 0 when it passes, 1 for findings to
fix, and 2 when the check could not run. A failed setup step also ends with 2.

The scratch path is resolved with `pwd -P` before `npm ci` sees it. On macOS
both `$TMPDIR` and `/tmp` sit behind a symlink (`/var` and `/tmp` point into
`/private`), and npm 11 rejects a `--prefix` that passes through one with
`Missing: scripts@ from lock file`. `npm ci` is run with `--prefix` from the
repository rather than from inside the scratch directory, because a mise shim
outside `$HOME` has no version to run.
