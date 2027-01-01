---
type: Procedure
title: Updating packages
description: Update Homebrew and WinGet packages, mise tools and global skills with explicit commands.
---

# Updating packages

The machine owner chooses when to update installed packages. Inspect and apply
new configuration first. Chezmoi applies files without upgrading software.
If `axmb` still has the former `pm` command, follow the
[one-time transition](./install-command.md#retire-pm-on-axmb) after installing
and checking the replacement. Updating the skill set leaves the old files in place.

On macOS, update entries from the home Brewfile:

```sh
brew bundle install --file="$HOME/Brewfile" --upgrade
```

This also updates chezmoi. On Windows, update entries from the home WinGet
Configuration file, which also updates chezmoi, Git for Windows, mise and
Starship:

```powershell
winget configure -f "$HOME\configuration.winget" --accept-configuration-agreements
```

See [WinGet packages](./winget.md) for its checks, the agreement prompt and
what to do when an upgrade fails.

To install missing mise versions or upgrade the selected tools, run:

```sh
mise -C "$HOME" install
mise -C "$HOME" upgrade
mise -C "$HOME" ls --current
```

On the Macs, these commands upgrade only the launcher of the `android` command,
not the Android SDK packages. Update those with [Android SDK](./android-sdk.md).
After an upgrade of Node, Simlock or agent-device there,
[restart Simlock](./simlock.md#after-an-update).

The configured version ranges govern upgrades. Review any changed home
configuration and copy intended changes into its source before applying
again. Global skill updates use `npx skills update --global --yes`, or
`mise -C "$HOME" exec -- npx.cmd skills update --global --yes` on Windows.
That leaves a skill installed from a named commit, such as the public
`axross/skills` set, where it is; a refresh of those
[installs a newly named commit](../contributing/ai-agents/install-skills.md#update-skills).
Then [record the generated lockfile](../contributing/ai-agents/install-skills.md#record-a-global-lockfile).
Project skills are updated [separately](../contributing/ai-agents/install-skills.md#update-skills).

Check each command's exit status and reported versions. After a failed update,
resolve its reported cause and rerun that command. Tool installation and
configuration deployment have separate success checks.
