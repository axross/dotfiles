---
type: "Procedure"
title: "Claude Code change gates"
description: "Meet host request conditions, plan confirmation, reviewer lifecycle and waiting rules before their effects."
---

# Claude Code change gates

Read before planning, assigning or editing a Claude Code change, or spawning/stopping a reviewer or waiting on a PR.
Ordinary read-only work without those actions skips this procedure. [AGENTS.md](../../../AGENTS.md) owns common
requirements; [Loop Engineering](../../../.agents/skills/loop-engineering/SKILL.md) owns gates, injected instructions
and scoped grants. Load its project body and
[Multiagent Orchestration](../../../.agents/skills/multiagent-orchestration/SKILL.md) before change actions.
Orchestration owns qualification, briefs, handoffs, coordination, reviewer-child lifecycle and role reporting.

## Project gates within Claude Code

Read [Project subagents](./subagents.md) before assignment. Investigator and reviewer deny edit tools
and Agent, but retain Bash; instructions still bind their shell behavior. Where the host requires an explicit request
for a spawn or PR creation, use `AskUserQuestion` as below.

## Subagents Before the Plan Gate

At the first pre-gate need for a spawn requiring an explicit request, ask once through `AskUserQuestion`. That answer
covers all pre-gate roles, including investigation and plan review; it covers no post-gate roles.

Handle the pre-gate answer as follows:

- On decline, investigate single-agent. Qualify plan review separately: reuse a qualifying current review or another
  independently permitted route under Loop's Plan Review.
- If review remains unmet, return the actual output and gap without dependent use. When a plan exists, offer
  "approve with plan review unmet", "revise" or "decline". Such approval is a non-complete content disposition,
  neither ordinary approval nor permission to implement. Without a plan there is nothing to approve.
- The plan-gate subagent question covers implementer, pre-push reviewer and, only on the selected alternative route,
  post-push reviewer. These are distinct effects under Loop's Scoped Operation Grants.

## Confirming Delivery at the Plan Gate

Ordinary approval requires qualifying current plan review. Collect these decisions in one `AskUserQuestion` call,
with at most four questions; the host's requirement for sequential questions takes precedence:

1. **Plan approval.**
2. **Draft PR delivery and post-gate subagents:** "pull request with subagents", "pull request without subagents",
   or "neither". State that without subagents pre-push review is unmet, the PR stays draft and the run ends reporting
   that unmet gate.
