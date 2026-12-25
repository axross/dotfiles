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
work around those boundaries.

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

After that check, ask the maintainer one question for the merge. It names:

- the commit to apply;
- each affected machine and whether it is reachable;
- for each machine, any other commits the update would bring, listed by
  `git log --oneline MACHINE_COMMIT..COMMIT` in the run's checkout;
- the machines where Codex must be stopped first;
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
  loading. Say that sessions already running there keep the old agreement and
  must be restarted.

Name those effects for each machine whose recorded lockfile differs between
`MACHINE_COMMIT` and the commit, `MACHINE_COMMIT` being defined below, unless
the change records that machine's own CLI run. When the comparison later finds a
skill to install or remove on a machine whose effects were not named, ask before
installing or removing anything.

The maintainer chooses all the machines, some or none. For a machine where Codex
must be stopped, choosing it also states that Codex is stopped there. That
statement covers only the work that follows at once: after an interruption or a
delay, ask again before the backup.

An instruction given after the merge to apply it to named machines, or to all of
them, is the confirmation for the commit merged at that time. It replaces the
question for what it covers. Ask only about what it did not cover, such as other
commits the update would bring, stopping Codex, the Simlock
points above or the skill effects: an
instruction that does not name the skill effects does not cover them. An effect
the maintainer leaves out is handed to them, and the run takes no step that
depends on it until they report it done and the run has checked it.

Before the answer, there is no pull, backup or home change on any machine.
Without an answer the machines stay `pending`. Plan approval and a plan-gate
delivery answer are not this confirmation.

The confirmation holds for that commit on those machines until each is applied,
also in a resumed session when run state records its evidence. A later commit
needs a new one. Record the commit, the machines and the evidence in run state.

To know where Codex must be stopped, decide each machine's case from the commits
it would receive, in the run's checkout. `MACHINE_COMMIT` is the commit the
machine's checkout holds or, when it already holds the merged change, the commit
before that change:

```sh
git diff --name-only MACHINE_COMMIT COMMIT -- ':(top)config/dot_codex/modify_private_config.toml' ':(top)config/.chezmoitemplates/codex-config'
```

