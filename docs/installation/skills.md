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
    fail_on_error: true
    executable:
      via: npx                   # command that starts the skills CLI
      version: latest            # skills CLI version, written like an npm version: 1.10.1, ^1.10
    lockfile: ~/.agents/.skill-lock.json   # absolute path; optional
    agents:                      # passed to add as --agent
      - universal
    upgrade: true                # also update skills already installed
```

The values shown are the defaults. This repository sets only `agents` to
`[claude-code, universal]`; see [why](#agents).

## Behavior

1. `executable.via` is resolved from `PATH`, then mise's shim directory `~/.local/share/mise/shims`. An absolute path is used as given.
2. The lockfile is read. If it does not exist, the directive fails, which in this repository means the lockfile link was not created. The directive must therefore come after the links.
3. The plugin lists installed global skills with `skills list --global --json` and compares them with the lockfile's entries.
4. For each source with missing skills, it runs one `skills add <source> --global --agent <agents…> --yes --skill <a> --skill <b> …`.
5. With `upgrade: true`, it runs `skills update --global --yes`.
6. Under `--dry-run`, it still lists installed skills, then prints the `add` and `update` commands. The CLI has no dry-run for `update`, so the plugin cannot say what an update would change.

A failed `add` does not stop the plugin: the remaining `add` commands and the
`update` still run, and the directive fails at the end. Unlike the
[mise plugin](./mise.md#behavior), each command here is independent of the
ones before it.

Every CLI invocation has the form `<via> --yes skills@<version> …`. `via` is
expected to accept npx's arguments; only `npx` has been exercised.

### Missing skills

`skills list --global --json` reports every lockfile entry, including skills
whose files are gone. Those come back with `"status": "missing"` and
`"path": null`. The plugin counts a skill as installed only when it has a
path and its status is not `missing`. Treating every listed name as
installed would hide exactly the skills a restore needs.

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

## Effects on the lockfile

`add` and `update` rewrite the lockfile's hashes and timestamps. In this
repository the lockfile is a link into the profile, so every run that adds or
updates a skill leaves `config/<profile>/agents/.skill-lock.json` modified for the
owner to commit. The CLI writes through the link and keeps it a link; this
was checked with skills CLI 1.10.1.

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
`claude-code` alone has its own problem; see
[Managing skills](../agent-skills/managing-skills.md#cli-pitfalls).

## Version

`executable.version` defaults to `latest`, so each run uses the newest skills
CLI. Pin it, for example `^1.10`, if a CLI release changes behavior the
plugin depends on, such as the JSON from `list`.
