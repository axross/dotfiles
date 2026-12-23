---
type: "Procedure"
title: "Child session models"
description: "Choose a child session's host, model and effort at launch, confirm the Ultra tier and fall back when the first choice is unavailable."
---

# Child session models

Use this guide when launching a child session, after [Task models](./task-models.md),
which holds the tiers and how to choose one. This guide holds what only a launch
needs. The machine agreement at `~/.agents/AGENTS.md`, section "Sessions and
Subagents", requires reading both and owns the child session rules.
[Rex child sessions](./rex.md) holds the launch and recovery commands.

## Tiers

The tier table is in [Task models](./task-models.md#tiers).

## Ultra conditions

The conditions that make High work Ultra are in [Task models](./task-models.md#ultra-conditions).

## Choose a tier

Judge the tier as [Task models](./task-models.md#choose-a-tier) sets out. At a
launch:

- The parent says its tier, pick and reason in one line.
- When the human names only part of the host, model and effort, the parent takes
  the rest from the cell of the tier's row that matches the named host and model:
  the First choice, or else the Fallback, which is then not a fallback. When no
  cell matches, as with Codex for a High task, the parent asks the human. A named
  effort replaces that cell's effort.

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

To change a tier's model, follow [Task models](./task-models.md#change-a-model).
