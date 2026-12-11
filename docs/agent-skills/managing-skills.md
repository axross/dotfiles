---
type: Procedure
title: Managing skills
description: Restore and change skill sets with the CLI, then record each generated lockfile in its owning source.
---

# Managing skills

The machine owner, or an authorized agent, runs global commands from home or
the checkout. Run every project-scope add, update and remove from this
repository's checkout so the CLI updates this project's bodies and lockfile.
Authenticate Git to the private upstreams before restoration.
Only the maintainer commits the result. Select the [skill set](./skill-sets.md)
first. Fix defects in the upstream repository and reinstall.

## Select the global CLI lockfile

Chezmoi deploys `~/.agents/.skill-lock.json`. The skills CLI instead reads
`$XDG_STATE_HOME/skills/.skill-lock.json` when `XDG_STATE_HOME` is nonempty.
Resolve the actual CLI path before installation, updates or removal. In a
POSIX shell:

```sh
if [ -n "${XDG_STATE_HOME:-}" ]; then
  skills_lock="$XDG_STATE_HOME/skills/.skill-lock.json"
else
  skills_lock="$HOME/.agents/.skill-lock.json"
fi
printf '%s\n' "$skills_lock"
```

In PowerShell:

```powershell
if ($env:XDG_STATE_HOME) {
    $skillsLock = Join-Path $env:XDG_STATE_HOME 'skills/.skill-lock.json'
} else {
    $skillsLock = Join-Path $HOME '.agents/.skill-lock.json'
}
Write-Output $skillsLock
```

If both the home and XDG files already exist and differ, preserve both before
choosing the desired CLI-generated output. Compare their skill names and
sources against the intended machine and actual installations. Place the
chosen generated output at the actual CLI path before running the CLI. When
changing the environment setting, reconcile its old and new files first.

After applying a selected machine's configuration, an unused XDG CLI path can
be seeded from the deployed home lockfile. With `skills_lock` selected above:

```sh
if [ "$skills_lock" != "$HOME/.agents/.skill-lock.json" ] && [ ! -e "$skills_lock" ]; then
  mkdir -p "$(dirname "$skills_lock")"
  cp -n "$HOME/.agents/.skill-lock.json" "$skills_lock"
fi
```

The PowerShell equivalent uses the resolved `$skillsLock`:

```powershell
if ($skillsLock -ne (Join-Path $HOME '.agents/.skill-lock.json') -and -not (Test-Path -LiteralPath $skillsLock)) {
    $null = New-Item -ItemType Directory -Path (Split-Path -Parent $skillsLock) -Force
    Copy-Item -LiteralPath "$HOME/.agents/.skill-lock.json" -Destination $skillsLock
}
```

