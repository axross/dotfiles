---
type: "Procedure"
title: "Skill checks"
description: "Check global and project skill inventories, links and generated lockfiles."
---

# Skill checks

Contributors use this guide to check global and project skill inventories, links and
generated lockfiles.
Select only the applicable operations below; other platform and configuration checks
are selected separately through [verification selection](./verification-commands.md#choose-checks-for-the-changed-surface).

## Skill sets and lockfiles

Before any action in this section, MUST follow [Shared verification prerequisites](./verification-commands.md#shared-verification-prerequisites)
and [select the union of applicable checks](./verification-commands.md#choose-checks-for-the-changed-surface).
For generated global lockfile checks, MUST first complete [scratch setup and apply checks](./verification-commands.md#render-a-machine-in-a-scratch-home)
for the selected machine. Project-only inventory checks need no render.

Check skill-set overlap with the selected generated global lockfile and the
project lockfile, `skills-lock.json`. Nine skills are in both sets by design;
see [Skill sets](../ai-agents/skill-sets.md). Inspect installed global skills
only after explicit CLI installation. Verify `SKILL.md` and Claude's links or
junctions, honoring `CLAUDE_CONFIG_DIR` and the actual CLI lockfile path. Check
project links for breakage on POSIX:

```sh
find .claude/skills .agents -type l ! -exec test -e {} \; -print
```

No output means every link resolves. The project set's three inventories must
also agree: the keys of `skills-lock.json`, the directories in `.agents/skills`
and the links in `.claude/skills`. In bash or zsh (the block uses process
substitution, which POSIX `sh` lacks), compare the three name lists:

```bash
lock=$(jq -r '.skills | keys[]' skills-lock.json | LC_ALL=C sort)
bodies=$(find .agents/skills -mindepth 1 -maxdepth 1 -type d -exec basename {} \; | LC_ALL=C sort)
links=$(find .claude/skills -mindepth 1 -maxdepth 1 -type l -exec basename {} \; | LC_ALL=C sort)
if [ "$lock" = "$bodies" ] && [ "$lock" = "$links" ]; then
  echo "skill sets match"
else
  echo "skill sets differ"
  diff <(printf '%s\n' "$lock") <(printf '%s\n' "$bodies")
  diff <(printf '%s\n' "$lock") <(printf '%s\n' "$links")
fi
```

`skill sets match` is the passing result; otherwise each `diff` shows the names
that one list lacks, with `<` for the lockfile. Global skill bodies are never committed;
see [Global skill bodies stay out of the repository](../../governance/skill-exceptions/global-skill-bodies.md#global-skill-bodies-stay-out-of-the-repository).

Back to [Testing](./index.md).
