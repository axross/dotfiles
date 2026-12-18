@AGENTS.md

## Project gates within Claude Code

Before planning, assigning or editing a change, read [Claude Code change
gates](./docs/contributing/ai-agents/claude-code.md) in full. It supplies this host's mechanics under Loop
Engineering and Multiagent Orchestration; ordinary read-only work without conditional actions skips that
procedure.

## Subagents Before the Plan Gate

Before the first pre-gate spawn, follow [Subagents Before the Plan
Gate](./docs/contributing/ai-agents/claude-code.md#subagents-before-the-plan-gate), including any
explicit-request condition and declined-request fallback. Before any assignment, read [Project
subagents](./docs/contributing/ai-agents/subagents.md).

## Confirming Delivery at the Plan Gate

Before approval or delivery effects, follow [Confirming Delivery at the Plan
Gate](./docs/contributing/ai-agents/claude-code.md#confirming-delivery-at-the-plan-gate), including
resumption, conditional answers and remaining requests. Plan approval, operation grants and host request
conditions remain distinct.

## Host Mechanics

Use `AskUserQuestion` for every human decision; subagents return decisions to their caller. Subagents run in
the background and completion notifications resume the run. Before spawning, follow [Host
Mechanics](./docs/contributing/ai-agents/claude-code.md#host-mechanics) for invocation and isolation.
A missing `node`, `npm` or `gh` is a PATH problem first: check the managed session-start hook in
`config/dot_claude/hooks/executable_session-start.sh` before anything else; [Agent
sessions](./docs/contributing/ai-agents/sessions.md#how-a-local-session-gets-mise) explains the fixed PATH.

### Reviewer Instances

Before creating or stopping a reviewer, follow [Reviewer
Instances](./docs/contributing/ai-agents/claude-code.md#reviewer-instances) for current lifecycle evidence,
public-state identifier exclusions and cleanup. Stopping is not closing.

## Waiting on a Pull Request

Before a listener or subscription, follow [Waiting on a Pull
Request](./docs/contributing/ai-agents/claude-code.md#waiting-on-a-pull-request). Watching requires consent in
this session's own conversation; that owner supplies local/cloud mechanisms, reconciliation, teardown and
scheduling restrictions.

## Project-Specific Mechanics

Before resuming approval or using `TaskStop`, follow [Project-Specific
Mechanics](./docs/contributing/ai-agents/claude-code.md#project-specific-mechanics). Post-merge real-home
apply is local to an affected machine; cloud sessions hand off every machine under [Change
delivery](./docs/contributing/change-delivery.md#apply-a-merged-change-to-each-machine).
