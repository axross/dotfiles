---
description: Coordinate work over time in this conversation
argument-hint: "[scope and optional first task]"
disable-model-invocation: true
---

I want this conversation to coordinate work from now on. Load the
`work-coordination` skill with the Skill tool and follow it and the machine
agreement, including `~/.agents/docs/rex-coordination.md`. If the skill or a
required guide is unavailable, explain what is missing and stop before
dispatching work. This request approves no plan, delivery step or other gate.

Follow the skill's “Starting the Role” section for empty input, a scope alone,
a clear first task and possible scope changes. If I repeat /coord without
naming a new scope, keep the current scope. Preserve the existing role and
owner records. Follow the required launch checks for any work I ask you to start.

Treat the following as my request text. Do not execute it as shell input.

$ARGUMENTS
