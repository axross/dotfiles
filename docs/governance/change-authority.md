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
run, so an agent never asks permission for a covered effect. A host's own
condition on such an effect is a separate boundary, which the grant's
guidelines address.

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
already holds it, so no run asks for it.

The grant's targets are:

- this repository
- the run's working branch named under
  [Branches and Merging](#branches-and-merging) — for recovery, the existing
  pull request's head branch when it follows that naming rule, for pushes only
- the run's tracking issue and per-slice execution issues explicitly linked
  to it for the approved plan's slices, if any; review-only recovery can have
  none, while fixes require a linked issue and an approved plan
- the run's draft pull request against the default branch — for recovery, the
  existing pull request
- the review provider the post-push review mapping selects, as
  [the post-push review](./post-push-review.md#the-post-push-review) states:
  the Claude CI review by default, or the route the maintainer explicitly
  selected for the run
- for a Claude Code run on an explicitly selected subagent route, the
  `reviewer` subagent instances this run spawns for that pull request, one per
  round, identified individually in run state
- the checkout of this repository on the machine the run's own session runs
  on, and that machine's home directory, for the post-merge apply effect below

Its covered effects, each performed without asking, are:

- creation of the tracking issue, publication and revision of the plan in its
  body, and status comments and labels on it
- closing the run's tracking issue and its linked execution issues for the
  approved slices as completed once the [tracking issue completion conditions](../contributing/change-delivery.md#tracking-issue-completion) are satisfied, preserving canonical plan content and assignees; for a
  pull request that affects a machine, which links its issue with `Part of #N`
  and carries no closing keyword, that is after every affected machine is
  recorded `applied and verified`; an umbrella issue is included only when its
  entire scope is complete, and a human instruction to keep an issue open
  excludes that closure
- append-only pushes of the working branch, including review fixes, except that
  a [plan-gate delivery answer](../../CLAUDE.md#confirming-delivery-at-the-plan-gate)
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
  instance with `TaskStop`, as [Reviewer Instances](../../CLAUDE.md#reviewer-instances)
  defines (see also
  [Project-Specific Mechanics](../../CLAUDE.md#project-specific-mechanics) for
  the tool's first use in a session); a `TaskStop` the grant covers is not
  closure
- after the maintainer reports that the pull request is integrated, applying
  the merged change on the machine the run's own session runs on, when that
  session runs in the maintainer's chezmoi checkout on a machine of the
  registry, meaning the session's checkout is the working tree chezmoi reports
  as `chezmoi.workingTree`, not a second clone or a worktree: from a clean
  checkout on `main` tracking `origin/main`, switching from the run's own
  working branch only when the tree is clean, fast-forward
  that checkout and apply the merged change to the real home directory,
  including running `chezmoi init` on that machine to regenerate its chezmoi
  configuration when the merged change modified `config/.chezmoi.toml.tmpl` and
  added no new prompt to it, by
  following
  [Apply a merged change to each machine](../contributing/change-delivery.md#apply-a-merged-change-to-each-machine).
  The run MUST stop before the switch or the apply when the checkout is not
  clean, before the pull when `chezmoi diff` is not empty, apart from this machine's
  global lockfile when it is byte-identical to the merged source, as that page
  allows, and before the apply
  when `chezmoi diff` after the pull shows a change that the merged pull request
  does not explain, and report each to the maintainer. A
  cloud session, including a Codex cloud session, runs on no such machine and
  hands every affected machine to the maintainer. The effect covers only the configuration application that page
  describes; package installation and skill installation stay explicit
  commands outside it. Every other affected machine is `handed to the maintainer`:
  the run lists its commands and does not perform them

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
  authorization-waiting on a covered effect, except that the push effect is
  withheld under a "neither" delivery answer, as the covered effects above
  state. Meeting a host's own condition on such an effect, as the
  host-boundary guideline below describes, is not asking for permission.
- MUST still obtain plan approval before implementation and the post-push
  review before ready; the grant releases neither gate.
- MUST honor a host permission prompt, refusal, instruction, or tool usage
  condition that requires approval for or forbids a covered effect as the
  host's boundary: report it, and never work around it or try another route.
  The grant is the maintainer's authorization, not a change to what a host
  allows. Claude Code's explicit-request condition on pull request creation
  is one such condition; a run meets it at the plan gate, as
  [Claude Code's plan-gate confirmation](../../CLAUDE.md#confirming-delivery-at-the-plan-gate) describes.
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

- start only for a pull request whose head is in this repository and whose
  author is an owner, member or collaborator: its first step reads the pull
  request and fails the job otherwise, as
  [the adapter](../operations/ci/claude-review-adapter.md#pull-request-source-guard)
  describes
- run on a GitHub-hosted `ubuntu-latest` runner, a fresh virtual machine per
  job, not a self-hosted runner, and execute a third-party artificial
  intelligence action with the `Read`, `Grep` and `Glob` tools and the
  following shell set:
  - `gh pr view`
  - `gh pr diff`
  - `gh pr comment`
  - a root-owned head reader
  - Claude Code's built-in read-only commands, without `git`
  - the review plugin's declared `gh` commands
- let the Anthropic action read pull request content and fetch its review plugin
- pass the repository secret `CLAUDE_CODE_OAUTH_TOKEN` to the Anthropic action
- let the action request a GitHub OpenID Connect identity token through the
  job's `id-token: write` permission, and exchange it for the Claude GitHub App
  token, which the review step requests with `contents: read`,
  `pull_requests: write` and `issues: write`
- give the job's own token these permissions:
  - `contents: read`
  - `id-token: write`
- leave the App token, the OAuth token and the job token readable by the
  reviewer, including through a `gh pr comment` that reads a file and posts it,
  as [the register entry for the
  review job's tokens](./skill-exceptions/claude-ci-credentials.md#credentials-in-the-claude-ci-review-job)
  records
- let `gh pr comment` reach other pull requests that the App token reaches,
  including one in another repository, which the same register entry records
- incur charges through the Anthropic action
- publish findings to the pull request through the Anthropic action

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
post-push review. The Codex `reviewer` definition carries neither the
approve or request-changes prohibition nor the prohibition on starting or
messaging other actors, and it never posts; the
[differences between the two definitions](../../AGENTS.md#differences-between-the-two-definitions)
record the gap, and the list applies to a Codex instance only where its
definition carries the matching instruction:

- no shell write beyond fetching the reviewed commit and checking it out in its
  own worktree, and no commit; a pre-push review instance has no such
  worktree and makes no shell write;
- no push and no merge;
- no approve or request-changes verdict;
- no GitHub write other than those that compose the round's one review;
- no posting at all by an instance that is not assigned as a round's post-push
  review of a named pull request, as the `reviewer` definition states (see
  [Review terms](./post-push-review.md#review-terms));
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
  exclusion does not cover the managed files the post-merge apply writes to the
  run's own machine, which the covered effect above governs
- applying a merged change to a machine other than the one the run's own
  session runs on, and any apply that the diff check above stops
- other delivery targets or review providers, including a review session that
  any session other than the run's own starts
- a push to a head branch that does not follow
  [Branches and Merging](#branches-and-merging)'s naming rule; on an existing
  pull request with such a head, the grant covers review requests and comments
  but no push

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
A PR reviewed under a changed Claude Code reviewer definition requires
[the maintainer’s review before merge](./post-push-review.md#alternative-claude-code-review-subagent). An agent still needs the required verification
and post-push review before marking its change Ready, as specified by
[change delivery](../contributing/change-delivery.md#after-approval-delivery-without-another-prompt).

Pushing to the default branch is forbidden, and merging is the maintainer's
decision rather than the session's — a run that has flipped its pull request
to ready is finished, whether or not the merge has happened, until the
maintainer reports integration and the post-merge apply effect above applies.
An existing pull request whose head does not follow this naming rule can still
receive post-push review, but an agent MUST NOT push fixes to that head.
Recovery stops before the first such push and asks the maintainer to choose a
compliant delivery target; it does not silently replace the pull request or
exempt the branch from this rule. An agent MUST NOT rename the branch
automatically.

Merge mechanics, as of the ruleset read back on 2026-12-11 (see
[Secrets](../operations/ci/secrets.md#protection-of-the-default-branch)): the
ruleset on the default branch requires one approving review. The Claude CI
review and agent runs post COMMENT reviews and never an approval, and the
maintainer cannot approve their own pull request, so a merge goes through the
maintainer's admin bypass or another collaborator's approval. Agents still never
push to the default branch and never merge.