3. **Post-push review:** the [policy-selected Claude CI](../../governance/post-push-review.md#the-post-push-review),
   or the alternative reviewer subagent only when the human selects it.
4. **Watching PR activity** until ready or a reported stop: name local `gh event listen` or the cloud Claude Code Remote
   subscription.

The project adopts this conditional prompt under [Decisions in One Prompt](../../../.agents/skills/professional-behavior/references/asking-the-human.md#decisions-in-one-prompt).
The maintainer's merge of axross/dotfiles#14 adopted it, porting guidance from the other project; it predates tracking
issues and has none. Each question MUST disclose its dependencies: items 2–4 activate only after ordinary approval of
the current plan following qualifying review; items 3–4 additionally require a PR answer in item 2.

Evaluate item 1 first. "Revise" holds items 2–4 without re-asking unless the revision expands their scope; "decline"
discards them. Approval with review unmet activates none: retain only compatible, independently valid scoped grants
subject to those conditions, and obtain qualifying current review and ordinary approval within the remaining budget.
Handle missing/conflicting answers under Decisions in One Prompt. An alternative reviewer answer conflicts with
"pull request without subagents"; the compatible delivery answer still stands.

Apply each delivery, route and watching answer within those conditions:

- **With subagents:** the human explicitly requests this run's PR and required post-gate subagents.
- **Without subagents:** implement and fix single-agent under the [draft exception](../change-delivery.md#deliver-a-draft-when-pre-push-review-is-unavailable).
  Claude CI can still run; the alternative child cannot. The run never marks the PR ready and reports unmet gates.
- **Neither:** no PR or post-gate subagent; report pre-push and post-push review unmet. Branch handling follows
  [Change authority](../../governance/change-authority.md#authorizing-delivery-operations); route/watching answers are discarded.
- **Route declined:** keep the PR draft and report post-push review unmet.
- **Watching:** requires consent in the watching session's own conversation before the first listener/subscription,
  including read-only local listening: it creates a capped account subscription expiring after 24 hours. Loop's
  [Waiting Bound](../../../.agents/skills/loop-engineering/references/post-push-review.md#waiting-bound)
  governs declined, pending or withdrawn consent.

Apply these requirements when revising a plan or resuming a run:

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

Start configured roles with Agent's `subagent_type`: `investigator`, `implementer` or `reviewer`, defined under
`.claude/agents/`.

The [entry file's host mechanics](../../../CLAUDE.md#host-mechanics) govern human questions and missing tools.
Subagents run in the background; their completion notification resumes the run. An alternative post-push reviewer's
spawn call carries `isolation: worktree`.

### Reviewer Instances

Follow [Review Session and Thread Cleanup](../../../.agents/skills/multiagent-orchestration/references/review-sessions.md#review-session-and-thread-cleanup)
for every plan, pre-push or alternative post-push reviewer. The documented host has no end/close/archive operation, so
apply the rule for a merely completed/stopped child. Stopping is not closing.

The dated premise, read on 2026-12-07 for the maintainer's other project, comes from
[Resume subagents](https://code.claude.com/docs/en/sub-agents#resume-subagents) and
[Finished subagents](https://code.claude.com/docs/en/sub-agents#finished-subagents-in-the-panel-and-task-list):

- No individual close operation is described.
- `SendMessage` can resume a completed child or a `TaskStop` child after its stopped run exits.
- A child stopped by the user with `x` in `/tasks` or by an SDK `stop_task` request does not auto-resume.

Re-read those sections when applying this rule. If they now document closure, follow the installed close/handoff rules.
If unreadable, report missing lifecycle evidence and keep cleanup unresolved.

Name role/round in the spawn description. Record role, round and reviewed commit as labels alongside the cleanup
contract's evidence; an alternative post-push instance also records its posted-review locator. Public run state MUST
contain neither agent nor task IDs; quote neither to the human.

At a stop, reconcile the available return and lifecycle evidence for every reviewer. When a PR exists, inspect it
for any result a still-running reviewer may already have posted before stopping the instance, including a reviewer
assigned only a private return. An unexpected post does not change that assignment or satisfy a post-push gate.
For an assigned post-push reviewer, verify the required publication under
[Run state and recovery](../../governance/post-push-review.md#run-state-and-recovery); a private return cannot replace it.
When no PR exists, reconcile the available private return and lifecycle evidence without a PR inspection.
Stop a still-running instance with `TaskStop` only when the grant covers that effect and the handle came from this
session's spawn. Record its observed status after exit. When a result, required publication, lifecycle outcome, grant
or usable handle remains unknown, keep that item unresolved rather than claiming cleanup. Stopping does not close an
instance.

## Waiting on a Pull Request

Before watching, obtain this session's consent under [Confirming Delivery at the Plan Gate](#confirming-delivery-at-the-plan-gate).
Then follow [Waiting on CI and Review](./host-delivery.md#waiting-on-ci-and-review) for the selected local or cloud
mechanism, subscription reconciliation, flags, stops and scheduling restrictions. Loop's Waiting Bound continues to
control the wait.

## Project-Specific Mechanics

The common [host-acceptance condition](../../../AGENTS.md#response-approach) governs standing requests. A revised plan
ordinarily approved after qualifying review continues on the existing PR under an earlier delivery answer still valid.
Approval outside the plan exchange, including chat or issue comments, settles only plan approval after qualifying
current review; MUST ask remaining required questions before their first dependent operation.
Before the first `TaskStop` in a session, MUST load its deferred schema and live description. Record contradictions
with Reviewer Instances and observed status in the round checkpoint. The real-home post-merge apply waits for its own
[confirmation](../post-merge-application.md#confirm-before-applying), asked with `AskUserQuestion` after the merge; no
plan-gate answer is that confirmation. A local session then applies on each affected machine it can reach, through Rex
where the machine is not its own, under
[Post-merge application](../post-merge-application.md#apply-a-merged-change-to-each-machine); cloud sessions hand off
all machines.
