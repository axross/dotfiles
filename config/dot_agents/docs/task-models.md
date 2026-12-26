---
type: "Procedure"
title: "Task models"
description: "Judge a task's complexity tier, decide where the task runs and whether a request splits, compare the tier with the running model, propose another model and change a tier's model."
---

# Task models

Use this guide to choose a model for any task and the session that holds it. The
machine agreement at `~/.agents/AGENTS.md`, section "Task Models", says when to
read it. This guide is the only definition of the tiers: other documents link
here and repeat no tier's model or effort.
[Child session models](./child-session-models.md) adds what only a started
session's launch needs, and [Rex child sessions](./rex.md) holds the launch and
release steps.

## Tiers

| Complexity | Task | First choice | Fallback |
| --- | --- | --- | --- |
| High | Work with a [concrete reason for High](#choose-a-tier). | Claude Code, `claude-opus-5-6`, `medium` | Codex, `gpt-6.3-astra`, `medium` |
| Moderate | Work of several steps whose approach is clear. | Codex, `gpt-6.2-sol`, `high` | Claude Code, `claude-sonnet-5-6`, `high` |
| Low | A single task that leaves nothing to judge and whose result one command or one look can check. Otherwise it is at least Moderate. | Codex, `gpt-6.1-terra`, `high` | Claude Code, `claude-haiku-5-5`, `xhigh` |

High includes work formerly rated Ultra. Ultra is historical, not a new task or
launch tier. The change preserves the Claude Ultra subscription and historical
telemetry. Codex's effort named `ultra` is separate from a complexity tier.

For a new child or independent session, follow
[Select a provider](./child-session-models.md#select-a-provider) before launch,
then take the model and effort from the selected cell. Selection leaves the
tier, placement and split unchanged. It does not apply to human-started
sessions or subagents.

## Ultra conditions

This heading remains for earlier links. The former conditions no longer select
a tier or require a launch question. A sync protocol whose consistency,
latency, permission and undo choices force each other is now High: those
interactions change the approach. If an established procedure settles those
choices for the assigned scope, the remaining work can be Moderate.

## Choose a tier

- MUST judge the tier before the work starts.
- Rate the assignment's scope and facts at that time. A task with several parts
  takes the highest tier among them; an issue covers its whole scope.
- A host, model or effort the human names takes precedence over the table.
- Unless Low applies, start at Moderate. Doubt, file count, work volume, time
  and importance alone do not raise the tier.
- Name the concrete reason for High. A choice with materially different
  outcomes or an interaction that changes the approach is enough. Diagnosis
  also qualifies when it needs a new way to distinguish plausible causes.
- Ask for a missing target answer. Clarification alone is not a High reason.
  Reassess when a check fails to decide or reveals a design problem.
- Follow [GitHub issues](./github-issues.md#while-working) when planning
  reveals an incorrect issue rating.

### Worked examples

Each rating uses only the facts available for that scope at that time:

| Scope and known facts | Rating | Fact that changes the rating |
| --- | --- | --- |
| Before creating an issue, a parent assigns a multi-step migration covered by one procedure. | Moderate | High if a compatibility interaction forces a different approach; the later issue rates its whole job. |
| The target machine is missing from the request. | Moderate; ask which machine | High if the answer exposes a choice with materially different outcomes; the missing answer itself does not. |
| One established procedure updates 200 files. | Moderate | High if a dependency between changes makes that procedure insufficient. |
| A hypothesis has one decisive check, or several possible causes have known tests and prescribed responses. | Moderate | High if the tests fail to distinguish the causes and a new diagnostic method is needed. |
| A High issue required a new diagnostic method; diagnosis is complete and a smaller assignment implements the prescribed fix. | Moderate assignment; High issue | Correct the issue to Moderate only if the original High reason was mistaken, not because the hard part is finished. |
| Planning a Moderate issue reveals incompatible choices that change the result. | Correct issue to High | Keep Moderate if clarification or an established test settles the approach without such a choice. |
| Planning a High issue shows that the supposed interaction is fully covered by one procedure. | Correct issue to Moderate | Keep High if a material interaction remains; record missing evidence as unknown. |

## Where a task runs

A **separate task** is one that follows another task without continuing or
correcting it, also when it is related to it. The task that a session was
started for is never separate.

| Kind | When | Reports | Cleans up |
| --- | --- | --- | --- |
| Current session | A session's first task, a Low task, a question that one reply answers, a continuation or correction of the current or last task or, except in a child, a separate task that the session's model suits | No | Not applicable |
| Subagent | A step inside a task that needs no dialogue with the human, such as an investigation, an implementation or a review | To its caller | Not applicable |
| Child session | A self-contained task whose result the current work needs, such as a part split from a request | To its parent | Its parent |
| Independent session | A self-contained task whose result the current work does not need: a separate task of Moderate or higher that the model of a session that is not fresh does not suit, any separate task of Moderate or higher given to a child, or a separate task of Moderate or higher that the human asks to run in another session | No | Itself, except its tab |

A child and an independent session are **started sessions**: another session
started them.

### Decide the kind

- A started session is a child when the work of the session that started it needs
  its result, and independent when it does not.
- The human's explicit instruction about where a task runs prevails, as does one
  about reporting, model, effort or host. A child that the human tells not to
  report [becomes independent](./rex.md#make-a-child-independent). A child told
  to keep a separate task holds its end report until that task is done too.
- Whether a separate task leaves the session is decided against the tier's row
  [on either agent](#whether-the-model-suits).
- A child keeps only a Low separate task and starts an independent session for
  any other, because its parent would close it mid-task.
- An independent session has the rights of a session that the human started,
  including starting children.
- Decide first which session will hold a task. That session then checks whether
  a Moderate or higher task [splits](#split-a-request). So a separate task that
  the model does not suit, or that a child was given, moves whole to an
  independent session, which splits it there. A fresh session decides the split
  first, because it proposes no switch for itself when it coordinates.

### Launch

- Without being asked, a session launches another only for a part of a split
  request or for a separate task, under the rules above. A problem found during a
  task starts no session by itself: tell the human. A subagent starts none, and a
  role's own prohibition prevails.
- Before either kind of launch, the starting session
  [selects a provider](./child-session-models.md#select-a-provider) from the
  tier's row. The started session works in its own worktree when the task
  is in a git repository.
- When the task builds on work that is not merged, the starting session commits
  nothing for it, creates the worktree from that work's branch and names the
  branch in the brief. When that work is uncommitted or the base is unclear, ask
  the human before launching.
- Announce every launch in one line with its kind, tier, model and reason. A
  launch waits for an answer for a [proposal to start over](#start-over) and
  the cases where these rules or
  [Rex child sessions](./rex.md) say to ask the human.
- Outside Rex, for a task in another repository, or where the launch steps cannot
  create a worktree, ask the human.

## Split a request

- Split only when at least two parts of Moderate or higher each stand alone as a
  task and the parts differ in tier or can run in parallel.
- A part stands alone as a task when it has a result and either a dialogue with
  the human or a delivery of its own. Phases of one task do not.
- Parts that would edit the same files can be split but do not run in parallel.
- Splitting needs no confirmation before the launches; the other launch rules
  still apply.

The session that splits a request coordinates it. It:

1. Starts the parallel parts together, as child sessions.
2. Starts a dependent part after the report it depends on, and a part that would
   edit the same files as a running one after that part's report. When the
   earlier work is not merged, [Launch](#launch) says which branch it starts
   from.
3. Handles Low parts itself or through a subagent, and implements no other part.
4. Integrates the results and gives the final summary.

## Match the running model

### When to compare

- At the start: before a fresh session starts a Moderate or higher task. A
  session is fresh while its conversation has not worked on any task. A question
  that one reply can answer is not a task.
- Midway, in any session: when the work proves harder than it first looked, judge
  the tier again. Only a running model that is now too weak is a reason to propose.
- A Low task gets no proposal.
- A started session skips the comparison at the start, because its model was
  chosen for the task. So does a session that coordinates a split request,
  because the parts carry the difficulty.

### Whether the model suits

- The running model suits a tier when the tier's row names it, as First choice or
  as Fallback. A suffix such as `[1m]` on its ID makes no difference.
- Otherwise it is too weak when its row is lower than the task's tier, and more
  than the task needs when its row is higher. From the lowest: Low, Moderate,
  High.
- A model in no row, or one you cannot tell, counts as suiting: make no proposal
  and say so in one line.

### Propose a change

At the start, a model that is too weak and one that is more than the task needs
are each a reason to ask the human once, before starting the task, except in the
last case below. Midway, make the same proposal once, at a natural break such as
before implementation.

A proposal to change the model offers only a change within the same AI agent
(Claude Code or Codex):

- When your agent has a model for the tier, offer switching to that model and
  effort, or continuing.
- When it has none and the running model is too weak, offer
  [starting over](#start-over) in a session on the agent of the row's First
  choice, or continuing. Name the agent, model and effort.
- When it has none and the running model is more than the task needs, continue
  without asking.

Every proposal:

- Recommends one option and gives the reason.
- Midway, names the cost: after a switch, the next request rereads the whole
  conversation uncached, and a new session starts without the conversation.
- When it offers a switch, says how to make it for this session only, on Claude
  Code and on Codex: open `/model`, choose the model and effort, and confirm with
  `s`. Enter would change the saved default, and so would typing `/model <name>`
  in Claude Code. Where the session has no terminal picker, name only the model
  and effort.

Do not propose:

- against a model, effort or agent the human chose for the task. A switch made on
  your own proposal is not such a choice, so the midway proposal stays open;
- again for the same task after a decline;
- in a session with no human channel: continue.

### After the answer

- When the human chooses to switch, end the turn by saying that their next message
  after the switch starts or resumes the task. Start or resume the task only
  on their next message, after reading the running model again. When it still
  does not suit, say so in one line, proceed and treat the proposal as declined.

### Start over

In Rex, a yes lets the session start the new session itself, under
[Where a task runs](#where-a-task-runs): as an independent session or, from a
child, as its own child. Outside Rex, the human starts it.

- Leave the work on the task to the new session. Midway, give it a short summary,
  in its brief or for the human to paste: the task, what is done and what is
  left, and the branch and any uncommitted files.
- A replacement session takes over the obligation of the one it replaces. So a
  child starts the stronger session as its own child and passes its result to the
  parent.
- A session with running children does not offer to start over: it continues and
  tells the human that the work needs a stronger model.
- A replaced session that is not a child names at the handoff the worktree,
  branch and brief that a launch or it created, if any.
  [Clean up](./rex.md#clean-up) says who releases a replaced session and when.
- When the replaced session already has a pull request open, ask the human
  whether the replacement continues that branch, before launching.

### Find the running model

- **Claude Code** states it in the session's context. After a change, the newest
  statement counts.
- **Codex** records it in the session's own record: the file under `sessions/` in
  the Codex home (`CODEX_HOME`, or `~/.codex`) whose name contains
  `CODEX_THREAD_ID`, the newest when several do. Take `payload.model` from its
  latest `turn_context` record, and read only that field, because the file holds
  the whole conversation.

## Change a model

Edit the First choice or Fallback cell of the tier's row: host, model ID and
effort. To change the eligible hosts for a tier, update `eligibleProviders` in
the source of `~/.agents/bin/agent-quota.mjs`
and the [launch rules](./child-session-models.md#select-a-provider) together
with the row.

Swapping the High cells leaves the automatic preference for Claude unchanged.
To change that preference or the weekly exception, update `choose()` and
`HIGH_CLAUDE_WEEKLY_MINIMUM` as needed in the same source. Keep the High
row, the launch guide's decision table and the selector tests in sync.

`codex debug models` lists the Codex model IDs and the efforts each one
supports. `claude --help` lists Claude Code's effort levels and says that
`--model` takes a model's full name. For Claude model IDs, read
https://code.claude.com/docs/en/model-config, which explains full model names and
links to the list of them. The installed `~/.agents/docs/task-models.md` is
generated, so make the edit in its source and apply it; the next apply overwrites
an edit to the installed file.
