# dotfiles

My config file set. This repository contents are managed by [dotbot](https://github.com/anishathalye/dotbot).

## Configuration Setup

Each machine uses one profile, a directory at the repository root (`axmb` or `pbmb`) holding the files that differ per machine: `claude/CLAUDE.md`, `agents/AGENTS.md`, `agents/.skill-lock.json`, and `gitconfig`. The untracked file `~/.dotfiles-profile` names the profile.

`./install` needs the Xcode Command Line Tools (for `git` and `python3`) and [Homebrew](https://brew.sh/). Install them first on a new machine:

```
$ xcode-select --install
$ /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

To restore the configs from this repository to your machine, you can clone this repository, name the machine's profile, and run:

```
$ printf 'axmb\n' > ~/.dotfiles-profile
$ ./install
```

`./install` stops before linking anything when `~/.dotfiles-profile` is missing or invalid, when `install.conf.yaml` has no link block for the profile, or when a file that block links to does not exist.

After linking, `./install` runs three dotbot plugins from `dotbot-plugins/`, in this order:

1. `homebrew` installs and upgrades the packages in `~/Brewfile` with `brew bundle`.
2. `mise` runs `mise trust`, `mise install`, and `mise upgrade` from `$HOME`.
3. `skills` installs the agent skills that `~/.agents/.skill-lock.json` lists but that are missing, then runs `skills update`.

To apply only the directories and links, without installing or upgrading anything, run:

```
$ ./install --only create link
```

To skip some of the plugins, name them with `--except`, for example `./install --except skills`.

To add a profile for a new machine, copy an existing profile directory, edit its files (at least the identity and signing key in `gitconfig`), and add a `- link:` block for it to `install.conf.yaml` by copying an existing one and changing the profile name in every `if:` and `path:`.

To apply the config change to this repository contents, you can also run:

```
$ ./install
$ git push
```

## Updating Packages

`./install` upgrades Homebrew packages, mise tools, and agent skills on every run. To upgrade one of them alone, run its tool directly:

```
$ brew upgrade
$ mise upgrade
$ npx skills update --global --yes
```

## Agent Skills Installation

Agent skill bodies live in `agents/skills/`, which is gitignored; only each profile's `<profile>/agents/.skill-lock.json` is committed. It records which skills that machine has installed and where each one comes from ([axross/skills](https://github.com/axross/skills), [axross/secret-skills](https://github.com/axross/secret-skills), or [axross/parsable-skills](https://github.com/axross/parsable-skills)).

`./install` installs them on a new machine: its `skills` directive adds every skill the lockfile lists that is missing, for the agents `claude-code` and `universal`, then updates them all. Notes:

- The private upstreams need GitHub read access. Without it, the `skills` directive fails and `./install` exits with status 1.
- Skills are installed at their latest upstream version, not the version recorded in the lockfile, so commit the lockfile afterward.

If `~/.agents/skills` is still a real directory, which is the case on a machine set up before skill bodies moved into this repository, `./install` cannot link it. Move its contents in once, then re-run `./install`:

```
$ mkdir -p agents/skills
$ mv ~/.agents/skills/* agents/skills/
$ rm -f ~/.agents/skills/.DS_Store && rmdir ~/.agents/skills
$ ./install
```