Use the resolved path for later recovery and recording too. An older home
copy can remain unchanged while the CLI writes the XDG file. The location
selection follows the [skills CLI implementation](https://github.com/vercel-labs/skills/blob/main/src/lock/global.ts).

## Restore global skills

Apply configuration after preserving preexisting lockfile changes. Install
mise's Node and make it available to the shell. Complete
[CLI lockfile selection](#select-the-global-cli-lockfile) before running any
installation command. After reconciling differences, read sources and skill
names from the actual selected CLI lockfile (`$skills_lock` or `$skillsLock`).
On macOS, these commands restore the common set currently recorded for both
Mac machines:

```sh
npx skills add axross/skills --global --agent claude-code universal --yes \
  --skill agent-skill-authoring --skill agent-skill-management \
  --skill conventional-commits --skill product-requirement-document-authoring \
  --skill professional-behavior --skill software-development \
  --skill technical-document-authoring
npx skills add axross/secret-skills --global --agent claude-code universal --yes \
  --skill axross-voice-profile
```

On `pbmb`, also run:

```sh
npx skills add axross/parsable-skills --global --agent claude-code universal --yes \
  --skill parsable-github-operation --skill parsable-jira-operation
```

On Windows, run these PowerShell commands for the two upstreams and all eight
skills. The argument array keeps the public skill list together and uses
PowerShell's native array splatting:

```powershell
mise -C "$HOME" exec -- npx.cmd --version
$commonSkillArgs = @(
    'skills', 'add', 'axross/skills', '--global',
    '--agent', 'claude-code', 'universal', '--yes',
    '--skill', 'agent-skill-authoring', '--skill', 'agent-skill-management',
    '--skill', 'conventional-commits', '--skill', 'product-requirement-document-authoring',
    '--skill', 'professional-behavior', '--skill', 'software-development',
    '--skill', 'technical-document-authoring'
)
mise -C "$HOME" exec -- npx.cmd @commonSkillArgs
mise -C "$HOME" exec -- npx.cmd skills add axross/secret-skills --global --agent claude-code universal --yes --skill axross-voice-profile
```

Use `npx.cmd` after activation too, so PowerShell does not select a script
wrapper subject to its execution policy. Compare these examples against the
lockfile when restoring after later skill changes. `skills install` restores
a project lockfile. To restore this global set, explicitly add its selected
sources and names as above.

The summary must list the requested skills as installed. Confirm each
`~/.agents/skills/<name>/SKILL.md` exists and Claude's per-skill path resolves
to it. Keep `synced/`, which Claude manages, intact. The CLI writes a new
lockfile. Record it before the next chezmoi apply.

## Add a skill

For the global set:

```sh
npx skills add <owner>/<repo> --global --agent claude-code universal --yes --skill <name>
```

For this project's set, first enter its checkout with `chezmoi cd`:

```sh
npx skills add axross/skills --agent claude-code universal --yes --skill <name>
```

On Windows, from this checkout and before PowerShell activation, use
`mise exec -- npx.cmd skills add axross/skills --agent claude-code universal --yes --skill <name>`
for a project add. Repeat `--skill`
for multiple names. Always pass both agents so the CLI creates Claude's link
as well as the universal body.

## Update skills

Update the global set from home or the checkout after resolving its actual
CLI lockfile:

```sh
npx skills update --global --yes
```

For the project set, enter this repository's checkout first:

```sh
chezmoi cd
npx skills update --project --yes
```

Run the applicable command, then check the CLI's report and generated output.
The Windows global form is `mise -C "$HOME" exec -- npx.cmd skills update --global --yes`.
For a project update from this checkout, use
`mise exec -- npx.cmd skills update --project --yes`.

## Remove a skill

For a global skill, resolve the global CLI lockfile, then run:

```sh
npx skills remove --global --yes <name>
```

For a project skill, run from this repository's checkout:

```sh
chezmoi cd
npx skills remove --yes <name>
```

On Windows, use `mise exec -- npx.cmd skills remove --yes <name>` from this
checkout for the project form. Keep the checkout as the working directory for
all project operations. `mise -C "$HOME"` is reserved for the global forms.

## Record a global lockfile

After add, update or remove, compare the actual CLI-written lockfile with
`config/.skill-locks/<machine>.json`. Confirm the chosen
machine with `chezmoi data`. Copy that entire generated JSON file back to its
source, then review its Git diff. For `axmb`, from `chezmoi cd`:

```sh
if [ -n "${XDG_STATE_HOME:-}" ]; then
  skills_lock="$XDG_STATE_HOME/skills/.skill-lock.json"
else
  skills_lock="$HOME/.agents/.skill-lock.json"
fi
cp "$skills_lock" config/.skill-locks/axmb.json
```

For `axpc`, from `chezmoi cd`:

```powershell
if ($env:XDG_STATE_HOME) {
    $skillsLock = Join-Path $env:XDG_STATE_HOME 'skills/.skill-lock.json'
} else {
    $skillsLock = Join-Path $HOME '.agents/.skill-lock.json'
}
Copy-Item -LiteralPath $skillsLock -Destination config/.skill-locks/axpc.json
```

Use the corresponding machine's file. These commands resolve the CLI path
again so they collect the file actually written in the current environment.
If the environment changed since the CLI run, use the path recorded for that
run and compare both locations before copying. Preserve competing output and
source changes before resolving them. Leave
JSON generation to the CLI, and keep changes for another machine on that
machine. `chezmoi re-add` does not overwrite the lockfile template.

After recording the generated output, inspect `chezmoi diff "$HOME/.agents/.skill-lock.json"`.
When the home copy differs, apply that target with
`chezmoi apply -v "$HOME/.agents/.skill-lock.json"`, then run
`chezmoi verify "$HOME/.agents/.skill-lock.json"`. Compare its bytes with the
recorded CLI output as well with `cmp "$skills_lock" "$HOME/.agents/.skill-lock.json"`
in the POSIX shell, or compare `Get-FileHash -Algorithm SHA256` for
`$skillsLock` and `"$HOME/.agents/.skill-lock.json"` in PowerShell.
With XDG state enabled, this updates the
Chezmoi-managed home copy while preserving the CLI's active XDG output.

For a project-scope change, leave `skills-lock.json`, `.agents/skills/` and
`.claude/skills/` together for the maintainer to review and commit. Global
body content stays outside this public repository.

## CLI pitfalls

- Both `claude-code` and `universal` are needed. With `universal` alone, CLI 1.10.1 created no Claude link. With `claude-code` alone, CLI 1.7.4 used a copy instead of the shared body.
- The agent name is `claude-code`. `claude` is rejected.
- Each skill needs its own `--skill`. A comma-separated name matched nothing in the documented CLI versions.
- Bare `npx skills` selects the current CLI release. Recheck its reports after releases, including partial failures that may still rewrite the lockfile.
