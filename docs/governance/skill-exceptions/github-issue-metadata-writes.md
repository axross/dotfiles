---
type: "Policy"
title: "Issue metadata writes through gh"
description: "The local exception that writes issue fields, types and Project status through gh and raw endpoints even where a GitHub connector exists, with its limits and reassessment conditions."
---

# Issue metadata writes through gh

**Active for the reads and writes that the [GitHub issues guide](../../../config/dot_agents/docs/github-issues.md.tmpl) names, on repositories owned by `axross`.** For this repository's own delivery, the [delivery grant](../change-authority.md#authorizing-delivery-operations) limits the writes to a run's tracking, execution and application issues and their Project items.

**Rules departed from.** The quotations below are exact except that a link inside one is shown as its link text. GitHub Operation's [Boundaries for Every Operation](../../../.agents/skills/github-operation/SKILL.md#boundaries-for-every-operation) states:

> MUST use the harness's sanctioned GitHub tool channel by default, subject to the qualified exceptions in channel-selection.md.

Its [Qualify an Authenticated Route](../../../.agents/skills/github-operation/references/channel-selection.md#qualify-an-authenticated-route) table says, where the channel exists but does not expose the requested operation:

> Report the operation as unavailable. The only exception is an attachment-carrying CLI write.

Its [Keep Raw Operations Default-Deny](../../../.agents/skills/github-operation/references/channel-selection.md#keep-raw-operations-default-deny) section states:

> MUST treat raw routes as default-deny.

It makes a raw operation eligible only when, among other conditions, it serves a purpose the sanctioned channel cannot serve.

**Departure.** An agent makes the guide's writes with `gh` and the endpoints the guide names, even where the session has a GitHub connector, including a connector that lacks the operation or could make it. The raw calls are:

- `POST` and `DELETE` on an issue's `issue-field-values` endpoint
- the GraphQL queries that read the issue types and fields, an issue's values and its Project items

The type and the Project status are written with `gh issue edit` or `gh issue create` and `gh project item-edit`.

**Local reason.** `gh issue create` and `gh issue edit` have no flag for issue fields (gh 2.108.0), so a field is writable through `gh` only as a raw call. The maintainer's rules must work the same way in every session on every machine, and one route with fixed commands does so whatever a session's connector exposes.

**Limits.** The departure covers only what the guide names.

- A field value is added or changed with `POST` naming at least one field, and cleared with `DELETE`. `PUT`, which replaces every value, and a `POST` with an empty array, which clears every value, stay denied.
- A host permission prompt, refusal, instruction or tool usage condition still binds. A run reports it and takes no other route around it.
- Every write is read back. A failed or unpermitted write is reported.
- Nothing else GitHub Operation requires is waived, and no other raw operation is qualified. Changing a type or field definition and adding an issue to a Project are outside this entry.

**Adoption.** The maintainer approved this in the plan of [axross/dotfiles#97](https://github.com/axross/dotfiles/issues/97), as its [plan approval record](https://github.com/axross/dotfiles/issues/97#issuecomment-7975679965) shows. The installed GitHub Operation revision when this entry was written is [864b6e6](https://github.com/axross/skills/commit/864b6e64850530246ef8f2338df34abc8a9094bc), as `skills-lock.json` records.

Reassess the decision when any of the following holds:

- One of the quoted rules differs from its text at `864b6e6`.
- `gh` gains flags for issue fields, which removes the raw writes.
- The issue field endpoints or their permissions change.
- The connectors of every host expose these operations, so one route through them becomes possible.
- The maintainer withdraws the decision.
