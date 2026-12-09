# dotfiles

My config file set. This repository contents are managed by [dotbot](https://github.com/anishathalye/dotbot).

## Configuration Setup

Each machine uses one profile, a directory at the repository root (`axmb` or `pbmb`) holding the files that differ per machine: `claude/CLAUDE.md`, `agents/AGENTS.md`, `agents/.skill-lock.json`, and `gitconfig`. The untracked file `~/.dotfiles-profile` names the profile.

To restore the configs from this repository to your machine, you can clone this repository, name the machine's profile, and run:

```
$ printf 'axmb\n' > ~/.dotfiles-profile
$ ./install
```

`./install` stops before linking anything when `~/.dotfiles-profile` is missing or invalid, when `install.conf.yaml` has no link block for the profile, or when a file that block links to does not exist.

To add a profile for a new machine, copy an existing profile directory, edit its files (at least the identity and signing key in `gitconfig`), and add a `- link:` block for it to `install.conf.yaml` by copying an existing one and changing the profile name in every `if:` and `path:`.

To apply the config change to this repository contents, you can also run:

```
$ ./install
$ git push
```

## Mise Installation

In this config set, I use [mise](https://mise.jdx.dev/) for programming language/tool version manager.

To install mise and programming languages, you can run:

```
$ mise trust
$ mise install
```

## Agent Skills Installation

Agent skill bodies live in `agents/skills/`, which is gitignored; only each profile's `<profile>/agents/.skill-lock.json` is committed. It records which skills that machine has installed and where each one comes from ([axross/skills](https://github.com/axross/skills), [axross/secret-skills](https://github.com/axross/secret-skills), or [axross/parsable-skills](https://github.com/axross/parsable-skills)).

To install them on a new machine, run `./install` first so `~/.agents/.skill-lock.json` links to the profile's lockfile and `~/.agents/skills` links to `agents/skills/`, then run this from the repository root:

```
$ sh -c "$(jq -r '.skills | to_entries | group_by(.value.source)[] | "npx --yes skills add \(.[0].value.source) --global --agent claude-code universal --yes" + (map(" --skill \(.key)") | join("")) + " </dev/null"' ~/.agents/.skill-lock.json)"
```

It runs `npx skills add` once per upstream. Each skill is installed into `~/.agents/skills/`, which is `agents/skills/` in this repository, and linked from `~/.claude/skills/`. Notes:

- The private upstreams need GitHub read access.
- The skills are installed at their latest upstream version, not the version recorded in the lockfile, so commit the lockfile afterward.
- Tested with `skills` CLI 1.7.4.

If `~/.agents/skills` is still a real directory, which is the case on a machine set up before skill bodies moved into this repository, `./install` cannot link it. Move its contents in once, then re-run `./install`:

```
$ mkdir -p agents/skills
$ mv ~/.agents/skills/* agents/skills/
$ rm -f ~/.agents/skills/.DS_Store && rmdir ~/.agents/skills
$ ./install
```
