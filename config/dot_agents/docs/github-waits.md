---
type: "Procedure"
title: "Waiting on GitHub"
description: "Select a pull request event listener, reconcile attachment gaps, fetch current results and handle expiry and unsupported events."
---

# Waiting on GitHub

Use this procedure before a GitHub wait. The machine agreement at
`~/.agents/AGENTS.md`, section "Working in a Repository", leaves authorization,
review routes and waiting bounds to the project. This guide grants no watch.
An ordinary question without a wait can skip it.

`gh event listen` blocks until a pull request event arrives, so a session can wait on a pull request without polling. It covers only five events: a review submitted, a state change such as merge, close, or ready for review, a push to the head branch, a merge conflict, and a completed check suite — not comments or review requests — and only for pull requests on `github.com`. It takes the pull request URL with `--resource` and full event type names such as `com.github.pull_request.review.submitted.v1` with `--event`; `gh event listen --help` lists them all.

**Guidelines:**

- MUST wait for one of those events with `gh event listen`, not a `sleep` loop, repeated `gh pr view` or `gh pr checks` calls, or `gh pr checks --watch`.
- SHOULD pass every event type the wait cares about to one listener, comma-separated in `--event`, rather than starting one listener per type.
- MUST read the pull request's current state after each attached status line the listener prints to stderr, including after a reconnect, even if it was read before. Events from before attachment or during a disconnect are never delivered.
- MUST treat an event as a signal to fetch what changed — its `data.api_url`, or `gh pr checks` after a check suite event — not as the full state. Each check suite reports separately, so waiting for all checks means repeating listen, then `gh pr checks`, until none is pending.
- MUST pass `--timeout` sized to the expected wait. Exit status 8 means the wait expired: read the state and decide whether to listen again.
- MUST report any other non-zero exit as a failure rather than silently falling back to polling. Subscriptions expire after 24 hours and are capped per account, so reuse one with `--subscription` instead of opening many.
- MAY poll where `gh event listen` emits no matching event — a pull request comment, a review request, a resource that is not a pull request — or where the host is GitHub Enterprise Server or GHE.com.
