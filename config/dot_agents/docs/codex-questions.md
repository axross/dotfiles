# Waiting for required replies in Codex

Keep a required question answerable in its original controls while waiting for
the human's reply, where the current host and project permit it. Ending the
turn can remove those controls and make the human reconstruct several answers
in chat. This procedure applies only to Codex sessions with a human reply
channel.

[Professional Behavior](~/.agents/skills/professional-behavior/SKILL.md) owns
question content, route selection, delivery, recovery and handoff. Read its
[Asking the Human](~/.agents/skills/professional-behavior/references/asking-the-human.md)
reference when asking or recovering a question. This guide adds the active-turn
wait. It grants no approval or operation authority.

## Check whether an active-turn wait applies

Use this procedure only after an eligible `request_user_input_async` call has
returned an acceptance receipt for a required reply. A receipt confirms
submission, not an answer. Check the runtime's current tool contracts. The human's
reply must be able to reach the active turn and interrupt its wait.

Project rules still govern progression. A project that requires a human wait
to end the turn requires a handoff unless it explicitly permits an exception.
Keep work that needs the answer blocked, including implementation that needs
plan approval. This procedure does not relax approval requirements.

Optional questions, synchronous prompts, agents without a human channel, and
waits for CI, automated reviews or workers are outside this procedure. Follow
their existing rules. Do not use this wait as a substitute for machine-event
subscriptions or permission to monitor them.

## Wait and reconcile replies

1. Preserve the accepted question, its choices and every open decision. Finish
   permitted independent work while holding dependent work.
2. If a required reply is still pending and independent work is exhausted, use
   the runtime's input-interruptible `clock.sleep` in the same active turn,
   where available and permitted. Pass a valid duration in milliseconds within
   its current contract, for example, `1800000` when that duration is allowed.
   Follow any stricter host limit. Do not substitute shell sleep or polling.
3. After every wake, including timeout, unrelated input and a partial reply,
   inspect incoming messages and match answers to each open decision. Preserve
   all received answers, recompute which questions still apply, and continue
   only work those answers release. A report of clicking a choice without its
   matching answer does not settle the decision.
4. Keep waiting only for still-required, applicable replies. A live prompt is
   not resent merely because time passed, another message arrived or only some
   answers arrived. If all required decisions are settled, resume the next
   permitted action. Elapsed time and silence never supply approval.

## Recover a lost question or hand off

If the human reports some answers and says the remaining controls disappeared,
first retain the answers and recompute the outstanding applicable questions.
Recover only those missing items under Professional Behavior. Present them in
plain text first, then through an eligible mechanism. Match later bare replies
to the open decisions, including after a resend, and resolve each decision once.
A timeout, unrelated input or partial answer alone is no evidence of loss.

Honor a stop or changed instruction immediately. Reassess the open decisions
against the new scope. Cancellation supplies no answer. Use Professional
Behavior's recovery rules for prompts that are missing, closed, cancelled,
errored or ended without an answer. Failed delivery, missing tools and unknown outcomes leave the
required decisions unresolved and dependent work blocked.

If input-interruptible waiting is unavailable, fails, becomes prohibited, or
the host forces a handoff, stop waiting and report the limitation. At handoff,
leave each outstanding applicable question answerable in text with its choices
and consequences unless continued access to its controls is confirmed. State
what is blocked and what can resume after a matching answer. An agent unable
to reach the human returns the question and partial results to its caller. It
does not assume a live channel or an answer.
