---
type: "Policy"
title: "Claude CI review arrangements"
description: "The native Claude CI reporting arrangement, its review-scope exceptions and the conditions that reopen them."
---

# Claude CI review arrangements

This page applies only to the `review` job in
[claude-review.yaml](../../../.github/workflows/claude-review.yaml) and its
posts. Other reviewers keep their existing scope and reporting rules.
[Credentials in the Claude CI review job](./claude-ci-credentials.md) covers
token access separately.

## Posting as separate comments

Claude CI uses the official plugin's native labels, container and reporting
filter under Code Review's [Project-Adopted Review Arrangements](../../../.agents/skills/code-review/references/posted-review-policy.md#project-adopted-review-arrangements).
That section permits this choice. The previous exception requiring loose
inline comments plus a tally summary is retired. No separate departure from
the default severity or summary rules is needed for this supported
arrangement.

[REVIEW.md](../../../REVIEW.md#adopted-review-arrangements) owns the current
presentation. Identifiable inline findings alone or a native no-findings
comment can complete a round. A reporting filter accepts the risk of silent
omissions. It supplies no evidence that a required check ran. Visible notices
remain mandatory for required coverage gaps, unanchorable findings and
[failed or unconfirmed inline delivery](../../../REVIEW.md#claude-ci-publication-failures).

## Required review context

Code Review's [Reading Surrounding Context](../../../.agents/skills/code-review/references/scoping.md#reading-surrounding-context)
requires the full file containing every changed hunk. Claude CI instead reads
the complete diff and the context needed to apply the required checks at the
reviewed revision. Unrelated unchanged lines are optional. This exception
does not exclude necessary context, the PR acceptance criteria or explicitly
required scope. Missing required material keeps the review incomplete under
[the coverage policy](../post-push-review.md#review-coverage-evidence).

The reason is that full-file retrieval cannot establish which lines the
reviewer considered. The required diff, necessary context and explicit gap
reporting define the scope the driver can assess without treating retrieval
as proof of exhaustive review.

Code Review's [Running a Reviewer Safely in CI](../../../.agents/skills/code-review/references/posted-review-policy.md#running-a-reviewer-safely-in-ci)
requires retrieval with the base checked out and forbids a head checkout.
The job supplies only the trusted target checkout. If a separate PR checkout
is independently available, Claude may inspect it only as data outside the
workspace and every instruction path. This narrow exception permits reading
that copy. It permits no loading of PR rules, hooks, settings or skills, and
no execution of PR code, builds, lint or tests. The
[reviewer procedure](../../operations/ci/claude-review-adapter.md#reviewer-procedure)
governs those boundaries.

## Subagent hash verification

The subagent-definition check in [REVIEW.md](../../../REVIEW.md#mandatory-checks)
normally requires the reviewer to run the agreement's `shasum` command. Claude
CI's shell set does not permit that command. The delivery agent or manual PR
author performs it at the clean reviewed head and records the SHA and result
for each round under [the publication procedure](../post-push-review.md#claude-ci-review).
Claude still inspects proposed definition changes for the maintainer decision
and paired updates. Missing or stale evidence and an unexplained mismatch
block completion. Other reviewers still run the command themselves.

## Adoption and reassessment

The maintainer approved the plan in [dotfiles #55](https://github.com/axross/dotfiles/issues/55)
at SHA-256 `bc9b3173929e1e4faea14a17da566b8fa9ab6a404cc25f07e328b11841a55739`
on 2026-12-16. The revised arrangement and scope exceptions take effect only
when the maintainer merges the pull request implementing that plan. Until
then, the default branch's policy governs review. The installed Code Review
revision is [3eac48d](https://github.com/axross/skills/commit/3eac48d9839fdc462571fe762a2ba331bc61a1a8),
as `skills-lock.json` records. This page applies the rules from that revision.

Reassess when the applicable Code Review rules change, the plugin or Action
changes, the workflow's trust or tool boundaries change, or a live run
contradicts these assumptions. Reassess also if the author-side hash check
changes or the maintainer withdraws the decision. A passing local check or
an unobserved live result supplies no authority to widen an exception.
