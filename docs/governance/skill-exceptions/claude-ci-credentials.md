---
type: "Policy"
title: "Credentials in the Claude CI review job"
description: "The residual credential access accepted for the Claude CI reviewer and which changes reopen the decision."
---

# Credentials in the Claude CI review job

This arrangement covers only the `review` job in
[claude-review.yaml](../../../.github/workflows/claude-review.yaml).
Code Review's [CI credential rule](../../../.agents/skills/code-review/references/posted-review-policy.md#running-a-reviewer-safely-in-ci)
requires least privilege and prohibits repository contents write permission
for a reviewer. The workflow requests an App token with `contents: read`,
`pull_requests: write` and `issues: write`. Its effective scope remains
unobserved. The [adapter](../../operations/ci/claude-review-adapter.md#job-permissions-and-the-tokens-the-reviewer-can-reach)
owns the token source, placement, revocation and limits of each control.

## Residual exposure and controls

The job handles pull request material outside Claude too. Before Claude starts,
it fetches the merge base and head commits with the job token and writes their
diff and whole-file diff for the reviewer. After Claude, it reads the Action's
execution file, which holds tool results, and sends usage records with the
credential of the usage destination. The adapter owns the
[preparation](../../operations/ci/claude-review-adapter.md#prepared-diffs) and
the [usage records](../../operations/ci/claude-review-adapter.md#usage-records).

The Claude GitHub App supplies the `claude[bot]` publication identity.
The job uses OpenID Connect token issuance and no `github_token` override.
The App token can authorize writes beyond the reviewed PR. The App
installation can hold code and workflow write permissions. Whether the
exchange honors the narrowed request is unknown. A successful review post
cannot prove that contents write was absent.

Publishing needs GitHub credentials. While the reviewer works, the App token is
in the Claude process, in the inline comment server and in the helper that runs
[the reviewer's `gh`](../../operations/ci/claude-review-adapter.md#the-reviewers-gh).
The environment of the reviewer's shell commands does not hold it, and neither
does the checkout's Git config. This holds when the helper's start hook works.
When it does not, the job fails at its end, after the round has run. With this workflow's inputs, the Action writes
the token into the origin URL, the helper's start hook takes it out before the
reviewer works, and the Action puts it back when it restores that config after
the session. The Action also holds the model-access OAuth token, job token and
runtime credentials. Its best-effort revocation can fail. The job does not
revoke the OAuth credential. A prompt injection that reaches a credential could
publish or use it outside the intended review.

The main session can start subagents, so that the plugin keeps
[its division of work](../../operations/ci/claude-review-adapter.md#subagents-and-models).
No token is wider for a subagent. Its tools and permissions are not wider either,
unless an agent definition in the checkout sets a
[`permissionMode`](https://code.claude.com/docs/en/sub-agents#permission-modes),
which can apply under the `default` mode of the main session. No definition here
sets one. More agents now read untrusted pull request text and hold the
comment tools. In the main session and its subagents alike, `gh` comments only
on the reviewed pull request, and the Action sets the pull request of the inline
comment tool. No rule stops a subagent from posting there. Only its prompt does.

The job has three further exposures.

- A Dependabot pull request carries release notes that third parties wrote into
  a job that holds the usage credential beside the others. They are untrusted
  data for the reviewer, like all pull request text.
- Giving the usage credential to one later step keeps it out of Claude's
  environment. It does not protect against something that ran during Claude's
  step and stayed, such as a background process or a changed `PATH`. The step
  uses absolute program paths and ignores curl's own configuration, which narrows
  this and does not remove it. The token can only write logs, which is a
  requirement of [its setup](../../operations/ci/secrets.md#usage-records-of-a-review-round).
- `CLAUDE_REVIEW_RUNNER` is a repository setting, so it can move the job to a
  runner without subprocess isolation with no reviewed change. This repository
  does not set it. There, only Claude Code's permission rules keep the reviewer
  from the processes that hold the App token. On any runner, the helper answers
  every process that reaches its local port, within the calls that it accepts.

The workflow reduces this exposure through the following controls.

- It runs on a fresh GitHub-hosted `ubuntu-latest` runner while
  `CLAUDE_REVIEW_RUNNER` is unset.
- It admits requests only from an owner, member or collaborator, admits PR
  authors with one of those associations and Dependabot, and rejects PR heads
  outside this repository.
- It verifies the default-branch target and policy checkout before Claude and
  audits the Action's restored source and PR revision after it runs.
- It runs the reviewer's `gh` in a helper outside its shell. A start hook
  removes `GH_TOKEN` and `GITHUB_TOKEN` from that shell and takes the credential
  out of the checkout's Git config, and settings deny both variables to isolated
  commands. The helper accepts `gh pr view`, `gh pr diff` and, for the reviewed
  pull request only, `gh pr comment`, each with listed options. The job fails at
  its end when no call was done, when the shell had a token or when the hook
  failed.
- It disables checkout credential persistence, has only contents read, pull
  request read and OIDC issuance for the job, and requests narrowed App access.
  The Action could already reach the job token during a round, so pull request
  read adds that read access to it.
- On a GitHub-hosted runner it enables subprocess environment scrubbing and
  installs its isolation dependencies before the Action.
- It gives the job token to `gh` for the compare lookup and to one fetch,
  through standard input and the environment of that `git` process, masked and
  never as an argument. That fetch runs in a temporary repository that is removed
  before Claude starts.
- It logs nothing from the execution file but the read counts. The usage records
  that it sends hold no content of the round.
- It gives the usage credential to one step, which starts after Claude has ended.
- It explicitly denies sensitive reads, file-editing tools, Git, additional
  plugin commands, comment file bodies and attachments, comment edits and
  deletions, `gh pr` with `--web`, `ps`, `pgrep`, `du` and `tree`, and one
  form of `wc`. These rules bind subagents too.
- It instructs the reviewer to write only advisory output and inline findings
  on the assigned PR and forbids every other write. It instructs every subagent
  to post and write nothing.
- It denies `Agent(fork)`. A forked subagent would take the main session's
  prompt, which lets that session post, instead of the subagents' prompt. This
  rule was added after the approved plan, following the pre-push review.
- It turns background tasks off, so that every subagent ends before the round's
  result.

Tool patterns and prompts constrain behavior without changing the credential's
permissions. Built-in shell permissions, alternative command spellings, process
arguments and other credential copies can leave exposure. The installed
Claude Code's effective enforcement has no live evidence from this change.

## Repository protection and outside text

The [default-branch ruleset](../../operations/ci/secrets.md#protection-of-the-default-branch)
was read back on 2026-12-11. It limits direct and force pushes and allows no
App bypass. A wider leaked token could still change a non-default branch or
a workflow. In this repository, unauthorized changes reaching `main` can
become shell and agent configuration in the real homes at the next apply.

The [interaction limit](../../operations/ci/secrets.md#interaction-limit-on-the-repository)
restricts new outside comments while active. Existing comments on an eligible
PR can still reach the reviewer through `gh pr view`. Its guards do not
establish that every comment is trusted. The limit expires on 2027-06-11.
Repository settings changes remain outside the standing delivery grant.

## Adoption

The original credential arrangement was adopted by the maintainer's merge of
[dotfiles #14](https://github.com/axross/dotfiles/pull/14). Its source rule was
Code Review at [3eac48d](https://github.com/axross/skills/commit/3eac48d9839fdc462571fe762a2ba331bc61a1a8),
the installed revision recorded in `skills-lock.json`.

The maintainer approved the revised controls and residual exposure in
[the #55 plan](https://github.com/axross/dotfiles/issues/55). This revision
takes effect only when the maintainer merges its delivering PR. It keeps the
App identity and narrowed permission request, removes the privileged reader
and effort settings, and adds target validation, subprocess isolation and
publication limits. The local acceptance covers the residual credential
exposure described here. It supplies no operation grant and covers no other
review route.

The Action behavior was read on 2026-12-16 at
`bbf0250c9672175517039bce8e01e0ec1dfc7b23`, the commit that the workflow's
lockfile fixes for `anthropics/claude-code-action@v1`. The tag is mutable and the
marketplace plugin can update independently. The installed Application
Security [CI identity rule](../../../.agents/skills/application-security/references/supply-chain.md#ci-action-identity-and-exposure)
permits trusted-publisher version tags, so that choice needs no SHA exception.

The maintainer approved adding the head content step and the read count in
[dotfiles #124](https://github.com/axross/dotfiles/issues/124), at SHA-256
`a2f7159d6df1bedc4979783c558e8e01aaeb486612d560fba4c3168d0ef4a9c1`, on
2026-12-23. The addition takes effect only when the maintainer merges its
delivering PR. It changes no token, job permission or tool list. A
[round on 2026-12-24](https://github.com/axross/dotfiles/actions/runs/51519489495),
before the change of #153, prepared the head content and logged two successful
reads of it.

The maintainer approved the plan in
[dotfiles #153](https://github.com/axross/dotfiles/issues/153), at SHA-256
`0f03a4525bf9ba2bb38ca86d7677e719577f466e83a8c84ea56ec05f09c9fc17`, on
2026-12-23. It adds the job's pull request read permission, the job token on the
fetch, Dependabot's pull requests, the runner variable, the usage records with
their secret in one step, two further denials and the lockfile, and the three
exposures above. On 2026-12-24 the maintainer had that secret hold the token
alone, which revision
`30ed92d7ebd4724d53fb178f7f39ed481efe517293326e723ba8527b85d493e2`
of the plan states. The decision takes effect only when the maintainer merges its delivering
PR. The [first round after that merge](https://github.com/axross/dotfiles/actions/runs/51676759030),
on 2026-12-24, fetched the revisions with the job token, used the lockfile and
sent its usage records. No round has shown a Dependabot pull request, the
runner variable or a refused comment edit or deletion.

The maintainer approved the plan in
[dotfiles #153](https://github.com/axross/dotfiles/issues/153), at SHA-256
`2de56de6e972d7015f95fd1d61613fe84d1aaa533645c9503a70b74357e88e41`, on
2026-12-25. It lets the job start subagents, which
[dotfiles #14](https://github.com/axross/dotfiles/pull/14) denied and
[#55](https://github.com/axross/dotfiles/issues/55) kept denied. The denial had
two recorded reasons: a round finishes synchronously, and the denial counted
among the limits on exposure. Turning background tasks off now keeps a round
synchronous. The exposure that this adds is the one above: more agents that only
their prompts keep from posting. The decision takes effect only when the
maintainer merges its delivering PR. Only local trials, which could not post,
have run a round with subagents.

The arrangement was reassessed on 2026-12-25, when the target check
[stopped comparing the PR's recorded base](../../operations/ci/claude-review-adapter.md#pull-request-source-guard)
with the checkout. It holds unchanged: no permission, credential, admitted author
or source of trusted configuration changes.

The maintainer approved the plan in
[dotfiles #192](https://github.com/axross/dotfiles/issues/192), at SHA-256
`da42ba3a8480623eba1609351910bb727ec76a898d51d660d3b146f47cac1820`, on
2026-12-26. It moves the reviewer's `gh` calls to a helper outside its shell,
limits them to `gh pr view`, `gh pr diff` and `gh pr comment`, the last on the
reviewed pull request only, and denies four more commands. It changes no token,
job permission, prompt or publication identity. The decision takes effect only
when the maintainer merges its delivering PR. Only trials with dummy tokens and
no model have run the helper. None of them ran the Claude Action, and a stand-in
took the place of its inline comment server.

Setup observations and their dates remain in [Secrets](../../operations/ci/secrets.md#claude-review-route).
Source inspection and synthetic tests establish no live App scope or plugin
publication evidence for the revised workflow.

## Reassessment and recovery

Reassess this arrangement when any of the following changes.

- The installed CI credential rule, the Action reference, the commit that the
  lockfile fixes for it or its installed Claude Code version, or the marketplace
  plugin and its command permissions.
- The App installation, permission request, token exchange, placement,
  revocation or Git fetch authentication.
- The OIDC grant, job permissions, input credentials, trigger, admitted
  associations and authors, source guard, target checks or trusted configuration
  source.
- The runner or `CLAUDE_REVIEW_RUNNER`, subprocess isolation or the trusted
  settings, hooks, skills, commands and agent definitions that affect reviewer
  permissions.
- The [`reviewer-gh` action](../../../.github/actions/reviewer-gh/action.yaml):
  the calls that it accepts, the settings that it passes and what it checks at
  the end of the job.
- The preparation step's fetch or output, what the read counts and the usage
  step read from the execution file, log or send, or what the usage credential
  can do.
- The ruleset, its App bypasses or the interaction limit and its expiry.
- A live run reveals a new exposure, fails to post with the requested access
  or is refused during the PR lookup.
- The maintainer withdraws this decision.

Read Action changes with
[the adapter's update procedure](../../operations/ci/claude-review-adapter.md#reading-an-action-update).
A Git fetch or posting failure requires diagnosis before changing permissions
or credential persistence. Replacing the App token with the job token would
change publication identity and requires a maintainer decision with updates
to the workflow, delivery grant, review policy and adapter. Never enable full
model output or step debug logging to diagnose tokens.
