---
type: Architecture
title: Package plugin design
description: Why ./install uses three independent dotbot plugins, the configuration structure and failure rules they share, and the alternatives that were rejected.
---

# Package plugin design

`./install` installs packages through three dotbot plugins in
`dotbot-plugins/`: [homebrew](./homebrew.md), [mise](./mise.md) and
[skills](./skills.md). Each one is a dotbot directive of the same name.
This page owns the rules all three share and the reasons behind them.

## Why plugins instead of `shell:` tasks

dotbot's built-in `shell` directive can run `brew bundle` and `mise install`
too. An earlier version of `install.conf.yaml` did exactly that, and the block
is still there, commented out since commit `931cb66`. The plugins exist to
solve what a `shell:` task handles poorly:

- **Tools that are not on `PATH` yet.** On a new machine, `mise` arrives with `brew bundle` and `npx` with `mise install`, but the running dotbot process never sees an updated `PATH`. Each plugin [finds its own executable](#finding-the-executable).
- **Fast re-runs.** A plugin can check first and skip work, such as comparing installed skills with the lockfile, or `brew bundle check` when `upgrade` is off. With `upgrade: true`, the default, each run still upgrades.
- **Meaningful dry-runs.** `--dry-run` prints the commands a plugin would run. dotbot skips plugins that do not declare dry-run support.
- **Prompts.** dotbot's `shell` directive closes stdin by default, so a cask's `sudo` prompt fails. The plugins keep the terminal attached where a prompt is expected.

## Independence

The three plugins are separate directories, `dotbot-plugins/<name>/<name>.py`, each loaded by dotbot as one module.
Each depends only on `dotbot.plugin.Plugin` and the Python standard library.
None imports another or needs another to run, so any one can be removed or
reused alone. The skills plugin only looks in mise's shim directory as one
place `npx` may be found.

The small helpers they share, such as configuration validation, deep merging
and path expansion, are therefore copied into each file rather than imported
from a common module. Order between them is expressed only by the task order
in `install.conf.yaml`.

The plugins run under the first `python3` on `PATH`, which dotbot's launcher picks. On a machine without another Python that is the Command Line Tools' Python 3.9, so they avoid syntax newer than 3.9.

## Configuration structure

Configuration is nested: plugin, then section, then key.

- The top level is the plugin's directive: `homebrew:`, `mise:` or `skills:`.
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

- With `true`, the directive fails and `./install` exits with status 1.
- With `false`, the plugin logs a warning and the directive counts as successful.

Either way dotbot goes on to the next task. Each plugin's page says what
"the directive fails" stops within that plugin.

## Upgrading

Each plugin has an `upgrade` key, `true` by default, so a bare `./install`
both installs what is missing and upgrades what is installed. There is no
separate upgrade directive. To upgrade one tool alone, run the tool
directly, as [Updating packages](./updating.md) shows.

## No run-control setting

No plugin has a general key that decides whether it runs, such as an
`explicit:` flag or a shell `if:` condition like dotbot's `link` entries
have. dotbot's `--only` and `--except` already select directives (with `--only`,
name `plugins` as well, as [the install command](./install-command.md#selecting-stages)
shows), and nothing in this repository needs to run a plugin on one profile
but not another. A link-only run is `./install --only create link`.

The one exception is homebrew's [`platforms`](./homebrew.md#configuration)
list. dotbot supports `if:` only on links, and the `~/Brewfile` link is made
only on macOS, so without it the directive would fail on every other OS.
It selects by operating system, not by profile, and mise and skills have no
such key because both run on every OS this repository targets.

## Rejected alternatives

| Alternative                                                  | Why it was not chosen                                                                                                              |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| One plugin for all three tools                               | Couples three tools with different lifecycles. A missing Homebrew should not decide whether skills can be installed.               |
| Separate repositories added as submodules                    | Reuse by others was not a goal, and every change would need a release in another repository.                                       |
| Plugins that put tools on `PATH` from the `./install` script | Moves tool knowledge into the shell script and makes every plugin depend on that preparation.                                     |
| Separate `*-upgrade` directives                              | The owner chose one `upgrade` key per plugin. Upgrading one tool alone is a direct command, so a directive for it adds nothing.     |
| Third-party plugins such as `dotbot-brewfile`                | Do not cover mise or skills, and the order dependency between the three tools is easier to keep in one consistent design.          |
