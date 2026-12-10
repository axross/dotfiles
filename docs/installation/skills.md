---
type: Specification
title: skills plugin
description: How the skills directive finds missing global agent skills from a lockfile, installs and updates them with the skills CLI, and its configuration keys.
---

# skills plugin

The `skills` directive installs the **global** agent skills a skills CLI
lockfile records, then updates them. It shares the
[plugin design](./plugin-design.md) rules; where this page says the directive
fails, [`fail_on_error`](./plugin-design.md#failure-handling) decides whether
that counts as a failure or a warning. It does not touch the
[project skill set](../agent-skills/skill-sets.md#project-skill-set), which is
committed to this repository.

## Configuration

```yaml
- skills:
    platforms: [<running platform>]      # sys.platform values to run on
    fail_on_error: true
    executable:
      via: npx                   # command that starts the skills CLI
      version: latest            # skills CLI version, written like an npm version: 1.10.1, ^1.10
    lockfile: ~/.agents/.skill-lock.json   # absolute path; optional
    windows_lockfile_source: null        # optional profile lockfile path on Windows
    agents:                      # passed to add as --agent
      - universal
    upgrade: true                # also update skills already installed
```

The values shown are the defaults. `platforms` is an optional nonempty list
of Python `sys.platform` values, defaulting to the running interpreter's
platform. This repository uses one directive with `platforms: [darwin, linux, win32]`
and `agents` set to
`[claude-code, universal]`. See [why both agents are used](#agents).
It also sets `windows_lockfile_source` to
`config/axpc/agents/.skill-lock.json`. A relative value resolves from
Dotbot's base directory. The option applies only on Windows and maintains
the profile lockfile's hardlink to the CLI's installed lockfile.

## Behavior

1. The plugin validates its configuration. If the running interpreter's `sys.platform` is absent from `platforms`, the directive succeeds without locating the CLI, reading the lockfile or running commands.
2. `executable.via` is resolved from `PATH`, then mise's shim directory. An absolute path is used as given. Windows runs npx through Node's `npx-cli.js`, including when `PATH` exposes only mise shims.
3. On Windows with `windows_lockfile_source`, the plugin verifies that the profile and installed lockfiles identify the same file before running CLI commands. If they differ, the directive stops for manual comparison. A fresh dry run can read the profile source when the installed lockfile is absent.
4. The lockfile is read. If it does not exist, the directive fails, which in this repository means the lockfile link was not created. On Windows the message names `.\install.ps1 --only create link` as the fix. The directive must therefore come after the links.
5. The plugin lists installed global skills with `skills list --global --json` and compares them with the lockfile's entries. On Windows it also checks the selected agents' installation paths.
6. For each source with missing skills, it runs one `skills add <source> --global --agent <agents…> --yes --skill <a> --skill <b> …`.
7. With `upgrade: true`, it runs `skills update --global --yes`.
8. On Windows, after successful CLI commands, it repeats the installation checks for every required skill, including skills that were present before the run. Remaining missing or mismatched installations fail the directive. macOS relies on the CLI's exit status.
9. On Windows, it restores the profile lockfile's hardlink after CLI writes, including after a partial command failure, an exception or Ctrl-C, then verifies that both paths again identify the same file.
10. Under `--dry-run`, it still lists installed skills, then prints the `add` and `update` commands. It does not write lockfiles or repair hardlinks. The CLI has no dry-run for `update`, so the plugin cannot say what an update would change.

A failed `add` does not stop the plugin: the remaining `add` commands and the
`update` still run, and the directive fails at the end. Unlike the
[mise plugin](./mise.md#behavior), each command here is independent of the
ones before it.

Every CLI invocation passes `--yes skills@<version> …` to npx. On Windows,
the plugin starts the installed Node executable with its bundled
`node_modules/npm/bin/npx-cli.js`. This avoids executing a Windows command
wrapper from Python. Other `via` settings are expected to accept npx's
arguments. Only npx has been exercised.

### Missing skills

`skills list --global --json` reports every lockfile entry, including skills
whose files are gone. Those come back with `"status": "missing"` and
`"path": null`. The plugin counts a skill as installed only when it has a
path and its status is not `missing`.

The list can also report same-named skills stored for other agents. On
Windows, when `universal` is selected, the plugin additionally requires
`~/.agents/skills/<name>/SKILL.md`. With `claude-code` as well, Claude's
`skills/<name>` must identify the same directory as the universal body.
Claude's configuration directory comes from `CLAUDE_CONFIG_DIR` when set,
or `~/.claude` otherwise. A separate copy or missing junction counts as a
missing installation even when the CLI list reports the name.

macOS keeps the list's answer alone. A Mac can still hold a real copy in
`~/.claude/skills/<name>` from the CLI's copy-mode fallback, described in
[managing skills](../agent-skills/managing-skills.md#cli-pitfalls), and
probing there would rerun `add` on every install. That behavior is
unverified on macOS, so the probe stays Windows-only.

The CLI has no command that restores the global set from its lockfile:
`skills install` restores a project's `skills-lock.json` and has no
`--global` mode. That is why the plugin compares and adds by itself.

## Commands

The plugin runs every CLI command with `$HOME` as the working directory. A
mise shim picks its tool version from the configuration above the working
directory, and the dotbot base directory can be outside `$HOME`, where `npx`
would find no `node` version.

stdin is closed for these commands, as the earlier manual restore did with
`</dev/null`. `--yes` answers the prompts the CLI documents.

After applying the profile links, run only global skill restoration and
updates on Windows with:

```powershell
.\install.ps1 --only plugins skills
```

The shared directive keeps `upgrade: true`, so this restores missing
lockfile entries and updates installed global skills. Private upstreams
need authenticated GitHub access before the first run.

## Effects on the lockfile

`add` and `update` rewrite the lockfile's hashes and timestamps. The installed
lockfile links into the current profile, so each run that adds or updates a
skill leaves `config/<profile>/agents/.skill-lock.json` modified for the
owner to commit. macOS uses a symlink, and Windows uses a file hardlink.

The Windows CLI atomically replaces its installed lockfile, which separates
that hardlink. With `windows_lockfile_source`, the plugin creates a new
hardlink to the updated home lockfile and atomically replaces the profile
path. It does this after success, partial command failure or interruption, and verifies
the final file identity. If the profile source changed during the run, or
the paths no longer identify the same file after repair, the directive
fails and leaves the files for comparison.

The Windows profile requires `XDG_STATE_HOME` to be unset so the CLI uses
`~/.agents/.skill-lock.json`. Running `npx skills` directly bypasses the
plugin's repair. If that separates the files, preserve both generated
copies and choose the desired CLI output before relinking. Do not discard
the updated home lockfile by linking it back to a stale profile copy.
[Windows lockfile recovery](../setting-up-a-machine.md#migrating-a-windows-skill-lockfile)
describes migration and recovery.

A Git checkout that rewrites the profile lockfile also separates the
hardlink. `.gitattributes` keeps that file at LF, the line ending the CLI
writes, so under `core.autocrlf=true` the two copies still match in content
and the comparison shows no difference before relinking.

Skills are installed at their upstream's current head. The lockfile records a
commit per skill, and skills CLI 1.10.1 documents pinning one with
`<source>@<commit>`, but the plugin does not pin, so a restore does not
reproduce an older set.

A private upstream without GitHub access fails its `add`, and the directive
then follows `fail_on_error`.

## Agents

`agents` defaults to `[universal]`, which installs into `~/.agents/skills`.
With skills CLI 1.10.1, `universal` alone does **not** create the links in
`~/.claude/skills`, so Claude Code would not discover the skills. This
repository therefore sets `[claude-code, universal]`, which installs into
`~/.agents/skills` and links each skill from `~/.claude/skills`.
On Windows those per-skill links are CLI-managed junctions, and the skill
bodies stay in the normal home directory.
`claude-code` alone has its own problem; see
[Managing skills](../agent-skills/managing-skills.md#cli-pitfalls).

## Version

`executable.version` defaults to `latest`, so each run uses the newest skills
CLI. Pin it, for example `^1.10`, if a CLI release changes behavior the
plugin depends on, such as the JSON from `list`.
