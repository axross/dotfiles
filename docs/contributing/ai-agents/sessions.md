---
type: "Architecture"
title: "Agent Sessions"
description: "Select the intended checkout and understand the settings file, the project-entry hook, how the global session-start hook supplies mise, telemetry tags and the Claude Code subagent definitions."
---

# Agent Sessions

How contributors select this checkout and enter its change workflow, the
settings file a Claude Code session reads and how its copy is made, the
project-entry hook, how mise reaches a local session, telemetry tagging, and the
Claude Code subagent definitions: their pins, deny list, posting condition,
missing-definition rule and delegation.

The `.claude/` and `.codex/` directories at the repository root are repository
files for work on this checkout. They sit outside the chezmoi source root that
[`.chezmoiroot`](../../../.chezmoiroot) selects, so applying configuration never
deploys them to a home directory. The home-directory Claude files are a separate
set, owned under `config/dot_claude/`.

## Starting in the Intended Checkout

The launcher or task author MUST identify the intended checkout before change
planning, assignment or edits. The checkout is the chezmoi source directory,
`~/.local/share/chezmoi` on the maintainer's machines, which `chezmoi cd`
enters. If several checkouts are plausible, resolve that choice first.
Instructions inside an undiscovered child checkout cannot select it for a
session started in its parent.

From the checkout root, select that directory in the host's project launcher,
or enter it before launching the agent with the host's usual launch procedure:

```bash
chezmoi cd
```

At that root, use the host's normal project discovery of the scoped
[`AGENTS.md`](../../../AGENTS.md), or supply the initial-task text below when the
host does not load it. The actor follows its routed guidance before
planning, assigning or editing, including when the task names a skill. `AGENTS.md`
routes Professional Behavior, Loop Engineering, Multiagent Orchestration and
[Change delivery](../change-delivery.md); do not wait for a Loop Engineering
slash command. This checkout's Codex role definitions are in
[`.codex/agents/`](../../../.codex/agents), whose availability still depends on
the host loading the selected project.

From the parent directory, either select the child checkout in the launcher
before starting, or include the following text in the **initial task**, replacing
the absolute path and final task line. Supply it before the actor needs any
instruction or role definition in the child checkout:

```text
The intended checkout is /absolute/path/to/chezmoi-source. Enter that checkout
and read its AGENTS.md and any scoped instructions. For configuration,
documentation or agent-setup changes, before planning, assignment or edits,
follow its routed Professional Behavior, Loop Engineering, Multiagent
Orchestration and Change delivery guidance within the actual host instruction
hierarchy and tool usage conditions. For a new change, enter the existing
change loop. For an issue continuation or expanded scope, first follow the
"Retrieve state on resume" procedure in
docs/contributing/ai-agents/run-state-checkpoints.md and its plan-revision
guidance. Preserve existing work. A standalone read-only question stays outside
the change gates.
Task: <describe the change, named skill request, issue continuation or question>
```

