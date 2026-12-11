---
type: "Policy"
title: "Posting shape and trigger admission of the Claude CI review"
description: "Two departures of the Claude CI review from the installed code-review skill, its posting as loose comments and its admission of the claude[bot] login, and what reopens them."
---

# Posting shape and trigger admission of the Claude CI review

**Active only for the `review` job in [claude-review.yaml](../../../.github/workflows/claude-review.yaml) and the reviews it posts.** The Claude Code review subagent route is not covered: it posts one submitted COMMENT review and stays within the rules below. [Credentials in the Claude CI review job](./claude-ci-credentials.md) covers the job's token access separately.

## Posting as separate comments

**Rule departed from.** Code Review's [Reporting Shape](../../../.agents/skills/code-review/references/posted-review-policy.md#reporting-shape) section: "MUST post the whole review as one submission of the platform's review mechanism able to carry diff-anchored comments, chosen before the diff is read and never replaced by loose thread comments."

**Departure.** The pinned action's reviewer posts each diff-anchored finding through its inline-comment tool and posts the tally summary with `gh pr comment`. The result is inline comments plus one top-level summary comment, not one submitted review. [REVIEW.md](../../../REVIEW.md#reporting) states the exception for this route, and the [post-push review policy](../post-push-review.md#claude-ci-review) says which result counts.

**Local reason.** The workflow gives the reviewer a fixed tool list with no command that submits a review, and the action's inline-comment tool and `gh pr comment` are the two ways that list lets it post. Changing the posting would change the tool list the [adapter](../../operations/ci/claude-review-adapter.md#what-the-reviewer-can-run) fixes.

**Boundaries.** The review still carries one summary opening with the tally, no APPROVE or REQUEST_CHANGES verdict and each finding with a diff line anchored inline. The exception does not cover a review that posts a finding as loose thread prose or a second summary.

## Admitting the `claude[bot]` login

**Rule departed from.** Code Review's [Running a Reviewer Safely in CI](../../../.agents/skills/code-review/references/posted-review-policy.md#running-a-reviewer-safely-in-ci) section: "MUST gate the trigger on a trusted author association (owner, member, or collaborator) so an untrusted commenter cannot spend the reviewer's budget or steer it."

**Departure.** The job's `if` admits three associations and also a fourth clause: a comment whose author login is `claude[bot]` and whose body does not contain `## `. GitHub reports that bot's `author_association` as `NONE`. The [adapter](../../operations/ci/claude-review-adapter.md#workflow-request-and-identity-checks) gives the clause's mechanics, its self-trigger guard and its silent-skip cost.

**Local reason.** A review request posted through the installed Claude GitHub App carries the `claude[bot]` identity and would otherwise be skipped. The clause trusts GitHub's attribution of the comment to that one login and does not admit other authors with the `NONE` association.

**Boundaries.** The [pull request source guard](../../operations/ci/claude-review-adapter.md#pull-request-source-guard) applies to every admitted comment, so a request from this login still reviews only a same-repository pull request by an owner, member or collaborator.

## Adoption

The maintainer decided on 2026-12-10 to port the route, including both arrangements as the workflow and REVIEW.md state them. This entry records the two as adopted departures only from the maintainer's merge of the pull request that adds it; until that merge a review reports each as an uncovered departure. The adoption revision of the installed code-review skill is [3eac48d](https://github.com/axross/skills/commit/3eac48d9839fdc462571fe762a2ba331bc61a1a8), as `skills-lock.json` records. At that revision both rules read as quoted above.

Reassess the decision when any of the following holds:

- The installed code-review sections named above differ from their text at `3eac48d`.
- The action or the tool list gains a way to submit one review with inline comments.
- The posting identity changes, so the `claude[bot]` clause is no longer needed or no longer matches the login.
- The gate's `if` expression changes.
- The maintainer withdraws the decision.
