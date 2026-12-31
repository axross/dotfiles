---
type: "Convention"
title: "Child sessions in Rex"
description: "Why an agent session starts a child or an independent session in a named Rex tab and its own worktree, how a child reports and each is cleaned up, why a session compares its model with its task, why a coordinator has a guide of its own, the risks the maintainer accepted, and how this meets Loop Engineering here."
---

# Child sessions in Rex

The machine agreement's `Sessions and Subagents` section
([`config/dot_agents/AGENTS.md.tmpl`](../../../config/dot_agents/AGENTS.md.tmpl))
owns the rules for a session that another session starts. The deployed guide
`~/.agents/docs/task-models.md`
([`config/dot_agents/docs/task-models.md`](../../../config/dot_agents/docs/task-models.md))
owns the complexity tiers, each tier's host, model, effort and fallback, how
a session compares them with its running model, where a task runs and when a
request splits. [Issue metadata](./issue-metadata.md) explains how the same
criteria apply to the whole issue. `~/.agents/docs/child-session-models.md`
([`config/dot_agents/docs/child-session-models.md`](../../../config/dot_agents/docs/child-session-models.md))
owns what only a launch needs: capacity selection, a
partly named choice and recovery in either provider direction. The deployed protocol,
`~/.agents/docs/rex.md`
([`config/dot_agents/docs/rex.md.tmpl`](../../../config/dot_agents/docs/rex.md.tmpl)),
owns child placement, lookup and recovery. What an ongoing coordinator adds to it
on `axmb` is owned by `~/.agents/docs/rex-coordination.md`
([`config/dot_agents/docs/rex-coordination.md`](../../../config/dot_agents/docs/rex-coordination.md)).
The coordinator's role and portable behavior come from the global `work-coordination` skill;
the machine agreement routes an ordinary request for ongoing coordination to
that skill. The guide itself starts no role. The
[coordination routing](./skill-sets.md#ongoing-coordination-on-axmb) identifies
the former command's retirement route. The [upstream records](./skill-sets.md#upstreams)
identify the recorded revision.
Ordinary naming, including its platform prerequisites, is owned by `~/.agents/docs/rex-naming.md`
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
returns its result to that session. See
[direct review](../../governance/post-push-review.md#direct-review)
for publication duties. A **Rex session** is Rex's group of tabs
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
- The human works with the child in its pane until its task ends. The child then reports to the parent by typing a prefixed line into the parent's pane, and the parent closes the pane. Superseded in part on 2026-12-23 by the [report route decisions](#report-route-decisions-of-2026-12-23): between two Claude Code sessions the report is a `SendMessage` and nothing is typed, and the typed line is now the Rex route with its waits and checks. The parent still closes the pane.
- Every child in a git repository gets its own worktree, following the project's rules.
- Worktrees and panes a child used MUST be cleaned up when its task ends. This supersedes an earlier "leave worktrees in place".
- A child's task ends by its delivery flow: for pull-request work, the merge or close, after which the branch is no longer needed and the worktree is removed.
- A deletion that would lose unmerged commits or uncommitted files takes a second question that names the loss.
- Where Release's conditions (below) do not allow removal, the parent asks the human whether it may delete the worktree and branch, with deletion as the first choice.
- The parent closes the pane and releases the resources after the report without asking the human first.
- The deployed document is an OS-branched template, and its reports are guarded. Residual risks 1 to 4 below were accepted and are disclosed, without further mitigation. The [2026-12-23 decisions](#report-route-decisions-of-2026-12-23) mitigate them and record each risk's new status.
- A Codex child whose sandbox blocks a needed command asks the human to approve it in its pane. No launch flag is relaxed for this.
- This change adds no Claude Code allow rules. The protocol's `rex` and `git worktree` commands raise permission prompts, and the document says so. Even literal-form rules such as `rex split * -- claude *` would let a steered session start an agent with relaxed permissions, or any command, without asking, because `*` matches spaces. Allow rules are left to a separate issue, which a run opens only if the maintainer asks.

Always splitting crowds unrelated work and shrinks the parent's space. Always opening separate tabs would prevent useful comparison of closely related children. The exception preserves that comparison while bounding a shared layout to four panes. Ordinary shells count because they use the same screen space.

### Three tiers and the High reserve

In [#179](https://github.com/axross/dotfiles/issues/179) the maintainer
combined High and Ultra. The earlier two-of-three threshold had no validated
cutoff. Both models can handle a High assignment. The change supersedes the dated
four-tier decisions below, including the separate launch confirmation and
the restriction to one provider for High. The Claude Ultra subscription
keeps its capacity weight.

For a new High session, the maintainer prefers Claude. The low-balance
exception conserves the last of Claude's weekly allowance. Applying the ordinary
weighted score here could switch providers even with plenty of Claude capacity. An inconclusive sign-in
check could also force a switch by mistake, so it requires a human decision.
The [launch guide](../../../config/dot_agents/docs/child-session-models.md#select-a-provider)
owns the boundary cases, explicit choices and recovery.

### Capacity selection decision of 2026-12-25

Under [the approved plan](https://github.com/axross/dotfiles/issues/186), a new
child or independent session uses `agent-quota select --tier <tier>` before
launch. Low and Moderate can use either provider in their row. The existing
First choice is the default within the comparison tolerance, rather than a
rule that reserves the second provider for failure. This supersedes that part
of the [routing decisions](#routing-decisions-of-2026-12-21) and
[model default decisions](#model-default-decisions-of-2026-12-22).
[Task models](../../../config/dot_agents/docs/task-models.md) remains the only
owner of current model IDs and efforts; the command returns a provider and
reason, plan basis, remaining percentage and reset time. The deployed
[selection procedure](../../../config/dot_agents/docs/child-session-models.md#select-a-provider)
owns the commands and decision rules on both platforms. All three profiles
receive the command and guides; the Macs also receive the executable wrapper
`~/.local/bin/agent-quota`.

The policy spends remaining weekly headroom on work without changing a task's
tier. Capacity and reset time matter: 30% with one day left beats 60% with five
days left at equal weights, and at 50% remaining with 40% of the cycle left a
ten-unit plan beats a one-unit plan in either provider order. The deployed
[selection procedure](../../../config/dot_agents/docs/child-session-models.md#select-a-provider)
owns the formula, tolerance, availability checks and handling of unknown or
nonweekly plans.

The capacity basis adopted on 2026-12-25 is one monthly USD 20 personal plan
per unit. Published weekly ratios to the provider's base take precedence over
the monthly USD price divided by 20 estimate. The plan mappings are:

| Provider | Recognized plan | Capacity units and basis |
| --- | --- | --- |
| Claude Code | Pro, Max, Ultra | 1, 5, 10, using the published weekly ratios in [Anthropic's Ultra announcement](https://claude.com/changelog/ultra-plan). The legacy identifiers `max_5x` and `max_20x` map to Max and Ultra respectively. |
| Codex | ChatGPT Plus; Pro 100, 200, 500 | 1; 5, 10, 25, estimated from monthly USD 20; 100, 200, 500 in [OpenAI's Pro tiers](https://help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers) and [pricing](https://chatgpt.com/pricing/). On 2026-12-25, `codex-cli 0.180.0` on `axmb` reported `pro` for Pro 200. |

Recognized account-plan changes update weights without manual configuration.
Ambiguous or unverified identifiers stay unknown. These ratios estimate
capacity: they measure neither tokens nor guaranteed throughput and authorize
no subscription, credits or paid overflow. Comparing raw remaining percentages
was rejected because plans can have different capacities and reset times.
Manual weights require maintenance on every plan change, and local usage
history misses work on other machines.

Claude plan identity comes from `claude auth status --json`; its limit
observations come from new responses seen by the tui-panes mod, scoped to the
local login/profile. Re-reading a display or its initial measurement cannot
refresh old data. Codex uses a bounded App Server stdio exchange with
`account/rateLimits/read`, matching the shared bucket and applicable model
limits by identity before selecting windows by duration, including a weekly
primary with no secondary. Ambiguous identities stay unknown. Missing,
corrupt, older-than-15-minute, future and expired observations create no fresh
allowance. The command attempts a supported refresh, otherwise explains manual
refresh once and reminds weekly while data remains missing. Fresh evidence
allows reconsideration.

Codex needs `ordinaryUsageAllowed: true` for confirmed availability and rejects
explicit spend controls. The command retains local spend blocks across runs;
only explicit clearance for the same account and applicable bucket clears a
block. A reset, credits, sparse updates or another account's clearance never
prove recovery. If a spending denial has no bucket ID, later observations
cannot prove a match. That account stays blocked locally and needs human
investigation. Preserve its records. A spending cap alone cannot establish a
nonweekly entitlement. The selector requires an explicitly usage-based Codex
plan and a valid budget without contradictory weekly evidence.

Probes use managed mise shims from the user's home directory, so a provider
executable in the project cannot take precedence. Local state uses opaque
isolation keys and contains no secrets,
identifiable account details, conversations or raw responses; none of these
are printed. Each provider probe is bounded to 10 seconds and 2 MiB.
On macOS the selector stops the probe's process group. On Windows it closes
the pipes and stops only the direct child, so a wrapper's descendants may
keep running. There is no monitoring daemon, cross-machine synchronization
or new dependency.

Recovery works in either provider direction so that the initial capacity
choice does not prevent using an available alternative. The deployed
[fallback procedure](../../../config/dot_agents/docs/child-session-models.md#fall-back)
owns eligibility, attempt limits and pins; the
[Rex failure steps](../../../config/dot_agents/docs/rex.md.tmpl#launch-failure)
preserve the existing identity, absence and loss-free cleanup safeguards.
User-started sessions, subagent selection, task splitting and live migration
are outside this change.

### Report route decisions of 2026-12-23

On 2026-12-22 and 2026-12-23 on `axmb`, a parent session with ten Claude Code children saw reports and notes typed with `rex send` land inside messages the maintainer was typing and be submitted half-written, at least three times (reported by that parent session). After those children switched to `SendMessage`, their notes arrived whole, also while the parent was mid-turn. The maintainer decided, under [the approved plan](https://github.com/axross/dotfiles/issues/117):

- A Claude Code child reports to a Claude Code parent with `SendMessage`, which never touches the parent's input box. Every other pair (a Codex parent or child, mixed hosts) uses the Rex route, as does a `SendMessage` that fails or is refused. Windows uses the same procedure, and a send that fails there falls back to Rex.
- The child learns the parent's address from the parent's `CLAUDE_CODE_MESSAGING_SOCKET`, which the parent passes at launch as `REX_PARENT_SOCKET` beside `REX_PARENT_PID` (empty for an independent session, like `REX_PARENT_BLOCK`). The address is used only when it is an absolute single-line path and, on macOS, ends in `/<REX_PARENT_PID>.sock`, which ties it to the process the guards verified. Superseded in part by the [2026-12-24 decision](#restarted-parent-decisions-of-2026-12-24): after a restart, the address and its PID come from the running process that the child found.
- The Rex route waits while the parent's pane is focused, for at most five minutes, and then types only into an input box it reads as empty and only while the parent's `program_status` reports no `blocked` record. A box that holds text is never typed into. A box that cannot be read is treated as holding text. If the box holds more than the report after typing, Enter is not pressed and the human is told.
- A refusal falls back to the Rex route. A hold for the parent's human does nothing more. A notice that is neither a refusal nor a hold types nothing and tells the human. A `SendMessage` the human denies at a permission prompt sends nothing and tells the human. The plan extended the last rule to a denial by a permission rule or by the auto-mode classifier, which the maintainer's answer did not name; approving the plan accepted it.
- A parent never replies to a report with `SendMessage`, and a duplicate report is ignored. The rule that a parent sends a child no input unless the human asks stays.
- The report line's format, the sanitizer and the clean-up decision table do not change. No helper script was added: the procedure stays in the deployed guide, whose input-box finder, reading of the screen included, sits in its own fenced block so that the guide checks can extract it.

The launch no longer passes `REX_PARENT_SOCKET` and the other parent variables;
the parent's socket and PID are lines of the child's brief
([2026-12-27](#codex-shared-server-decisions-of-2026-12-27)).

The four residual risks accepted on 2026-12-15 change status as follows, and approving the plan accepted this table:

| Risk | `SendMessage` route | Rex route |
| --- | --- | --- |
| 1. A report answers a prompt the parent shows | Gone | Reduced: nothing is typed while `program_status` reports `blocked` or the cursor is hidden; a prompt that appears between the last check and the typing can still take the text |
| 2. A report is appended to the human's draft | Gone | Reduced to the moments between the last check and the typing, and between the post-send check and Enter |
| 3. Two reports interleave | Gone | Changed: a second child that sees the first child's line declines; a random delay spreads children, and the exact-match check keeps two that pass together from pressing Enter |
| 4. Any process can type into the parent's pane | Changed: a process of the same user that reaches the parent's socket can send a message that looks like a report | Unchanged |

The deployed guide lists these and the new risks the routes bring.

Alternatives considered:

- Rex only, as first asked: rejected, because the maintainer chose `SendMessage` between Claude Code sessions on 2026-12-23.
- Waiting for screen quiescence instead of focus: rejected; the maintainer chose focus.
- Finding the box between the last two `─` rule rows: replaced on 2026-12-23, after live checks showed a Codex composer drawn as shaded rows without rules. The finder is now anchored on the terminal cursor, with the box's border as a second check. Recognizing the shaded rows by their background colour was not adopted, because the colour comes from the theme; a blank padding row bounds the box instead. The block's `modes` method (a separate call, not atomic with the snapshot) and `input_mode` (canonical-mode flags, meaningless for these TUIs) were also considered.
- Also waiting while the parent's `program_status` is `blocked`: not adopted as a wait, because the maintainer chose focus. It is adopted as a refusal in the final call, independent of the cursor.
- A receiving-side check that the sender's pid matches the child's pane: dropped. It was not among the maintainer's decisions, and the `from` form on Windows is unknown.
- Finding the parent by session name with `ListAgents`: dropped, because names change and repeat, and the socket variable is exact.
- The parent sending its address to the child first: dropped, because it needs parent input into the child.

### Restarted parent decisions of 2026-12-24

A restart gives a resumed session a new PID and a new messaging socket, so the
check of the recorded process refused every report to a restarted parent, and
the maintainer had to carry the line. The PID check stays, because it keeps a
report from a shell or a stranger's session. The
[2026-12-27 decisions](#codex-shared-server-decisions-of-2026-12-27) supersede how
the parent's data reaches the child, the open-file check of a Codex parent, its
`--no-daemon` condition and the table's Codex rows. Under
[the approved plan](https://github.com/axross/dotfiles/issues/159):

- The launch also passes the id of the parent's conversation, as
  `REX_PARENT_CONVERSATION`. When the recorded pane no longer shows the recorded
  process, the child looks for the running process that has that conversation open. Without proof it
  sends nothing and tells the human.
- A Claude Code child reaches a Claude Code parent wherever that conversation
  runs, not only in the recorded pane. The Rex route still types only into the
  recorded pane. [Issue 142](https://github.com/axross/dotfiles/issues/142)
  stays open for the other pairs below another program.
- A restarted Codex parent is covered on macOS, although a report can reach a new
  conversation between `/new` or `/clear` and its first turn. The maintainer
  accepted that gap. Only `--no-daemon` parents are covered, because a process on
  the shared daemon holds no record file.
- A restarted parent replaces its recorded PID by itself only when its
  conversation id, pane, tab and Rex session are all unchanged. In another pane
  it asks the human first.
- Clean-up takes the parent's place from its current record and the child's from
  that child's launch record.
- Windows has the Claude Code part. It was written from macOS observations, and
  has run there since, with the [shim rule](#shim-decision-of-2026-12-24) added. A
  restarted Codex parent on Windows is refused.

| Parent | Child | After a restart, macOS | After a restart, Windows |
| --- | --- | --- | --- |
| Claude Code | Claude Code | `SendMessage`, in any pane; the Rex route only in the recorded pane | Same; a send to another pane was not run |
| Claude Code | Codex | Rex route, in the recorded pane | Same |
| Codex, `--no-daemon` | Either | Rex route, in the recorded pane | Refused, the human is told |
| Codex, shared daemon | Either | Refused, the human is told | Refused, the human is told |

Alternatives considered:

- The parent writes its address to a file at each start. That needs a hook on both
  hosts or the parent's memory after a restart, and a stale file needs the same
  proof of identity.
- Find the parent by name with `ListAgents`. Names repeat and change, and Codex has
  no such tool.
- Accept any `claude` or `codex` in the pane. That drops the protection against a
  different session there.
- Leave out restarted Codex parents. This was recommended because of the gap. The
  maintainer chose to cover them.
- Require the recorded pane for Claude Code too. The maintainer chose to reach the
  conversation wherever it runs.

The deployed guide's residual risks list what is new. A child launched before
this change has no conversation id and behaves as before.

### Shim decision of 2026-12-24

On Windows a typed `claude` runs mise's shim, which starts `mise.exe`, which starts
Claude Code. Rex names the shim as the pane's program and Claude Code's file names
the last process, so the lookup never placed such a restarted parent in its pane and
the Rex route typed nothing. Under
[the approved plan](https://github.com/axross/dotfiles/issues/161), the lookup on
Windows also accepts that exact chain:

- The found process, one `mise.exe` and the pane's program follow each other with
  nothing in between. A shim holds no conversation and starts one program.
- The pane's program runs from a directory named `shims`. Without this, a session
  started without a shim that runs `mise.exe` itself would pass.
- The shim is the pane's first process, or that process started it and is not Claude
  Code. A shim that a session below the pane's shell started has another parent, so
  it cannot pass, even if Rex named it.
- No process started later than its child, because Windows reuses process ids.
- A failed or partial query refuses the report. A broken chain only gives
  `pane: no`, so `SendMessage` still works.

The lookup still depends on which program Rex names as the pane's. It could be the
wrong one of two that the pane's own shell started, or a Claude Code program that
runs below the session the pane shows, which passes as an equal id without a check of
the chain. Neither was seen. The deployed guide lists both as residual risks.

Alternatives considered:

- Accept any descendant of the pane's program. A session can run another `claude`
  below it, and the report would be typed into the outer one.
- Rely on Rex alone to name the outer program. The pane's first process lets the
  lookup check it.
- Compare only the program's name, without the chain. A conversation that runs below
  another session would pass.
- Ask Claude Code's files which session the pane shows. They name no pane.
- Record the shim's process id at launch. A restart starts a new shim.

A parent started through another wrapper, such as a typed `mise exec -- claude`, or
through the shim from a second shell inside the pane's shell, still gets `pane: no`. macOS needs no such rule: there the pane's program and Claude Code's
file named the same process in every session checked.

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

- Superseded on 2026-12-25 by [capacity selection](#capacity-selection-decision-of-2026-12-25): a fallback is used only when the first choice is unavailable for any reason.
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

### Claude Code default of 2026-12-30

In [#233](https://github.com/axross/dotfiles/issues/233) the maintainer chose
Opus as the interactive default on all three machines. This decision supersedes the
[Sonnet default of 2026-12-22](#model-default-decisions-of-2026-12-22).
The [user settings](../../../config/dot_claude/settings.json.tmpl) set
`"model": "opus"`. The alias stays unpinned so Claude Code can select newer
Opus versions. A later `/model` choice saved to user settings can show up as
a difference on the next apply.

When `opus` resolves to `claude-opus-5-6`, Claude Code uses the saved
`medium` effort unless a higher-priority setting overrides it. The saved
effort for `claude-sonnet-5-6` is `high`.
[Subagents that inherit the session model](https://code.claude.com/docs/en/sub-agents)
follow the session's choice. The [project roles](./subagents.md#subagents)
each specify `sonnet` for Claude Code.

### Model default decisions of 2026-12-22

The maintainer changed two defaults, under
[the approved plan](https://github.com/axross/dotfiles/issues/101). No reason was
recorded for either.

- The managed Claude Code `"model"` was `sonnet` in place of `opus`. The rest of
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
  only when the first choice is unavailable. The failure-only restriction is
  superseded by [capacity selection](#capacity-selection-decision-of-2026-12-25);
  the tier table owns the current default order.
- The subagent definitions and Codex's default model are unchanged. Subagents
  without their own `model`
  [follow the session](https://code.claude.com/docs/en/sub-agents), so they
  ran on Sonnet by default at the time.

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
  the task needs, the session keeps the task without asking. On 2026-12-23,
  a Codex session on the then-default `gpt-6.3-astra` would keep a High task.
- No launch exists yet for a session that starts over, so the human starts it. A
  child does not offer it: it continues and tells the human. This interim choice
  is superseded by the [session kind decisions](#session-kind-decisions-of-2026-12-23).

[Task models](../../../config/dot_agents/docs/task-models.md) holds the
procedure. It was split off from the child session model guide because that guide
is read only before launching a child, so a session the human started never
compared its model with its task: High work could start unnoticed on the managed
Claude Code default, Sonnet, and Moderate work started on more than it needs on
the Codex default at the time, `gpt-6.3-astra`. The old guide keeps its path and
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
  table. The
  [2026-12-27 decisions](#codex-shared-server-decisions-of-2026-12-27) replace the
  two variables with the launch prompt and the brief's lines.

The rejected alternatives were these:

- Forbidding grandchildren, as before: the maintainer rejected it.
- Recording the kind only in the launch variables: they are lost on resume and
  cannot change when a child becomes independent.

A child launched before this change has no `REX_SESSION_BRIEF` and no `Kind:`
line in its brief, so the report checks fail and it tells the human instead.

### Unmatched report decision of 2026-12-25

[The approved plan](https://github.com/axross/dotfiles/issues/181) added one
receiving rule, for every session in Rex. A report that matches no launch record
of the current conversation makes the session alert the human and hold release.
The rule holds whether or not the session started anything. Such a report gives
no role and no authority over the child, and a report that does match a record
is handled as before.

The rule is in the machine agreement, because every session loads it, and the
detail is under `Receiving reports` in the deployed protocol. The report routes
and their checks are unchanged.

The plan also added the global `pm` command, a parent that keeps its launch
records across compaction and resumption. A new conversation inherits none of
them, so an old child's report can reach a conversation that holds no record of
it. That command's ownership was the decision in the linked plan; its later
replacement is recorded under
[Coordination adoption](#coordination-adoption-and-pm-retirement).

### Codex shared-server decisions of 2026-12-27

A plain `codex` screen is a client of one background server per Codex home, and
that server holds each conversation's writer lock and runs its commands. The
protocol asked for `--no-daemon`, which a session that the maintainer had typed
as `codex` did not have, and restarting it was refused with "This conversation is
open in another app".

Observed on `axmb` on 2026-12-27 with codex-cli 0.180.0, rex 1.0.1 and macOS, in
isolated Codex homes and temporary Rex sessions with a fake model:

- After `/exit`, the server kept the lock for 60 seconds, so
  `codex resume --no-daemon` was refused in that time. The lock stays longer while
  another screen has the conversation open, a turn runs or a prompt waits for an
  answer. Which of these blocked the reported attempt is not proven.
- Commands on the server got the `REX_BLOCK` of the pane whose Codex had started
  it. While that Codex runs, it is also an ancestor of every other pane's
  commands, so the earlier check could accept another pane as the session's own,
  and a child's report could go there. Once that Codex exits, the check fails
  everywhere.
- With `thread-id` in `tui.terminal_title`, `rex block call -s <session> -b <pane>
  title` returned `{title, owner: {pid, name}}`. Each of two panes on one server
  held its own conversation id, cut to 29 characters and `...`, with the pane's
  foreground PID as owner, before, during and after the first turn, and at once
  after `/new`. A `codex` typed in a shell pane did the same. After `/exit` the
  title was empty.
- A screen that another process's lock had refused showed that conversation's id
  in its title. While that process held the lock, `codex archive` failed and
  changed nothing. After it exited, `r` on the refused screen resumed the same
  conversation through the server, and a turn ran.
- An option such as `-c model_reasoning_effort=high` made Codex run without the
  shared server. A later plain `codex resume` of that conversation uses the
  server, without the environment the launch passed.
- Without `-s`, `rex block call -b <pane>` did not find a pane of another Rex
  session.

The guide's rendered macOS blocks then ran in the same kind of fixture, with two
temporary Rex sessions, an isolated Git repository and a stand-in for Claude Code:

- Two plain `codex` panes on one server, in different Rex sessions, each found
  their own pane, also with an empty `REX_BLOCK` and with one that named the other.
- A parent on the server launched a Codex child, and the child's report was
  submitted in the parent's pane. After the child had exited and was resumed on the
  server in another Rex session, its report carried its new pane's id and reached
  the same parent. Clean up released it.
- A restarted parent received a report in its recorded pane. A changed
  conversation, a shell, a second screen, another pane and a parent that waited for
  an approval were each refused, and nothing was typed.

The maintainer decided to cover the whole problem and to stop requiring
`--no-daemon` of parents and children. Under
[the approved plan](https://github.com/axross/dotfiles/issues/198):

- The managed Codex title ends in the conversation id. A Codex session finds its
  own pane by it, over every terminal pane of every Rex session, and never by
  `REX_BLOCK` or process ancestry. The nearest `codex` ancestor is a second check.
  Claude Code's check is unchanged.
- A started session reads its parent from four lines of its brief. The launch
  passes no variable that names the parent or the brief, so a resumed child can
  still report. A brief without those lines still works through the old variables,
  between a Claude Code child and a Claude Code parent.
- A Codex parent is looked up by the recorded pane's title, on macOS and Windows,
  also when the recorded process still runs. A Codex parent in another pane is
  refused.
- Whether a directory is a started session's worktree is decided from the briefs
  on disk.
- A resume refused as open in another app is retried with `r` on the refused
  screen once the process that holds the conversation has quit.

The table below states the design, and the lookup by title has not run on Windows.
It replaces the Codex rows of the
[2026-12-24 table](#restarted-parent-decisions-of-2026-12-24), on macOS and
Windows alike:

| Parent | Child | After a restart |
| --- | --- | --- |
| Codex, with or without `--no-daemon` | Either | Rex route, in the recorded pane |

Accepted limits:

- A conversation that runs on the server while its only Rex screen is a refused
  one can match that screen. It has no input box, so a report is not typed.
- Which process Rex names as the title's owner on Windows is unknown. If the shim
  rule does not fit it, the check stops and asks. `axpc` cannot be tested before
  about 2027-01-19.
- A later Codex or Rex version can change the title or its owner, and the check
  then stops.
- A Codex screen opened before the apply shows no id until it is reopened.

Alternatives considered:

- Keep `--no-daemon` and add a recovery procedure: rejected by the maintainer.
- Keep `--no-daemon` for children only: rejected by the maintainer.
- `codex archive` for a lock that waiting does not release: the maintainer first
  chose it, when the resume used `--no-daemon`. With a plain resume a refusal
  means that another process holds the conversation, and there the command failed,
  so the approved plan leaves it out.
- The resume command that Codex reports to Rex: missing during the first turn, on
  Windows and with some permissions.
- The conversation id in the status line: it needs a screen capture and shares a
  row.

### Coordination guide decisions of 2026-12-27

[The approved plan](https://github.com/axross/dotfiles/issues/205) replaces the
manual `pm` command with a portable `work-coordination` skill, planned in
axross/skills#1248, and keeps what holds only for Rex on this machine in a
machine guide. It has two parts. The first adds
`~/.agents/docs/rex-coordination.md` and a short `Ongoing Coordination` section
in the machine agreement, both on `axmb` alone, and leaves the command as it is.
The second adopts the released skill and retires the command. On 2026-12-27 the
skill was not merged, so the second part was then an adopted design awaiting
implementation. The [adoption record](#coordination-adoption-and-pm-retirement)
describes its implementation and the separately confirmed removal.

The guide states the rules that the plan gives to it: those that depend on Rex
or this machine, those that override a machine rule, and the new ones. For every
other rule it refers to the coordination instructions. In the first part those
were the `pm` command, so some rules stood both in the command and in the guide
while the command stayed unchanged. The second part routes to the skill.

[Child selection](../../../config/dot_agents/docs/rex-coordination.md#choose-the-child)
and [the brief](../../../config/dot_agents/docs/rex-coordination.md#the-brief)
distinguish the issue owner from a child doing a review or lookup. The latter
can discuss an issue without taking over its metadata. A reporting child also
has a different relationship to the author than an independent reviewer at a
repository gate.

A Rex report fits on one line. It can omit limits and open findings, and a
missing or mismatched report leaves the outcome uncertain. Those are reasons
for the [relay and release checks](../../../config/dot_agents/docs/rex-coordination.md#reports-and-release).
Git can remove ignored files, including local settings, from a worktree it
calls clean. Closing the pane too early also loses access to the child's
summary.

A [failed launch](../../../config/dot_agents/docs/rex-coordination.md#after-a-failed-launch)
can leave a workspace or even a running child. An automatic retry could give
the same task to a second owner. For [work without Git](../../../config/dot_agents/docs/rex-coordination.md#tasks-without-git),
the private directory may contain the only copy of the result.

The guide is separate from the Rex guide, because every child and every ordinary
parent would otherwise read rules that are not theirs. It is separate from the
skill, because the skill is portable and names no terminal program.

The agreement has its own section for two reasons. `Sessions and Subagents` is
close to [its limit](#why-the-agreement-section-is-short), and the agreement
itself holds several of the rules that a coordinator departs from, so the
section names each one. The task model guide stays unchanged: a rule there would
reach `pbmb` and `axpc` without the guide that protects it.

### Coordination adoption and pm retirement

The second part of [axross/dotfiles#205](https://github.com/axross/dotfiles/issues/205)
records `work-coordination` and its accompanying `multiagent-orchestration` at
the merged upstream commit
[`45778ead3adfb1226de37f215f2f6b9846d0c22f`](https://github.com/axross/skills/commit/45778ead3adfb1226de37f215f2f6b9846d0c22f),
after comparison with the approved contract. Only `axmb` receives this
adoption. The [CLI generation exception](./install-skills.md#axmb-coordination-adoption-record)
preserves every neighboring entry and leaves the other machines' records
unchanged. The project skill set is unchanged.

`~/.agents/skills/work-coordination/SKILL.md` owns the role, scope, delegation,
relay, continuity and requests outside the scope. The Rex coordination guide
owns the machine-specific details and overrides described above. The ordinary
Rex protocol and task model guides keep their existing behavior.

The old command's source and link have been retired from the checkout, and all
global bodies and links are ignored. Applying that source does not delete an
installed `pm` copy. A conversation can still need its old path after
compaction, and the client can attach its old text again. The
[retirement procedure](../../installation/install-command.md#retire-pm-on-axmb)
is the sole owner of the loading checks, conversation transition and separately
confirmed removal, including their order and stop conditions.

## The report channel

A child reports when its task ends, with one line that starts with
`[child-session report <child's pane id>]` and an outcome word (`merged`,
`closed`, `done`, `failed` or `abandoned`). It carries no branch name or path,
because the parent created the branch and worktree and knows them, and at most
300 characters. The child keeps only ASCII letters, digits, space and
`. , : - _ # [ ] ( ) =`, which removes control bytes, escape sequences, newlines,
backslashes and every non-ASCII character, then checks the final string. It
reports only to the parent that its brief names. A Claude Code parent is the
process the parent recorded at launch (`Parent PID:`, checked against the pane's
`.foreground.pid` and `.foreground.name`) or, when the pane no longer shows that
process, the one running process that has the parent's conversation open
(`Parent conversation:`). A Codex parent is the recorded pane while its title
shows the parent's conversation. So neither a shell nor a later session in that
pane receives it. The
[2026-12-24 decisions](#restarted-parent-decisions-of-2026-12-24), the
[2026-12-27 decisions](#codex-shared-server-decisions-of-2026-12-27) and, for
Windows, the [shim decision](#shim-decision-of-2026-12-24) give the reasons and
the exceptions. It also sends only if its brief says `child`, so an independent
session, or a child made independent, sends nothing. The deployed document has the commands.

How the line travels depends on the pair, since the
[2026-12-23 decision](#report-route-decisions-of-2026-12-23):

- **`SendMessage`**, from a Claude Code child to a Claude Code parent. The child
  sends the line as a cross-session message to the parent's
  `uds:<CLAUDE_CODE_MESSAGING_SOCKET>` address. Nothing is typed, so the line
  cannot land in a message the human is typing. The child does not wait for a
  reply, and the parent never answers with `SendMessage`.
- **The Rex route**, for every other pair and when `SendMessage` fails or is
  refused. The child waits while the parent's pane is focused, for at most five
  minutes, in calls of at most 110 seconds with a deadline copied between calls.
  Its final invocation then rechecks the line and the guards, waits a random
  zero to three seconds and rechecks focus. It refuses when the parent's
  `program_status` has a `blocked` record, runs the input-box finder twice, at
  least a second apart, and rechecks focus and `program_status`. Only when both
  reads give an empty box, and no more than 15 seconds have passed since the
  first read began, does it type the line with `rex send`. The child presses
  Enter only when two consecutive reads show the same box holding exactly the
  line, and checks the parent's screen again two seconds later. When the box
  holds text or cannot be read, or the parent is blocked on a prompt, it types
  nothing and tells the human, and the line stays in the child's final message.
  `outcome: wait` is the only outcome that sends the child back to the wait.

The finder is anchored on the terminal cursor. It reads the parent's screen with
the block's `format` method (VT form, with the cursor position and the terminal
modes), reading a large snapshot's tail with `blob_read`, and checks that the row
count did not change. The mode prefix says whether the cursor is hidden, which a
TUI does at a permission or question prompt, and the cursor row leads to the
prompt mark row. The box's border decides where it ends: a rule row above and
below, or, for Codex only, a blank padding row above and below. It finds no box
when a row below it starts with the prompt mark (an option list). The box is
empty when it holds only whitespace and dim text, which covers a placeholder
(the plain-text capture cannot show it, so the finder reads the SGR attributes)
and the cursor sits on the mark row at column 3. The finder prints a verdict
(`empty`, `text`, `nobox` or `unreadable`) with the number of box lines, then
those lines, then the screen from the last mark row down, which the check after
Enter compares. A failed Rex call is a failure, never `nobox`. The [agreement
checks](../testing/agreement-checks.md) extract and parse the guide's fenced
blocks, the finder's among them.

Two alternatives were rejected on 2026-12-15. Having the human press Enter, or
having the parent read the child's pane, is safe, but neither arrives by itself,
and the point of the report is that the parent acts when the task ends. The
child's pane still holds the line in its final message, so the human can have
the parent read it when a route does not deliver.

The maintainer accepted four residual risks on 2026-12-15: a typed report can
answer a prompt the parent is showing, including a deletion question (risk 1,
with risk 3 for two children at once); it can be appended to a draft the human
was writing (2); two reports can interleave (3); and any process in the Rex
session can type into the parent's pane, so a child steered by untrusted content
can send unprefixed text that the parent cannot tell from the human (4). The
process check cannot see any of them. With risks 1 and 3, a stray report could
answer yes to a deletion question. The second question that names any loss
limits that to clean, fully merged or loss-free cases for one stray report. Both
questions list deletion first, so two stray Enters can still confirm a named
loss, which the maintainer accepted and the document discloses. The
[2026-12-23 table](#report-route-decisions-of-2026-12-23) gives each risk's
status now; the deployed document also lists the risks the routes add: a hold or
a late refusal that reaches no one until the human acts, an uncommitted
input-method composition that the finder cannot see, the finder's trust in a TUI
to hide its cursor or report `blocked` whenever its box does not take typing (a
text field inside a dialog, the `/` and `@` menus and similar states were not
checked), a draft whose first line is empty and is followed by a line that bounds
the box, a TUI release that changes its prompt mark, border or cursor behaviour,
a `blocked` record left behind, the hidden cursor under ConPTY on Windows
(unobserved; the cursor's position was observed at an empty input box), the screen held by the Rex server for each read, the finder being
transcribed by the child on every report, and a permission prompt for each wait
call in a manual-mode child.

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

After a report an ongoing coordinator first follows
[Reports and release](../../../config/dot_agents/docs/rex-coordination.md#reports-and-release).
For other parents, or once those checks permit release, the parent reads
the state itself and applies the Rex guide's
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
bytes so that it limits further loss, and the document carries the detail. A
coordinator's rules have a
[section of their own](#coordination-guide-decisions-of-2026-12-27). If
the `Sessions and Subagents` section ever exceeds 3,072 bytes, the Rex-session
definition and the sentence that a child
follows the project's rules itself move to the document first, then the
outside-Rex sentence. The task-end definition, the report prefix and its
never-the-human rule, the rule for a report that matches no launch record, the
required reads of the model guides and the worktree rule
stay in the section. The separate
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
Claude Code parent's input line can push it out of the last four lines; the
input-box finder of 2026-12-23 replaced that check), and a
Claude Code child in an untrusted repository first shows the folder trust
prompt. The tracking issue's run state records the case list. The cases
the deployed document lists as untested remain unverified. The Windows round trip
ran on `axpc` on 2026-12-24, as recorded below.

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

Report routes, observed on `axmb` on 2026-12-23 with rex 1.0.1, Claude Code
2.1.354 and codex-cli 0.179.0, while planning
[the report routes](#report-route-decisions-of-2026-12-23). The evidence is in
comments on [the tracking issue](https://github.com/axross/dotfiles/issues/117),
and the panes were throwaway ones, closed afterwards:

- Every Claude Code session exports `CLAUDE_CODE_MESSAGING_SOCKET`, of the form
  `/tmp/cc-socks/<pid>.sock`, where `<pid>` is the pane's `.foreground.pid`. The
  mapping held for every session checked (11 of 11 in another parent session),
  and `SendMessage` with `to` set to `uds:` and that path delivered. Received
  messages carried a `from` attribute of the same form; whether its pid matched
  the sender's pane was checked for none of them.
- A cross-session message to an idle Claude Code session started a turn there.
  With a draft in that session's input box, a second message was handled as its
  own turn and the draft stayed unchanged and unsubmitted.
- No message was held between permission modes in either direction, including a
  manual-mode sender to an auto-mode receiver (the usual child-to-parent
  pairing). The sender raised no permission prompt, and the tool returned
  `success: true` with "in that session's inbox, not yet read by its Claude".
  A hold notice and a refusal notice were not produced, so their texts are
  unknown.
- `rex run --env NAME= -- ...` started normally, and the command saw `NAME` set
  to the empty string.
- Rex exposes no typing or unsubmitted-input signal. `rex window ls -s <session>
  --json` gives `active_window_id` and each window's `focused_block_id`, and a
  pane in a background tab showed as its window's focused block while another
  window was active. `program_status` was `idle`, `done` or `blocked` (kind
  `permission`); the Rex route reads it and refuses on `blocked`. A prompt that
  was escaped left no `blocked` record (an answered prompt was not checked).
- In `rex capture --format=vt`, an empty Claude Code input box showed a dim
  placeholder (SGR 2), or nothing after a turn; typed text had no dim attribute.
  An empty Codex box was a bold `›`, `ESC[1C` and a dim placeholder. A
  multi-line draft sat on two rows, and Codex began the second with `ESC[1C`
  where Claude Code used a space. A Claude Code box lay between two full-width
  rules, also at 200 columns with Claude Code's side panel open and in its
  classic renderer. A Claude Code permission prompt had a rule above its title
  and none below its `❯ 1. Yes` row. A plain capture cannot tell a placeholder
  from typed text and reports no cursor.

The first finder looked for the box between the last two rule rows. Live checks
the same day, on the planning branch, showed that it could not work for Codex:

- The same Codex 0.179.0 drew its composer between two `─` rule rows in some
  panes and as shaded rows without rules (a blank padding row, the `›` row, a
  blank padding row) in others. The cause is not known; the pane width, focus,
  working directory and terminal variables were compared and were not it. A
  finder that needed rules never found the shaded box.
- The block's `format` method, with `extra_cursor` and `extra_modes`, returned
  the terminal modes that differ from their defaults, then the scrollback lines
  and exactly `rows` screen lines, with the cursor position appended to the last
  screen row. A reply that did not fit `max_bytes` carried an `id` and a `total`
  and only the head, and `blob_read` with that `id` returned the tail, ending
  with `eof` true.
- In every state checked, the cursor was visible and inside the box when the box
  takes typing, and hidden otherwise: Claude Code fullscreen (empty, a two-line
  draft, mid-turn), Claude Code classic (a dim suggestion), Codex shaded (empty,
  a two-line draft) and Codex ruled (empty), each on the mark row at column 3
  whenever the box was empty, with the pane focused and unfocused. It was hidden
  at a Claude Code permission prompt, a Codex approval dialog and the Codex
  `/model` list, which were observed with the pane unfocused.
- Typing with `rex send`, `rex send-key` or a paste event did not move Rex focus
  in a re-check. A focus change seen earlier had a cause that was not
  identified.

Restarted parents, observed on `axmb` on 2026-12-24 with Claude Code 2.1.354 and
codex-cli 0.179.0, in throwaway sessions:

- Claude Code's file for a process, `~/.claude/sessions/<pid>.json`, named the
  conversation in use after a fresh start, `--resume`, `/clear`, an in-session
  `/resume` and `/branch`. `/exit` removed the file and the socket. After
  `kill -9` the file stayed until a later start. Its `procStart` equalled `ps`'s
  start time in UTC.
- A Codex process started with `--no-daemon` held its conversation's record file
  open for writing, also after a resume. After `/new` or `/clear` it held only the
  old file until the first turn. `/fork`, `/side` and an in-session `/resume`
  opened a second file at once. A process on the shared daemon held none.
- Codex's sandbox refused `ps`, and ran `lsof`.
- Claude Code asked for permission for a first form of the lookup, also in auto
  mode, because it could not parse its here-documents, and would have refused it
  after about two minutes without an answer. The lookup therefore has none.

The deployed guide's observations list the live cases.

Restarted parents on Windows, observed on `axpc` on 2026-12-24 with rex 1.0.1,
PowerShell 7.6.6, mise 2026.12.6, Claude Code 2.1.357 and codex-cli 0.180.0, in
throwaway panes. The evidence is in
[#159](https://github.com/axross/dotfiles/issues/159#issuecomment-8042905919) and in
[#161](https://github.com/axross/dotfiles/issues/161) and its pull request:

- A parent launched a Claude Code child with the guide's blocks, the child's report
  arrived, and the parent, after a restart in the same pane, updated its record and
  cleaned up the child.
- The messaging socket was a named pipe, `\\.\pipe\LOCAL\cc-msg-` and 32
  hexadecimal digits, which does not name the process. `SendMessage` delivered to a
  parent that restarted in the same pane.
- The Rex route delivered to a Claude Code parent that restarted through the shim
  and to one that restarted by the program's path. It typed nothing when the
  conversation ran in another pane or below another session.
- A Codex child's report reached the restarted parent, but not unaided. `mise` was
  not found in its shell, so it stopped at the machine agreement's trust check until
  it was told that the launch block had made that check. Why `mise` was missing was
  not examined. Its sandbox then blocked the Rex socket, so the lookup read the
  parent's pane as closed, until it was told to request approval, which the
  configured `auto_review` gave. The guide now says that these calls need it.
- A new Codex child stopped at Codex's folder trust prompt in a repository that
  Codex did not know.

Back to [Development agents](./index.md).
