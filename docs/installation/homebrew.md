---
type: Procedure
title: Homebrew packages
description: Install or update the macOS packages declared in the applied Brewfile.
---

# Homebrew packages

The machine owner runs Homebrew after applying configuration on macOS.
Install Homebrew and chezmoi first using [machine setup](../setting-up-a-machine.md).
The managed `~/Brewfile` includes chezmoi for subsequent updates. On `axmb` it
also declares `grafana-alloy`, for
[agent usage telemetry](../agent-usage-telemetry.md). Do not start its Homebrew
service; the telemetry owner script runs Alloy.

Inspect that file, then install and update its entries:

```sh
brew bundle install --file="$HOME/Brewfile" --upgrade
```

The command can prompt for an administrator password and Mac App Store
sign-in. It installs mise, Starship and the zsh plugins, so complete it before
starting a new shell that reads the managed zsh configuration.

Run `brew bundle check --file="$HOME/Brewfile"` to check whether entries are
installed. Read a failing package's output, fix the cause and rerun the bundle
command. Removing an entry from the Brewfile does not uninstall it. Cleanup
is an explicit owner operation. See [Homebrew Bundle](https://docs.brew.sh/Brew-Bundle-and-Brewfile).
