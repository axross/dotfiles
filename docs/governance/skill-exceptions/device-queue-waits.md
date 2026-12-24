---
type: "Policy"
title: "Waiting in the Simlock device queue"
description: "The temporary exception that lets a session queue for a held mobile device, and in two cases wait inside the turn, the change-loop rules it departs from, its limits and when to remove it."
---

# Waiting in the Simlock device queue

**Active for a run in this repository that follows the deployed [device guide](../../../config/dot_agents/docs/mobile-devices.md#waiting-for-a-device) and needs a mobile device that another session holds.** Such a run MAY queue for it with `agent-device open`, within the limits below. The exception is temporary: it lasts until the installed skill stops forbidding this wait.

The guide states the same limits for every other repository that uses it, because this register does not reach them.

## Rules departed from

Both rules in the following table belong to Loop Engineering. It quotes them from the project copy:

| Rule | What it says | What the exception covers |
| --- | --- | --- |
| [Shared Runtime Targets](../../../.agents/skills/loop-engineering/references/writer-ownership-and-recovery.md#shared-runtime-targets) | "MUST NOT change a target another session holds; report the held target and end the turn, or ask the human, and arm no poll, subscription or check-in to watch the claim." Its table row for a held claim says the same. | Queueing with `open` for a held device instead of reporting it at once. |
| [Waiting Bound](../../../.agents/skills/loop-engineering/references/post-push-review.md#waiting-bound), restated in [Advance or Stop](../../../.agents/skills/loop-engineering/references/phase-progression.md#advance-or-stop) | "MUST end the turn and report the awaited result as "pending" when nothing else is pending and no independent action remains, rather than waiting inside the turn." | Waiting for that `open` inside the turn: Codex, and a subagent for its one attempt. |

The project lockfile records Loop Engineering from `axross/skills` at
`864b6e64850530246ef8f2338df34abc8a9094bc`, computed hash
`d49cdb6aaa36dfb2beec1f46b9fb1f465c522e9dc3319df25e6544b5961aa74e`.

The global set holds Loop Engineering's successor, `goal-driven-development`, as
[`config/.skill-locks/`](../../../config/.skill-locks/axmb.json) records it for
the Macs: commit `1d021a20a58eed1762129cac9a7909d430c1d83b`, skill folder hash
`505b27d815a10ccff36069b1d7244f43c03c5504`. It still conflicts with the wait, and
the exception covers these sentences too:

- Its execution reference, under "Shared devices, apps and ports", says: "If
  another actor holds it, leave it untouched and report the block or ask the
  human." The exception covers only queueing in place of reporting the block.
  Leaving the held device untouched stays in force.
- The same section says: "Never watch for availability or break even an apparently
  abandoned claim on your own." The exception covers only the watching. The ban on
  breaking a claim stays in force.
- Its skill body, under "Which results can you wait for?", says: "Never poll or
  schedule substitutes."
- Its waiting reference, under "Which event can arrive?", says: "Use an authorized
  subscription covering the result. Without one, report pending work and how to
  resume." The exception covers this sentence only for Codex and for a subagent's
  one attempt.

## What is allowed instead

A run may wait for a held device only in the following ways:

- On both hosts, a session may queue with `open` for a held device, up to 4 attempts per use, and a subagent may do so once.
- Only Codex, and a subagent for its one attempt, may wait for that `open` inside the turn. A Claude Code top-level session runs `open` in the background and resumes when it ends.

The configured Codex `background_terminal_max_timeout` stays for this wait.

## What stays in force

The exception leaves the following rules unchanged:

- The ban on changing a target that another session holds, or breaking its lease.
- Every other waiting rule, including those on waiting for CI, reviews, delegated workers and human replies.
- Every other approval, grant and stop condition, so the exception grants no watch or scheduling authority.

## Reason and decision

The maintainer states that the polling ban exists to avoid agent wake-ups, which cost tokens. Simlock serves waiting sessions in order of arrival, and one `open` causes no wake-up while it waits. Without the queue, a session that finds the device held has to stop, although the device is usually free again soon.

The maintainer adopted the exception on 2026-12-23 by [approving the plan](https://github.com/axross/dotfiles/issues/146#issuecomment-8023028703) that states it. It replaces the exception for the device guard, adopted through [issue 78](https://github.com/axross/dotfiles/issues/78). It does not edit or redistribute the installed skill.

## Reassessment and removal

Reassess on every refresh of Loop Engineering or its successor, in either skill set, in the change that refreshes it:

- When the project copy no longer conflicts but a global set still does, narrow this page to the guide's statement, so that later refreshes still reach it.
- When neither the project copy nor the global sets on both Macs conflict, remove the guide's statement, this page and its index row together, following the [register policy](./register-policy.md).

The queue itself stays after the exception is removed.
