---
type: Specification
title: The install command
description: The stages ./install runs, their order, the options that select stages, and its exit status.
---

# The install command

`./install` is idempotent and safe to re-run. It changes the machine in
place: there is no build or deploy step, and a linked file is live at its
installed location as soon as it is saved.

## Stages

1. **Guard.** The script checks `~/.dotfiles-profile` and the profile's link block, and stops before anything else when either is wrong. See [how a profile is selected](../profiles.md#how-a-profile-is-selected).
2. **Submodule.** It syncs and updates the `dotbot` submodule, pinned at v1.23.1.
3. **dotbot.** It runs `dotbot` with `install.conf.yaml`. dotbot runs the tasks in file order:
   1. `create` — directories such as `~/.config` and `config/universal/agents/skills/` inside this repository.
   2. `link` — the links for every OS, then the macOS-only links, then the current profile's links. See [shared files](../profiles.md#shared-files).
   3. `plugins` — loads `dotbot-plugins/homebrew`, `dotbot-plugins/mise` and `dotbot-plugins/skills`.
   4. `homebrew`, `mise`, `skills` — the [package directives](./plugin-design.md).

The package directives come after the links on purpose: they read
`~/Brewfile`, `~/mise.toml` and `~/.agents/.skill-lock.json`, which the links
put in place.

A bare `./install` therefore reaches the network, upgrades installed
packages, can prompt for the account password and can rewrite the profile's
skill lockfile.

## Selecting stages

`./install` passes its arguments to dotbot.

| Command                         | Effect                                                                                                                    |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `./install --only create link`  | Applies only directories and links. The `plugins` task and all package directives are skipped. Use it for a link change. |
| `./install --except skills`     | Runs everything except the named directives. Any of `homebrew`, `mise` and `skills` can be named.                        |
| `./install --only plugins homebrew` | Runs only the named package directives. `plugins` must be named too, or the directive is reported as `not handled`, because the plugins were never loaded. |
| `./install --dry-run`           | Prints what each task would do without changing `$HOME` or installed packages. All three package plugins support it. The script still syncs the `dotbot` submodule, and the skills plugin still fetches the skills CLI from npm to list installed skills. |

Apart from homebrew's [`platforms`](./homebrew.md#configuration), which
skips the directive on other operating systems, no configuration key turns a
package directive off. Use `--only` or `--except` instead; [the plugin design](./plugin-design.md#no-run-control-setting)
explains why.

## Exit status

The guard exits with status 1 before dotbot runs. After that, dotbot exits
with status 1 when any task failed and 0 otherwise. A failed task does not
stop the later ones, because the installer does not pass
`--exit-on-failure`. Whether a partial package failure counts as a failure is
set per plugin by [`fail_on_error`](./plugin-design.md#failure-handling).