If it prints a file, the merge changes how the Codex config renders:
[follow the changed case](#apply-when-the-merge-changes-the-codex-config). If it
prints nothing, [follow the unchanged case](#apply-when-the-merge-leaves-the-codex-config-unchanged).
These two files render the Codex config and read no other source file; a change
that makes them read one adds it to this command. A change to
the agreement copy `~/.codex/AGENTS.md` alone is the unchanged case, as is any
other change. If the command fails, for example because the run's checkout lacks
the machine's commit, stop for that machine.

A Codex-hosted run hands over a machine where stopping Codex would stop the run
itself.

### Apply on a confirmed machine

Before any backup, preview or apply, MUST complete the
[mandatory entry checks](#mandatory-entry-checks). Then follow the
machine's Codex case, decided in [Confirm before applying](#confirm-before-applying):

- Unchanged: work through [Update the managed checkout](#update-the-managed-checkout),
  then [the unchanged case](#apply-when-the-merge-leaves-the-codex-config-unchanged).
- Changed: start at [the changed case](#apply-when-the-merge-changes-the-codex-config).
  It backs up and checks the Codex config before the update, and calls the update
  steps in its own order.

In either case, compare the installed global skills on every confirmed machine,
after the preview and before any apply, even when the change does not touch the
machine's lockfile or the checkout already holds the commit. Steps 1 and 2 of
[Switch the global skills with the
change](#switch-the-global-skills-with-the-change) say how, and what each result
leads to.

On a machine other than the run's own, also follow
[Apply on another machine through Rex](#apply-on-another-machine-through-rex).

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
- Never run `chezmoi diff` without naming targets, and never name the Codex
  config in one. Commands that list changes, check drift, compare, apply and
  verify the other files name their targets, and name neither the Codex config
  nor a directory that contains it. The one exception is a missing `~/.codex`,
  which `apply --recursive=false` on that directory creates without evaluating the
  config. This also keeps them working when that file
  cannot be evaluated. `chezmoi managed` alone takes no target: it lists paths
  without evaluating a file.
- A command that evaluates or parses the Codex config discards its error output
  and reports only the exit status or the
  [masked comparison](../installation/install-command.md#compare-codex-configuration-without-showing-values).
  Error text can contain the file's keys and values. An unexpected status is a
  stop, never "unchanged".
- Never print, read or diff `~/.codex/config.toml` or a backup of it. Compare them
  only by hash, by `cmp -s` or with the masked comparison.
- A stop is reported and does not block the other machines. Report file names and
  statuses, and never copy lines of a home file or a diff into an issue or a pull
  request.
- Report every Codex config backup the run made, whatever the outcome, and say
  whether Codex can start again. After a stop before the file is written, it can.

To name every target except the Codex config, define this function in the same
shell call that uses it. It takes the targets from `chezmoi managed` and refuses
to run without any:

```sh
chezmoi_others() {
  local list target targets
  targets=()
  list=$(chezmoi managed --include=files,dirs,symlinks </dev/null) || return 70
  while IFS= read -r target; do
    case "$target" in
      '' | .codex | .codex/config.toml) ;;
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
        Where-Object { $_ -and $_ -cne '.codex' -and $_ -cne '.codex/config.toml' } |
        ForEach-Object { Join-Path $HOME $_ })
    if ($targets.Count -eq 0) { throw 'no targets: stop' }
    $null | chezmoi @Command --recursive=false @targets
}
```

### Apply on another machine through Rex

A run reaches another machine only through a Rex session on that host, for the
read-only check and for the confirmed apply.

1. Open a session on the host with `rex -S HOST_LABEL new NAME --json`, and name it as
   [Rex naming](../../config/dot_agents/docs/rex-naming.md.tmpl) sets out
   (deployed as `~/.agents/docs/rex-naming.md`). The installed `rex` skill, or
   `rex skill show`, gives the commands that open a session, send input and read
   the screen.
2. Run `chezmoi data --format json | jq -r .machine` there first. It MUST print
   the expected machine. If it prints anything else, stop on that machine and
   close the session.
3. Run the machine's native commands, one at a time.
4. Stop at a command that waits for input. Interrupt it with
   `rex -S HOST_LABEL send-key -b BLOCK_ID ctrl+c` and type no answer.
5. Close the session the run opened, also after a stop:
   `rex -S HOST_LABEL session kill SESSION_ID`. Close no other session.

### Switch the global skills with the change

A change of the recorded global skills reaches a machine through the sequence in
[Switch a machine's global skills](./ai-agents/install-skills.md#switch-a-machines-global-skills),
which owns its commands, its interruption rule and the way back. It runs one
machine at a time, under the machine's Codex case:

1. Work through the case's backup, drift checks, update and preview as usual.
2. On the machine, [define the switch's
   commands](./ai-agents/install-skills.md#define-the-commands), which MUST NOT
   report that `XDG_STATE_HOME` is set, and run the comparison. It runs when the
   checkout already holds the commit too, because a full apply can bring the new
   files and lockfile without the skills. When it prints `skills match` alone,
   apply as the Codex case says. When it adds `lockfile bytes differ`, apply the
   other files as the case says, then run step 5 of the switch and only then the
   verification.
3. Otherwise, run step 2 of the switch, which installs the missing and changed
   skills and checks them.
4. Apply the other files as the machine's Codex case says, naming every listed
   target except `.agents/.skill-lock.json`. Leave
   [its verification](#apply-and-verify-the-other-files) for step 6 below, because
   the lockfile stays open until then. In the changed case, [write and verify the
   Codex config](#write-the-codex-config) here too, before step 5.
5. Run steps 4 and 5 of the switch: remove the retired skills, then record the
   lockfile.
6. Run the verification that the Codex case left out, on every target including
   the lockfile, with its rendered-file checks. Then start the loading check's
   fresh agent session if the confirmation names it for the agent, and otherwise
   ask the maintainer to run it. A question about the Codex config's settings
   comes after this step.

Record in run state each step of the switch as it finishes. When step 2 stops only
on a 64-character folder hash, retry it as the install guide says instead of going
back. When step 2 otherwise fails before any file of the change was applied, [go
back](./ai-agents/install-skills.md#go-back) under the same confirmation, with
`MACHINE_COMMIT` as the commit to return to. When it fails in a repair, after a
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
   applies, do Simlock's checks that step 4 names on a Mac, then continue at step
   5, where every difference has to be explained by the confirmed commits.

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
   The Codex config has its own rules in the two Codex cases.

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
   `~/.agents/docs/mobile-devices.md`, check that no unmanaged file, including a
   symlink, already exists there. If one does, stop without changing or adopting
   it until its owner reconciles the conflict. Before the apply that first places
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

5. List the targets to apply, those with a letter in the second column:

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

   Then read what the update changes:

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

Both Codex cases use these steps for every changed target except the Codex
config. The [unchanged case](#apply-when-the-merge-leaves-the-codex-config-unchanged)
runs the apply inside its own before-and-after comparison. Name every target
`status` listed, including new directories, so that the apply creates them; a
[switch of the global skills](#switch-the-global-skills-with-the-change) leaves
the lockfile out here and verifies later. For example:

```sh
chezmoi apply --no-tty --recursive=false "$HOME/.claude/settings.json" </dev/null
```

On `axpc`:

```powershell
$null | chezmoi apply --no-tty --recursive=false (Join-Path $HOME '.claude/settings.json')
```

An apply by path skips these, and `verify` by path does not notice. If the
confirmed commits bring one, hand the machine to the maintainer:

- a removal, from `.chezmoiremove`, a `remove_` entry or an `exact_` directory;
- a `run_` script;
- an attribute change to the `.codex` directory.

On 2026-12-22 the source has no such removal or script.

Never run `apply` without naming targets. If `status` lists nothing, there is
nothing else to apply.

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

Then run only the applicable safe, read-only checks of the rendered files,
selected through the [verification entry](./testing/verification-commands.md#choose-checks-for-the-changed-surface),
such as `jq empty "$HOME/.claude/settings.json"`, `bash -n` on a changed script
and `cmp "$HOME/.agents/AGENTS.md" "$HOME/.codex/AGENTS.md"` after an agreement
change. On `axpc`, add the native checks the change needs, for example SSH ACLs
with `Get-Acl` and `ssh.exe -G <host>`, or a new Claude session for hook changes,
because a render on another OS does not establish them. See
[Windows evidence](./testing/debugging-configuration.md#windows-evidence). Do not
run a second apply, scratch setup, seeded rejection or executable fixture against
a real home. A switch's apply of the lockfile is a step of the same application,
not a second apply. Report any failure and leave the machine as it is; do not
retry by overwriting local edits.

An apply only places Simlock's settings and start script, and starts nothing.
Installing its tool, switching a Mac, starting or restarting Simlock and
preparing device models are separate operations in
[Simlock on the Macs](../installation/simlock.md). The apply confirmation does
not cover them: run one only with the maintainer's own yes, when no session uses
a device.

### Apply when the merge leaves the Codex config unchanged

Codex keeps running. Apply the other changed targets and compare the Codex
config's bytes and its mode or ACL from before and after. Name the changed
targets in place of the example:

```sh
codex="$HOME/.codex/config.toml"
codex_state() {
  if [ -e "$codex" ]; then shasum -a 256 <"$codex" && stat -f '%Lp' "$codex"; else echo absent; fi
}
if before=$(codex_state); then
  chezmoi apply --no-tty --recursive=false "$HOME/.claude/settings.json" </dev/null
  echo "apply rc=$?"
  if after=$(codex_state) && [ "$after" = "$before" ]; then
    echo 'Codex config unchanged'
  else
    echo 'Codex config changed or unreadable'
  fi
else
  echo 'Codex config unreadable: stop'
fi
```

On `axpc`:

```powershell
$codex = Join-Path $HOME '.codex/config.toml'
function Get-CodexState {
    if (Test-Path -LiteralPath $codex) {
        (Get-FileHash -Algorithm SHA256 -LiteralPath $codex -ErrorAction Stop).Hash
        (Get-Acl -LiteralPath $codex -ErrorAction Stop).Sddl
    } else { 'absent' }
}
try {
    $before = (Get-CodexState) -join "`n"
    $null | chezmoi apply --no-tty --recursive=false (Join-Path $HOME '.claude/settings.json')
    "apply rc=$LASTEXITCODE"
    if (((Get-CodexState) -join "`n") -ceq $before) { 'Codex config unchanged' } else { 'Codex config changed' }
} catch { 'Codex config unreadable: stop' }
```

[Verify the other files](#apply-and-verify-the-other-files); that MUST succeed. Then verify the Codex config, reading only the status:

```sh
chezmoi verify "$HOME/.codex/config.toml" </dev/null >/dev/null 2>&1; echo "verify rc=$?"
```

On `axpc`:

```powershell
$null | chezmoi verify (Join-Path $HOME '.codex/config.toml') *> $null
"verify rc=$LASTEXITCODE"
```

- Exit 0: the machine is applied and verified. If the comparison above reported a
  change, Codex wrote the file itself: report that.
- Exit 1: the file differs or cannot be evaluated. Run the
  [masked comparison](../installation/install-command.md#compare-codex-configuration-without-showing-values)
  with its full list.
  - If both versions evaluate, ask the maintainer whether to apply the file,
    showing the setting names that differ, the number of other changes and, on a
    Mac, the mode that `stat -f '%Lp' "$HOME/.codex/config.toml"` prints when it
    is not `600`, which other users may be able to read. Say that a
    yes also states that Codex is stopped on that machine. Ask after everything
    else on the machine is applied. Until there is an answer the machine stays
    `pending`. "Leave it" completes the machine; record the difference. "Apply
    it" applies the file also when other changes are counted. Codex is stopped,
    then:
    1. [Back up the file](#write-the-codex-config).
    2. Run the masked comparison again. It MUST equal the one shown.
    3. [Compare with the backup, apply and verify](#write-the-codex-config).
  - If it cannot be evaluated, offer no apply. Report that, and hand the file to
    the maintainer.
- Any other exit status: stop.

### Apply when the merge changes the Codex config

Codex MUST be stopped, as the maintainer's [confirmation](#confirm-before-applying)
states. Work in this order:

1. [Back up the Codex config](#write-the-codex-config).
2. Check for drift: steps 1 to 3 of [Update the managed
   checkout](#update-the-managed-checkout) for the other files. For the Codex
   config, run the [masked comparison](../installation/install-command.md#compare-codex-configuration-without-showing-values)
   with its full list, before the update:
   - No setting name and `other changes: 0` is no drift: continue. Only the
     layout, comments or file mode differ, for example after Codex added a
     setting that chezmoi keeps.
   - Any other difference is drift: stop before updating, show the comparison and
     leave the machine `pending`. The maintainer resolves the difference on that
     machine or takes the private preview. Once they say it is resolved, ask
     again that Codex is stopped and start again from step 1 with a new backup.
   - When a version cannot be evaluated, hand the machine's private preview to
     the maintainer.

   When the checkout already holds the confirmed commit, the backup and step 4's
   comparison take the place of the drift check for this file.
3. Do steps 4 and 5 of [Update the managed checkout](#update-the-managed-checkout). Apply nothing yet.
4. Run the [masked comparison](../installation/install-command.md#compare-codex-configuration-without-showing-values),
   with its list narrowed to what the confirmed commits change. If it counts any
   other change, or a version cannot be evaluated, stop: apply nothing on this
   machine and hand its private preview to the maintainer.
5. [Apply and verify the other files](#apply-and-verify-the-other-files), then
   [compare the backup, apply the Codex config and verify it](#write-the-codex-config).

### Write the Codex config

Both Codex cases that write the file use these steps. Codex, and anything else
that writes `~/.codex/config.toml`, MUST be stopped from the backup until
verification ends. A Codex-hosted run that would stop itself hands the machine
over instead.

Back up into a new owner-only directory outside the checkout, without changing
the shell's umask:

```sh
codex="$HOME/.codex/config.toml"
backup=$(mktemp -d "$HOME/.codex-backup.XXXXXXXX") &&
  printf 'Backup directory: %s\n' "$backup" &&
  { [ ! -e "$codex" ] || cp -p "$codex" "$backup/config.toml"; }
echo "backup rc=$?"
```

On `axpc`, create the directory and read who can access it:

```powershell
$backup = Join-Path $HOME ('.codex-backup.' + [guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $backup -ErrorAction Stop
"Backup directory: $backup"
(Get-Acl -LiteralPath $backup).Access | ForEach-Object { "$($_.IdentityReference)" } | Sort-Object -Unique
```

Stop unless only that user, `SYSTEM` and `Administrators` are listed. Then copy
the file and save its ACL, with the printed path in place of `BACKUP_DIRECTORY`:

```powershell
$codex = Join-Path $HOME '.codex/config.toml'
$backup = 'BACKUP_DIRECTORY'
try {
    if (Test-Path -LiteralPath $codex) {
        Copy-Item -LiteralPath $codex -Destination (Join-Path $backup 'config.toml') -ErrorAction Stop
        (Get-Acl -LiteralPath $codex -ErrorAction Stop).Sddl |
            Set-Content -LiteralPath (Join-Path $backup 'acl.sddl') -ErrorAction Stop
    }
    'backup done'
} catch { 'backup failed: stop' }
```

Just before applying, compare the file with the backup, and apply it only when
they are byte-identical. Write the printed path in place of `BACKUP_DIRECTORY`:

```sh
codex="$HOME/.codex/config.toml"
backup='BACKUP_DIRECTORY'
if { [ ! -e "$codex" ] && [ ! -e "$backup/config.toml" ]; } || cmp -s "$backup/config.toml" "$codex"; then
  chezmoi apply --no-tty --recursive=false "$codex" </dev/null >/dev/null 2>&1
  echo "apply rc=$?"
else
  echo 'changed since the backup: stop'
fi
```

On `axpc`:

```powershell
$codex = Join-Path $HOME '.codex/config.toml'
$copy = Join-Path 'BACKUP_DIRECTORY' 'config.toml'
try {
    $same = if (Test-Path -LiteralPath $codex) {
        (Get-FileHash -Algorithm SHA256 -LiteralPath $codex -ErrorAction Stop).Hash -ceq
            (Get-FileHash -Algorithm SHA256 -LiteralPath $copy -ErrorAction Stop).Hash
    } else { -not (Test-Path -LiteralPath $copy) }
    if ($same) {
        $null | chezmoi apply --no-tty --recursive=false $codex *> $null
        "apply rc=$LASTEXITCODE"
    } else { 'changed since the backup: stop' }
} catch { 'comparison failed: stop' }
```

Then verify the file and check its access. `verify` MUST exit 0, and on a Mac
`stat` MUST print `600`:

```sh
chezmoi verify "$HOME/.codex/config.toml" </dev/null >/dev/null 2>&1; echo "verify rc=$?"
stat -f '%Lp' "$HOME/.codex/config.toml"
```

On `axpc`, the ACL MUST equal the saved one. When there was no file before, only
the user, `SYSTEM` and `Administrators` may be listed:

```powershell
$codex = Join-Path $HOME '.codex/config.toml'
$null | chezmoi verify $codex *> $null
"verify rc=$LASTEXITCODE"
try {
    $savedPath = Join-Path 'BACKUP_DIRECTORY' 'acl.sddl'
    if (-not (Test-Path -LiteralPath $savedPath)) {
        'new file, readable by:'
        (Get-Acl -LiteralPath $codex -ErrorAction Stop).Access | ForEach-Object { "$($_.IdentityReference)" } | Sort-Object -Unique
        return
    }
    $saved = Get-Content -Raw -LiteralPath $savedPath -ErrorAction Stop
    if ((Get-Acl -LiteralPath $codex -ErrorAction Stop).Sddl -ceq $saved.Trim()) { 'ACL unchanged' } else { 'ACL changed: stop' }
} catch { 'ACL not verified: stop' }
```

On success, keep the backup, report its directory and tell the maintainer that
Codex can start again; the maintainer removes the backup once they accept the
result. If the apply, the verification or the access check fails, keep the
machine `pending`, ask the maintainer to keep Codex stopped and do not apply
again. [Recovering from the backup](../installation/install-command.md#verify-before-resuming-writers)
is the maintainer's.

### Resume after a stop

A run that was interrupted after updating a checkout continues from there,
without starting over, under the recorded [confirmation](#confirm-before-applying).
A machine that waits for the maintainer continues only after they decide. When an
apply, its verification or its access check failed, never apply again without
their decision.

A switch of the global skills also follows [Resume an interrupted
switch](./ai-agents/install-skills.md#resume-an-interrupted-switch). A lockfile
that its check accepts does not stop step 4 below.

Run state holds the commit before the update, which is `MACHINE_COMMIT` when
deciding the Codex case, and that the drift check passed. Then:

1. Check that the checkout is still clean on `main` at the confirmed commit.
2. Run `chezmoi init` if step 4 of [Update the managed
   checkout](#update-the-managed-checkout) calls for it and it has not run.
3. In the changed Codex case, ask again that Codex is stopped and take a new
   backup. It and the masked comparison take the place of the drift check for the
   Codex config.
4. Repeat step 5 of [Update the managed checkout](#update-the-managed-checkout).
   Its stops apply unchanged.
5. On a Mac, check for the files of [Simlock's old login
   service](#a-mac-with-simlocks-old-login-service) before any apply, as that
   section says.
6. Continue with the machine's Codex case after its update.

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

Before preparing or issuing a handoff, MUST complete the
[mandatory entry checks](#mandatory-entry-checks).

A run hands a machine to the maintainer only when it cannot apply it or a person
must act:

- the maintainer declined it in the [confirmation](#confirm-before-applying);
- the Codex config needs a private preview;
- `chezmoi init` has a new prompt;
- the confirmed commits make a change that an
  [apply by path skips](#apply-and-verify-the-other-files);
- a Codex-hosted run would have to stop itself;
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
with every handoff, covering backup, paused writers, full private preview,
immediate presence/content comparison, recovery and sanitized reporting. A person
applying by hand reads the whole diff, including the Codex config, in a private
terminal outside agent logs. Every handoff also gives the comparison and [switch
of the global skills](#hand-off-a-switch-of-the-global-skills), which ends in the
single apply when the skills match, and names the skill effects it can have:
installing and removing skills and replacing the lockfile.

Require the maintainer to run one command at a time and check its output and
immediate exit status after each: `$?` in Bash, `$LASTEXITCODE` for native
PowerShell commands and `$?` for PowerShell cmdlets. Do not hand over whole
blocks to paste. The maintainer pauses writers, backs up and
[snapshots and previews](../installation/install-command.md#snapshot-and-preview),
then checks the checkout:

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
On a Mac, also check for an unmanaged `~/.agents/docs/mobile-devices.md` when the
merge starts managing it, and do Simlock's checks before its first apply, as step 4
there says. A Mac with either file of [Simlock's old login
service](#a-mac-with-simlocks-old-login-service) does the steps of the switch that
come before the apply after the pull below, applies only when both files are
gone, and does the remaining steps after the apply. With writers still paused, note
the commit that `rev-parse` prints, which is `MACHINE_COMMIT` if a switch of the
global skills has to [go back](./ai-agents/install-skills.md#go-back). Then pull and
[snapshot and preview](../installation/install-command.md#snapshot-and-preview)
again. In Bash:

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
prompt, and re-check the diff. Then
[compare the destination immediately before apply](../installation/install-command.md#compare-immediately-before-apply)
and run the single apply, or [the switch](#hand-off-a-switch-of-the-global-skills)
in its place:

```sh
chezmoi apply
chezmoi verify
chezmoi diff
jq empty "$HOME/.claude/settings.json"
```

`verify` MUST succeed and the final diff MUST be empty. Complete
[native access checks before resuming writers](../installation/install-command.md#verify-before-resuming-writers).
No machine is applied and verified until these checks finish. On Windows, add the
native checks the change needs, for example SSH ACLs with `Get-Acl` and
`ssh.exe -G <host>`, or a new Claude session for hook changes. Do not infer
native Windows Codex path matching or the `Get-Acl` comparison from a substituted
render.

#### Hand off an updated checkout

The checkout already holds the confirmed commit, so there is nothing to pull and
the diff is not empty. When no drift check passed before the update, the diff can
also show edits made at home. With writers paused, a backup taken
and a [snapshot and preview](../installation/install-command.md#snapshot-and-preview)
made:

```sh
chezmoi git -- status -sb
chezmoi git -- rev-parse HEAD
chezmoi diff
```

Stop unless the checkout is clean on `main` at the named commit and the
maintainer accepts every difference. The named commits MUST explain the other
files; an edit made at home is adopted first. The Codex config may also differ in its own settings, which only this private
preview shows. On a Mac, when this apply first places Simlock's files, do
[its checks](../installation/simlock.md#before-the-first-apply-on-a-mac) now. A
Mac with either file of [Simlock's old login
service](#a-mac-with-simlocks-old-login-service) does the steps of the switch that
come before the apply now, applies only when both files are gone, and does the
remaining steps after the apply. Then run `chezmoi init` if the run left it to do, continue at the
comparison immediately before apply, and finish with the single apply, or [the
switch](#hand-off-a-switch-of-the-global-skills) in its place, and the checks
above.

#### Hand off a switch of the global skills

After the preview, the maintainer [defines the switch's
commands](./ai-agents/install-skills.md#define-the-commands) in the same shell and
runs the comparison. When it lists a skill to install or remove, they replace the
single apply with [steps 2 to 6 of the
switch](./ai-agents/install-skills.md#run-the-switch), keeping writers paused as
the handoff requires and comparing the destination immediately before the apply in
step 3. When only the lockfile's bytes differ, they run step 5 and then the
single apply. When the skills match, they run the single apply.
When the run had already updated the checkout, the handoff names the commit it
held before as `MACHINE_COMMIT`, which [going
back](./ai-agents/install-skills.md#go-back) needs.

### Record each machine's status

Before recording a post-integration status, MUST complete the
[mandatory entry checks](#mandatory-entry-checks).

Record the outcome per machine in an append-only run-state comment on the
tracking issue, using one of these four statuses:

- `applied and verified`, with the date and the outcome that allowed it, when the
  run applied the machine or the maintainer reported it. A Codex config that the
  maintainer chose to leave as it is, or that Codex wrote itself and that still
  verifies, is recorded with it;
- `not affected`, with the reason;
- `handed to the maintainer`, with the commands listed for it, when the
  maintainer declined it or a person must act: a private Codex preview, a new
  `chezmoi init` prompt, a change that an apply by path skips, a Codex-hosted run, a second clone or a cloud session;
- `pending`, when the question is unanswered, the machine is unreachable or a
  stop waits for the maintainer's decision, including on a remaining Codex
  difference. Before the maintainer reports integration, every affected machine
  is `pending`.

For a confirmed apply, the comment also records the commit, the confirmation's
evidence, and per updated machine the commit before the update and that the
drift check passed. For a switch of the global skills, it records the finished
steps and the loading check's result, or that the check is the maintainer's. It
carries no private Codex value, key name, connector ID or path.

A machine `handed to the maintainer` stays so until the maintainer reports it
applied; the run then records `applied and verified` from that report and says it
is the maintainer's report, citing that report. Then assess closure under the full
[Tracking issue completion](./change-delivery.md#tracking-issue-completion)
decision; an umbrella issue stays open while accepted work remains unfinished.
