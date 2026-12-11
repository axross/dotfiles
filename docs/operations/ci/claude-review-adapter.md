---
type: "Convention"
title: "Claude CI review adapter"
description: "Request matching, GitHub identity checks, action admission, the reviewer's tools, effort setting, token exposure and head reader, and failure diagnosis for the Claude CI review workflow."
---

# Claude CI review adapter

Use the [post-push review policy](../../governance/post-push-review.md#claude-ci-review)
to determine what result counts. This page explains the following about the
[workflow](../../../.github/workflows/claude-review.yaml):

- how it decides whether to run, and which pull requests it refuses;
- which tools and tokens the reviewer reaches;
- which effort the reviewer runs at;
- how the reviewer reads the pull request head;
- how the workflow is checked, which is by no automated check.

**Nothing here has run.** No run of this workflow has been observed in this
repository. Statements about the action and Claude Code are read from their
source and documentation and are not observed on this repository's runner;
a statement whose source is not named is inherited and unverified here. Each is
labeled verified only when its source is named, and the first run replaces the
unknowns with observations.

## Workflow request and identity checks

The review job gates on `github.event.comment.author_association`, admitting
only `OWNER`, `MEMBER`, and `COLLABORATOR`. This repository is public, so the
gate exists to keep an untrusted author from spending the repository's Claude
token or steering the reviewer, which is what Code Review's trusted-author rule
for a CI reviewer requires. The gate has no other clause. It also requires a
newly created comment on a pull request, and it checks the comment body for the
substring `@claude review` using the case-insensitive GitHub Actions
`contains()` function. The [review
policy](../../governance/post-push-review.md#claude-ci-review) prescribes the
dedicated lowercase request.

The reviewer this workflow runs posts its own summary comment as `claude[bot]`,
whose `author_association` GitHub reports as `NONE`, the same value an outside
contributor's comment carries. The gate therefore skips that comment, so the
reviewer's own output, even a summary that quotes the trigger phrase, cannot
start another run. The workflow has no clause for that login and the action step
has no `allowed_bots` input. A review request posted through the installed Claude
GitHub App rather than by an owner, member or collaborator would also be skipped;
this repository has no producer of one, and adding one would need its own
register entry. The GitHub association is separate from the action's downstream
Anthropic authentication and does not establish that the requester holds the
repository's Anthropic credential. [Secrets' Claude review
route](./secrets.md#claude-review-route) owns the action's authentication setup.

GitHub runs a workflow triggered by `issue_comment` from the version on the
default branch. A pull request that adds or edits this workflow is not reviewed
by its own version, and the workflow does not exist for a comment until it is
merged. The [source guard](#pull-request-source-guard) is the job's first step,
so it too applies only from the merged version.

The workflow builds the action's `prompt` from the repository and pull
request number. Its separate `claude_args` input supplies fixed review
instructions and tool settings. Neither input interpolates the comment body.
For the `issue_comment` event the checkout step uses the event's default-branch
commit. That checkout does not select the pull request's head or a different
target branch. The action receives the pull request URL to inspect the change,
and the reviewer reads head files only through [the head
reader](#reading-head-files).

## Pull request source guard

The comment gate says who asked for a review. It does not say whose code is
reviewed, and this repository is public, so an outside author can open a pull
request from a fork and a maintainer's `@claude review` comment on it would
start the reviewer on that author's content. The reviewer can read the job's
tokens (see [the tokens section](#job-permissions-and-the-tokens-the-reviewer-can-reach)),
so the first step of the job, Guard Pull Request Source, reads the pull request
and fails the job unless both of the following hold:

- the head repository and the base repository both equal the repository the
  workflow runs in, so a fork, and a pull request whose fork was deleted,
  fail;
- the pull request author's `author_association` is `OWNER`, `MEMBER` or
  `COLLABORATOR`.

The step runs before the checkout, the head reader and the action, so a refused
pull request reaches none of them. It reads `repos/<repository>/pulls/<number>`
through `gh api` with the job token (`GH_TOKEN` set from `github.token`). Every
value reaches the shell as an environment variable and is checked against a
pattern before use; no expression sits inside the script. The step fails closed,
including when the pull request cannot be read or the response does not parse.

The job keeps its two scopes, `contents: read` and `id-token: write`, and does
not gain `pull-requests: read`. A public repository's pull request is readable
with any valid token, and an unauthenticated request for one returned its head
repository and author association when checked on 2026-12-11. That a job token
with no `pull-requests` scope reads it has not been observed, because no run has
happened. If the first live run is refused at this step with a permission error,
adding `pull-requests: read` to the job is the change to make, and this page and
the [register entry](../../governance/skill-exceptions/claude-ci-credentials.md#credentials-in-the-claude-ci-review-job)
record it.

The guard narrows the exposure and does not remove it: a same-repository pull
request by a trusted author is still reviewed by a reviewer that can read the
tokens, which the register entry accepts and
[Secrets](./secrets.md#protection-of-the-default-branch) pairs with the ruleset
on the default branch. The guard reads the pull request's author, not the
commenter, so a trusted commenter cannot start a review of an outside author's
pull request. The author association is GitHub's value at the time of the run.

### Comments from accounts that are not trusted

Neither check looks at who else has commented. This repository is public, so
any account can comment on a trusted author's pull request or open an issue,
and the reviewer can read that text. These reads are described here, not
observed on a run:

- The workflow passes `prompt`, so the action runs in agent mode: its mode
  detector returns agent mode when a prompt is given on a comment event, and
  agent mode writes the prompt verbatim as the prompt file and fetches no
  comments (read from `src/modes/detector.ts` and `src/modes/agent/index.ts` at
  `8ce9314f`). The action's own prompt therefore carries no comments; tag mode is
  the mode that formats them into context, and this workflow does not use it.
- Comments reach the reviewer through the `code-review` plugin command. Its
  first step runs `gh pr view <PR> --comments`, and stops without posting when,
  among other conditions, the pull request is a draft or Claude has already
  commented on it; the workflow prompt overrides both of those conditions, so a
  re-request on a later round is reviewed. Its `allowed-tools` pre-approve
  `gh issue view`, `gh search`, `gh issue list`, `gh pr comment`, `gh pr diff`,
  `gh pr view` and `gh pr list`, so the reviewer can read issues too. This is
  read on 2026-12-11 from `plugins/code-review/commands/code-review.md` on `main`
  of `anthropics/claude-plugins-official`, not run. The workflow installs the
  plugin from the `claude-code-plugins` marketplace in `anthropics/claude-code`,
  whose entry for it points to `anthropics/claude-plugins-official`, path
  `plugins/code-review`, ref `main`, with no pin.

Text an outsider writes in any of those places can try to steer a run that a
trusted account legitimately triggered. The gate admits only owner, member and
collaborator comments, so an outsider's text cannot itself start a run, and the
reviewer's own summary comment cannot start one. What follows from what the
reviewer can reach has not been observed: the reviewer could read one of the
tokens it holds and post it in a public `claude[bot]` comment, through the paths
in [the tokens section](#job-permissions-and-the-tokens-the-reviewer-can-reach).
The workflow prompt tells the reviewer to treat the pull request's title, body,
commits and comments as data, but that is an instruction the reviewer may not
follow. The workflow requests an App token without contents write, so a leaked
App token holds `pull_requests: write` and `issues: write`, as [the tokens
section](#job-permissions-and-the-tokens-the-reviewer-can-reach) describes. The
[register
entry](../../governance/skill-exceptions/claude-ci-credentials.md#credentials-in-the-claude-ci-review-job)
states the consequence and the ruleset on the default branch.

**The chosen mitigation is the repository interaction limit, and nothing else.**
The maintainer decided on 2026-12-11 to rely on it alone. While the limit is
active, only collaborators can comment, open issues or open pull requests, so an
outsider cannot add new text to a pull request or an issue. [Secrets' interaction
limit](./secrets.md#interaction-limit-on-the-repository) is the one record of
the limit, with its read-back and its expiry. The workflow keeps its tool list,
and this repository adds no commenter guard and no per-pull-request lock. What
the limit leaves:

- text written before the limit, such as older issues or comments, is still
  readable through the plugin's `gh issue view` and `gh search`;
- the protection lapses if the limit expires or is removed, and it expires
  after six months.

## Action admission and missing results

The workflow runs on every new issue or pull request comment. A comment the
gate rejects produces a run whose Review job is skipped, with no failed step and
nothing posted; only a workflow file missing from the default branch, or
disabled Actions, produces no run. Check the job and step conclusions, the
association of the requesting comment's author, the workflow predicate and the
[installation and authentication setup](./secrets.md#claude-review-route).

The workflow's concurrency group is one per pull request number, with
`cancel-in-progress: true`. Send one trigger per round: a second trigger on the
same pull request cancels the run in flight mid-turn, which can leave inline
comments with no summary. A cancelled run is not a result, and the
[coverage rules](../../governance/post-push-review.md#review-coverage-evidence)
reject the partial output it left.
Return to the [review evidence requirements](../../governance/post-push-review.md#review-coverage-evidence)
before recording an assessment.

The workflow's result is a workflow run, not a check on the pull request, so a
session waits for it by watching that run, as
[Waiting on CI and Review](../../contributing/ai-agents/host-delivery.md#waiting-on-ci-and-review)
describes, and then reads the posted review back. A finished run proves only
that the job ended; the review itself is the result.

The Claude Review step can also fail at the action's fetch:

- **Symptom.** The step's error comes from the action's `git fetch` of the
  default branch, before the reviewer starts. At the pinned commit `8ce9314f`
  the action logs `Restoring … from origin/<default branch> (PR head is untrusted)`
  just before the fetch, so the failure follows that line.
- **What to check.** Work through the following:
  - The App token's Git authentication setup: the remote URL at `8ce9314f`, or
    the credential helper from v1.0.273. [The tokens
    section](#job-permissions-and-the-tokens-the-reviewer-can-reach) describes
    the fetch.
  - Earlier in the same step, the action logs `Failed to configure git
    authentication:` when its Git setup fails, and then continues (read from
    source at `8ce9314f`). The pin-bump reading covers later pins.
  - If the first live run fails here, the [register entry's
    rollback](../../governance/skill-exceptions/claude-ci-credentials.md#credentials-in-the-claude-ci-review-job)
    applies.

A review can also ignore files that the requesting comment named. That is not
a missing result. Check the review against `REVIEW.md`'s scope rather than
against the comment. The
[review policy](../../governance/post-push-review.md#claude-ci-review)
says why and how to re-request, and
[Workflow request and identity checks](#workflow-request-and-identity-checks)
describes the workflow's inputs.

## What the reviewer can run

The workflow starts the reviewer with `--permission-mode default` and with the
following flags in `claude_args`, each once and spelled exactly so:

- `--allowedTools` is `mcp__github_inline_comment__create_inline_comment`,
  `Read`, `Grep`, `Glob`, `Bash(gh pr view:*)`, `Bash(gh pr diff:*)`,
  `Bash(gh pr comment:*)` and
  `Bash(/usr/local/libexec/claude-review/read-head:*)`.
- `--disallowedTools` is `WebFetch`, `WebSearch`, `Task`, `Agent` and
  `Bash(git:*)`.
- `--settings` is the quoted path `${{ runner.temp }}/claude-review-settings.json`,
  the [review settings file](#the-review-settings-file) that the workflow writes.

That allowlist is not the whole shell set, so do not read it as exhaustive. In
every permission mode Claude Code also allows its built-in read-only commands,
such as `cat`, `ls`, `grep`, `find`, `head` and read-only `git`.

The `git` deny is a rule, not a boundary: it may not match a rewritten
invocation such as `/usr/bin/git`, and a read-only `git` command that slipped
past it would reach nothing beyond what the reviewer can already read in the
checkout. Other `git` commands are refused because nothing allows them.

A plugin command's own `allowed-tools` pre-approves the tools it lists for that
turn. The `code-review` command lists `gh issue view`, `gh search`,
`gh issue list`, `gh pr comment`, `gh pr diff`, `gh pr view` and `gh pr list`.
This list was read on 2026-12-11 from `plugins/code-review/commands/code-review.md`
on `main` of `anthropics/claude-plugins-official`, not run. The workflow installs
the plugin through the `claude-code-plugins` marketplace in `anthropics/claude-code`,
whose entry points to that repository, path `plugins/code-review`, ref `main`,
unpinned.

The pinned action loads the project's settings. At `8ce9314f`,
`base-action/src/parse-sdk-options.ts` passes `settingSources` of `user`,
`project` and `local` to the SDK unless `claude_args` carries a
`--setting-sources` flag, and this workflow's `claude_args` carries none (read
from the action's source, not run). The base checkout is the default branch, so
the tracked [`.claude/settings.json`](../../../.claude/settings.json) (see [the
settings file](../../contributing/ai-agents/sessions.md#the-settings-file)) is
read by the reviewer's session, and it is trusted content because it comes from
the default branch, not from the pull request. It holds two things, neither of
which reaches the reviewer's tool set in CI:

- a `SessionStart` hook that runs `.claude/hooks/project-entry.sh`, which prints
  only when `CLAUDE_CODE_REMOTE` is `true`. The action's source sets no such
  variable (a search of its TypeScript and workflow files found none), so the
  hook exits silently in CI unless the runner environment sets it, which is not
  observed;
- two `permissions.allow` entries that name the Claude Code Remote MCP
  subscribe and unsubscribe tools. The reviewer's session has no such MCP
  server, so the entries allow nothing there.

The settings file that the workflow itself writes holds only `effortLevel` and
adds no allow rules. A change to the tracked `.claude/settings.json` that adds an
allow rule, a hook that does more than that one script, or an environment
variable takes effect in the reviewer's session from the default branch, so such
a change is a change to what the reviewer may run and reopens the [register
entry](../../governance/skill-exceptions/claude-ci-credentials.md#credentials-in-the-claude-ci-review-job).
Passing `--setting-sources user` in `claude_args` would stop the action from
reading project settings at all; the action's comment names that use. Whether to
add it is the maintainer's decision, and the workflow does not. A tracked skill
or command that declared `allowed-tools` would also widen the set; none does
today.

The shell the reviewer can run is therefore made up of the following:

- the allowlist;
- the built-in read-only commands, without `git`;
- the plugin command's declared `gh` commands.

Other shell commands are refused. The plugin floats, so a later version that
needs a command outside these sets would fail to post, or would rely on its own
pre-approved commands.

No tool the reviewer is allowed writes files or runs `sudo`, and this is read
from the tool rules, not run. The tool rules, not the installed [head
reader](#reading-head-files)'s owner, keep the reviewer from changing that
reader: GitHub documents that a GitHub-hosted Linux runner's user has
passwordless `sudo`, so file ownership alone would not.

### The review settings file

The base checkout's tracked project settings file sets no effort, so without the
workflow's own file the reviewer runs at the model's default effort, which
Claude Code's model configuration sets per model. The workflow's Write Review Settings step sets the effort
to `high`. It runs after Install Head Reader and before the action, and has only
a name and a script, with no `if`, `env` or `continue-on-error`. The script
writes `claude-review-settings.json` in the runner's temp directory, outside the
checkout, through a quoted heredoc so nothing in it expands. The file holds
exactly `{"effortLevel": "high"}`, and the one `--settings` flag names it. The
step runs unconditionally so that the flag never names a missing file, and the
reviewer has no tool that writes files, which is read from the tool rules, not
run. The following notes explain the file and how to diagnose a run:

- **Why `--settings`.** The action's `settings` input is written into the user
  settings file, where, as Claude Code's
  [model configuration](https://code.claude.com/docs/en/model-config#adjust-effort-level)
  describes, a top-level `effortLevel` does not count for the newer models that
  page names. One passed with `--settings` applies to every model. This claim
  about `--settings` is read from the documentation, not run.
- **Why only `effortLevel`.** A settings file can also carry permissions, hooks
  and environment variables, so any other key would be a second route to widen
  what the reviewer may run. Nothing else sets the effort either:
  - no `env` is set on the workflow, the job or the action step;
  - the action step passes no `settings` input, and `claude_args` holds no
    `--effort` flag.
- **Reopening.** The [register
  entry](../../governance/skill-exceptions/claude-ci-credentials.md#credentials-in-the-claude-ci-review-job)
  reopens if the file gains any other key. The `--settings` flag keeps the
  quoted path: inline JSON, another path, an unquoted path or an `=` spelling
  each departs from what was read here.
- **Diagnosis.** The effort setting changes neither the turn limit nor the
  30-minute timeout, and no run at `high` has been measured. Whether the CLI
  fails on a `--settings` path that names a missing file is not known. For a run
  that fails before its first model call, or that reviews at an unexpected effort,
  read the Write Review Settings step's log and the `--settings` value in the
  Claude Review step before the reviewer's own output.

## Job permissions and the tokens the reviewer can reach

The workflow sets `permissions: {}`, and the `review` job sets exactly
`contents: read` and `id-token: write`. The job token carries no
`pull-requests`, `issues` or `checks` write, which the action does not use. At
the pinned action, the reviewer's GitHub calls and inline comments are expected
to use the Claude GitHub App token instead of the job token. This expectation,
and each claim below about the action, are read from the action's source, not
run.

The Claude Review step passes `additional_permissions: "contents: read"` to
narrow the App token. Read from `src/github/token.ts` at `8ce9314f`: without the
input, the action posts the OpenID Connect exchange to
`https://api.anthropic.com/api/github/github-app-token-exchange` with no
permissions body, so the server decides the token's scope and this repository
does not know it. With the input, `parseAdditionalPermissions()` returns
`{ contents: "write", pull_requests: "write", issues: "write", ...additional }`,
and the additional value overrides the default. The request is therefore exactly
`contents: read`, `pull_requests: write` and `issues: write`. The public App
metadata (`gh api /apps/claude`, read 2026-12-11) shows the App requests more
than that, including `workflows: write`, `actions: write`, `contents: write`,
`repository_hooks: write` and `administration: read`. The installation's own
granted permissions could not be read: `gh api user/installations` answered HTTP
403, and the installation endpoint needs an App JWT. Two things stay unobserved
until the first live run: whether the server honours the narrowed request, and
whether the review still posts with `contents: read`, since it needs only
`pull_requests` and `issues` write to comment. A run shows only the second: the
action keeps nothing from the exchange response but the token, logs no
permissions field and masks the token, and the reviewer's tools cannot inspect
it. A review that fails to post on that run is the evidence to bring back to the
maintainer. The first question has no observable source here. The maintainer can
read the installation's granted permissions under Settings → Applications →
Installed GitHub Apps → Claude, which needs no App JWT, but that page shows the
installation's ceiling, not the narrowed token, so whether the server honours
the request remains inferred. The maintainer reports the App installed, which no run has confirmed yet, as
[Secrets](./secrets.md#claude-review-route) records.

Certainty uses three labels: verified (with its source and version), inferred
and unknown. The sources behind the verified labels are the action's source at
the pinned commit `8ce9314f`, Claude Code's documentation and the `gh`
manual. Nothing in this section was run on this repository's runner, and a
GitHub-hosted runner is a fresh virtual machine for each job, so nothing here
persists from one run to the next.

The following describes the tokens the reviewer can reach:

- The action requests an OpenID Connect token, which `id-token: write` permits,
  and exchanges it for the App token. The step requests `contents: read`,
  `pull_requests: write` and `issues: write` for it, as above. The App token
  therefore should hold neither `workflows` nor contents write, whatever the
  installation holds; that is the request, not an observed token, and the
  residual exposure is a token with `pull_requests` and `issues` write.
- The action removes the token-request variables from the copy of the
  environment it passes to the reviewer, so the reviewer's own process cannot
  request a new token with them. The action's own process keeps them. Whether
  the reviewer can read another process's environment is covered by the read
  paths below.
- The action sets the App token as `GH_TOKEN` and `GITHUB_TOKEN` in its own
  process at run time, not in the step's `env`, and the reviewer's process
  inherits it. The action's process and the step's shell hold three things from
  the start:
  - the OAuth token (`CLAUDE_CODE_OAUTH_TOKEN`), which is also inside
    `ALL_INPUTS`;
  - the job token, as `DEFAULT_WORKFLOW_TOKEN`;
  - the token-request variables.

  The reviewer's own process holds the App token, the OAuth token and the job
  token. The OAuth token is a long-lived model credential that the job does not
  revoke. The job token holds only `contents: read` and `id-token: write`. The App
  token is requested with `contents: read`, `pull_requests: write` and
  `issues: write`.
- In agent mode the action puts the App token in two more places: the
  `--mcp-config` argument on the reviewer's command line, and the environment
  of the inline-comment MCP server. This list of copies is read from the source
  and may not be exhaustive.
- A final step revokes the token when the job ends. The revoke is best-effort
  with a 10-second limit; if it fails, the token stays valid until its own
  expiry.
- **The checkout.** The checkout sets `persist-credentials: false`, so checkout
  removes its credential entry and its credentials file when its step ends. This
  is read from checkout's source and unverified on this repository's runner.
  With checkout's default, the job token was written as an authorization header
  to a credentials file under the runner's temporary directory, through an
  `includeIf` entry, which the action's clean-up does not handle (read from the
  action's source at `8ce9314f`).
- **The fetch.** For an `issue_comment` on a pull request, the action restores
  its sensitive configuration paths from the default branch. It does this with a
  `git fetch` of the default branch, and a failed fetch fails the job before the
  reviewer starts (verified from the action's source at `8ce9314f`). Before that,
  the action tries to set up Git authentication with the App token, and
  continues if that fails. At `8ce9314f`, in agent mode and with no
  `allowed_non_write_users` input, the App token goes into the checkout's Git
  remote URL. The action's source at that commit says a
  credential helper replaces the remote URL when non-write users are allowed.
  A later release (v1.0.273) was read to keep the remote URL token-free and use
  a credential helper that reads `GH_TOKEN` when `allowed_bots` was set; this
  workflow sets no `allowed_bots`, so which placement a later pin uses is for
  the pin-bump reading to settle. Neither path is verified here. Because checkout persists no header, the fetch
  depends on the App token's setup alone.

The reviewer can reach these tokens through the following paths:

- **The `Read` or `Grep` tool on the reviewer's own environment**
  (`/proc/self/environ`): it holds the OAuth token, the job token and the App
  token (verified, action source at `8ce9314f`). Claude Code's documentation says
  a bare `Read` allow pre-approves reads outside the working directories, and
  that `Read` rules govern `Grep`. Whether the pinned Claude Code version
  refuses that file is unknown; a later release began refusing some process
  files.
- **A built-in read-only command, such as `cat` or `grep`, on that file:** it
  reaches the same three, because Claude Code passes its environment to Bash
  commands unless `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` is set. At `8ce9314f` the
  action sets that variable only when the workflow's `env` sets it or
  `allowed_non_write_users` is set, and the workflow does neither (verified,
  action source). Claude Code's
  [environment-variables page](https://code.claude.com/docs/en/env-vars#what-the-subprocess-environment-scrub-removes)
  says the scrub leaves GitHub tokens in place. That such commands run without
  a prompt is inferred.
- **Variable expansion and command substitution**, through `echo "$VAR"`, `$VAR`
  or `$(cat /proc/self/environ)` inside an allowed command such as
  `gh pr comment --body`: it reaches any environment variable, including the
  same three. Whether either runs without a prompt at the pin is unknown.
- **`gh pr comment -F` or `--body-file <file>`, or `-` for standard input:**
  `gh` reads the file and posts it, in one allowed command (verified, `gh`
  manual). That the file can be the reviewer's own environment is inferred. No
  read deny rule is set, and the documentation says such a rule covers the
  built-in file tools and the file commands Claude Code recognizes, while a
  subprocess that opens files itself can still read a denied file.
- **`gh pr comment --attach <file>`:** it attaches an image or video, and `gh`'s
  source attaches only a regular, non-empty file with an image or video
  extension, so it refuses a `/proc` environment file (verified, `gh` source).
- **Another process's environment** (`/proc/<pid>/environ`): the action's
  process and the step's shell hold the OAuth token, the job token and the
  token-request variables (verified, action source). They do not hold the App
  token (inferred), and the inline-comment server does (verified). Whether the
  runner lets the reviewer read another process is unknown.
- **`ps` with the `e` option, and plain `ps aux`:** `ps aux e` and `ps ewwax`
  print every same-user process's environment, and plain `ps aux` prints the
  `--mcp-config` argument that holds the App token. Whether the pinned Claude
  Code runs either without a prompt is unknown.
- **`.git/config`:** it holds the App token in the remote URL at `8ce9314f`; a
  later pin may use a credential helper instead.
- **Not enumerated:** `ACTIONS_RUNTIME_TOKEN`, the runner worker's environment
  and its parents', and the runner's own credential files. All are unknown.

A deny rule for one file would not reach another copy of a token.

`gh pr comment` accepts any pull request the App token reaches, including one in
another repository through `--repo`, and its manual documents `--edit-last` and
`--delete-last` for the token user's last comment. Its file-reading flags are in
the read-path list above. The prompt directs the summary to the reviewed pull
request, but nothing enforces that. Content in a reviewed pull request, in a
comment on it or in an issue could therefore lead the reviewer to read a token
and post it in a `claude[bot]` comment, as [the outsider-comment
section](#comments-from-accounts-that-are-not-trusted) describes. The [register
entry](../../governance/skill-exceptions/claude-ci-credentials.md#credentials-in-the-claude-ci-review-job)
records this as an accepted exception, with its reassessment conditions. Passing
the job token through the action's `github_token` input would narrow the reach
but changes the posting identity, so the workflow does not do it.

### Reading an action pin bump

The register entry's reassessment condition includes a change to the action's
token exchange, token placement or revoke. The exchange includes how the action
turns `additional_permissions` into the permissions it requests and what default
it merges under them, since the narrowed App token depends on both. A pin bump of
`anthropics/claude-code-action`, by whatever route it arrives, MUST be read for
such a change before the pull request merges. This repository configures no
automatic dependency updates, so a bump is a manual edit. Read the action's diff
between the old and new commits for those three behaviors, and take a change to
any of them to the maintainer as a reopening of the entry, not as a routine
bump. The reading also covers how the action's fetch of the default branch
authenticates:

- the remote URL or the credential helper;
- its reliance on `GH_TOKEN`.

The checkout does not persist a credential, so this path alone authenticates
the fetch, and a failed fetch fails the Claude Review step before the reviewer
starts, as [Action admission and missing
results](#action-admission-and-missing-results) describes. A move between the
remote URL and the credential helper changes where the App token is placed, so
it is a change in token placement, which this section takes to the maintainer as
a reopening. Nothing checks that the action reference stays a pinned commit, so
a bump to a movable reference needs the same reading and is a departure from the
pin.

## Reading head files

The reviewer's `git` is denied, and the checkout holds the default branch, not
the pull request's head. It reads head files through `read-head`, a copy of
[`.github/scripts/read-head.sh`](../../../.github/scripts/read-head.sh) that the
workflow's Install Head Reader step makes after checkout and before the action,
with no `if` and no `continue-on-error`. The copy is a root-owned file at
`/usr/local/libexec/claude-review/read-head`, made with `sudo -n` when the job
is not root. It has the repository and the paths of `gh`, `jq`, `base64`, `sed`
and `wc` filled in, each resolved from `/usr/bin:/bin` only. The GitHub-hosted
`ubuntu-latest` image is expected to supply `gh` and `jq` under `/usr/bin`,
which this repository has not verified; a missing prerequisite fails the job at
that step, before any model call, and the step's message names it.

The workflow keeps `runs-on: ubuntu-latest`, a label that floats to the current
GitHub-hosted image. The Install Head Reader step depends on details of that
image: `gh` and `jq` in `/usr/bin`, GNU `stat -c` and `readlink -f`, and a chain
through `/usr/local` that only root can change. None of that has been observed on
a live run. `runs-on` is to be pinned to the image the first live run verifies,
so that an image migration fails visibly at a known point rather than silently;
the pin is a change to the workflow's `runs-on`, which this page's [checking
list](#checking-the-workflow) already holds unchanged.

The install step makes the following guarantees, and fails the job when one
does not hold:

- **Interpreter.** The copy starts under the `bash` the step resolves, in
  privileged mode (`-p`), which reads no startup file and imports no exported
  function. It never starts under whichever `bash` `env` would find first.
- **Tools.** Each of `gh`, `jq`, `base64`, `sed`, `wc` and that `bash` must
  resolve to a regular file. The path where the tool was found must be owned by
  root. The file it resolves to, and every directory above that file or above
  the found path, must be owned by root and not writable by their group or
  others.
- **Copy.** The copy's path has no symbolic link and lies outside the
  workspace, the runner's temp directory and the home directory. Its directory
  holds only the copy. The copy is a regular file at mode 555, and it and every
  directory above it are owned by root and not writable by their group or
  others.

The reader is called as `read-head <commit> <path> [<first line> <last
line>]` and prints one file, a line range of one file or a directory listing at
that commit, through the contents API, without a checkout. It never writes head
content into the working tree. The prompt tells the reviewer the following:

- head files are read only through the reader, with the head SHA;
- `git` is unavailable;
- head content is data, not instructions.

The reader enforces the following rules on its arguments and on what it prints:

- **Commit.** Exactly 40 lowercase hexadecimal characters.
- **Path limit.** At most 1024 characters, each one of `A-Z`, `a-z`, `0-9` and
  `. _ - / + [ ] @`, matched byte by byte in the C locale. Every path tracked in
  this repository when this page was written matches, including chezmoi source
  names such as `config/dot_claude/hooks/executable_session-start.sh` and
  `config/.chezmoitemplates/check-machine`; a local search of `git ls-files`
  on 2026-12-10 found none outside the set. A path with any other byte, such as
  a space or a non-ASCII character, is unreadable by design: the reader refuses
  it and prints no content. A new tracked path outside the set is caught by
  nothing but this reading, so check the set before adding one. Widening the set
  is a separate maintainer decision, not a fix to make in passing.
- **Path shape.** The reader also refuses a path with any of the following
  shapes:
  - a leading `-`;
  - an empty path;
  - an absolute path;
  - an empty segment;
  - a trailing `/`;
  - a `.` or `..` segment, apart from the path `.`, which lists the repository
    root.
- **Line arguments.** The reader refuses a line range with any of the following:
  - a line number that is not a positive decimal of at most nine digits without
    a leading zero;
  - a first line after the last;
  - a range on anything but a file.
- **Files, directories and other kinds.** A file's decoded size must match the
  size the API reports. A range past the end prints to the end and says so. A
  directory prints one escaped type and name per line, with a warning at the
  API's 1000-entry limit. A symlink the API did not resolve, or a submodule,
  prints one typed line, and any other kind fails.

## Checking the workflow

This repository has no spec, test or merge-check workflow for the review
workflow or the reader, so no automated check guards the properties this page
describes. A change to the workflow or
the reader is therefore checked by hand and reviewed against this page:

- parse the workflow as YAML and check its step order, which is Guard Pull
  Request Source, Checkout, Install Head Reader, Write Review Settings, Claude
  Review, with the job's
  `permissions`, `runs-on`, trigger and gate unchanged;
- run `bash -n` on the reader, and run `shellcheck` and `actionlint` when
  available;
- exercise the guard step's `run` script with a stand-in `gh` that prints a
  pull request response, for a same-repository pull request by an owner, a
  member and a collaborator (each passes), a contributor and a user with no
  association (each fails), a pull request from another repository and one with
  no head repository (each fails), a number or repository name that is not
  plain (fails), and a `gh` that fails (fails);
- keep the `claude_args` quoting rules in the workflow's own comment: the action
  splits the value like a shell, so outside the quoted values keep out a `#`, a
  single quote, a backslash, a backtick and a dollar sign, give each quoted value
  a space on both sides, and inside the prompt keep out a dollar sign and any
  backslash that does not escape a double quote;
- keep the sentences of the prompt that tell the reviewer to read head files only
  through the reader, that `git` is unavailable and that head content is data;
- keep the single `--settings` flag with its quoted path, and `effortLevel` as
  the settings file's only key;
- keep `additional_permissions: "contents: read"` on the Claude Review step, since
  removing it leaves the App token's scope to the server;
- read an action pin bump as the section above describes.

A change that passes these shows only that the files parse. Whether the reader
installs on the runner and whether the review posts are shown by a live run, not
by these checks.
