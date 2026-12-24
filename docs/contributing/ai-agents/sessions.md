---
type: "Architecture"
title: "Agent Sessions"
description: "Select the intended checkout and understand the committed settings file, the project-entry hook, how the global session-start hook supplies mise, why the managed Claude settings allowlist the visual-deliverable tools, why the deployed visual-deliverable guidance is split by host and where subagent reference material lives."
---

# Agent Sessions

How contributors select this checkout and enter its change workflow, the
settings file a Claude Code session reads, the project-entry hook, the
visual-deliverable tools that the home `~/.claude/settings.json` allowlist
(generated from `config/dot_claude/settings.json.tmpl`) covers, why the deployed
visual-deliverable guidance is split by host, how mise
reaches a local session, with a separate [subagent reference](./subagents.md) for pins,
deny lists, posting conditions, missing definitions and delegation.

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
and read its AGENTS.md and any scoped instructions. For code,
configuration or document changes, before planning, assignment or edits,
follow its routed Professional Behavior, Loop Engineering, Multiagent
Orchestration and Change delivery guidance within the actual host instruction
hierarchy and tool usage conditions. For a new change, enter the existing
change loop. For an issue continuation or expanded scope, first follow the
"Retrieve state on resume" procedure in
docs/contributing/ai-agents/resume-run.md and its plan-revision
guidance. Preserve existing work. A standalone read-only question stays outside
the change gates.
Task: <describe the change, named skill request, issue continuation or question>
```

This text supplies project entry, not approval or an operation grant.
Continuations follow
[Retrieve state on resume](./resume-run.md#retrieve-state-on-resume);
the selected host's instruction hierarchy and tool conditions continue to
govern every action.

## The Settings File

[`.claude/settings.json`](../../../.claude/settings.json) is the one Claude Code
project settings file this repository commits. It registers the
[project-entry hook](#the-project-entry-hook) and pre-approves the two pull
request activity subscription tools, `mcp__claude-code-remote__subscribe_pr_activity`
and `mcp__claude-code-remote__unsubscribe_pr_activity`: the subscription tools,
and no scheduling tool. It registers no format or check hook, because this
repository has no formatter or linter, and no dependency-install step, because
it has no dependencies to install. It sets no model, effort or telemetry value;
those stay with each contributor's own settings.

The pre-approvals are tool-permission rules, subject to Claude Code's
[permission precedence](https://code.claude.com/docs/en/permissions), and a
permission rule is not a grant: it is not standalone evidence of live
availability, human adoption, or a scoped operation grant. The file pre-allows
no scheduling tool, which matches the explicit-permission rule in
[Loop Engineering's Waiting Bound](../../../.agents/skills/loop-engineering/references/post-push-review.md#waiting-bound).

A contributor's own overrides go in `.claude/settings.local.json`, which is
gitignored and which no script in this repository writes. The settings are read
at session start, so a change reaches only the next session. To check which
files a local session read, open `/status` in a terminal and read its setting
sources.

Per Claude Code's documentation of
[settings in cloud sessions](https://code.claude.com/docs/en/settings#settings-in-cloud-sessions),
a cloud session reads `.claude/settings.json` when the file is part of the clone
and the session has exactly one repository, outside a project's threads. The
file is committed, so a cloud clone has it, and the hook command locates the
script through `$CLAUDE_PROJECT_DIR` rather than the working directory. Whether
a given cloud environment dispatches the hook is unverified here, and this
repository configures no cloud environment.

A git worktree is a fresh checkout of the committed files, so a worktree made
with `claude --worktree` or by a subagent has `.claude/settings.json` but not
the gitignored `.claude/settings.local.json`, per
[Claude Code's worktree documentation](https://code.claude.com/docs/en/worktrees#copy-gitignored-files-into-worktrees).
This repository commits no `.worktreeinclude`.

`~/.claude/settings.json` is a different file: the home-directory settings that
`config/dot_claude/settings.json.tmpl` generates, unaffected by the project file.
Among other things, they load [the tui-panes mod](../../claude-code-mod.md) and
turn on the task tools for every model, and a `SessionStart` hook
[tells Claude to use them](../../claude-code-mod.md#why-a-hook-asks-for-the-list).

On `axmb` and `axpc` their `env` block also turns on Claude Code's OpenTelemetry
logs, sends them to a local Alloy and loads the `agent-usage` mod; `pbmb` gets no
telemetry variables and no such mod. [Agent usage
telemetry](../../agent-usage-telemetry.md) records what leaves the machine.

## Visual Deliverables

The machine agreement's "Showing Visual Deliverables" section routes a design
option, an interactive report, a diagram or a chart to a private artifact page.
The deployed guidance is split by host: a host-neutral core,
`visual-deliverables.md`, and one route guide per host,
`visual-deliverables-claude-code.md` and `visual-deliverables-codex.md`. This
section keeps the reasons beside those decisions; the deployed guides do not link
it.

### Shared

- **Why the guidance is split by host.** Claude Code must not have to read
  Codex-specific text, and Codex must not have to read Claude Code-specific
  text: each tool name, plugin, URL form and failure mode a host reads is
  context it pays for and cannot act on, and it can follow it by mistake. The
  core holds what is the same for both hosts (when it applies, what may go on a
  page, the URL rule, the local-file fallback) and names only the two route
  guides in its "Host route" section. Each route guide links back only to the
  core and never to the other. The agreement, the core's "Host route" section,
  the shared index and the checkout documents may name both hosts and both
  route guides, because they only point to them. [Agreement
  checks](../testing/agreement-checks.md#check-shared-agreement-text) tests that
  no host's specifics leak into shared or the other host's text.
- **Same content rule on every machine.** Any work content may be published
  owner-only or personal, except secrets, credentials, other people's personal
  data, content the human marked sensitive and content that a project or
  employer policy forbids publishing. The maintainer chose this rule for the
  work machine as well. Those exceptions prevail over publishing without
  confirmation.
- **Observed, 2026-12-21.**
  - HTML, CSS, JavaScript and images rendered in a signed-in browser on both
    hosts.
  - Live agent behavior is checked after merge, out of tree, on one machine.

### Claude Code

- **Allowlist.** `config/dot_claude/settings.json.tmpl` allows eighteen
  `mcp__claude-artifacts__` tools, so publishing without a conversational
  confirmation also raises no permission prompt.
  - Publishing and reading: `guide`, `publish_files`, `publish_version`,
    `edit_version`, `get_artifact`, `read_artifact`, `list_files` and
    `read_comments`.
  - The Design type: `create_from_type`, `list_types`, `describe_type` and
    `read_file`.
  - Called by the Design type's own instructions and the server's capability
    notes: `list_artifacts`, `upload_asset`, `copy_file`, `copy_asset`,
    `describe_capabilities` and `read_asset`.
  - Deletion, `db_*`, capability declaration and comment replies still prompt,
    because the guide does not use them.
  - [Claude checks](../testing/claude-checks.md#claude-settings-hooks-and-budget-script)
    holds the query that lists the rendered entries.
- **Accepted residual risk.** The allowlist is user-level, so a read-only role
  such as a reviewer or investigator subagent could publish without a prompt.
  `publish_files`, `publish_version` and `edit_version` can also change an
  artifact of the organization that the user can edit. The role definitions are
  byte-protected and stay unchanged, so the no-publish limit for those roles and
  the owner-only update limit stay instructions.
- **Design type plus plain pages.** Claude Code uses the Design type for UI
  design options and plain HTML pages for everything else. The Data and
  Whiteboard types keep content in a database written with `db_write`, and
  reports and spreadsheets route to Claude Docs types, so none of them is used.
- **Observed, 2026-12-21.** Claude Code 2.1.351 published
  `https://claude.ai/artifact/<id>` pages that stayed at one URL across
  `edit_version` and read back as owner-only. The Design type was not
  exercised.

