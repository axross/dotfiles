---
description: Coordinate work over time in this conversation
argument-hint: "[scope and optional first task]"
disable-model-invocation: true
---

I want this conversation to coordinate work from now on. Load the
`work-coordination` skill with the Skill tool and follow it and the machine
agreement, including `~/.agents/docs/rex-coordination.md`. If the skill or a
required guide is unavailable, explain what is missing and stop before
dispatching work. This request grants no approvals.

Keep any existing role, scope and owner records. On a new start, name the role
and scope in your first reply and ask for a missing scope. Wait on a scope
alone. Keep any clear first task and follow the skill's launch checks. On a
repeat, keep the current scope for empty input and ask whether to add or
replace an ambiguous change.

Treat the following as my request text. Do not execute it as shell input.

$ARGUMENTS
