---
type: Procedure
title: Managing skills
description: Add, update or remove a skill in the global or project skill set with the skills CLI, and avoid its known pitfalls.
---

# Managing skills

The machine's owner, or an agent working for them, runs these commands from
the repository root. Only the owner commits the result. First decide which [skill set](./skill-sets.md) the
skill belongs to. A skill defect is fixed in its upstream repository and then
reinstalled; an installed copy is never edited by hand.

## Add a skill

Global set, on the machine whose profile should have it:

```sh
npx skills add <owner>/<repo> --global --agent claude-code universal --yes --skill <name>
```

Project set:

```sh
npx skills add axross/skills --agent claude-code universal --yes --skill <name>
```

The skill was added when the CLI's summary lists it under `Installed`. For
the global set, `~/.claude/skills/<name>` is a link into `~/.agents/skills/`.
For the project set, `.claude/skills/<name>` is a link to
`../../.agents/skills/<name>`.

## Update skills

- Global set on macOS: `./install.sh`, or `npx skills update --global --yes` alone.
- Global set on Windows: `.\install.ps1 --only plugins skills`, which also restores missing skills from the profile lockfile and keeps its hardlink. Running `npx skills update --global --yes` alone needs the [Windows lockfile step](#windows-lockfile-after-a-direct-cli-command) afterwards.
- Project set: `npx skills update --project --yes`.

## Remove a skill

Global set:

```sh
npx skills remove --global --yes <name>
```

Project set:

```sh
npx skills remove --yes <name>
```

## Check the result

Every add, update or remove rewrites a lockfile. The owner reviews the
changes with `git status` and commits:

- for the global set, `config/<profile>/agents/.skill-lock.json`;
- for the project set, `skills-lock.json` together with `.agents/skills/` and `.claude/skills/`.

On Windows, `~/.agents/.skill-lock.json` is a hardlink to the `axpc` profile's
lockfile. The installer repairs the hardlink only after the CLI commands it
runs itself. Every direct global `npx skills add`, `update` or `remove`
replaces the home file and separates the hardlink, so finish it with the
step below.

### Windows lockfile after a direct CLI command

When the profile copy has no uncommitted changes, adopt the CLI's new home
lockfile into the profile from the repository root:

```powershell
$homeLock = Join-Path $HOME '.agents/.skill-lock.json'
$profileLock = 'config/axpc/agents/.skill-lock.json'
git diff --quiet HEAD -- $profileLock
if ($LASTEXITCODE -ne 0) { throw 'The profile lockfile has uncommitted changes; use the Windows lockfile recovery instead.' }
Remove-Item -LiteralPath $profileLock
New-Item -ItemType HardLink -Path $profileLock -Target $homeLock | Out-Null
```

Git still holds the replaced profile copy, so nothing is lost. `git diff`
then shows the CLI's changes for the owner to commit, and
`.\install.ps1 --only create link --dry-run` reports the link as existing.
When the profile copy has uncommitted changes, both copies matter:
[Windows lockfile recovery](../setting-up-a-machine.md#migrating-a-windows-skill-lockfile)
preserves both and selects the desired CLI output before restoring the link.

## CLI pitfalls

- **Pass both agents.** With `--agent claude-code` alone, CLI 1.7.4 had a single target directory and silently switched to copy mode, leaving a real directory in `~/.claude/skills/` instead of a link. With `--agent universal` alone, CLI 1.10.1 creates no `~/.claude/skills/` link at all.
- **The agent name is `claude-code`.** The CLI rejects `claude` and writes nothing.
- **One skill per `--skill`.** Repeat the flag for several skills. A comma-separated value matches no skill, and the CLI answers with the list of available skills instead of an error.
- **`npx skills` always runs the newest CLI.** Behavior described here was observed with the versions named in each item; recheck it after a CLI release.
