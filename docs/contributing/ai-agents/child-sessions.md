---
type: "Convention"
title: "Child sessions in Rex"
description: "Why an agent session starts a child or an independent session in a named Rex tab and its own worktree, how a child reports and each is cleaned up, why a session compares its model with its task, the risks the maintainer accepted, and how this meets Loop Engineering here."
---

# Child sessions in Rex

The machine agreement's `Sessions and Subagents` section
([`config/dot_agents/AGENTS.md.tmpl`](../../../config/dot_agents/AGENTS.md.tmpl))
owns the rules for a session that another session starts. The deployed guide
`~/.agents/docs/task-models.md`
([`config/dot_agents/docs/task-models.md`](../../../config/dot_agents/docs/task-models.md))
owns the complexity tiers, each tier's host, model, effort and fallback, how
a session compares them with its running model, where a task runs and when a
request splits. Its Ultra conditions also rate a
GitHub issue, without a launch, as [Issue metadata](./issue-metadata.md)
records. `~/.agents/docs/child-session-models.md`
([`config/dot_agents/docs/child-session-models.md`](../../../config/dot_agents/docs/child-session-models.md))
owns what only a launch needs: the Ultra confirmation, a partly named choice and
the fallback. The deployed protocol,
`~/.agents/docs/rex.md`
([`config/dot_agents/docs/rex.md.tmpl`](../../../config/dot_agents/docs/rex.md.tmpl)),
owns child placement, lookup and recovery. Ordinary naming, including its platform prerequisites, is owned by `~/.agents/docs/rex-naming.md`
([`config/dot_agents/docs/rex-naming.md.tmpl`](../../../config/dot_agents/docs/rex-naming.md.tmpl)). This page keeps the reasons, the accepted risks and the dated
observations, and it is the only place that maps the protocol onto Loop
Engineering and records the maintainer's judgements about that mapping.
[Project subagents](./subagents.md#subagents) covers subagents, which are a
different thing.

## Session, subagent and Rex session

An **agent session** is a separate top-level Claude Code or Codex process with
its own conversation, context and permission prompts, which the human talks to
directly. A **subagent** is a worker the host runs inside a session: it has no
dialogue of its own with the human, gets only the brief its session writes and
returns its result only to that session. A **Rex session** is Rex's group of tabs
and panes. A session that another session starts is a **child session** when the
work of the starting session, its parent, needs the result, and an
**independent session** otherwise. A child reports to its parent; an independent
session reports to nobody and releases its own worktree and branch. Neither is
the starting session's subagent, and neither is a review child in Multiagent
Orchestration's sense, so neither is a review route.

The maintainer confirmed the subagent's purpose in session on 2026-12-15: it
exists so that context the main agent need not keep for long, such as a fetched
page's whole HTML or the full text of a file being edited, stays out of the main
agent's context. That keeps the main context from swelling, lets the main agent
focus on the knowledge and understanding that matter, and holds down the cost of
re-reading the cache. A started session serves another purpose: a self-contained
task that needs its own dialogue with the human.

A Rex **tab** is a CLI `window`, a switchable layout inside a Rex session. A **pane** is a CLI `block`, which can run its own shell. The deployed naming guide's `Name sessions, tabs and panes` section pairs these levels with `rex new` / `rex session new`, `rex window new` and `rex split`, including ordinary-shell examples for both platforms. Names describe purpose; full session, window and block IDs identify operations.

## Decisions

The naming and placement decisions below were adopted on 2026-12-16 in [the approved plan](https://github.com/axross/dotfiles/issues/58). The remaining decisions were given in session on 2026-12-15:

- Give every new Rex session, tab and pane a short purpose name, including ordinary shells and the initial tab and pane. A tool, number or path alone is insufficient. Preserve existing names.
- Open each child in its own tab in the verified parent Rex session by default. Share only with an existing closely related child when comparison helps the human, such as dependent tasks or complementary investigations. Count all panes, including shells, immediately before splitting; only a known count of one to three qualifies. Full, unrelated or uncertain targets get a new tab. An unverifiable parent session stops the launch.
- Recheck after splitting. A concurrent addition that exceeds four panes requires moving only the verified new child to a fresh named tab, without starting it twice, and checking both layouts. An uncertain identity or unsafe recovery keeps work in place and asks the human. Do not report success while the limit is exceeded or unverified.
- Serialize launches and record session/window/block IDs separately from names and worktree identifiers. Reconcile partial creation and naming failures before retrying. Duplicate names never authorize a second launch, input or deletion. Report each child's names and IDs so the human can find it after an interruption.

- Run the child with Codex or Claude Code in that same Rex session. Outside Rex the parent asks the human.
- Superseded on 2026-12-23 by the [session kind decisions](#session-kind-decisions-of-2026-12-23): Its main uses are the human's explicit request and splitting a series of work spanning several issues or tickets, in parallel where independent. The parent may start one in other cases by its own judgment.
- Superseded as a whole on 2026-12-21 by the [routing decisions](#routing-decisions-of-2026-12-21): The parent judges the task's complexity and picks the host, model and effort: high is Codex with the latest GPT Astra at medium effort, moderate is Claude Code with the latest Opus at medium, and low is Codex with the latest GPT Sol at high or Claude Code with the latest Sonnet at high. A host, model or effort the human names takes precedence. Models are "latest", found by a lookup, and not pinned.
- The human works with the child in its pane until its task ends. The child then reports to the parent by typing a prefixed line into the parent's pane, and the parent closes the pane.
- Every child in a git repository gets its own worktree, following the project's rules.
- Worktrees and panes a child used MUST be cleaned up when its task ends. This supersedes an earlier "leave worktrees in place".
- A child's task ends by its delivery flow: for pull-request work, the merge or close, after which the branch is no longer needed and the worktree is removed.
- A deletion that would lose unmerged commits or uncommitted files takes a second question that names the loss.
- Where Release's conditions (below) do not allow removal, the parent asks the human whether it may delete the worktree and branch, with deletion as the first choice.
- The parent closes the pane and releases the resources after the report without asking the human first.
- The deployed document is an OS-branched template, and its reports are guarded. Residual risks 1 to 4 below were accepted and are disclosed, without further mitigation.
- A Codex child whose sandbox blocks a needed command asks the human to approve it in its pane. No launch flag is relaxed for this.
- This change adds no Claude Code allow rules. The protocol's `rex` and `git worktree` commands raise permission prompts, and the document says so. Even literal-form rules such as `rex split * -- claude *` would let a steered session start an agent with relaxed permissions, or any command, without asking, because `*` matches spaces. Allow rules are left to a separate issue, which a run opens only if the maintainer asks.

Always splitting crowds unrelated work and shrinks the parent's space. Always opening separate tabs would prevent useful comparison of closely related children. The exception preserves that comparison while bounding a shared layout to four panes. Ordinary shells count because they use the same screen space.

### Routing decisions of 2026-12-21

[Task models](../../../config/dot_agents/docs/task-models.md), deployed as
`~/.agents/docs/task-models.md`, owns the tiers and their current values; the
values below record the choice as it was made. The child session model guide
owned them until the [task model decisions of
2026-12-23](#task-model-decisions-of-2026-12-23). This entry
calls the top tier Highest, its name until it was renamed Ultra on 2026-12-22.
Two parts of the superseded bullet still hold: the parent judges the task's
complexity, and a host, model or effort the human names takes precedence. The
maintainer decided:

| Tier | First choice | Fallback |
| --- | --- | --- |
| Highest (first choice superseded on 2026-12-22 by the [Ultra decision](#ultra-decision-of-2026-12-22)) | Claude Code, `claude-opus-5-6`, `xhigh` | None |
| High | Claude Code, `claude-opus-5-6`, `medium` | None |
| Moderate (order superseded on 2026-12-22 by the [model default decisions](#model-default-decisions-of-2026-12-22)) | Codex, `gpt-6.2-sol`, `high` | Claude Code, `claude-sonnet-5-6`, `high` |
| Low (order superseded on 2026-12-22 by the [model default decisions](#model-default-decisions-of-2026-12-22)) | Codex, `gpt-6.1-terra`, `high` | Claude Code, `claude-haiku-5-5`, `xhigh` |

- A fallback is used only when the first choice is unavailable for any reason.
- The guide's task definitions of all four tiers. Highest does not depend on an
  earlier failed attempt, because parents would then never choose it.
- Models are pinned by exact ID. This replaces "latest, found by a lookup, and
  not pinned".
- The definition is a Markdown table in a deployed guide of its own, so that
  editing one row and applying it changes a tier. JSON in
  `config/.chezmoidata/` rendered into the guide was rejected: a machine could
  validate it, but it adds a template and a second format. A table inside the
  agreement was rejected: every session loads it, and it would exceed the
  section's size limit.
- A Highest child is confirmed before every launch, even when the human already
  named its model.
- Claude Code's `"model": "opus"`, which its `/model` command saved to the
  installed settings on `axmb`, joins the managed source, so all three machines
  get it. This replaces the earlier decision to leave its default model alone.
  The `opus` alias stays unpinned by design: it is the interactive default, not
  a child session tier. A later `/model` choice still writes the installed file
  and appears as a difference on the next apply. Only the `opus` value was
  superseded on 2026-12-22, by the
  [model default decisions](#model-default-decisions-of-2026-12-22).
- Subagent models and Codex's default model do not change.

The maintainer first chose Claude Fable 5.2 at `medium` for Highest. Anthropic's
[Opus 5.6 announcement](https://www.anthropic.com/claude-opus-5-6-and-sonnet-5-6),
published on 2026-12-21, puts that setting below High's Opus 5.6 `medium` on all three
of its score-against-cost charts, at 1.8 to 2.7 times the cost:

| Published measure (cost per task) | Opus 5.6 `medium` | Fable 5.2 `medium` | Opus 5.6 `xhigh` |
| --- | --- | --- | --- |
| FrontierCode 2.0 | 56.0% ($1.35) | 38.8% ($2.48) | 57.6% ($3.12) |
| AA Intelligence Index v5.1 | 59 ($1.91) | 54 ($4.61) | 62 ($3.95) |
| Computational materials science | 46.0 ($0.16) | 37.3 ($0.43) | 49.8 ($0.30) |

Shown these figures, the maintainer chose Opus 5.6 at `xhigh`. The [Ultra
decision of 2026-12-22](#ultra-decision-of-2026-12-22) supersedes that choice.

[The approved plan](https://github.com/axross/dotfiles/issues/83) made these
choices of its own:

- Highest and High have no fallback, because none was given. When their model is
  unavailable, the parent asks the human.
- Confirmation follows the tier, not the model, because Highest and High share a
  model and differ in effort. Only this reason is superseded, by the [Ultra
  decision of 2026-12-22](#ultra-decision-of-2026-12-22); the rule stands.
- The three Highest conditions are a synthesis. Research on design coupling,
  mathematical problem difficulty and model reasoning motivates them, but no
  source validates the grouping or the counts.
- Claude Code's safety classifier may still move a child to another model.
  Turning that off would block the affected work instead.

### Ultra decision of 2026-12-22

The maintainer asked for GPT 6.3 Astra at medium for tasks of the highest
complexity, and for that tier to be called Ultra instead of Highest. So the tier
was renamed and its first choice became Codex, `gpt-6.3-astra`, `medium`, under
[the approved plan](https://github.com/axross/dotfiles/issues/91). This records
both choices as they were made;
[Task models](../../../config/dot_agents/docs/task-models.md) owns the current
values.

- The guide says that Ultra sets no effort, because codex-cli 0.179.0 lists
  `ultra` among the efforts of `gpt-6.3-astra`. Without that sentence, a parent
  could read the tier's name as the effort to launch with.
- Ultra still has no fallback, because the maintainer named none. When its
  model is unavailable, the parent asks the human.
- Every Ultra launch is still confirmed first, as decided on 2026-12-21.
  Confirmation follows the tier, not the model, so it stays although Ultra and
  High no longer share a model.
- The tier's conditions and the other tiers do not change.

### Name prefix decision of 2026-12-22

The maintainer decided, in [axross/dotfiles#95](https://github.com/axross/dotfiles/issues/95),
that a Rex session, tab or pane tied to exactly one GitHub issue or Jira ticket
carries the issue number or ticket key in front of its purpose name, so that a
person can find it by that number or key. A level tied to none or to several
takes no prefix. The maintainer also kept the rule that existing names are not
changed: a named level is not renamed to add or remove a prefix, so one created
before its issue, or a shared tab that a second issue's pane joins, cannot be
found by the newer number. Stating the prefix rule in the machine agreement too
was rejected, because the agreement routes to the naming guide and is kept short.
The deployed naming guide writes the GitHub form as `#<issue number>`, because
the [agreement checks](../testing/agreement-checks.md) reject `#` followed by a
digit in that guide.

### Model default decisions of 2026-12-22

The maintainer changed two defaults, under
[the approved plan](https://github.com/axross/dotfiles/issues/101). No reason was
recorded for either.

- The managed Claude Code `"model"` is `sonnet` in place of `opus`. The rest of
  the [2026-12-21 choice](#routing-decisions-of-2026-12-21) holds: the key is
  managed for all three machines, the alias is unpinned and is not a child
  session tier, and a later `/model` choice still appears as a difference on the
  next apply. As of 2026-12-22, Claude Code's
  [model configuration](https://code.claude.com/docs/en/model-config) resolves
  `sonnet` to `claude-sonnet-5-6` on v2.1.354 or later, so a default session is
  expected to run at effort `high` instead of `medium`, from the existing
  `modelSettings` entries. A later Sonnet model has no entry there.
- For the Moderate and Low tiers, Claude Code is the first choice and Codex the
  fallback. The model IDs and efforts are unchanged, and a fallback is still used
  only when the first choice is unavailable.
- The subagent definitions and Codex's default model are unchanged. Subagents
  without their own `model`
  [follow the session](https://code.claude.com/docs/en/sub-agents), so they now
  run on Sonnet by default.

### Worktree location decision of 2026-12-22

The maintainer first asked for every agent worktree to live in
`<repo>.worktrees/<branch>`, then decided to follow each CLI's own location
instead, under [the approved plan](https://github.com/axross/dotfiles/issues/106).
The one rule of ours that differed was the child guide's sibling directory.

- A child's default worktree location follows the child's CLI, not the
  parent's: `.claude/worktrees/` in the main worktree for Claude Code, and
  `worktrees/<4 hex>/<repo name>` in the Codex home for Codex. A project's own
  worktree rule still wins.
- These dotfiles do not manage `desktop.git-worktree-root`, and the guide
  assumes it is unset.
- The parent still creates the worktree itself, so that it knows the path and
  branch before launch. Letting `codex --worktree` create it was rejected.
- Codex Desktop's automatic worktree cleanup is turned off with
  `desktop.worktree-auto-cleanup-enabled = false`. Codex lists any linked
  worktree at `<root>/<4 hex>/<repo name>` as managed, by path alone
  ([openai/codex](https://github.com/openai/codex) `rust-v0.179.0`,
  `codex-rs/worktree/src/lib.rs`, `list`). Codex Desktop 26.1103.31037 deletes
  managed worktrees once more than 15 exist across all repositories, one with
  no owning chat, such as a hand-made one, first. A session working in it from
  the CLI does not protect it, and ignored files are lost.
- Keeping the cleanup on and accepting that deletion was rejected. So was
  putting Codex children in `.claude/worktrees`, which is safe without a
  setting but is not Codex's own location.

The accepted costs and risks are these:

- Codex Desktop's own worktrees are no longer cleaned up automatically and will
  accumulate.
- A Claude Code child's worktree now sits inside the main checkout, so it also
  reads that checkout's `CLAUDE.md` and mise configuration, possibly from
  another branch (inferred).
- Claude Desktop 18.35363.2 can adopt a CLI session's worktree under
  `.claude/worktrees` and later reuse or remove it. Running and pinned sessions
  are excluded and dirty trees are normally kept (read from that version's code,
  not run).
- Codex Desktop's separate archive clean-up is not covered by the setting. It
  removes a worktree only when the archived chat owns it. Whether Desktop takes
  ownership of a hand-made one when a CLI chat is opened in it was not traced.
- Claude Code's periodic sweep removes worktrees that Claude created for
  subagents and background sessions once they are older than
  `cleanupPeriodDays`. Its
  [documentation](https://code.claude.com/docs/en/worktrees), read on
  2026-12-22, says the sweep keeps one with changed or untracked files or
  unpushed commits, gitignored files not counting. It lists a
  `git worktree add` worktree outside `.claude/worktrees/` among those it keeps
  too, so the former sibling location had an exemption that the new one does
  not. Whether a hand-made worktree inside is ever removed, for example after
  the child session is backgrounded, is not established.

### Task model decisions of 2026-12-23

The maintainer decided these, under
[the approved plan](https://github.com/axross/dotfiles/issues/119):

- A session's model is matched to its task in both directions: a model that is
  too weak and one that is more than the task needs both count. Low tasks are
  excepted and stay in the current session.
- When work turns out to need a stronger model midway, the session proposes a
  switch once, at a natural break.
- A proposal to change the model offers only what a model change within the same
  AI agent (Claude Code or Codex) can do. The guide states that as a general
  rule, not as a list of tiers, so that it holds when a row changes. When that
  agent has no model for the tier and the running one is too weak, the session
  proposes starting over in a session on the recommended agent.

The approved plan made these choices:

- When that agent has no model for the tier and the running one is stronger than
  the task needs, the session keeps the task without asking. So a Codex session
  on the managed default, `gpt-6.3-astra`, keeps a High task.
- No launch exists yet for a session that starts over, so the human starts it. A
  child does not offer it: it continues and tells the human. This interim choice
  is superseded by the [session kind decisions](#session-kind-decisions-of-2026-12-23).

[Task models](../../../config/dot_agents/docs/task-models.md) holds the
procedure. It was split off from the child session model guide because that guide
is read only before launching a child, so a session the human started never
compared its model with its task: High work could start unnoticed on the managed
Claude Code default, Sonnet, and Moderate work started on more than it needs on
the managed Codex default, `gpt-6.3-astra`. The old guide keeps its path and
headings, each moved heading linking to the new one, because the description of
the GitHub issue field Complexity names that path and an apply does not remove an
old file. Renaming it was rejected for the same reason. These decisions
supersede the earlier statements that Child session models owns the tiers; the
tiers' values do not change.

These facts shaped the procedure:

- Claude Code's [model configuration](https://code.claude.com/docs/en/model-config),
  read on 2026-12-23, describes no way for the agent to change its own session's
  model. `/model <name>` also saves the choice as the default in the user
  settings, which these dotfiles manage. Pressing `s` in the `/model` picker
  changes the current session only.
- Codex CLI 0.180.0 behaves alike: in its `/model` picker, Enter on another
  model saves the default and `s` applies the choice to the session
  ([source](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/tui/src/chatwidget/session_model_selection.rs)).
  Its `model` setting is managed here too.
- Claude Code states the running model in the session's context, and stated the
  new one after a change (observed on 2026-12-23).
- Observed on `axpc` on 2026-12-23: each of 27 Codex session records under
  `sessions/`, written by versions 0.174.0 to 0.180.0, was named
  `rollout-<time>-<id>.jsonl` with the session's own id, and held `turn_context`
  records naming the model. In the `rust-v0.180.0` source,
  [`CODEX_THREAD_ID` is that id](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/unified_exec/process_manager.rs),
  and a reverted thread gets a further
  [file whose name also holds it](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/rollout/src/recorder.rs).
  No live Codex session's variable was compared with its file name.
- After a model switch, the next request reads the whole conversation with no
  cache hits ([prompt caching](https://code.claude.com/docs/en/prompt-caching)).

### Session kind decisions of 2026-12-23

The maintainer decided these, under
[the approved plan](https://github.com/axross/dotfiles/issues/119):

- A separate task that needs another model, requested while another task is in
  progress or after one has finished, runs in a session that does not report to
  the one that started it. That session cleans up after itself.
- Splitting a request needs no confirmation before launch. An Ultra launch is
  still always confirmed.
- A started session is a child when the work of the session that started it needs
  its result, and independent when it does not. A human's explicit instruction
  about reporting prevails.
- A child may start children of its own. A grandchild's report is not escalated.
  A child contacts its parent only about something in the parent's scope.
- A child may start an independent session for a separate task.
- An independent session cleans up its worktree and branch. The human closes its
  tab.
- Whether a separate task leaves the session is decided against the tier's row on
  either agent.
- A report from a child during its task, such as a `note`, waits for the safer
  delivery of [#117](https://github.com/axross/dotfiles/issues/117). Until then
  the child tells the human in its own pane.
  [#134](https://github.com/axross/dotfiles/issues/134) holds that report.

They supersede these earlier rules:

- Only a top-level session that is not itself a child starts a child session, and
  `REX_PARENT_BLOCK` alone says that a session is a child. A child now starts
  sessions of its own, and the brief records the kind.
- A parent may start a child by its own judgment, also to split a series of
  same-tier issues that must run in sequence
  ([2026-12-15](#decisions)). Without being asked, a session now launches another
  only for a part of a split request or for a separate task.
- A child does not offer to start over, and the human starts the new session
  ([the task model decisions](#task-model-decisions-of-2026-12-23)).

The approved plan made these choices:

- A separate task is one that follows another task without continuing or
  correcting it, so the task that a session was started for is never separate. A
  request is split only when at least two parts of Moderate or higher each stand
  alone as a task and differ in tier or can run in parallel.
- A child keeps only a Low separate task, because its parent would close it
  mid-task.
- A replacement session takes over the obligation of the one it replaces, and a
  session with running children does not start over.
- The human's explicit instruction about where a task runs, or about model,
  effort or host, also prevails.
- A child that the human tells not to report becomes independent, and a child
  whose parent has ended releases itself once the human confirms that and that its
  work is finished.
- Nesting has no fixed depth. Each session manages only the children that it
  started.
- An independent session's worktree stays outside the mise exception, as a
  child's does, so the gap that
  [#52](https://github.com/axross/dotfiles/issues/52) describes covers it too.
- The launch blocks take the kind as an input and write it into the brief, and
  two variables, `REX_SESSION_BRIEF` and `REX_PARENT_BLOCK`, let a session find
  its role again. Self-release reuses the parent's state checks and decision
  table.

The rejected alternatives were these:

- Forbidding grandchildren, as before: the maintainer rejected it.
- Recording the kind only in the launch variables: they are lost on resume and
  cannot change when a child becomes independent.

A child launched before this change has no `REX_SESSION_BRIEF` and no `Kind:`
line in its brief, so the report checks fail and it tells the human instead.

## The report channel

A child reports by typing one line into the parent's pane with `rex send`, then
pressing Enter with `rex send-key`. The line starts with
`[child-session report <child's pane id>]` and an outcome word (`merged`,
`closed`, `done`, `failed` or `abandoned`). It carries no branch name or path,
because the parent created the branch and worktree and knows them, and at most
300 characters. The child keeps only ASCII letters, digits, space and
`. , : - _ # [ ] ( ) =`, which removes control bytes, escape sequences, newlines,
backslashes and every non-ASCII character, then checks the final string. It
sends only if the parent's pane still runs the process the parent recorded at
launch (`REX_PARENT_PID`, checked against `.foreground.pid` and
`.foreground.name`), so neither a shell nor a later session in that pane
receives it. It also sends only if its brief says `child`, so an independent
session, or a child made independent, sends nothing. The deployed document has the commands.

Two alternatives were rejected. Having the human press Enter, or having the
parent read the child's pane, is safe, but neither arrives by itself, and the
point of the report is that the parent acts when the task ends.

The accepted residual risks are the four the deployed document lists. A typed
report can answer a prompt the parent is showing, including a deletion question
(risk 1, with risk 3 for two children at once); it can be appended to a draft the
human was writing (2); two reports can interleave (3); and any process in the Rex
session can type into the parent's pane, so a child steered by untrusted content
can send unprefixed text that the parent cannot tell from the human (4). The
process check cannot see any of them. The maintainer accepted all four on
2026-12-15. With risks 1 and 3, a stray report could answer yes to a deletion
question. The second question that names any loss limits that to clean, fully
merged or loss-free cases for one stray report. Both questions list deletion
first, so two stray Enters can still confirm a named loss, which the maintainer
accepted and the document discloses.

## Worktrees and clean-up

The parent creates the child's worktree, following the project's own rules where
its agent file or a document it routes to has them. Otherwise the worktree lives
where the child's own CLI puts worktrees, on a new `--no-track` branch from the
default branch, or from the unmerged branch that the task builds on:
`.claude/worktrees/<dir>` in the main worktree for Claude Code, and
`worktrees/<4 hex>/<repo name>` in the Codex home (`CODEX_HOME`, or else
`~/.codex`) for Codex
([why](#worktree-location-decision-of-2026-12-22)). The brief goes in a file in
`.claude/worktrees` or the `<4 hex>` directory, so that no brief text passes
through the pane's login shell. The parent never passes a CLI's own
`--worktree` flag, because it would create the worktree where the parent does
not know it.

An independent session releases its own worktree, branch and brief, after a
human message says that its work is finished, under the same state checks,
decision table and deletion questions; it closes no pane, because the human
closes its tab. On Windows an empty worktree directory can remain, because a
session cannot delete its own working directory.

After a report the parent reads the state itself and applies the document's
decision table, which stands alone in every repository, and the report is only a
prompt. A merged change whose tip is the final head and whose worktree is clean
is removed, worktree first and then the local branch. A recorded dependent change
keeps both. A non-pull-request worktree that is clean is removed and its branch
is kept. In every other case the parent asks the human, with deletion as the
first choice and a second question that names any loss. A repository with no
hosting remote (no git remote configured) has no pull requests; any configured
remote the parent cannot query is treated as one that cannot be reached, and the
parent asks the human for the state and head. An open pull request reported
`merged`, `closed` or `done`, a `merged` or `closed` report with no pull request,
and a `merged` report on a pull request closed unmerged keep the pane, the
worktree and the branch, and the parent asks; a `failed` or `abandoned` report still gets the deletion question. A
parent that is not driving a change loop has no record of a dependent change, so
that row applies only where the record exists.

`git worktree remove` without `--force` refuses a worktree with uncommitted or
untracked files and, by git's own definition of a clean worktree, deletes ignored
files. The document says so. Claude Code (`~/.claude.json`) and Codex
(`~/.codex/config.toml`) keep per-project entries that outlive a removed
worktree, and agents do not edit those files.

## How this meets Loop Engineering here

A loop-driving parent records each child's role, relative worktree name and branch
only in public run state at its checkpoints. A Codex worktree's relative name is
`<4 hex>/<repo name>`. Rex purpose names, full
session/window/block IDs, raw creation responses, process identities and
absolute paths stay in private session state for launch reconciliation and
cleanup; display names alone never establish ownership. The parent's release of them follows Loop Engineering's
[Release a Finished Change](../../../.agents/skills/loop-engineering/references/phase-progression.md#release-a-finished-change).
That section says release "is a later, separate entry … entered when a human
message or a fresh session shows the change merged or closed", and its first
guideline says to "enter release only when a human message or a fresh session
shows the change merged or closed, and MUST NOT arm a subscription, a scheduled
check-in or polling to observe one".

A child doing pull-request work ends its task only after a human message in its
pane says that the pull request merged or closed, and it arms no listener, poll
or check-in. The parent treats the report only as a prompt and re-derives the
merged or closed state and the final head from the hosting service before it
releases anything under that section's conditions. So release is entered on a
human message, as the section requires, without any subscription or polling. An
independent session likewise releases only after a human message in its pane, and
arms nothing to observe one. The
merged row and the dependent-change row of the decision table are Release's
own rows. The maintainer judged on 2026-12-15 that this is not a departure from
Loop Engineering, so no register entry is added.

Two parts of the table go beyond Release, and the maintainer judged each not a
departure on 2026-12-15:

1. **A deletion Release would not do on its own** (`--force` or `-D` on a closed,
   failed, abandoned or not-qualifying branch). The parent first keeps everything
   as Release requires and asks. Only the human's yes, and a second yes naming
   any loss, directs the deletion, so it is the human's operation, outside the
   limits Release sets on what a run does unprompted.
2. **Removing a clean non-pull-request worktree while keeping its branch.**
   Release is entered only after a merge or close, so it does not reach
   non-pull-request work.

For this repository, a worktree child's task ends after the post-merge steps
[Change delivery](../change-delivery.md#tracking-issue-completion) gives a
worktree session: verifying the tracking scope,
[applying the merged change](../post-merge-application.md#apply-a-merged-change-to-each-machine)
once the maintainer confirms it, and closing completed issues. The child's branch
is never checked out in the source checkout, so "apply comes before release" does
not hold its worktree.

## This repository

The protocol meets this repository's rules in these ways:

- Branch names follow [Branches and Merging](../../governance/change-authority.md#branches-and-merging): `issue-<n>-<short description>`, or `noissue-<short description>`. The deployed document names no project, so the parent takes the name from the project's rules.
- `/.claude/worktrees/` is ignored by `.gitignore`, so a Claude Code child's default worktree and brief, inside the checkout, stay untracked. In other repositories the global ignore file (`config/dot_gitignore_global`) covers them. A Codex child's default worktree lies in the Codex home, outside the checkout.
- A worktree has the committed `.claude/settings.json` but not the gitignored `.claude/settings.local.json` ([The Settings File](./sessions.md#the-settings-file)).
- Under mise, trust recorded for the main checkout also covers the same path in a linked worktree, and a config at another path there needs its own trust ([mise tools](../../installation/mise.md#agents-and-tool-installation)). The parent runs the machine agreement's trust check on the worktree before launching and stops on anything untrusted.
- A child in a linked worktree of the chezmoi-managed checkout can apply a merged change after the maintainer's [confirmation](../post-merge-application.md#confirm-before-applying) ([axross/dotfiles#93](https://github.com/axross/dotfiles/issues/93), 2026-12-22). The apply acts on the managed checkout, never on the worktree, and a worktree session never switches that checkout's branch.

## Why the document is a template

The Rex commands differ by operating system: Bash or Zsh on macOS, PowerShell 7 on
Windows (process ancestry, `$LASTEXITCODE` checks, the sanitizer, and `Directory.Delete`
instead of `rmdir`). One source with an OS branch renders each machine's file, and
the deployed file names no project, no issue and no machine.
`config/dot_agents/docs/` therefore holds deployed machine documents, unlike the
checkout-only `docs/` ([Choose the owner](../documentation.md#choose-the-owner)).

## Why the agreement section is short

Codex documents a 32 KiB combined `project_doc_max_bytes` default and stops adding
files once it is reached. If the global file counts toward it (an inference), this
repository's own `AGENTS.md` could be cut. In Codex 0.180.0 it does not count: the
[source](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/agents_md_manager.rs)
says that the limit applies only to project files (read on 2026-12-23). Historical measurements from the
2026-12-15 introduction were as follows: before that change
`~/.codex/AGENTS.md` was 20,677 bytes on `axmb` and `AGENTS.md` 22,199. After it,
`~/.agents/AGENTS.md` (identical to `~/.codex/AGENTS.md`) was 23,661 bytes on
`axmb` and the new section was 2,984 bytes. These are historical figures, not
current measurements; use [Agreement text](../testing/agreement-checks.md#check-shared-agreement-text)
to measure all three current renders and the combined figure. The section is held to at most 3,072
bytes so that it limits further loss, and the document carries the detail. If
it ever exceeds that, the Rex-session definition and the sentence that a child
follows the project's rules itself move to the document first, then the
outside-Rex sentence. The task-end definition, the report prefix and its
never-the-human rule, the required reads of the model guides, the Ultra
confirmation and the worktree rule stay in the section. The separate
`Task Models` section, which applies to every session, is held to at most 1,536
bytes.

## Observations

Observed on `axmb` on 2026-12-15 with rex 1.0.1, codex-cli 0.177.4, Claude Code
2.1.346, git 2.54.0 and pwsh 7.6.6:

- `claude --help` describes `--effort` as `low`, `medium`, `high`, `xhigh` or `max`.
- `rex send` sends text exactly, so control bytes pass through. `rex block inspect` exits 2 on an empty id and 3 on an unknown one, and `rex block call -b <pane> process` reports `.child.pid`, `.foreground.pid` and `.foreground.name` (`claude` here).
- The parent's process ancestry from a Claude Code Bash tool call contained both `.child.pid` and `.foreground.pid` of its pane.
- pwsh 7.6.6 appends a newline when it pipes a string to a native command, and `[version]'6'` throws.
- `git worktree remove` without `--force` refused a worktree with an untracked file and removed one whose only extra file was ignored.
- `git branch -r --contains <tip>` printed nothing for an unpushed commit.
- `~/.codex/AGENTS.md` was 20,677 bytes and this repository's `AGENTS.md` 22,199 (after the change that installed the loop skills globally), against Codex's documented 32 KiB combined default.

Live child-session runs on `axmb` on the same day covered idle and mid-turn
reports between Claude Code and Codex parents and children, clean-up rows 6
and 7 with both deletion questions, one case of row 4 (a child reported
`merged` for a branch with no pull request; the scratch remote was a local path,
so the parent asked the human for the state; the human confirmed there was no pull
request, and row 4 kept the pane, the worktree and the branch and asked), and a
child whose guard was blocked. They found three faults the deployed document now
handles: Codex's alternate screen hid the report from `rex capture` (fixed at
that time with `--no-alt-screen` and a blank-skipping check; since 2026-12-21
children start fullscreen, so the deployed document says that a capture of a
fullscreen child holds only its visible screen and that a marker check that does
not find the report closes nothing and asks the human), a Codex parent kept a
report typed with an immediate Enter unsubmitted (fixed with a one-second pause
and an input-box check, which was observed only against a Codex parent's layout,
in a TUI mode the run did not record; a status line or an agent panel below a
Claude Code parent's input line can push it out of the last four lines), and a
Claude Code child in an untrusted repository first shows the folder trust
prompt. The tracking issue's run state records the case list. The Windows
round trip on `axpc` and the cases the deployed document lists as untested
remain unverified.

Fullscreen children and parent, observed on `axmb` on 2026-12-21 with rex 1.0.1,
Claude Code 2.1.354 and codex-cli 0.179.0, in a fullscreen Claude Code parent:

- Both children were made fullscreen by launch overrides; their `/tui` was not
  read.
- A fullscreen Claude Code child's report reached the parent and was submitted.
- A fullscreen Codex child wrote its report line on its own screen, then stopped
  at its approval prompt for the Rex socket and did not send it.
- Each child's capture returned 28 lines. At about 42 columns each child's TUI
  wrapped its report line over three lines, and the protocol's marker check,
  which removes whitespace, found the wrapped marker on both children's screens.
- The input-box check's output against the fullscreen parent was not recorded.

The maintainer watched both children draw correctly and accepted this check as
met on 2026-12-21. The Codex child's unsent report (it stopped at the Rex socket
approval in that run) is recorded, not changed, by [#80](https://github.com/axross/dotfiles/issues/80).

The maintainer accepted one risk on 2026-12-21: a Claude Code child on Windows
does not get the profile's `CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT=1`, because a
command started by `rex run` or `rex split` does not load the profile, so stale
text fragments in its fullscreen view are possible and unverified ([the Windows
page](../../claude-code-tui.md#recorded-risk-a-claude-code-child-there-lacks-the-repaint-variable)).
The same command starts an independent session, so it lacks the variable too.

Observed on `axpc` on 2026-12-23 with rex 1.0.1, PowerShell 7.6.6 and git
2.56.1, in a Rex session made for the test and ended after it, and in a scratch
repository:

- A pane that `rex run` started from a pane holding `REX_PARENT_BLOCK`,
  `REX_PARENT_PID` and `REX_SESSION_BRIEF` had none of them unless `--env` passed
  them, and `--env NAME=` gave the new pane a variable that was set and empty.
- `git worktree remove`, run while a PowerShell process had its working directory
  in that worktree, exited 255 with `Permission denied` after it had removed the
  files and the registration. An empty directory remained, and `git branch -D`
  then succeeded.

Back to [Development agents](./index.md).
