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
    platforms: [<running platform>]   # sys.platform values to run on
    trust: true                  # run mise trust before installing
    upgrade: true                # also upgrade tools already installed
    executable:
      path: null                 # mise to use; null searches PATH, then the known locations
    fail_on_error: true
```

The values shown are the defaults. `platforms` is an optional nonempty list
of Python `sys.platform` values. Its default contains only the running
interpreter's platform. The repository declares one mise task with
`platforms: [darwin, linux, win32]` in `install.conf.yaml`, using the default
`upgrade: true` on every platform.

## Behavior

1. The plugin validates the configuration, including `platforms`. If the running interpreter's `sys.platform` is absent from that list, the directive succeeds without locating mise or running commands.
2. `mise` is resolved from `executable.path` when it is set, and only there. Otherwise it is searched in `PATH`, then, except on Windows, `/opt/homebrew/bin/mise` and `~/.local/bin/mise`. If none exists, the directive fails. The plugin never installs mise itself. The macOS Brewfile installs mise, and Windows setup requires an existing `mise.exe` on `PATH`.
3. With `trust: true`, it runs `mise trust` from `$HOME`, without naming a file. Do not rely on it to trust both `~/mise.toml` and `~/mise.local.toml`; the Windows setup trusts each by path. [Trust](#trust) explains why the current home files do not depend on this step.
4. It runs `mise install`, which installs every configured tool version that is missing.
5. With `upgrade: true`, it runs `mise upgrade`, which moves each tool to the newest release its configured version allows.

If one step fails, the later steps are skipped, because installing or
upgrading on top of a failed step only repeats the failure.

## Which configuration applies

The plugin has no setting for a configuration file. It runs every mise
command with `$HOME` as the working directory and leaves the choice to mise,
which reads the configuration files from that directory and its parents plus
the global configuration. `~/mise.toml` links to the shared
`config/universal/mise.toml`. The Windows `axpc` profile also links
`config/axpc/mise.local.toml` to `~/mise.local.toml` for its PowerShell,
Python and Starship versions. An existing `~/.config/mise/config.toml` also participates
until its duplicate definitions are migrated through
[Windows setup](../setting-up-a-machine.md#windows).

`$HOME` is used rather than the dotbot base directory so that the result
matches what an interactive shell in the home directory would see.
The home configuration applies to the home directory and descendants.
Directories outside that tree need their own project or global configuration.

## Trust

`~/mise.toml` is a project configuration from mise's point of view, so mise
wants it trusted. `trust` defaults to `true` because the file is the owner's
own tracked file. mise 2026.12.5 also trusts the active configuration
automatically when `mise install` runs and reports `No untrusted config` when
there is nothing to trust, so the explicit step mainly matters for other mise
versions or paranoid mode. The help of mise 2026.11.11, the version on the
Windows `axpc` machine, states the same automatic trust and adds that a file
holding only plain `[tools]` versions needs no trust at all, which covers
both home files.
