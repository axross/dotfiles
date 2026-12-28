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

Claude CI uses the official plugin's native presentation and reporting
filter under Code Review's [Project-Adopted Review Arrangements](../../../.agents/skills/code-review/references/posted-review-policy.md#project-adopted-review-arrangements).
That section permits this choice. The previous exception requiring loose
inline comments plus a tally summary is retired. No separate departure from
the default severity or summary rules is needed for this supported
arrangement.

The reporting filter carries a risk of silent omissions. It supplies no
evidence that a required check ran. See [the adopted presentation](../../../REVIEW.md#adopted-review-arrangements)
and [required notices](../../../REVIEW.md#reporting).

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
The job checks out only the trusted target. It supplies head content as the
[head diff](../../operations/ci/claude-review-adapter.md#prepared-diffs),
one file outside the workspace, so no head file is written under its own name.
If a separate PR checkout is independently available, Claude may inspect it only
as data outside the workspace and every instruction path. This narrow exception permits reading
that copy. It permits no loading of PR rules, hooks, settings or skills, and
no execution of PR code, builds, lint or tests.
[`REVIEW.md`](../../../REVIEW.md#reading-beyond-the-diff) and the system prompts
in the [workflow](../../../.github/workflows/claude-review.yaml), for the main
session and for its subagents, state those
boundaries.

## Prepared diffs instead of the platform's diff

Code Review's [Running a Reviewer Safely in CI](../../../.agents/skills/code-review/references/posted-review-policy.md#running-a-reviewer-safely-in-ci)
requires the reviewer to run against the diff read through the platform API.
Claude CI reads the [change from two files](../../operations/ci/claude-review-adapter.md#prepared-diffs)
that the job builds with Git from the merge base and the head, and uses
`gh pr diff` only when a file cannot be read.

The reason is that the allowed commands cannot reliably cut a long `gh pr diff`
output into parts, and some ways of cutting it were refused. The rule's aim
still holds: the base is checked out, the head is not, and both files lie
outside the workspace and every instruction path. The files have none of the
size limits of GitHub's diff, so GitHub can refuse an anchor on a very large
change. The reviewer then posts that finding as a pull request comment.

The maintainer approved the plan in [dotfiles #153](https://github.com/axross/dotfiles/issues/153)
at SHA-256 `0f03a4525bf9ba2bb38ca86d7677e719577f466e83a8c84ea56ec05f09c9fc17` on
2026-12-23. This exception takes effect only when the maintainer merges the pull
request implementing that plan. It was adopted against Code Review at
[3eac48d](https://github.com/axross/skills/commit/3eac48d9839fdc462571fe762a2ba331bc61a1a8),
as `skills-lock.json` records.

Reassess this exception when that rule changes, the preparation of the files
changes, a live run shows a prepared diff that differs from the pull request's
change, or the maintainer withdraws the decision.

## Target checkout content as reviewed content

Code Review's [Reading Surrounding Context](../../../.agents/skills/code-review/references/scoping.md#reading-surrounding-context)
requires reads at the reviewed revision, by read-only retrieval or from a
separate checkout of that revision, and not from the local tree. Claude CI
counts the target checkout's copy as the reviewed content for a path that the
head diff that the job prepares does not list, or lists with a mode change alone. A path
reached through a symbolic link is judged by the file it resolves to at the head.

The reason is that a merge keeps the target's content of such a path. That copy
therefore holds what the merged tree will hold, also when the target has moved
past the merge base. Reading any head file instead would need a head checkout or
the reader command that [dotfiles #55](https://github.com/axross/dotfiles/issues/55)
removed.

The exception does not cover:

- A file that the target renamed and the pull request edits. A merge applies the
  edit under the new name, and the checkout copy under that name lacks it.
- A path whose content the head diff changes.
- Any other reviewer.

The sign of such a rename is a path that the head diff changes, neither as a new
nor as a deleted file, and that the checkout lacks. Both system prompts in the
[workflow](../../../.github/workflows/claude-review.yaml) apply this exception
and have the reviewer report a gap there.

The maintainer approved the plan in [dotfiles #124](https://github.com/axross/dotfiles/issues/124) at SHA-256
`a2f7159d6df1bedc4979783c558e8e01aaeb486612d560fba4c3168d0ef4a9c1` on
2026-12-23. This exception takes effect only when the maintainer merges the pull
request implementing that plan. Until then, the default branch's policy governs
review. It was adopted against Code Review at
[3eac48d](https://github.com/axross/skills/commit/3eac48d9839fdc462571fe762a2ba331bc61a1a8),
as `skills-lock.json` records.

Reassess this exception when any of the following happens:

- That Code Review rule changes.
- The head diff stops listing every changed path, or stops holding every line of
  each text file whose content changes.
- The target verification or the merge base lookup changes.
- A live run shows the reviewer relying on a copy that differs from the merged
  content.
- The maintainer withdraws the decision.

It was reassessed on 2026-12-25, when the target verification
[stopped comparing the PR's recorded base](../../operations/ci/claude-review-adapter.md#pull-request-source-guard)
with the checkout. The exception holds unchanged: its reason already covers a
target that moved past the merge base. Rounds on such a target now run, so a
rename by the target can occur more often, and both system prompts still have the
reviewer report a gap there.

## Subagent hash verification

For reviewers outside the two CI routes, [REVIEW.md](../../../REVIEW.md#mandatory-checks)
requires the reviewer to run the `shasum` command in
[Project subagents](../../contributing/ai-agents/subagents.md#differences-between-the-two-definitions).
The command and adopted values come from the trusted policy source, not a proposed hash update.
Codex CI follows [its trusted preprocessing rule](../../../REVIEW.md#mandatory-checks).
Claude CI's shell set does not permit that command. The delivery agent or manual PR
author performs it at the clean reviewed head and records the SHA and result
for each round under [the publication procedure](../post-push-review.md#claude-ci-review).
Claude still inspects proposed definition changes for the maintainer decision
and paired updates. Missing or stale evidence and an unexplained mismatch
block completion.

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

### Reassessment for subagents

The arrangements were reassessed on 2026-12-25, because the plan in
[dotfiles #153](https://github.com/axross/dotfiles/issues/153) at SHA-256
`2de56de6e972d7015f95fd1d61613fe84d1aaa533645c9503a70b74357e88e41` changes the
tool boundary. A round can now start
[subagents](../../operations/ci/claude-review-adapter.md#subagents-and-models),
as the plugin's own steps do.

None of the arrangements above is widened or narrowed:

- The plugin's presentation and reporting filter stay, and only the main session
  is told to post.
- The required context stays the complete diff, the necessary context and every
  assigned check. Each prompt has its reader report a needed part that was not
  read.
- Subagents read the same prepared diffs and follow the same rule on the target
  checkout's copy.
- Subagents have no tool here that the main session lacks, so the author still runs
  the hash check.

The locked Action does not move with this reassessment, because the Claude Code
that it installs [runs the model of the round](../../operations/ci/claude-review-adapter.md#subagents-and-models).
The reassessment takes effect only when the maintainer merges the pull request
implementing that plan. Only local trials, which could not post, have run a
round with subagents.
