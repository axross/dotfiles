---
type: "Convention"
title: "Agent Skills"
description: "Apply project skills, identify applicable rules and handle departures from installed guidance."
---

# Agent Skills

The [installation procedure](./install-skills.md) covers acquisition, loading
and both skill sets. [Skill sets](./skill-sets.md) says which skills each set
holds. Use the [active skill exception index](../../governance/skill-exceptions/index.md)
to look up a departure and its scope before relying on it.

Every skill under `.agents/skills/` is **installed**, not written here. Each
`.claude/skills/<name>` is a relative symbolic link to
`../../.agents/skills/<name>`, so Codex and Claude Code share one installation.
Links in this repository's own files name the installed copy under
`.agents/skills/`. `.claude/skills/<name>` is named only when describing the Claude Code
discovery symlinks or tooling.
All project skills come from the shared [axross/skills](https://github.com/axross/skills)
library and are installed with the
[vercel-labs/skills](https://github.com/vercel-labs/skills) CLI, each entry at
its own recorded revision, as [Revision Pinning](#revision-pinning) states. This project owns no project skill of
its own — its conventions and operating procedures are the documents you are
reading. Ongoing coordination on `axmb` uses the CLI-managed global
[`work-coordination` skill](./skill-sets.md#ongoing-coordination-on-axmb).
Two costs come with installing from the library. Refreshing needs Node and network
access, because `npx skills` fetches from the library over the network; the
installed skills themselves are plain Markdown, so this cost falls on
refreshing, not on every session. The library is a separate source repository
controlled by this project's maintainer, @axross, so it is first-party under
`agent-skill-management`'s source-ownership distinction. That control does not
authorize editing or publication. A rule that turns out wrong, outdated, or
silent on a case here cannot be fixed by editing the generated installed copy:
the next install discards the edit while it poses as a rule the library agrees
with — see
[Deviations and Gaps](#deviations-and-gaps) below for how that is handled
instead.

Four project skills are also installed globally on the maintainer's machines.
For a same-named skill Claude Code runs the personal copy over the project copy,
so a rule here that depends on a skill's body links the project copy by path,
and a session reads it by that path. [Skill sets](./skill-sets.md#skills-in-both-sets)
states the overlap policy and the fact it rests on.

## Revision Pinning

Every installed project skill comes from an axross/skills revision: the
default-branch head when that skill was installed or last refreshed.
[`skills-lock.json`](../../../skills-lock.json) records the commit of each entry
separately, and two revisions are present: `864b6e6` for eleven skills and
`3eac48d` for five (`application-security`, `code-maintainability`,
`code-review`, `living-project-documentation` and `shell-script-authoring`). A
refresh that reinstalls every skill moves them to one revision; one that adds or
updates a skill leaves the others where they are. The global set is a separate installation from the commits
its own lockfiles record, so a global copy of an overlapping skill can sit at a
different revision from the project copy.

A per-skill pin is a maintainer decision. Record it in this section with its
reason. No per-skill pin is recorded.

A refresh is a tracked change that goes through the change loop. It reassesses
each open decision under its own [reassessment conditions](../../governance/skill-exceptions/register-policy.md#reassess-and-remove). The [refresh command](./install-skills.md#install-and-refresh) owns
the procedure.

## Discovery Metadata

Every installed skill front-loads its trigger in `description`, which is the one
field every host reads. `user-invocable` is a Claude Code frontmatter extension,
and its companion `when_to_use` is deliberately absent from the installed
skills: `when_to_use` is not part of the Agent Skills specification, so a
trigger placed only there would be invisible on another host, and the skill
would simply never fire. A skill whose trigger has to be findable MUST carry it
in `description` rather than in a host-specific field.

## Deviations and Gaps

Two different things route here, and they resolve the same way. A **deviation**
is a collision — an installed capability requires one thing, this project
deliberately does another. A **gap** is an installed capability being wrong,
outdated, or simply silent on a case that comes up here. Use the [topic index](../../governance/skill-exceptions/index.md) for product and contributor decisions.

That matters because an unrecorded deviation reads to the next agent, and to a
reviewer, as a plain violation of a MUST rule, and an unrecorded gap gets
rediscovered from scratch by whoever hits it next.

For suspected gaps, follow Agent Skill Management's
[Changes to installed rules](../../../.agents/skills/agent-skill-management/references/installed-rule-changes.md)
for verification of the host-selected source and actual text, including
reporting unknown or unverified evidence and routing blockers. A rule that
already covers the case is a compliance failure to own, not a defect to file.

For this project's installation, a generalizable gap goes to
[`axross/skills`](https://github.com/axross/skills) only after verifying that
installation as the host-selected source. The project copy and
`skills-lock.json` describe this installation, not a different selected
same-name skill. For the four overlapping skills the host can select the
global copy instead, so verify which body the host selected before routing a
finding. Route findings about that other skill through its tier and
source ownership under Changes to installed rules, not this installation's
`axross/skills` entry.

Until a finding is verified and has a human-adopted register decision, keep the
finding in this project's task report, including verified but unadopted gaps.

After verification and human adoption, [record the departure](../../governance/skill-exceptions/register-policy.md#record-an-adopted-departure) on its topic page. The register policy also governs narrowing an entry and removing it once resolved.

For tracker search and public-write authorization, follow
`agent-skill-management`'s "Publish a third-party proposal only with permission"
section. That section owns the new-issue draft title/body, existing-issue draft
comment body, and covering scoped-grant checks, including first-party
publication. For `axross/skills`, maintainer control establishes source
ownership, not permission to publish. This project's
[delivery grant](../../governance/change-authority.md#authorizing-delivery-operations) authorizes delivery effects in `dotfiles`, not `axross/skills`; it MUST
NOT be extended to upstream publication. The gap MUST be recorded locally in
the meantime rather than leaving the finding to depend on that issue landing.

The task that exposed the finding MUST follow Agent Skill Management's
[installed-rule change guidance](../../../.agents/skills/agent-skill-management/references/installed-rule-changes.md).
That capability governs continuation and blockers under host restrictions, and
the distinction between unadopted proposals and valid scoped deviations. Apply
its adoption and reassessment checks before relying on an entry in this project's
register; its effect-authorization and change-gate boundaries remain applicable.

Any upstream issue filed or left pending SHOULD be named in the work's completion
report, so the finding outlives the session that produced it.
