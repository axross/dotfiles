---
type: "Policy"
title: "Question tool prompts"
description: "When the machine agreement takes precedence over Adaptive Communication on repeating decision context in a prompt."
---

# Question tool prompts

On all three machines, agents explain the decision in ordinary chat immediately
before asking a short question through the tool. The maintainer approved this
preference for all hosts and projects by answering yes to the final question
on plan `dab0b82a` in the Codex session identified in the
[approval checkpoint for issue 216](https://github.com/axross/dotfiles/issues/216#issuecomment-8179084370).
The [machine agreement](../../../config/dot_agents/AGENTS.md.tmpl#asking-through-a-question-tool)
owns the rule and example. The [Codex guide](../../../config/dot_agents/docs/codex-questions.md)
applies it to retries too.

## Scope

The [global lockfile](../../../config/.skill-locks/axmb.json) records Adaptive
Communication from `axross/skills` at `1d021a20a58eed1762129cac9a7909d430c1d83b`
on each machine. [Presenting a Decision](https://github.com/axross/skills/blob/1d021a20a58eed1762129cac9a7909d430c1d83b/skills/adaptive-communication/references/asking-the-human.md#presenting-a-decision)
requires repetition because a prompt can hide earlier text.
[Choosing the Route](https://github.com/axross/skills/blob/1d021a20a58eed1762129cac9a7909d430c1d83b/skills/adaptive-communication/references/asking-the-human.md#choosing-the-route)
ties tool use to visibility.

The agreement overrides those two conditions alone. Repeating the explanation
makes choices harder to scan. The message and prompt together carry the required
disclosures. Even when the message disappears from view, the prompt identifies
the decision and each option. Follow host requirements and approval gates.
Handle replies as usual. For text handoffs, follow Adaptive Communication’s
[Awaiting a Reply](https://github.com/axross/skills/blob/1d021a20a58eed1762129cac9a7909d430c1d83b/skills/adaptive-communication/references/asking-the-human.md#awaiting-a-reply).
The separate
[Codex wait exception](./codex-human-waits.md) governs when a turn ends.

## Reassessment

Recheck the installed rule and host behavior after a skill update.
Repeat the check if prompt visibility or the tool contract changes.
Static checks establish the reading route. Confirm actual visibility in the
client before relying on it. Narrow or remove the exception when the conflict
ends under the [register policy](./register-policy.md).
