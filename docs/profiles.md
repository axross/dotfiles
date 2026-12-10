---
type: Specification
title: Machine profiles
description: How config/ splits shared and per-machine files, how macOS and Windows link them, and how each installer checks its profile.
---

# Machine profiles

Each machine runs one **profile**, named by the untracked marker file
`~/.dotfiles-profile`. A profile is a directory under `config/` that holds
the files that differ per machine. `axmb` is the private Mac, `pbmb` the
work Mac, and `axpc` the private Windows machine.

## Files in a profile

| Path in `config/<profile>/` | Installed to                                   | Holds                                                                                                     |
| --------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `agents/AGENTS.md`          | `~/.agents/AGENTS.md` and `~/.codex/AGENTS.md` | The host-neutral agent agreement for that machine.                                                       |
| `claude/CLAUDE.md`          | `~/.claude/CLAUDE.md`                          | The Claude Code entry file. It imports `~/.agents/AGENTS.md`.                                             |
| `agents/.skill-lock.json`   | `~/.agents/.skill-lock.json`                   | The machine's [global skill set](./agent-skills/skill-sets.md#global-skill-set), written by the skills CLI. |
| `gitconfig`                 | `~/.gitconfig`                                 | The machine's whole Git configuration, including its identity and signing key.                            |

The agreement and Git configuration rows describe the macOS profiles.
Every profile has the generated skill lockfile. Windows `axpc` installs it
as a hardlink at `~/.agents/.skill-lock.json`. It also holds
`mise.local.toml`, linked to `~/mise.local.toml`, which declares the machine's
PowerShell, Python and Starship versions. The common `~/mise.toml` declares shared
tools. The repository's ignore rules include an exception for the tracked
`axpc` local file.

## Shared files

Every file the installers link lives under `config/`, in one of three
kinds of directory:

| Directory           | Source scope                      | Holds                                                                                                    |
| ------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `config/universal/` | shared configuration              | `mise.toml`, `gitignore_global`, `ssh/config`, `config/starship.toml`, `claude/`, and the gitignored `agents/skills/`. Dotbot link conditions select the installed subset. |
| `config/macos/`     | every machine running macOS       | Files this setup uses only on macOS: `Brewfile`, `zshrc`, `zshenv` and `config/karabiner/karabiner.json`.               |
| `config/<profile>/` | the machine running that profile  | The [files in a profile](#files-in-a-profile).                                                            |

Inside each directory, a file's path is its installed path relative to
`$HOME` without the leading dot: `config/universal/claude/settings.json` is
linked to `~/.claude/settings.json`, and `config/macos/config/karabiner/karabiner.json`
to `~/.config/karabiner/karabiner.json`.

Each `config/macos/` link carries `if_platform: [darwin]`. The initial
`defaults.link.if_platform` limits shared links to `[darwin, linux]`, and
`defaults.create.if_platform` selects the same platforms for the two
directory tasks. Windows links use `link.create` to create their parent
directories.

`axpc` does not link `config/universal/claude/`. Its `settings.json` runs
Bash scripts for the session-start hook and the status line, so Windows keeps
its existing Claude Code settings.

The `axpc` entries select hardlinks for the common mise and Starship
TOML files, `axpc`'s mise local file and its generated skill lockfile. The
checkout and home directory must be on the same volume. All package
plugins load. The common mise and skills directives select macOS, Linux and
Windows with upgrades enabled. Windows skill bodies stay in `~/.agents/skills/`,
with CLI-managed junctions from `~/.claude/skills/`.

Files that serve only this repository, such as `docs/`, stay at the
repository root and are never linked.

## How a profile is selected

Each macOS profile has its own `- link:` block in `install.conf.yaml`.
Every entry in it carries the same condition and inherits the shared
platform default:

```yaml
if_profile: [axmb]
```

A condition that does not match makes Dotbot skip a link. The Bash launcher checks
the profile before initializing the submodule. It runs on macOS and Linux;
on Linux the platform conditions skip the macOS-only links. It stops without
linking anything when:

- `~/.dotfiles-profile` is missing, empty or contains anything other than letters, digits, `_` and `-`;
- the name is `universal` or `macos`, which name shared directories under `config/`;
- the name is `axpc`, which uses the Windows launcher;
- `install.conf.yaml` has no block for the profile;
- a profile's link task references a source that does not exist.

The PowerShell launcher accepts only Windows with the marker `axpc`,
optionally followed by one line ending. It compares the decoded text, so
any encoding PowerShell reads works; the setup steps write ASCII. It
validates both before initializing the submodule.
Both launchers pass the validated profile to Dotbot as `DOTFILES_PROFILE`.
Dotbot checks link sources as it applies each matching link. The `axpc`
entries combine `if_profile: [axpc]` with `if_platform: [win32]`, so WSL
skips them even when Windows executables are available through interop.
[The install command](./installation/install-command.md#configuration-and-conditions)
owns the condition plugins, shared task list, defaults and directive selection.

On macOS, Git identity follows the profile. Every repository on the machine
uses that profile's identity and signing key. `git config --global` writes
into the profile's tracked `gitconfig` through the link. Windows keeps its
existing machine Git configuration.

## Adding a profile

The following steps add a macOS profile. A new Windows profile also needs
support in the PowerShell guard and its own entry options, like the `&axpc`
anchor. A new block can go anywhere in the link section, because no profile
block changes the link defaults.

1. Copy an existing profile directory under `config/` to the new name.
2. Edit its files, at least the identity and signing key in `gitconfig`.
3. Copy an existing `- link:` block in `install.conf.yaml` and change the
   profile name in every `if_profile:` and `path:`. Never repeat a link name inside
   one `link:` mapping, because YAML silently keeps only the last duplicate key.
4. On the new machine, write the name to `~/.dotfiles-profile` and
   [run the installer](./setting-up-a-machine.md#install).
