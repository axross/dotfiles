@AGENTS.md

## Project gates within Claude Code

This file holds what is specific to Claude Code in the gates
[AGENTS.md](./AGENTS.md) routes to: the instrument the host provides for each
gate. Each rule it relies on stays with its owner: `loop-engineering` owns the
loop, including how an injected instruction meets a gate (Phase Progression ›
Injected Instructions and Gates) and how an explicit request is recorded (Run
State and Reporting › Scoped Operation Grants). For a change, load both
[Loop Engineering](./.agents/skills/loop-engineering/SKILL.md) and
[Multiagent Orchestration](./.agents/skills/multiagent-orchestration/SKILL.md)
before planning, assignment or edits. Orchestration owns actor qualification,
briefs, result handoffs, writer coordination, reviewer-child restrictions and
lifecycle, and role reporting; this file supplies Claude Code's mechanics.

Start a project subagent through the Agent tool with `subagent_type` set to
`investigator`, `implementer` or `reviewer`; their definitions are
`.claude/agents/<name>.md`. For `investigator` and `reviewer`, `disallowedTools`
removes the edit tools and the Agent tool, but the Bash tool stays, so their
read-only boundary rests on their instructions.

Where the host conditions opening a pull request or spawning a subagent on the
user's explicit request, `AskUserQuestion` is how the run asks for it, and the
next two sections say what it asks and when.

## Subagents Before the Plan Gate

A run can need a subagent before the plan gate, such as an investigator for a
wide read or a reviewer for plan review. Where the host conditions that spawn on
the user's explicit request, ask once, at the first such need, through
`AskUserQuestion`. The answer covers every subagent role the run needs before
the plan gate.

- A declined request runs the investigation single-agent. Qualify plan review
  separately at its checkpoint: a qualifying current review may still be
  reusable, or another independently permitted route may qualify (see
  `loop-engineering` Plan Review).
- If plan review remains unmet, hand back the actual output and review gap
  without relying on the output for dependent work. When a plan exists, the
  question offers "approve with plan review unmet", "revise", or "decline".
  Approval with review unmet is a non-complete disposition of the plan's
  content, not ordinary plan approval or permission to implement. If no plan
  exists, there is no plan to approve.
- The plan-gate confirmation asks its subagent item for the roles after the
  gate only: the implementer and the pre-push reviewer, and the post-push
  reviewer only where the alternative subagent route is selected. Those roles
  are the effect the pre-gate answer does not cover, as `loop-engineering` Run
  State and Reporting › Scoped Operation Grants has it.

## Confirming Delivery at the Plan Gate

Ordinary plan approval follows qualifying current plan review. The
plan-approval exchange collects the explicit requests the rest of the run
needs, in one `AskUserQuestion` call of at most four questions. A host that
requires sequential questions takes precedence. The Guidelines below say which
of them a revised plan or a fresh session asks again:

1. **Plan approval.**
2. **Delivery of the run's draft pull request, including subagent use** — the
   implementer and the pre-push review. It offers three answers: "pull request
   with subagents", "pull request without subagents", or "neither". Its wording
   says that without subagents pre-push review is unmet, the pull request stays
   draft, and the run ends with that gate reported unmet.
