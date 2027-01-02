---
type: "Procedure"
title: "Change delivery"
description: "Plan and deliver a repository change, select affected machines and complete its tracking issue; route application and recovery to their task-specific procedures."
---

# Change delivery

Use this guide to plan and deliver a change, select affected machines and
complete its tracking issue. Before PR work, skip [post-merge
application](./post-merge-application.md). After integration, use it only for
affected machines. At phase transitions, review boundaries and stops,
[write a checkpoint](./ai-agents/run-state-checkpoints.md#write-a-checkpoint).
Before resuming or expanding a run, [retrieve and reconcile saved
state](./ai-agents/resume-run.md#retrieve-state-on-resume).

## The Change Loop

Every change — configuration, document or agent setup, one line or a whole
feature — goes through `loop-engineering`: plan → plan review → approve → code →
verify → pre-push review → post-push review → address → ready. Load its full
body and [Multiagent Orchestration](../../.agents/skills/multiagent-orchestration/SKILL.md)
before planning, assignments or edits. Read both from the project copy by path:
four of this repository's project skills also exist in the global set, and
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
govern contributions. For the new direct route, see
[Delegating short edits](../governance/change-authority.md#delegating-short-edits).
Loop's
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

A plan for a change under `config/` names the machines it reaches (see [Decide the
affected machines](#decide-the-affected-machines)) and the
verification it will run from [Verification commands](./testing/verification-commands.md).
A plan that changes a behavior or procedure also names the document it will
correct, as [Documentation](./documentation.md) requires.

If an existing pull request has no tracking issue and needs fixes:

1. Create the tracking issue.
2. Link it in the existing pull request body as [After Approval](#after-approval-delivery-without-another-prompt)
   step 2 sets out: with `Part of #N` when the pull request affects any machine
   or is an intermediate part of a split change, and with a closing keyword
   only for a single or final pull request that affects none, subject to
   [tracking issue completion](#tracking-issue-completion). A closing keyword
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
[Confirming Delivery at the Plan Gate](ai-agents/claude-code.md#confirming-delivery-at-the-plan-gate)
describes Claude Code's plan-gate confirmation and what its other answers mean;
the draft exception below states what "pull request without subagents" means.

For [#217](https://github.com/axross/dotfiles/issues/217), use adopted authority
only. Check for automatic reviews before any action that could trigger one.
Follow the [migration review rules](../governance/post-push-review.md#the-post-push-review)
and [Tracking issue completion](#tracking-issue-completion).
Verify integration and explicit maintainer acceptance before closing #217.
If the required link could close #217 before integration and acceptance are
verified, ask the maintainer before delivery. Leave #151 open.

For local assignments on the new direct route, follow
[Delegating short edits](../governance/change-authority.md#delegating-short-edits).
The implementer returns local work. The main agent pushes and opens the draft PR.

The run MUST, in order:

1. verify locally with the scratch-home checks in
   [Verification commands](./testing/verification-commands.md) for every machine
   the change reaches, run the pre-push review (or follow its unavailability
   exception in the section "Deliver a draft when pre-push review is
   unavailable", below), and push the working branch;
2. open the draft pull request from the [template](../../.github/pull_request_template.md),
   naming the machines affected and linking the tracking issue by what that
   section says. A pull request whose "Machines affected" is anything but
   `none` links it with `Part of #N` and no closing keyword. After merge the
   run checks application or a verified transfer before manual closure under
   [Tracking issue completion](#tracking-issue-completion). A pull
   request that affects no machine, such as a documentation-only change, links
   it with a closing keyword, or with `Part of #N` on every part of a split
   change except the last;
3. request the [selected post-push review](../governance/post-push-review.md#the-post-push-review);
4. wait for the selected review and any independent GitHub checks under
   [Waiting on CI and Review](./ai-agents/host-delivery.md#waiting-on-ci-and-review)
   for the host;
5. address the review's findings and request a fresh review after each fix
   batch within the [review budget](../governance/post-push-review.md#the-post-push-review).
   For review fixes on the new direct route, follow
   [Delegating short edits](../governance/change-authority.md#delegating-short-edits);
6. move the pull request to ready, unless a plan-gate delivery answer narrowed
   the request, and only after the qualifying
   [posted review of the current change](../governance/post-push-review.md#review-coverage-evidence)
   has converged. Merging stays with the maintainer.

Assign the issues and pull requests the run creates as
[GitHub Operation's identity and targets guidance](../../.agents/skills/github-operation/references/identity-and-targets.md#verify-assignment-separately-from-creation)
sets out.

Commit messages, and the pull request title, follow the
[`conventional-commits`](../../.agents/skills/conventional-commits/SKILL.md)
skill. A closing keyword appears only in the pull request body, as step 2 above
sets out, never in a commit message.

At the ready transition and at any reported stop, the run ends its watch as
[Waiting on CI and Review](./ai-agents/host-delivery.md#waiting-on-ci-and-review)
sets out.

After approval, carry forward matching delivery and review grants. On Claude
Code, [the plan-gate procedure](ai-agents/claude-code.md#confirming-delivery-at-the-plan-gate)
specifies when confirmation is required. If the selected route needs an
uncovered effect, obtain the missing permission while continuing independently
authorized work. Other human waits are:

- a product, architecture or finding-disposition decision that Loop Engineering
  requires the maintainer to make;
- approval of a plan revision;
- the maintainer's report that the pull request is integrated, which starts
  [post-merge application](./post-merge-application.md) for affected machines;
- the maintainer's
  [confirmation to apply](./post-merge-application.md#confirm-before-applying)
  the merged change;
- pending review results when the human declined or withdrew watching, or when
  neither a permitted subscription nor an explicitly authorized check-in can
  deliver the result. An assigned subagent's completion notification can still
  resume the run, as [Host Mechanics](ai-agents/claude-code.md#host-mechanics) describes.
  Read available results on resumption;
- on Claude Code, a review subagent's permission prompt that the run cannot
  answer on the human's behalf;
- the decision that releases a blocked post-push review gate, as the
  review-blocker rules below set out.

A silent, failed or unavailable post-push review route, including one that an
instruction only puts out of this run's scope, and the post-push round cap
reached without convergence, are blockers. The run MUST record each in run
state, report it and keep the pull request draft. The run MUST also ask for the
decision that releases the gate, as soon as permitted recovery is exhausted,
continuing independent work meanwhile, and MUST NOT end on a report alone. The
run does not ask in these cases:

- the maintainer has stopped the run;
- the maintainer has declined that gate, route, delegation or pull request;
- an instruction says to skip or leave that gate or pull request.

The question offers each of the following that applies:

- more rounds, in a number the maintainer gives;
- a route or effect that the project's policy lets the maintainer authorize;
- leaving the draft.

After a host refusal the run asks only how to proceed and proposes no other route
or effect. It does not switch routes automatically. A change to these rules
re-runs the
[blocked-step cases](./testing/agreement-checks.md#check-blocked-step-questions).

A run MUST NOT report itself complete except at the ready transition or at a
reported stop that names its unmet gate. Where the host asked the plan-gate
delivery question, a "pull request without subagents" or "neither" answer ends
the run at such a stop, never at the ready transition. Stopping after push, or
without the draft pull request, is never a completed loop.

### Switch review routes

Keep existing tests and protections. Apply these [#151](https://github.com/axross/dotfiles/issues/151)
checks only at the switch. Follow
[direct review authority](../governance/change-authority.md#direct-review-authority)
for live trials.

Before switching, the maintainer MUST resolve each earlier hold individually
and verify branch protection separately. The maintainer MUST decide review
coverage for the following PRs, including open work:

- Manual PRs
- Automated PRs
- PRs from other hosts

Record blocked paths. Complete the following checks before switching:

- Qualify both Claude Code and Codex under trusted policy.
- Verify isolation and permissions on each host.
- Verify recovery and cleanup on each host.
- Require each host to demonstrate genuine inline findings and a clean result
  in authorized rounds.
- Test failure handling separately.
- Confirm adoption and verification of the reviewer roles. Confirm the same
  for the rules and documentation.
- Verify a real round per host under the merged policy against the PR head and
  criteria. Check the submitted review and summary. Check inline findings when
  applicable.

Keep independent review of the evidence under #151. Switching the default and
retiring the old review workflow require separate maintainer decisions.
Keep [#207](https://github.com/axross/dotfiles/issues/207) separate.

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
section. If Claude CI is selected outside migration, the run MUST request
that review and address findings single-agent. Under that answer the run never marks the pull
request ready; readying it is the human's own act, and the run ends with the
pre-push review gate reported unmet. When direct review is selected or
required for migration, the run also reports post-push review unmet.
The exception excludes "neither", which opens no pull request.
[Confirming Delivery at the Plan Gate](ai-agents/claude-code.md#confirming-delivery-at-the-plan-gate)
states the confirmation itself and what its other answers mean; this section
states what "pull request without subagents" means.

This exception covers unavailability only. It MUST NOT bypass plan review or
outstanding findings from a pre-push review that ran. It MUST NOT waive any
other approval, verification, evidence or readiness requirement. The post-push
review gate remains mandatory.

On Claude Code, a missing or unspawnable `reviewer` subagent leaves pre-push
review unmet, which the run reports, and the pull request stays draft. It also
leaves post-push review unmet when the
[direct reviewer](../governance/post-push-review.md#direct-review)
is the selected route. Outside migration, the default Claude CI review is assessed independently
and supplies no missing pre-push review. The run never switches routes
automatically.

## Tracking issue completion

A tracking issue is complete when:

- Its accepted scope is fulfilled.
- Required verification evidence is complete.
- Its configuration or document changes, if any, are integrated into the
  default branch.
- For each integrated part and affected machine, the source issue's run state
  records `applied and verified` or a [verified transfer](./post-merge-application.md#track-deferred-application)
  to that machine's open application issue. With no affected machine, no
  application record is needed. Reconcile current machine history at closure.
  If a transferred entry has since been verified, use its final source
  checkpoint even when the application issue has closed.

A transfer moves only the remaining application work. Keep the source open
in any of these cases:

- Application is pending solely because confirmation is missing.
- The application outcome is unknown.
- The transfer is unverified.

Preserve any explicit hold and all other obligations, including the separate
coordination transition on `axmb`.

After the maintainer reports integration, the agent MUST verify its tracking
scope and [decide the affected machines from the merged diff](#decide-the-affected-machines)
before applying or skipping application. Apply for affected machines using
[Post-merge application](./post-merge-application.md), which first asks the
maintainer to confirm the apply. Then close completed tracking and execution
issues under the standing delivery grant, which needs no confirmation for
closure. The maintainer's control of PR merging does not assign routine
issue closure to the maintainer. New plans MUST use the completion conditions
rather than add a human-only closing step merely because merging belongs to the
maintainer.

PR closing keywords complete linked issues when the PR reaches the default
branch. A closing keyword fires at merge, before any machine has been updated,
so a pull request that affects a machine never carries one: it links its issue
with `Part of #N`. The run closes it manually after checking the conditions
above and reads back the state. This departs from the installed pull request
description rules, and the
[register entry](../governance/skill-exceptions/machine-change-issue-links.md#linking-a-pull-request-that-affects-a-machine-to-its-tracking-issue)
records the departure and its boundary. A pull request that affects no machine
carries a closing keyword only when it is a single PR or the final part of a
split change; intermediate parts use `Part of #N`. Before adding a closing
keyword, verify that earlier parts meet all completion obligations, including
verification, integration and the machine records required above. Earlier
incomplete work blocks closing even when this PR affects no machine. A slice
merged into an intermediate branch still needs its changes integrated into
the default branch.
For a multi-PR task, the umbrella issue can be completed only after every part
of its scope is complete, whether each slice reaches the default branch directly
or through another PR. A broader parent with remaining work stays open. An
execution issue left open after its completed scope reaches the default branch
can be closed manually under the same completion condition.

Ready ends activity watching. A later integration report calls for a bounded
check of the tracking scope and its integration, followed by application only
for affected machines, rather than persistent post-Ready monitoring or a
restart of delivery. Closing an otherwise complete issue needs neither a fresh code review nor completion of
optional CI, and uses the standing delivery grant. A human instruction to keep
an issue open still applies. Loop Engineering's
[manual handoffs](../../.agents/skills/loop-engineering/references/resuming-and-handoff.md#checking-a-manual-handoff)
covers a plan that assigns closure to the maintainer, and GitHub Operation's
[publication and recovery](../../.agents/skills/github-operation/references/publication-and-recovery.md#recover-partial-or-unknown-outcomes)
covers correcting or reopening a closure.

## Apply a merged change to each machine

Before PR review, [decide the affected machines](#decide-the-affected-machines).
After the maintainer reports integration, re-check that decision against the
merged diff. If any machine is affected, follow [Post-merge
application](./post-merge-application.md); otherwise skip application and assess
[tracking issue completion](#tracking-issue-completion).

### Decide the affected machines

Decide from the diff, never from the machine you tested on. Read `git diff --name-only`
for the merged range and match each changed path to the first row below that fits
it. The affected machines are the union over all the changed paths:

| The diff touches | Machines affected |
| --- | --- |
| Nothing under `config/` and not `.chezmoiroot` or `.gitattributes` | None. Record "no machine affected". |
| [`.gitattributes`](../../.gitattributes) | Every machine, because it sets the line endings of `config/**`, `*.sh`, `.chezmoiroot` and the [subagent definitions](./ai-agents/subagents.md#differences-between-the-two-definitions). `axpc` needs a native check of its checkout's line endings. |
| `config/.skill-locks/<machine>.json` | Only that machine. |
| Only `config/dot_agents/docs/mobile-devices.md`, `config/dot_agents/docs/maestro.md`, `config/private_dot_simlock/` or `config/dot_config/simlock/` | Both Macs, `axmb` and `pbmb`. Their index entries, and the device guide's agreement link, are conditional, and Windows ignores the two guides and Simlock's files. A change to the shared ignore template still affects all three under the row below. |
| Only `config/dot_agents/docs/rex-coordination.md` | `axmb`, the one machine that receives it. Its agreement section and index entry are conditional. A change to the shared ignore template still affects all three under the row below. |
| Only `config/dot_claude/commands/` | `axmb` alone. Chezmoi ignores `.claude/commands` on `pbmb` and `axpc`. A change to the shared `config/.chezmoiignore` affects all three. |
| `config/dot_config/alloy/`, `config/dot_codex/hooks/` or `config/dot_claude/mods/agent-usage/`, which [`config/.chezmoiignore`](../../config/.chezmoiignore) ignores on `pbmb`, or `config/.chezmoitemplates/agent-usage-core.mjs`, which only those three folders include and `tests/agent-usage/` tests | `axmb` and `axpc`; a `.sh` or `.plist` file there, `agent-usage-tasks.mjs`, `agent-usage-work.mjs` and `config/dot_config/alloy/agent-usage-core.mjs.tmpl` affect `axmb` alone, and a `.ps1` or `.cmd` file `axpc` alone. |
| A path that [`config/.chezmoiignore`](../../config/.chezmoiignore) ignores on every OS but macOS, in its `{{ if ne .chezmoi.os "darwin" }}` block (`Brewfile`, `.zshrc`, `.zshenv`, Karabiner, `monthly-budget.sh`, `.local` (the `agent-quota` wrapper), `Repositories`) | `axmb` and `pbmb`, the macOS machines in the registry. |
| A path that [`config/.chezmoiignore`](../../config/.chezmoiignore) ignores on every OS but Windows, in its `{{ if ne .chezmoi.os "windows" }}` block (`configuration.winget` and `Documents`, which holds the PowerShell profiles), or `config/.powershell/`, which only the Windows profiles include | `axpc`, the Windows machine in the registry. |
| [`config/.chezmoidata/machines.json`](../../config/.chezmoidata/machines.json) | The machine whose entry was added or changed; every machine if the file's structure changed. |
| [`.chezmoiroot`](../../.chezmoiroot), `config/.chezmoiignore`, `config/.chezmoi.toml.tmpl` or `config/.chezmoitemplates/check-machine` | Every machine. `.chezmoiroot` selects the source root all of them read, and `config/.chezmoiignore` and `check-machine` are evaluated whenever the source is. `config/.chezmoi.toml.tmpl` is evaluated only at `chezmoi init`, so each machine takes up a change to it when it next runs `chezmoi init`; see the [initialization warning](./post-merge-application.md#update-the-managed-checkout). |
| A template with `.chezmoi.os` or `.machine` conditions | The machines whose branch the change edits. |
| Any other shared file or template | Every machine. |

When a template mixes branches, render both revisions for each machine and
compare, which settles the question for conditions that are hard to read. See
[Compare two revisions](./testing/debugging-configuration.md#compare-two-revisions).
List the affected machines in the pull request's "Machines affected" section
before review, and re-check the list against the merged diff.

### Apply on a confirmed machine

Follow [application on a confirmed machine](./post-merge-application.md#apply-on-a-confirmed-machine)
only after integration, affected-machine selection and the maintainer's
[confirmation](./post-merge-application.md#confirm-before-applying).

### Release the mise trust and versions a run recorded

Follow [Record and release mise resources](./mise-resource-release.md)
for development recording and cleanup at Release entry, even when no machine
is affected. Application skips do not skip these obligations.

### Hand off the other machines

Use the [handoff](./post-merge-application.md#hand-off-the-other-machines) for
each affected machine the run cannot apply. After recording the outcome,
[track deferred application](./post-merge-application.md#track-deferred-application)
before closing the source issue.

### Record each machine's status

Use [per-machine status recording](./post-merge-application.md#record-each-machines-status)
for confirmations, application outcomes and maintainer reports.

## Save and resume run state

Use [checkpoint storage and authorization](./ai-agents/run-state-checkpoints.md#storage-and-authorization)
and [write a checkpoint](./ai-agents/run-state-checkpoints.md#write-a-checkpoint)
at each required boundary. Before acting on resumed state,
[retrieve and reconcile it](./ai-agents/resume-run.md#retrieve-state-on-resume).

## What Catches a Loop Stopped Mid-Flight

See [interrupted-loop recovery](./ai-agents/resume-run.md#what-catches-a-loop-stopped-mid-flight)
for what can detect a stopped run and how to resume it.
