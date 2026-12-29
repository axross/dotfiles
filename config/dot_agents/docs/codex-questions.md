---
type: "Procedure"
title: "Waiting for required replies in Codex"
description: "Keep required Codex questions answerable, handle partial replies and recover lost controls without releasing unanswered decisions."
---

# Waiting for required replies in Codex

Ending a turn can close the question controls before the human answers.
Keep the turn open when the project and host allow it. A client may still
close its controls.

Adaptive Communication at `~/.agents/skills/adaptive-communication/SKILL.md`,
section "Asking the Human", governs delivery. For every tool question,
including a resend, follow "Asking through a question tool" in
`~/.agents/AGENTS.md` for where to put the explanation and how to keep the
prompt short. That rule takes precedence on repetition and visibility.

The installed reference is `~/.agents/skills/adaptive-communication/references/asking-the-human.md`.
If the project requires ending the turn for a human wait, hand off unless it
explicitly permits an exception.

For a live prompt, use [Wait in the current turn](#wait-in-the-current-turn).
For lost controls or failed waiting, use [Interruptions and handoff](#interruptions-and-handoff).

## When to wait

Use this procedure only for a required human reply after
`request_user_input_async` accepts the question. The host must be able to
deliver a reply to the active turn and interrupt the wait. Keep dependent
work on hold. A submission receipt or elapsed time never supplies approval.

Keep the existing rules for these cases:

- Optional questions and synchronous prompts.
- Agents without a human reply channel.
- CI and automated reviews.
- Worker completion and other machine events.

## Wait in the current turn

Repeat these steps while a required question remains open:

1. Finish authorized independent work. Preserve each open decision and its choices.
2. Use `clock.sleep` if a reply is still required and the runtime permits it.
   Pass a supported duration in milliseconds, such as `1800000` for 30 minutes.
   Never substitute shell sleep or polling.
3. Check for replies on every wake, even after a timeout or unrelated input.
   Match answers to the open decisions and retain every answer received.
4. Reassess which questions still apply. Resume only the work the answers
   release. If a live prompt still needs a reply, wait again without resending it.

## Interruptions and handoff

Honor a stop request or changed instruction immediately. A timeout or partial
answer alone does not mean a prompt was lost.

If a prompt disappears or delivery fails, follow
the installed reference's "Recovering an Unanswered Question" section.
When a partial reply reports lost controls, keep the answers and recover only
the missing questions that still apply. Cancellation leaves open decisions unresolved.

If waiting fails or is unavailable, report the limitation and hand off.
At handoff, follow
the installed reference's "Awaiting a Reply" section
to keep outstanding questions answerable in text unless continued access to
the controls is confirmed. Keep dependent work blocked. If you cannot reach the human, follow
the installed reference's "Returning a Question You Cannot Ask" section.