3. **The post-push review route** — the Claude CI review that the
   [post-push review policy](./docs/governance/post-push-review.md#the-post-push-review)
   selects, or, only when the human picks it, the alternative `reviewer`
   subagent route.
4. **Watching the pull request's activity** until the ready transition or a
   reported stop, naming the mechanism: `gh event listen` in a local session, or
   the Claude Code Remote subscription in a cloud session.

This is a conditional prompt that the project adopts under
`professional-behavior` Asking the Human ›
[Decisions in One Prompt](./.agents/skills/professional-behavior/references/asking-the-human.md#decisions-in-one-prompt).
The adoption act is the maintainer's merge of axross/dotfiles#14, which ports
Claude Code guidance from the maintainer's other project; it takes effect on
that merge. That pull request predates the tracking-issue policy and has no
tracking issue.

Each question's text MUST show the human what it depends on:

- Items 2 to 4 take effect only if item 1 gives ordinary approval of the
  current plan after qualifying plan review.
- Items 3 and 4 apply only to a pull-request answer in item 2. A "neither"
  answer discards them.

The run evaluates item 1 first. On "revise", items 2 to 4 are held and are not
re-asked unless the revision expands them. On "decline", they are discarded.
Approval with plan review unmet does not activate items 2 to 4. Their answers
cannot satisfy the review gate; retain only compatible independently valid
scoped grants in their original scope, subject to the prompt's conditions.
Obtain ordinary approval of the current plan after qualifying current review
within its remaining round budget. A missing or conflicting answer is handled
as `professional-behavior` Asking the Human › Decisions in One Prompt has it.
For example, when item 3 picks the alternative subagent route but item 2 is
"pull request without subagents", the route conflicts with the delivery answer,
and the compatible delivery answer still stands.

A "pull request with subagents" answer is the user's explicit request for that
run's pull request and for the subagents the run spawns after the gate. The
other answers narrow it:

- **Pull request without subagents.** Implementation and fixes run
  single-agent, and
  [the draft exception for unavailable pre-push review](./docs/contributing/change-delivery.md#deliver-a-draft-when-pre-push-review-is-unavailable)
  governs the rest of the run. The Claude CI review needs no subagent, so the
  post-push review can still run on that route.
- **Neither.** No pull request opens and no subagent runs after the gate. The
  pre-push and post-push review gates are reported unmet,
  [authorizing delivery operations](./docs/governance/change-authority.md#authorizing-delivery-operations)
  governs the branch, and the review route and watching are inapplicable.
- **Route declined.** The pull request stays draft and the post-push review gate
  is reported unmet.
- **Watching.** This project's guidance requires the human's consent for the
  run, given in the watching session's own conversation, before the first
  listener or subscription. The requirement covers a local `gh event listen`
  too, although it only reads: a local listener opens a subscription under the
  maintainer's GitHub account, which expires after 24 hours and counts against a
  per-account cap.
  [Loop Engineering's waiting bound](./.agents/skills/loop-engineering/references/post-push-review.md#waiting-bound)
  governs declined, pending and withdrawn consent as installed.

**Guidelines:**

- MUST qualify current plan review and re-ask ordinary plan approval with every
  revised plan. The prompt lists the earlier answers that still hold;
  `loop-engineering` Run State and Reporting › Scoped Operation Grants says
  what carries forward.
- MUST, in a fresh session, ask once in that session's own conversation, before
  the first operation each answer governs, for each of these two items whose
  answer that conversation lacks. This holds even when run state records an
  earlier answer and even when the run is already past push.
  - Each effect the host conditions on an explicit request, such as opening the
    pull request or spawning a subagent. A recorded answer does not stand in for
    the host's condition (`loop-engineering` Resuming and Handoff ›
    Reconstructing State, the resumed-request example).
  - Watching, only when the pull request is open, or this session will open it
    under a pull-request delivery answer, and the run has not reached a stop
    that Waiting Bound names. Ask it in the delivery question's prompt when
    that question is asked, otherwise before the push that opens the pull
    request, or at resumption when the pull request is already open. A decline
    recorded by an earlier session is asked again too, so that this
    conversation's answer governs the session.
- MUST, in that fresh-session prompt, keep these limits:
  - Do not re-ask other effects that run state covers with evidence, such as
    the review route.
  - Omit plan approval only when ordinary approval after qualifying current
    plan review is recorded for the current revision. At an awaiting-approval
    boundary, the full prompt applies.
  - A check-in permission that an earlier session recorded follows Scoped
    Operation Grants: it carries over when its human-evidence locator verifies.
    Otherwise ask it again in the same prompt, before the first check-in is
    scheduled.
- MUST NOT stop after push to ask about the pull request. Asking at resumption
  is recovery, not such a stop.

## Host Mechanics

This host works as follows:

- `AskUserQuestion` is the channel for every decision put to the human. A
  subagent cannot ask the human (see `professional-behavior` Asking the Human ›
  Returning a Question You Cannot Ask), so a decision it meets comes back in its
  report for the session to put to the human.
- A post-push reviewer's spawn call on the alternative subagent route carries
  `isolation: worktree`.
- Subagents run in the background. Their completion notification is how
  delegated work reports back, and the run resumes on it.
- A missing `node`, `npm` or `gh` in the Bash tool is a `PATH` problem first.
  Claude Code re-exports a fixed `PATH` per command that omits mise's shim
  directory, and the managed session-start hook,
  `config/dot_claude/hooks/executable_session-start.sh`, appends the shims to
  `$CLAUDE_ENV_FILE` at session start; check that hook before anything else.

### Reviewer Instances

The run follows Multiagent Orchestration's
[Review Session and Thread Cleanup](./.agents/skills/multiagent-orchestration/references/review-sessions.md#review-session-and-thread-cleanup)
for each `reviewer` child it creates, whether for plan review, pre-push review
or the alternative post-push route. On this host, the section's rule for a
child that has only completed or stopped applies, because the host documents
no operation that ends, closes or archives that child. The rest of this
section records how:

- **The dated premise.** As of 2026-12-07, as read when this guidance was written for the maintainer's other project, the
  subagent documentation says the following, in
  [Resume subagents](https://code.claude.com/docs/en/sub-agents#resume-subagents)
  and
  [Finished subagents in the panel and task list](https://code.claude.com/docs/en/sub-agents#finished-subagents-in-the-panel-and-task-list):
  - It describes no operation that ends, closes or archives an individual
    subagent spawned through the Agent tool.
  - A completed subagent can resume when Claude sends it a message with the
    `SendMessage` tool. So can a subagent that Claude stopped with `TaskStop`,
    once its stopped run has exited.
  - A subagent that the user stopped with `x` in `/tasks`, or with an SDK
    `stop_task` request, does not auto-resume.

  Stopping an instance is therefore not closing it.
- **When the rule is applied.** The run re-reads those sections. If the page now
  documents a close operation, the run follows the installed close and handoff
  rules. If the page is unreadable, the capability is uncertain: the run
  identifies the missing lifecycle evidence and keeps cleanup unresolved.
- **Recording.** The spawn description names the role and round. Run state
  records each review attempt by role, round and reviewed commit, as a label
  only, alongside what Review Session and Thread Cleanup requires recording.
  For an alternative-route post-push reviewer it also records the locator of
  its posted review.
- **No identifier recorded.** Run state is posted where anyone can read it,
  since this repository is public, so the run records neither the agent id nor a
  task id and quotes neither to the human.
- **At a stop.** For an instance that is still running, the run inspects the pull
  request for a result it may already have posted, then stops the instance with
  `TaskStop` when the grant covers it, and records the observed status after it
  exits. `TaskStop` applies only to a handle that this session's spawn returned.

## Waiting on a Pull Request

`loop-engineering` owns the waiting rule (Post-Push Review and Readiness ›
Waiting Bound), and
[Waiting on CI and Review](./docs/contributing/ai-agents/host-delivery.md#waiting-on-ci-and-review)
gives the project's procedure. Only after the human confirmed watching in this
session's own conversation:

- **Local session.** Run `gh event listen` without `--follow` through the Bash
  tool with `run_in_background`, one listener for every event type the wait
  cares about, with `--timeout`; the session resumes when it exits. Read the pull
  request's state after each attached status line, as the machine agreement's
  "Waiting on GitHub" requires. The Claude CI review runs from an
  `issue_comment` event on the default branch and posts comments, neither of
  which the listener delivers for the pull request, so wait for that workflow
  run itself as
  [Waiting on CI and Review](./docs/contributing/ai-agents/host-delivery.md#waiting-on-ci-and-review)
  sets out, then read the pull request's reviews and comments.
- **Cloud session.** Call `mcp__claude-code-remote__subscribe_pr_activity`
  after the pull request opens, first reconciling any subscription recorded in
  run state; call `mcp__claude-code-remote__unsubscribe_pr_activity` when the
  human withdraws consent, at each stop the waiting rule names, and when the
  run ends without reaching ready. Where the host registers that server under
  `Claude_Code_Remote` or `bf7c680d-5fdc-5ef4-b4a0-abadb619bf0a`, the tools
  carry that name instead.

`loop-engineering` Waiting Bound decides when a scheduled check-in is permitted.
Its ban on scheduled check-ins covers `CronCreate`, `ScheduleWakeup`, the
`/loop` skill and the Claude Code Remote `send_later` and trigger tools.

## Project-Specific Mechanics

This section holds this repository's Claude Code rules that complete the
sections above.

- MUST count `AGENTS.md`'s standing requests, including the one for delegation
  to the configured subagents, as satisfying an explicit-request condition only
  where the actual host or tool accepts that form of standing request. Where the
  host attaches no explicit-request condition to a spawn, the standing request
  suffices.
- A plan revision given ordinary approval after qualifying current review
  continues on the existing pull request under an earlier delivery answer that
  still holds.
- Ordinary approval given outside the plan-approval exchange, such as a chat
  message or an issue comment, settles plan approval only after qualifying
  review of the current plan. The run MUST ask the remaining questions whose
  answers are still required before the first operation that needs them.
- `TaskStop` is a deferred tool in this host. Before its first use in a session,
  load its schema and read its live description. Where that description
  contradicts [Reviewer Instances](#reviewer-instances), record that wording
  and the observed status in the round's checkpoint.
- The post-merge apply to the real home runs only in a local session on an
  affected machine, as
  [Apply a merged change to each machine](./docs/contributing/change-delivery.md#apply-a-merged-change-to-each-machine)
  sets out; a cloud session has no machine of its own to apply to and hands
  every affected machine to the maintainer.
