---
type: "Procedure"
title: "Child session models"
description: "Choose a started session's provider from fresh capacity observations, preserve the tier and human choices, confirm Ultra and recover a failed launch."
---

# Child session models

Use this guide when launching a session of either kind, child or independent,
after [Task models](./task-models.md), which holds the tiers, how to choose one
and [where a task runs](./task-models.md#where-a-task-runs). This guide holds
what only a launch needs. The machine agreement at `~/.agents/AGENTS.md`,
section "Sessions and Subagents", requires reading both and owns the rules for
started sessions. [Rex child sessions](./rex.md) holds the launch and recovery
commands.

## Tiers

The tier table is in [Task models](./task-models.md#tiers).

## Ultra conditions

The conditions that make High work Ultra are in [Task models](./task-models.md#ultra-conditions).

## Choose a tier

Judge the tier as [Task models](./task-models.md#choose-a-tier) sets out. At a
launch:

- The starting session says the kind, tier, model and reason in one line.
- When the human names a host or model, the starting session takes the remaining
  values from the matching cell of the tier's row, preserving any named effort.
  When no cell matches, as with Codex for a High task, it asks the human.
  When only an effort is named, it selects the provider below and uses that
  provider's tier-row model with the named effort.

## Select a provider

Before starting either a child or an independent session, run the local
selector with the chosen tier. On macOS, the wrapper is
`~/.local/bin/agent-quota`; `agent-quota select --tier Moderate` works when that
directory is on `PATH`. To run Node directly, use the command for your shell.

- macOS shell — `node "$HOME/.agents/bin/agent-quota.mjs" select --tier Moderate`
- Windows PowerShell — `& "$env:LOCALAPPDATA\mise\installs\node\latest\node.exe" "$HOME\.agents\bin\agent-quota.mjs" select --tier Moderate`

On Windows use the managed executables. If a path is missing, stop and check
the installation. Never substitute a program in the project directory.

A Codex parent running in a workspace sandbox requests escalated execution
for the selector on the first call and each retry. It needs network access
for the provider CLI and write access to per-user state outside the workspace.
If the host refuses, stop and ask the human. A restricted probe can make one
provider appear unavailable.

Tier names are case-insensitive. Read the provider and reason, plan basis,
remaining percentage and reset time from the output. Then read the selected
provider's model and effort from the [tier row](./task-models.md#tiers).
The command selects a provider, not a model or effort. Include its reason in
the launch announcement. When it requests human input, stop and ask; do not
turn unknown availability into permission to launch.

Preserve everything the human named, including a partial choice. Pass
`--host claude` or `--host codex` when the named host or model pins that
provider; a named effort alone stays in effect with either eligible provider.
If no tier cell matches the named host or model, ask as above. A pin never
authorizes paid overflow, a change of tier or a conflicting replacement.
If the pinned provider is unavailable or unconfirmed, ask rather than choosing
the other one. High has only Claude Code, asking when it is unavailable;
Ultra's selection does not replace [individual confirmation](#confirm-an-ultra-launch).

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
window to such a plan. High and explicit Claude pins therefore require human
input. Low and Moderate can use a confirmed Codex candidate.

Reconsider selection on fresh evidence. Codex also needs explicit ordinary
usage permission; credits, a reset or a sparse update never clear a spend
block. Only explicit clearance for the same account and applicable bucket can
do so. If a spending denial lacks a bucket ID, no later clearance can match
it. The block applies to that account in the same Codex profile
(`CODEX_HOME` or `~/.codex`) on this machine. Keep its records and ask the
human to investigate. Do not enable paid use to make a candidate usable.

## Confirm an Ultra launch

Before launching an Ultra session of either kind, the starting session MUST ask
the human and wait for a yes to that launch. An earlier request, plan approval or
naming of the model does not count. The question names the task, the conditions
met, the model and effort, and the High row as the alternative. A yes to a
[proposal to start over](./task-models.md#start-over) counts when that question
named all of these.

## Fall back

- For a confirmed unavailable provider, such as a missing CLI, a missing or
  inaccessible model, a sign-in failure or a usage limit, try the other
  eligible, untried provider once. This applies in both directions: Claude Code
  to Codex and Codex to Claude Code, regardless of the row's column order.
  Record attempted providers and say which failed and why. A wish for another
  price or speed is not a startup failure.
- If a launch was already attempted, first reconcile it under the Rex guide's
  [launch failure](./rex.md#launch-failure) steps. Prove it is gone and complete
  those cleanup checks before selecting or launching a replacement. An
  interrupted, timed-out or uncertain start is not proof of unavailability.
- Rerun selection with `--exclude claude` or `--exclude codex` for the failed
  provider, keeping the tier and any `--host` pin. Take the model and effort
  from the alternative's cell and preserve any named effort. Never retry an
  already attempted provider automatically.
- If state is ambiguous, cleanup fails, a replacement conflicts with anything
  the human named, or no eligible confirmed usable alternative remains,
  preserve the work and ask. High and Ultra have no automatic alternative.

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

## Change a model

To change a tier's model, follow [Task models](./task-models.md#change-a-model).
