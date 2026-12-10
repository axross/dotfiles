---
type: Architecture
title: Package plugin design
description: Why the installer uses three independent dotbot plugins, the configuration and failure rules they share, and how platform settings select their work.
---

# Package plugin design

The installer defines three Dotbot plugins in
`dotbot-plugins/`: [homebrew](./homebrew.md), [mise](./mise.md) and
[skills](./skills.md). Each one is a dotbot directive of the same name.
This page owns the rules all three share and the reasons behind them.
The separate platform and profile condition plugins and their shared
`link`/`create` adapters are described in
[The install command](./install-command.md#configuration-and-conditions).

## Why plugins instead of `shell:` tasks

dotbot's built-in `shell` directive can run `brew bundle` and `mise install`
too. An earlier version of `install.conf.yaml` did exactly that. The plugins exist to
solve what a `shell:` task handles poorly:

- **Tools that are not on `PATH` yet.** On a new machine, `mise` arrives with `brew bundle` and `npx` with `mise install`, but the running dotbot process never sees an updated `PATH`. Each plugin [finds its own executable](#finding-the-executable).
- **Fast re-runs.** A plugin can check first and skip work, such as comparing installed skills with the lockfile, or `brew bundle check` when `upgrade` is off. With `upgrade: true`, the default, each run still upgrades.
- **Meaningful dry-runs.** `--dry-run` prints the commands a plugin would run. dotbot skips plugins that do not declare dry-run support.
- **Prompts.** dotbot's `shell` directive closes stdin by default, so a cask's `sudo` prompt fails. The plugins keep the terminal attached where a prompt is expected.

## Independence

The three plugins are separate directories, `dotbot-plugins/<name>/<name>.py`, each loaded by dotbot as one module.
Each depends only on `dotbot.plugin.Plugin` and the Python standard library.
None imports another or needs another to run, so any one can be removed or
reused alone. The skills plugin only consults mise to find `npx`: through
mise's shim directory on macOS and Linux, and through `mise which node` on
Windows. It never calls the mise plugin.

The small helpers they share, such as configuration validation, deep merging
and path expansion, are therefore copied into each file rather than imported
from a common module. Order between them is expressed only by the task order
in `install.conf.yaml`.

The Bash launcher uses the first `python3` on `PATH`. On a Mac without
another Python that is the Command Line Tools' Python 3.9, so the plugins
avoid syntax newer than 3.9. PowerShell uses a working native
`python` command on `PATH`.

## Configuration structure

Configuration is nested: plugin, then section, then key.

- Within a task, the directive names the plugin, such as `homebrew:`, `mise:` or `skills:`.
- Each plugin has an `executable` section for how its tool is found or started.
- `fail_on_error` sits directly under each plugin, so each plugin sets it independently.
- Settings for what the plugin manages sit under the plugin or under a section named after the managed thing, such as `homebrew.bundle`.

A flat compound key such as `install_homebrew` is deliberately not used; the
same setting is `homebrew.executable.auto_install`.

Every value and every section can be omitted: `- homebrew:` alone runs with
the defaults. A `defaults:` task with a `homebrew:`, `mise:` or `skills:` key
is deep-merged under the directive's own values, the same way dotbot's
built-in plugins read their defaults.

### Validation

The configuration is checked before anything runs. An unknown key, a value
of the wrong type or a relative path is a configuration error. A
configuration error always fails the directive, whatever `fail_on_error`
says, because a typo should never be mistaken for an optional failure.

Paths must be absolute. `~` and environment variables are expanded first; a
path that is still relative is rejected. The plugins never resolve paths
against the dotbot base directory.
The skills plugin's optional `windows_lockfile_source` is the exception.
Its relative path resolves from Dotbot's base directory to the profile
lockfile whose Windows hardlink the plugin maintains.

## Finding the executable

Each plugin resolves only its own tool. When its `executable` section names a
path or command, that is the only place searched. Otherwise the plugin tries,
in order:

1. `PATH`;
2. locations the tool is known to be installed to, listed on each plugin's page.

The plugin always prepends the resolved tool's directory to the child
process's `PATH`, so that what the tool starts in turn, such as `node` behind
`npx`, resolves even when the tool was found outside `PATH`.

## Running commands

- Commands that change something write directly to the terminal. The output of read-only checks is not shown: `brew bundle check` output is discarded, and `skills list` output is read by the plugin.
- stdin stays attached to the terminal so `sudo` and installer prompts work. The skills plugin is the exception and closes stdin; see [its page](./skills.md#commands).
- `--dry-run` prints `Would run …` for each command that changes something. Read-only checks, such as `brew bundle check` or listing installed skills, still run so the output is accurate.

## Failure handling

`fail_on_error` defaults to `true`. It covers every way a directive can fail
to complete after its configuration is accepted: a missing input file, a
missing tool, an unreadable lockfile or a command that exits non-zero.

- With `true`, the directive fails and `./install.sh` exits with status 1.
- With `false`, the plugin logs a warning and the directive counts as successful.

Dotbot continues to later directives on macOS. The Windows launcher adds
`--exit-on-failure`, so a failed directive stops the run. Each plugin's page
says what a directive failure stops within that plugin.

## Upgrading

Each plugin has an `upgrade` key, `true` by default, so a bare `./install.sh`
both installs what is missing and upgrades what is installed. There is no
separate upgrade directive. To upgrade one tool alone, run the tool
directly, as [Updating packages](./updating.md) shows.

## Selecting platforms

Each plugin accepts a nonempty `platforms` list of Python `sys.platform`
names. After validating configuration, the plugin skips work on platforms
outside that list. The default for mise and skills contains the running
platform, preserving normal execution when the key is omitted. Homebrew's
default is `[darwin, linux]`.

`install.conf.yaml` loads all three plugins on every operating system.
Homebrew selects `[darwin]`. The common mise and skills directives select
`[darwin, linux, win32]` with default upgrades enabled. Link selection
uses `if_platform` and `if_profile` on individual items and their defaults.
[The install command](./install-command.md#configuration-and-conditions)
owns the condition details.

Dotbot's `--only` and `--except` select directives. With `--only`, name
`plugins` as well as the directive so Dotbot loads it. A macOS link-only
run is `./install.sh --only create link`. The condition plugins load through
the launchers' CLI arguments, so the same command also applies their
conditions. Windows uses `.\install.ps1 --only create link` and selects
directories through `defaults.create.if_platform`.

## Rejected alternatives

| Alternative                                                  | Why it was not chosen                                                                                                              |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| One plugin for all three tools                               | Couples three tools with different lifecycles. A missing Homebrew should not decide whether skills can be installed.               |
| Separate repositories added as submodules                    | Reuse by others was not a goal, and every change would need a release in another repository.                                       |
| Plugins that put tools on `PATH` from the `./install.sh` script | Moves tool knowledge into the shell script and makes every plugin depend on that preparation.                                     |
| Separate `*-upgrade` directives                              | The owner chose one `upgrade` key per plugin. Upgrading one tool alone is a direct command, so a directive for it adds nothing.     |
| Third-party plugins such as `dotbot-brewfile`                | Do not cover mise or skills, and the order dependency between the three tools is easier to keep in one consistent design.          |
| `link.if` shell commands for platform and profile            | Windows runs them in `cmd.exe`, so no single command selects every platform. See [why the conditions are plugins](./install-command.md#why-the-conditions-are-plugins). |
| One plugin for both platform and profile conditions          | They read independent sources (`sys.platform` and the validated marker), so either can change without touching the other.         |
