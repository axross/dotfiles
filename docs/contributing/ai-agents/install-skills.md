---
type: "Procedure"
title: "Install and manage skills"
description: "Refresh the locked project set, handle upstream renames, verify loading in the active host, and switch, restore, change and record the global set."
---

# Install and manage skills

The [project skill conventions](./skill-conventions.md) describe the canonical
installation, host links, and how to resolve local deviations. [Skill sets](./skill-sets.md)
says which skills each set holds, including the four in both. Ongoing
coordination on `axmb` uses the global `work-coordination` skill. Any remaining
`pm` copy follows the separately confirmed
[retirement procedure](../../installation/install-command.md#retire-pm-on-axmb);
no skills CLI operation installs, updates, switches or removes it. The machine owner,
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

Four of the sixteen project skills are also installed globally, and Claude Code
runs the personal copy over the project copy of a same-named skill (see
[Skills in both sets](./skill-sets.md#skills-in-both-sets)). For those four, a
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
later. If the skill is also in the global set, change that set separately with
its own add and removal, and [record its lockfile](#record-a-global-lockfile).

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

## Switch a machine's global skills

A change of the recorded global skills reaches a machine together with the files
that name them, in one short sequence. It serves any change of
`config/.skill-locks/<machine>.json`. Use it in place of a single apply whenever
[the comparison](#run-the-switch) finds a skill to install or remove, even when
the checkout already holds the commit: after a merge, in a handoff and for an
apply by hand. It also finds and repairs a machine where a full apply brought the
new files and lockfile without the skills. When the skills match and only the
lockfile's bytes differ, run step 5 alone. A machine whose own CLI change was
recorded and committed shows no difference and applies as usual. First setup of a new machine
is not part of this: it applies first and then
[restores the skills](#restore-global-skills).

Old and new skills exist side by side only between steps 2 and 4, so no skill
that a file on the machine names is missing at any point. A session that is
already running keeps the old agreement; restart it afterwards.

Installing and removing skills, replacing the lockfile and starting a session to
check loading are outside the standing delivery grant. An agent does them only
where the maintainer's confirmation names them for that machine, as
[Confirm before applying](../post-merge-application.md#confirm-before-applying)
sets out.

The commands install with skills CLI 1.12.2 from the commit that each lockfile
entry records. A skill from a private upstream that differs needs authenticated
GitHub access. They read the names and commits from the recorded lockfile, so
they name no skill.

### Define the commands

These commands read and write only the home lockfile, so `XDG_STATE_HOME` MUST
be unset, and they stop when it is set. Where a machine sets it, reconcile first,
as [Select the global CLI lockfile](#select-the-global-cli-lockfile) sets out:
keep a copy of both lockfiles, put the CLI output that matches the installed
skills at the home path and record it if it is new, then unset the variable in
the shell that runs these commands. When they have finished, copy the home
lockfile to the XDG path, which the CLI reads again once the variable is set.

Define these in the shell that runs them. A shell tool that keeps no state
between calls defines them again at the top of each call. Each definition prints
a new scratch directory, which holds only a throwaway repository for hashing
installed folders. When the switch ends or stops,
[remove each one](#remove-the-scratch-directories)
by the path it printed. `skill_ref` or `$skillRef` names the commit whose
recorded lockfile is the goal, the managed checkout's `HEAD` unless a step sets
another. The commands compare with committed lockfiles, so they stop while the
checkout's own lockfile for this machine has uncommitted changes. Commit a
recorded CLI change first; otherwise the switch would undo it.

On `axmb` and `pbmb`, in Bash or Zsh, with `jq`:

```sh
skill_ref=HEAD
skill_machine=$(chezmoi data --format json </dev/null | jq -r .machine)
skill_lock="$HOME/.agents/.skill-lock.json"
claude_skills="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/skills"
skill_tmp=$(mktemp -d "${TMPDIR:-/tmp}/dotfiles-skills.XXXXXXXX") &&
  git init -q --bare "$skill_tmp" &&
  printf 'Scratch directory: %s\n' "$skill_tmp"
[ -z "${XDG_STATE_HOME:-}" ] || echo 'XDG_STATE_HOME is set: stop'

require_lockfiles() {
  [ -z "${XDG_STATE_HOME:-}" ] || { echo 'XDG_STATE_HOME is set: stop' >&2; return 1; }
  chezmoi git -- diff --quiet HEAD -- "config/.skill-locks/${skill_machine}.json" </dev/null 2>/dev/null ||
    { echo 'the recorded lockfile has uncommitted changes or cannot be read: stop' >&2; return 1; }
}
lock_entries() {
  jq -r '.skills | to_entries[] | [.key, .value.source, .value.commit, .value.skillFolderHash] | @tsv'
}
recorded_entries() {
  local text
  text=$(chezmoi git -- --no-pager show "${1}:config/.skill-locks/${skill_machine}.json" </dev/null) &&
    lock_entries <<<"$text"
}
history_entries() {
  local commits commit
  commits=$(chezmoi git -- --no-pager log --format=%H HEAD "$skill_ref" -- "config/.skill-locks/${skill_machine}.json" </dev/null) &&
    [ -n "$commits" ] || return 1
  while IFS= read -r commit; do recorded_entries "$commit" || return 1; done <<<"$commits"
}
folder_hash() {
  rm -f "$skill_tmp/index"
  git -C "$1" --git-dir="$skill_tmp" --work-tree="$1" -c core.bare=false -c core.autocrlf=false add -A . &&
    git --git-dir="$skill_tmp" write-tree
}
skills_to_install() {
  local want have name repo commit tree found
  require_lockfiles || return 1
  want=$(recorded_entries "$skill_ref") && [ -n "$want" ] || return 1
  have=$([ ! -f "$skill_lock" ] || lock_entries <"$skill_lock") || return 1
  while IFS=$'\t' read -r name repo commit tree; do
    found=
    [ ! -d "$HOME/.agents/skills/$name" ] || found=$(folder_hash "$HOME/.agents/skills/$name") || return 1
    if [ "$found" != "$tree" ] || [ ! -r "$claude_skills/$name/SKILL.md" ] ||
      ! grep -qxF -- "$(printf '%s\t%s\t%s\t%s' "$name" "$repo" "$commit" "$tree")" <<<"$have"; then
      printf '%s\t%s\t%s\n' "$repo" "$commit" "$name"
    fi
  done <<<"$want"
}
skills_to_remove() {
  local want earlier name
  require_lockfiles || return 1
  want=$(recorded_entries "$skill_ref") && [ -n "$want" ] || return 1
  earlier=$(history_entries) || return 1
  while IFS= read -r name; do
    if cut -f1 <<<"$want" | grep -qxF -- "$name"; then continue; fi
    if [ -e "$HOME/.agents/skills/$name" ] || [ -L "$HOME/.agents/skills/$name" ] ||
      [ -e "$claude_skills/$name" ] || [ -L "$claude_skills/$name" ] ||
      jq -e --arg name "$name" '.skills | has($name)' "$skill_lock" >/dev/null 2>&1; then
      printf '%s\n' "$name"
    fi
  done <<<"$(cut -f1 <<<"$earlier" | sort -u)"
}
compare_skills() {
  local add drop
  add=$(skills_to_install) && drop=$(skills_to_remove) || { echo 'comparison failed: stop'; return 1; }
  [ -z "$add" ] || awk -F'\t' '{ print "install " $3 " from " $1 "#" $2 }' <<<"$add"
  [ -z "$drop" ] || sed 's/^/remove /' <<<"$drop"
  [ -n "$add$drop" ] && return 0
  echo 'skills match'
  [ "$(chezmoi git -- rev-parse "${skill_ref}:config/.skill-locks/${skill_machine}.json" </dev/null)" = \
    "$(chezmoi git -- hash-object --no-filters "$skill_lock" </dev/null)" ] || echo 'lockfile bytes differ'
}
install_skills() {
  local add groups repo commit name
  add=$(skills_to_install) || return 1
  [ -n "$add" ] || { echo 'nothing to install'; return 0; }
  groups=$(cut -f1,2 <<<"$add" | sort -u)
  while IFS=$'\t' read -r repo commit; do
    set --
    while IFS= read -r name; do set -- "$@" --skill "$name"; done \
      <<<"$(awk -F'\t' -v repo="$repo" -v commit="$commit" '$1 == repo && $2 == commit { print $3 }' <<<"$add")"
    (cd "$HOME" && npx --yes skills@1.12.2 add "$repo#$commit" --global --agent claude-code universal --yes "$@" </dev/null) || return 1
  done <<<"$groups"
}
check_skills() {
  local want left name rest bad=
  left=$(skills_to_install) && want=$(recorded_entries "$skill_ref") && [ -n "$want" ] || return 1
  [ -z "$left" ] || { awk -F'\t' '{ print "still differs: " $3 }' <<<"$left"; bad=1; }
  while IFS=$'\t' read -r name rest; do
    { [ -r "$HOME/.agents/skills/$name/SKILL.md" ] && [ -r "$claude_skills/$name/SKILL.md" ]; } ||
      { echo "SKILL.md unreadable: $name"; bad=1; }
  done <<<"$want"
  [ -z "$bad" ] && echo 'recorded skills are installed'
}
apply_all_but_lockfile() {
  local list target
  require_lockfiles || return 1
  list=$(chezmoi managed --include=files,dirs,symlinks </dev/null) || return 1
  set --
  while IFS= read -r target; do
    case "$target" in '' | .agents/.skill-lock.json) ;; *) set -- "$@" "$HOME/$target" ;; esac
  done <<<"$list"
  [ "$#" -gt 0 ] && chezmoi apply --recursive=false "$@"
}
remove_retired_skills() {
  local drop name
  check_skills >/dev/null || { echo 'recorded skills are not all installed: stop'; return 1; }
  drop=$(skills_to_remove) || return 1
  [ -n "$drop" ] || { echo 'nothing to remove'; return 0; }
  set --
  while IFS= read -r name; do set -- "$@" "$name"; done <<<"$drop"
  (cd "$HOME" && npx --yes skills@1.12.2 remove "$@" --global --agent claude-code universal --yes </dev/null) || return 1
  drop=$(skills_to_remove) || return 1
  [ -z "$drop" ] && echo 'removed' || { sed 's/^/still there: /' <<<"$drop"; return 1; }
}
restore_recorded_lockfile() {
  local want have
  require_lockfiles || return 1
  want=$(recorded_entries "$skill_ref") && [ -n "$want" ] && have=$(lock_entries <"$skill_lock") || return 1
  { [ "$(sort <<<"$want")" = "$(sort <<<"$have")" ] &&
    jq -e 'all(.skills[]; .ref == null or .ref == .commit)' "$skill_lock" >/dev/null; } ||
    { echo 'lockfile differs from the record: stop'; return 1; }
  cp "$(chezmoi source-path </dev/null)/.skill-locks/${skill_machine}.json" "$skill_lock" &&
    chezmoi apply --no-tty --recursive=false "$skill_lock" </dev/null &&
    chezmoi verify "$skill_lock" </dev/null && echo 'lockfile recorded'
}
unexpected_lock_entries() {
  local known have entry bad=
  require_lockfiles || return 1
  known=$(history_entries) && [ -n "$known" ] && have=$(lock_entries <"$skill_lock") && [ -n "$have" ] ||
    { echo 'check failed: stop'; return 1; }
  while IFS= read -r entry; do
    grep -qxF -- "$entry" <<<"$known" || { echo "unexpected: $entry"; bad=1; }
  done <<<"$have"
  [ -z "$bad" ] && echo 'home lockfile is expected' || { echo 'home lockfile is unexpected: stop'; return 1; }
}
go_back_to() {
  local skill_ref goal="$skill_tmp/goal.json" file="config/.skill-locks/${skill_machine}.json" old now left
  require_lockfiles || return 1
  skill_ref=$(chezmoi git -- rev-parse --verify --quiet "$1^{commit}" </dev/null) ||
    { echo "not a commit: $1: stop"; return 1; }
  old=$(chezmoi git -- rev-parse "${skill_ref}:${file}" </dev/null) &&
    now=$(chezmoi git -- rev-parse "HEAD:${file}" </dev/null) &&
    chezmoi git -- --no-pager show "${skill_ref}:${file}" </dev/null >"$goal" &&
    jq -e '.skills | type == "object" and length > 0' "$goal" >/dev/null ||
    { echo 'cannot read the lockfile to go back to: stop'; return 1; }
  [ "$old" != "$now" ] || { echo 'that commit records what HEAD records: stop'; return 1; }
  install_skills && check_skills && remove_retired_skills && cp "$goal" "$skill_lock" || return 1
  left=$(compare_skills)
  printf '%s\n' "$left"
  [ "$left" = 'skills match' ]
}
```

On `axpc`, in PowerShell 7.4 or later:

```powershell
$skillRef = 'HEAD'
$skillMachine = (chezmoi data --format json | ConvertFrom-Json).machine
if ($LASTEXITCODE -ne 0 -or -not $skillMachine) { 'chezmoi data failed: stop' }
$skillLock = Join-Path $HOME '.agents/.skill-lock.json'
$claudeHome = if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { Join-Path $HOME '.claude' }
$claudeSkills = Join-Path $claudeHome 'skills'
$skillTmp = Join-Path ([IO.Path]::GetTempPath()) ('dotfiles-skills.' + [guid]::NewGuid().ToString('N'))
git init -q --bare $skillTmp
if ($LASTEXITCODE -eq 0) { "Scratch directory: $skillTmp" } else { 'git init failed: stop' }
if ($env:XDG_STATE_HOME) { 'XDG_STATE_HOME is set: stop' }

function Assert-Lockfile {
    if ($env:XDG_STATE_HOME) { throw 'XDG_STATE_HOME is set: stop' }
    chezmoi git -- diff --quiet HEAD -- "config/.skill-locks/$skillMachine.json" 2>$null
    if ($LASTEXITCODE -ne 0) { throw 'the recorded lockfile has uncommitted changes or cannot be read: stop' }
}
function Get-LockEntry([string]$Json) {
    foreach ($skill in (ConvertFrom-Json -InputObject $Json).skills.PSObject.Properties) {
        @($skill.Name, $skill.Value.source, $skill.Value.commit, $skill.Value.skillFolderHash) -join "`t"
    }
}
function Get-RecordedEntry([string]$Ref) {
    $text = chezmoi git -- --no-pager show "${Ref}:config/.skill-locks/$skillMachine.json"
    if ($LASTEXITCODE -ne 0 -or -not $text) { throw "cannot read the lockfile recorded at $Ref" }
    Get-LockEntry ($text -join "`n")
}
function Get-HistoryEntry {
    $commits = chezmoi git -- --no-pager log --format=%H HEAD $skillRef -- "config/.skill-locks/$skillMachine.json"
    if ($LASTEXITCODE -ne 0 -or -not $commits) { throw 'cannot read the lockfile history' }
    foreach ($commit in $commits) { Get-RecordedEntry $commit }
}
function Get-HomeEntry {
    if (Test-Path -LiteralPath $skillLock) { Get-LockEntry (Get-Content -Raw -LiteralPath $skillLock) }
}
function Test-SkillFolder([string]$Name, [string]$Tree) {
    $dir = Join-Path $HOME ".agents/skills/$Name"
    if (-not (Test-Path -LiteralPath $dir -PathType Container)) { return $false }
    Remove-Item -LiteralPath (Join-Path $skillTmp 'index') -ErrorAction SilentlyContinue
    git -C $dir --git-dir=$skillTmp --work-tree=$dir -c core.bare=false -c core.autocrlf=true -c core.safecrlf=false add -A .
    if ($LASTEXITCODE -ne 0) { throw "cannot hash $Name" }
    $scripts = @(Get-ChildItem -LiteralPath $dir -Recurse -File -Force |
        Where-Object { (@(Get-Content -LiteralPath $_.FullName -AsByteStream -TotalCount 2) -join ',') -eq '35,33' } |
        ForEach-Object { [IO.Path]::GetRelativePath($dir, $_.FullName).Replace('\', '/') })
    foreach ($mask in 0..((1 -shl $scripts.Count) - 1)) {
        for ($i = 0; $i -lt $scripts.Count; $i++) {
            $mode = if ($mask -band (1 -shl $i)) { '+x' } else { '-x' }
            git -C $dir --git-dir=$skillTmp --work-tree=$dir update-index "--chmod=$mode" -- $scripts[$i]
            if ($LASTEXITCODE -ne 0) { throw "cannot hash $Name" }
        }
        $hash = git --git-dir=$skillTmp write-tree
        if ($LASTEXITCODE -ne 0) { throw "cannot hash $Name" }
        if ($hash -ceq $Tree) { return $true }
    }
    $false
}
function Get-SkillToInstall {
    Assert-Lockfile
    $want = @(Get-RecordedEntry $skillRef)
    $have = @(Get-HomeEntry)
    foreach ($entry in $want) {
        $name, $source, $commit, $tree = $entry -split "`t"
        $linked = Test-Path -LiteralPath (Join-Path $claudeSkills "$name/SKILL.md")
        if ($linked -and (Test-SkillFolder $name $tree) -and $have -ccontains $entry) { continue }
        [pscustomobject]@{ Source = $source; Commit = $commit; Name = $name }
    }
}
function Get-SkillToRemove {
    Assert-Lockfile
    $keep = @(Get-RecordedEntry $skillRef | ForEach-Object { ($_ -split "`t")[0] })
    $earlier = @(Get-HistoryEntry | ForEach-Object { ($_ -split "`t")[0] } | Sort-Object -Unique)
    $locked = @(Get-HomeEntry | ForEach-Object { ($_ -split "`t")[0] })
    foreach ($name in $earlier) {
        if ($keep -ccontains $name) { continue }
        $folder = Get-Item -LiteralPath (Join-Path $HOME ".agents/skills/$name") -Force -ErrorAction SilentlyContinue
        $link = Get-Item -LiteralPath (Join-Path $claudeSkills $name) -Force -ErrorAction SilentlyContinue
        if ($folder -or $link -or $locked -ccontains $name) { $name }
    }
}
function Compare-SkillSet {
    $ErrorActionPreference = 'Stop'
    $add = @(Get-SkillToInstall)
    $drop = @(Get-SkillToRemove)
    $add | ForEach-Object { "install $($_.Name) from $($_.Source)#$($_.Commit)" }
    $drop | ForEach-Object { "remove $_" }
    if ($add.Count -or $drop.Count) { return }
    'skills match'
    $recorded = chezmoi git -- rev-parse "${skillRef}:config/.skill-locks/$skillMachine.json"
    if ($LASTEXITCODE -ne 0) { throw 'cannot read the recorded lockfile: stop' }
    $actual = chezmoi git -- hash-object --no-filters $skillLock
    if ($LASTEXITCODE -ne 0) { throw 'cannot read the home lockfile: stop' }
    if ($recorded -cne $actual) { 'lockfile bytes differ' }
}
function Install-RecordedSkill {
    $ErrorActionPreference = 'Stop'
    $add = @(Get-SkillToInstall)
    if (-not $add.Count) { return 'nothing to install' }
    foreach ($group in ($add | Group-Object Source, Commit)) {
        $first = $group.Group[0]
        $argv = @('skills@1.12.2', 'add', "$($first.Source)#$($first.Commit)", '--global', '--agent', 'claude-code', 'universal', '--yes')
        foreach ($skill in $group.Group) { $argv += '--skill', $skill.Name }
        $null | mise -C "$HOME" exec -- npx.cmd --yes @argv
        if ($LASTEXITCODE -ne 0) { throw 'skills add failed: stop' }
    }
}
function Test-RecordedSkill {
    $ErrorActionPreference = 'Stop'
    $bad = @(Get-SkillToInstall | ForEach-Object { "still differs: $($_.Name)" })
    foreach ($entry in @(Get-RecordedEntry $skillRef)) {
        $name = ($entry -split "`t")[0]
        foreach ($root in (Join-Path $HOME '.agents/skills'), $claudeSkills) {
            try { $null = Get-Content -LiteralPath (Join-Path $root "$name/SKILL.md") -TotalCount 1 -ErrorAction Stop }
            catch { $bad += "SKILL.md unreadable: $name under $root" }
        }
    }
    if ($bad.Count) { $bad; throw 'recorded skills are not all installed: stop' }
    'recorded skills are installed'
}
function Invoke-ApplyExceptLockfile {
    $ErrorActionPreference = 'Stop'
    Assert-Lockfile
    $list = chezmoi managed --include=files,dirs,symlinks
    if ($LASTEXITCODE -ne 0) { throw 'listing failed: stop' }
    $targets = @($list | Where-Object { $_ -and $_ -cne '.agents/.skill-lock.json' } |
        ForEach-Object { Join-Path $HOME $_ })
    if (-not $targets.Count) { throw 'no targets: stop' }
    chezmoi apply --recursive=false @targets
    if ($LASTEXITCODE -ne 0) { throw 'apply failed: stop' }
}
function Remove-RetiredSkill {
    $ErrorActionPreference = 'Stop'
    $null = Test-RecordedSkill
    $drop = @(Get-SkillToRemove)
    if (-not $drop.Count) { return 'nothing to remove' }
    $null | mise -C "$HOME" exec -- npx.cmd --yes skills@1.12.2 remove @drop --global --agent claude-code universal --yes
    if ($LASTEXITCODE -ne 0) { throw 'skills remove failed: stop' }
    $left = @(Get-SkillToRemove)
    if ($left.Count) { $left | ForEach-Object { "still there: $_" }; throw 'stop' }
    'removed'
}
function Restore-RecordedLockfile {
    $ErrorActionPreference = 'Stop'
    Assert-Lockfile
    $want = @(Get-RecordedEntry $skillRef | Sort-Object)
    $have = @(Get-HomeEntry | Sort-Object)
    $moved = @((Get-Content -Raw -LiteralPath $skillLock | ConvertFrom-Json).skills.PSObject.Properties.Value |
        Where-Object { $_.ref -and $_.ref -cne $_.commit })
    if (($want -join "`n") -cne ($have -join "`n") -or $moved.Count) { throw 'lockfile differs from the record: stop' }
    $sourceDir = chezmoi source-path
    if ($LASTEXITCODE -ne 0 -or -not $sourceDir) { throw 'cannot find the source directory: stop' }
    Copy-Item -LiteralPath (Join-Path $sourceDir ".skill-locks/$skillMachine.json") -Destination $skillLock
    $null | chezmoi apply --no-tty --recursive=false $skillLock
    if ($LASTEXITCODE -ne 0) { throw 'apply failed: stop' }
    $null | chezmoi verify $skillLock
    if ($LASTEXITCODE -ne 0) { throw 'verify failed: stop' }
    'lockfile recorded'
}
function Test-HomeLockfile {
    $ErrorActionPreference = 'Stop'
    Assert-Lockfile
    $known = @(Get-HistoryEntry)
    $have = @(Get-HomeEntry)
    if (-not $have.Count) { throw 'check failed: stop' }
    $unexpected = @($have | Where-Object { $known -cnotcontains $_ })
    if ($unexpected.Count) { $unexpected | ForEach-Object { "unexpected: $_" }; throw 'home lockfile is unexpected: stop' }
    'home lockfile is expected'
}
function Undo-SkillSwitch([string]$Commit) {
    $ErrorActionPreference = 'Stop'
    Assert-Lockfile
    $skillRef = chezmoi git -- rev-parse --verify --quiet "$Commit^{commit}"
    if ($LASTEXITCODE -ne 0 -or -not $skillRef) { throw "not a commit: ${Commit}: stop" }
    $path = "config/.skill-locks/$skillMachine.json"
    $old = chezmoi git -- rev-parse "${skillRef}:$path"
    if ($LASTEXITCODE -ne 0) { throw 'cannot read the lockfile to go back to: stop' }
    $now = chezmoi git -- rev-parse "HEAD:$path"
    if ($LASTEXITCODE -ne 0) { throw 'cannot read the lockfile of HEAD: stop' }
    if ($old -ceq $now) { throw 'that commit records what HEAD records: stop' }
    $goal = Join-Path $skillTmp 'goal.json'
    chezmoi git -- --no-pager show "${skillRef}:$path" > $goal
    if ($LASTEXITCODE -ne 0) { throw 'cannot read the lockfile to go back to: stop' }
    $skills = (Get-Content -Raw -LiteralPath $goal | ConvertFrom-Json).skills
    if (-not $skills -or -not @($skills.PSObject.Properties).Count) { throw 'that lockfile holds no skills: stop' }
    Install-RecordedSkill
    Test-RecordedSkill
    Remove-RetiredSkill
    Copy-Item -LiteralPath $goal -Destination $skillLock
    $left = @(Compare-SkillSet)
    $left
    if (($left -join ';') -cne 'skills match') { throw 'still differs after going back: stop' }
}
```

The PowerShell folder check differs in two ways. Git for Windows can check skills
out with CRLF line ends, so it converts them back before hashing. Windows keeps
no executable bit, so it tries both file modes for each file that starts with
`#!`; a match with the recorded folder hash still means identical contents.
A switch on `axpc` ran `Compare-SkillSet`, `Install-RecordedSkill`,
`Test-RecordedSkill`, `Test-HomeLockfile`, `Remove-RetiredSkill` and
`Restore-RecordedLockfile` natively in PowerShell 7.6.6 on 2026-12-24, and the
CLI's junctions worked. `Undo-SkillSwitch`, `Invoke-ApplyExceptLockfile`, the
deletion of a leftover link and the Windows blocks under
[When Hermes Agent holds a retired skill](#when-hermes-agent-holds-a-retired-skill)
and [Remove the scratch directories](#remove-the-scratch-directories) have not
run on native Windows.

### Run the switch

Run one command at a time, and stop on a failure or unexplained output.

| Step | macOS | Windows |
| --- | --- | --- |
| Compare | `compare_skills` | `Compare-SkillSet` |
| 2. Install | `install_skills`, then `check_skills` | `Install-RecordedSkill`, then `Test-RecordedSkill` |
| 3. Apply the other files, by hand | `apply_all_but_lockfile` | `Invoke-ApplyExceptLockfile` |
| 4. Remove | `remove_retired_skills` | `Remove-RetiredSkill` |
| 5. Record the lockfile | `restore_recorded_lockfile` | `Restore-RecordedLockfile` |
| Judge a rewritten home lockfile | `unexpected_lock_entries` | `Test-HomeLockfile` |
| [Go back](#go-back) | `go_back_to` | `Undo-SkillSwitch` |

1. **Update and preview.** Bring the managed checkout to the commit and preview
   the apply: the machine, a clean checkout, no drift. An agent follows
   [Post-merge application](../post-merge-application.md#switch-the-global-skills-with-the-change)
   up to and including its preview; a person follows the first three steps of
   [Apply dotfiles to a machine](../../../README.md#apply-dotfiles-to-a-machine),
   and keeps the commit that its second step prints before the pull, because
   [Go back](#go-back) needs it. Then define the commands, which MUST NOT report that `XDG_STATE_HOME` is set,
   because the sequence works only on the home lockfile
   ([Select the global CLI lockfile](#select-the-global-cli-lockfile)). Run the
   comparison. It lists each skill whose installed folder or lockfile entry
   differs from the recorded lockfile or that Claude Code's link does not reach,
   and each skill that an earlier recorded
   lockfile of this machine listed, the goal one does not, and that is still
   there as a folder, link or lockfile entry.
2. **Install the missing and changed skills.** New names now stand beside the old
   ones, so the old files still resolve. The check MUST print that the recorded
   skills are installed: each lockfile entry matches the recorded commit and
   folder hash, and each `SKILL.md` can be read in `~/.agents/skills/` and
   through Claude Code's link. A 64-character folder hash in the home lockfile
   means that the CLI could not ask GitHub for the folder's hash, for example
   because the limit for requests without a login was spent. The check then
   reports a difference although the folder is right: check `gh auth status`,
   then run this step again. If this step fails otherwise, see
   [Go back](#go-back).
3. **Apply every changed target except the lockfile,** by name.
   Every operation that can write Claude Code or Codex settings follows the
   [common settings precautions](../../installation/install-command.md#apply-settings-while-clients-are-running).
   Record each write as started with its original input, expected-output and
   access evidence. Compare inputs immediately before it and saved expected
   output and access immediately afterwards, recording successful checks before
   continuing, even when final verification waits for step 6. An agent follows
   the Codex case of post-merge application. Every skill that the new files name
   is now installed. An apply by name skips the changes that
   [post-merge application lists](../post-merge-application.md#apply-and-verify-the-other-files);
   a person applies those with `chezmoi apply` after step 5. That full apply
   can write both settings files again. Back up, render and save one target's
   variables before starting the next. Repeat the immediate comparisons for both.
4. **Remove the retired skills.** A name that stays listed as `still there:` with
   no folder in `~/.agents/skills/` and no lockfile entry is left only as a link,
   which the CLI does not find. The maintainer deletes that link, or the agent
   once the maintainer agrees to that deletion, and then this step runs again. Do
   it only when the first line prints a target in the `.agents` skills folder; anything
   else, such as a real folder, stops the switch. On macOS:

   ```sh
   readlink "$claude_skills/NAME"
   rm "$claude_skills/NAME"
   ```

   On `axpc`:

   ```powershell
   (Get-Item -LiteralPath (Join-Path $claudeSkills 'NAME') -Force).Target
   (Get-Item -LiteralPath (Join-Path $claudeSkills 'NAME') -Force).Delete()
   ```

   A listed name whose folder is still there is another case. Clear any leftover
   link as above and run this step again first, then see
   [When Hermes Agent holds a retired skill](#when-hermes-agent-holds-a-retired-skill).

5. **Record the lockfile.** The command checks that the CLI's lockfile names the
   same skills as the recorded one, each with the same source, commit and folder
   hash, then copies the recorded file over it and applies that one file, so
   that chezmoi records it. Timestamps may differ, and so may a `ref` that equals
   the recorded commit. Applying without the copy stops at an overwrite prompt:
   do not answer it or force it. These installs reproduce the committed record,
   so they are not recorded again in a pull request.
6. **Verify.** `chezmoi verify` MUST succeed and `chezmoi diff` MUST be empty, as
   the calling procedure names them. Then start a fresh agent session in a
   directory without skill copies and check that it loads the skills that the
   machine agreement loads first. The maintainer does this unless the
   confirmation names it for the agent.

### When Hermes Agent holds a retired skill

Skills CLI 1.12.2 keeps a skill's shared folder and lockfile entry when another
agent's skill folder holds the same name, and prints `kept canonical copy (still
used by Hermes Agent)`. Go on only when such a line names Hermes Agent, and no
other agent, for every folder that stayed. Anything else stops the switch.

The CLI finds Hermes through `HERMES_HOME`, so one removal with that variable at
an empty directory takes the shared folder and leaves Hermes' copy. It also
switches off the CLI's protection of a Hermes that really uses the shared folder,
so check first.

1. **Check.** In the shell of the switch, put the names that `still there:` listed
   in place of the two names, and run the check, which only reads. Go on only when
   it prints `Hermes holds independent copies`. It stops on a named profile,
   because the CLI looks at one Hermes folder only.

   ```sh
   (
     set -- NAME1 NAME2
     [ "$#" -gt 0 ] || { echo 'no name given: stop'; exit 1; }
     hermes=${HERMES_HOME:-}
     if [[ ! $hermes =~ [^[:space:]] ]]; then
       [ -z "${HERMES_DATA_DIR_SUFFIX:-}" ] ||
         { echo 'HERMES_DATA_DIR_SUFFIX is set without HERMES_HOME: stop'; exit 1; }
       hermes=$HOME/.hermes
     fi
     case $hermes in /*) ;; *) hermes=$HOME/$hermes ;; esac
     real=$(cd "$hermes" && /bin/pwd -P) || { echo "cannot open $hermes: stop"; exit 1; }
     shared=$(cd "$HOME/.agents/skills" && /bin/pwd -P) || { echo 'cannot open the shared skills: stop'; exit 1; }
     case "$(dirname -- "$hermes")/ $(dirname -- "$real")/" in
       */profiles/*) echo "$hermes is inside a profiles folder: stop"; exit 1 ;;
     esac
     if [ -d "$hermes/profiles" ]; then
       found=$(find "$hermes/profiles/" -mindepth 1 -maxdepth 1 ! -name '.*' \( -type d -o -type l \)) &&
         [ -z "$found" ] || { echo 'a named profile, or profiles cannot be read: stop'; exit 1; }
     fi
     for name in "$@"; do
       copy=$hermes/skills/$name
       [ -d "$copy" ] || { echo "no folder $copy: stop"; exit 1; }
       found=$(find "$copy" -type l) && [ -z "$found" ] ||
         { echo "$copy is or holds a link, or cannot be read: stop"; exit 1; }
       [ -f "$copy/SKILL.md" ] && [ -r "$copy/SKILL.md" ] ||
         { echo "no readable SKILL.md in $copy: stop"; exit 1; }
       target=$(cd "$copy" && /bin/pwd -P) || { echo "cannot open $copy: stop"; exit 1; }
       case $target/ in "$shared"/*) echo "$copy is inside the shared skills: stop"; exit 1 ;; esac
     done
     echo 'Hermes holds independent copies'
   )
   ```

   On `axpc`:

   ```powershell
   & {
       $ErrorActionPreference = 'Stop'
       $names = @('NAME1', 'NAME2')
       if (-not $names.Count) { throw 'no name given: stop' }
       $hermes = $env:HERMES_HOME
       if ([string]::IsNullOrWhiteSpace($hermes)) {
           if ($env:HERMES_DATA_DIR_SUFFIX) { throw 'HERMES_DATA_DIR_SUFFIX is set without HERMES_HOME: stop' }
           $hermes = Join-Path $env:LOCALAPPDATA 'hermes'
       }
       $hermes = [IO.Path]::GetFullPath($hermes, $HOME)
       $shared = [IO.Path]::GetFullPath((Join-Path $HOME '.agents/skills'))
       if ($hermes -match '[\\/]profiles[\\/]+[^\\/]') { throw "$hermes is inside a profiles folder: stop" }
       $profileDir = Join-Path $hermes 'profiles'
       if ((Test-Path -LiteralPath $profileDir -PathType Container) -and
           (Get-ChildItem -LiteralPath $profileDir -Directory -Force | Where-Object Name -NotLike '.*')) {
           throw 'Hermes has a named profile: stop'
       }
       foreach ($name in $names) {
           $copy = [IO.Path]::GetFullPath((Join-Path $hermes "skills/$name"))
           if (-not (Test-Path -LiteralPath $copy -PathType Container)) { throw "no folder ${copy}: stop" }
           foreach ($start in $copy, $shared) {
               for ($dir = $start; $dir; $dir = [IO.Path]::GetDirectoryName($dir)) {
                   if ((Get-Item -LiteralPath $dir -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
                       throw "$dir is a link or junction: stop"
                   }
               }
           }
           if (Get-ChildItem -LiteralPath $copy -Recurse -Force -Attributes ReparsePoint) { throw "$copy holds a link: stop" }
           try { $null = Get-Content -LiteralPath (Join-Path $copy 'SKILL.md') -TotalCount 1 }
           catch { throw "no readable SKILL.md in ${copy}: stop" }
           if ($copy.StartsWith($shared + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
               throw "$copy is inside the shared skills: stop"
           }
       }
       'Hermes holds independent copies'
   }
   ```

2. **Get agreement.** The maintainer agrees to the removal before an agent runs
   it.
3. **Remove.** Run the removal once, with `HERMES_HOME` changed for it alone:

   ```sh
   mkdir -p "${skill_tmp:?}/no-hermes" &&
     (export HERMES_HOME="$skill_tmp/no-hermes" && remove_retired_skills)
   ```

   On `axpc`:

   ```powershell
   & {
       $ErrorActionPreference = 'Stop'
       $empty = Join-Path $skillTmp 'no-hermes'
       $null = New-Item -ItemType Directory -Force -Path $empty
       $before = $env:HERMES_HOME
       try {
           $env:HERMES_HOME = $empty
           Remove-RetiredSkill
       }
       finally { $env:HERMES_HOME = $before }
   }
   ```

   It MUST print `removed`. Then run the check again: it MUST still pass, which
   shows that Hermes' copies are still there. Go on with step 5 of the switch.

### Remove the scratch directories

Remove each directory that a definition of the commands printed. On `axmb` and
`pbmb`, follow
[Remove a scratch directory](../testing/verification-commands.md#remove-a-scratch-directory).
On `axpc`, take these steps with the printed path in place of `PRINTED_PATH`.

1. Check the path. It MUST print `True`:

   ```powershell
   $printed = 'PRINTED_PATH'
   (Split-Path -Parent $printed) -eq [IO.Path]::GetTempPath().TrimEnd('\', '/') -and
       (Split-Path -Leaf $printed) -match '^dotfiles-skills\.[0-9a-f]{32}$'
   ```

2. Remove it, as a command of its own with the path written literally. The
   directory holds read-only Git objects, so both switches are needed:

   ```powershell
   Remove-Item -Recurse -Force -LiteralPath 'PRINTED_PATH'
   ```

3. Check that it is gone. It MUST print `False`:

   ```powershell
   Test-Path -LiteralPath 'PRINTED_PATH'
   ```

### Resume an interrupted switch

First reconcile started settings writes under
[Resume after a stop](../post-merge-application.md#resume-after-a-stop).
Inspect the installed skills and applied files to find the first unfinished step.
Repeat step 5 on every resume unless run state records it as finished after
its apply, because nothing else shows that it stopped halfway.

During the sequence, a home lockfile that the CLI rewrote is expected, so it is
not drift, even when chezmoi's own record of the file is older. It is expected
when every entry in it matches that skill's entry, in name, source, commit and
folder hash, in the lockfile being applied or in an earlier committed version of
this machine's lockfile. The history in the managed checkout supplies those
versions, so no run state is needed, and this also covers a step 2 or 4 that was
cut off partway. Any other difference stops as drift. That includes the
64-character folder hash that [step 2](#run-the-switch) describes: a resumed run
reports it, and the maintainer decides whether to run step 2 again. Set `skill_ref` or
`$skillRef` to the commit being applied before judging it ahead of the update.

### Go back

Nothing is restored from a copied directory and no link is made by hand. The old
skills come from the commits that the old lockfile records, which stay in this
repository's history.

- **Step 2 failed before any file of the change was applied.** Go back, with
  `MACHINE_COMMIT` as the commit the checkout held before the update. The command
  changes nothing unless that commit resolves and records a lockfile for this
  machine that differs from the one at `HEAD`. Then it installs what differs from
  that lockfile, checks it, removes what the lockfile does not list and copies it
  back, each only after the one before succeeded. It MUST end with `skills match`
  and nothing else. A retry starts again at step 2.

  ```sh
  go_back_to MACHINE_COMMIT
  ```

  On `axpc`:

  ```powershell
  Undo-SkillSwitch 'MACHINE_COMMIT'
  ```

  The command removes skills too, so run it as above first. Only when it stops
  with `still there:` because
  [Hermes Agent holds the same name](#when-hermes-agent-holds-a-retired-skill),
  follow that section with the names it listed. In its third step, put this
  command in place of `remove_retired_skills` or `Remove-RetiredSkill`. No step
  5 follows.

- **Step 2 failed in a repair,** after a full apply had already brought the new
  files. Do not go back, because the applied files name the new skills. Stop,
  keep what was installed, and retry step 2 once the cause is fixed.
- **A later step failed.** Stop on that machine and report. Every skill that the
  applied files name is installed at that point, so sessions keep working while
  the maintainer decides between finishing and withdrawing.
- **Withdraw a switch.** A revert pull request restores the earlier agreement,
  guides and lockfiles and keeps these sections. Each machine then runs the same
  sequence, which now installs the old skills and removes the added ones. For
  the change to the v2 skills, repositories that by then rely on the global
  `goal-driven-development` and `multiagent-orchestration` need their own copies
  of both back first. Otherwise the revert keeps both skills installed, recorded
  and named in the agreement, and the maintainer first decides how the three
  lockfiles for that mix are generated.

## Restore global skills

First setup of a new machine applies its configuration first, then installs the
recorded skills before any agent session starts. It is not a
[switch](#switch-a-machines-global-skills): nothing old is installed, so there is
nothing to remove.

Preserve preexisting lockfile changes. Install mise's Node and `jq` and make them
available to the shell, and authenticate GitHub for the private upstreams.
`XDG_STATE_HOME` MUST be unset for these commands; where the machine sets it,
reconcile the XDG lockfile first, as [Define the commands](#define-the-commands)
says. Then define them and run this line, which goes on only while each command
succeeds:

```sh
install_skills && check_skills && restore_recorded_lockfile
```

On Windows, run this PowerShell block, which the first failure ends. It first
confirms that mise finds `npx.cmd`, so PowerShell does not select a script
wrapper subject to its execution policy:

```powershell
& {
    $ErrorActionPreference = 'Stop'
    mise -C "$HOME" exec -- npx.cmd --version
    if ($LASTEXITCODE -ne 0) { throw 'npx.cmd is not available: stop' }
    Install-RecordedSkill
    Test-RecordedSkill
    Restore-RecordedLockfile
}
```

Every skill installs from the commit that the machine's lockfile records. The
public `axross/skills` set normally records its release commit; the
[coordination adoption on axmb](#axmb-coordination-adoption-record) records the
separately checked upstream commit for its two skills. The install summary
must list the requested skills as installed. Keep `synced/`, which Claude
manages, intact. These installs reproduce the committed record, so they are not
recorded again in a pull request. `skills install` restores a project lockfile,
not this global set.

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

This does not move a skill that was installed from a named commit, such as the
public `axross/skills` set, whose lockfile entries record that commit as `ref`.
To move those, install a newly named commit, naming every skill of that
upstream, then [record the lockfile](#record-a-global-lockfile). Put the new
commit in place of `FULL_COMMIT_SHA` and repeat `--skill` for each name:

```sh
npx skills add axross/skills#FULL_COMMIT_SHA --global --agent claude-code universal --yes --skill FIRST_NAME --skill SECOND_NAME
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

After an add, update or remove that changes what the lockfile records, a refresh
to a newer revision included, compare the actual CLI-written lockfile with
`config/.skill-locks/<machine>.json`. A [restore](#restore-global-skills) or a
[switch](#switch-a-machines-global-skills) installs what that file already
records, so nothing is recorded after one. Confirm the chosen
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
lockfile template. Commit the recorded file before
[comparing or switching](#switch-a-machines-global-skills) the global skills on
this machine. Keep changes for another machine on that machine, except for the collection procedure below.

### Collect another machine's CLI output

A lockfile generated by another machine's own CLI may be collected whole from that machine through a remote session
and recorded in the run's pull request. Never regenerate or edit it here, apart
from the [one-time exception](#lockfiles-generated-once-for-other-machines). Collection grants no authority to run
anything on another machine. The [standing delivery grant](../../governance/change-authority.md#authorizing-delivery-operations)
covers there only the read-only check and the confirmed post-merge apply; anything else, collection included, still
requires the maintainer's explicit request and a scoped grant.

### Lockfiles generated once for other machines

For the change to the v2 skills, the lockfiles of all three machines were
generated with skills CLI 1.12.2 in scratch homes on `axmb`, not by each
machine's own CLI. The maintainer decided this on 2026-12-23, in
[axross/dotfiles#115](https://github.com/axross/dotfiles/issues/115), as a
one-time exception. It covers that change only.

### Axmb coordination adoption record

For the adoption in [axross/dotfiles#205](https://github.com/axross/dotfiles/issues/205),
the approved plan permits a second one-time exception: skills CLI 1.12.2
generates `axmb`'s record in an isolated scratch home on `axmb`, seeded with the
current `config/.skill-locks/axmb.json`. Its HOME, Claude configuration, XDG
state and package cache are isolated from the real home. This exception covers
only this adoption and only `axmb`; it changes neither the records nor the
installed files of `pbmb` and `axpc`.

The CLI installs only `work-coordination` and `multiagent-orchestration`, each
with its own `--skill` flag and with `--agent claude-code universal`. Both
record the checked full commit
`45778ead3adfb1226de37f215f2f6b9846d0c22f` from `axross/skills`. The generated
lockfile is collected whole, without editing it. Every other entry and all
other lockfile metadata stay unchanged. Both installed trees must equal that
commit byte for byte, and Claude's relative links must resolve to them. The
scratch generation also compares the real home before and after; it does not
install there.

This exception grants no client launch or `pm` removal. The confirmed
[post-merge skill switch](../post-merge-application.md#switch-the-global-skills-with-the-change)
installs the recorded skills on `axmb`. Fresh sessions of both clients must
then load both skills from their installed paths and confirm their bytes against
the recorded commit before the separately confirmed
[retirement](../../installation/install-command.md#retire-pm-on-axmb).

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
