---
type: Specification
title: Machine profiles
description: Which files differ per machine, where ./install links them, and how the installer rejects a misconfigured profile.
---

# Machine profiles

Each machine runs one **profile**, named by the untracked marker file
`~/.dotfiles-profile`. A profile is a directory at the repository root that
holds the files that differ per machine. `axmb` is the private machine and
`pbmb` the work machine.

## Files in a profile

| Path in `<profile>/`      | Installed to                                   | Holds                                                                                                     |
| ------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `agents/AGENTS.md`        | `~/.agents/AGENTS.md` and `~/.codex/AGENTS.md` | The host-neutral agent agreement for that machine.                                                       |
| `claude/CLAUDE.md`        | `~/.claude/CLAUDE.md`                          | The Claude Code entry file. It imports `~/.agents/AGENTS.md`.                                             |
| `agents/.skill-lock.json` | `~/.agents/.skill-lock.json`                   | The machine's [global skill set](./agent-skills/skill-sets.md#global-skill-set), written by the skills CLI. |
| `gitconfig`               | `~/.gitconfig`                                 | The machine's whole Git configuration, including its identity and signing key.                            |

Every other tracked file is shared: it is linked on every machine, unless it
serves only this repository, such as `docs/`. A `<profile>/mise.local.toml`
may exist locally; `~/.gitignore_global` ignores it and nothing links it.

## How a profile is selected

Each profile has its own `- link:` block in `install.conf.yaml`. Every entry
in it carries the same condition:

```yaml
if: '[ "$(cat "$HOME/.dotfiles-profile" 2>/dev/null)" = axmb ]'
```

A failed `if:` makes dotbot skip the link silently. So `./install` checks the
profile itself before dotbot runs, and stops without linking anything when:

- `~/.dotfiles-profile` is missing, empty or contains anything other than letters, digits, `_` and `-`;
- `install.conf.yaml` has no block for the profile;
- any `path: <profile>/…` target in that block does not exist.

Git identity follows the profile, not the remote: every repository on a
machine uses that profile's identity and signing key. `git config --global`
writes into the profile's tracked `gitconfig` through the link.

## Adding a profile

1. Copy an existing profile directory to the new name.
2. Edit its files, at least the identity and signing key in `gitconfig`.
3. Copy an existing `- link:` block in `install.conf.yaml` and change the profile name in every `if:` and `path:`. Never repeat a link name inside one `link:` mapping, because YAML silently keeps only the last duplicate key.
4. On the new machine, write the name to `~/.dotfiles-profile` and [run the installer](./setting-up-a-machine.md#install).
