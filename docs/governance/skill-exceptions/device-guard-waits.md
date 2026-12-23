---
type: "Policy"
title: "Waiting for the mobile device guard"
description: "The temporary exception that lets a session wait in one script for the Mac-wide device guard, the three Loop Engineering rules it departs from, its limits and when to remove it."
---

# Waiting for the mobile device guard

**Active for a run in this repository that follows the deployed [device guide](../../../config/dot_agents/docs/mobile-devices.md#wait-for-the-device-guard) and finds its device guard held.** Such a run MAY wait for the guard with the guide's `wait_for_guard` script. The exception is temporary: it lasts until the installed skill stops forbidding this wait.

The guide states the same limits for every other repository that uses it, because this register does not reach them.

## Rules departed from

All three belong to Loop Engineering. The quotations are from the project copy.

| Rule | What it says | What the exception covers |
| --- | --- | --- |
| [Shared Runtime Targets](../../../.agents/skills/loop-engineering/references/writer-ownership-and-recovery.md#shared-runtime-targets) | "MUST NOT change a target another session holds; report the held target and end the turn, or ask the human, and arm no poll, subscription or check-in to watch the claim." Its table row for a held claim says the same. | Running `wait_for_guard` to watch the held guard. |
| [Waiting Bound](../../../.agents/skills/loop-engineering/references/post-push-review.md#waiting-bound) | "use an event the host delivers rather than a timer the agent sets" and "MUST NOT poll inside a turn as a substitute for a subscription or a permitted check-in." | The polling inside `wait_for_guard`, which has no event to subscribe to. |
| [Waiting Bound](../../../.agents/skills/loop-engineering/references/post-push-review.md#waiting-bound), restated in [Advance or Stop](../../../.agents/skills/loop-engineering/references/phase-progression.md#advance-or-stop) | "MUST end the turn and report the awaited result as "pending" when nothing else is pending and no independent action remains, rather than waiting inside the turn." | Codex only: collecting the exit of `wait_for_guard` inside the turn. |

The project lockfile records Loop Engineering from `axross/skills` at
`864b6e64850530246ef8f2338df34abc8a9094bc`, computed hash
`d49cdb6aaa36dfb2beec1f46b9fb1f465c522e9dc3319df25e6544b5961aa74e`. The global
set, as [`config/.skill-locks/`](../../../config/.skill-locks/axmb.json) records
it for the Macs, holds commit `94f93a49fccd6c70dbaa663401031c0f05017b4f`, skill
folder hash `20d473837a709f582fac8b0282f45242f0f538d1`. Both revisions state the
three rules.

## What is allowed instead

Only `wait_for_guard`, with the polling inside the script:

- The first window of up to 30 minutes starts without asking. Every further window needs the human.
- The agent wakes when the script exits, and again only after losing a race for the guard or, in Codex, after an early return.

## What stays in force

- Never change a target that another session holds, and never break its claim.
- Every rule on waiting for CI, reviews, delegated workers and human replies.
- Every other approval, grant and stop condition. The exception grants no watch or scheduling authority.

## Reason and decision

The maintainer states that the polling ban exists to avoid agent wake-ups, which cost tokens. This script causes none for each cycle. Without the wait, a session that finds the guard held has to stop, although the guard is usually free again soon.

The maintainer adopted the exception on 2026-12-22 for [the first two rules](https://github.com/axross/dotfiles/issues/78#issuecomment-7978158160), and then for [the third rule, in Codex only](https://github.com/axross/dotfiles/issues/78#issuecomment-7978657184). It does not edit or redistribute the installed skill.

## Reassessment and removal

Reassess on every refresh of Loop Engineering or its successor, in either skill set, in the change that refreshes it:

- When the project copy no longer conflicts but a global set still does, narrow this page to the guide's statement, so that later refreshes still reach it.
- When neither the project copy nor the global sets on both Macs conflict, remove the guide's statement, this page and its index row together, following the [register policy](./register-policy.md).

The waiting procedure itself stays after the exception is removed.
