---
type: "Policy"
title: "Maintaining the active skill exception register"
description: "Decide what an exception covers, when it needs reassessment and how to retire it."
---

# Maintaining the active skill exception register

Start at the [topic index](./index.md) and follow the rule that governs the proposed action. The register is exhaustive. A departure without a matching, currently applicable human adoption is a finding. A known limitation, a pending check or an upstream issue supplies no approval to depart from an installed rule.

## Record an adopted departure

Record the decision in the topic read by the person or agent doing the work. Identify the installed skill and link to the section that states the rule. Use a file link when the finding concerns a whole skill, frontmatter or a script. Identify the source revision used for adoption, the concrete conflict, the local alternative and its reason. Link the maintainer's decision, state the boundaries it covers and name the conditions that reopen it. Use the heading rather than a line number for a current rule; line numbers can identify the script version exhibiting a defect.

Keep technical gaps and unverified outcomes explicitly identified. A proposal awaiting a decision belongs in the task report. Follow [Deviations and Gaps](../../contributing/ai-agents/skill-conventions.md#deviations-and-gaps) for verification, adoption and upstream feedback. A local adoption grants no permission to publish or perform another operation.

## Reassess and remove

Use the revision in [the project lockfile](../../../skills-lock.json) for a project skill, or the selected machine's generated lockfile under [`config/.skill-locks/`](../../../config/.skill-locks/axmb.json) for a global one, read the installed rule and inspect the affected implementation or workflow. The adoption revision identifies what the maintainer accepted. A changed revision or a closed issue alone establishes neither continued approval nor resolution.

When part of a decision still applies, narrow its record to the remaining rule, scope and evidence. When the conflict has ended, remove the record in the same change. Delete a topic page when its last current item is removed. Update the index, incoming links and governing documentation together. Route callers that still need a rule or an implementation contract to its current owner. Past decisions remain available in Git and their original issues or pull requests.
