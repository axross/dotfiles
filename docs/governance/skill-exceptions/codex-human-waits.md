---
type: "Policy"
title: "Required interactive Codex replies"
description: "The local exception allowing Codex to keep a required human question open in the active turn, its approval boundary and reassessment conditions."
---

# Required interactive Codex replies

In this repository, Codex MAY keep the turn open for a required interactive
human reply after an accepted asynchronous question, once permitted independent
work is exhausted and the host supports input-interruptible waiting. Follow
[Host delivery](../../contributing/ai-agents/host-delivery.md#required-interactive-questions-in-codex)
and the deployed [question procedure](../../../config/dot_agents/docs/codex-questions.md).
The exception changes only when the turn ends. Dependent work remains blocked.

## Adopted departure

The project lockfile records Loop Engineering from `axross/skills` at
`864b6e64850530246ef8f2338df34abc8a9094bc`, computed hash
`d49cdb6aaa36dfb2beec1f46b9fb1f465c522e9dc3319df25e6544b5961aa74e`.
The affected rules at that adoption revision are listed below.

- [Advance or Stop](../../../.agents/skills/loop-engineering/references/phase-progression.md#advance-or-stop) says “MUST end the turn for a human wait”.
- [Waiting Bound](../../../.agents/skills/loop-engineering/references/post-push-review.md#waiting-bound) states “Human waits end the turn and are never polled.”

Ending a turn can remove the question controls before the human answers,
forcing them to reconstruct question and answer pairs in chat. The maintainer
[adopted this local exception on 2026-12-16](https://github.com/axross/dotfiles/issues/60#issuecomment-7788462555),
starting with that run's plan approval wait. The
[approved plan checkpoint](https://github.com/axross/dotfiles/issues/60#issuecomment-7789500784)
records the subsequent implementation approval. The local alternative preserves
the original controls through the deployed procedure. It does not edit or
redistribute the installed skills.

## Scope and reassessment

The departure covers only required interactive Codex questions in dotfiles.
Professional Behavior still owns asking, delivery, recovery and handoff.
Approval requirements, including plan approval before implementation, remain
in force. A receipt, silence, elapsed time or failed delivery never supplies an
answer. CI, review, worker and other machine-event waits keep their existing
rules. This exception grants no watch or scheduling authority. Other hosts and
other repositories receive no exception from this decision.

Missing tools, a failed wait, a stop request or a required handoff use the
question procedure's unresolved-decision and recovery rules. Static rendering
can verify the reading route, not whether every model follows it or every
client preserves controls. No live-client guarantee is claimed.

Reassess against both installed clauses when the skill revision changes, when
question delivery or input-interruptible waiting changes, or when observed
client behavior invalidates the workaround. Narrow or remove the exception
when the conflict ends, following the [register policy](./register-policy.md).
