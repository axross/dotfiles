<!--
Thanks for the pull request! Fill in every section below, and delete a
section that does not apply rather than leaving it empty. Detailed guidance:
.agents/skills/software-development/references/pull-request-descriptions.md

Title: use a Conventional Commits header — `<type>[scope][!]: <description>`
(e.g. `fix(claude): handle a missing statusline field`), per
.agents/skills/conventional-commits/SKILL.md.

Keep the pull request small and single-purpose; split unrelated changes into
separate pull requests.
-->

## Summary

<!--
What this change does and, above all, WHY. The diff already shows what
changed — explain the problem or motivation, why this approach was chosen,
and any known trade-offs or shortcomings. Write it self-contained: linked
pages rot or sit behind access walls, so summarize their key points inline.
-->

## Related issues

<!--
Link the tracking issue. Use "Part of #N" with no closing keyword when this is
an intermediate part of a split change OR "Machines affected" names any machine,
including a single PR or the final part. A merge changes no machine's home;
manual closure follows the full tracking issue completion conditions in
docs/contributing/change-delivery.md#tracking-issue-completion.
Use a closing keyword only for a single PR or final part that affects no
machine, such as an edit confined to docs/. Earlier parts' incomplete scope,
verification, integration or machine application still block closing under the
tracking issue completion conditions above. Put closing keywords only here in
the body, never in commit messages. If there is no related issue, say so here
instead of deleting the section.
-->

Part of #

## Review route

<!--
At creation, declare the original host/provider pair on one standalone line:
Format: Review route: HOST / PROVIDER
Use docs/governance/post-push-review.md#creation-time-selection to select it.
Agents also record PR identity and the pair in run state. Preserve the original
selection through handoffs; resolve missing/conflicting origin before requesting
either provider. Never put a review trigger in this body. Dependabot is verified
by bot identity instead.
-->

## Acceptance criteria

<!--
Quote verbatim, each with its status, every acceptance criterion from the
approved plan that a reviewer can confirm or refute from the diff, and every
criterion that only a real machine can confirm, such as native Windows
behavior. Then give the number of criteria not carried, a link to the plan
that holds them, and the plan revision they were copied from. If no
criterion qualifies, say so here instead of deleting the section.
-->

## Machines affected

<!--
Name each machine this change reaches: axmb, pbmb, axpc. Decide it from the
diff with the decision table in
[change-delivery.md](../docs/contributing/change-delivery.md#decide-the-affected-machines),
not from the machine you tested on. If the change reaches no machine, such as a
change confined to docs/, write the literal word `none` and nothing else; that
word is what "affects no machine" means in "Related issues" above and in
"Post-merge apply" below.
-->

## Verification

<!--
The checks selected by docs/contributing/testing/verification-commands.md,
including its applicable task guides, that you ran for the changed surface,
per machine and OS pair: the command or procedure, the observed result and the
tested commit (or a durable link to that revision). Say what you could not run, such as native Windows runtime
behavior, and what remains unverified. This repository has no CI beyond its review workflows, so nothing
else reports a result for this change. After a push, tie prior evidence to its
original revision and obtain current evidence before marking the new revision
verified. Omit command transcripts.
-->

## Post-merge apply

<!--
After the maintainer merges, the run asks them to confirm, then applies the
change on every affected machine it can reach, through Rex for a machine that is
not its own, as
docs/contributing/post-merge-application.md#apply-a-merged-change-to-each-machine
sets out. The maintainer applies on any machine the run hands over. This list
only names the machines the change affects. Each machine's status
(applied and verified, not affected, handed to the maintainer or pending) is
recorded in the tracking issue's run state, not here. Delete a machine this
change does not reach, and delete the whole section when "Machines affected"
says `none`.
-->

- axmb
- pbmb
- axpc

## Risks and breaking changes

<!--
Breaking changes (what breaks, who is affected, the migration path), risky
areas to scrutinize, rollback notes, and each required check that was skipped,
why it was skipped, and what risk remains. Delete this section if there are none.
-->

## Notes for reviewers

<!--
Help the review start well: where to begin reading, what kind of feedback
you want, contentious decisions, and open questions. Delete this section if
there is nothing to flag.
-->
