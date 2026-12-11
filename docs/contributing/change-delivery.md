---
type: "Procedure"
title: "Change delivery"
description: "Plan and deliver a repository change, apply a merged change to each affected machine, complete its tracking issue and recover interrupted delivery."
---

# Change delivery

How a change gets from a stated intent to a merged pull request and then onto
the machines it affects, and what holds that path in place from outside an agent
session.

## The Change Loop

Every change — configuration, document or agent setup, one line or a whole
feature — goes through `loop-engineering`: plan → plan review → approve → code →
verify → pre-push review → post-push review → address → ready. Load its full
body and [Multiagent Orchestration](../../.agents/skills/multiagent-orchestration/SKILL.md)
before planning, assignments or edits. Read both from the project copy by path:
seven of this repository's project skills also exist in the global set, and
Claude Code prefers the personal copy of a same-named skill, so a session reads
the project body at `./.agents/skills/<name>/SKILL.md` rather than relying on
discovery (see [Skill sets](./ai-agents/skill-sets.md)). Loop owns phases,
evidence, review-route selection, budgets, recovery and readiness.
Orchestration qualifies and staffs each applicable checkpoint, preserving a
valid current result or pending request before considering another assessment.
Its
[delegation matrix](../../.agents/skills/multiagent-orchestration/references/subagent-delegation.md#delegation-matrix),
[handoff contract](../../.agents/skills/multiagent-orchestration/references/implementation-package.md)
and [writer coordination](../../.agents/skills/multiagent-orchestration/references/coordination-and-recovery.md)
govern contributions; Loop's
[plan-review route](../../.agents/skills/loop-engineering/references/plan-review.md)
requires fresh independent review before presenting or using a substantive
research, plan or design deliverable.
[Loop Engineering](../../.agents/skills/loop-engineering/references/review-workflow.md#review-terms)
defines the three review terms: plan review, pre-push review and post-push
review. [Post-push review](../governance/post-push-review.md#review-terms) binds
them to this project's reviewers.
The [change authority](../governance/change-authority.md) sets the approval and
merge gates. [Host delivery and reviewer selection](./ai-agents/host-delivery.md#subagents)
governs host-specific actor selection and read routing.

The loop is **model-invoked**. It carries `user-invocable: false`, so there is
no slash command to type and nothing to wait for: describing the work is what
enters it. A session that waits for a command that does not exist has already
left the loop.

Obtain qualifying [plan review](../../.agents/skills/loop-engineering/references/plan-review.md)
of the current issue plan before ordinary
[human approval](../governance/change-authority.md), and both before
implementation. If review remains unmet, hand back the output and gap without
dependent work. A separate [post-push review](../governance/post-push-review.md)
gates readiness.

A plan for a change under `config/` names the machines it reaches (see [Apply a
merged change to each machine](#apply-a-merged-change-to-each-machine)) and the
verification it will run from [Verification commands](./testing/verification-commands.md).
A plan that changes a behavior or procedure also names the document it will
correct, as [Documentation](./documentation.md) requires.

If an existing pull request has no tracking issue and needs fixes:

1. Create the tracking issue.
2. Link it in the existing pull request body as [After Approval](#after-approval-delivery-without-another-prompt)
   step 2 sets out: with `Part of #N` when the pull request affects any machine,
   and with a closing keyword only when it affects none. A closing keyword
   automatically closes the issue if the maintainer later merges the pull
   request; it does not authorize that merge.
3. Publish the plan in the issue body.
4. Obtain qualifying plan review of the current plan, then ordinary human
   approval, before implementing fixes. If review remains unmet, hand back the
   output and gap without dependent work.
5. Confirm that the head follows [Branches and Merging](../governance/change-authority.md#branches-and-merging)
   before pushing fixes to that same pull request under the standing delivery
   grant. If the head no longer complies, follow that section's recovery stop.

Steps 1–3 are covered effects of the
[standing delivery grant](../governance/change-authority.md#authorizing-delivery-operations)
and are performed without asking; step 4 is the plan gate. Requesting review
without making fixes does not itself require an implementation plan.

### After Approval: Delivery Without Another Prompt

Once its plan is approved and implemented, a run MUST carry the change through
its pull request and review without another prompt, as the standing delivery
request in [`AGENTS.md`](../../AGENTS.md) states. Where a host asks the
plan-gate delivery question, as Claude Code does, the answer qualifies that
request: "pull request with subagents" confirms it as stated, "pull request
without subagents" gives a draft under the draft exception below, and "neither"
opens no pull request. On a host that conditions pull request creation on a
per-session request, the run MUST obtain that request at the plan gate, or when
a new session resumes the run, and MUST NOT stop after push to ask for it;
[Confirming Delivery at the Plan Gate](../../CLAUDE.md#confirming-delivery-at-the-plan-gate)
describes Claude Code's plan-gate confirmation and what its other answers mean;
the draft exception below states what "pull request without subagents" means.
The run MUST, in order:

1. verify locally with the scratch-home checks in
   [Verification commands](./testing/verification-commands.md) for every machine
   the change reaches, run the pre-push review (or follow its unavailability
   exception in the section "Deliver a draft when pre-push review is
   unavailable", below), and push the working branch;
2. open the draft pull request from the [template](../../.github/pull_request_template.md),
   naming the machines affected and linking the tracking issue by what that
   section says. A pull request whose "Machines affected" is anything but
   `none` links it with `Part of #N` and no closing keyword, because a merge
   closes nothing until the change is applied; the run closes the issue after
   every affected machine is recorded as applied, as
   [Tracking issue completion](#tracking-issue-completion) sets out. A pull
   request that affects no machine, such as a documentation-only change, links
   it with a closing keyword, or with `Part of #N` on every part of a split
   change except the last;
3. request the post-push review on the route
   [post-push review](../governance/post-push-review.md#the-post-push-review)
   selects: by default the [Claude CI review](../governance/post-push-review.md#claude-ci-review),
   requested with a dedicated `@claude review` pull request comment, whichever
   host authored the change;
4. wait for the review result as
   [Waiting on CI and Review](./ai-agents/host-delivery.md#waiting-on-ci-and-review)
   sets out for the host. Do not assume the pull request listener covers the
   Claude CI review: it runs from a comment event, which `gh event listen` does
   not deliver for the pull request, so that section's mechanism for watching
   the workflow run governs;
5. address the review's findings and request a fresh review after each fix
   batch, up to the four-round cap;
6. move the pull request to ready, unless a plan-gate delivery answer narrowed
   the request, and only after the qualifying
   [posted review of the current change](../governance/post-push-review.md#review-coverage-evidence)
   has converged. Merging stays with the maintainer.

Assign the issues and pull requests the run creates as
[GitHub Operation's identity and targets guidance](../../.agents/skills/github-operation/references/identity-and-targets.md#verify-assignment-separately-from-creation)
sets out.

At the ready transition and at any reported stop, the run ends its watch as
[Waiting on CI and Review](./ai-agents/host-delivery.md#waiting-on-ci-and-review)
sets out.

After approval, carry forward matching delivery and review grants. On Claude
Code, [the plan-gate procedure](../../CLAUDE.md#confirming-delivery-at-the-plan-gate)
specifies when confirmation is required. If the selected route needs an
uncovered effect, obtain the missing permission while continuing independently
authorized work. Other human waits are:

- a product, architecture or finding-disposition decision that Loop Engineering
  requires the maintainer to make;
- approval of a plan revision;
- the maintainer's report that the pull request is integrated, which starts
  [applying the merged change](#apply-a-merged-change-to-each-machine);
- pending review results when the human declined or withdrew watching, or when
  neither a permitted subscription nor an explicitly authorized check-in can
  deliver the result. An assigned subagent's completion notification can still
  resume the run, as [Host Mechanics](../../CLAUDE.md#host-mechanics) describes.
  Read available results on resumption;
- on Claude Code, a review subagent's permission prompt that the run cannot
  answer on the human's behalf.

A silent or failed review route, and the review cap reached without
convergence, are blockers. The run MUST record each in run state, report it and
keep the pull request draft. The run does not switch to another route
automatically.

A run MUST NOT report itself complete except at the ready transition or at a
reported stop that names its unmet gate. Where the host asked the plan-gate
delivery question, a "pull request without subagents" or "neither" answer ends
the run at such a stop, never at the ready transition. Stopping after push, or
without the draft pull request, is never a completed loop.

### Deliver a draft when pre-push review is unavailable

This project permits limited draft delivery when current pre-push review
qualification finds no eligible reader or unavailable required review material.
This exception preserves access to post-push review without inventing a
pre-push reviewer. The driver MUST record the actual qualification and gap under
[Loop Engineering's pre-push review contract](../../.agents/skills/loop-engineering/references/pre-push-review.md)
and disclose the unavailable review in delivery, never as a clean result.
Publication MUST have its own valid operation grant; this policy grants none.
Delivery MUST remain draft, with mandatory post-push review unmet until it runs.

Where a host asks the plan-gate delivery question, the answer "pull request
without subagents" is a named case of this exception: the human declined
subagents, so the run spawns no reviewer, pre-push review is unavailable, and
the draft opens with that gap named under the pull request body's risks
section. The run requests the post-push review on the selected route and
addresses findings single-agent. Under that answer the run never marks the pull
request ready; readying it is the human's own act, and the run ends with the
pre-push review gate reported unmet. Where the alternative review subagent is
the selected route, no post-push reviewer can be spawned, so the post-push
review gate is reported unmet as well. The exception excludes "neither", which
opens no pull request.
[Confirming Delivery at the Plan Gate](../../CLAUDE.md#confirming-delivery-at-the-plan-gate)
states the confirmation itself and what its other answers mean; this section
states what "pull request without subagents" means.

This exception covers unavailability only. It MUST NOT bypass plan review or
outstanding findings from a pre-push review that ran. It MUST NOT waive any
other approval, verification, evidence or readiness requirement. The post-push
review gate remains mandatory.

On Claude Code, a missing or unspawnable `reviewer` subagent leaves pre-push
review unmet, which the run reports, and the pull request stays draft. It also
leaves post-push review unmet when the
[alternative review subagent](../governance/post-push-review.md#alternative-claude-code-review-subagent)
is the selected route. The default Claude CI review is assessed independently
and supplies no missing pre-push review. The run never switches routes
automatically.

## Tracking issue completion

A tracking issue is complete when:

- Its accepted scope is fulfilled.
- Required verification evidence is complete.
- Its configuration or document changes, if any, are integrated into the
  default branch.
- Each machine the change affects is recorded as `applied and verified` in a
  run-state comment under
  [Apply a merged change to each machine](#apply-a-merged-change-to-each-machine).
  A change outside `config/` affects no machine and needs no such record.

A merge does not waive outstanding acceptance obligations, and it does not
complete the issue while a machine is `pending` or `handed to the maintainer`.

After the maintainer reports integration, the agent MUST verify its tracking
scope, apply the change as the next section sets out, and close completed
tracking and execution issues under the standing delivery grant without another
confirmation. The maintainer's control of PR merging does not assign routine
issue closure to the maintainer. New plans MUST use the completion conditions
rather than add a human-only closing step merely because merging belongs to the
maintainer.

PR closing keywords complete linked issues when the PR reaches the default
branch. A closing keyword fires at merge, before any machine has been updated,
so a pull request that affects a machine never carries one: it links its issue
with `Part of #N`, the merge leaves the issue open, and the run closes it as
manual closure under the standing delivery grant once the apply record shows
every affected machine `applied and verified`. A machine `handed to the
maintainer` keeps the issue open until the maintainer reports it applied and the
run records that report. This departs from the installed pull request
description rules, and the
[register entry](../governance/skill-exceptions/machine-change-issue-links.md#linking-a-pull-request-that-affects-a-machine-to-its-tracking-issue)
records the departure and its boundary. A pull request that affects no machine
carries a closing keyword, and its merge closes the issue. A slice merged into an
intermediate branch still needs its changes integrated into the default branch.
For a multi-PR task, the umbrella issue can be completed only after every part
of its scope is complete, whether each slice reaches the default branch directly
or through another PR. A broader parent with remaining work stays open. An
execution issue left open after its completed scope reaches the default branch
can be closed manually under the same completion condition.

Ready ends activity watching. A later integration report calls for a bounded
check of the tracking scope and its integration, followed by the apply, rather
than persistent post-Ready monitoring or a restart of delivery. Closing an
otherwise complete issue requires neither a fresh code review nor completion of
optional CI. Manual closure records the same accepted work state as an
automatic closing keyword and uses the standing delivery grant. An actual human
instruction to keep an issue open still applies. For a conditional hold, verify
its release condition and the remaining completion criteria. If an approved plan
literally assigns closure to the maintainer, reconcile that assignment with them
before taking it over. See
[manual handoffs](../../.agents/skills/loop-engineering/references/resuming-and-handoff.md#checking-a-manual-handoff).

Issue state records the accepted work state, rather than an assumption about who
performs closure. Use Loop Engineering's recovery practice to assess a new
process assumption before another state write. A narrative correction belongs
in an append-only comment. A genuinely incorrect closure or a human-requested
hold can still justify reopening. Verify that issue's state and authority for
reopening it before acting, then verify its state by a separate read. See
[publication and recovery](../../.agents/skills/github-operation/references/publication-and-recovery.md#recover-partial-or-unknown-outcomes).

## Apply a merged change to each machine

Merging changes the checkout on GitHub, not any machine's home. A configuration
change takes effect on a machine only when that machine pulls the merge and
applies it. This section decides which machines are affected, applies the change
on the machine the run's own session runs on, and hands the others to the
maintainer. [README's "Apply dotfiles to a machine"](../../README.md#apply-dotfiles-to-a-machine)
owns the general procedure and [Applying configuration](../installation/install-command.md)
owns what the commands do; this section adds the decisions and stops that matter
after a merge.

### Decide the affected machines

Decide from the diff, never from the machine you tested on. Read `git diff --name-only`
for the merged range and match each changed path to the first row below that fits
it. The affected machines are the union over all the changed paths:

| The diff touches | Machines affected |
| --- | --- |
| Nothing under `config/` and not `.chezmoiroot` | None. Record "no machine affected". |
| `config/.skill-locks/<machine>.json` | Only that machine. |
| A path that [`config/.chezmoiignore`](../../config/.chezmoiignore) ignores on every OS but macOS, in its `{{ if ne .chezmoi.os "darwin" }}` block (`Brewfile`, `.zshrc`, `.zshenv`, Karabiner, `Repositories`) | `axmb` and `pbmb`, the macOS machines in the registry. |
| [`config/.chezmoidata/machines.json`](../../config/.chezmoidata/machines.json) | The machine whose entry was added or changed; every machine if the file's structure changed. |
| [`.chezmoiroot`](../../.chezmoiroot), `config/.chezmoiignore`, `config/.chezmoi.toml.tmpl` or `config/.chezmoitemplates/check-machine` | Every machine, because each evaluates them on every run, and `.chezmoiroot` selects the source root all of them read. |
| A template with `.chezmoi.os` or `.machine` conditions | The machines whose branch the change edits. |
| Any other shared file or template | Every machine. |

When a template mixes branches, render both revisions for each machine and
compare, which settles the question for conditions that are hard to read. See
[Compare two revisions](./testing/debugging-configuration.md#compare-two-revisions).
List the affected machines in the pull request's "Machines affected" section
before review, and re-check the list against the merged diff.

### Apply on the run's own machine

After the maintainer reports integration, a run applies the change to the
machine its own session runs on if that machine is affected. The standing
delivery grant covers this effect, and nothing else on the real home: the run
applies only the merged change and stops before applying if anything
unexplained shows up. Run these from the session's checkout, which is the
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

Then, before the pull, run `chezmoi diff`. It MUST be empty. A difference at this
point is not the merge's: it is an edit made in the home directory by hand or by
an application, or a source change that was never applied, and the later apply
would overwrite it. **Stop and report** without pulling or applying; the
maintainer adopts such edits first, as [Bring machine changes back into
dotfiles](../../README.md#bring-machine-changes-back-into-dotfiles) describes.
A global lockfile difference deserves the same stop, with one exception. The
global skills CLI writes `~/.agents/.skill-lock.json` directly, so when the
merged pull request recorded this machine's lockfile, as
[The agent skill set](../../AGENTS.md#the-agent-skill-set) requires, the home
copy already holds the new bytes and differs from `main` until the pull. That
difference is the merge's own, and it is the only one allowed before the pull:
`chezmoi diff` may show `.agents/.skill-lock.json` and nothing else, and the
home copy must be byte-identical to the merged source. Check it after fetching,
with this machine's name in place of `axmb`:

```bash
chezmoi git -- fetch
chezmoi git -- show origin/main:config/.skill-locks/axmb.json | cmp - "$HOME/.agents/.skill-lock.json"
```

`cmp` must print nothing. Any other lockfile difference may be another
machine's lockfile or a CLI run nobody recorded: stop, and decide with
[Record a global lockfile](./ai-agents/install-skills.md#record-a-global-lockfile)
before pulling.

With the empty diff as a baseline, capture the managed target list, pull, and
compare the list and the diff:

```bash
managed_before="$(chezmoi managed)"
chezmoi git -- pull --ff-only
managed_after="$(chezmoi managed)"
diff <(printf '%s\n' "$managed_before") <(printf '%s\n' "$managed_after")
chezmoi diff
```

The `diff` of the two lists prints the targets the merge added or removed, and
exits 1 when there are any. Read the whole `chezmoi diff`. Because the diff was
empty before the pull, what it shows now is attributable to the merge, and it
MUST show only changes the merged pull request explains. **Stop and report,
without applying,** if it shows anything else, such as:

- a lockfile difference the merged diff does not mention;
- a removal, a mode or type change, or a file the merged diff does not mention.

If the pull fails because the checkout has local commits, do not reconcile it on
the maintainer's behalf; report it, and see step 2 of README's procedure for how a
stopped pull is reconciled. When `chezmoi diff` is explained, apply and verify:

```bash
chezmoi apply -v
chezmoi verify
chezmoi diff
```

`verify` MUST exit 0 and the final `diff` MUST be empty. Add the surface checks
the change calls for, using the rendered-file checks in
[Verification commands](./testing/verification-commands.md#checks-for-each-surface)
on the real home: for example `jq empty ~/.claude/settings.json` and `bash -n`
on a changed script, and `cmp ~/.agents/AGENTS.md ~/.codex/AGENTS.md` after an
agreement change. Report any failure and leave the machine as it is; do not
retry by overwriting local edits.

On `axpc`, run the same sequence in PowerShell, with the same stops:

```powershell
chezmoi git -- status -sb
chezmoi diff
```

Stop here unless the status shows a clean `main` tracking `origin/main` and the
diff is empty, or shows only the lockfile the exception above allows. Then:

```powershell
$managedBefore = chezmoi managed
chezmoi git -- pull --ff-only
Compare-Object $managedBefore (chezmoi managed)
chezmoi diff
```

`Compare-Object` prints nothing when the managed list is unchanged. Stop here
unless the diff shows only changes the merged pull request explains. Then:

```powershell
chezmoi apply -v
chezmoi verify
chezmoi diff
jq empty "$HOME/.claude/settings.json"
```

Each block is pasted only after the previous one's output was read; never run
them as one script. Add the other surface checks the change calls
for, with `$HOME` rather than `~`, and the native checks under
[Hand off the other machines](#hand-off-the-other-machines).

Apply comes before release. Loop Engineering's
[Release a Finished Change](../../.agents/skills/loop-engineering/references/phase-progression.md#release-a-finished-change)
deletes the run's local branch, which cannot happen while that branch is checked
out in the source checkout, and the apply above moves the checkout to `main`. So
the run applies first and releases its recorded resources afterwards, and a stop
before the apply leaves both undone.

### Hand off the other machines

A run cannot reach another machine, and a run on no machine of the maintainer's
reaches none. It lists each remaining affected machine as a manual step for the
maintainer, with the exact commands, in its completion report and in the
run-state comment. The sequence starts with the same clean-`main` check: the
maintainer stops before the pull unless the checkout is clean and on `main`
tracking `origin/main`, and switches back to `main` with
`chezmoi git -- switch main` only when the tree is clean. It then runs
`chezmoi diff` before the pull, which must be empty, apart from the merged
global lockfile the exception above allows, so that the diff after the pull is
the merge's alone; edits made at home are adopted first.

Each machine runs three blocks, reading each block's output before pasting the
next; never run them as one script.

macOS (`axmb`, `pbmb`), in a bash or zsh terminal:

```bash
# 1. check: stop unless clean main tracking origin/main and an empty diff
chezmoi git -- status -sb
chezmoi diff
```

```bash
# 2. pull: stop unless the diff shows only this change
managed_before="$(chezmoi managed)"
chezmoi git -- pull --ff-only
managed_after="$(chezmoi managed)"
diff <(printf '%s\n' "$managed_before") <(printf '%s\n' "$managed_after")
chezmoi diff
```

```bash
# 3. apply and verify
chezmoi apply -v
chezmoi verify
chezmoi diff
```

Windows (`axpc`), in PowerShell:

```powershell
# 1. check: stop unless clean main tracking origin/main and an empty diff
chezmoi git -- status -sb
chezmoi diff
```

```powershell
# 2. pull: stop unless the diff shows only this change
$managedBefore = chezmoi managed
chezmoi git -- pull --ff-only
Compare-Object $managedBefore (chezmoi managed)
chezmoi diff
```

```powershell
# 3. apply and verify
chezmoi apply -v
chezmoi verify
chezmoi diff
```

The sequence is the same on every machine; the handoff states what to read. The
`status` must show a clean `main` tracking `origin/main`, the first `diff` must
be empty, the list comparison shows the targets the merge adds or removes, the
second `diff` must show only this change, and `verify` and the final `diff` must
come back clean. On Windows, add the native checks the change needs (for example
SSH ACLs with `Get-Acl` and `ssh.exe -G <host>`, `jq empty "$HOME/.claude/settings.json"`,
or a new Claude session for hook changes), because a render on another OS does
not establish them. See
[Windows evidence](./testing/debugging-configuration.md#windows-evidence).

### Record each machine's status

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
is the maintainer's report. The tracking issue is complete only when every
affected machine is `applied and verified`, and the run closes it at that point
under [Tracking issue completion](#tracking-issue-completion).

## Save and resume run state

A run with a tracking issue MUST save recoverable state as append-only status
comments on that issue. The issue body stays the canonical plan; keeping state
in comments avoids changing its approval identity. A delivery PR already links
that issue through `Part of #N`, or through a closing keyword when it affects no
machine, so a fresh executor can find the state from either target. Run state includes the per-machine apply record above.

For review-only recovery without a tracking issue, the run MUST instead append
dated entries under a separate **Run state** heading in the existing PR
description, preserving earlier entries and the rest of the body. Do not create
an issue solely for storage. If fixes later require a tracking issue under The
Change Loop above, the first issue-side state comment MUST link the retained
PR-side history; subsequent checkpoints belong on the issue.

These publications use the status-comment or PR-description effects of the
[standing delivery grant](../governance/change-authority.md#authorizing-delivery-operations).
A run MUST still qualify its current route under GitHub Operation and validate
the current default-branch grant before relying on it. A storage choice neither
authorizes an ineligible tool nor expands the grant.

For the required checkpoint contents and recovery steps, see
[Write a checkpoint](./ai-agents/run-state-checkpoints.md#write-a-checkpoint)
and [Retrieve state on resume](./ai-agents/run-state-checkpoints.md#retrieve-state-on-resume).

## What Catches a Loop Stopped Mid-Flight

The loop's own rules live in a skill, in [`AGENTS.md`](../../AGENTS.md) and in
the documents it routes to, all of which are read _inside_ the session — which
is exactly where a run that has already skipped the loop is doing its
reasoning. Nothing here holds the loop from outside the session; what follows is
narrower than that.

No hook catches a loop stopped between the push and the pull request, or between
the merge and the apply. The managed session-start hook only puts mise's shims
on `PATH`, and the project-entry hook only reminds a cloud session to read
`AGENTS.md` (see [Sessions](./ai-agents/sessions.md#the-project-entry-hook)); neither
inspects branch or pull request state. This repository has no test suite and no
CI beyond the Claude review workflow, which starts only when someone posts an
`@claude review` comment on an open pull request, so a loop that never opened
the pull request leaves nothing for it to find. The catches that remain are
human: the maintainer notices a missing draft pull request, or an open tracking
issue whose run-state comment shows an affected machine still `pending` or
`handed to the maintainer`, which also keeps the issue open because its pull
request carries no closing keyword. A run that resumes reads its run state
and finishes from there, as [Retrieve state on resume](./ai-agents/run-state-checkpoints.md#retrieve-state-on-resume)
describes.
