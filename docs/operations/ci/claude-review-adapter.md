---
type: "Convention"
title: "Claude CI review adapter"
description: "Trusted request and merge-target checks, the prepared diffs, runner choice, subagents and models, tools, credential exposure, usage records and local verification for the Claude CI workflow."
---

# Claude CI review adapter

The [workflow](../../../.github/workflows/claude-review.yaml) runs Anthropic's
official code-review plugin synchronously and posts through the Claude GitHub
App. A round counts only when its source and published result meet the
[post-push review policy](../../governance/post-push-review.md#claude-ci-review).
This page owns the workflow contract in this repository.

Two files hold no value of this repository, so that another repository can
copy them as they are:

- The workflow, with the two system prompts that say how the reviewer and its
  subagents work
- The [regression check](../../../.github/scripts/test-claude-review.sh)

Use [request checks](#workflow-request-and-identity-checks) to diagnose admission,
[the prepared diffs](#prepared-diffs) for what the job prepares,
[subagents and models](#subagents-and-models) for who does a round's work,
[the system prompts](#what-the-reviewer-is-told) for the assignment,
[usage records](#usage-records) for what a round reports, and
[local checks](#checking-the-workflow) before changing the workflow. The
credential and Action behavior below was read from source on 2026-12-16. The
Action's execution file, `.claude-pr/` copy and handling of authors without
write access were read at the same revision on 2026-12-23. Local checks provide no live evidence that the job runs or posts.

The [first round of this workflow](https://github.com/axross/dotfiles/actions/runs/51676759030),
on 2026-12-24, ran to the end on a GitHub-hosted Ubuntu runner with the locked
action versions. It prepared the diffs, read from the normal diff, posted its
result, logged the read counts and sent its usage records, which
[arrived in Grafana Cloud](https://github.com/axross/dotfiles/issues/153#issuecomment-8048114505).
It made no `Read` call on the whole-file diff. Only rounds of the earlier
workflow, such as [one on the same day](https://github.com/axross/dotfiles/actions/runs/51519489495),
have shown that read.

Every round named above ran without subagents. No live round with the plugin's
subagents is recorded here. What this page says about their behavior comes from
local trials on macOS, which could not post, and from reading the sources that
it links. The trials ran on 2026-12-24 with Claude Code 2.1.358 and on
2026-12-25 with 2.1.345. A local run through the Agent SDK, with the locked
Action's versions, 0.3.337 and Claude Code 2.1.345, showed a subagent receiving
its prompt when the flag is passed as an extra argument, and the main session
not receiving it.

## Workflow request and identity checks

The job admits a newly created pull request comment containing the review
trigger only when its author has association `OWNER`, `MEMBER` or
`COLLABORATOR`. The dedicated request is defined by the
[review policy](../../governance/post-push-review.md#claude-ci-review).
The workflow uses GitHub Actions' case-insensitive `contains()` predicate.
It has no bot exception for the requester and passes no `allowed_bots` input, so
comments from `claude[bot]` with association `NONE` cannot start or cancel a
review.

GitHub uses the default-branch version of an `issue_comment` workflow.
Changing the workflow in a PR therefore exercises the previously merged
version. The prompt uses the repository and PR number. It includes no request
comment text. Extra text in a request changes no review assignment.

Only an eligible request enters the per-PR concurrency group. A second request
cancels that PR's pending run. Send one request per round and count failed
requests toward the existing limit. The timeout remains 30 minutes.

## Pull request source guard

Before checkout or Claude, Guard Pull Request Source reads the PR with the
job token through `gh api`. It validates the repository and positive PR number
before constructing the endpoint. It requires both head and base repositories
to match this repository, and the PR author to have one of the three trusted
associations or to be `dependabot[bot]` with the type `Bot`. Forks, deleted head
repositories and lookup or parse failures stop the job. Requester and PR-author
checks are separate.

A Dependabot PR quotes release notes that third parties wrote. They are
untrusted data, like all PR text. For an author without write access, Dependabot
included, the Action's
[`restrict_untrusted_prs` default](https://github.com/anthropics/claude-code-action/blob/bbf0250c9672175517039bce8e01e0ec1dfc7b23/src/github/validation/untrusted-pr.ts)
also denies commands that run code and turns Git hooks off. The review needs
neither.

The guard records the head SHA. The checkout explicitly selects the event
repository's default branch with credential persistence disabled. The target
check requires the same PR identity, trusted repositories, author,
default-branch target and head SHA. Its base SHA must equal the checkout
commit, and these files must exist and hold text:

- `AGENTS.md`, `CLAUDE.md` and `REVIEW.md`
- The `code-review` and `software-development` skills under `.claude/skills/`

Before and after the Action, the PR response's `base.repo.default_branch` must
match the event's default branch. A missing or changed value fails the job. It
logs the verified PR, target, base and head. Other merge targets are unsupported
and stop before Claude.

The Action receives that same branch as `base_branch`. At
[the locked commit](https://github.com/anthropics/claude-code-action/blob/bbf0250c9672175517039bce8e01e0ec1dfc7b23/src/modes/agent/index.ts),
agent mode uses that input as its base. The Action's
[configuration selection](https://github.com/anthropics/claude-code-action/blob/bbf0250c9672175517039bce8e01e0ec1dfc7b23/src/github/operations/config-branch.ts)
and [restoration](https://github.com/anthropics/claude-code-action/blob/bbf0250c9672175517039bce8e01e0ec1dfc7b23/src/github/operations/restore-config.ts)
fetch the branch into `refs/remotes/origin/<branch>` before restoring sensitive
paths. A final audit compares that ref with the original checkout and rereads
the PR target and head. Drift or failed audit leaves the round incomplete,
including when Claude has already posted. The delivery driver or manual author
also checks intervening pushes, retargets and criteria edits under the
[completion rules](../../governance/post-push-review.md#review-coverage-evidence).

All three PR lookups authenticate with the job's `github.token` through
`GH_TOKEN`. The job has `contents: read`, `pull-requests: read` and
`id-token: write`. A private repository needs the second for the
[PR endpoint](https://docs.github.com/en/rest/pulls/pulls#get-a-pull-request). A
lookup refusal fails the job and requires diagnosis before another round.

### Comments from accounts that are not trusted

The guards check the requester and PR author. Other comments on an eligible PR
can still contain hostile instructions. The plugin reads comments through
`gh pr view --comments`. Its extra issue and search commands are explicitly
denied. The reviewer treats all PR material as untrusted data.

The [repository interaction limit](./secrets.md#interaction-limit-on-the-repository)
restricts new outside comments while active. Earlier text remains readable and
the limit expires. Prompt and tool restrictions reduce exposure without proving
that a model follows them or that tokens cannot leak.

## Prepared diffs

`gh pr diff` shows three lines of context, the checkout holds the merge target,
and cutting a long command output needs commands that the reviewer may not run.
Before the Action, `Prepare the pull request diffs` therefore writes two files
under `claude-review/` in the runner's temporary directory, which the reviewer
reads with its file tools:

| File | Context | Renames |
| --- | --- | --- |
| `pr.diff` | Three lines | Detected |
| `head.diff` | Every line of the file | Shown as a deletion and an addition |

The step takes three steps:

1. Resolve the merge base of the verified target commit and head SHA through
   the [compare API](https://docs.github.com/en/rest/commits/commits#compare-two-commits)
   with the job token.
2. Fetch those two commits with the job token into a temporary bare repository
   under the runner's temporary directory. Git runs with a cleared environment
   and an empty home, and ignores system configuration.
3. Write both diffs from the merge base to the head, without external diff
   drivers or text conversion. Remove the temporary repository, also after a
   failure.

The job token is the one credential of the fetch, which a private repository
refuses without one. The step masks its base64 form, then passes the request
header to that one `git` process on standard input and through its environment,
so no argument and no file holds it.

Each of these stops the job before Claude:

- A failed compare lookup
- An invalid merge base
- A failed fetch
- A failed diff
- An empty diff

The head is never checked out, and no head file is written under its own name.
The step leaves the workspace unchanged. The diffs add no text written by the
pull request's author beyond what `gh pr diff` shows, because the unchanged
lines come from the merge base, a commit of the default branch.

After the Action, `Count reads of the diffs` reads the Action's
[execution file](https://github.com/anthropics/claude-code-action/blob/bbf0250c9672175517039bce8e01e0ec1dfc7b23/base-action/src/execution-file.ts)
and logs how many `Read` calls on each diff succeeded and how many failed, a
denied call included:

```text
Read calls on the pull request diff: 2 succeeded, 0 failed
Read calls on the head diff: 3 succeeded, 0 failed
```

The step prints `unknown` in place of the two numbers in any of these cases:

- The file is missing.
- The file has another shape.
- A call has no result.

The step runs whatever the review's outcome, once the Claude step started, and
does not fail the job. It discards error text, because the file holds tool
results. It counts the reads of subagents with those of the main session. It
does not count `Grep` calls, and the numbers do not show which lines the
reviewer read.

## Runner and subprocess isolation

The repository variable `CLAUDE_REVIEW_RUNNER` names the runner, which must run
Linux. Without it the job uses `ubuntu-latest`, and this repository does not set
it.

On a GitHub-hosted runner the job installs `bubblewrap` and `socat` and sets
`CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` to `1` for the Claude step. On any other
runner it installs nothing and sets `0`, which the Action reads as opted out.
The variable is a repository setting, so it can move the job to a runner without
isolation with no reviewed change. The
[credential exception](../../governance/skill-exceptions/claude-ci-credentials.md)
records that.

## Action admission and missing results

Use the run matching the request time and PR number. Wait by
[the host procedure](../../contributing/ai-agents/host-delivery.md#waiting-on-ci-and-review).
For a missing, failed or incomplete round, diagnose these layers in order.

1. Find the run in Actions or with `gh run list --workflow claude-review.yaml`.
   No run can mean disabled Actions or a workflow absent from the default
   branch. A skipped Review job means the request gate rejected the comment.
   Compare the comment with [the gate](#workflow-request-and-identity-checks).
2. Check the source guard against the PR metadata. It refuses a closed PR,
   an outside head or base repository, an untrusted PR author or invalid head
   identity. Lookup and parse failures also stop it. A false result alone does
   not identify the failed predicate.
3. Check isolation dependency installation, which runs on GitHub-hosted runners
   alone, then checkout and target verification. A missing required file leaves the round incomplete,
   whether found by the target step or the reviewer. The target and checkout
   must agree under [the source requirements](#pull-request-source-guard).
4. Check `Prepare the pull request diffs` for a failure that
   [stops the job before Claude](#prepared-diffs). The log carries the message
   from `gh`, Git or the step.
5. Check App installation, OAuth authentication and OIDC exchange using
   [the setup and secret recovery steps](./secrets.md#when-a-review-request-produces-no-review).
6. Check the Action's Git authentication and configuration fetch. A failure
   after `Restoring ... from origin/<branch>` can prevent the reviewer starting.
   Checkout persists no credential, so this fetch relies on the App setup.
7. Check for a plugin skip or early stop. The plugin skips closed PRs and can
   change its conditions independently. The workflow overrides its draft,
   trivial-change, automated-PR and already-commented skips. The normal
   [SDK result log](https://github.com/anthropics/claude-code-action/blob/bbf0250c9672175517039bce8e01e0ec1dfc7b23/base-action/src/run-claude-sdk.ts)
   includes `is_error`, `num_turns` and `permission_denials_count`.
   Few turns with `is_error: false` and no assessment suggest an early stop.
   The metadata does not identify which check ran. Compare the current plugin
   command with the fixed assignment.
8. Check the [read counts](#prepared-diffs). Failed calls with no
   successful one mean that `Read` did not open that diff.
9. Check the final source audit and
   [publication logs](#inspect-publication-logs-for-every-round), then correlate
   every page of review and conversation comments with the round. A cancelled
   or failed job leaves review unmet even when some comments appeared.

Keep `show_full_output` and `ACTIONS_STEP_DEBUG` disabled. Detailed messages and
tool results can expose credentials in this public repository's logs. Correct
the evidenced cause before another authorized request. A successful job alone
never supplies the missing assessment or confirms every inline post.

### Inspect publication logs for every round

The delivery agent or manual PR author MUST inspect the Claude Review step's
normal logs for buffering and replay on every round, including successful jobs.
Record that evidence with the round's publication evidence. If the required
logs are unavailable or inconclusive, leave delivery unconfirmed.

At the locked commit, [the Action entry point](https://github.com/anthropics/claude-code-action/blob/bbf0250c9672175517039bce8e01e0ec1dfc7b23/src/entrypoints/run.ts)
can replay buffered inline comments after the reviewer's session ends.
[The replay implementation](https://github.com/anthropics/claude-code-action/blob/bbf0250c9672175517039bce8e01e0ec1dfc7b23/src/entrypoints/post-buffered-inline-comments.ts)
logs `Found N buffered inline comment(s)`, each posting result and
`Posted N/M`. An individual posting error is logged and caught, so a partial
replay can leave the job successful.

This workflow supplies OAuth credentials and no `anthropic_api_key` input.
The replay therefore skips classification and tries to post every candidate
whose `confirmed` value is not false. OAuth authentication does not disable
the replay. Calls marked `confirmed: false` are never posted.

Any nonempty buffer blocks this round because final inline findings must be
confirmed and posted during the reviewer's turn. Full replay cannot repair
that failure. Apply these cases when comparing logs and actual comments.

| Normal log evidence | Completion consequence |
| --- | --- |
| `No buffered inline comments` | No buffering is reported. Verify the source, current posts and all other completion conditions. |
| `Found 2 buffered inline comment(s)` and `Posted 1/2` | Block. Record the partial replay and identify the failed finding, even if the job succeeded. |
| A nonempty buffer and `Posted 2/2` | Block. Record that all replay candidates posted after the session and check for duplicates before another round. |
| A nonempty buffer with filtered, unposted, failed or uncertain results | Block and identify each missing or unconfirmed finding. |

## Subagents and models

The workflow keeps the plugin's own division of work. The plugin's command hands
its steps to subagents: Haiku agents for the preparation, Sonnet agents for the
summary and the project rules, Opus agents for bugs, and further agents that
validate the findings, as its command read on 2026-12-24. The workflow forces no
subagent and sets these:

| Setting | Value | Why |
| --- | --- | --- |
| `--allowedTools` | Holds `Task` and `Agent` | The plugin can start its subagents. |
| `--disallowedTools` | Holds `Agent(fork)` | Every subagent receives the subagents' prompt, which a fork would not. |
| `--model` | `claude-sonnet-5-6` | The main session's model decides whether the division happens. In the trials, a Sonnet 5.6 main session used the plugin's agents in every round without being told to. Sonnet 5.5 and Haiku 5.5 main sessions, one or two rounds each, used none. |
| `CLAUDE_CODE_SUBAGENT_MODEL_FORCE` | `1` | Every subagent runs on the main session's model, whatever model the plugin asks for, so `--model` is the only place that names one. In the trials, Sonnet for the bug agents found no less than the plugin's default with Opus and cost less. |
| `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS` | `1` | Every agent ends inside the one result that the Action waits for. |

A [forked subagent](https://code.claude.com/docs/en/sub-agents#fork-the-current-conversation)
reuses the conversation's own system prompt, which says that the main session
posts, and does not receive the text of `--append-subagent-system-prompt`. Claude
can start one by itself while fork mode is on, which it is by default from Claude
Code 2.1.302, as that documentation read on 2026-12-24. The workflow denies
`Agent(fork)` so that every subagent is told to post nothing. In a local trial
with 2.1.358, that rule refused a fork, and a `general-purpose` agent still ran.
This rule was added after the approved plan, following the pre-push review.

The Action [stops at the first result](https://github.com/anthropics/claude-code-action/blob/bbf0250c9672175517039bce8e01e0ec1dfc7b23/base-action/src/run-claude-sdk.ts).
In one of the first 28 trial rounds with subagents, the main session started them
in the background and gave a short first result while it waited, so such a round
would have posted nothing. All nine rounds with the variable set gave one result.

[Claude Code's model documentation](https://code.claude.com/docs/en/model-config)
asks for Claude Code 2.1.354 or later with this model. The
[locked commit of the Action](#reading-an-action-update) installs 2.1.345, which
runs it too. In two local rounds on 2026-12-25 with 2.1.345, every response came
from `claude-sonnet-5-6`, the plugin's agents ran, and Claude Code only logged
`unrecognized_model`. That version also gave a subagent its prompt and refused a
fork.

The full model name goes stale when a newer Sonnet is out, but the `sonnet` alias
cannot replace it yet: in 2.1.345 it is Sonnet 5.5.
[#178](https://github.com/axross/dotfiles/issues/178) changes to the alias after
the Action's next release. `ANTHROPIC_DEFAULT_OPUS_MODEL` is no way around the
full name, because it does not take an alias: with `sonnet`, the plugin's Opus
agents failed to start in 2.1.345 and in 2.1.358. With
[`CLAUDE_CODE_SUBAGENT_MODEL_FORCE` alone](https://code.claude.com/docs/en/sub-agents#run-every-subagent-on-one-model),
the one documented exception, the built-in Explore agent, takes another model only
when the main session runs Fable. The plugin's Haiku preparation agents run on
Sonnet too. In two local rounds on 2026-12-25 with 2.1.345 and that variable,
every subagent ran on Sonnet 5.6.

The job's 30-minute limit bounds a round's cost. `--max-turns` counts the turns
of the main session, not those of subagents. No dollar limit is set, because
reaching one ends a round without a result. The job sets no effort override.

Two other choices were set aside:

- Haiku for every subagent cost about a quarter in the trials and usually found
  one defect fewer. It needs only `CLAUDE_CODE_SUBAGENT_MODEL` in addition, and
  is the first step to try if the cost proves too high.
- Leaving the main session on the default model was set aside, because a later
  default could stop the division of work or raise the cost unnoticed.

## What the reviewer can run

The Action runs `/code-review:code-review <PR URL> --comment` from the official
`code-review@claude-code-plugins` marketplace plugin. The fixed system prompts
override conflicting plugin instructions with
[their own](#what-the-reviewer-is-told). Every
[subagent](#subagents-and-models) ends before the round's result, and only the
main session is told to post.

The intended shell set is `gh pr view`, `gh pr diff` and `gh pr comment`.
The allowlist also names `Read`, `Grep`, `Glob`, `Task`, `Agent` and the
inline-comment tool. Subagents work under the same tool rules. With the
[agent definitions](#the-review-settings-file) here, they get no tool that the
main session lacks.
The system prompts name the [two diffs](#prepared-diffs), outside the
workspace. Claude Code's permission documentation says that a
[bare tool name](https://code.claude.com/docs/en/permissions#allow-a-file-tool-outside-the-working-directories)
in an allow rule covers paths outside the working directories, as of
2026-12-23. A [round on 2026-12-24](https://github.com/axross/dotfiles/actions/runs/51676759030),
with Claude Code 2.1.345, read from the normal diff there. `gh pr diff` stays allowed for a diff file that
cannot be read.
Explicit denials cover Git, file editing, web tools,
[forked subagents](#subagents-and-models), the plugin's extra `gh` commands,
reads of `.git` and `/proc`, comment file bodies or attachments, editing or
deleting the last comment, and `gh pr` with `--web`.
The workflow explicitly selects `--permission-mode default`.
Without that flag, the Action can select auto mode for this configuration.

These tool patterns and the system prompts constrain behavior. They do not
reduce the App token's scope or bind `gh pr comment` mechanically to one PR.
No tool rule stops a subagent from posting. Only its prompt does.
Claude Code's [permission rules](https://code.claude.com/docs/en/permissions#read-only-commands)
can also permit built-in read-only shell commands, and an alternate executable
spelling can escape a command pattern. Do not infer a complete
security boundary from the allowlist or denylist.

<a id="the-review-settings-file"></a>

The Action loads settings from `user`, `project` and `local` unless overridden,
as [its SDK options](https://github.com/anthropics/claude-code-action/blob/bbf0250c9672175517039bce8e01e0ec1dfc7b23/base-action/src/parse-sdk-options.ts)
show. Project settings, hooks, skills and agent definitions therefore come from
the verified target. The workflow writes no extra review settings file. Changes
that widen trusted settings, agent definitions or command permissions reopen the
[credential arrangement](../../governance/skill-exceptions/claude-ci-credentials.md).

A definition in `.claude/agents/` can be started as a subagent. Its
[`permissionMode`](https://code.claude.com/docs/en/sub-agents#permission-modes)
can apply although the main session runs in `default`. Claude Code skips its
inline `mcpServers` until the folder is trusted, which no step of this workflow
does, as that documentation read on 2026-12-24. No definition here sets either.

## What the reviewer is told

The workflow passes two prompts, because a subagent does not receive the main
session's system prompt:

| Flag | Read by | Says |
| --- | --- | --- |
| `--append-system-prompt` | The main session | Which pull requests to review although the plugin would skip them, what to check, what the two diffs hold and where head content comes from, and how to post. Only the main session posts. |
| `--append-subagent-system-prompt` | Each subagent | To post and write nothing and return its result, with the same rules on trust, head content and coverage. |

The main session's prompt leaves to the reviewer how to read the diffs. Both
prompts hold only what every repository with this workflow needs.
[`REVIEW.md`](../../../REVIEW.md) says what to review and report, for every
reviewer, with the rule for the delivery driver's or manual author's hash
evidence and for [findings that could not be posted](../../../REVIEW.md#reporting).
Taking head content from the target checkout's copy is a
[recorded exception](../../governance/skill-exceptions/claude-ci-review-arrangements.md#target-checkout-content-as-reviewed-content).

## Usage records

After the Claude step, `Send Usage Records` reads the execution file and posts
one OTLP log request in the schema of
[agent usage telemetry](../../agent-usage-telemetry.md), which says what each
record holds, also for [a round with subagents](../../agent-usage-telemetry.md#records-of-the-claude-ci-review).
It runs whatever the review's outcome, once the Claude step
started, and never fails the job. Its three settings are in
[Secrets](./secrets.md):

| Setting | Holds |
| --- | --- |
| Variable `CLAUDE_OTEL_EXPORTER_OTLP_ENDPOINT` | The `https` base URL ending in `/otlp`. The step sends nothing to a plain `http` URL of another host. It adds `/v1/logs`. |
| Variable `CLAUDE_OTEL_EXPORTER_OTLP_INSTANCE_ID` | The numeric instance ID, which is no credential |
| Secret `CLAUDE_OTEL_EXPORTER_OTLP_TOKEN` | The token alone |

The step alone receives the secret, and starts after Claude has ended. It runs
`jq` and `curl` by absolute path, starts Bash with `-p` and gives both programs an
empty environment, which keeps out their home files. It builds the Basic
authorization that Grafana Cloud expects from the instance ID and the token, and
passes it to `curl` on standard input. It logs one line, which holds no content
of the round:

```text
Usage records: sent
```

In place of `sent`, the line says why nothing was sent: the destination is not set up
or is not an `https` URL, the instance ID or the token has another form, the runner lacks a program, there is no execution file
or it has another form, its token counts do not add up, there is nothing to send, or the upload failed.
The token counts do not add up when a response belongs to no model total, or
when a model's responses hold more input tokens than its total.

The Action writes the execution file when Claude ends. A round that is cancelled
or reaches the job's time limit therefore reports nothing. Neither does one whose
file holds no result, as after a crash of Claude Code.

## Job permissions and the tokens the reviewer can reach

The job token has `contents: read`, `pull-requests: read` and `id-token: write`.
The Action can reach it during a round. The Action exchanges an OpenID Connect
token for the Claude GitHub App token. The workflow supplies no `github_token`
override and keeps `additional_permissions: "contents: read"`.
In [the token source](https://github.com/anthropics/claude-code-action/blob/bbf0250c9672175517039bce8e01e0ec1dfc7b23/src/github/token.ts),
that value overrides the Action's default contents write request. The requested
App access is `contents: read`, `pull_requests: write` and `issues: write`.
The token source is unchanged from the former `8ce9314f` revision.

Effective token permissions remain unobserved. The exchange returns no permission
evidence to this job, and the App installation's granted permissions are a
ceiling. The App can hold broader access, including code and workflow writes.
A successful comment proves posting access. It does not prove that the narrowed
request was honored. Preserve that distinction in review evidence.

[Prepared diffs](#prepared-diffs) and [Usage records](#usage-records) cover the
material and credentials that the steps around the Action handle.

The following exposure was read from
[the Action entry point](https://github.com/anthropics/claude-code-action/blob/bbf0250c9672175517039bce8e01e0ec1dfc7b23/src/entrypoints/run.ts),
[Git setup](https://github.com/anthropics/claude-code-action/blob/bbf0250c9672175517039bce8e01e0ec1dfc7b23/src/github/operations/git-config.ts)
and [Action steps](https://github.com/anthropics/claude-code-action/blob/bbf0250c9672175517039bce8e01e0ec1dfc7b23/action.yml).

- The reviewer inherits the App token as `GH_TOKEN` and `GITHUB_TOKEN`.
  Its subagents have the same tools and the same tokens in reach.
  The Action also holds the OAuth credential, job token and runtime tokens.
- On a GitHub-hosted runner the job enables `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB`
  and installs `bubblewrap` and `socat` before Claude. This reduces secret
  exposure in shell subprocesses while leaving GitHub tokens available to `gh`,
  as the
  [environment scrub documentation](https://code.claude.com/docs/en/env-vars#what-the-subprocess-environment-scrub-removes)
  describes. It does not prove that other process environments or token copies
  are unreadable.
- Checkout sets `persist-credentials: false`. With this workflow's inputs,
  the Action's Git setup places the App token in the origin remote URL.
  The credential-helper path for allowed non-write users or bots is unused.
- The inline-comment server receives the App token, including through its MCP
  configuration. The token can exist in process arguments and environments.
  Denying `.git` and `/proc` reads does not cover every copy or shell expansion.
- The Action attempts revocation with a 10-second curl timeout when it ends.
  At the locked commit it passes `APP_TOKEN` through the environment and
  uses `curl -q` to skip user curl configuration. Failure is tolerated, so the
  token can remain valid until expiry. The job does not revoke the OAuth token.

The prompts confine writes to this PR and keep subagents from writing, but the
App credential can authorize other PR and issue writes. A leaked wider token can
also threaten code and workflows. The [credential exception](../../governance/skill-exceptions/claude-ci-credentials.md)
records the accepted residual risk and reassessment conditions. Repository
protection and the interaction limit are recorded in [Secrets](./secrets.md).

### Reading an action update

The workflow names `anthropics/claude-code-action@v1` and `actions/checkout@v7`.
Tags move, so the [lockfile](../../../.github/workflows/actions.lock) fixes each
to a commit, with the actions that those use:

| Action | Commit |
| --- | --- |
| `anthropics/claude-code-action@v1` | `bbf0250c9672175517039bce8e01e0ec1dfc7b23` |
| `actions/checkout@v7` | `3d3c42e5aac5ba805825da76410c181273ba90b1` |

The lockfile changes by hand, with the
[`gh actions-lock` extension](https://github.com/github/gh-actions-lock):
`gh actions-lock --relock --no-narrow` moves the locked commits to where the tags
point now, `gh actions-lock --no-narrow` locks a newly added action, and
`gh actions-lock --no-fix` checks the result. `--no-narrow` keeps the major tags.
Application Security's
[CI Action identity rules](../../../.agents/skills/application-security/references/supply-chain.md#ci-action-identity-and-exposure)
cover the choice of tags. The marketplace separately locates
`anthropics/claude-plugins-official`, `plugins/code-review`, on `main`, so plugin
prompts and permissions can change without an Action update.

Before changing a locked commit of the Claude Action, inspect its configuration
source, token exchange, placement, fetch authentication and revocation. Recheck
plugin tools, skip behavior and publication. Reopen the credential arrangement
when those behaviors change. A locked commit does not lock the marketplace
plugin or prove the safety of its fetched dependencies.

Recheck also what the steps around the Action depend on:

- The name of the `execution_file` output, for the
  [read counts](#prepared-diffs) and the [usage records](#usage-records)
- The format of the file that output points to, for both. The usage records take
  a subagent's thread and type from `parent_tool_use_id`, `agent_id` and
  `subagent_type`, and the models that it ran on from `resolvedModel` and
  `modelsUsed` of the call's `tool_use_result`.
- What the Action copies into `.claude-pr/`
- That the Claude Code version that it installs still runs
  [the model](#subagents-and-models)
- That it still passes `--append-subagent-system-prompt` and the step's
  environment to Claude Code, and still stops at the first result

## Checking the workflow

From the repository root, on macOS or Linux, run
`bash .github/scripts/test-claude-review.sh` with
Mike Farah's `yq`, `jq`, Git and Python 3 installed under the machine's tool
rules, and `/usr/bin/curl` and `/usr/bin/jq` present. It parses the YAML and
checks invocation, admission, target validation, permissions, isolation, the
model, the environment of the Claude step, the sentences that both prompts must
hold, the tool lists and the lockfile's entries. It exercises trusted and refused
synthetic PR responses without contacting GitHub. An optional workflow path lets
a mutation copy be checked. Run `bash -n .github/scripts/test-claude-review.sh`, and
run ShellCheck and actionlint when available.

A local server in the script stands in for GitHub's Git endpoint, which it
serves only with the fixture token, and for the usage destination. Against it
the script checks:

- The content of both diffs, for a fixture whose target has moved past the merge
  base
- Each failure that stops the job
- The files left behind, and the workspace, which must stay unchanged
- The credentials that the fetch could use, and where the token appears
- The records that the usage step sends for synthetic rounds with and without
  subagents, and each case in which it sends none

It also runs the read counts on synthetic execution files.

Inspect both system prompts and argument quoting as well. The Action splits
`claude_args` like a shell. Preserve quoted values and keep shell expansion or
comment syntax out of the argument text. Trace accepted, retargeted, partial
and failed publication examples against the
[review completion policy](../../governance/post-push-review.md#review-coverage-evidence).

Local regression checks establish the properties they assert. They cannot show
the live App permission scope, effective model behavior or delivery on GitHub.
After a real run, compare request and source evidence with every page of posts.
Keep failed, ambiguous or incomplete rounds unresolved. Workflow changes become
active only after merge, so a PR that changes the workflow supplies no live
evidence of its new path.
