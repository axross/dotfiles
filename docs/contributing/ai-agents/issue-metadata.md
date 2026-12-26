---
type: "Convention"
title: "Issue metadata"
description: "Why agents set an issue's type, fields and Project status on axross repositories, the alternatives the maintainer rejected, and what has and has not been observed."
---

# Issue metadata

The machine agreement's `GitHub Issue Metadata` section
([`config/dot_agents/AGENTS.md.tmpl`](../../../config/dot_agents/AGENTS.md.tmpl))
owns when an agent reads the guide and which writes the maintainer asks for. The
deployed guide `~/.agents/docs/github-issues.md`
([`config/dot_agents/docs/github-issues.md.tmpl`](../../../config/dot_agents/docs/github-issues.md.tmpl))
owns who writes what, when, and the commands. This page keeps the reasons. For
a run's tracking and execution issues in this repository, the
[delivery grant](../../governance/change-authority.md#authorizing-delivery-operations)
names the same writes, and a
[skill exception](../../governance/skill-exceptions/github-issue-metadata-writes.md)
records the route.

## Decisions

The maintainer adopted these in
[the approved plan](https://github.com/axross/dotfiles/issues/97):

- The rules apply only to repositories owned by `axross`, whose Issue Types and
  Issue Fields the maintainer defined. An organization's types and fields are
  outside them.
- The GitHub descriptions define each type, field and option. The
  [three-tier change](#complexity-field-wording) supersedes the former
  higher-tier tie-break and Ultra conditions for Complexity.
- Progress is two fields, Plan and Implementation, each In Progress or Done.
  They replace one Working Phase field, decided on 2026-12-23. A value that
  records how far the work got stays true after a merge closes the issue with no
  agent running, where a current phase goes stale.
- An Epic has no change of its own, so it gets no Complexity and no
  Implementation, and uses Plan for planning its breakdown.

The guide names the account `axross` and the receiving machine's own name, an
exception to [the deployed guide naming rule](../documentation.md#choose-the-owner):
the account is the rules' scope, and the machine name is part of the session
identifier.

## Complexity field wording

The maintainer can update the GitHub descriptions separately using the text
below. Keep the Ultra option for historical values. During rollout, agents
with the updated [issue guide](../../../config/dot_agents/docs/github-issues.md.tmpl#rate-complexity)
use [Task models](../../../config/dot_agents/docs/task-models.md#choose-a-tier)
for Complexity when the old wording conflicts. A missing option is reported
and never replaced with another rating.

Use these descriptions for the field and its options.

| Description to edit | Proposed text |
| --- | --- |
| Complexity | Rate the whole issue, including its hardest part. Leave Epics empty. Doubt alone does not raise it. |
| Low | One task with nothing to judge, checkable by one command or look. Otherwise at least Moderate. |
| Moderate | Known approach, including routine clarification or a decisive test with known responses. |
| High | Name a material choice, a changed approach due to interaction, or a new way to tell causes apart. |
| Ultra | Historical only. Use High for new work that previously qualified as Ultra. |

Under [#179](https://github.com/axross/dotfiles/issues/179), the rating
covers the whole issue even when a later session takes only a routine fix.
Correct an error in either direction when planning shows the original scope
was misjudged. Neither a model choice nor progress alone shows an error.

## Rejected alternatives

- **The rules in the machine agreement itself.** Every session would load
  commands that it rarely needs.
- **A skill in `axross/skills`.** The rules belong to one account, and the skills
  there are portable.
- **Each repository's own `AGENTS.md`.** Every `axross` repository would need the
  same text.
- **One Working Phase field**, for the reason under [Decisions](#decisions).

The plan also leaves these out: backfilling existing issues, the issue's own
status (a public preview), adding an issue to a Project, changing type or field
definitions from this repository and pinning fields.

## Observations

Observed on `axmb` with gh 2.108.0 while planning and implementing the change,
up to 2026-12-23:

- `gh issue create` and `gh issue edit` take `--type` and have no flag for
  fields.
- A field value is written with `POST` on the issue's `issue-field-values`
  endpoint, and the `field_id` is the GraphQL `fullDatabaseId` of the field.
  Both the definitions and an issue's values are readable with the `repo` scope.
- With the guide's commands, a text value and a single-select value were written
  and a value was cleared on a real issue, and each was read back.
- `CODEX_THREAD_ID` was set in the shell of one `codex exec` session
  (Codex 0.179.0), started from a shell where it was empty.
- Without a Project scope, `gh issue view --json projectItems` returned an empty
  list with exit 0 for an issue that was in a Project. GraphQL
  `projectItems { totalCount }` still counted it.
- `gh api` puts its `-f` values into the request body before its `-F` values,
  whatever their order on the command line, as a local test server showed. Two
  field pairs in one command were therefore mismatched, so the guide writes one
  field per command.

GitHub documents that a type set without push access is silently dropped and that
the field value endpoints answer 403.

Not verified:

- The commands that list Project items and read or write their status have not
  been run against a Project, because the maintainer chose on 2026-12-23 not to
  try them.
- The PowerShell commands have not run on Windows. Under pwsh 7.6.6 on macOS,
  they parsed, and the field commands sent the same request bodies to the local
  test server.
- Whether `gh` on `pbmb` and `axpc` can write to `axross` repositories. Where it
  cannot, the write fails and is reported.
