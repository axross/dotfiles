---
type: "Policy"
title: "Posting shape of the Claude CI review"
description: "The departure of the Claude CI review from the installed code-review skill in posting as loose comments, and what reopens it."
---

# Posting shape of the Claude CI review

**Active only for the `review` job in [claude-review.yaml](../../../.github/workflows/claude-review.yaml) and the reviews it posts.** The Claude Code review subagent route is not covered: it posts one submitted COMMENT review and stays within the rules below. [Credentials in the Claude CI review job](./claude-ci-credentials.md) covers the job's token access separately.

## Posting as separate comments

**Rule departed from.** Code Review's [Reporting Shape](../../../.agents/skills/code-review/references/posted-review-policy.md#reporting-shape) section: "MUST post the whole review as one submission of the platform's review mechanism able to carry diff-anchored comments, chosen before the diff is read and never replaced by loose thread comments."

**Departure.** The pinned action's reviewer posts each diff-anchored finding through its inline-comment tool and posts the tally summary with `gh pr comment`. The result is inline comments plus one top-level summary comment, not one submitted review. [REVIEW.md](../../../REVIEW.md#reporting) states the exception for this route, and the [post-push review policy](../post-push-review.md#claude-ci-review) says which result counts.

**Local reason.** The workflow gives the reviewer a fixed tool list with no command that submits a review, and the action's inline-comment tool and `gh pr comment` are the two ways that list lets it post. Changing the posting would change the tool list the [adapter](../../operations/ci/claude-review-adapter.md#what-the-reviewer-can-run) fixes.

**Boundaries.** The review still carries one summary opening with the tally, no APPROVE or REQUEST_CHANGES verdict and each finding with a diff line anchored inline. The exception does not cover a review that posts a finding as loose thread prose or a second summary.

## Adoption

The maintainer decided on 2026-12-10 to port the route, including this posting arrangement as the workflow and REVIEW.md state it. This entry records it as an adopted departure only from the maintainer's merge of axross/dotfiles#14, which predates the tracking-issue policy and has no tracking issue; until that merge a review reports it as an uncovered departure. The adoption revision of the installed code-review skill is [3eac48d](https://github.com/axross/skills/commit/3eac48d9839fdc462571fe762a2ba331bc61a1a8), as `skills-lock.json` records. At that revision the rule reads as quoted above.

The workflow's gate admits only the owner, member and collaborator associations, which is what Code Review's [Running a Reviewer Safely in CI](../../../.agents/skills/code-review/references/posted-review-policy.md#running-a-reviewer-safely-in-ci) rule requires of a trusted-author gate, so no departure is recorded for the trigger. The reviewer's own summary comment, which posts as `claude[bot]` and carries association `NONE`, is therefore not admitted and cannot start a run.

Reassess the decision when any of the following holds:

- The installed code-review section named above differs from its text at `3eac48d`.
- The action or the tool list gains a way to submit one review with inline comments.
- The gate's `if` expression changes so that it admits an author outside the owner, member and collaborator associations, which would be a departure from the trusted-author rule that needs its own entry.
- The maintainer withdraws the decision.
