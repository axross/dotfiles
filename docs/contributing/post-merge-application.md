---
type: "Procedure"
title: "Post-merge application"
description: "Apply an integrated change on the run's own affected machine, hand off other machines and record each outcome."
---

# Post-merge application

Use this guide for machine application, other-machine handoff and status
after integration.

## Mandatory entry checks

Before any real preview or effect, on direct entry or resumption, MUST retrieve
and check the [standing delivery grant](../governance/change-authority.md#authorizing-delivery-operations)
from the current default branch against the proposed effects. Hold uncovered
effects. Respect host permission prompts, refusals, instructions and
tool usage limits even for a covered effect; never work around those boundaries.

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
change takes effect on a machine only when that machine pulls the merge and
applies it. [README's "Apply dotfiles to a machine"](../../README.md#apply-dotfiles-to-a-machine)
owns the general procedure and [Applying configuration](../installation/install-command.md)
owns what the commands do; this procedure adds the decisions and stops that matter
after a merge. Before acting, MUST complete the [mandatory entry checks](#mandatory-entry-checks).

### Decide the affected machines

For this post-merge entry, MUST complete the [mandatory entry checks](#mandatory-entry-checks)
before acting on the selection.

Use [delivery's affected-machines table](./change-delivery.md#decide-the-affected-machines)
and re-check the selection against the merged diff before application.

### Apply on the run's own machine

Before pausing writers, making backups, previewing or applying, MUST complete
the [mandatory entry checks](#mandatory-entry-checks).

**Protect the Codex destination before every real preview.** First,
[start the private Codex procedure through the backup step](../installation/install-command.md#privately-preview-codex-configuration).
Preparation applies nothing. Use a private local terminal outside agent logs;
stop and hand inspection to the maintainer if private inspection is unavailable.
Keep writers paused through the pull and verification. The existing checkout,
drift and authority stops below remain in force.

On both OSes, run each command individually. Immediately after each command,
check its exit status (`$?` in Bash, `$LASTEXITCODE` for native PowerShell
commands and `$?` for PowerShell cmdlets) and inspect its output before running
the next command.
Stop on failure or unexplained output; use the documented comparison outcomes
below, including `diff` exit 1 for explained list differences. Do not paste a
whole fenced block or run the blocks as a script. A later success never clears
an earlier failure.

After the maintainer reports integration, a run applies the change to the
machine its own session runs on if that machine is affected, subject to the
current grant and host checks above. This procedure covers nothing else on the
real home: the run applies only the merged change and stops before applying
if anything unexplained shows up. Run these from the session's checkout, which is the
source checkout once the comparison below says "same checkout"; mise resolves
its tools there, and the comparison needs it as the working directory.

**Learn the run's own machine first.** `chezmoi data --format json | jq -r .machine`
prints the machine this home is configured as. Use it only when the session runs
in a checkout of this repository that the maintainer's chezmoi manages, and the
printed name is `axmb`, `pbmb` or `axpc`. A cloud session, including a Codex
cloud session, runs on no machine of the maintainer's: it hands every affected
machine to the maintainer and applies nothing. So does a session where the
command fails or prints another name.

**Check that the session's checkout is the configured source.** A second clone,
or a worktree such as one under `.claude/worktrees/`, is a checkout of this
repository that chezmoi does not manage, and applying from the wrong one would
move the wrong tree. chezmoi's `data` reports the working tree it manages as
`chezmoi.workingTree` (read from chezmoi v2.75.0; `chezmoi data` only reads).
Compare it with the checkout the session is in, after resolving both paths:

```sh
managed_tree="$(realpath "$(chezmoi data --format json | jq -r .chezmoi.workingTree)")"
session_tree="$(realpath "$(git rev-parse --show-toplevel)")"
[ "$managed_tree" = "$session_tree" ] && echo "same checkout" || echo "different checkout"
```

On Windows, in PowerShell:

```powershell
$managedTree = (Resolve-Path (chezmoi data --format json | jq -r .chezmoi.workingTree)).Path
$sessionTree = (Resolve-Path (git rev-parse --show-toplevel)).Path
if ($managedTree -eq $sessionTree) { 'same checkout' } else { 'different checkout' }
```

On a mismatch, or if either command fails, treat the session as running on no
machine of the maintainer's: hand every affected machine to the maintainer and
apply nothing.

**Start from a clean `main`, with a clean home.** Apply from the source
checkout's `main`, never from the run's working branch:

```sh
chezmoi git -- status -sb
```

The checkout MUST be clean and on `main` tracking `origin/main`. If the run's
working branch is still checked out, switch with `chezmoi git -- switch main`
only when the tree is clean. If the tree has uncommitted changes, `main` does not
track `origin/main`, or another branch is checked out, **stop and report**
without switching or applying: the changes are not the run's to discard.

Then, before the pull, [snapshot and preview](../installation/install-command.md#snapshot-and-preview).
The `chezmoi diff` MUST be empty. A difference at this
point is not the merge's: it is an edit made in the home directory by hand or by
an application, or a source change that was never applied, and the later apply
would overwrite it. **Stop and report** without pulling or applying; the
maintainer adopts such edits first, as [Bring machine changes back into
dotfiles](../../README.md#bring-machine-changes-back-into-dotfiles) describes.
A global lockfile difference deserves the same stop, with one exception. The
global skills CLI writes `~/.agents/.skill-lock.json` directly, so when the
merged pull request recorded this machine's lockfile, as
[The agent skill set](configuration-safety.md#the-agent-skill-set) requires, the home
copy already holds the new bytes and differs from `main` until the pull. That
difference is the merge's own, and it is the only one allowed before the pull:
`chezmoi diff` may show `.agents/.skill-lock.json` and nothing else, and the
home copy must be byte-identical to the merged source. Check it after fetching,
with this machine's name in place of `axmb`. Run each native command individually
and check its exit status immediately (`$?` in Bash) before running the next.
Stop on any failure, including a failed fetch, before reading or comparing
object IDs or pulling. Require both object IDs to be nonempty before comparing:

```bash
chezmoi git -- fetch
chezmoi git -- rev-parse origin/main:config/.skill-locks/axmb.json
chezmoi git -- hash-object --no-filters "$HOME/.agents/.skill-lock.json"
```

Stop unless every native command succeeded, both object IDs are nonempty and
the two IDs are equal. `hash-object --no-filters` hashes the file's
raw bytes the way the stored blob was hashed, so equal IDs mean byte-identical
content, and the comparison needs no byte pipe, which Windows PowerShell 5.1
does not pass through intact. Any other lockfile difference may be another
machine's lockfile or a CLI run nobody recorded: stop, and decide with
[Record a global lockfile](./ai-agents/install-skills.md#record-a-global-lockfile)
before pulling.

With the empty diff as a baseline, keep writers paused. Run the following
commands one at a time. After the pull, repeat
[Snapshot and preview](../installation/install-command.md#snapshot-and-preview)
before the final `chezmoi diff`; never apply during the pre-pull phase:

```bash
managed_before="$(chezmoi managed)"
chezmoi git -- pull --ff-only
managed_after="$(chezmoi managed)"
diff <(printf '%s\n' "$managed_before") <(printf '%s\n' "$managed_after")
chezmoi diff
```

Before adopting a newly managed `~/.agents/docs/mobile-devices.md` on a Mac,
check whether an unmanaged file already exists there, including a symlink. If
it does, **stop without changing or adopting it** until its owner reconciles
the conflict. An explained diff alone does not authorize replacement.

The `diff` of the two lists prints the targets the merge added or removed, and
exits 1 when there are any. Read the whole `chezmoi diff`. Because the diff was
empty before the pull, what it shows now is attributable to the merge, and it
MUST show only changes the merged pull request explains. **Stop and report,
without applying,** if it shows anything else, such as:

- a lockfile difference the merged diff does not mention;
- a removal, a mode or type change, or a file the merged diff does not mention.

If the merge changed `config/.chezmoi.toml.tmpl`, chezmoi evaluates that
template only at `chezmoi init`, so this machine prints `warning: config file
template has changed, run chezmoi init to regenerate config file` on commands
that evaluate targets until it runs `chezmoi init`. The warning is explained
output, not a reason to stop. Run `chezmoi init` on that machine, then re-check `chezmoi diff` before
applying. It reuses the saved machine choice and does not prompt as long as the
change adds no new prompt; if the changed template adds one, stop and hand the
`chezmoi init` to the maintainer, since an agent run has no terminal to answer
it.

If the pull fails because the checkout has local commits, stop and report the
failure. Do not reconcile the commits on the maintainer's behalf. Step 2 of the
README's [Apply dotfiles to a machine](../../README.md#apply-dotfiles-to-a-machine)
explains how the maintainer can reconcile them.

When the post-pull diff is explained and inspected in full privately,
[compare immediately before apply](../installation/install-command.md#compare-immediately-before-apply).
Stop on changed input and repeat the snapshot and preview. Resolve any
`default_permissions` selection explicitly before retrying. Run the single
apply below, with writers paused, then verify in the private terminal:

```bash
chezmoi apply
chezmoi verify
chezmoi diff
```

`verify` MUST exit 0 and the final `diff` MUST be empty. Complete
[native access checks before resuming writers](../installation/install-command.md#verify-before-resuming-writers).
Select applicable surfaces using the [verification entry](./testing/verification-commands.md#choose-checks-for-the-changed-surface).
This is the post-merge junction after the single apply: under the same private
preflight, run only applicable safe, read-only checks of the already rendered
files, such as `jq empty ~/.claude/settings.json`, `bash -n` on a changed script
and `cmp ~/.agents/AGENTS.md ~/.codex/AGENTS.md` after an agreement change.
Use actual real-home paths for these reads rather than scratch variables.
Do not run a second apply, scratch setup, seeded rejection or executable fixture
against the real home. Checks needing fixtures or isolated state belong in their
separate scratch procedures, including the Claude status-line fixture; selecting
a surface does not authorize those operations here. Report any failure and leave
the machine as it is; do not retry by overwriting local edits.

On `axpc`, run the same sequence in PowerShell, with the same stops. Pause
writers and prepare the backup first; [snapshot and preview](../installation/install-command.md#snapshot-and-preview)
before the pre-pull diff. Do not apply before the pull:

```powershell
chezmoi git -- status -sb
chezmoi diff
```

Stop here unless the status shows a clean `main` tracking `origin/main` and the
diff is empty, or shows only the lockfile the exception above allows. When it
shows the lockfile, check it as the exception requires. Run each native command
below individually and check `$LASTEXITCODE` immediately after each, before
running another native command or relying on the comparison. Stop on any
nonzero exit, including a failed fetch, before reading or comparing IDs or
pulling. Require both `$expected` and `$actual` to contain nonempty object IDs
before comparing; two failed commands can otherwise appear to match:

```powershell
chezmoi git -- fetch
$expected = chezmoi git -- rev-parse origin/main:config/.skill-locks/axpc.json
$actual = chezmoi git -- hash-object --no-filters "$HOME\.agents\.skill-lock.json"
if ($expected -eq $actual) { 'lockfile matches' } else { 'lockfile differs' }
```

Stop unless each native command succeeded (checked immediately with
`$LASTEXITCODE`), both object IDs are nonempty and the comparison prints
`lockfile matches`. Keep writers paused and run the
following commands one at a time. Repeat
[Snapshot and preview](../installation/install-command.md#snapshot-and-preview)
after the pull and before the final diff:

```powershell
$managedBefore = chezmoi managed
chezmoi git -- pull --ff-only
Compare-Object $managedBefore (chezmoi managed)
chezmoi diff
```

`Compare-Object` prints nothing when the managed list is unchanged. Stop here
unless the diff shows only changes the merged pull request explains.

Before the single PowerShell apply below,
[compare the destination](../installation/install-command.md#compare-immediately-before-apply).
Stop on changed input and repeat the snapshot and preview. Keep writers paused:

```powershell
chezmoi apply
chezmoi verify
chezmoi diff
jq empty "$HOME/.claude/settings.json"
```

Complete [native access checks before resuming writers](../installation/install-command.md#verify-before-resuming-writers).

Run the commands individually, checking output and immediate exit status
after each on both OSes as required above. Do not paste whole blocks or run
them as a script. Stop on failure before the next command. Add the other
surface checks the change calls for, with `$HOME` rather than `~`, and the
native checks under
[Hand off the other machines](#hand-off-the-other-machines).

Apply comes before release. Loop Engineering's
[Release a Finished Change](../../.agents/skills/loop-engineering/references/phase-progression.md#release-a-finished-change)
deletes the run's local branch, which cannot happen while that branch is checked
out in the source checkout, and the apply above moves the checkout to `main`. So
the run applies first and releases its recorded resources afterwards, and a stop
before the apply leaves both undone.

### Release the mise trust and versions a run recorded

Follow [Record and release mise resources](./mise-resource-release.md)
for development recording and cleanup at Release entry, including when no
machine is affected.

### Hand off the other machines

Before preparing or issuing a handoff, MUST complete the
[mandatory entry checks](#mandatory-entry-checks).

A run does not perform the post-merge apply on another machine, even when a
remote session can reach it. For each remaining affected machine it gives the
maintainer, as a manual step in its completion report and in the run-state
comment, individual commands for that machine plus the native checks: the
Bash commands for `axmb` and `pbmb`, with that machine's name in the lockfile
check, and the PowerShell commands for `axpc`, including its lockfile check.
Provide the output and success checks alongside each command. Require the
maintainer to run one command at a time and check its output and immediate
exit status after each: `$?` in Bash, `$LASTEXITCODE` for native PowerShell
commands and `$?` for PowerShell cmdlets. Do not hand over whole blocks to paste.
Stop on a failed command, including fetch, before the next command, ID
comparison or pull. Require successful fetch and both successful ID commands,
nonempty object IDs and matching IDs before proceeding. Keep the documented
comparison outcomes for explained differences; a comparison match never
establishes that preceding commands succeeded. Also stop where
[Apply on the run's own machine](#apply-on-the-runs-own-machine) says to stop:
before the pull unless the checkout is clean on `main` tracking `origin/main`
and the diff is empty (apart from the merged lockfile), and before
the apply unless the diff shows only this change. Edits made at home are adopted
first.

Include the [mandatory entry checks](#mandatory-entry-checks) and the
[private Codex preflight](../installation/install-command.md#privately-preview-codex-configuration)
with every handoff, covering backup, paused writers, full private preview,
immediate presence/content comparison, recovery and sanitized reporting. No
machine is applied and verified until these checks finish. Native Windows
Codex path matching and the before/after `Get-Acl` comparison remain the
maintainer's checks after merge; do not infer them from a substituted render.

On Windows, add the native checks the change needs, for example SSH ACLs with
`Get-Acl` and `ssh.exe -G <host>`, `jq empty "$HOME/.claude/settings.json"`, or
a new Claude session for hook changes, because a render on another OS does not
establish them. See
[Windows evidence](./testing/debugging-configuration.md#windows-evidence).

### Record each machine's status

Before recording a post-integration status, MUST complete the
[mandatory entry checks](#mandatory-entry-checks). The run records
`applied and verified` itself only for application it performed on the machine
its own session runs on, with the `chezmoi diff` outcome that allowed it.

Record the outcome per machine in an append-only run-state comment on the
tracking issue, using one of these four statuses:

- `applied and verified`, with the date and the `chezmoi diff` outcome that
  allowed it;
- `not affected`, with the reason;
- `handed to the maintainer`, with the commands listed for it;
- `pending`, for a machine the run has not reached. Before the maintainer reports
  integration, every affected machine is `pending`.

A machine `handed to the maintainer` stays so until the maintainer reports it
applied; the run then records `applied and verified` from that report and says it
is the maintainer's report, citing that report. Then assess closure under the full
[Tracking issue completion](./change-delivery.md#tracking-issue-completion)
decision; an umbrella issue stays open while accepted work remains unfinished.
