---
type: Specification
title: mise plugin
description: What the mise directive runs, which mise configuration it applies, and its configuration keys.
---

# mise plugin

The `mise` directive installs and upgrades the tools mise is configured
with. It shares the [plugin design](./plugin-design.md) rules. Where this
page says the directive fails, [`fail_on_error`](./plugin-design.md#failure-handling)
decides whether that counts as a failure or a warning.

## Configuration

```yaml
- mise:
    trust: true                  # run mise trust before installing
    upgrade: true                # also upgrade tools already installed
    executable:
      path: null                 # mise to use; null searches PATH, then the known locations
    fail_on_error: true
```

The values shown are the defaults. This repository uses them all, with a
bare `- mise:` in `install.conf.yaml`.

## Behavior

1. `mise` is resolved from `executable.path` when it is set, and only there. Otherwise it is searched in `PATH`, then `/opt/homebrew/bin/mise` and `~/.local/bin/mise`. If none exists, the directive fails. The plugin never installs mise itself; in this repository the Brewfile does.
2. With `trust: true`, it runs `mise trust`.
3. It runs `mise install`, which installs every configured tool version that is missing.
4. With `upgrade: true`, it runs `mise upgrade`, which moves each tool to the newest release its configured version allows.

If one step fails, the later steps are skipped, because installing or
upgrading on top of a failed step only repeats the failure.

## Which configuration applies

The plugin has no setting for a configuration file. It runs every mise
command with `$HOME` as the working directory and leaves the choice to mise,
which reads the configuration files from that directory and its parents plus
the global configuration. In this repository that means `~/mise.toml` (a
link to the tracked `config/universal/mise.toml`) and `~/.config/mise/config.toml`.

`$HOME` is used rather than the dotbot base directory so that the result
matches what an interactive shell in the home directory would see.

## Trust

`~/mise.toml` is a project configuration from mise's point of view, so mise
wants it trusted. `trust` defaults to `true` because the file is the owner's
own tracked file. mise 2026.12.5 also trusts the active configuration
automatically when `mise install` runs and reports `No untrusted config` when
there is nothing to trust, so the explicit step mainly matters for other mise
versions or paranoid mode.
