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

Before action, MUST follow the [verification entry](./verification-commands.md#choose-checks-for-the-changed-surface).
Project-only inventory checks need no render; generated global lockfile checks
use the selected machine's scratch render.

Check skill-set overlap with the selected generated global lockfile and the
project lockfile, `skills-lock.json`. For checkout-only checks, use the applicable
recorded global lockfiles under `config/.skill-locks/` without rendering.
Four skills are in both sets by design;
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
that one list lacks, with `<` for the lockfile. Bodies of CLI-managed global skills are never committed;
see [Global skill bodies stay out of the repository](../../governance/skill-exceptions/global-skill-bodies.md#global-skill-bodies-stay-out-of-the-repository).

The global skill directories in the chezmoi source track only the
[`pm` command](../../governance/skill-exceptions/global-skill-bodies.md#the-pm-command-is-owned-by-dotfiles).
After a change to their ignore rules, check in bash or zsh that Git still
ignores everything else there. The first command prints all four of its paths,
and the second prints only `pm is not ignored`. Leave out `-v`, which also
prints a path that a `!` rule makes trackable:

```bash
git check-ignore --no-index config/dot_agents/skills/other/SKILL.md config/dot_claude/skills/symlink_other \
  config/dot_agents/skills/pm/notes.md config/dot_agents/skills/pm/agents/other.yaml
git check-ignore --no-index config/dot_agents/skills/pm/SKILL.md config/dot_agents/skills/pm/agents/openai.yaml \
  config/dot_claude/skills/symlink_pm || echo 'pm is not ignored'
```

Back to [Testing](./index.md).
