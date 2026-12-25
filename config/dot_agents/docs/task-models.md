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
| Ultra | High work that also meets two or more of the [Ultra conditions](#ultra-conditions). **Ask the human before every launch.** | Codex, `gpt-6.3-astra`, `medium` | None: ask the human |
| High | Work with design decisions, several interacting parts or an unclear cause. | Claude Code, `claude-opus-5-6`, `medium` | None: ask the human |
| Moderate | Work of several steps whose approach is clear. | Codex, `gpt-6.2-sol`, `high` | Claude Code, `claude-sonnet-5-6`, `high` |
| Low | A single task that leaves nothing to judge and whose result one command or one look can check. Otherwise it is at least Moderate. | Codex, `gpt-6.1-terra`, `high` | Claude Code, `claude-haiku-5-5`, `xhigh` |

Ultra names a tier and sets no effort: Codex also has an effort called `ultra`,
and an Ultra task runs at the effort in the row's cell unless the human names
another.

For a new child or independent session, both cells of a Low or Moderate row
are eligible. Their order is the default when capacity does not distinguish
them; it does not reserve the second provider for failure. Before launching,
run `agent-quota select --tier <tier>` as
[Child session models](./child-session-models.md#select-a-provider) sets out,
then take the model and effort from the selected provider's cell. High remains
Claude Code only, and Ultra still requires a yes to each launch. Selection
changes neither a human-started session nor a subagent, and never changes the
task's tier, where it runs or whether it splits.

## Ultra conditions

Judge these before the work starts, by writing down what the second column asks
for. Work volume, file count, running time and importance do not count.

| Condition | What you write down |
| --- | --- |
| Circular dependencies | Three or more decisions, and which one forces which other to be redone. They form a loop, so none can be settled first. |
| Known methods fall short | The closest known method, and the stated requirement it cannot meet. |
| Errors surface late | The first check that could show the central decision is wrong, and the two or more parts that must be finished before it can run. |

One example qualifies: a sync protocol whose consistency, latency, permission and
undo decisions force each other, where established methods miss a stated
requirement. Two do not: a mechanical migration of 200 files, and an
authentication design that a known scheme satisfies and that a prototype can test
early, which meets one condition at most.

These conditions also judge whether a GitHub issue is rated Ultra. Rating an
issue launches nothing and needs no
[launch confirmation](./child-session-models.md#confirm-an-ultra-launch);
[GitHub issues](./github-issues.md#rate-complexity) says what to write.

## Choose a tier

- MUST judge the tier before the work starts.
- A task with several parts takes the highest tier among them.
- A host, model or effort the human names takes precedence over the table.
- A task between Low, Moderate and High takes the higher tier.
- A High task that meets fewer than two Ultra conditions is High.
- When you cannot tell whether a High task meets two conditions, propose Ultra.
  The question names the undecided condition and the missing fact.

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
- The started session uses the tier's row as it stands, on either agent, and
  [selects its provider](./child-session-models.md#select-a-provider) before
  either kind of launch. It works in its own worktree when the task is in a git
  repository.
- When the task builds on work that is not merged, the starting session commits
  nothing for it, creates the worktree from that work's branch and names the
  branch in the brief. When that work is uncommitted or the base is unclear, ask
  the human before launching.
- Announce every launch in one line with its kind, tier, model and reason. No
  launch waits for an answer except an
  [Ultra one](./child-session-models.md#confirm-an-ultra-launch), a
  [proposal to start over](#start-over) and the cases where these rules or
  [Rex child sessions](./rex.md) say to ask the human.
- Outside Rex, for a task in another repository, or where the launch steps cannot
  create a worktree, ask the human.

## Split a request

- Split only when at least two parts of Moderate or higher each stand alone as a
  task and the parts differ in tier or can run in parallel.
- A part stands alone as a task when it has a result and either a dialogue with
  the human or a delivery of its own. Phases of one task do not.
- Parts that would edit the same files can be split but do not run in parallel.
- Splitting needs no confirmation before the launches. An Ultra launch is still
  [confirmed](./child-session-models.md#confirm-an-ultra-launch).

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
  High, Ultra.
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
child, as its own child. The yes counts as the
[Ultra confirmation](./child-session-models.md#confirm-an-ultra-launch) when the
question named what that confirmation requires. Outside Rex, the human starts it.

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
effort. `codex debug models` lists the Codex model IDs and the efforts each one
supports. `claude --help` lists Claude Code's effort levels and says that
`--model` takes a model's full name. For Claude model IDs, read
https://code.claude.com/docs/en/model-config, which explains full model names and
links to the list of them. The installed `~/.agents/docs/task-models.md` is
generated, so make the edit in its source and apply it; the next apply overwrites
an edit to the installed file.
