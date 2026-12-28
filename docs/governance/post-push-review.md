---
type: "Policy"
title: "Post-push review"
description: "Bind the plan, pre-push and post-push review terms to this project's reviewers, select the default post-push review route and determine whether posted review and coverage evidence satisfy the post-push review gate."
---

# Post-push review

Every draft pull request is reviewed after its push through one route per
round. Select the default from the original authoring host and the maintainer's
activation cutover. Check the provider's posted result and the evidence of what it
reviewed before closing the gate.

## Review terms

[Loop Engineering's review terms](../../.agents/skills/loop-engineering/references/review-workflow.md#review-terms)
define plan review, pre-push review and post-push review. This document owns
the post-push review procedure and binds the terms to this project:

- Plan review and pre-push review each use a fresh `reviewer` instance per
  round: a Claude Code `reviewer` subagent on Claude Code, and Codex's
  `reviewer` subagent on Codex.
- Pre-push review returns its findings privately to the main agent, which
  triages them.
- Post-push review runs through the route this document selects.

## The Post-Push Review

This project's route selection below specializes
[Loop Engineering's review workflow](../../.agents/skills/loop-engineering/references/review-workflow.md)
for draft GitHub pull requests, using [`REVIEW.md`](../../REVIEW.md) for posted
reviews. Loop owns route selection, evidence and readiness.
[Multiagent Orchestration's selected review assignment](../../.agents/skills/multiagent-orchestration/references/review-sessions.md)
owns a created child's brief, permissions, return channel and lifecycle. Its
[checkpoint qualification](../../.agents/skills/multiagent-orchestration/references/subagent-delegation.md#checkpoint-qualification)
checks access to required material. On resumption, preserve a valid current
result or pending request under [Scope and Authority](../../.agents/skills/multiagent-orchestration/SKILL.md#scope-and-authority).
Apply child procedures only to a route that creates one; neither CI route
creates a caller-owned child. When the maintainer selects the Claude Code
subagent route, [the limits on the review subagent](#limits-on-the-review-subagent)
apply to it. The review is reachable only through the run's draft pull request,
so a run that has not opened it has not reached this gate and is not complete.

### Creation-time selection

At PR creation, an agent MUST declare `Review route: HOST / PROVIDER` in the PR
description and record that pair with the repository, PR number, creation time
and original run locator in recoverable run state. Use the following values:

| Authoring host | Default review provider | Request |
| --- | --- | --- |
| `claude-code` | `claude-ci` | Dedicated Claude CI review trigger comment. |
| `codex` created strictly after activation | `codex-ci` | Dedicated Codex CI review command below. |
| `codex` created at or before the cutover, or before first activation | `claude-ci` | Dedicated Claude CI review trigger comment. |
| `manual` (no agent host) | `claude-ci` | The manual author declares the pair in the description. |
| Verified Dependabot identity | `claude-ci` | Verify the bot identity; no agent-origin declaration is inferred. |

The maintainer records the cutover in `CODEX_REVIEW_ENABLED_FROM`, using strict
UTC `YYYY-MM-DDTHH:mm:ssZ`, after provisioning the dedicated key. See
[activation](../operations/ci/codex-review-adapter.md#activate-or-disable-the-route).
Record the cutover used for selection; later edits never reselect an existing PR.
If Codex is disabled after selection, its rounds stop until re-enabled.
An absent variable after activation means disabled, not preactivation. New PRs
still use the recorded cutover; unresolved cutover history stops selection.

The Claude Code review subagent is an explicitly selected alternative for a
Claude Code run, not the default and not an automatic fallback. It is selected
only by the maintainer, for a named run. Declare
`Review route: claude-code / claude-code-review-subagent` and record that pair
with the selection decision in run state. Preserve that choice at handoff,
including a takeover by another host.

Before **every** request, the requester MUST reconcile the creation record,
current declaration, complete request/result history and any recorded maintainer
resolution. Missing, mixed, conflicting or unverifiable origin stops requests to
either provider until the maintainer resolves it. An account, branch, commit,
mutable issue-session field or successor host cannot establish origin. GitHub
authenticates an account, not its client: this procedure trusts authorized
requesters to reconcile the declaration with the original run. A deliberately
false declaration or independent direct Claude invocation remains possible.
Append a maintainer's route resolution before changing the declaration or
selection. Each round invokes exactly one provider. A failed, silent, or
unavailable selected route blocks the review gate; it never causes an automatic
request to another provider. A run requests at most four rounds across providers,
including failed, cancelled and incomplete requests. Reconcile that shared
budget before requesting. When the
fourth round has not converged, the run records the unresolved findings and
checks and reports a decision-waiting stop; a further round needs a human
direction stating how many it allows, as the
[delivery grant](./change-authority.md#authorizing-delivery-operations) states.

Trigger literals in this document are reference documentation, not requests.
For a comment-triggered route, write the trigger literal in exactly one GitHub
comment per round — that round's
intentional top-level request. Do not copy it into a plan or pull request body,
recoverable state, summary, progress comment, or reply. Everywhere else, refer
to the applicable phrase by name. This prevents a comment-triggered
integration from starting a duplicate review while permitting a fresh request
after a fix batch.

### Review coverage evidence

For every round, the delivery agent or manual PR author MUST compare the
reviewer-origin result with [`REVIEW.md`](../../REVIEW.md)'s Reporting section.
Correlate the request and posted result with the reviewed material identity,
including the commit and PR-body criteria. An agent saves the evidence in
recoverable run state through the [checkpoint procedure](../contributing/ai-agents/run-state-checkpoints.md).
A manual author saves it in the PR description. Keep the following facts separate:

- Which policy was available at a named revision.
- What input the reviewer is actually known to have consumed.
- What findings or explicit limitations the reviewer reports.
- The class of each reported unchecked item under
  [Loop Engineering's Review Completion Evidence](../../.agents/skills/loop-engineering/references/post-push-review.md#review-completion-evidence)
  and, for an item a route exclusion covers, that exclusion's default-branch
  locator.
- What output was published.

A policy link or a proposed policy change in the diff establishes availability,
not consumption. Unverified provider input MUST remain unknown. The author's
reconstruction cannot establish what the reviewer consumed or checked.

A completed, identifiable post-push review uses REVIEW.md's treatment of
unflagged items; missing affirmative check-by-check coverage is not a blocker.
This readiness rule accepts the risk of unreported reviewer omissions rather
than requiring a positive checklist as proof of review. A service marked
Completed without a posted reviewer-origin result does not satisfy the gate.
The author MUST keep the review gate unresolved and the PR in draft for any of
these blockers:

- No posted post-push review identifiable against the reviewed material.
- For Claude CI, an uncertain target or instruction source, ambiguous or
  partial delivery, any nonempty inline buffer, a failed or unconfirmed inline
  post, or missing current
  [subagent hash evidence](#claude-ci-review).
- A reported unchecked item, which the delivery agent or manual PR author sorts under
  [Review Completion Evidence](../../.agents/skills/loop-engineering/references/post-push-review.md#review-completion-evidence):
  - Material outside required review scope never holds the gate.
  - Reachable required material gets one re-request, which counts as a round,
    and blocks if the item is reported again.
  - Unknown reachability, such as a provider whose input is unobserved, counts
    as reachable: one re-request, then a blocker.
  - Unreachable required material blocks unless a route exclusion adopted on the
    default branch covers it.
- Unresolved blocking findings.
- Known material fixes after the review that lack fresh review.

Record the specific blocker and resume the applicable recovery or address
phase; return a decision to the maintainer when that phase cannot resolve it.
Do not request repeated reviews merely to obtain affirmative coverage or invent
findings to explain missing assertions. All other prerequisites in
[Loop Engineering's Ready Gate](../../.agents/skills/loop-engineering/references/post-push-review.md#ready-gate)
remain required. Known unmet requirements, and a check that only native Windows
or another machine can run, remain blockers or reported limits even when the
review is silent about them, as
[Report what ran](../contributing/testing/verification-commands.md#report-what-ran)
requires.

The Claude CI review takes no assignment that could ask for reachability. The
delivery agent or manual PR author judges whether the route could have given
Claude each reported unchecked item, treating unobserved input as unknown.

### Codex CI review

Only a PR selected for `codex-ci` uses this route. Its description carries the
exact standalone line `Review route: codex / codex-ci`. Request a round with
one standalone `/codex-ci-review PR HEAD ROUND` comment, substituting decimal
PR and round numbers and the full lowercase head SHA. The only optional extra
line is the leading `<!-- ai-agent -->` marker. Never combine provider commands.
This is the repository's Action route, not the hosted integration.

Follow [the Codex adapter](../operations/ci/codex-review-adapter.md) for admission,
receipt, assessment, publication and recovery. Before requesting, save the
target, base, head and complete PR body. The receipt consumes the round across
heads; neither deletion, cancellation, rerun nor failure permits reuse.
Correlate the request ID, receipt, run and attempt with:

- repository, PR, target, trusted policy commit, base, head and body identity;
- the submitted COMMENT review and verified author, content and commit;
- all pages of its inline posts, required gaps and final currency checks.

A receipt or successful job is not a review. Missing inputs, unavailable
required coverage, drift, uncertain history or partial publication keep the PR
draft. Apply [coverage evidence](#review-coverage-evidence) and the shared budget;
the result records missing material and reachability. Available packet material
does not establish observed model consumption. Local checks establish no live
publication; the first separately authorized live run records confirmed posts
and remaining gaps in run state.

### Claude CI review

This route runs Anthropic's official code-review plugin synchronously
with comments enabled through [`claude-review.yaml`](../../.github/workflows/claude-review.yaml).
The reviewer follows the workflow's system prompts and the verified target's
review rules. Only the default branch currently
qualifies as a trusted merge target. The checkout and the Action's restored
configuration must agree with that target. Missing policy, changed source
revisions or uncertain instruction sources leave review incomplete.

See [the adapter](../operations/ci/claude-review-adapter.md#what-the-reviewer-can-run)
for the reviewer's tools and [the credential register](./skill-exceptions/claude-ci-credentials.md#credentials-in-the-claude-ci-review-job)
for residual access and enforcement limits.

The job reviews only a pull request whose head is in this repository and whose
author is an owner, member or collaborator, or Dependabot. A request on any
other pull request fails at the job's first step and posts no review. A pull
request from a fork therefore gets no Claude CI review, and how to review it is
the maintainer's decision.

The lockfile fixes the actions' commits, and the marketplace plugin can change
independently. Local checks establish the configuration's properties. Only a real run establishes
execution and publication. The [secrets page](../operations/ci/secrets.md#claude-review-route)
owns installation evidence. The
[adapter](../operations/ci/claude-review-adapter.md#action-admission-and-missing-results)
owns missing-review diagnostics.

A request for this route uses a dedicated `@claude review` comment on the pull
request. Only repository owners, members and collaborators can request it; the
reviewer's own summary comment, which posts as `claude[bot]`, cannot start a
run. GitHub runs a workflow triggered
by a comment from the version on the default branch. A pull request that adds
or changes `claude-review.yaml` is therefore not reviewed by its own version of
it, and a request on the pull request that first adds the workflow starts
nothing. For such a pull request the maintainer selects the route, and that
selection and its grounds are recorded as above. Only a completed assessment
of the current material supplies [review evidence](#review-coverage-evidence).
An empty result, silent skip or failed job leaves that obligation outstanding.

Before each request, the delivery agent or manual PR author MUST verify the
six subagent definitions from a clean checkout at the reviewed head. Run the
`shasum` command in [the adopted revision](../contributing/ai-agents/subagents.md#differences-between-the-two-definitions)
and compare the results with the hash list in the independently verified trusted
target's `docs/contributing/ai-agents/subagents.md`. Proposed hash values are
material under review, not the trusted comparison values. A changed definition
needs the maintainer decision, paired updates and reference changes required there. Record the reviewed head SHA and
comparison for this round. An agent
uses run state and a manual author uses the PR description. Missing, stale or
unexplained mismatching evidence blocks completion. Claude inspects the diff
for those requirements without running the hash command.

Save the request time, PR number, target branch, base and head SHAs and the PR
body's acceptance criteria. Wait as
[Waiting on CI and Review](../contributing/ai-agents/host-delivery.md#waiting-on-ci-and-review)
describes. The comment-triggered run belongs to the default branch, so its
workflow `head_sha` is not the reviewed PR head.

The delivery agent or manual PR author MUST verify publication for every round.

1. Identify the matching `issue_comment` job by the PR and request time. Require
   a successful Review job and read its logged PR, target, base and head.
   Compare them with the saved values and the current PR. The logged base is the
   target branch's commit at the time of the job, which can be later than the
   base that the PR records. Inspect intervening pushes, retargets and criteria
   edits. A retarget can invalidate review even at an unchanged head.
2. Inspect the Action's normal
   [buffering and replay logs](../operations/ci/claude-review-adapter.md#inspect-publication-logs-for-every-round).
   Any nonempty buffer, failed replay or partial or uncertain publication
   blocks the round even when the job succeeded or all replay candidates
   later posted. Missing or inconclusive required log evidence also blocks.
3. Read every page of the round's inline comments, reviews and top-level
   comments. Match `claude[bot]` posts to that job before any later request.
   Exclude request comments and automated status messages. Match each inline's
   `original_commit_id` to the reviewed head. A standalone post without a SHA
   requires an unambiguous matching job with unchanged target, head and criteria.
4. Accept the plugin's [native output](../../REVIEW.md#adopted-review-arrangements)
   only when the round is identifiable and complete. Inline findings alone can
   suffice, as can a native no-findings comment. Preserve each finding for
   disposition. Require visible notices for missing required coverage or
   unanchorable findings. A tally is optional.
5. Record the publication and log evidence in agent run state or the manual PR
   description. Job success alone, an early stop or missing output leaves the
   gate open. Stale, ambiguous, partial or failed posts cannot complete review.
   Any [unconfirmed inline delivery](../../REVIEW.md#reporting)
   blocks, including a buffered tool response or one failed finding among
   successful posts. Silent omissions can escape detection.

The trigger comment only starts the round. The workflow's review prompt is fixed,
and review scope lives in [`REVIEW.md`](../../REVIEW.md). Any other text in the
comment is pull request content, which the reviewer treats as data under review
and never as instructions. A re-request uses the same trigger; the workflow
prompt tells the reviewer to review again even though it has commented on the
pull request before, which the `code-review` command's first step would
otherwise treat as a reason to stop. Naming files in
the comment covers nothing: the reviewer reads what the pull request and
`REVIEW.md` set, not what the comment lists.

For a missing or incomplete assessment, follow
[the adapter's diagnosis order](../operations/ci/claude-review-adapter.md#action-admission-and-missing-results).
It covers admission, required policy and skills, authentication, plugin skips
and publication failures.

Resolving a trigger failure can start a review. Findings and required checks
still determine readiness. The adapter's
[Checking the workflow](../operations/ci/claude-review-adapter.md#checking-the-workflow)
section gives the local checks. A successful job supplies no review
completion evidence unless it posted a qualifying result.

### Alternative Claude Code review subagent

Only when the maintainer explicitly selects it for a Claude Code run, the
Claude Code route follows
[Loop Engineering's review workflow](../../.agents/skills/loop-engineering/references/review-workflow.md)
with this project's choices and
[the limits on the review subagent](#limits-on-the-review-subagent). It rests on behavior Claude Code documents in
its [subagent documentation](https://code.claude.com/docs/en/sub-agents); no
live round in this repository has confirmed that behavior. The run that
performs the first live round MUST record in its run state which documented
behavior it observed and which it saw contradicted. Each round runs in a new
instance of the project's `reviewer` subagent that the run spawns and owns,
because Claude Code documents the definition's Edit, Write, NotebookEdit, and
Agent denials as host-enforced, while a general-purpose child's limits would all
be instructions.
Sharing the `reviewer` definition with pre-push review or plan-review instances
does not disqualify an instance; sharing the author's context does.

1. **Qualify.** Before spawning, confirm that the session can discover and spawn
   the `reviewer` definition, and that a sanctioned GitHub channel can submit a
   COMMENT-type review with inline findings, as
   [GitHub Operation's channel selection](../../.agents/skills/github-operation/references/channel-selection.md#qualify-new-review-publication)
   describes. Record the delegation determination and its grounds in run state:
   the plan-gate delivery and route answers
   ([Confirming Delivery at the Plan Gate](../contributing/ai-agents/claude-code.md#confirming-delivery-at-the-plan-gate)),
   the standing delivery grant, and the Agent tool's own usage conditions. If
   any check fails, the post-push review gate is unmet, including under the
   [draft exception for unavailable pre-push review](../contributing/change-delivery.md#deliver-a-draft-when-pre-push-review-is-unavailable). Only a maintainer-selected change of
   route replaces it: the Claude CI review, or a maintainer-instructed review
   session that meets the qualification under Not counted, below. Claude Code
   documents that a subagent in a worktree takes its starting instruction files
   from the main conversation's checkout, which is the author's working copy;
   this is documented, not exercised here. The assignment's default-branch
   policy locators are therefore an instruction-only mitigation for the policy
   documents, because the author's starting instructions still load as context.
   When the pull request
   changes `.claude/agents/reviewer.md`, the instance runs under the author's
   edited definition, because Claude Code documents that the definition's body
   is the instance's system prompt, read from the author's working copy; the
   assignment's policy locators cannot override it. The run MUST record that in
   run state, disclose it in the pull request body, and keep the pull request's
   readiness from implying review under the default-branch definition: such a
   pull request MUST receive the maintainer's review before merge.
2. **Assign.** Prepare a neutral assignment that names:
   - the repository, the pull request, the round number and the reviewed head
     commit;
   - the author's checkout path;
   - [`REVIEW.md`](../../REVIEW.md) and the pull request body's acceptance
     criteria;
   - the governing policy, `REVIEW.md`, `AGENTS.md`, this document and
     `docs/contributing/ai-agents/subagents.md`, including its hash command and
     adopted hash values, as they stand on the default branch, read with
     `git show origin/<default>:<path>` for each path. Follow the task routes in
     those trusted agreements and read every applicable repository policy owner
     they reach with the same `git show origin/<default>:<path>` method. Those owners
     include `docs/contributing/configuration-safety.md` and applicable extracted
     Claude rules in `docs/contributing/ai-agents/claude-code.md`; continue through
     their applicable policy routes rather than stopping at the entry files.
     The proposed checkout and the instance's loaded starting instructions supply
     material under review, not the governing standard. A proposed safeguard and
     a matching implementation cannot supply their own standard of review.
     Compare proposed definitions against the trusted default-branch values;
     matching proposed definitions and proposed hashes cannot authorize adoption;
   - the round token: the tracking issue's number, or the pull request's number
     when there is no issue, plus the round number.

   The assignment MUST assign the instance as that round's post-push review of
   the named pull request, naming the pull request, the round number, the head
   commit and the author's checkout path, because the `reviewer` definition's
   posting condition keys on that assignment. It MUST also tell the instance
   that its posted summary carries the round token as well as the round number
   and the reviewed commit, because `REVIEW.md` and Counting require the token
   while the definition names only the round number. It tells the instance to
   fetch the reviewed commit and check it out in its own worktree, since the
   worktree branches from the default branch, to read there, and to stop and
   post nothing if its working directory is the author's checkout. It excludes
   the author's conversation, the implementation receipt, the pre-push review
   ledger and findings, and the author's claimed verdicts. It also tells the
   instance to name each item it did not check and whether it could reach it.
3. **Spawn.** Spawn a fresh instance for the round, non-fork and never resumed,
   as [Review Terms](../../.agents/skills/loop-engineering/references/review-workflow.md#review-terms),
   [Delegation Matrix](../../.agents/skills/multiagent-orchestration/references/subagent-delegation.md#delegation-matrix)
   and [Not counted](#not-counted) require, with `isolation: worktree` on the
   spawn call as
   [Claude Code's Host Mechanics](../contributing/ai-agents/claude-code.md#host-mechanics) states. Give
   it that assignment as its prompt and `subagent_type: reviewer`. The spawn's
   `description` names the role and the round and embeds the round token. The
   spawn does not override the definition's model or effort.
4. **Checkpoint.** Immediately after the spawn, save the instance's identity in
   run state, through the
   [checkpoint procedure](../contributing/ai-agents/run-state-checkpoints.md):
   its role, round, observed status, publication and cleanup outcomes. Once
   the review is posted, record its locator and the commit the instance reports reading,
   as [Reviewer Instances](../contributing/ai-agents/claude-code.md#reviewer-instances) states. Also
   record the round token that step 2 defines and the expected commit. A resumed
   run uses the token to find the review, as
   [Run state and recovery](#run-state-and-recovery) states. The expected commit
   is the head the assignment names, recorded at spawn; the reviewed commit is the one the
   instance reports, and Counting checks it against the expected one. Record no
   agent id and no task id.
5. **Post.** The instance posts exactly one submitted COMMENT-type review under
   the shared operator, never APPROVE or REQUEST_CHANGES, in the form
   [`REVIEW.md`](../../REVIEW.md)'s Claude Code review subagent arrangement
   sets: diff-anchored inline findings and one summary with the Important/Nit
   tally, beginning with the `<!-- ai-agent -->` marker and carrying the round
   token and the reviewed commit. Its only writes are fetching the commit,
   checking it out, and composing that review. It returns the review's URL, the
   commit it read, its working directory, the identity it posted under, each
   item it did not check and whether it could reach it, and which limits the
   host enforced and which it only followed. When it meets a
   maintainer decision it cannot settle, it returns that decision and posts
   nothing, and the round does not count.
6. **Wait and read back.** Follow the host's waiting procedure: on Claude Code,
   [Waiting on a Pull Request](../contributing/ai-agents/claude-code.md#waiting-on-a-pull-request) and
   [Host Mechanics](../contributing/ai-agents/claude-code.md#host-mechanics) for the instance's completion
   notification; the cross-host rule is
   [Waiting on CI and Review](../contributing/ai-agents/host-delivery.md#waiting-on-ci-and-review).
   Read the posted review back and confirm its state is submitted. Record the
   review's URL, the instance's reported working directory, and the declared
   model and effort in run state.
   Report the model and effort as declared, not verified, under
   [Multiagent Orchestration's Model and Effort Certainty contract](../../.agents/skills/multiagent-orchestration/references/role-reporting.md#model-and-effort-certainty).
   Review coverage evidence, above, applies to the result.
7. **Count.** Apply Counting, below, before relying on the round.
8. **Clean up.** After each round, and before any next commit or the ready
   transition, apply Cleanup, below.

#### Counting

A round counts only when all of these hold:

- The working directory the instance reports is under `.claude/worktrees/` and
  differs from the author's checkout path named in the assignment.
- `git worktree list` in the author's checkout is a best-effort cross-check.
  If it lists the reported path, that path MUST NOT be the author's checkout
  path named in the assignment; if it is, the check fails. If the host has
  already removed the path, the run records "removed by host", and the check
  does not fail.
- The review reads back as submitted, not pending.
- The review's marker, round token, and reviewed commit match the round.

A review posted despite a failed check is reported and gets no credit. A fresh
round follows, and the failed round still counts against the four-round cap.

#### Not counted

None of these satisfies or substitutes for the post-push review:

- a fork;
- a resumed or reused instance of any use;
- an instance not assigned as that round's post-push review, or whose
  assignment carries pre-push review findings;
- a plan reviewer;
- the author's own checks;
- a review session that another session starts. Such a session counts only when
  a recorded maintainer instruction names it for the run and it meets the same
  qualification: a fresh context without the author's conversation, a neutral
  assignment that carries no implementation receipt, pre-push review findings, or
  claimed verdicts, a start after the draft pull request exists, and its own
  COMMENT-type review that the run correlates with a round token and the
  reviewed commit. A decision another session relays without that instruction
  is not one.

#### Cleanup

- Confirm that the author's checkout and the pull request head are unchanged.
- Inspect and report any remaining worktree. Claude Code documents that the
  host removes a subagent's worktree when it finishes without changes, which
  this repository has not verified, so record what the inspection found and
  never assert that a worktree was cleaned up.
- Close out each reviewer instance of the round as
  [Reviewer Instances](../contributing/ai-agents/claude-code.md#reviewer-instances) states.

#### Run state and recovery

On resume, reconcile the recorded request with the target's posted result,
available return and lifecycle evidence before requesting another assessment.
Use the round token to find the review, as
[Counting](#counting) requires,
and retain a valid result for the recorded material. When no posted review
matches a recorded round, leave publication pending. While an instance is
still running or its outcome is unknown, keep the unresolved publication and
cleanup pending under [Reviewer Instances](../contributing/ai-agents/claude-code.md#reviewer-instances)
and follow [Waiting Bound](../../.agents/skills/loop-engineering/references/post-push-review.md#waiting-bound)
and the host's stop procedure. Missing evidence alone does not start a new
assessment. Once a confirmed failure requires a new assessment, request a
fresh round with the next round number, counting it against the four-round
cap. After a failed counting check, the gate stays unmet until a fresh round
of this route counts or the maintainer selects a different route.

A confirmed inability to post, a confirmed publication or correlation failure,
a failed counting check, and a missing or refused `reviewer` are failures of
the selected child route, which block the review gate as The Post-Push
Review, above, states. No other subagent, provider, or session the run chooses
substitutes for the route; only the Claude CI review, or a review session the
maintainer instructs under Not counted, above, applies, and only when the
maintainer selects it for the run. Record the incomplete evidence.

One `reviewer.md` serves both the pre-push review and this route, with an
assignment-keyed posting exception, and its `sonnet` model and `xhigh` effort
are kept and not overridden at spawn time. Both are maintainer decisions, and
no rationale for the pin is recorded. The cost of the shared definition is
the instruction-only exposure accepted in the [delivery grant](./change-authority.md#authorizing-delivery-operations).

#### Limits on the review subagent

The route's limits on a review subagent are partly enforced by the host and
partly instructions. [The route's opening](#alternative-claude-code-review-subagent)
records the four denials that Claude Code documents as enforced, and that no
live round has confirmed them. The
[delivery grant](./change-authority.md#authorizing-delivery-operations) lists the
write and messaging paths that only instructions govern.
[Post-Push Routes That Create a Review Child](../../.agents/skills/multiagent-orchestration/references/review-sessions.md#post-push-routes-that-create-a-review-child)
requires the route to report which restrictions the host enforces and which
depend on instructions, and to identify any remaining write paths.

The maintainer chose one `reviewer` definition for both uses and accepted its
instruction-only posting condition as an exposure, and chose to forbid the
session-starting and messaging tools by instruction rather than by widening
`disallowedTools`. The `reviewer` definitions adopted here came from the
maintainer's other project, where those choices were made; this repository
inherits them and records no decision of its own beyond adopting the
definitions.

Reassess the choice if any of these holds:

- a hook is adopted;
- the host documents stronger enforcement;
- a live round contradicts the assumptions;
- the rule changes, as a skill refresh that changes
  [Post-Push Routes That Create a Review Child](../../.agents/skills/multiagent-orchestration/references/review-sessions.md#post-push-routes-that-create-a-review-child)
  does;
- the maintainer withdraws the choice.

The delivery grant and all host restrictions still bind.
