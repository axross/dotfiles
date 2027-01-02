---
type: "Procedure"
title: "Child session models"
description: "How a started session's provider is picked from quota observations, and the rules on paid use, sign-in, fallback and lock recovery."
---

# Child session models

The `rex-sessions` tools pick the provider of a started session from the tier's
row in [Task models](./task-models.md#tiers) and fresh quota observations. Of
the sign-in and quota failures, only a failed sign-in and some quota states come
with a recovery step. Read this guide when a person or agent must resolve a
quota matter: paid use, sign-in or a lock.
[Rex child sessions](./rex.md) says how a session is started.

## Tiers

See the [tier table](./task-models.md#tiers) for each provider's model and effort.

## Choose a tier

Use the [selection criteria](./task-models.md#choose-a-tier) to assess the task.

## Change a model

Follow [Change a model](./task-models.md#change-a-model) to update a tier's model.

## Ultra conditions

## Confirm an Ultra launch

These headings remain for earlier links. Ultra is historical and asks no launch
question: [Task models](./task-models.md#ultra-conditions) explains. Use Low,
Moderate or High.

## Select a provider

To check a choice by hand, run the local selector with the tier. It selects a
provider, not a model or effort.

- macOS shell — `node "$HOME/.agents/bin/agent-quota.mjs" select --tier Moderate`
- Windows PowerShell — `& "$env:LOCALAPPDATA\mise\installs\node\latest\node.exe" "$HOME\.agents\bin\agent-quota.mjs" select --tier Moderate`

If a path is missing, stop and check the installation. Never substitute a
program in the project directory. A Codex session in a workspace sandbox
requests escalated execution for the selector, which needs the network and
writes per-user state: a restricted probe can make a provider look unavailable.

A host that the human named, or implied by a named model, is passed with
`--host claude` or `--host codex`. A pin never authorizes paid overflow, a
change of tier or a conflicting replacement. When the selector asks for human
input, ask; unknown availability is no permission to launch.

For High the selector follows this decision table, without capacity weights,
reset-time scoring or the Low and Moderate tolerance:

| High launch | Result |
| --- | --- |
| Explicit host or model | Use only the matching confirmed usable candidate; ask on conflict or missing confirmation. |
| Unpinned, both confirmed usable weekly plans, Claude below 5% and Codex strictly above Claude | Choose Codex and explain the low Claude balance. |
| Unpinned, Claude usable in every other case | Choose Claude, including at 5%, on equal balances or without a confirmed usable Codex weekly balance. |
| Unpinned, Claude unknown, stale or missing evidence | Ask even if Codex is usable. |
| Claude confirmed unavailable or excluded after a verified failed start | Choose confirmed usable Codex; otherwise ask. |

Compare the unrounded weekly percentages directly. At 4% Claude and 6% Codex,
choose Codex. At 5% and 6%, 4% and 4%, or 4% and 3%, choose Claude.

If the Claude probe cannot run, including when its CLI is missing, availability
remains unknown. Timeouts, malformed responses and missing sign-in flags also
leave it unknown. Exit 1 confirms sign-out only with a valid signed-out response.
A confirmed sign-out, an exhausted applicable limit, API-key authentication
or environment overrides for credentials or providers make the personal
subscription unavailable.

For Low and Moderate the selector follows these rules:

1. Exclude confirmed unavailable candidates first, including applicable short,
   weekly and model limits or explicit exhaustion. A confirmed usable provider
   beats unknown availability. If none is confirmed usable, ask.
   Claude Code may omit model-specific limits from the data the mod receives.
   If a limit surfaces at launch, follow [Fall back](#fall-back).
2. When both are usable weekly plans, score each as
   `(remaining percentage - percentage of the 168-hour cycle left) × capacity units`.
   Divide the absolute score gap by the larger capacity weight. A gap of five
   points or less, including exactly five, uses the row's First choice;
   otherwise choose the higher score. When either weight is unknown, compare
   with equal weights. Time is measured to each plan's own reset.
3. A confirmed nonweekly plan uses the row's ordinary order after availability
   checks. Missing weekly data alone never establishes a nonweekly plan.

The selector estimates capacity automatically from the account's plan. One
capacity unit is a monthly USD 20 personal plan: use a published weekly ratio
to that provider's base when available, otherwise monthly USD divided by 20.
This estimate compares headroom, not tokens or guaranteed throughput, and
authorizes no spending. Recognized plan changes need no manual weight update;
ambiguous or unverified plan identifiers have unknown weight.

Observations stay local to the login/profile. Claude uses fresh response limit
observations from its display mod; Codex refreshes through its CLI. Missing,
corrupt, stale (over 15 minutes), future or expired observations do not create
an allowance. A new Claude response refreshes the observation when the session
still matches the login. After signing in, switching accounts or a failed
startup check, start a new interactive Claude Code session with the intended
login and get one response. Reading the display cannot refresh the record.
The command gives this guidance once and reminds weekly while data is missing.

The selector cannot confirm availability for Claude accounts with only a
monthly budget. The displayed budget does not establish weekly capacity.
Another response cannot add a weekly
window to such a plan. Unpinned High and explicit Claude pins therefore require human
input. Low and Moderate can use a confirmed Codex candidate.

Reconsider selection on fresh evidence. Codex also needs explicit ordinary
usage permission; credits, a reset or a sparse update never clear a spend
block. Only explicit clearance for the same account and applicable bucket can
do so. If a spending denial lacks a bucket ID, no later clearance can match
it. The block applies to that account in the same Codex profile
(`CODEX_HOME` or `~/.codex`) on this machine. Keep its records and ask the
human to investigate. Do not enable paid use to make a candidate usable.

## Fall back

When a start fails for a missing CLI, a missing or inaccessible model, a sign-in
failure or a usage limit, the tool tries the other eligible provider once, in
either direction, unless the human named the host, model or effort, or picked
the provider when the tool asked about an unknown quota. An
interrupted, timed-out or uncertain start is not proof of unavailability. When
no confirmed usable alternative remains, preserve the work and ask.

## Recover an interrupted quota check

If a provider stays `unknown` after fresh observations, check for a lock
left by an interrupted `agent-quota` process. Local state lives in
`$XDG_STATE_HOME/agent-quota` when the variable is an absolute path, otherwise in
`~/.local/state/agent-quota` on macOS or `%LOCALAPPDATA%\agent-quota` on
Windows. A relative or missing Windows local data path falls back to
`AppData/Local` under the user profile. Keep the JSON files, which can include an active spending block.

Stop new launches and Claude observations first. Confirm that no process
using this state is running and that no other session can start one during
recovery. If either check is uncertain, leave the lock alone. Remove only
the empty, abandoned `.lock` directory with a nonrecursive directory removal.
Resume observations and retry [provider selection](#select-a-provider).
A missing observation still requires a fresh response.
