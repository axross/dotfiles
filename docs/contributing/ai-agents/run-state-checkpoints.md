---
type: "Procedure"
title: "Save and resume a development run"
description: "Select authorized issue or PR storage and write checkpoints with review evidence, machine status and recorded mise resources; route detailed recovery separately."
---

# Save and resume a development run

Use this guide to select authorized storage and
[write a checkpoint](#write-a-checkpoint) at every boundary listed there.
Before assigning work or implementing a resumed or expanded run,
[retrieve and reconcile its state](./resume-run.md#retrieve-state-on-resume).
Detailed recovery and detection limits belong to [Resume a development run](./resume-run.md).

## Storage and authorization

A run with a tracking issue saves its state as append-only status comments on
that issue, never in the body, which stays the canonical plan so that its
approval identity does not change. Run state includes the per-machine apply
[record](../post-merge-application.md#record-each-machines-status). For a [transfer](../post-merge-application.md#track-deferred-application),
append the destination and entry link to the source issue. Subsequent
application checkpoints go on the machine's issue, identifying the source
and commit. Also record each settings write start, its outcome link and the
final verified result on the source issue.
Keep the source plan and earlier records intact.
Review-only recovery without a tracking issue appends dated
entries under a separate **Run state** heading in the existing pull request
description instead, preserving earlier entries and the rest of the body, and
does not create an issue solely for storage. If fixes later need a tracking
issue, its first state comment links the retained history.

These publications are the status-comment and pull-request-description effects
of the [standing delivery grant](../../governance/change-authority.md#authorizing-delivery-operations).
A run still qualifies its route under GitHub Operation and validates the current
default-branch grant before relying on it. [Write a checkpoint](#write-a-checkpoint)
for its contents; [Resume a development run](./resume-run.md) owns recovery.

## Write a checkpoint

A run MUST checkpoint at each of these boundaries:

- At a phase transition.
- Before a review request.
- After a review result.
- Before stopping or handing off.

For a run with a tracking issue, a checkpoint is an append-only issue status
comment. Begin that comment with the existing `<!-- ai-agent -->` marker and
give it a readable **Run state** heading. Issue-less review recovery appends a
dated PR-description entry under [Storage and authorization](#storage-and-authorization). Never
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
  [Decide the affected machines](../change-delivery.md#decide-the-affected-machines),
  and for each one its status: `applied and verified`, `not affected`,
  `handed to the maintainer` or `pending`. Before the maintainer reports
  integration, every affected machine is `pending`. After integration, follow
  [the status and evidence rules](../post-merge-application.md#record-each-machines-status)
  for the confirmed apply, the outcome that allowed each status and citing
  maintainer reports. After integration, record the full integration commit
  for each part and, for each machine and part, any unresolved settings write
  and any current transfer link. Keep private recovery evidence local.
  Once the maintainer
  [confirms](../post-merge-application.md#confirm-before-applying), add the
  commit, the machines and the confirmation's evidence. For each updated
  machine, follow the [status and evidence rules](../post-merge-application.md#record-each-machines-status)
  for the pre-update commit and actual drift check result. Record unknowns
  explicitly. Assess closure under the full
  [Tracking issue completion](../change-delivery.md#tracking-issue-completion) decision.

When the [mise recording trigger](../mise-resource-release.md#release-the-mise-trust-and-versions-a-run-recorded)
applies, add these fields to every checkpoint:

- **Worktrees with mise trust or installs:** each recorded worktree's path
  relative to the source checkout root, with its trusted directories identified
  relative to the worktree. Root-relative paths already appear in public as
  `.claude/worktrees/<name>`; the machine-local-path rule above is unchanged.
- **Versions newly installed:** one run-wide list of `tool@exact-version` entries.

[Record and release mise resources](../mise-resource-release.md) owns the
recording trigger, entry validation, outside-root handling and Release lifecycle.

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

Before assigning or implementing resumed or expanded work, follow
[Retrieve state on resume](./resume-run.md#retrieve-state-on-resume).

## What Catches a Loop Stopped Mid-Flight

See [interrupted-loop recovery](./resume-run.md#what-catches-a-loop-stopped-mid-flight)
for detection limits and how to resume.
