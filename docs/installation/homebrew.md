---
type: Specification
title: homebrew plugin
description: What the homebrew directive installs or upgrades from a Brewfile, its configuration keys, which platforms it runs on, and what it does when Homebrew is missing.
---

# homebrew plugin

The `homebrew` directive installs the dependencies listed in a Brewfile
with `brew bundle`. It shares the [plugin design](./plugin-design.md) rules.
Where this page says the directive fails, it stops at that point, and
[`fail_on_error`](./plugin-design.md#failure-handling) decides whether that
counts as a failure or a warning.

## Configuration

```yaml
- homebrew:
    bundle:
      file: ~/Brewfile           # Brewfile path, absolute
      upgrade: true              # also upgrade dependencies already installed
    executable:
      path: null                 # brew to use; null searches PATH, then the known locations
      auto_install: false        # install Homebrew when brew cannot be found
    platforms: [darwin, linux]   # non-empty list of sys.platform values to run on
    fail_on_error: true
```

The values shown are the defaults. This repository uses them all except
`platforms`, which `install.conf.yaml` narrows to `[darwin]`: the
`~/Brewfile` link is [made only on macOS](../profiles.md#shared-files), so on
any other OS there is no Brewfile to install from.

## Behavior

1. If Python's `sys.platform` (`darwin`, `linux`, `win32`, …) is not in `platforms`, the directive succeeds without doing anything. It logs the skip only at dotbot's info level, so the message appears with `-v`. Only the configuration is validated before this check, so an invalid configuration still fails on every platform. The default lists the platforms Homebrew supports.
2. If the Brewfile does not exist, the directive fails. This check comes before any Homebrew lookup, so a missing Brewfile never triggers a Homebrew installation.
3. `brew` is resolved from `executable.path` when it is set, and only there. Otherwise it is searched in `PATH`, then `/opt/homebrew/bin/brew` and `/usr/local/bin/brew`.
4. With `bundle.upgrade: true`, it runs `brew bundle install --file=<file> --upgrade`.
5. With `bundle.upgrade: false`, it runs `brew bundle check --file=<file>` first and stops if that passes. Otherwise it runs `brew bundle install --file=<file> --no-upgrade`.

The upgrade flag is always passed explicitly. `brew bundle install` upgrades
by default, but `$HOMEBREW_BUNDLE_NO_UPGRADE` can change that default, and
the flag keeps the result independent of the environment. Both flags were
checked against Homebrew 7.0.20.

The plugin never removes a dependency that is missing from the Brewfile; it
does not run `brew bundle cleanup`.

## When Homebrew is missing

- With `executable.auto_install: false`, the directive fails and prints the official installation command.
- With `executable.auto_install: true`, it runs the official installation script with the terminal attached, then resolves `brew` again. Under `--dry-run` it only prints the commands it would run.
- When `executable.path` is set and nothing executable is there, the directive fails without trying to install, because an explicit path means a specific `brew` was expected.

`auto_install` defaults to `false` because the script is fetched from the
network, asks for `sudo` and needs interaction, and because dotbot itself
already needs the Xcode Command Line Tools before it can run. Installing
Homebrew stays a visible step in [Setting up a machine](../setting-up-a-machine.md#prerequisites).
The automatic installation path has been exercised only with `--dry-run`.
