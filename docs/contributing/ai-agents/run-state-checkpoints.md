---
type: "Procedure"
title: "Save and resume a development run"
description: "Write issue or PR checkpoints and recover the approved plan, authority, next action, the machines still to apply and the mise trust and versions a run recorded."
---

# Save and resume a development run

Use the [workflow’s storage and authorization rules](../change-delivery.md#save-and-resume-run-state) to select the issue or PR. The rules distinguish tracked changes from issue-less review recovery.

## Write a checkpoint

A run MUST checkpoint at each of these boundaries:

- At a phase transition.
- Before a review request.
- After a review result.
- Before stopping or handing off.

A checkpoint is an append-only issue status comment. Begin it with the existing
`<!-- ai-agent -->` marker and give it a readable **Run state** heading. Never
edit or delete an earlier checkpoint; append a correction instead.
Identify this run by its source-session and work-target locators. Include its
phase and review round to distinguish checkpoints in that history.
Link preceding checkpoints when continuing a run from another session.

What each checkpoint preserves follows Loop Engineering's
[Semantic Run State](../../../.agents/skills/loop-engineering/references/run-state-and-reporting.md).
Pre-push finding durability follows its
[Durable Parks](../../../.agents/skills/loop-engineering/references/pre-push-review.md#durable-parks)
restrictions. This project adds no schema, adapter, or mandatory local state
file beyond the fields below. Public storage does not promise reviewer
invisibility, so a checkpoint never carries a secret, a private skill body or a
machine-local path that is not already public in this repository.

Add the **Machines applied after merge** field to every checkpoint from the first
one that names an affected machine:

- **Machines applied after merge:** the machines the merged change affects, as
  decided under
  [Apply a merged change to each machine](../change-delivery.md#apply-a-merged-change-to-each-machine),
  and for each one its status: `applied and verified`, `not affected`,
  `handed to the maintainer` or `pending`. Before the maintainer reports
  integration, every affected machine is `pending`. The run records
  `applied and verified` itself only for the application it performed on the
  machine its own session runs on, together with the `chezmoi diff` outcome that
  allowed it. A machine `handed to the maintainer` becomes `applied and verified`
  only on the maintainer's report, which the checkpoint cites. The run closes the
  tracking issue when every affected machine is `applied and verified`.

Add these fields to every checkpoint of a run that works in a disposable directory
of a trusted checkout, from the first checkpoint after it grants mise trust or
runs a bare `mise install` there, and before the run stops or hands off:

- **Worktrees with mise trust or installs:** each worktree under the source
  checkout root in which the run granted trust or ran a bare `mise install`,
  identified by its path relative to that root, with its trusted directories
  identified relative to the worktree. A worktree outside the source root is not
  recorded; the completion report lists it as kept. Root-relative worktree paths
  already appear in public in this form (`.claude/worktrees/<name>`), so the
  machine-local-path rule above is unchanged.
- **Versions newly installed:** one list for the run, each entry recorded as
  `tool@exact-version`, including the versions from an outside-root worktree's
  install.

[Release the mise trust and versions a run recorded](../change-delivery.md#release-the-mise-trust-and-versions-a-run-recorded)
says how Release uses them and how entries are checked.

Follow [Phase Reporting](../../../.agents/skills/loop-engineering/references/phase-reporting.md)
when reporting a phase result or handoff: state the actual status and evidence
for plan review, pre-push review and post-push review. The reporting owner
distinguishes future or excluded reviews from a reached checkpoint with
missing evidence without requiring unrelated review procedures.

At ready, the checkpoint MUST reflect the PR's actual ready state and link the
post-push review and required-check evidence that allowed the transition.
It MUST leave maintainer merge as the remaining action. Append a correction
that supersedes any obsolete instruction to keep the PR draft or request an
already completed review, preserving the earlier entries.

Checkpoint publications MUST follow GitHub Operation's
[Body Integrity](../../../.agents/skills/github-operation/references/body-integrity.md)
and [Publication and Recovery](../../../.agents/skills/github-operation/references/publication-and-recovery.md)
contracts. A PR-description append is a whole-body replacement, so the exception
path depends on full-body fidelity before and after publication. Retain verified
status-comment URLs in the next checkpoint or handoff. If the required route or
fidelity is unavailable, retain the current permitted handoff instead of
publishing through an unverified path. The run MUST name that handoff in its
report. When it is retained in the current conversation or returned to the
assigning parent, identify its executor-local scope: it is not published issue
history, and a fresh executor cannot recover it from the issue alone. Transfer
that handoff explicitly to the next executor; this fallback creates no
alternative public destination or raw write route.

## Retrieve state on resume

For a request to resume or expand an issue's change, recover its state before
assigning work or implementing it. A standalone read-only question about an
issue can be answered directly. Follow
[Resuming and Handoff](../../../.agents/skills/loop-engineering/references/resuming-and-handoff.md)
to preserve existing edits and resume the pending phase. If the scope expands,
obtain [approval for the revised plan](../../../.agents/skills/loop-engineering/references/plan-document.md)
before assigning or implementing the new work. For unchanged approved scope,
use the [grants that cover the pending operations](../../../.agents/skills/loop-engineering/references/run-state-and-reporting.md#scoped-operation-grants)
and hold any uncovered effect.

A resuming executor MUST use this procedure before acting on saved state:

1. Identify the work target from the current session or an explicit handoff.
   From a PR, follow its tracking-issue link when present. Without an issue,
   review-only recovery uses the [PR-description exception](../change-delivery.md#save-and-resume-run-state); fixes use
   The Change Loop's issue-creation path. If the work target is absent or
   ambiguous, ask the maintainer which run to resume rather than selecting
   the newest unrelated issue or PR.
2. Qualify a current read route that supplies full stored bodies under GitHub
   Operation. Retrieve the tracking issue's complete body and **all pages** of
   comments, including approval evidence. For issue-less review-only recovery,
   retrieve the complete PR description and its Run state entries instead.
3. Find this run's entries by their target and source-session locators, follow
   predecessor links, and read the matching history in order. Do not infer
   authority from the connected operator's login: agent publications share the
   maintainer's identity. Follow recorded approval and human-decision evidence.
4. Retrieve the standing grant from the current default branch, then apply
   Loop Engineering's [Resuming and Handoff](../../../.agents/skills/loop-engineering/references/resuming-and-handoff.md)
   to the retrieved issue or PR history. That capability owns reconciliation
   and selection of the pending phase or effect. Reconcile the checkpoint's
   existing request or valid result before considering a new assessment, then
   use [Orchestration's checkpoint qualification](../../../.agents/skills/multiagent-orchestration/references/subagent-delegation.md#checkpoint-qualification)
   for the selected assignment. Resumption does not itself start another review.
5. Read the **Machines applied after merge** field of the latest checkpoint. A
   run resumed after the maintainer reports integration continues from there
   under
   [Apply a merged change to each machine](../change-delivery.md#apply-a-merged-change-to-each-machine),
   and does not apply on a machine its own session does not run on.
6. Append the recovery checkpoint to the applicable [issue or PR surface](../change-delivery.md#save-and-resume-run-state).

For example, an authenticated GitHub CLI route qualified in the current session
can retrieve stored fields with `gh api repos/axross/dotfiles/issues/ISSUE_NUMBER`
and `gh api --paginate --slurp repos/axross/dotfiles/issues/ISSUE_NUMBER/comments`.
The issue-less alternative reads
`gh api repos/axross/dotfiles/pulls/PR_NUMBER`. Replace the numbered placeholders
with the identified target and handle the structured response fields under
Body Integrity. These are read examples, not mandatory tools or permission
for raw writes.
