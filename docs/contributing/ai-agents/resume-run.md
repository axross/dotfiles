---
type: "Procedure"
title: "Resume a development run"
description: "Recover a run's approved plan, grants and actual effects before assigning or implementing resumed work, without replaying completed actions."
---

# Resume a development run

Before assigning work or implementing a resumed or expanded run, MUST recover
and reconcile its state using this procedure. Reconcile completed or unknown
effects against actual state before retrying; a completed push does not
restart delivery. Checkpoint
[storage and authorization](./run-state-checkpoints.md#storage-and-authorization)
owns the issue or PR destination and its publication authority. Use
[Write a checkpoint](./run-state-checkpoints.md#write-a-checkpoint) to record
recovery. New work need not run recovery.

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
   For an application issue, read its complete history and follow
   [Resume deferred application](../post-merge-application.md#resume-deferred-application).
   Use steps 2–6 below per source issue and integration commit, with
   application checkpoints on the destination.
   From a PR, follow its tracking-issue link when present. Without an issue,
   review-only recovery uses the [PR-description exception](./run-state-checkpoints.md#storage-and-authorization); fixes use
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
5. Determine from the run's history whether the
   [**Machines applied after merge** field is required](./run-state-checkpoints.md#write-a-checkpoint):
   it is required only from the first checkpoint that names an affected machine.
   Read it from the latest checkpoint when present.
   Its absence can be legitimate in issue-less review recovery or a checkout-only
   run that has not named an affected machine; absence alone does not establish
   that no machine is affected. If a required field or supporting evidence is
   missing, treat that state as unknown and hold dependent effects until it is
   reconstructed. After the maintainer reports integration,
   [recheck affected machines against the merged diff](../change-delivery.md#decide-the-affected-machines)
   before applying or skipping application. Use
   [Post-merge application](../post-merge-application.md) for affected machines.
   Follow recorded transfers even when the source is closed. Reconcile
   [machine history](../post-merge-application.md#reconcile-machine-history)
   before acting, including unlinked starts and interrupted closures.
   Apply only the commit and machines that the maintainer
   [confirmed](../post-merge-application.md#confirm-before-applying). A recorded
   confirmation still holds when run state records its evidence; otherwise ask.
   A checkout the earlier session had already updated follows
   [Resume after a stop](../post-merge-application.md#resume-after-a-stop).
6. Append the recovery checkpoint to the applicable [issue or PR surface](./run-state-checkpoints.md#storage-and-authorization).

For example, an authenticated GitHub CLI route qualified in the current session
can retrieve stored fields with `gh api repos/axross/dotfiles/issues/ISSUE_NUMBER`
and `gh api --paginate --slurp repos/axross/dotfiles/issues/ISSUE_NUMBER/comments`.
The issue-less alternative reads
`gh api repos/axross/dotfiles/pulls/PR_NUMBER`. Replace the numbered placeholders
with the identified target and handle the structured response fields under
Body Integrity. These are read examples, not mandatory tools or permission
for raw writes.

## What Catches a Loop Stopped Mid-Flight

Nothing outside the session holds the loop. No hook inspects branch or pull
request state: the managed session-start hook only puts mise's shims on `PATH`,
and the project-entry hook only reminds a cloud session to read `AGENTS.md` (see
[Sessions](./sessions.md#the-project-entry-hook)). This repository
has no CI beyond the Claude review workflow, which runs on every new pull
request comment and skips its Review job unless an owner, member or
collaborator posts a review request (see the
[adapter](../../operations/ci/claude-review-adapter.md#action-admission-and-missing-results)). The catches that remain are
human: the maintainer notices a missing draft pull request, or an open tracking
issue with outstanding work, or an open application issue. A later run
checks machine history even if both issues closed before read-back. A run
that resumes reads its run state and finishes from there, as
[Retrieve state on resume](#retrieve-state-on-resume) describes.
