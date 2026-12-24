---
type: "Procedure"
title: "Task models"
description: "Judge a task's complexity tier, compare it with the running session's model, propose another model and change a tier's model."
---

# Task models

Use this guide to choose a model for any task. The machine agreement at
`~/.agents/AGENTS.md`, section "Task Models", says when to read it. This guide is
the only definition of the tiers: other documents link here and repeat no tier's
model or effort. [Child session models](./child-session-models.md) adds what only
a child session's launch needs.

## Tiers

| Complexity | Task | First choice | Fallback |
| --- | --- | --- | --- |
| Ultra | High work that also meets two or more of the [Ultra conditions](#ultra-conditions). **Ask the human before every launch.** | Codex, `gpt-6.3-astra`, `medium` | None: ask the human |
| High | Work with design decisions, several interacting parts or an unclear cause. | Claude Code, `claude-opus-5-6`, `medium` | None: ask the human |
| Moderate | Work of several steps whose approach is clear. | Claude Code, `claude-sonnet-5-6`, `high` | Codex, `gpt-6.2-sol`, `high` |
| Low | A single task that leaves nothing to judge and whose result one command or one look can check. Otherwise it is at least Moderate. | Claude Code, `claude-haiku-5-5`, `xhigh` | Codex, `gpt-6.1-terra`, `high` |

Ultra names a tier and sets no effort: Codex also has an effort called `ultra`,
and an Ultra task runs at the effort in the row's cell unless the human names
another.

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

## Match the running model

### When to compare

- At the start: before a fresh session starts a Moderate or higher task. A
  session is fresh while its conversation has not worked on any task. A question
  that one reply can answer is not a task.
- Midway, in any session: when the work proves harder than it first looked, judge
  the tier again. Only a running model that is now too weak is a reason to propose.
- A Low task gets no proposal.
- A session that another session started, such as a child, skips the comparison
  at the start, because its model was chosen for the task.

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
- When it has none and the running model is too weak, offer starting over in a
  session on the agent of the row's First choice, or continuing. Name the agent,
  model and effort for the human to start. A child session does not offer this:
  it continues and tells the human that the work needs a stronger model.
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
- When the human chooses to start over, leave the task to the new session. Midway,
  give the human a short summary to paste there: the task, what is done and what
  is left, and the branch and any uncommitted files.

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
