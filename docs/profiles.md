---
type: Specification
title: Machine profiles
description: How config/ splits files into shared, macOS-only and per-machine directories, where ./install links them, and how the installer rejects a misconfigured profile.
---

# Machine profiles

Each machine runs one **profile**, named by the untracked marker file
`~/.dotfiles-profile`. A profile is a directory under `config/` that holds
the files that differ per machine. `axmb` is the private machine and
`pbmb` the work machine.

## Files in a profile

| Path in `config/<profile>/` | Installed to                                   | Holds                                                                                                     |
| --------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `agents/AGENTS.md`          | `~/.agents/AGENTS.md` and `~/.codex/AGENTS.md` | The host-neutral agent agreement for that machine.                                                       |
| `claude/CLAUDE.md`          | `~/.claude/CLAUDE.md`                          | The Claude Code entry file. It imports `~/.agents/AGENTS.md`.                                             |
| `agents/.skill-lock.json`   | `~/.agents/.skill-lock.json`                   | The machine's [global skill set](./agent-skills/skill-sets.md#global-skill-set), written by the skills CLI. |
| `gitconfig`                 | `~/.gitconfig`                                 | The machine's whole Git configuration, including its identity and signing key.                            |

A `config/<profile>/mise.local.toml` may exist locally;
`~/.gitignore_global` ignores it and nothing links it.

## Shared files

Every file that `./install` links lives under `config/`, in one of three
kinds of directory:

| Directory           | Linked on                         | Holds                                                                                                    |
| ------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `config/universal/` | every machine, whatever the OS    | Files any OS uses: `mise.toml`, `gitignore_global`, `ssh/config`, `config/starship.toml`, `claude/`, and the gitignored `agents/skills/`. |
| `config/macos/`     | every machine running macOS       | Files this setup uses only on macOS: `Brewfile`, `zshrc`, `zshenv` and `config/karabiner/karabiner.json`.               |
| `config/<profile>/` | the machine running that profile  | The [files in a profile](#files-in-a-profile).                                                            |

Inside each directory, a file's path is its installed path relative to
`$HOME` without the leading dot: `config/universal/claude/settings.json` is
linked to `~/.claude/settings.json`, and `config/macos/config/karabiner/karabiner.json`
to `~/.config/karabiner/karabiner.json`.

Each `config/macos/` link carries `if: '[ "$(uname)" = Darwin ]'`. dotbot
supports `if:` only on links, so the `create` directories and the package
directives still run on every OS. The `homebrew` directive is limited to
macOS by its own [`platforms`](./installation/homebrew.md#configuration)
setting instead, since off macOS the `~/Brewfile` link it reads is skipped.

`config/universal/claude/settings.json` is not yet portable: its
`Notification` hook runs `afplay`, which exists only on macOS.

Files that serve only this repository, such as `docs/`, stay at the
repository root and are never linked.

## How a profile is selected

Each profile has its own `- link:` block in `install.conf.yaml`. Every entry
in it carries the same condition:

```yaml
if: '[ "$(cat "$HOME/.dotfiles-profile" 2>/dev/null)" = axmb ]'
```

A failed `if:` makes dotbot skip the link silently. So `./install` checks the
profile itself before dotbot runs, and stops without linking anything when:

- `~/.dotfiles-profile` is missing, empty or contains anything other than letters, digits, `_` and `-`;
- the name is `universal` or `macos`, which name shared directories under `config/`;
- `install.conf.yaml` has no block for the profile;
- any `path: config/<profile>/…` target in that block does not exist.

Git identity follows the profile, not the remote: every repository on a
machine uses that profile's identity and signing key. `git config --global`
writes into the profile's tracked `gitconfig` through the link.

## Adding a profile

1. Copy an existing profile directory under `config/` to the new name.
2. Edit its files, at least the identity and signing key in `gitconfig`.
3. Copy an existing `- link:` block in `install.conf.yaml` and change the profile name in every `if:` and `path:`. Never repeat a link name inside one `link:` mapping, because YAML silently keeps only the last duplicate key.
4. On the new machine, write the name to `~/.dotfiles-profile` and [run the installer](./setting-up-a-machine.md#install).
