---
type: "Specification"
title: "Secrets"
description: "The repository secrets and variables the review workflows read, what is verified about setup and what to check when no review appears."
---

# Secrets

Every secret and variable this repository's automation reads, by exact name, in
one place. Every entry is one of the two review workflows'
settings. This document owns the inventory; it does not own how the accounts
behind the entries are created.

Configured under the repository's Settings → Secrets and variables → Actions,
as the **Secret** or **Variable** that each entry names.

## Claude review route

[`claude-review.yaml`](../../../.github/workflows/claude-review.yaml) reads
the repository secret `CLAUDE_CODE_OAUTH_TOKEN` and passes it to the action's
`claude_code_oauth_token` input when a pull request comment requests the
selected Claude CI review. The explicitly selected Claude Code `reviewer`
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

Follow [the adapter's diagnosis order](./claude-review-adapter.md#action-admission-and-missing-results)
to identify the failing layer. For an installation or authentication failure,
the maintainer performs the following setup-specific checks. Setup, settings
and secrets remain the maintainer's to change.

1. Check the repository's installed GitHub Apps for the Claude GitHub App and
   its access to this repository. Without that access, the token exchange
   fails. The installation's granted permissions show its ceiling.
2. Confirm that `CLAUDE_CODE_OAUTH_TOKEN` exists. If the Claude Review step
   reports an authentication failure, regenerate the token with
   `claude setup-token` and replace the secret.

Return to [the adapter](./claude-review-adapter.md#action-admission-and-missing-results)
after repair to verify publication and the round's completion evidence.

## Codex review route

The maintainer provisions the dedicated `OPENAI_API_KEY` secret and the strict
UTC `CODEX_REVIEW_ENABLED_FROM` variable under [Codex activation](./codex-review-adapter.md#activate-or-disable-the-route).
An absent variable disables inference and blocks selected Codex rounds without
fallback. Setup, rotation and activation need explicit authority; adoption
alone establishes none of them. API usage is billed separately from ChatGPT.
Only the inference step receives the key. This delivery records no setup or
live evidence; a future authorized run must verify request, receipt and posts.

## Usage records of a review round

The review job sends each round's
[usage records](./claude-review-adapter.md#usage-records) to the destination
that these three settings name. The maintainer sets them up. No observation of
any is recorded here.

| Name | Kind | Holds | While absent |
| ---- | ---- | ----- | ------------ |
| `CLAUDE_OTEL_EXPORTER_OTLP_ENDPOINT` | Variable | The `https` OTLP base URL, ending in `/otlp` | The review runs, and the log says that no destination is set |
| `CLAUDE_OTEL_EXPORTER_OTLP_INSTANCE_ID` | Variable | The numeric instance ID of the Grafana Cloud stack's OTLP endpoint, which is the user name of its Basic authentication | The same |
| `CLAUDE_OTEL_EXPORTER_OTLP_TOKEN` | Secret | The access policy token alone, without the instance ID, a header name or an encoding | The same |

GitHub prints a step's variables, so the endpoint and the instance ID appear in
the run logs of this public repository. Neither gives access without the token.

The token in the secret MUST be able to write logs and nothing else, because a
process that stayed from Claude's step could reach it, as the
[register entry](../../governance/skill-exceptions/claude-ci-credentials.md#residual-exposure-and-controls)
records. Do not reuse a token that can also write metrics.

## Runner of the review job

`CLAUDE_REVIEW_RUNNER` is an optional **Variable** that names the runner of the
review job, which must run Linux. Without it the job uses `ubuntu-latest`. This
repository does not set it, because a runner that GitHub does not host runs the
reviewer
[without subprocess isolation](./claude-review-adapter.md#runner-and-subprocess-isolation).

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
(the installations API answered HTTP 403), as the
[setup observations](#claude-review-route) record. Rulesets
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
