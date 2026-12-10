---
type: Specification
title: The install command
description: The shared Dotbot task list, launch stages, link conditions, package platforms, command options and exit status.
---

# The install command

`./install.sh` starts setup from Bash on macOS, and on Linux for the shared
links and the mise and skills directives. `./install.ps1` starts it
from Windows PowerShell 5.1 or PowerShell 7. Both run the vendored Dotbot
CLI directly with the same `install.conf.yaml`, a standard ordered Dotbot
task list.

## Stages

1. The launcher validates `~/.dotfiles-profile`. Bash accepts registered
   macOS profiles and checks their link sources, without checking the
   operating system. PowerShell also requires Windows and accepts `axpc`. See
   [how a profile is selected](../profiles.md#how-a-profile-is-selected).
2. The launcher syncs and initializes the Dotbot submodule, pinned at v1.23.1.
3. The launcher loads the condition adapters and the separate platform and
   profile plugins. Dotbot reads `install.conf.yaml` and applies the selected
   directives in file order.

The launchers require Git and Python on `PATH`. Bash uses `python3`, and
PowerShell uses a working native `python` command. Dotbot includes its
YAML parser, so no separate PyYAML installation is required for setup.

## Configuration and conditions

The launchers disable Dotbot's stock plugin registry, then load
`dotbot-plugins/conditions`, `dotbot-plugins/if_platform` and
`dotbot-plugins/if_profile` through CLI options. The shared adapters register
one `link` handler and one `create` handler, together with Dotbot's standard
`clean` and `shell` handlers. CLI loading makes the conditions available
even in a `--only create link` run.

`if_platform` and `if_profile` are separate plugins. Each adds a condition
to both `link` and `create`. An item option that starts with `if_` and is
not owned by a loaded plugin fails the directive, so a misspelled or
unloaded condition cannot install an entry everywhere. Conditions sit
beside `if` and ordinary item options:

```yaml
- defaults:
    link:
      create: true
      relink: true
      if_platform: [darwin, linux]
    create:
      if_platform: [darwin, linux]

- create:
    ~/Repositories:
      if_profile: [axmb, pbmb]

- link:
    ~/.gitconfig:
      path: config/axmb/gitconfig
      if_profile: [axmb]
```

`if_platform` compares Python's `sys.platform`, such as `darwin`, `linux`
or `win32`. WSL reports `linux`. `if_profile` compares `DOTFILES_PROFILE`,
which the launcher sets from its validated `~/.dotfiles-profile` marker.
The launchers validate the marker before submodule initialization and task
execution, which catches a misconfigured machine before conditions can
skip its files.

Within either list, any matching name passes. Different conditions must
all pass. An item inherits each condition from `defaults.link` or
`defaults.create`; an explicit value replaces only that same key. For
example, an item with `if_profile: [axmb]` still inherits the default
`if_platform: [darwin, linux]`. A new `defaults:` task replaces the entire
defaults mapping, as it does in Dotbot v1.23.1.
Each platform or profile condition must be a nonempty list of nonempty strings. Invalid
values fail the directive. The comparisons are case-sensitive.

Platform and profile conditions run first. Dotbot evaluates `link.if`
as usual. For `create`, the adapter runs the effective `if` shell command
from Dotbot's base directory immediately before each selected entry, including
during a dry run. A nonzero exit skips that directory. List entries inherit
`defaults.create.if`; a mapping entry can override it with its own command.
The adapters pass the selected items to Dotbot's stock handlers, preserving
link options, directory modes, shorthand links and the list form of
`create`.

`install.conf.yaml` is valid only through `./install.sh` or
`./install.ps1`. Stock Dotbot run directly ignores `if_platform` and
`if_profile`, and would link every profile's files, including the work
profile's, on any machine.

### Why the conditions are plugins

- **Not `link.if` shell commands.** A shell condition runs in `sh` on macOS
  and Linux but in `cmd.exe` on Windows, so one command such as
  `[ "$(uname)" = Darwin ]` cannot select every platform. Python's
  `sys.platform` and an environment variable read the same everywhere.
- **Subclassed `link` and `create`.** Dotbot v1.23.1 has no hook that
  filters items, so the adapters select items and delegate the rest to the
  stock handlers instead of reimplementing them.
- **Stock registry disabled.** Otherwise both the stock and the conditional
  handler would accept `link` and `create`, and the stock one would ignore
  the conditions.
- **Two plugins.** Platform and profile are independent questions, each
  with its own source of truth, and either can change without the other.

The repository's initial defaults limit shared links and directory tasks
to macOS and Linux. Each macOS-only link uses `if_platform: [darwin]`.
Profile links add `if_profile` and inherit their platform condition. Each
`axpc` entry merges `&axpc`, which selects `if_platform: [win32]`,
`if_profile: [axpc]`, file hardlinks and `relink: false`. Because the
options sit on the entries, blocks added later retain the shared defaults.
`relink` stays `false` because Dotbot v1.23.1 relinks only symlinks.

All three package plugins load on every platform. Every plugin accepts a
`platforms` list of Python `sys.platform` names and skips work on platforms
outside that list. Homebrew is limited to `[darwin]`. The common mise and
skills directives each use `[darwin, linux, win32]`, with default upgrades
enabled.

### macOS tasks

macOS creates configuration directories and uses symlinks for common,
macOS and profile configuration. The package directives then run Homebrew,
mise and skills in that order. Package directives follow the links because
they read `~/Brewfile`, `~/mise.toml` and `~/.agents/.skill-lock.json`.

A full `./install.sh` run reaches the network, upgrades installed packages,
can prompt for the account password and can rewrite the profile's skill
lockfile.

### Windows tasks

Windows installs `config/universal/mise.toml` at `~/mise.toml`,
`config/axpc/mise.local.toml` at `~/mise.local.toml`, and the common Starship
configuration at `~/.config/starship.toml`. The fourth file hardlink places
`config/axpc/agents/.skill-lock.json` at `~/.agents/.skill-lock.json`.
File hardlinks require the
checkout and home directory to share a volume. Existing conflicting files
cause a failure, leaving their contents available for comparison and backup.

The initial `defaults.create.if_platform` skips the existing directory
tasks on Windows. The `axpc` entries have `create: true`, so link tasks
create their own missing parent directories. A future Windows directory
entry can select `if_platform: [win32]` and run through `--only create`.

Windows runs the common mise and skills directives with upgrades enabled.
The profile declares PowerShell, Python and Starship in its local mise
file. The skills directive restores missing global skills and updates the
installed set. Bodies live in `~/.agents/skills/`, with CLI-managed Claude
junctions. [Windows setup](../setting-up-a-machine.md#windows) describes the
first Python installation, lockfile migration, PowerShell initialization
and hardlink recovery.

## Selecting stages

Both launchers forward Dotbot options. PowerShell also adds
`--exit-on-failure`.
Dotbot applies `--only`, `--except` and `--dry-run` to the task list.

| Command | Effect |
| --- | --- |
| `./install.sh --only create link` | Applies matching directories and links using the CLI-loaded condition plugins. Package plugin loading and directives are skipped. |
| `./install.sh --except skills` | Runs all directives except the named ones. |
| `./install.sh --only plugins homebrew` | Loads plugins and runs Homebrew. Name `plugins` so Dotbot loads the directive. |
| `./install.sh --dry-run` | Prints planned actions. All three package plugins support dry runs. |

PowerShell uses the same options through `.\install.ps1`.
`.\install.ps1 --only create link` applies the Windows links and creates
their parent directories through `link.create`. `.\install.ps1 --dry-run`
prints the link, mise and skills actions.
After links are in place, `.\install.ps1 --only plugins skills` restores
and updates global skills without running the other package directives.

A dry run still syncs and initializes the Dotbot submodule. The skills
plugin also fetches the skills CLI from npm to list installed skills.
Each launcher still performs its profile checks.

## Exit status

A launcher guard failure exits before Dotbot applies tasks. Dotbot exits
with status 1 when a task fails and 0 otherwise. The macOS launcher
continues through later directives after a failure. The Windows launcher
passes `--exit-on-failure` to stop at the first failed directive. Whether a
partial package failure counts as a failure is set per plugin by
[`fail_on_error`](./plugin-design.md#failure-handling).

The launchers stop when Git fails and return that failure status. Otherwise
they return Dotbot's exit status. An invocation error also stops setup.
