---
type: "Policy"
title: "Linking a pull request that affects a machine to its tracking issue"
description: "Why a pull request that changes a machine's home links its tracking issue with Part of rather than a closing keyword, where that stops, and what reopens the decision."
---

# Linking a pull request that affects a machine to its tracking issue

**Active for a pull request whose change affects at least one machine**, as [Decide the affected machines](../../contributing/change-delivery.md#decide-the-affected-machines) determines. A pull request that affects no machine is outside this entry and follows the [ordinary linking rules](../../contributing/change-delivery.md#after-approval-delivery-without-another-prompt), including the intermediate-part exception.

**Rules departed from.** The quotations below are exact except that a link inside one is shown as its link text. Software Development's [Issue Linking](../../../.agents/skills/software-development/references/pull-request-descriptions.md#issue-linking) section states:

> MUST link the tracking issue with a closing keyword (e.g. `Closes #123`) in the pull request body when one exists, except in a part of a split change other than its last, which refers to the issue without one (e.g. `Part of #123`); Linking and Merging a Split Change owns that exception.

Its [Linking and Merging a Split Change](../../../.agents/skills/software-development/references/pull-request-size.md#linking-and-merging-a-split-change) section states:

> MUST refer to the tracking issue in each part before the last without a closing keyword (for example `Part of #123`), and MUST close it only from the last part, per Issue Linking.

The same section's last guideline states: "MUST follow a project's own delivery policy for merge order and linking where it states one, which prevails over these defaults." That sentence sits under the split-change heading, so it covers the linking of a split change's parts and does not clearly cover a single pull request. This entry records the departure for both, so that no reading leaves it unrecorded.

**Departure.** A pull request that affects a machine links its tracking issue with `Part of #N` and carries no closing keyword, including a single pull request and the last part of a split change. Merging it leaves the issue open. The run closes the issue as manual closure under the [standing delivery grant](../change-authority.md#authorizing-delivery-operations) once every affected machine has a recorded application or verified transfer, as [Tracking issue completion](../../contributing/change-delivery.md#tracking-issue-completion) sets out.

**Local reason.** A merge changes no machine's home. A configuration change takes effect on a machine only when that machine pulls the merge and applies it, so the work is not complete at merge, and a closing keyword would close the issue while a machine is still `pending` or `handed to the maintainer`. The run must first verify application or move the outstanding work to the machine's open issue.

**Boundary.** The departure covers the closing keyword and nothing else about linking. A pull request that affects no machine, such as an edit confined to `docs/`, uses a closing keyword only for a single PR or the final part of a split change; intermediate parts use `Part of #N`. Earlier incomplete work still blocks closing under [Tracking issue completion](../../contributing/change-delivery.md#tracking-issue-completion). Closing keywords stay out of commit messages, as the skill requires. The pull request template's "Related issues" and "Machines affected" sections carry the choice, and the literal `none` under "Machines affected" permits a closing keyword only for a single or final PR whose earlier parts meet the completion conditions.

**Adoption.** The maintainer adopted the original rule on 2026-12-11, as the delivery rule that a machine-affecting pull request links with `Part of #N` and that the run closes the issue once every affected machine is applied and verified. The maintainer's merge of axross/dotfiles#14, which adds this page, records the decision in the register. The maintainer approved the revised completion condition in [axross/dotfiles#227](https://github.com/axross/dotfiles/issues/227), effective on merge. The installed Software Development revision when this entry was written is [864b6e6](https://github.com/axross/skills/commit/864b6e64850530246ef8f2338df34abc8a9094bc), as `skills-lock.json` records, and at that revision the two sections above read as quoted.

Reassess the decision when any of the following holds:

- The installed Issue Linking or Linking and Merging a Split Change section differs from its text at `864b6e6`, including a changed treatment of a project's own linking policy.
- A merge starts applying configuration to the machines itself, so that a merge changes a machine's home and the closing keyword no longer closes early.
- The run can no longer close the issue itself after application or transfer, such as when the delivery grant stops covering manual closure.
- A machine-affecting pull request is observed to leave its issue open despite meeting all completion conditions.
- The maintainer withdraws the decision.
