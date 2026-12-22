---
type: "Procedure"
title: "Install and manage skills"
description: "Refresh the locked project set, handle upstream renames, verify loading in the active host, and restore, change and record the global set."
---

# Install and manage skills

The [project skill conventions](./skill-conventions.md) describe the canonical
installation, host links, and how to resolve local deviations. [Skill sets](./skill-sets.md)
says which skills each set holds, including the nine in both. The machine owner,
or an authorized agent, runs global commands from home or the checkout.
Run every project-scope add, update and remove from this repository's checkout
so the CLI updates this project's bodies and lockfile. Authenticate Git to the
private upstreams before restoring the global set. The CLI also uses the
machine's `gh` login, as a clone fallback after a Git authentication failure and
for version checks; [CLI pitfalls](#cli-pitfalls) has the details. Fix a skill
defect in its upstream repository and reinstall.

Run the project commands from the repository root. On Windows, run the
PowerShell forms from this checkout with `mise exec -- npx.cmd`; `mise -C "$HOME"`
is reserved for the global forms.

## Install and Refresh

Refresh exactly the skills the project set already manages:

```bash
npx skills add axross/skills --agent claude-code universal --yes \
  $(node -p "Object.keys(require('./skills-lock.json').skills).map(s => '--skill ' + s).join(' ')")
```

In PowerShell, build the same repeated `--skill` list from the lockfile. This
form was not run on Windows here:

```powershell
$skillArgs = (Get-Content -Raw skills-lock.json | ConvertFrom-Json).skills.PSObject.Properties.Name |
    ForEach-Object { '--skill'; $_ }
mise exec -- npx.cmd skills add axross/skills --agent claude-code universal --yes @skillArgs
```

Pass both agents, `claude-code` and `universal`, and omit `--copy`. With
`universal` alone, CLI 1.10.1 created no Claude link. With `claude-code` alone,
CLI 1.7.4 used a copy instead of the shared body. Those are observations, not a
pin. Do not move the directories or create the links by hand: the CLI owns both.

The command above refreshes from upstream's current default branch; the
[revision pinning policy](./skill-conventions.md#revision-pinning) says what
revision that is. A content refresh may name its chosen revision as
`axross/skills#<full-commit-sha>` instead, so the installed revision is the one
the change reviewed. The CLI then also records that revision as each lockfile
entry's `ref`. For a layout-only reinstall, use the same form with a verified
revision matching the installed content. The CLI records that revision in the
lockfile; its hashes must remain unchanged when only the layout changes.

**Do not use `--skill '*'` here.** Against an external source it installs the
library's *entire* catalogue, not the subset in `skills-lock.json`. The command
above derives the list from the lockfile instead, so it stays correct as the
set changes.

Adopting a new skill means naming it explicitly, and `--skill` takes exactly one
skill per flag: repeat the flag (`--skill a --skill b`) rather than passing a
comma-separated list. A comma-separated value matches nothing, installs nothing,
writes no lockfile, and reports an available-skill list that reads like ordinary
help rather than a failure — so a refresh can appear to succeed while doing
nothing at all.

`npx skills` can also fail to resolve the CLI in a fresh container or against a
stale npx cache, aborting with `npm error could not determine executable to
run`, which reads like a broken command rather than a resolution failure. Retry
that one case with an explicit specifier — `npx --yes skills@latest add …` —
rather than pinning `@latest` on every run, which refetches the newest CLI build
each time. No skills CLI version is recorded for this project, so the retry
applies; if a version is later recorded, it replaces the bare `@latest` form.

Every directory under `.agents/skills/` MUST be treated as a generated
artifact and MUST NOT be edited by hand: the next install discards the edit.
For owned-source correction gates and issue-only third-party proposals, follow
`agent-skill-management`'s
[Changes to installed rules](../../../.agents/skills/agent-skill-management/references/installed-rule-changes.md),
under "Route the finding, not an immediate edit" and "Publish a third-party
proposal only with permission". The [Deviations and Gaps section](./skill-conventions.md#deviations-and-gaps) applies
that owner to this project's upstream publication.

The regenerated canonical directories, Claude Code links, and `skills-lock.json`
MUST land together in one change: commit them together on the working branch
and deliver them in the run's pull request, which the maintainer merges. Both skill roots MUST contain exactly the selection in the
lockfile. Verify that each Claude Code entry is a symbolic link to its matching
canonical directory; a successful install alone does not rule out the CLI's copy
fallback when link creation fails. Check the project links with:

```sh
find .claude/skills .agents -type l ! -exec test -e {} \; -print
```

The command prints a broken link and nothing otherwise.

Compare the installed files with the selected upstream revision before treating
a hash-only change as drift.

Never install dependencies inside an installed skill's own directory. The skills
CLI hashes that directory, so an in-place `node_modules` makes the skill read
as modified. Follow each skill's own setup instead, such as the temporary copy
that the Living Project Documentation validators use in
[Check the docs](../documentation.md#check-the-docs). Delete any
`node_modules` left inside an installed skill before a refresh.

After a refresh, reassess affected [active skill exceptions](../../governance/skill-exceptions/index.md) against the installed rules and current implementation. Remove resolved entries and repair their incoming links in the same change. Also reassess [the limits on the review subagent](../../governance/post-push-review.md#limits-on-the-review-subagent): a refresh that changes the installed
[Post-Push Routes That Create a Review Child](../../../.agents/skills/multiagent-orchestration/references/review-sessions.md#post-push-routes-that-create-a-review-child)
reopens that decision.

### Verify the skill loaded in the current session

Installing a skill does not prove a host loaded it. Record these observations
separately for the managed skills being verified:

| Observation | Evidence | Does not prove |
| --- | --- | --- |
| Installation | Installer summary and intended files on disk | Source agreement or host discovery |
| Source agreement | File comparison with the intended upstream revision and lockfile inspection | Which source the host selects |
| Discovery | Current host catalogue entry and reported origin | That the body was loaded |
| Active loading | Current session's load result identifying the selected source and expected body | Another session's loading or compliance |

Before loading, record the intended upstream revision, the canonical installed
path `.agents/skills/<name>/SKILL.md`, and the expected body from that revision.
Resolve symlinks when comparing the host-reported path with the canonical path:
`.claude/skills/<name>` can name the same files, not a competing copy. Compare
the loaded instructions, not only the name or description. A body passage
changed by the refresh helps distinguish new content from a stale body; a
current file read by itself does not establish what the host loaded.

Nine of the sixteen project skills are also installed globally, and Claude Code
runs the personal copy over the project copy of a same-named skill (see
[Skills in both sets](./skill-sets.md#skills-in-both-sets)). For those nine, a
host-reported origin under `~/.claude/skills` or `~/.agents/skills` is the global
copy, not a mismatch with the project copy: record it as the selected source and
compare the loaded body with the global installation's revision instead. To
read the project body, read `.agents/skills/<name>/SKILL.md` by path. Report
which copy a session selected rather than assuming one.

Use the route for the actual host after an authorized refresh:

- **Codex:** Follow the [Codex skills documentation](https://learn.chatgpt.com/codex/build-skills).
  Codex detects skill changes automatically. In the current CLI or IDE session,
  use `/skills` or a `$<skill-name>` mention to explicitly invoke the intended
  skill. Check the selected path and the full `SKILL.md` read associated with
  that invocation in the session's available load/tool evidence. Compare both
  with the intended path and body; the selector entry alone is discovery, not
  active loading. If an update does not appear, restart Codex as its documentation
  directs, then repeat discovery and loading checks in that session. Do not
  invent a Codex reload command or assume every Codex surface exposes the
  CLI/IDE controls or enough load evidence. Which of two same-named skills
  Codex selects is unverified here.
- **Claude Code:** Confirm the selected source and new content in a **fresh**
  session with `/context` and a skill load. The session that changed the tree
  read its skills at startup; a subagent spawned from it does not substitute for
  a fresh host session. This fresh-session procedure is Claude-specific, not a
  reload requirement for Codex.

Report the host/session, skill, intended revision, selected source, reload or
restart result, and loaded-content comparison with evidence locators. If the
host cannot expose the selected source or loaded body, or its supported reload
route is unavailable, report `active loading: unknown` and name the missing
evidence. State that an unexpected or stale skill cannot be ruled out; do not
promote installation or discovery success to active-loading success. Report a
demonstrated wrong source or stale body as a mismatch, not as unknown. For
example, `discovery: verified; active loading: unknown — selected source is
visible, but the loaded body is not exposed` preserves both observations.

Inspect same-name candidates and the host's documented selection rules before
diagnosing a mismatch. Do not change settings or add a duplicate skill tree to
make verification pass. Current-session loading proves neither future loading
nor whether an agent will follow the guidance.

### When Upstream Renames a Skill

The refresh command above breaks on a rename rather than absorbing it: the
lockfile still holds the old name, so the `--skill` list it derives asks the
library for a name that no longer resolves in its catalogue, and the run fails
on that one name instead of refreshing anything. Run the install once by hand
in that case, naming every surviving skill plus the new name explicitly, rather
than deriving the list from the lockfile:

```bash
npx skills add axross/skills --agent claude-code universal --yes \
  --skill <surviving-skill> --skill <surviving-skill> --skill <new-name>
```

Remove the stale skill with the command below rather than deleting its
directory by hand. The CLI is what rewrites `skills-lock.json`, and a directory
removed without it leaves the lockfile still claiming a skill that is no longer
on disk.

Run the rename from a tree whose only uncommitted changes are the install's
result, such as a clean separate checkout. Just before the removal, stage that
result with `git add .agents .claude skills-lock.json`, so that the unstaged
changes afterwards show only what the removal did. Then run:

```bash
npx skills remove <old-name> --agent claude-code universal --yes
```

Keep the skill name before `--agent`, as shown, so the agent list cannot read it
as an agent name (not tested here). Name both agents, the same two that the install command names, as the installed
[Uninstall or Retire](../../../.agents/skills/agent-skill-management/references/uninstall-or-retire.md)
guidance asks. This repository has no top-level `skills/` directory. That
guidance's warnings about an unscoped removal and about a reader the CLI misses
are why the checks below inspect the result, even when the CLI reports success.

1. `.agents/skills/<old-name>` and `.claude/skills/<old-name>` exist neither as
   files nor as links. Check each with `test ! -e` and `test ! -L`.
2. `skills-lock.json` has no entry for `<old-name>`.
3. `git status --porcelain` shows no untracked entry, and
   `git diff --name-status`, which compares the tree with the staged install
   result, lists only deletions of that skill's files and link and the change to
   `skills-lock.json`.

If a path or the lockfile entry persists, resolve what still reads it before
removing anything else, and never edit `skills-lock.json` by hand. If the
removal changed anything else, restore it from the staged install result with
`git restore <path>`, then repeat check 3. If the cleanup still cannot finish,
report it as incomplete.

The rename is not finished at the lockfile. Every repository-side reference to
the old name — a link in `AGENTS.md` or `docs/`, a command that names the skill
and any prose that names it — is carried in the same change, not left for
later. If the skill is also in the global set, restore that set separately
under [Restore global skills](#restore-global-skills) and record its lockfile.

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
On macOS, these commands restore the intended common set of both Mac machines:

```sh
npx skills add axross/skills --global --agent claude-code universal --yes \
  --skill agent-skill-authoring --skill agent-skill-management \
  --skill conventional-commits --skill effective-data-querying \
  --skill loop-engineering --skill multiagent-orchestration \
  --skill product-requirement-document-authoring \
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

On Windows, run these PowerShell commands for the two upstreams and all eleven
skills. The argument array keeps the public skill list together and uses
PowerShell's native array splatting:

```powershell
mise -C "$HOME" exec -- npx.cmd --version
$commonSkillArgs = @(
    'skills', 'add', 'axross/skills', '--global',
    '--agent', 'claude-code', 'universal', '--yes',
    '--skill', 'agent-skill-authoring', '--skill', 'agent-skill-management',
    '--skill', 'conventional-commits', '--skill', 'effective-data-querying',
    '--skill', 'loop-engineering', '--skill', 'multiagent-orchestration',
    '--skill', 'product-requirement-document-authoring',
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
as well as the universal body. A skill added to one set does not install it in
the other; adding a project skill that is also global changes
[the overlap](./skill-sets.md#skills-in-both-sets), so update that page's list.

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
After a project removal, follow the checks in
[When Upstream Renames a Skill](#when-upstream-renames-a-skill).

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
source changes before resolving them. Leave JSON generation to the CLI. `chezmoi re-add` does not overwrite the
lockfile template. Keep changes for another machine on that machine, except for the collection procedure below.

### Collect another machine's CLI output

A lockfile generated by another machine's own CLI may be collected whole from that machine through a remote session
and recorded in the run's pull request. Never regenerate or edit it here. Collection grants no authority to run
anything on another machine. The [standing delivery grant](../../governance/change-authority.md#authorizing-delivery-operations)
covers there only the read-only check and the confirmed post-merge apply; anything else, collection included, still
requires the maintainer's explicit request and a scoped grant.

### Verify recorded output

After recording the generated output, inspect `chezmoi diff "$HOME/.agents/.skill-lock.json"`.
The apply below writes the real home, and before the merge an agent run doesn't
run it: the run leaves the target alone, and the confirmed post-merge apply
settles it, as
[Apply a merged change to each machine](../post-merge-application.md#apply-a-merged-change-to-each-machine)
allows. To update the home copy by hand when it differs, the maintainer applies
that target with
`chezmoi apply -v "$HOME/.agents/.skill-lock.json"`, then runs
`chezmoi verify "$HOME/.agents/.skill-lock.json"`. Compare its bytes with the
recorded CLI output as well with `cmp "$skills_lock" "$HOME/.agents/.skill-lock.json"`
in the POSIX shell, or compare `Get-FileHash -Algorithm SHA256` for
`$skillsLock` and `"$HOME/.agents/.skill-lock.json"` in PowerShell.
With XDG state enabled, this updates the
Chezmoi-managed home copy while preserving the CLI's active XDG output.

For a project-scope change, commit `skills-lock.json`, `.agents/skills/` and
`.claude/skills/` together on the working branch and deliver them in the run's
pull request, which the maintainer merges. Global body content stays outside this
public repository.

## CLI pitfalls

- Both `claude-code` and `universal` are needed. With `universal` alone, CLI 1.10.1 created no Claude link. With `claude-code` alone, CLI 1.7.4 used a copy instead of the shared body.
- The agent name is `claude-code`. `claude` is rejected.
- Each skill needs its own `--skill`. A comma-separated name matched nothing in the documented CLI versions.
- Bare `npx skills` selects the current CLI release. Recheck its reports after releases, including partial failures that may still rewrite the lockfile.
- CLI 1.11.0 `check --global`, and the check phase of `update`, read GitHub unauthenticated first and, only on a 401, 404 or rate-limit 403, retry with `GITHUB_TOKEN` or `GH_TOKEN` (the first one set), then through `gh api` with the machine's stored `gh` login. On 2026-12-15 `check --global` reached the private upstreams without an exported token on `axmb`, `pbmb` and `axpc`.
- An install by `add` or `update` clones with Git first, through Git's credential helper, and falls back to `gh repo clone` and then SSH only after an authentication failure; a helper that hangs times out instead of falling back (read from the 1.11.0 source). A private `add` was not exercised.
- `git ls-remote` of the private upstreams through Git's credential helper hung under an agent shell on `axmb` and failed on `axpc` on 2026-12-15.
