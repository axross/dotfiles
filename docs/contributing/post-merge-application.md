---
type: "Procedure"
title: "Post-merge application"
description: "Confirm a merged change with the maintainer, apply it on each affected machine the run can reach, hand off the rest and record each outcome."
---

# Post-merge application

Use this guide after integration: to confirm the apply with the maintainer,
apply the merged change on each affected machine, hand off the machines the run
cannot apply and record each machine's status.

## Mandatory entry checks

Before any real preview or effect, on direct entry or resumption, MUST retrieve
and check the [standing delivery grant](../governance/change-authority.md#authorizing-delivery-operations)
from the current default branch against the proposed effects. Hold uncovered
effects. An apply also needs the maintainer's
[confirmation](#confirm-before-applying). Respect host permission prompts,
refusals, instructions and tool usage limits even for a covered effect; never
work around those boundaries. Before a machine preview or write, handoff or
application-related closure, [reconcile machine history](#reconcile-machine-history)
even for a new run or an offline machine.

Use this procedure after the maintainer reports integration and
[delivery's affected-machine decision](./change-delivery.md#decide-the-affected-machines)
identifies at least one affected machine. Before acting on a resumed run,
[retrieve and reconcile its state](./ai-agents/resume-run.md#retrieve-state-on-resume).
Pre-PR work and checkout-only integration skip application.
[Record and release mise resources](./mise-resource-release.md) is independent
of affected-machine selection and owns development recording and Release cleanup. Delivery owns
[tracking issue completion](./change-delivery.md#tracking-issue-completion).

## Apply a merged change to each machine

Merging changes the checkout on GitHub, not any machine's home. A configuration
change takes effect on a machine only when that machine's checkout takes up the
merge and applies it. [README's "Apply dotfiles to a machine"](../../README.md#apply-dotfiles-to-a-machine)
owns the procedure for a person and [Applying configuration](../installation/install-command.md)
owns what the commands do; this procedure adds the confirmation, decisions and
stops that matter after a merge. Before acting, MUST complete the
[mandatory entry checks](#mandatory-entry-checks).

Once the maintainer confirms, the run applies the change on every affected
machine it can reach, not only the machine its session runs on. The maintainer
decided this on 2026-12-22, in
[axross/dotfiles#93](https://github.com/axross/dotfiles/issues/93). Work in this
order:

1. [Decide the affected machines](#decide-the-affected-machines).
2. [Find the machines the run can apply](#find-the-machines-the-run-can-apply).
3. [Confirm before applying](#confirm-before-applying).
4. [Apply on each confirmed machine](#apply-on-a-confirmed-machine).
5. [Record each machine's status](#record-each-machines-status).
6. [Track deferred application](#track-deferred-application) before assessing closure.

### Decide the affected machines

For this post-merge entry, MUST complete the [mandatory entry checks](#mandatory-entry-checks)
before acting on the selection.

Use [delivery's affected-machines table](./change-delivery.md#decide-the-affected-machines)
and re-check the selection against the merged diff before application.

### Find the machines the run can apply

A run applies from a session in the chezmoi-managed checkout, or in a linked
worktree of it, on a machine of the registry. Both checks below only read. Run
them in the session's checkout. `chezmoi data` MUST name `axmb`, `pbmb` or
`axpc`, and the session's checkout MUST share its repository with the checkout
chezmoi manages:

```sh
chezmoi data --format json | jq -r .machine
managed_git=$(chezmoi git -- rev-parse --path-format=absolute --git-common-dir) &&
  session_git=$(git rev-parse --path-format=absolute --git-common-dir) &&
  { [ "$(realpath "$managed_git")" = "$(realpath "$session_git")" ] &&
    echo 'managed repository' || echo 'second clone'; }
```

On Windows, in PowerShell:

```powershell
chezmoi data --format json | jq -r .machine
$managedGit = chezmoi git -- rev-parse --path-format=absolute --git-common-dir
$sessionGit = git rev-parse --path-format=absolute --git-common-dir
if (-not $managedGit -or -not $sessionGit) { 'check failed' }
elseif ((Resolve-Path $managedGit).Path -eq (Resolve-Path $sessionGit).Path) { 'managed repository' }
else { 'second clone' }
```

A second clone is a checkout of this repository that chezmoi does not manage. A
cloud session, including a Codex cloud session, cannot reach the machines. In
either, or when a command fails or prints another machine name, hand every
affected machine to the maintainer and apply nothing.

Then check the affected machines, and no others. This check needs no
confirmation, and it starts only after the maintainer reports the merge:

- Find which of them are reachable. The run's own machine is. For another,
  run `rex hosts check` with that machine's host label.
- On each reachable one, read the machine name and the managed checkout's
  branch, status and commit. On another machine, open a named Rex session there
  for this and [close it](#apply-on-another-machine-through-rex) afterwards.

These commands are the same in Bash and PowerShell:

```sh
chezmoi data --format json | jq -r .machine
chezmoi git -- status -sb
chezmoi git -- rev-parse HEAD
```

The check changes nothing on a machine. Fetch only in the run's own checkout, to
read the merged diff. When the managed checkout is on the run's own working
branch, also read `chezmoi git -- rev-parse main`, because the update starts
from that commit.

### Confirm before applying

For a deferred entry, first [check for a later checkout commit](#resume-deferred-application)
and use the resulting target. Establish each machine's actual pre-update
`MACHINE_COMMIT`. If the checkout already holds the confirmed commit and
that earlier commit is unknown,
hand it to the maintainer with the [updated-checkout steps](#hand-off-an-updated-checkout).
State that the update range is unknown and offer no agent apply for that
machine. Do not substitute the merge's parent.

For the remaining machines, ask the maintainer one question for the merge. It names:

- the commit to apply;
- each affected machine and whether it is reachable;
- for each machine, any other commits the update would bring, listed by
  `git log --oneline MACHINE_COMMIT..COMMIT` in the run's checkout;
- for a Mac that [still has Simlock's old login service](#a-mac-with-simlocks-old-login-service),
  each step of [the switch](../installation/simlock.md#switch-a-mac) that is left
  for that Mac, before and after the apply. The apply there waits while one is
  declined, or one that comes before it is not done;
- as separate requests, which of installing Simlock's tool, starting or restarting
  Simlock and preparing the models the merge calls for;
- any machine the run will hand over, and why;
- for each machine that [switches its global skills](#switch-the-global-skills-with-the-change),
  every effect outside the standing delivery grant: installing and removing
  skills, replacing the lockfile, and starting an agent session there to check
  loading. Say that sessions already running there keep the old agreement.
  A fresh session loads that agreement separately from applying settings files.

Name those effects for each machine whose recorded lockfile differs between
`MACHINE_COMMIT` and the commit, `MACHINE_COMMIT` being defined below, unless
the change records that machine's own CLI run. When the comparison later finds a
skill to install or remove on a machine whose effects were not named, ask before
installing or removing anything.

The maintainer chooses all the machines, some or none. Claude Code and Codex
may stay open. Avoid deliberate settings changes during the short write and
verification window. The [live-settings precautions](../installation/install-command.md#apply-settings-while-clients-are-running)
reduce concurrent-write risk without an atomic lock.

An instruction given after the merge to apply it to named machines, or to all of
them, is the confirmation for the commit merged at that time. It replaces the
question for what it covers. Ask only about what it did not cover, such as other
commits the update would bring, the Simlock points above or the skill effects: an
instruction that does not name the skill effects does not cover them. An effect
the maintainer leaves out is handed to them, and the run takes no step that
depends on it until they report it done and the run has checked it.

Before the answer, there is no pull, backup or home change on any machine.
Without an answer the machines stay `pending`. Plan approval and a plan-gate
delivery answer are not this confirmation.

The confirmation holds for that commit on those machines until each is applied,
also in a resumed session when run state records its evidence. A later commit
needs a new one. Record the commit, the machines and the evidence in run state.

For the coordination adoption on `axmb`, use the skill-switch confirmation
above to name installation of both recorded skills and the fresh-session
loading checks in both clients. Applying configuration leaves any existing
`pm` files and link alone. After successful application and verification,
the skill-switch route below enters
[Retire pm on axmb](../installation/install-command.md#retire-pm-on-axmb)
at its fresh-client loading checks. That procedure then moves or closes the
old conversations and requires separate confirmation naming the paths before
removal. Plan approval, merge and confirmation to apply do not authorize removal.

Decide each machine's Codex case from the commits it would receive, in the
run's checkout. The case controls drift and preview checks, with no shutdown
requirement. `MACHINE_COMMIT` is the machine's actual pre-update checkout
commit, recorded before applying this update. Keep that value across
interruption and resumption, including when intervening confirmed commits
precede the merged change. Do not substitute the merge's parent or the
already-updated `HEAD` when choosing the case:

```sh
git diff --name-only MACHINE_COMMIT COMMIT -- ':(top)config/dot_codex/modify_private_config.toml' ':(top)config/.chezmoitemplates/codex-config' ':(top)config/.chezmoitemplates/mise-node' ':(top)config/.chezmoitemplates/path-separator'
```

If it prints a file, the merge changes how the Codex config renders:
[follow the changed case](#apply-when-the-merge-changes-the-codex-config). If it
prints nothing, [follow the unchanged case](#apply-when-the-merge-leaves-the-codex-config-unchanged).
These four files render the Codex config. Add any new source they read
to this command. A change to
the agreement copy `~/.codex/AGENTS.md` alone is the unchanged case, as is any
other change. If the command fails, for example because the run's checkout lacks
the machine's commit, stop for that machine.

### Finish sessions that the earlier procedure started

This step applies to the apply that first registers the `rex-sessions` server on
a machine. Before it, the maintainer finishes, or cleans up by hand, every
session that the earlier shell procedure started there. Those sessions have no
launch record, so the tools can neither receive their reports nor release them,
and the guide that they followed is gone after the apply. Ask before the apply
and keep the machine pending until the answer. A session that is open during the
apply can still hold the earlier procedure in its context and start a child
without a record, so also ask the maintainer to close or restart every open agent
session right after the apply, and to start no child from one before that. An open
session gets the tools only once it restarts, and Codex's shared background process may
need a restart too.

### Apply on a confirmed machine

Before any backup, preview or apply, MUST complete the
[mandatory entry checks](#mandatory-entry-checks). Then follow the
machine's Codex case, decided in [Confirm before applying](#confirm-before-applying):

- Unchanged: work through [Update the managed checkout](#update-the-managed-checkout),
  then [the unchanged case](#apply-when-the-merge-leaves-the-codex-config-unchanged).
- Changed: start at [the changed case](#apply-when-the-merge-changes-the-codex-config).
  It checks Codex drift before the update and calls the update steps in its own
  order. Private snapshots are needed only before a settings write.

Before settings checks, open [one persistent native shell](#keep-one-persistent-native-shell-for-settings)
on the confirmed machine. In that shell, define the state functions from
[Load settings helpers](../installation/install-command.md#load-settings-helpers)
and, on Windows, [the safe command function](#run-settings-commands-safely).
Inspection alone creates no content backup.

In either case, compare the installed global skills on every confirmed machine,
after the preview and before any apply, even when the change does not touch the
machine's lockfile or the checkout already holds the commit. Steps 1 and 2 of
[Switch the global skills with the
change](#switch-the-global-skills-with-the-change) say how, and what each result
leads to.

These rules apply to every command:

- Use the machine's native shell: Bash or Zsh on `axmb` and `pbmb`, PowerShell 7
  on `axpc`.
- Run each command individually. Immediately after each command, check its exit
  status (`$?` in Bash, `$LASTEXITCODE` for native PowerShell commands and `$?`
  for PowerShell cmdlets) and inspect its output before running the next one. A
  block that prints its own statuses or ends in a stop message runs as one
  unit. Stop on failure or unexplained output. A later success never clears an
  earlier failure.
- Give every `chezmoi apply` and `chezmoi init` `--no-tty` and empty standard
  input: `</dev/null` in Bash, `$null |` in PowerShell. A prompt then fails
  instead of waiting. This was observed with chezmoi 2.75.0 and, for the
  PowerShell form, PowerShell 7.6.6, both on macOS. On `axpc`, `--no-tty` alone
  stopped such a prompt with chezmoi 2.74.2 on 2026-12-13. An apply in
  the `$null |` form ran natively on `axpc` in PowerShell 7.6.6 on 2026-12-24 and
  met no prompt. Whether that form makes a prompt fail there is therefore still
  unverified: a command that waits there is a stop.
- An overwrite prompt or a conflict stops that machine. Never answer one, and
  never use `--force` without a new decision from the maintainer that names the
  file.
- Never run `chezmoi diff` without naming targets. Exclude both
  `~/.claude/settings.json` and `~/.codex/config.toml` from the other-files
  commands and handle them separately below. Never name a containing directory
  recursively. A missing `~/.claude` or `~/.codex` may be created with
  `apply --recursive=false` on that directory without evaluating its files. `chezmoi managed` alone takes no target: it lists paths
  without evaluating a file.
- A command that evaluates or parses either settings file discards its error output
  and reports only the exit status, target names and status flags, or the
  [masked comparison](../installation/install-command.md#compare-codex-configuration-without-showing-values).
  Error text can contain the file's keys and values. An unexpected status is a
  stop, never "unchanged".
- Never print, read or diff either live settings file or its private copies.
  Compare only by hash, by `cmp -s`, by native access metadata or with the Codex
  masked comparison. Redirect rendering to a protected local file as the
  [common procedure](../installation/install-command.md#snapshot-and-preview) describes.
- A stop is reported and does not block the other machines. Report file names and
  statuses, and never copy lines of a home file or a diff into an issue or a pull
  request.
- Report every settings backup the run made, whatever the outcome. Leave both
  clients running unless a separate, explicitly authorized operation needs a
  restart. A successful disk update does not establish runtime reload.

To handle other files, define the following function in the same shell call
that uses it. It excludes both settings files and the Codex directory. The
Claude directory itself remains eligible for non-recursive application.
The function takes the targets from `chezmoi managed` and refuses
to run without any:

```sh
chezmoi_others() {
  local list target targets
  targets=()
  list=$(chezmoi managed --include=files,dirs,symlinks </dev/null) || return 70
  while IFS= read -r target; do
    case "$target" in
      '' | .claude/settings.json | .codex | .codex/config.toml) ;;
      *) targets+=("$HOME/$target") ;;
    esac
  done <<<"$list"
  [ "${#targets[@]}" -gt 0 ] || return 70
  chezmoi "$@" --recursive=false "${targets[@]}" </dev/null
}
```

On `axpc`:

```powershell
function Invoke-OnOtherTargets([string[]]$Command) {
    $list = chezmoi managed --include=files,dirs,symlinks
    if ($LASTEXITCODE -ne 0) { throw 'listing failed: stop' }
    $targets = @($list |
        Where-Object { $_ -and $_ -cne '.claude/settings.json' -and
            $_ -cne '.codex' -and $_ -cne '.codex/config.toml' } |
        ForEach-Object { Join-Path $HOME $_ })
    if ($targets.Count -eq 0) { throw 'no targets: stop' }
    $null | chezmoi @Command --recursive=false @targets
}
```

### Keep one persistent native shell for settings

On the run's own machine, use a dedicated native shell that the host can
keep open across calls and questions. If the shell tool starts a new process
per call, use a named Rex session locally too. Always use Rex on another
machine. Stop if no persistent shell is available.

For Rex, follow
[Rex naming](../../config/dot_agents/docs/rex-naming.md.tmpl) and the installed
`rex` skill for creation, inspection and recovery. Name its session, initial
tab and pane for this application. On the run's own machine, use
`rex new 'NAME' --window 'WINDOW_NAME' --json`; on another, use the same command
with `-S HOST_LABEL`.

In Rex, retain the returned full session, window and block IDs privately. Inspect their
membership and purpose before sending commands. Every pane input, read or
interrupt uses both `-s SESSION_ID` and `-b BLOCK_ID`, with `-S HOST_LABEL`
for another machine. Never infer the target from `REX_BLOCK`, `rex whoami`
or the focused pane.

Set that shell to the verified managed checkout. Recheck its machine name,
checkout identity, branch and commit using
[the entry checks](#find-the-machines-the-run-can-apply). Stop on a mismatch.
Opening this shell does not relax the driver's branch-switch limits. Keep one
executor for the machine's apply and avoid competing applications or deliberate
settings edits.

Define the state functions, command wrappers and every retained variable in
this same shell. Run the native commands there for every later step.
Keep it alive across other tool calls and human questions. Do not echo setting
values, captured state or private copies when reading terminal output. If the
shell or its identity is lost, stop and renew the affected review and consent.
Reconcile started writes under [Resume after a stop](#resume-after-a-stop).

Close the dedicated shell after the operation, a stop or a recorded handoff.
In Rex, record the resources created for cleanup and close only that session with
`rex session kill SESSION_ID`, adding `-S HOST_LABEL` on another machine.
Keep the shell open while a required settings question remains pending. Close
no pre-existing session, tab or pane, and preserve recovery copies under the
settings procedure.

### Apply on another machine through Rex

A run reaches another machine only through Rex. The following short-lived session
serves the read-only reachability check before confirmation. For a confirmed
apply, use [the dedicated persistent shell](#keep-one-persistent-native-shell-for-settings)
throughout the operation. For the initial read-only check, follow these steps:

1. Open a session on the host with `rex -S HOST_LABEL new NAME --json`, and name it as
   [Rex naming](../../config/dot_agents/docs/rex-naming.md.tmpl) sets out
   (deployed as `~/.agents/docs/rex-naming.md`). The installed `rex` skill, or
   `rex skill show`, gives the commands that open a session, send input and read
   the screen.
2. Run `chezmoi data --format json | jq -r .machine` there first. It MUST print
   the expected machine. If it prints anything else, stop on that machine and
   close the session.
3. Run only the machine's read-only native entry checks, one at a time, using
   explicit `-s SESSION_ID` and `-b BLOCK_ID` targets for pane operations.
4. Stop at a command that waits for input. Interrupt it with
   `rex -S HOST_LABEL send-key -s SESSION_ID -b BLOCK_ID ctrl+c` and type no answer.
5. Close the session the run opened, also after a stop:
   `rex -S HOST_LABEL session kill SESSION_ID`. Close no other session.

### Switch the global skills with the change

A change of the recorded global skills reaches a machine through the sequence in
[Switch a machine's global skills](./ai-agents/install-skills.md#switch-a-machines-global-skills),
which owns its commands, its interruption rule and the way back. It runs one
machine at a time, under the machine's Codex case:

1. Work through the case's drift checks, update and preview as usual.
2. On the machine, [define the switch's
   commands](./ai-agents/install-skills.md#define-the-commands), which MUST NOT
   report that `XDG_STATE_HOME` is set, and run the comparison. It runs when the
   checkout already holds the commit too, because a full apply can bring the new
   files and lockfile without the skills. When it prints `skills match` alone,
   apply as the Codex case says. When it adds `lockfile bytes differ`, apply the
   other files as the case says, then run step 5 of the switch and only then the
   verification. For the coordination adoption on `axmb`, after successful
   application and verification in either match case, continue with step 6's
   loading and retirement instructions below.
3. Otherwise, run step 2 of the switch, which installs the missing and changed
   skills and checks them.
4. Apply the other files as the machine's Codex case says, naming every listed
   target except `.agents/.skill-lock.json`. Leave
   [its verification](#apply-and-verify-the-other-files) for step 6 below, because
   the lockfile stays open until then. Before the Codex check in the changed
   case, set `settings_target="$HOME/.codex/config.toml"` on macOS or
   `$settingsTarget = Join-Path $HOME '.codex/config.toml'` on Windows.
   Before step 5, use the same safe discarded-output `verify` decision as
   [the changed-case apply](#apply-when-the-merge-changes-the-codex-config).
   Exit 0 leaves Codex untouched. Exit 1 proceeds to
   [Write the Codex config](#write-the-codex-config), including its immediate
   saved-output and access checks. Any other result stops the machine before
   step 5.
5. Run steps 4 and 5 of the switch: remove the retired skills, then record the
   lockfile.
6. Run the verification that the Codex case left out, on every target including
   the lockfile, with its rendered-file checks. After successful application
   and verification, check the startup skills as step 6 of the switch directs.
   For the coordination adoption on `axmb`, use the same fresh session for
   that client's part of
   [Retire pm on axmb](../installation/install-command.md#retire-pm-on-axmb).
   Begin with both skills in both fresh clients, as assigned to the agent or
   maintainer in the confirmation. Then follow that procedure's conversation
   transition and separate removal confirmation in order. A question about
   the Codex config's settings comes after this step.

Record in run state each step of the switch as it finishes. When step 2 stops only
on a 64-character folder hash, retry it as the install guide says instead of going
back. For a [later checkout commit](#resume-deferred-application), stop and
report a failure without rolling back. Otherwise, when step 2 fails before any
file of the change was applied, [go back](./ai-agents/install-skills.md#go-back)
under the same confirmation, with `MACHINE_COMMIT` as the commit to return to. When it fails in a repair, after a
full apply had already brought the new files, do not go back: stop, keep what was
installed, report and retry step 2 once the cause is fixed. When a later step
fails, stop on that machine and report.

### Update the managed checkout

Put the confirmed commit's full SHA in place of `FULL_COMMIT_SHA` below. The
commands work from any directory, because `chezmoi git` acts on the managed
checkout.

1. Recheck the checkout just before updating it, because another session may be
   using it:

   ```sh
   chezmoi git -- status -sb
   chezmoi git -- rev-parse HEAD
   ```

   Stop if the checkout changed since the question. It MUST be clean and on
   `main` tracking `origin/main`. A session in the managed checkout may first
   switch away from its own working branch with `chezmoi git -- switch main`,
   only when the tree is clean. A worktree session, or a run on another machine,
   never switches a branch. Otherwise, with uncommitted changes, another branch
   or another upstream, stop: the changes are not the run's to discard.

2. Fetch, and check that the update can stop at the confirmed commit:

   ```sh
   chezmoi git -- fetch
   chezmoi git -- merge-base --is-ancestor HEAD FULL_COMMIT_SHA
   chezmoi git -- --no-pager log --oneline HEAD..FULL_COMMIT_SHA
   ```

   `merge-base` MUST exit 0, and the log MUST list only the commits the question
   named. For a machine that was unreachable when the question was asked, ask about
   any other commits first. When `HEAD` already is the confirmed commit, there is
   no update and no separate drift check: run step 4's `chezmoi init` where it
   applies, and do Simlock's checks that step 4 names before the apply that first
   places its files on a Mac. On a Mac, also do the check in
   [A Mac with Simlock's old login service](#a-mac-with-simlocks-old-login-service).
   Then continue at step 5, where every difference has to be explained by the
   confirmed commits.

3. Check for drift on the other files. The command prints names only, so that the
   contents of an edit made at home stay out of the agent's output. A letter in
   the second column means that the file differs from chezmoi's version, and there
   MUST be none:

   ```sh
   chezmoi_others status
   ```

   On `axpc`:

   ```powershell
   Invoke-OnOtherTargets 'status'
   ```

   A difference here is not the merge's: it is an edit made in the home
   directory by hand or by an application, or a source change that was never
   applied, and the apply would overwrite it. Stop. The maintainer adopts such
   edits first, as [Bring machine changes back into
   dotfiles](../../README.md#bring-machine-changes-back-into-dotfiles) describes.
   Before checking Claude settings separately, [retain its input state](#hold-each-settings-review-against-its-input).
   Run `chezmoi status --recursive=false` on its full target path, discarding
   errors, then compare state again. The command must succeed and list no
   drift. Retain the same input evidence across the update. The Codex config has its own rules in
   the two Codex cases.

   Two lockfile differences are allowed. First, the global skills CLI writes
   `~/.agents/.skill-lock.json` directly, so when the merged pull request
   recorded this machine's lockfile, as
   [The agent skill set](configuration-safety.md#the-agent-skill-set) requires,
   the home copy already holds the new bytes. The list may then show
   `.agents/.skill-lock.json` and nothing else, and the home copy MUST be
   byte-identical to the merged source. Check it with this machine's name in
   place of `axmb`:

   ```sh
   chezmoi git -- rev-parse FULL_COMMIT_SHA:config/.skill-locks/axmb.json
   chezmoi git -- hash-object --no-filters "$HOME/.agents/.skill-lock.json"
   ```

   On `axpc`:

   ```powershell
   $expected = chezmoi git -- rev-parse FULL_COMMIT_SHA:config/.skill-locks/axpc.json
   $actual = chezmoi git -- hash-object --no-filters "$HOME\.agents\.skill-lock.json"
   if ($expected -and $expected -eq $actual) { 'lockfile matches' } else { 'lockfile differs' }
   ```

   Both Git commands MUST succeed and print the same nonempty object ID.
   `hash-object --no-filters` hashes the file's raw bytes the way the stored blob
   was hashed, so the comparison needs no byte pipe.

   Second, a [switch of the global
   skills](#switch-the-global-skills-with-the-change) that stopped partway leaves
   a lockfile that the CLI rewrote. In a run whose confirmation names the skill
   effects, that file is allowed when it passes the check in [Resume an interrupted
   switch](./ai-agents/install-skills.md#resume-an-interrupted-switch) against
   the confirmed commit, even when chezmoi's own record of it is older.

   Any other lockfile difference may be another machine's lockfile or a CLI run
   nobody recorded: stop, and decide with
   [Record a global lockfile](./ai-agents/install-skills.md#record-a-global-lockfile).

4. Record in run state the commit before the update, and that the drift check
   passed. On a Mac, before adopting a newly managed
   `~/.agents/docs/mobile-devices.md` or `~/.agents/docs/maestro.md`, check that
   no unmanaged file, including a symlink, already exists at that path. If one
   does, stop without changing or adopting it until its owner reconciles the
   conflict. Before the apply that first places
   Simlock's files, also do [its checks](../installation/simlock.md#before-the-first-apply-on-a-mac).
   Then update to the confirmed
   commit and no further, so that a later merge on `origin/main` is not applied:

   ```sh
   chezmoi managed
   chezmoi git -- merge --ff-only FULL_COMMIT_SHA
   chezmoi git -- rev-parse HEAD
   chezmoi managed
   ```

   `rev-parse` MUST print the confirmed commit. Compare the two lists: they show
   the targets the update added or removed. If the merge fails because the
   checkout has local commits, stop. Do not reconcile them on the maintainer's
   behalf.

   If the update changed `config/.chezmoi.toml.tmpl`, run `chezmoi init` on the
   machine, because chezmoi evaluates that template only then:

   ```sh
   chezmoi init --no-tty </dev/null
   ```

   On `axpc`: `$null | chezmoi init --no-tty`. Until then, commands that evaluate
   targets print `warning: config file template has changed, run chezmoi init to
   regenerate config file`, which is explained output. `init` reuses the saved
   machine choice. If the changed template adds a prompt, it fails: hand that
   machine to the maintainer.

   On a Mac, then do the check in [A Mac with Simlock's old login
   service](#a-mac-with-simlocks-old-login-service), before any apply.

5. [Check for a local command before adopting `/coord`](./ai-agents/skill-sets.md#check-for-a-local-command-before-adopting-coord)
   on `axmb` only for first adoption, including retries.

   On every machine, list the targets to apply, those with a letter in the second column:

   ```sh
   chezmoi_others status
   ```

   On `axpc`: `Invoke-OnOtherTargets 'status'`. Before reading any contents, stop
   and report the name when:

   - the confirmed commits do not explain a listed target;
   - a listed target also has a letter in the first column, which means that it
     was edited at home, unless it is a lockfile that step 3's checks allow;
   - a target the update newly manages shows anything but ` A`, which means that an
     unmanaged file already exists there and an apply would replace it without
     asking.

   Compare Claude settings with their retained input. If the checkout was
   already current and step 3 did not run, capture the input now. Perform
   only the [Claude status check](#apply-claude-code-settings) at this stage.
   Repeat the comparison after status and retain that evidence through other
   work. Use the same first-column, newly managed target and confirmed-commit
   checks. Do not print a home-file diff.

   Then read what the update changes to the other files:

   ```sh
   chezmoi_others diff --no-pager
   ```

   On `axpc`: `Invoke-OnOtherTargets 'diff', '--no-pager'`.

   Every change MUST be explained by the confirmed commits: the merged change
   and the other commits the question listed for this machine. Stop, without
   applying, if the diff shows anything else, such as a lockfile difference those
   commits do not make and step 3's checks do not allow, or a removal, a mode or
   type change or a file they do not mention.

Apply nothing yet: return to the machine's Codex case.

### A Mac with Simlock's old login service

An apply does not delete the two files of the login service that Simlock no
longer uses, and the next login would still load it. On each Mac, check for them
when you prepare [the question](#confirm-before-applying), and again after the
update of the checkout and before the apply:

```sh
ls -ld ~/Library/LaunchAgents/com.callstack.simlock.worker.plist ~/.config/simlock/daemon.mjs
```

Each line MUST say `No such file or directory`. If either file exists, do not
apply yet. Follow [Switch a Mac](../installation/simlock.md#switch-a-mac), whose
steps the maintainer does, or the run with the maintainer's yes, when no session
uses or waits for a device. The yes covers every step that is left, also those
after the apply, so that Simlock does not stay paused. Without it, or while a
step before the apply is not done, the apply on that Mac waits and the machine
stays `pending`.

Record each finished step of the switch in run state, because the two files are
gone after its third step and no longer show that a switch began. Before you
record the machine as `applied and verified`, also after a resume, do the steps
that are left and check that `~/.simlock/paused` is gone.

### Apply and verify the other files

Both Codex cases use these steps for changed targets other than the two
settings files. First complete [Apply Claude Code settings](#apply-claude-code-settings)
with its immediate comparison and verification. The Codex case
owns the Codex config's separate write. Name every target
`status` listed, including new directories, so that the apply creates them; a
[switch of the global skills](#switch-the-global-skills-with-the-change) leaves
the lockfile out here and verifies later. For example:

```sh
chezmoi apply --no-tty --recursive=false "$HOME/.gitignore_global" </dev/null
```

On `axpc`:

```powershell
$null | chezmoi apply --no-tty --recursive=false (Join-Path $HOME '.gitignore_global')
```

An apply by path skips these, and `verify` by path does not notice. If the
confirmed commits bring one, hand the machine to the maintainer:

- a removal, from `.chezmoiremove`, a `remove_` entry or an `exact_` directory;
- a `run_` script;
- an attribute change to the `.codex` directory.

On 2026-12-22 the source has no such removal or script.

Never run `apply` without naming targets. If `status` lists nothing, there is
nothing else to apply. Still handle a listed Claude settings change through
[its own steps](#apply-claude-code-settings).

After the apply, verify the other files. `verify` MUST exit 0 and the diff MUST
be empty:

```sh
chezmoi_others verify
chezmoi_others diff --no-pager
```

On `axpc`:

```powershell
Invoke-OnOtherTargets 'verify'
Invoke-OnOtherTargets 'diff', '--no-pager'
```

The commands above exclude both settings files. For Claude settings that
needed no write, set `settings_target="$HOME/.claude/settings.json"` on macOS or
`$settingsTarget = Join-Path $HOME '.claude/settings.json'` on Windows,
then compare the retained review state again. Also run the
[safe settings verification](#apply-and-verify-a-settings-file) on
`~/.claude/settings.json` and require exit 0. The Codex
case covers its own verification. For a skill switch, [restore each written
file's variables](../installation/install-command.md#keep-both-targets-for-a-full-apply)
and repeat its saved-output and native access checks before selecting the
next file. Missing evidence or a mismatch leaves the machine pending.

Then run only the applicable safe, read-only checks of the rendered files,
selected through the [verification entry](./testing/verification-commands.md#choose-checks-for-the-changed-surface),
such as `jq empty "$HOME/.claude/settings.json" 2>/dev/null`, `bash -n` on a changed script
and `cmp "$HOME/.agents/AGENTS.md" "$HOME/.codex/AGENTS.md"` after an agreement
change. On `axpc`, add the native checks the change needs, for example SSH ACLs
with `Get-Acl` and `ssh.exe -G <host>`, or a new Claude session for hook changes,
because a render on another OS does not establish them. See
[Windows evidence](./testing/debugging-configuration.md#windows-evidence). Do not
run a second apply, scratch setup, seeded rejection or executable fixture against
a real home. A switch's apply of the lockfile is a step of the same application,
not a second apply. The immediate settings checks happen before the switch
continues, even when these final checks wait until its end. Report any failure
and leave the machine as it is. Do not retry by overwriting local edits.

An apply only places Simlock's settings and start script, and starts nothing.
Installing its tool, switching a Mac, starting or restarting Simlock and
preparing device models are separate operations in
[Simlock on the Macs](../installation/simlock.md). The apply confirmation does
not cover them: run one only with the maintainer's own yes, when no session uses
a device.

### Run settings commands safely

On macOS, discard errors when checking settings and capture each command's exit
status immediately. Only exit 0 permits an apply to continue. A verification
decision may distinguish exits 0 and 1 as its caller specifies.

On Windows, define the following function in the persistent shell used for the
settings checks. It handles launch errors separately from native exit codes,
keeps diagnostics private and confines its error preferences to the invocation.

```powershell
function Invoke-AgentSettingsCommand([string[]]$Command) {
    & {
        $ErrorActionPreference = 'Stop'
        $PSNativeCommandUseErrorActionPreference = $false
        try {
            $global:LASTEXITCODE = $null
            $captured = $null | chezmoi @Command 2> $null
            $commandExit = $LASTEXITCODE
            if ($null -eq $commandExit) { throw 'missing exit status' }
            [pscustomobject]@{ ExitCode = [int]$commandExit; Output = $captured }
        } catch { throw 'settings command could not complete: stop' }
    }
}
```

Always assign the returned object. Print only its exit code, or the names from
a successful `status` command. A launch error, missing status or failed command
stops the machine. Use the same function for the Windows `verify` decisions
below.

### Hold each settings review against its input

Before a Claude settings `status` check or a masked Codex comparison that will
be relied on later, select the settings target and define
`agent_settings_state` or `Get-AgentSettingsState` from
[Load settings helpers](../installation/install-command.md#load-settings-helpers).
Defining those functions and retaining their hash and access results needs no
content backup. Run every capture and comparison in
[the dedicated native shell](#keep-one-persistent-native-shell-for-settings),
including on the run's own machine. Keep the same shell across questions and
other tool calls, and keep all results private.

For Codex on macOS, capture the state before the preview.

```sh
settings_target="$HOME/.codex/config.toml"
if codex_review_state=$(agent_settings_state 2>/dev/null); then
  echo 'review input captured'
else
  echo 'review input unreadable: stop'
fi
```

On Windows, select Codex explicitly and capture the same evidence.

```powershell
$settingsTarget = Join-Path $HOME '.codex/config.toml'
try {
    $codexReviewState = (Get-AgentSettingsState) -join "`n"
    'review input captured'
} catch { 'review input unreadable: stop' }
```

For Claude, set `settings_target="$HOME/.claude/settings.json"` on macOS or
`$settingsTarget = Join-Path $HOME '.claude/settings.json'` on Windows.
Use that literal selection in each capture and comparison example and retain
the result separately in
`claude_review_state` or `$claudeReviewState`. Before a later status check,
compare with the retained state instead of capturing it again. Work, a question
or a source update does not replace earlier review evidence.

Immediately after the preview, compare the live state with the captured result.
Repeat the comparison after other work, after an answer and before preparing a
backup. Restore the target's literal selection first whenever another settings
file was selected, and use that target's retained variable.

```sh
if settings_now=$(agent_settings_state 2>/dev/null) &&
  [ "$settings_now" = "$codex_review_state" ]; then
  echo 'review input unchanged'
else
  echo 'review input changed or unavailable: stop'
fi
```

```powershell
try {
    if (((Get-AgentSettingsState) -join "`n") -cne $codexReviewState) { throw 'changed input' }
    'review input unchanged'
} catch { 'review input changed or unavailable: stop' }
```

A mismatch invalidates the relied-on preview, even when the next masked result
has the same names and counts. Stop and repeat the applicable drift and preview
review, including any consent based on it. Lost state or a lost shell has the
same result. Capture a new state only when starting that renewed review.
After a checkout update, use the
[updated-checkout handoff](#hand-off-an-updated-checkout) if the earlier drift
review can no longer be established. Do not copy file contents merely to ask
about unrelated Codex drift.

### Apply and verify a settings file

Once the write is authorized and the input still matches, follow these steps:

1. Prepare the target's [private backup and expected output](../installation/install-command.md#back-up-settings-before-writing).
   Immediately [save this target's variables](../installation/install-command.md#keep-both-targets-for-a-full-apply)
   in the persistent shell. Restore that set before any later check of the write.
   Compare the backup's saved `state` with the retained review state for that
   target. On macOS capture `cat "$settings_backup/state"` into a variable and
   compare it with `claude_review_state` or `codex_review_state`. On Windows
   read the saved state privately, trim only its final line ending and compare
   it with `$claudeReviewState` or `$codexReviewState`. Require equality and
   compare the live input after rendering. A change restarts the review and
   any associated consent.
2. Record the target and that its write is starting, identifying the original
   input, expected-output and access evidence without publishing their contents.
   Before writing, append and read back a start checkpoint on the source issue
   identifying the machine, full integration commit and public target. For
   transferred work, also link that start on the application issue. Keep
   input, output, access evidence and recovery paths private. Stop if the
   checkpoint cannot be verified. Record the outcome against that start,
   including a withheld write. On transferred work, link the outcome back
   to the source so the start can be reconciled from either issue.
   [Compare the input immediately before apply](../installation/install-command.md#compare-immediately-before-apply).
   Record a withheld write if the comparison fails. Otherwise apply only the
   selected target once. Run the following on macOS.

   ```sh
   chezmoi apply --no-tty --recursive=false "$settings_target" </dev/null >/dev/null 2>&1
   settings_apply_rc=$?
   printf 'apply rc=%s\n' "$settings_apply_rc"
   ```

   Run the following on Windows.

   ```powershell
   try {
       $settingsResult = Invoke-AgentSettingsCommand -Command @('apply', '--no-tty', '--recursive=false', $settingsTarget)
       "apply rc=$($settingsResult.ExitCode)"
       if ($settingsResult.ExitCode -ne 0) { throw 'apply failed' }
   } catch { 'apply failed or outcome unknown: stop' }
   ```

3. Immediately [compare with the original saved expected output and check native access](../installation/install-command.md#verify-immediately-after-apply).
   Record each successful check before proceeding. Then verify the selected
   target, requiring exit 0. A fresh render alone does not establish that local
   state survived. Run the following on macOS.

   ```sh
   chezmoi verify "$settings_target" </dev/null >/dev/null 2>&1
   settings_verify_rc=$?
   printf 'verify rc=%s\n' "$settings_verify_rc"
   ```

   Run the following on Windows.

   ```powershell
   try {
       $settingsResult = Invoke-AgentSettingsCommand -Command @('verify', $settingsTarget)
       "verify rc=$($settingsResult.ExitCode)"
       if ($settingsResult.ExitCode -ne 0) { throw 'verify failed' }
   } catch { 'verification failed or unavailable: stop' }
   ```

Keep every recovery copy, expected output and access record until the
maintainer accepts the result. Successful verification does not release those
copies. Only the maintainer deletes or restores them. Report their directories
on every outcome.
A failure or unknown result leaves the machine pending and stops further
writes on it. Use the maintainer's
[private recovery](../installation/install-command.md#verify-immediately-after-apply)
before another attempt. Never replace missing evidence with a new snapshot or
blindly restore a backup.

### Apply Claude Code settings

Before a Claude operation, set `settings_target="$HOME/.claude/settings.json"` on macOS or
`$settingsTarget = Join-Path $HOME '.claude/settings.json'` on Windows.
Then [retain its review state](#hold-each-settings-review-against-its-input)
before each relied-on status check. Check `chezmoi status --recursive=false`
on that target, keeping errors private. On Windows call
`Invoke-AgentSettingsCommand -Command @('status', '--recursive=false', $settingsTarget)`,
require exit 0 and inspect only its returned status names.

Stop on an error, an unexplained target, an edit in the first column or an
existing unmanaged target. If the checkout already holds the confirmed commit
and Claude settings would change without a proven pre-update drift check for
this update, stop before writes, keep the machine pending and hand the private
preview to the maintainer. Even a single ` M` can include older unapplied
changes. The confirmed commits must explain every
proposed change. Review their public source diff instead of printing a
home-file diff.
After the check, compare input state again. With no proposed change, leave
the file alone and retain the reviewed state through the final checks.
Otherwise [apply and verify the selected settings file](#apply-and-verify-a-settings-file).

### Apply when the merge leaves the Codex config unchanged

Before applying unrelated targets, select `~/.codex/config.toml` and capture
its state privately with the common state function. Retain the result in
`codex_before_others` or `$codexBeforeOthers`, separately from any review
evidence. Then complete [Apply and verify the other files](#apply-and-verify-the-other-files),
including the separate Claude settings path. Before comparing Codex state,
set `settings_target="$HOME/.codex/config.toml"` on macOS or
`$settingsTarget = Join-Path $HOME '.codex/config.toml'` on Windows again.
Compare with the captured result. Report any change without attributing it to a process.
An unreadable state stops the machine. A detected change proceeds to the same
final verification decision as an unchanged file.

Keep Codex selected for the discarded-output `verify` command from
[Apply and verify a settings file](#apply-and-verify-a-settings-file). For this
decision only, exits 0 and 1 are expected. On Windows, inspect the numeric result
from `Invoke-AgentSettingsCommand` directly before choosing the branch. A
launch error stops the machine. Handle the returned exit code as follows:

- Exit 0 completes Codex's final verification without writing it.
- Exit 1 requires a [retained review state](#hold-each-settings-review-against-its-input)
  around the full masked comparison. If both versions evaluate, ask whether to
  apply the file. Show the differing public setting names, the number of other
  changes and an unexpected Mac mode. Ask after the other files are applied.
  No content backup is authorized for this unrelated drift before the answer.
  Keep the machine pending until the maintainer decides. After the answer,
  compare the retained input again. A changed or unavailable state requires
  a new preview and decision, even if the names and counts match. `Leave it`
  completes the machine with the difference recorded. `Apply it` authorizes
  [Write the Codex config](#write-the-codex-config), including other counted
  changes. If evaluation fails, offer no apply and hand the private preview
  to the maintainer.
- Any other exit status stops the machine.

### Apply when the merge changes the Codex config

Both clients may stay open. Work in the following order:

1. Check for drift with steps 1 to 3 of
   [Update the managed checkout](#update-the-managed-checkout). For Codex,
   [capture its review state](#hold-each-settings-review-against-its-input),
   run the masked comparison with the full public list and compare state
   immediately afterwards. Act on the comparison result:
   - With no setting name and `other changes: 0`, continue. Layout, comments
     or file mode can still differ.
   - With any other difference, stop before updating and leave the machine
     pending. The maintainer resolves the drift or takes the private preview.
     Reconciliation requires a new captured state and drift review.
   - With an unevaluable version, hand the private preview to the maintainer.

   If the checkout already holds the confirmed commit, begin with a new
   captured state and the post-update comparison instead of a pre-update
   drift check.
2. Do steps 4 and 5 of [Update the managed checkout](#update-the-managed-checkout).
   Before comparing Codex's retained input after the update,
   set `settings_target="$HOME/.codex/config.toml"` on macOS or
   `$settingsTarget = Join-Path $HOME '.codex/config.toml'` on Windows again.
   Compare before the next preview.
   For Claude, the separately guarded status checks cover both sides of the
   update. A changed input invalidates the earlier review.
3. Run the masked comparison with the public list narrowed to the confirmed
   commits. Compare input state again after the preview. Any other counted
   change or unevaluable version stops the machine before application and
   hands the private preview to the maintainer.
4. [Apply and verify the other files](#apply-and-verify-the-other-files),
   including Claude settings. For each subsequent Codex input comparison and
   `verify` decision, set `settings_target="$HOME/.codex/config.toml"` on macOS or
   `$settingsTarget = Join-Path $HOME '.codex/config.toml'` on Windows again.
   Recheck the retained input, then use the decision described in the unchanged
   case. Exit 0 leaves Codex untouched. Exit 1 proceeds to
   [Write the Codex config](#write-the-codex-config). Other results stop.

### Write the Codex config

Before writing Codex, set `settings_target="$HOME/.codex/config.toml"` on macOS or
`$settingsTarget = Join-Path $HOME '.codex/config.toml'` on Windows.
Compare its live state with the retained
review state. Follow [Apply and verify a settings file](#apply-and-verify-a-settings-file).
After its backup and rendering step, repeat the masked comparison and the
input-state check before proceeding to apply. Both the approved masked result
and the retained reviewed input must still match. Reuse that backup and
expected output for the write and verification.

### Resume after a stop

Resume under the recorded [confirmation](#confirm-before-applying), preserving
completed work. An actual apply, saved-output, access or final-check failure
requires the maintainer's recovery decision before continuing, even if a later
comparison matches. Before any new preview, write or completion decision,
reconcile every settings write recorded as started.

For each started write without recorded success for the original saved-output
and native-access checks, compare the current file with that write's original
expected output and access evidence. A fresh render, `verify` alone or a new
snapshot cannot supply the missing checks. Record success only when the
original checks can still be established. If evidence is missing, a comparison
fails or the result remains unknown, keep the machine pending and request the
maintainer's private recovery decision. Do not reapply or declare the machine
complete. Retain earlier copies for recovery.

A skill switch also follows [Resume an interrupted switch](./ai-agents/install-skills.md#resume-an-interrupted-switch).
Its accepted partial lockfile does not waive settings reconciliation.

For a deferred entry, use the [checked target and range](#resume-deferred-application).
Recover the actual recorded pre-update `MACHINE_COMMIT`, the confirmed commit
and the listed intervening commits for that update before choosing the Codex
case. Use that original range even when the checkout is now updated. If the
update has not started, verify the original commit against the confirmed
checkout instead.
If the range cannot be established, stop and hand the machine to the
maintainer with the [updated-checkout steps](#hand-off-an-updated-checkout)
when it is already updated. State the unknown range and withhold agent apply
and skill-switch rollback commands.

Once prior writes are reconciled, inspect the checkout's current branch,
status and commit. If application is complete, finish the outstanding checks
without repeating the apply. Otherwise, if the update has not happened,
return to the first unfinished step of [Update the managed checkout](#update-the-managed-checkout),
with fresh checks and any renewed confirmation its rules require. Do not
require the confirmed commit to be checked out before that update. If the
checkout already holds it, finish outstanding initialization and repeat step 5,
including the Claude pre-update-evidence stop and, on a Mac, the check for
[Simlock's old login service](#a-mac-with-simlocks-old-login-service). For settings still to be
written, capture a new review and any consent it requires, then prepare new
comparison evidence. Continue at the first unfinished operation in the
machine's Codex case.

### Release the mise trust and versions a run recorded

Follow [Record and release mise resources](./mise-resource-release.md)
for development recording and cleanup at Release entry, including when no
machine is affected.

Apply comes before release. Loop Engineering's
[Release a Finished Change](../../.agents/skills/loop-engineering/references/phase-progression.md#release-a-finished-change)
deletes the run's local branch, which cannot happen while that branch is checked
out in the source checkout, and a session there switches that checkout to
`main` as part of applying. So such a run applies first and releases its
recorded resources afterwards, and a stop before the switch leaves both undone.

### Hand off the other machines

For the first apply that registers `rex-sessions`, include
[Finish sessions that the earlier procedure started](#finish-sessions-that-the-earlier-procedure-started)
in every handoff, even for an updated checkout. Include the client restart
steps for immediately after the apply.

Before preparing or issuing a handoff, MUST complete the
[mandatory entry checks](#mandatory-entry-checks).

A run hands a machine to the maintainer only when it cannot apply it or a person
must act:

- the maintainer declined it in the [confirmation](#confirm-before-applying);
- the Codex config needs a private preview;
- the checkout is already updated and its actual pre-update `MACHINE_COMMIT`
  is unknown;
- `chezmoi init` has a new prompt;
- the confirmed commits make a change that an
  [apply by path skips](#apply-and-verify-the-other-files);
- the run's session is in a second clone or is a cloud session, which hands over
  every affected machine;
- the confirmation left out a skill effect that the machine needs.

An unreachable machine, or an unanswered question, stays `pending` instead. For
each machine handed over, give the maintainer, as a manual step in the completion
report and in the run-state comment, individual commands for that machine plus
the native checks: the Bash commands below for `axmb` and `pbmb`, with that
machine's name in the lockfile check, and the PowerShell commands for `axpc`.
When that machine's checkout already holds the confirmed commit, whoever updated
it, say so, name the commits, say whether the run's drift check passed before the
update, and give only the [steps for an updated checkout](#hand-off-an-updated-checkout).

Include the [mandatory entry checks](#mandatory-entry-checks) and the
[private Codex preflight](../installation/install-command.md#privately-preview-codex-configuration)
with every handoff, together with the [common settings precautions](../installation/install-command.md#apply-settings-while-clients-are-running)
for both files. Cover private backups, full preview, immediate input and output
comparisons, native access, recovery and sanitized reporting. A person
applying by hand reads the whole diff, including the Codex config, in a private
terminal outside agent logs. Every handoff also gives the comparison and [switch
of the global skills](#hand-off-a-switch-of-the-global-skills), which ends in the
single apply when the skills match, and names the skill effects it can have:
installing and removing skills and replacing the lockfile.

Require the maintainer to run one command at a time and check its output and
immediate exit status after each: `$?` in Bash, `$LASTEXITCODE` for native
PowerShell commands and `$?` for PowerShell cmdlets. Do not hand over whole
blocks to paste. The maintainer checks the checkout and reads the diff in
private. This inspection alone needs no recovery backup:

```sh
chezmoi git -- status -sb
chezmoi diff
```

Stop unless the checkout is clean on `main` tracking `origin/main` and the diff
is empty, apart from a Codex config difference that the maintainer accepts in this
private preview and the lockfile, either the merged one or one that an
interrupted switch left, which the checks in [Update the managed
checkout](#update-the-managed-checkout) establish after `chezmoi git -- fetch`
with `origin/main` in place of the commit. Edits made at home are adopted first.
On `axmb`, have the maintainer [check for a local command before adopting `/coord`](./ai-agents/skill-sets.md#check-for-a-local-command-before-adopting-coord)
only for first adoption, including retries.
On a Mac, also check for an unmanaged `~/.agents/docs/mobile-devices.md` or
`~/.agents/docs/maestro.md` when the merge starts managing it, and do Simlock's
checks before its first apply, as step 4
there says. A Mac with either file of [Simlock's old login
service](#a-mac-with-simlocks-old-login-service) does the steps of the switch that
come before the apply after
the pull below, applies only when both files are gone, and does the remaining
steps after the apply. Note
the commit that `rev-parse` prints, which is `MACHINE_COMMIT` if a switch of the
global skills has to [go back](./ai-agents/install-skills.md#go-back). After
the pull, before the final `chezmoi diff` below, [prepare one settings file at a time](../installation/install-command.md#back-up-settings-before-writing).
Back up, render and save each file's variables before starting the next.
In Bash:

```bash
chezmoi git -- rev-parse HEAD
managed_before="$(chezmoi managed)"
chezmoi git -- pull --ff-only
managed_after="$(chezmoi managed)"
diff <(printf '%s\n' "$managed_before") <(printf '%s\n' "$managed_after")
chezmoi diff
```

In PowerShell:

```powershell
chezmoi git -- rev-parse HEAD
$managedBefore = chezmoi managed
chezmoi git -- pull --ff-only
Compare-Object $managedBefore (chezmoi managed)
chezmoi diff
```

The `diff` of the two lists exits 1 when targets were added or removed, and
`Compare-Object` prints nothing when the list is unchanged. Stop before applying
unless the diff shows only changes the merged pull request explains and the Codex
config difference already accepted. If the merge
changed `config/.chezmoi.toml.tmpl`, run `chezmoi init` first, answering a new
prompt, and repeat the snapshot, render and preview with the new configuration. Then
[compare the destination immediately before apply](../installation/install-command.md#compare-immediately-before-apply)
and run the single apply, or [the switch](#hand-off-a-switch-of-the-global-skills)
in its place.

```sh
chezmoi apply
```

Immediately [compare both settings files with their saved expected output and
check native access](../installation/install-command.md#verify-immediately-after-apply).
Stop on failure before these final checks.

```sh
chezmoi verify
chezmoi diff
jq empty "$HOME/.claude/settings.json"
```

`verify` MUST succeed and the final diff MUST be empty.
No machine is applied and verified until these checks finish. On Windows, add the
native checks the change needs, for example SSH ACLs with `Get-Acl` and
`ssh.exe -G <host>`, or a new Claude session for hook changes. Do not infer
native Windows Codex path matching or the `Get-Acl` comparison from a substituted
render.

#### Hand off an updated checkout

The checkout already holds the named commit, so there is nothing to pull.
For a [later checkout commit](#resume-deferred-application), name the actual
`HEAD` and the earlier entry. State whether the actual pre-update
`MACHINE_COMMIT` is known. An unknown range is a handoff reason, not a value
to guess. If application is complete, verify the checkout and finish the
outstanding checks without applying again. Otherwise the maintainer privately
reviews and accepts all unapplied changes. When no drift check passed before
the update, the diff can also show edits made at home.
On `axmb`, have the maintainer [check for a local command before adopting `/coord`](./ai-agents/skill-sets.md#check-for-a-local-command-before-adopting-coord)
only for first adoption, including retries.
[Prepare one settings file at a time](../installation/install-command.md#back-up-settings-before-writing),
saving each set of variables before starting the next. Then review the private
[snapshot and preview](../installation/install-command.md#snapshot-and-preview):

```sh
chezmoi git -- status -sb
chezmoi git -- rev-parse HEAD
chezmoi diff
```

Stop unless the checkout is clean on `main` at the named commit and the
maintainer accepts every difference. The named commits MUST explain the other
files; an edit made at home is adopted first. The Codex config may also differ in its own settings, which only this private
preview shows. On a Mac, when this apply first places Simlock's files, do
[its checks](../installation/simlock.md#before-the-first-apply-on-a-mac) now.
A Mac with either file of [Simlock's old login
service](#a-mac-with-simlocks-old-login-service) does the steps of the switch that
come before the apply now,
applies only when both files are gone, and does the remaining steps after the
apply.
If the run left `chezmoi init` to do, run it and repeat the snapshot, render
and preview. Continue at the comparison immediately before apply and finish
with the single apply, or [the
switch](#hand-off-a-switch-of-the-global-skills) in its place, and the checks
above.

#### Hand off a switch of the global skills

After the preview, the maintainer [defines the switch's
commands](./ai-agents/install-skills.md#define-the-commands) in the same shell and
runs the comparison. When it lists a skill to install or remove, they replace the
single apply with [steps 2 to 6 of the
switch](./ai-agents/install-skills.md#run-the-switch), applying the common settings
checks immediately before and after every write in that switch, including any
additional full apply and a resumed step. When only the lockfile's bytes differ, they run step 5 and then the
single apply. When the skills match, they run the single apply.
When the run had already updated the checkout, the handoff names the commit it
held before as `MACHINE_COMMIT`, which [going
back](./ai-agents/install-skills.md#go-back) needs. If that commit is unknown,
provide only the read-only comparison and report the missing rollback basis.
Do not start the switch or supply its rollback commands until the maintainer
resolves that basis.

For the coordination adoption on an existing `axmb`, the handoff also names a
separate pending coordination transition. After the manual apply and its
verification, have the maintainer return the result to the agent delivering
the merged change. That agent resumes
[Retire pm on axmb](../installation/install-command.md#retire-pm-on-axmb),
with the fresh-client checks assigned in the confirmation: both skills in both
clients, plus the role, scope and approval-boundary checks in each. Follow that
sole procedure through the conversation transition, separate removal
confirmation and final checks. A new machine needs no retirement.

Carry the transition's recovery evidence in a private record across the
handoff and resumption: client-check results, conversation-transition progress,
removal check digest and completed removal steps. Keep private paths, client
and conversation details, and the digest out of public run state. Report only
the sanitized transition outcome there.

### Record each machine's status

Before recording a post-integration status, MUST complete the
[mandatory entry checks](#mandatory-entry-checks).

Before declaring a machine applied and verified, reconcile all started
settings writes under [Resume after a stop](#resume-after-a-stop). Missing
checks cannot be replaced by a fresh render or a completed skill switch.
Record the outcome per machine in an append-only run-state comment on the
source tracking issue or, after transfer, on the application issue. Use one
of the following four statuses:

- `applied and verified`, with the date and the outcome that allowed it, when the
  run applied the machine or the maintainer reported it. A Codex config that the
  maintainer chose to leave as it is, or that changed independently and still
  verifies, is recorded with it;
- `not affected`, with the reason;
- `handed to the maintainer`, with the commands listed for it, when the
  maintainer declined it or a person must act: a private Codex preview, a new
  `chezmoi init` prompt, an unknown pre-update commit on an updated checkout,
  a change that an apply by path skips, a second clone or a cloud session;
- `pending`, when the question is unanswered, the machine is unreachable or a
  stop waits for the maintainer's decision, including on a remaining Codex
  difference, and when application fails or its outcome is unknown. Before the
  maintainer reports integration, every affected machine is `pending`.

For a confirmed apply, the comment also records the commit and confirmation
evidence. For each updated machine, record the pre-update commit and drift
check result. For an updated checkout with an unknown range, record what
is unknown and use the [handoff restrictions](#hand-off-an-updated-checkout).
For a switch of the global skills, record the finished steps and the loading
check's result, or that the check is the maintainer's. Exclude private Codex
values, key names, connector IDs and paths.

For a machine `handed to the maintainer`, keep that status until the maintainer
reports application. Cite that report when recording `applied and verified`.
For the coordination adoption on an existing `axmb`, this settles the
machine's application status only. Keep the coordination transition
recorded separately as pending until the delivering agent completes
[Retire pm on axmb](../installation/install-command.md#retire-pm-on-axmb),
including its final checks. Retain the four machine statuses above; the
transition is a separate record, not a fifth status. Do not declare the
adoption complete or close its issue while that transition is pending, failed
or unknown. Then assess closure under the full
[Tracking issue completion](./change-delivery.md#tracking-issue-completion)
decision; an umbrella issue stays open while accepted work remains unfinished.

### Reconcile machine history

Use one writer per machine for discovery, handoff, correction and closure.
Check active runs and their latest checkpoints. If another session owns the
machine, record the source and commit for that writer in run state and
report the handoff to the maintainer. Confirm ownership with the maintainer
when unclear. Verify an interrupted writer has stopped before taking over.
Record the writer's session and machine in the source checkpoint before
starting. Read back the latest claims and record when the writer stops.
If claims overlap, stop and have the maintainer designate one writer.
Hold competing writes and dependent closure while ownership is uncertain.

Coordinate one writer per shared source issue for all checkpoints and closure,
even when different sessions own its machines. Apply the same ownership checks
to that writer. Record each machine's handoff for the source writer in run
state. Before each append or closure, the source writer reads the latest
verified records and combines the state for every machine and integrated part,
including pending work, unresolved starts and transfer links. Read back each
append. If records conflict, reconcile the source and application histories
against the evidence and append a corrected source checkpoint before relying
on it. Hold dependent action and closure until the correction is verified.

Use a qualified [GitHub route](../../.agents/skills/github-operation/references/channel-selection.md)
to enumerate all pages of open and closed repository issues, excluding PRs.
Check titles, bodies and all comment pages for the profile, including
equivalent application issues and source checkpoints without a destination
link. Follow references in both directions. Search results alone can miss
recent writes. Before each operation named in the [entry checks](#mandatory-entry-checks),
refresh this history. From a verified baseline, a complete read of changes
since that baseline suffices if it covers new issues, comments, edits and
state changes. Otherwise repeat the full read. Hold dependent operations
when history is incomplete.

Match each entry to its machine, source issue and full integration commit.
Check for unfinished transfers, interrupted applications and closures without
read-back. If a machine write could have started and its result is missing,
treat the outcome as unknown until evidence establishes what ran and the
result. Include other-file applies and skill switches as well as settings
writes. Preserve the original update range and reconcile the actual state
under [Resume after a stop](#resume-after-a-stop) before retrying.
A failed or unknown write blocks later previews and writes on that machine,
even for another confirmed commit, until reconciliation and any required
maintainer recovery decision. Record the failure or uncertainty and the
outstanding work on GitHub while machine operations are blocked.

Before creating a destination or deciding closure, recover outstanding work
even when the machine is offline. Include confirmed failures found only on
a source issue and late entries on closed issues. For an unlinked start with
unknown outcome, retain the source and request recovery. Handle each
confirmed transfer below, including work from earlier runs.

### Track deferred application

After integration, transfer confirmed outstanding application work in any
of these cases:

- The machine is unreachable.
- Application fails.
- A person must take over.

Keep the actual status and reason. A missing answer alone does not qualify.
If the application outcome is unknown, keep the source open and record the
uncertainty even after a human handoff. If application is known incomplete
but the pre-update commit is unknown, transfer the work with the unknown
range and [updated-checkout restrictions](#hand-off-an-updated-checkout).

Follow these steps for each confirmed transfer:

1. [Reconcile machine history](#reconcile-machine-history). Resolve ambiguous
   matches with the maintainer before writing. Reuse the open
   application issue for that profile, including an equivalent with a
   different title. If none exists, first recover any prematurely closed
   destination with outstanding work as described below. If there is still
   no open issue, create `Pull and apply dotfiles changes on MACHINE` with
   the profile name, for example `Pull and apply dotfiles changes on pbmb`.
   In the body identify the machine and the purpose of the issue. Verify
   the stored title, body and open state. Assign the authenticated operator
   on creation and verify assignment. Follow the
   [GitHub issues guide](../../config/dot_agents/docs/github-issues.md.tmpl)
   for creation and actual work. Keep normally completed issues closed.
   A successful apply needs no new issue and leaves other outstanding entries open.
2. Append a [checkpoint](./ai-agents/run-state-checkpoints.md#write-a-checkpoint)
   to the application issue for each eligible transfer by source issue and full
   integration commit. Record these details:

   - The machine and a link to the source checkpoint.
   - The actual status and reason.
   - The remaining steps and any recovery restrictions.

   Use the machine-specific instructions above for human handoffs. Keep private evidence local.
   Preserve earlier entries and both issue bodies. A retry of the same pair
   uses the existing entry. Two merges from the same issue need two entries.
   For changed evidence, append a correction linked to that entry.
3. Read back the open destination and entry. Append its link to the source
   checkpoint history for that machine and commit. Verify both records and
   the destination's open state before [source closure](./change-delivery.md#tracking-issue-completion).
   A missing or uncertain record leaves the source open. On retry, finish
   only missing steps. Recheck each destination against current history
   at closure, including on resumption. Reconcile uncertain creation against
   open and closed candidates before retrying. If the outcome is still
   unknown, hold creation and source closure.

If concurrent writers created duplicates, coordinate one writer and keep
the oldest matching open issue. Check each issue for other work before
consolidating. Preserve every entry and its evidence, including completed
work, by linking to the original history. Copy missing
outstanding entries once and verify corrected links on all affected sources,
including closed ones, before closing a confirmed redundant issue as a
duplicate. If a late entry landed on a closed issue, move it to the current
open issue by the same steps. Reopen the prematurely closed issue only if
there is no open destination. Preserve history and verify every correction.
Hold closure on ambiguous matches, unrelated work or a maintainer hold.
After any closure, check for late entries as described below, including
on an issue closed as a duplicate.

### Resume deferred application

Read the application issue and recover each source's plan, checkpoints,
confirmation and original update range under [run recovery](./ai-agents/resume-run.md#retrieve-state-on-resume).
Reconcile machine history first, even when the source is closed. Process
outstanding entries oldest integration first. Before each entry, read the
managed checkout's branch, status and `HEAD` under
[Find the machines the run can apply](#find-the-machines-the-run-can-apply).
In the run's checkout, fetch and use `git merge-base --is-ancestor` with
full SHAs to compare the machine's `HEAD` with the entry commit. Stop on
missing evidence, divergent history or a changed checkout. If `HEAD` is
equal to or an ancestor of the entry commit, follow this guide from the first
unfinished step with [confirmation](#confirm-before-applying) for that commit
and machine.

If the entry commit is an ancestor of a later `HEAD`, keep the checkout there.
Use these checks before continuing:

1. Require a clean `main` tracking `origin/main`. Verify in the run's checkout
   that the machine's `HEAD` is an ancestor of `origin/main` and check the
   maintainer's integration report for that later commit.
2. Preserve each entry's original range and evidence. Recover the actual
   pre-update commit, intervening commits and drift evidence for the update
   that brought the machine to `HEAD`. If a required pre-update range is
   unknown, stop and use the [updated-checkout handoff](#hand-off-an-updated-checkout)
   naming the actual `HEAD`. Otherwise require [confirmation](#confirm-before-applying)
   for that later commit, machine and intervening changes before proceeding.
3. Use the verified `HEAD` as the confirmed target. Follow [Resume after a stop](#resume-after-a-stop)
   with the recorded range for that update. For each entry, use its own
   evidence to identify the remaining checks and run them against `HEAD`.
   Keep its original requirements and restrictions.
   Never roll back or repeat a completed apply. A later apply does not
   establish earlier checks. If the remaining checks cannot be established,
   keep the entry outstanding and report the blocker.

Record verification or the remaining blocker per entry on the application
issue, including the full SHA checked. On verification, append
`applied and verified` and the evidence link to the source for that
machine and original entry commit. Verify both records before closing the application issue.
For a split change, the final source checkpoint records completion for that
machine and commit even while the source remains open for later parts.

Before closing, re-read the full history and check for new entries, unresolved
starts and holds. Close as completed only when every entry is applied and
verified and all other obligations are complete. After any application issue
closure, read back its state and all entries again. If a concurrent update
left work outstanding, use the [transfer recovery steps](#track-deferred-application).
A fresh run performs the same reconciliation even if the previous session
stopped between closure and read-back. If only the source is still open,
finish its missing checkpoint or closure under the original completion rules.
