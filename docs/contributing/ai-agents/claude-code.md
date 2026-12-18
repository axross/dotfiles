---
type: "Procedure"
title: "Claude Code change gates"
description: "Meet host request conditions, plan confirmation, reviewer lifecycle and waiting rules before their effects."
---

# Claude Code change gates

Read before planning, assigning or editing a Claude Code change, or spawning/stopping a reviewer or waiting on a PR.
Ordinary read-only work without those actions skips this procedure. [AGENTS.md](../../../AGENTS.md) owns common
requirements; Loop Engineering owns gates, injected instructions and scoped grants. Load its project body and
[Multiagent Orchestration](../../../.agents/skills/multiagent-orchestration/SKILL.md) before change actions.
Orchestration owns qualification, briefs, handoffs, coordination, reviewer-child lifecycle and role reporting.

## Project gates within Claude Code

Start configured roles with Agent's `subagent_type`: `investigator`, `implementer` or `reviewer`, defined under
`.claude/agents/`. Read [Project subagents](./subagents.md) before assignment. Investigator and reviewer deny edit tools
and Agent, but retain Bash; instructions still bind their shell behavior. Where the host requires an explicit request
for a spawn or PR creation, use `AskUserQuestion` as below.

## Subagents Before the Plan Gate

At the first pre-gate need for a spawn requiring an explicit request, ask once through `AskUserQuestion`. That answer
covers all pre-gate roles, including investigation and plan review; it covers no post-gate roles.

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

This is the project's adopted conditional prompt under [Decisions in One Prompt](../../../.agents/skills/professional-behavior/references/asking-the-human.md#decisions-in-one-prompt).
The maintainer's merge of axross/dotfiles#14 adopted it, porting guidance from the other project; it predates tracking
issues and has none. Each question MUST disclose its dependencies: items 2–4 activate only after ordinary approval of
the current plan following qualifying review; items 3–4 additionally require a PR answer in item 2.

Evaluate item 1 first. "Revise" holds items 2–4 without re-asking unless the revision expands their scope; "decline"
discards them. Approval with review unmet activates none: retain only compatible, independently valid scoped grants
subject to those conditions, and obtain qualifying current review and ordinary approval within the remaining budget.
Handle missing/conflicting answers under Decisions in One Prompt. An alternative reviewer answer conflicts with
"pull request without subagents"; the compatible delivery answer still stands.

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

Every revised plan MUST receive qualifying current review and renewed ordinary approval. List earlier answers that
still hold under Scoped Operation Grants. In a fresh session, MUST ask once in its own conversation before each effect
whose explicit request the host requires, even when a prior answer is recorded or the run is past push.
Also ask watching again, including an earlier decline, when a PR is open or this session will open it and no Waiting
Bound stop has occurred: include it with delivery confirmation, otherwise before the push opening the PR or at resumption.

In that fresh-session prompt, MUST NOT re-ask evidenced effects such as the review route. Omit plan approval only with
recorded ordinary approval after qualifying current review for this revision; an awaiting-approval boundary uses the
full prompt. Earlier check-in permission carries only when its human-evidence locator verifies; otherwise re-ask in the
same prompt before scheduling. MUST NOT stop after push to ask about the PR; resumption questions are recovery.

## Host Mechanics

Use `AskUserQuestion` for every human decision; subagents return decisions to their caller under Returning a Question
You Cannot Ask. Subagents run in the background and completion notifications resume the run. An alternative post-push
reviewer's spawn MUST carry `isolation: worktree`. Missing `node`, `npm` or `gh` in Bash is a PATH problem first: check
`config/dot_claude/hooks/executable_session-start.sh` before anything else. It appends mise shims to `$CLAUDE_ENV_FILE`
at startup because Claude re-exports a fixed PATH omitting them.

### Reviewer Instances

Follow [Review Session and Thread Cleanup](../../../.agents/skills/multiagent-orchestration/references/review-sessions.md#review-session-and-thread-cleanup)
for every plan, pre-push or alternative post-push reviewer. The documented host has no end/close/archive operation, so
apply the rule for a merely completed/stopped child. Stopping is not closing.

The dated premise, read on 2026-12-07 for the maintainer's other project, comes from
[Resume subagents](https://code.claude.com/docs/en/sub-agents#resume-subagents) and
[Finished subagents](https://code.claude.com/docs/en/sub-agents#finished-subagents-in-the-panel-and-task-list):
no individual close operation is described; `SendMessage` can resume a completed child or a `TaskStop` child after exit;
a user `x` stop in `/tasks` or SDK `stop_task` does not auto-resume.
Re-read those sections when applying this rule. If they now document closure, follow the installed close/handoff rules.
If unreadable, report missing lifecycle evidence and keep cleanup unresolved.

Name role/round in the spawn description. Record role, round and reviewed commit as labels alongside the cleanup
contract's evidence; an alternative post-push instance also records its posted-review locator. Public run state MUST
contain neither agent nor task IDs; quote neither to the human. At a stop, inspect the PR for an already posted result,
then stop a still-running instance with `TaskStop` only when covered by its grant, and record status after exit.
`TaskStop` applies only to a handle this session's spawn returned.

## Waiting on a Pull Request

Follow Loop's Waiting Bound and [Waiting on CI and Review](./host-delivery.md#waiting-on-ci-and-review), only after this
session's human watching consent:

- **Local:** run one `gh event listen` with all relevant event types and `--timeout`, without `--follow`, through Bash
  with `run_in_background`; resume on exit. Reconcile PR state after every attached status line under the machine
  GitHub-wait guide. Claude CI runs on default-branch `issue_comment` events and posts comments, neither delivered by
  that listener for the PR: await its workflow run under Host delivery, then read reviews and comments.
- **Cloud:** reconcile recorded subscriptions before calling `mcp__claude-code-remote__subscribe_pr_activity` after PR
  creation. Call `mcp__claude-code-remote__unsubscribe_pr_activity` on consent withdrawal, each named stop and any end
  short of ready. Server aliases `Claude_Code_Remote` and `bf7c680d-5fdc-5ef4-b4a0-abadb619bf0a` change tool prefixes only.

Waiting Bound controls scheduled check-ins. Its ban includes `CronCreate`, `ScheduleWakeup`, `/loop`, and Claude Code
Remote `send_later` and trigger tools.

## Project-Specific Mechanics

The common [host-acceptance condition](../../../AGENTS.md#response-approach) governs standing requests. A revised plan
ordinarily approved after qualifying review continues on the existing PR under an earlier delivery answer still valid.
Approval outside the plan exchange, including chat or issue comments, settles only plan approval after qualifying
current review; MUST ask remaining required questions before their first dependent operation.
Before the first `TaskStop` in a session, MUST load its deferred schema and live description. Record contradictions
with Reviewer Instances and observed status in the round checkpoint. Real-home post-merge apply is local to an affected
machine under [Change delivery](../change-delivery.md#apply-a-merged-change-to-each-machine); cloud sessions hand off all machines.