This text supplies project entry, not approval or an operation grant.
Continuations follow
[Retrieve state on resume](./run-state-checkpoints.md#retrieve-state-on-resume);
the selected host's instruction hierarchy and tool conditions continue to
govern every action.

## The Settings File

[`.claude/settings.example.json`](../../../.claude/settings.example.json) is the
one Claude Code project settings file this repository commits. It registers the
[project-entry hook](#the-project-entry-hook), sets the session's default
reasoning effort, tags telemetry, and pre-approves the two pull request
activity subscription tools. It registers no format or check hook, because this
repository has no formatter or linter, and no dependency-install step, because
it has no dependencies to install. A session reads it as `.claude/settings.json`,
which is gitignored, so every checkout holds its own copy and something has to
make that copy. `.claude/settings.local.json`, also gitignored, stays a
contributor's own overrides; no script in this repository writes it.

Make the copy once per checkout, from the checkout root. The command leaves an
existing copy alone:

```bash
[ -e .claude/settings.json ] || cp .claude/settings.example.json .claude/settings.json
```

A copy does not follow later changes to the example.
`cmp .claude/settings.example.json .claude/settings.json` shows the difference.
To copy again, reconcile any local edits first, then run
`cp .claude/settings.example.json .claude/settings.json`, which replaces the
copy. The settings are read at session start, so a change reaches only the next
session.

Without the copy, a session has no project settings: no project-entry hook, no
default effort, no telemetry tagging and no pre-approved subscription tools. To
check, run `ls .claude/settings.json` at session start, or open `/status` in a
local terminal and read its setting sources.

### Where the copy takes effect

Per Claude Code's documentation of
[settings in cloud sessions](https://code.claude.com/docs/en/settings#settings-in-cloud-sessions),
a cloud session reads `.claude/settings.json` only when the file is part of the
clone and the session has exactly one repository, outside a project's threads.
A cloud session starts without the gitignored copy, and this repository has no
cloud setup script that makes it, so treat the settings file as a local-session
file here. The reminder the project-entry hook prints is therefore unavailable
in a cloud session unless its environment makes the copy; that is unverified in
this repository and no cloud environment is configured by it.

A git worktree is a fresh checkout, so a worktree made with `claude --worktree`
or by a subagent starts without the gitignored copy, per
[Claude Code's worktree documentation](https://code.claude.com/docs/en/worktrees#copy-gitignored-files-into-worktrees).
This repository commits no `.worktreeinclude`. Whether the copy reaches a
subagent's worktree is unverified here; run the copy command from the worktree
root when a session there needs the settings.

`~/.claude/settings.json` is a different file: the home-directory settings that
`config/dot_claude/settings.json.tmpl` generates, unaffected by the project copy.

## The Project-Entry Hook

[`.claude/hooks/project-entry.sh`](../../../.claude/hooks/project-entry.sh) is
the one command the copy registers on `SessionStart`. It prints one pointer to
`AGENTS.md` and its routed guidance, including loading both the Loop Engineering
and the Multiagent Orchestration bodies before planning, assignment or edits for
a change, without running any setup. It exits quietly unless
`CLAUDE_CODE_REMOTE=true`, because a local session already receives the
agreement through `~/.claude/CLAUDE.md` and the checkout's own `CLAUDE.md`, so
the reminder serves only a cloud session.

The registration has no matcher. The
[hook reference](https://code.claude.com/docs/en/hooks#sessionstart) lists these
events, all of which invoke the script:

- `startup`: a new session.
- `resume`: resuming a session.
- `clear`: `/clear`.
- `compact`: automatic or manual compaction.
- `fork`: forking a session.

The reminder names `AGENTS.md` rather than `CLAUDE.md` on purpose.
`CLAUDE.md` imports `AGENTS.md`, which is a Claude Code mechanism; a host that
does not resolve imports would read the literal import line instead of the
working agreement. Registering the hook does not establish that a host
dispatched it or that an actor received and followed the reminder.

Check the script from a shell, with and without the variable:

```bash
bash -n .claude/hooks/project-entry.sh
.claude/hooks/project-entry.sh
CLAUDE_CODE_REMOTE=true .claude/hooks/project-entry.sh
```

The first prints nothing and the second prints the reminder.

### How a local session gets mise

This repository's tools (`chezmoi`, `gh`, `node`, `jq` and the rest of the mise
definitions) come from mise, and the Bash tool of Claude Code re-exports a fixed
`PATH` that omits mise's shim directory. The project settings do not handle
that. The home-directory settings do: its `SessionStart` hook,
[`session-start.sh`](../../../config/dot_claude/hooks/executable_session-start.sh)
(deployed to `~/.claude/hooks/session-start.sh`), appends mise's shim activation
to `$CLAUDE_ENV_FILE` once per session. When a mise-managed tool goes missing
mid-session, check that hook before anything else, as
[`CLAUDE.md`](../../../CLAUDE.md) says. A session on a machine without that
hook, such as a cloud session, has no mise unless its own environment provides
it; the project-entry hook installs nothing.

## Telemetry Tagging

[`.claude/settings.example.json`](../../../.claude/settings.example.json) carries
an `env` block setting two OpenTelemetry variables, so this project's usage
separates from every other repository sharing an account. The tags matter only
if you export Claude Code metrics to a backend; this repository runs no metrics
backend, so nothing here reads them. They take effect
through the copy that [The Settings File](#the-settings-file) describes.
`OTEL_RESOURCE_ATTRIBUTES` stamps `repository=dotfiles` onto the resource Claude
Code exports; `OTEL_METRICS_INCLUDE_ENTRYPOINT` adds the session's launch
surface to metric datapoints. They are two mechanisms rather than one — the
resource describes what is emitting, the datapoint attribute describes one
emission — and only the first is a resource attribute. The example configures
no other telemetry setting — no endpoint, no credential, no
`CLAUDE_CODE_ENABLE_TELEMETRY` — so a contributor who has never set telemetry
up sees no behavior change from it.

Verifying a change to that block is the catch: Claude Code does not pass `OTEL_*`
variables to the subprocesses it spawns, so `echo $OTEL_RESOURCE_ATTRIBUTES`
inside a session prints nothing even when the exporter holds the value. Confirm
it in the metrics backend instead, against a session started **after** the
change — an already-running session read its configuration at startup.

The example also contains `permissions.allow` entries for
`mcp__claude-code-remote__subscribe_pr_activity` and
`mcp__claude-code-remote__unsubscribe_pr_activity`: the subscription tools, and
no scheduling tool. These are tool-permission rules, subject to Claude Code's
[permission precedence](https://code.claude.com/docs/en/permissions), and a
permission rule is not a grant: it is not standalone evidence of live
availability, human adoption, or a scoped operation grant. The example
pre-allows no scheduling tool, which matches the explicit-permission rule in
[Loop Engineering's Waiting Bound](../../../.agents/skills/loop-engineering/references/post-push-review.md#waiting-bound).

## Subagents

[`.claude/agents/`](../../../.claude/agents) holds this repository's three
Claude Code definitions, and [`.codex/agents/`](../../../.codex/agents) holds
their Codex counterparts, described in
[Use Codex subagents](./host-delivery.md#use-codex-subagents). They are not
skills: the skills CLI never carries them, and they never appear in
`skills-lock.json`. Their frontmatter configures Claude Code. An edit to one
definition of a role is made to its other definition in the same change, and
only when the maintainer decides to change it: each of the six files stays
byte-identical to the revision adopted from the maintainer's other project. The
two are not identical: [AGENTS.md lists the differences](../../../AGENTS.md#differences-between-the-two-definitions),
which include the Codex `reviewer`'s missing approve-or-request-changes
prohibition, "Start and message no other actor" paragraph and post-push posting
exception, the Claude Code `investigator`'s missing closing "do not commit, push,
post, or publish" sentence, the Claude Code `disallowedTools` front matter that
the host enforces against the Codex `sandbox_mode` request, and each host's own
enforcement wording. That page also records the lines the adoption removed. A
decision that changes a file updates that list.

| Role | Claude Code definition | Model and effort | Use |
| ---- | ---------------------- | ---------------- | --- |
| Reader | `investigator` | `sonnet`, `high` | One conclusion from a large payload, with a locator. |
| Writer | `implementer` | `sonnet`, `high` | An implementation whose plan and decisions are settled. |
| Reviewer | `reviewer` | `sonnet`, `xhigh` | Plan review, pre-push review and, only when assigned so, an alternative post-push review. |

`implementer.md` is the worker for eligible implementation and verification
assignments. It declares `model: sonnet` and `effort: high` to avoid inheriting
a more expensive session configuration; that declaration alone does not verify
what a worker ran. It states its delivery boundary — it creates cohesive local
commits, and pushing and publishing belong to whoever asked — in its own prose
rather than by withdrawing a tool.

`reviewer.md` is the reader for plan review and the pre-push review and, under
an assignment that names it so, the alternative post-push review of the
[Claude Code review subagent](../../governance/post-push-review.md#alternative-claude-code-review-subagent),
which is one more use of this definition, not a fourth definition. It declares
`model: sonnet` and `effort: xhigh`; the declaration alone does not verify what
a reviewer ran. The definition denies exactly two things, editing and spawning,
which are the Edit, Write, and NotebookEdit tools and the Agent tool, and
nothing else. Widening that deny-list is the tempting mistake and MUST be
resisted: judging a change means confirming what was asked and not only what was
written, which reaches the issue, the plan's artifacts, and the documentation
behind a factual claim. A reviewer that cannot reach one of those does not fail
to start — it returns a report short by exactly those checks, and an
under-equipped review reads exactly like a clean one. The denial covers editing
tools and nested spawning, not every possible shell write. Without an assignment
as a round's post-push review of a named pull request (see
[Review terms](../../governance/post-push-review.md#review-terms)), it returns
its report privately and posts nothing; with one, it posts exactly one
COMMENT-type review. In either use it starts and messages no other
actor, except to return its result to its caller. Of these limits, only the
denial is one Claude Code documents enforcing; every other limit is
instruction-only for every instance, and
[the delivery grant](../../governance/change-authority.md#authorizing-delivery-operations)
owns that list. Which instance counts as a post-push review is stated under
[Not counted](../../governance/post-push-review.md#not-counted), and the
default route is the [Claude CI review](../../governance/post-push-review.md#claude-ci-review),
which does not use this definition.

`investigator.md` is the reader for a payload the main actor needs only one
conclusion from — a log, a long thread, a wide search across files or history,
a file tree — so that payload never enters the main actor's own context. It
returns a conclusion and a locator precise enough to go back to the source,
never the payload itself, which is what keeps the read cheap on the caller's
side. Like the reviewer, it denies editing and spawning; it decides nothing the
material does not itself settle, sending an unresolved judgment call back to
whoever asked. How a caller words an investigator assignment is under
[Investigator assignments](./host-delivery.md#investigator-assignments).

The Claude Code `model` and `effort` values are the ones these definitions carried
before the change loop was adopted; no value changed.

### Missing definitions

If a definition is missing, qualify any alternative against the actual host and
assignment before using it. Direct reading or implementation can be a permitted
fallback, but the main actor cannot replace a missing plan or pre-push reviewer
with self-approval. Record the unavailable checkpoint and preserve the
post-push review gate. On Claude Code, a missing `reviewer`, or one whose spawn
the host refuses, leaves the post-push gate unmet only when the explicitly
selected route uses that child. The default
[Claude CI review](../../governance/post-push-review.md#claude-ci-review) is
assessed independently; a missing child does not select or replace it. The
[review subagent's rules](../../governance/post-push-review.md#alternative-claude-code-review-subagent)
state that route's no-substitute rule. The route's spawn rules are in
[Review Terms](../../../.agents/skills/loop-engineering/references/review-workflow.md#review-terms),
[Delegation Matrix](../../../.agents/skills/multiagent-orchestration/references/subagent-delegation.md#delegation-matrix)
and the post-push review policy's
[Not counted](../../governance/post-push-review.md#not-counted) section, and
[Host Mechanics](../../../CLAUDE.md#host-mechanics) states the spawn call's
`isolation: worktree`.

### Delegate to the configured subagents

The maintainer's standing request in [`AGENTS.md`](../../../AGENTS.md) is
delegation to the configured subagents. It applies within the host-acceptance
rule in
[Claude Code's project-specific mechanics](../../../CLAUDE.md#project-specific-mechanics).
Which work goes to which actor follows
[Multiagent Orchestration's delegation matrix](../../../.agents/skills/multiagent-orchestration/references/subagent-delegation.md#delegation-matrix),
which grants no authorization. Its actors map to this project's agents:

- Driver: the main agent.
- Reader: `investigator`.
- Writer: `implementer`.
- Reviewer: `reviewer`.

Use the matrix's exact-lookup and short-edit exceptions rather than making a
second allocation table here. Orchestration owns
[assignment qualification](../../../.agents/skills/multiagent-orchestration/references/subagent-delegation.md#checkpoint-qualification),
[briefs and results](../../../.agents/skills/multiagent-orchestration/references/implementation-package.md),
[review-child permissions and lifecycle](../../../.agents/skills/multiagent-orchestration/references/review-sessions.md)
and [role reporting](../../../.agents/skills/multiagent-orchestration/references/role-reporting.md#model-and-effort-certainty).
Loop selects each review route; apply child procedures only when that route
creates a child.

[Subagents Before the Plan Gate](../../../CLAUDE.md#subagents-before-the-plan-gate)
and
[Confirming Delivery at the Plan Gate](../../../CLAUDE.md#confirming-delivery-at-the-plan-gate)
in `CLAUDE.md` own how a Claude Code run secures a spawn's explicit-request
condition.
