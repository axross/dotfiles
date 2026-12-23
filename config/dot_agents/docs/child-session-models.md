---
type: "Procedure"
title: "Child session models"
description: "Judge a child session's complexity tier, choose its host, model and effort, confirm the Ultra tier and fall back when the first choice is unavailable."
---

# Child session models

Use this guide before choosing the host, model and effort of a child session.
The machine agreement at `~/.agents/AGENTS.md`, section "Sessions and
Subagents", requires reading it and owns the child session rules. This guide is
the only definition of the tiers: other documents link here and repeat no tier's
model or effort. [Rex child sessions](./rex.md) holds the launch and recovery
commands.

## Tiers

| Complexity | Task | First choice | Fallback |
| --- | --- | --- | --- |
| Ultra | High work that also meets two or more of the [Ultra conditions](#ultra-conditions). **Ask the human before every launch.** | Codex, `gpt-6.3-astra`, `medium` | None: ask the human |
| High | Work with design decisions, several interacting parts or an unclear cause. | Claude Code, `claude-opus-5-6`, `medium` | None: ask the human |
| Moderate | Work of several steps whose approach is clear. | Claude Code, `claude-sonnet-5-6`, `high` | Codex, `gpt-6.2-sol`, `high` |
| Low | A single task that leaves the child nothing to judge and whose result one command or one look can check. Otherwise it is at least Moderate. | Claude Code, `claude-haiku-5-5`, `xhigh` | Codex, `gpt-6.1-terra`, `high` |

Ultra names a tier and sets no effort: Codex also has an effort called `ultra`,
and an Ultra launch uses the effort in the row's cell unless the human names
another.

## Ultra conditions

The parent judges these before the work starts, by writing down what the second
column asks for. Work volume, file count, running time and importance do not
count.

| Condition | What the parent writes down |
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
[launch confirmation](#confirm-an-ultra-launch);
[GitHub issues](./github-issues.md#rate-complexity) says what to write.

## Choose a tier

- The parent MUST judge the tier before the work starts.
- The parent says its tier, pick and reason in one line.
- A host, model or effort the human names takes precedence over the table.
- When the human names only part, the parent takes the rest from the row's cell
  that matches the named host and model: the First choice, or else the Fallback,
  which is then not a fallback. When no cell matches, as with Codex for a High
  task, the parent asks the human. A named effort replaces that cell's effort.
- A task between Low, Moderate and High takes the higher tier.
- A High task that meets fewer than two Ultra conditions is High.
- When the parent cannot tell whether a High task meets two conditions, it
  proposes Ultra. The question names the undecided condition and the missing
  fact.

## Confirm an Ultra launch

Before launching an Ultra child, the parent MUST ask the human and wait for a
yes to that launch. An earlier request, plan approval or naming of the model does
not count. The question names the task, the conditions met, the model and effort,
and the High row as the alternative.

## Fall back

- Use the fallback only when the first choice is unavailable for any reason, such
  as a missing CLI, an unlisted model, a sign-in failure or a usage limit. The
  parent says that it fell back and why. A wish for a cheaper or faster model is
  not a reason.
- The row's fallback replaces only the row's own first choice and never changes
  anything the human named. If it would, the parent asks the human.
- If a launch was already attempted, the parent first reconciles it under the Rex
  guide's [launch failure](./rex.md#launch-failure) steps, so that the task never
  runs twice.
- When the fallback is also unavailable, or the row has none, the parent asks the
  human.

## Change a model

Edit the First choice or Fallback cell of the tier's row: host, model ID and
effort. `codex debug models` lists the Codex model IDs and the efforts each one
supports. `claude --help` lists Claude Code's effort levels and says that
`--model` takes a model's full name. For Claude model IDs, read
https://code.claude.com/docs/en/model-config, which explains full model names and
links to the list of them. The installed
`~/.agents/docs/child-session-models.md` is generated, so make the edit in its
source and apply it; the next apply overwrites an edit to the installed file.
