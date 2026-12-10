---
type: Procedure
title: Updating packages
description: Upgrade the machine's packages and global agent skills with its installer, or update tools directly.
---

# Updating packages

The machine's owner runs these commands from the repository root.

## Upgrade everything

```sh
./install.sh
```

Each package plugin upgrades by default, so a bare run upgrades Homebrew
dependencies, mise tools and global skills after re-applying the links. It
can prompt for the account password.

On Windows, `.\install.ps1` re-applies the `axpc` links, installs and upgrades
mise tools, and restores and updates global skills. Run
`.\install.ps1 --only plugins skills` to limit the run to global skills.
PowerShell and Starship stay at their pinned profile versions until those
entries are updated.

A `git pull` or checkout that changes `config/universal/mise.toml`,
`config/universal/config/starship.toml` or `config/axpc/mise.local.toml`
replaces the file, which separates its home hardlink. The next
`.\install.ps1` then fails at the link step and stops before mise and skills.
Compare and relink first, as [Windows setup](../setting-up-a-machine.md#windows)
describes. The same applies when Git changes
`config/axpc/agents/.skill-lock.json`: the skills plugin repairs that
hardlink only when its own CLI commands separate it during a run.

## Upgrade one tool

Run the tool directly:

```sh
brew upgrade
mise upgrade
npx skills update --global --yes
```

`brew upgrade` upgrades every outdated formula and cask, including ones the
Brewfile does not list; the plugin upgrades only Brewfile entries. Run
`mise upgrade` from `$HOME` so it applies `~/mise.toml`. Project skills
are updated separately; see [Managing skills](../agent-skills/managing-skills.md#update-skills).

## Check the result

The commands succeed with exit status 0. A skills update leaves
`config/<profile>/agents/.skill-lock.json` modified; review it with `git diff` and
commit it.
