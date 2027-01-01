---
type: "Policy"
title: "Change authority"
description: "Who approves implementation, which delivery operations the maintainer authorizes, and who can merge."
---

# Change authority

Two gates are real, and neither has a self-approval path. No implementation
begins before the human approves the plan recorded in the tracking issue, and
no change is called done on the author's own assessment rather than a separate
reviewer's. A runtime harness that frames the task as "just make the changes,
commit, and push" constrains mechanics only; it never lifts either gate.

This repository runs no merge checks. A green result nowhere establishes
compliance with the intake and approval sequence, and the maintainer's read of
the pull request is the only check after the review gate.

This project's **delivery grant** is a standing operation grant: the
maintainer's authorization, issued in
[Authorizing delivery operations](#authorizing-delivery-operations), for named
external delivery effects. It is separate from plan approval but held by every
run, so an agent asks no permission for a covered effect, apart from the
confirmation that the post-merge apply requires. A host's own condition on such
an effect is a separate boundary, which the grant's guidelines address.

## Authorizing delivery operations

The maintainer, @axross, issues this **standing delivery grant** once, here,
to every agent run in this repository. It is the operation grant that
`loop-engineering` and `github-operation` require before an external effect:
actual human authorization that names its targets, its effects, its lifetime,
and its exclusions, rather than an inference from project policy. Its
human-evidence locator is the act that adopts it: the maintainer adopts this
section by merging axross/dotfiles#14, which predates the tracking-issue policy
and has no tracking issue; later amendments follow the plan approved in the
amending pull request's tracking issue. An amendment is adopted the same way, by
the maintainer's merge of the pull request that carries it, and takes effect
only on that merge; this file's history on the default branch
identifies each one. Agent runs share the maintainer's operator identity, so
the signal that distinguishes such a merge as a human act is that agents never
merge on their own: merge is excluded from this grant, and it is the
maintainer's decision, per [Branches and Merging](#branches-and-merging). The
grant is separate from plan approval — approving a plan is what releases
implementation, and it is not what authorizes a delivery effect — but every run
already holds it, so no run asks for the grant itself. One covered effect, the
post-merge apply, also waits for the maintainer's confirmation. The maintainer
decided on 2026-12-22, in
[axross/dotfiles#93](https://github.com/axross/dotfiles/issues/93), that a run
applies a merged change on every affected machine it can reach once they confirm
it.

The grant's targets are:

- this repository
- the run's working branch named under
  [Branches and Merging](#branches-and-merging) — for recovery, the existing
  pull request's head branch when it follows that naming rule, for pushes only
- the run's tracking issue and per-slice execution issues explicitly linked
  to it for the approved plan's slices, if any; review-only recovery can have
  none, while fixes require a linked issue and an approved plan
- the affected machine's [application issues and their source issues](../contributing/post-merge-application.md#track-deferred-application),
  including closed records and records from earlier runs, only for the
  specified transfer and recovery operations
- the existing GitHub Project items of those tracking, execution and application issues, for
  their status only
- the run's draft pull request against the default branch — for recovery, the
  existing pull request
- the review provider the post-push review mapping selects, as
  [the post-push review](./post-push-review.md#the-post-push-review) states:
  the Claude CI review by default, or the route the maintainer explicitly
  selected for the run
- for a Claude Code run on an explicitly selected subagent route, the
  `reviewer` subagent instances this run spawns for that pull request, one per
  round, identified individually in run state
- the chezmoi-managed checkout of this repository and the home directory of
  each affected machine among `axmb`, `pbmb` and `axpc`, for the read-only check
  below and, on the machines the maintainer confirms, for the post-merge apply.
  A machine other than the run's own is reached through a named Rex session on
  it

Its covered effects performed without asking are:

- creation of the tracking issue, publication and revision of the plan in its
  body, and status comments and labels on it
- setting the Issue Type of the run's tracking, execution and application issues, setting,
  changing and clearing on them any issue field defined for this repository, and
  moving the Project status of their existing Project items, all through `gh`,
  as the deployed [GitHub issues guide](../../config/dot_agents/docs/github-issues.md.tmpl)
  sets out
- closing the run's tracking issue and its linked execution issues for the
  approved slices as completed once the [tracking issue completion conditions](../contributing/change-delivery.md#tracking-issue-completion) are satisfied, preserving canonical plan content and assignees; for a
  pull request that affects a machine, which links its issue with `Part of #N`
  and carries no closing keyword, that requires application or a verified
  transfer per affected machine and part. An umbrella issue is included only when its
  entire scope is complete, and a human instruction to keep an issue open
  excludes that closure
- creating a machine's application issue for eligible deferred work, assigning
  the authenticated operator on creation and verifying assignment. Append
  transfer, recovery and verification comments to the application issue and
  corresponding source records, including settings write starts, outcomes,
  final results and corrections to links on closed sources. Read back each
  effect. Under [deferred application](../contributing/post-merge-application.md#track-deferred-application),
  close a confirmed redundant application issue as duplicate after consolidation,
  or reopen a prematurely closed application issue with outstanding work when
  no open destination exists. Close a completed application issue only under
  [its verification conditions](../contributing/post-merge-application.md#resume-deferred-application).
  Preserve issue bodies, unrelated work and all maintainer holds. This grant
  excludes reopening source issues and grants no machine access or apply
  confirmation through a transfer
- append-only pushes of the working branch, including review fixes, except that
  a [plan-gate delivery answer](../contributing/ai-agents/claude-code.md#confirming-delivery-at-the-plan-gate)
  of "neither" withholds this effect for that run: the branch stays local, and
  pushing it is the human's own act
- creation of the draft pull request for new delivery
- addition of the authenticated operator as an assignee on the run's newly
  created tracking issue and draft pull request, and read-back of their
  assignees; this covers additions that preserve existing assignees, not
  removal, assignment of other people, or changes to unrelated existing targets
- conversion of a previously ready pull request back to draft for new changes
- maintenance of that pull request's description throughout the review loop,
  including approach changes
- replies to and resolution of that pull request's review threads when
  addressing findings
- review requests on that pull request through the selected provider, one per
  round, including fresh reviews after fixes, up to the four-round cap, with the
  consequences listed below
- for a Claude Code run on the explicitly selected subagent route, spawning
  one new `reviewer` subagent instance for each selected post-push review round
  in its own worktree, that instance's reading of the pull request and required
  repository/policy material, and its one COMMENT-type review publication on
  that pull request, including inline findings
- for a Claude Code run on that route, stopping a still-running `reviewer`
  instance with `TaskStop`, as [Reviewer Instances](../contributing/ai-agents/claude-code.md#reviewer-instances)
  defines (see also
  [Project-Specific Mechanics](../contributing/ai-agents/claude-code.md#project-specific-mechanics) for
  the tool's first use in a session); a `TaskStop` the grant covers is not
  closure
- only after the maintainer reports that the pull request is integrated, and
  only for the affected machines among `axmb`, `pbmb` and `axpc`: checking which
  of them are reachable, and opening a named Rex session on such a machine to
  read its machine name and its checkout's branch, status and commit, then
  closing that session. The check fetches, pulls, backs up and changes nothing
  there

One covered effect needs the maintainer's confirmation for a named commit and
named machines: applying the merged change. The confirmation is their answer to
the run's question, or an instruction to apply that they give after the merge, as
[Confirm before applying](../contributing/post-merge-application.md#confirm-before-applying)
sets out. Plan approval and a plan-gate delivery answer are not that
confirmation. The effect covers, on each confirmed machine:

- fast-forwarding the chezmoi-managed checkout to the confirmed commit and no
  further, from a clean `main` tracking `origin/main`. A session in that checkout
  may first switch away from its own working branch when the tree is clean. A
  session in a linked worktree of it, or a run on another machine, never switches
  a branch
- applying the merged change to the real home directory, including running
  `chezmoi init` to regenerate the chezmoi configuration when the merged change
  modified `config/.chezmoi.toml.tmpl` and added no new prompt to it, by
  following
  [Apply a merged change to each machine](../contributing/post-merge-application.md#apply-a-merged-change-to-each-machine)
- backing up `~/.claude/settings.json` and `~/.codex/config.toml` into private
  directories under that home when a confirmed application can write them,
  together with temporary private input, expected-output and access-metadata
  copies used by that procedure. This grant covers only those two files and takes
  effect on adoption of this amendment. Restoration and deletion of recovery
  copies stay with the maintainer. Applying the Codex file when it differs on
  its own, without a change from the merge, still needs the maintainer's yes
  for that file

On each machine the run MUST stop where that procedure stops and report it to the
maintainer. It stops at least:

- before the switch, when the tree is not clean
- before the update, when the checkout is not then clean on `main` tracking
  `origin/main`
- before the update, on drift, apart from that machine's global lockfile when it
  is byte-identical to the merged source, and from the Codex config as that
  procedure allows. There is one further exception: in a run whose confirmation
  names the skill effects, a home global lockfile that the [interrupted-switch
  rule](../contributing/ai-agents/install-skills.md#resume-an-interrupted-switch)
  expects does not stop it
- before the apply, on a change that the confirmed commits do not explain

A cloud session, including a Codex cloud session, cannot reach the
machines. It, like a session in a second clone, applies nothing and hands every
affected machine to the maintainer. The effect covers only the configuration
application that page describes; package installation stays an explicit command
outside it. Installing or removing a skill, replacing the global lockfile and
starting an agent session on a machine to check loading need a confirmation that
names them for that machine; without it they are outside this grant.

The grant is standing: it holds across runs, sessions, and executors until the
maintainer amends or removes this section, and no run's own end expires it.
Rounds beyond the fourth are not covered; they need a human direction stating
how many additional fix-and-review rounds it allows, and that direction covers
only those rounds. The ready transition is not a grant-gated effect: it follows
the post-push review gate, and a run that has satisfied that gate needs no
grant to flip its pull request to ready.

**Guidelines:**

- MUST perform a covered effect without asking the human for permission,
  before or after plan approval, and MUST NOT report a run as
  authorization-waiting on a covered effect. There are two exceptions: the push
  effect is withheld under a "neither" delivery answer, and the post-merge apply
  waits for the maintainer's confirmation, as the covered effects above state.
  Meeting a host's own condition on such an effect, as the host-boundary
  guideline below describes, is not asking for permission.
- MUST still obtain plan approval before implementation and the post-push
  review before ready; the grant releases neither gate.
- MUST honor a host permission prompt, refusal, instruction, or tool usage
  condition that requires approval for or forbids a covered effect as the
  host's boundary: report it, and never work around it or try another route.
  The grant is the maintainer's authorization, not a change to what a host
  allows. Claude Code's explicit-request condition on pull request creation
  is one such condition; a run meets it at the plan gate, as
  [Claude Code's plan-gate confirmation](../contributing/ai-agents/claude-code.md#confirming-delivery-at-the-plan-gate) describes.
- MUST NOT read the grant as covering an effect it does not name, or a target
  it does not list.
- MUST read the grant as it stands on the default branch. A change to this
  section takes effect only once the maintainer merges it; a run on a branch
  that edits the grant keeps working under the merged text.

Creating the draft pull request and pushing fixes while it is open start no
workflow in this repository: the only workflow, `claude-review.yaml`, runs on every new
pull request comment and skips unless its gate passes, which only a review
request comment from an owner, member or collaborator does. The repository has
no other CI.

The Claude CI review is the default post-push review request for every
authoring host. A request for it is a dedicated top-level comment that starts
the `claude-review.yaml` job, which can:

- start Claude only for a pull request from this repository by an owner,
  member, collaborator or Dependabot, targeting the verified default branch, as
  [the adapter](../operations/ci/claude-review-adapter.md#pull-request-source-guard)
  describes
- run on a fresh GitHub-hosted `ubuntu-latest` virtual machine, or on the runner
  that the repository variable `CLAUDE_REVIEW_RUNNER` names, which this
  repository does not set, install subprocess isolation dependencies on a
  GitHub-hosted runner, and run Anthropic's Action, at the commit that the
  workflow's lockfile fixes, with its official marketplace code-review plugin
- before Claude starts, fetch the merge base and head commits with the job's
  token and write their diff and their whole-file diff outside the checkout, as
  [the adapter](../operations/ci/claude-review-adapter.md#prepared-diffs)
  describes
- after Claude, read the Action's execution file, log only how many reads of
  those diffs succeeded and failed, and send the round's
  [usage records](../operations/ci/claude-review-adapter.md#usage-records),
  without content of the round, to the destination that the repository's
  variable and secret name, passing that secret to that one step
- let Claude inspect both diffs and necessary context with
  `Read`, `Grep`, `Glob`, `gh pr view` and `gh pr diff`. The only permitted
  writes are advisory output through `gh pr comment` with a literal body and
  inline findings through the inline comment tool on the requested pull request
- let Claude use read-only subagents in the round, as
  [the adapter](../operations/ci/claude-review-adapter.md#subagents-and-models)
  describes. They are read-only by instruction: they hold the main session's
  tools, and only their prompt keeps them from posting
- pass the repository secret `CLAUDE_CODE_OAUTH_TOKEN` to the Anthropic action
- let the action request a GitHub OpenID Connect identity token through the
  job's `id-token: write` permission, and exchange it for the Claude GitHub App
  token, which the review step requests with `contents: read`,
  `pull_requests: write` and `issues: write`
- give the job's own token these permissions:
  - `contents: read`
  - `pull-requests: read`
  - `id-token: write`
- expose credentials and wider App access despite the command restrictions
  and subprocess isolation. The [credential exception](./skill-exceptions/claude-ci-credentials.md#credentials-in-the-claude-ci-review-job)
  records this risk. The grant excludes all other writes, including edits
  to code, pull request creation and comments on other targets
- incur charges through the Anthropic action

The selected Claude Code review subagent, when the maintainer explicitly
selects that alternative, may:

- incur usage and charges within the operator's existing account and model
  settings, without changing payment policy, providers or configuration
- read the pull request and required surrounding repository and policy material
- hold the authoring session's GitHub write access and every tool its
  definition does not deny, so the limits listed below bind only as far as the
  assignment and the definition instruct
- work in a separate worktree of this repository, which the run confirms is
  distinct from the author's checkout before the round counts, and which can
  remain on disk afterwards; the run inspects and reports whether it does
- raise permission prompts in the authoring session, where an answer that lasts
  for the session also applies to the authoring conversation, as Claude Code's
  [subagent documentation](https://code.claude.com/docs/en/sub-agents) states,
  and where a "don't ask again" answer for a Bash command, a web fetch domain,
  or web search is saved to the main checkout's `.claude/settings.local.json`,
  as its [permissions documentation](https://code.claude.com/docs/en/permissions)
  states
- publish a COMMENT-type review and inline findings directly to that pull
  request under the connected operator, with ordinary GitHub notifications

The Claude Code `reviewer` definition (`.claude/agents/reviewer.md`) declares one
set of limits on a review subagent: it denies the Edit, Write, NotebookEdit, and
Agent tools. Claude Code documents enforcing that denial; no live round in this
repository has confirmed it. Every other limit below is instruction-only in that
definition, whether the instance is a pre-push review reader or a round's
post-push review. Both hosts follow the same conditional posting limits.
Codex requests a read-only sandbox. Check its effective restrictions before
relying on that request. The [host differences](../contributing/ai-agents/subagents.md#differences-between-the-two-definitions)
govern which local operations remain available. Apply these restrictions:

- no local write or commit. Only a Claude Code post-push reviewer may fetch
  and check out the assigned commit in its own separate worktree;
- no push and no merge;
- no approve or request-changes verdict;
- no GitHub write other than those that compose the round's one review;
- no posting without an explicit, authorized assignment under
  [Direct review authority](#direct-review-authority);
- no starting or messaging of other actors through MCP session tools or
  `SendMessage`; returning its result to its caller is not covered by this
  limit;
- no other write through a tool the subagent keeps, such as a non-GitHub MCP
  tool, or `Artifact`.

The posting limit is instruction-only because one definition serves both uses:
every `reviewer` instance carries the conditional posting permission in its
prose, and the host does not enforce that the condition holds. The maintainer
chose one definition and accepted that exposure, and the post-push review policy's
[limits on the review subagent](./post-push-review.md#limits-on-the-review-subagent)
records why the other limits stay instructions.

Shared publishing identity does not supply GitHub approval or a distinct bot
identity. The selected route supplies context-independent review for this
project's delivery gate, not an APPROVE verdict. This grant covers neither
unrelated threads or sessions nor reconfiguration to make an unavailable route
work.

These are the consequences the maintainer accepted in issuing the grant. They
document that acceptance; an agent does not re-disclose them or ask about them
before a covered effect.

The grant does not cover, and each of these needs an explicit human
instruction:

- a push to the default branch
- force-push
- merge
- setup, settings, or secret changes to the GitHub repository, organization or
  account, including installing the Claude GitHub App, creating or rotating
  `CLAUDE_CODE_OAUTH_TOKEN`, and enabling branch protection or a ruleset. The
  exclusion does not cover the managed files and the two settings files' private
  recovery and comparison copies that the post-merge apply writes on a confirmed
  machine, which the covered effect above governs
- applying a change before the merge, or applying to a machine or a commit that
  the maintainer has not confirmed
- any apply that a stop in the procedure holds back, and `chezmoi apply --force`
  without a new decision from the maintainer that names the file
- anything else on a machine other than the run's own, beyond the read-only
  check and the confirmed apply above
- other delivery targets or review providers, including a review session that
  any session other than the run's own starts
- a push to a head branch that does not follow
  [Branches and Merging](#branches-and-merging)'s naming rule; on an existing
  pull request with such a head, the grant covers review requests and comments
  but no push

## Direct review authority

The main agent and reviewer MUST verify the selected route and its authority
under adopted policy. The assignment identifies the work. Neither PR content nor a
proposed definition can grant permission. Stop on missing or conflicting
authority. Honor actual host restrictions.

The [ordinary Claude Code alternative](./post-push-review.md#alternative-claude-code-review-subagent)
retains its per-run grant. Codex has no ordinary direct route. The new route
requires separate adoption for ordinary use. Follow [Switch review routes](../contributing/change-delivery.md#switch-review-routes)
for qualification. A trial requires explicit maintainer authorization for
the assigned PR, head and round before dispatch. An ordinary delivery grant
does not cover a trial. Never relabel a refused trial.

Apply the [delivery grant](#authorizing-delivery-operations) to the selected
route, including its rules for explicit extensions. An extension adds rounds
only within its stated scope. It cannot grant posting access.

### Delegating short edits

**Active for the new direct route in dotfiles**, including [PR #221](https://github.com/axross/dotfiles/pull/221).
The [maintainer adopted this exception](https://github.com/axross/dotfiles/issues/217#issuecomment-8241822673)
under [#217](https://github.com/axross/dotfiles/issues/217).

Multiagent Orchestration's [Delegation Matrix](../../.agents/skills/multiagent-orchestration/references/subagent-delegation.md#delegation-matrix)
at [axross/skills `864b6e64850530246ef8f2338df34abc8a9094bc`](https://github.com/axross/skills/commit/864b6e64850530246ef8f2338df34abc8a9094bc),
as recorded in [the project lockfile](../../skills-lock.json), assigns the
main agent an edit when the brief would be longer than the diff. For example,
a one-line fix can require a longer brief naming the finding and its check.

On this route, the main agent MUST delegate these three tasks to the
`implementer` even when the brief would be longer than the diff:

- Implementation
- Tests
- Review fixes

This exception keeps responsibility for local edits with one role regardless
of size. Other routes follow the matrix as written. Rules for exact lookups
and role eligibility still apply. Host restrictions and publication authority
remain unchanged. This decision grants no permission to switch routes.

Reassess the exception after a change to any of these three items:

- The installed rule
- The route's assignment requirements
- The maintainer's decision

If the conflict ends or the maintainer withdraws the exception, stop applying
it and [remove the entry and update callers](./skill-exceptions/register-policy.md#reassess-and-remove).

## Branches and Merging

Branch names identify the source of the change rather than the agent host.
Work MUST use one of these forms:

- `issue-<issue number>-<short description>` when a source or execution-plan
  issue exists, including a tracking issue used by Loop Engineering. Use that
  issue's number, not the pull request's number.
- `noissue-<short description>` when no source issue exists, for an unplanned
  change without an issue-backed plan.

The short description summarizes the change, for example
`issue-123-fix-share-link` or `noissue-fix-readme-typo`. The `noissue-` form
does not exempt a change from applicable tracking, plan-approval, or review
requirements; agent changes still follow [The Change Loop](../contributing/change-delivery.md#the-change-loop).

Compliance follows the current issue state, not the issue state at branch
creation. If a source or execution-plan issue is created later for a
`noissue-` change, work MUST use `issue-<issue number>-<short description>`
from that point, including when recovery creates a tracking issue.

The maintainer reads the pull request and decides whether to merge. A
completed post-push review run is not a blanket condition on that decision.
A PR changing either reviewer definition requires the maintainer’s review
before merge. An agent still needs the required verification
and post-push review before marking its change Ready, as specified by
[change delivery](../contributing/change-delivery.md#after-approval-delivery-without-another-prompt).

Pushing to the default branch is forbidden, and merging is the maintainer's
decision rather than the session's — a run that has flipped its pull request
to ready is finished, whether or not the merge has happened, until the
maintainer reports integration and post-merge application starts.
An existing pull request whose head does not follow this naming rule can still
receive post-push review, but an agent MUST NOT push fixes to that head.
Recovery stops before the first such push and asks the maintainer to choose a
compliant delivery target; it does not silently replace the pull request or
exempt the branch from this rule. An agent MUST NOT rename the branch
automatically.

Merge mechanics, as of the ruleset read back on 2026-12-11 (see
[Secrets](../operations/ci/secrets.md#protection-of-the-default-branch)): the
ruleset on the default branch requires one approving review. Neither Claude CI
nor agent runs supply an approval under the
[review arrangements](../../REVIEW.md#adopted-review-arrangements). The
maintainer cannot approve their own pull request, so a merge goes through the
maintainer's admin bypass or another collaborator's approval. Agents still never
push to the default branch and never merge.