### Codex

- **Sites is excluded.** Every Sites deploy goes to production, the git push
  needed network approval outside the sandbox, and hosting billing is planned
  from 2027-02-01. Codex uses Pages, which needed no plugin or configuration
  change. Codex keeps its `on-request` approval policy, and no Codex
  configuration changes.
- **Observed, 2026-12-21.** codex-cli 0.178.0 with the Pages plugin 0.1.50
  created `https://chatgpt.com/space/page_<hex>` pages with
  `drive_scope=personal` and no shares.

## The Project-Entry Hook

[`.claude/hooks/project-entry.sh`](../../../.claude/hooks/project-entry.sh) is
the one command the project settings register on `SessionStart`. It prints one pointer to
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

The first two print nothing and the third prints the reminder.

### How a local session gets mise

This repository's tools (`gh`, `node`, `jq` and the rest of the mise
definitions) come from mise; `chezmoi` comes from Homebrew on macOS and WinGet
on Windows, not mise. The Bash tool of Claude Code re-exports a fixed
`PATH` that omits mise's shim directory. The project settings do not handle
that. The home-directory settings do: its `SessionStart` hook,
[`session-start.sh`](../../../config/dot_claude/hooks/executable_session-start.sh)
(deployed to `~/.claude/hooks/session-start.sh`), appends mise's shim activation
to `$CLAUDE_ENV_FILE` once per session. When a mise-managed tool goes missing
mid-session, check that hook before anything else, as
[`CLAUDE.md`](../../../CLAUDE.md) says. A session on a machine without that
hook, such as a cloud session, has no mise unless its own environment provides
it; the project-entry hook installs nothing.

## Subagents

Before assigning or changing a role, read [Project subagents](./subagents.md), which owns the definitions, boundaries, adopted hashes and delegation contract.

### Missing definitions

Follow [Missing definitions](./subagents.md#missing-definitions) before selecting a fallback; self-approval cannot replace a reviewer.

### Delegate to the configured subagents

Follow [Delegate to the configured subagents](./subagents.md#delegate-to-the-configured-subagents) for the standing request and host conditions.
