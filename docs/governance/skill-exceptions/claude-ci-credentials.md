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
it fetches the merge base and head commits and writes their diff with
whole-file context for the reviewer. After Claude, it reads the Action's
execution file, which holds tool results. The
[adapter](../../operations/ci/claude-review-adapter.md#supplied-head-diff) owns
both steps.

The Claude GitHub App supplies the `claude[bot]` publication identity.
The job uses OpenID Connect token issuance and no `github_token` override.
The App token can authorize writes beyond the reviewed PR. The App
installation can hold code and workflow write permissions. Whether the
exchange honors the narrowed request is unknown. A successful review post
cannot prove that contents write was absent.

The reviewer and its tools need GitHub credentials to publish. The Action
also holds the model-access OAuth token, job token and runtime credentials.
The App token appears in its inline-comment configuration and, with this
workflow's inputs, the Git origin URL. Its best-effort revocation can fail.
The job does not revoke the OAuth credential. A prompt injection that reaches
a credential could publish or use it outside the intended review.

The workflow reduces this exposure through the following controls.

- It runs on a fresh GitHub-hosted `ubuntu-latest` runner.
- It admits requests and PR authors only with owner, member or collaborator
  association, and rejects PR heads outside this repository.
- It verifies the default-branch target and policy checkout before Claude and
  audits the Action's restored source and PR revision after it runs.
- It disables checkout credential persistence, retains only contents read and
  OIDC issuance for the job, and requests narrowed App access.
- It enables subprocess environment scrubbing and installs its isolation
  dependencies before the Action.
- It gives the job token to `gh` for the compare lookup, and fetches and
  compares the pull request's commits without credentials.
- It logs nothing from the execution file but two counts.
- It explicitly denies sensitive reads, file-editing tools, Git, delegation,
  additional plugin commands, comment file bodies and attachments.
- It instructs the reviewer to write only advisory output and inline findings
  on the assigned PR and forbids every other write.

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
`bbf0250c9672175517039bce8e01e0ec1dfc7b23`, then selected by release tag
`v1.0.298`. The tag is mutable and the marketplace plugin can update
independently. Dependency locking is deferred. The installed Application
Security [CI identity rule](../../../.agents/skills/application-security/references/supply-chain.md#ci-action-identity-and-exposure)
permits trusted-publisher release tags, so that choice needs no SHA exception.

The maintainer approved adding the head content step and the read count in
[dotfiles #124](https://github.com/axross/dotfiles/issues/124), at SHA-256
`a2f7159d6df1bedc4979783c558e8e01aaeb486612d560fba4c3168d0ef4a9c1`, on
2026-12-23. The addition takes effect only when the maintainer merges its
delivering PR. It changes no token, job permission or tool list. No run has
shown either step working.

Setup observations and their dates remain in [Secrets](../../operations/ci/secrets.md#claude-review-route).
Source inspection and synthetic tests establish no live App scope or plugin
publication evidence for the revised workflow.

## Reassessment and recovery

Reassess this arrangement when any of the following changes.

- The installed CI credential rule, the Action reference or its installed
  Claude Code version, or the marketplace plugin and its command permissions.
- The App installation, permission request, token exchange, placement,
  revocation or Git fetch authentication.
- The OIDC grant, input credentials, trigger, admitted associations, source
  guard, target checks or trusted configuration source.
- The runner, subprocess isolation or the trusted settings, hooks, skills and
  commands that affect reviewer permissions.
- The head content step's fetch or output, or what the read count reads from the
  execution file and logs.
- The ruleset, its App bypasses or the interaction limit and its expiry.
- A live run reveals a new exposure, fails to post with the requested access
  or is refused during the public PR lookup.
- The maintainer withdraws this decision.

Read Action changes with
[the adapter's update procedure](../../operations/ci/claude-review-adapter.md#reading-an-action-pin-bump).
A Git fetch or posting failure requires diagnosis before changing permissions
or credential persistence. Replacing the App token with the job token would
change publication identity and requires a maintainer decision with updates
to the workflow, delivery grant, review policy and adapter. Never enable full
model output or step debug logging to diagnose tokens.
