---
type: "Specification"
title: "Secrets"
description: "The repository secret the Claude CI review reads, what is verified about its setup and what to check when no review appears."
---

# Secrets

Every secret and variable this repository's automation reads, by exact name, in
one place. The repository has one workflow, so the inventory has one entry.
This document owns the inventory; it does not own how the Claude account behind
the entry is created.

Configured under the repository's Settings → Secrets and variables → Actions,
as a **Secret**.

## Claude review route

[`claude-review.yaml`](../../../.github/workflows/claude-review.yaml) reads
the repository secret `CLAUDE_CODE_OAUTH_TOKEN` and passes it to the action's
`claude_code_oauth_token` input when a pull request comment requests the
default Claude CI review. The explicitly selected Claude Code `reviewer`
subagent route does not use this workflow or its repository secret.

| Name | Kind | Required | While absent |
| ---- | ---- | -------- | ------------ |
| `CLAUDE_CODE_OAUTH_TOKEN` | Secret | Yes (for the reviewer to run) | The Claude Review step fails at environment validation. Without a posted assessment, verify the secret and follow the [adapter diagnostics](./claude-review-adapter.md#action-admission-and-missing-results). The [post-push review criteria](../../governance/post-push-review.md#claude-ci-review) identify the result needed to count this round. |

The following setup observations were recorded on 2026-12-11.

- **The secret exists.** An agent verified the name `CLAUDE_CODE_OAUTH_TOKEN`
  in the repository's Actions secrets through the secrets API. The API
  reported it updated at 2026-12-11T06:47:00Z. The API returns names and dates,
  never values, so this verifies neither that the value is a valid token nor
  that it has not expired.
- **The maintainer reports the Claude GitHub App installed.** The workflow's
  reviewer obtains its GitHub token by exchanging an OpenID Connect token with
  the [Claude GitHub App](https://github.com/apps/claude), so the route cannot
  post a review unless the App is installed on this repository with the access
  the action requests. The Claude Review step requests `contents: read`,
  `pull_requests: write` and `issues: write` through `additional_permissions`, as
  the [adapter](./claude-review-adapter.md#job-permissions-and-the-tokens-the-reviewer-can-reach)
  reads from the selected Action source. The maintainer reported the
  installation on 2026-12-10 (maintainer's local date).
  An agent could not confirm it: the installations API answered HTTP 403 to the
  operator's token, which is not authorized to a GitHub App. The first review
  run is the first observed evidence.
- **No run was observed at that checkpoint.** Source inspection shows how the
  Action obtains and uses credentials. A matching successful run and its
  published review supply live evidence. Neither proves the effective App
  token scope or that every required check ran.

How this repository's secret value was generated is not recorded here. The
repair path below uses `claude setup-token`. The current workflow does not
configure an `ANTHROPIC_API_KEY` route; adding that secret alone does not enable
API key authentication. Introducing that route requires a separate maintainer
decision and workflow change.

### When a review request produces no review

Setup, settings and secrets are the maintainer's to change, and an agent does
not change them. The maintainer checks these in order and reports what each
shows:

1. **Was a run started?** Open the repository's Actions tab, or run
   `gh run list --workflow claude-review.yaml`, and look for a run created at the
   time of the request comment. A run whose Review job is skipped means the
   gate rejected the comment: it was not a newly created pull request comment
   containing the trigger phrase, or its author was not an owner, member or
   collaborator. No run at all means the workflow file is not on the default
   branch yet, or Actions is disabled.
2. **Does the App's installation include this repository?** Check the
   repository's installed GitHub Apps for the Claude GitHub App and its
   repository access. Without it, the job's token exchange fails after the
   checkout and trusted-target checks.
3. **Is the secret present and valid?** Confirm the name exists and, if the
   Claude Review step reports an authentication failure, regenerate the token
   with `claude setup-token` and replace the secret.
4. **Did the first step refuse the pull request?** A run that fails at Guard
   Pull Request Source, the job's first step, reached a pull request whose head
   is not in this repository or whose author is not an owner, member or
   collaborator, or it could not read the pull request. A false guard result
   does not identify the failed predicate. Compare the PR metadata with
   [the guard requirements](./claude-review-adapter.md#pull-request-source-guard)
   and inspect any lookup or parse error.
5. **Which later step failed?** Check the isolation dependencies and target
   validation before Claude. The target must match the trusted checkout's
   branch and commit. Inspect Git authentication if the Action cannot fetch
   that branch. A failed final source audit invalidates the result even when
   review comments appeared. Follow
   [the adapter diagnostics](./claude-review-adapter.md#action-admission-and-missing-results)
   to resolve the evidenced cause.

Keep full model output and step debug logging disabled when diagnosing this
public workflow. They can expose credentials in the Actions log.
Resolving a failure only makes a review possible. The run still needs a posted
result that the [review coverage evidence](../../governance/post-push-review.md#review-coverage-evidence)
rules accept.

## Protection of the default branch

The route's reviewer can read tokens, and the [register entry](../../governance/skill-exceptions/claude-ci-credentials.md#credentials-in-the-claude-ci-review-job)
records that exposure as accepted, together with
[what a leaked token reaches](../../governance/skill-exceptions/claude-ci-credentials.md#credentials-in-the-claude-ci-review-job)
in this repository. A ruleset on `main` was a precondition for the first live
run of the workflow, and it is **met**. This section is the one record of that
ruleset: when the ruleset changes, read it back again and update this section.

On 2026-12-11 the maintainer enabled the ruleset "Default branch protection"
(id 29308061), and an agent read it back with
`gh api repos/axross/dotfiles/rulesets/29308061` and
`gh api repos/axross/dotfiles/rules/branches/main`:

- target `~DEFAULT_BRANCH`, enforcement `active`;
- rules `deletion`, `non_fast_forward` (so no force push) and `pull_request`,
  with `required_approving_review_count: 1`, `dismiss_stale_reviews_on_push:
  true`, `require_last_push_approval: true` and
  `required_review_thread_resolution: false`, and the merge, squash and rebase
  methods allowed;
- bypass only for `RepositoryRole` 5 (admin) with `bypass_mode: pull_request`;
  no GitHub App is on the bypass list.

With that recorded ruleset, a leaked App token cannot push to `main` directly
or merge a pull request it opened. The ruleset does not cover a non-default
branch. The review job narrows the App token's request to `contents: read`,
`pull_requests: write` and `issues: write`, so a leaked token should hold neither
contents write nor `workflows`. The Claude App very likely holds `workflows` on
the installation, since its public metadata requests it, but the job's request
leaves it out. Whether the server honours the narrowed request stays inferred, since
no run shows the token's scope; the first live run shows only whether the
review posts with it. The installation's granted permissions could not be read
(the installations API answered HTTP 403), as the register entry records. Rulesets
are a repository settings change, excluded from the agents'
[delivery grant](../../governance/change-authority.md#authorizing-delivery-operations),
so an agent does not change them.

## Interaction limit on the repository

The repository's interaction limit is the maintainer's chosen mitigation for
text that accounts outside the repository write where the reviewer reads, as the
[adapter](./claude-review-adapter.md#comments-from-accounts-that-are-not-trusted)
describes. This section is the one record of that control: when the limit
changes, read it back again and update this section.

On 2026-12-11 an agent set the limit through the repository interaction limits
API with the maintainer's one-time permission, and read it back with
`gh api repos/axross/dotfiles/interaction-limits`, which returned
`{"limit":"collaborators_only","origin":"repository","expires_at":"2027-06-11T20:39:03Z"}`.
While it is active, only collaborators can comment, open issues or open pull
requests.

- **It expires.** The limit lasts six months and must be renewed before
  2027-06-11, by the maintainer or by an agent with the maintainer's explicit
  permission. Setting it is a repository settings change, outside the agents'
  [delivery grant](../../governance/change-authority.md#authorizing-delivery-operations),
  so an agent does not renew it unasked. Renewing sets a fresh six months, and
  the read-back above is then updated:
  `gh api -X PUT repos/axross/dotfiles/interaction-limits -f limit=collaborators_only -f expiry=six_months`.
- **It complements the review guards.** The workflow also checks the requester,
  PR author and trusted target, restricts tools and enables subprocess isolation.
  No additional commenter guard or per-pull-request lock is added.
- **It leaves earlier text.** Older PR comments remain readable through
  `gh pr view --comments`. The plugin's extra issue and search commands are
  denied. The protection lapses if the limit expires or is removed.
