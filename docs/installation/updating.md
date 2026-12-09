---
type: Procedure
title: Updating packages
description: Upgrade Homebrew packages, mise tools and global agent skills together with ./install, or one of them alone.
---

# Updating packages

The machine's owner runs these commands from the repository root.

## Upgrade everything

```sh
./install
```

Each package plugin upgrades by default, so a bare run upgrades Homebrew
dependencies, mise tools and global skills after re-applying the links. It
can prompt for the account password.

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
