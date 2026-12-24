---
type: "Policy"
title: "Dependabot pull requests without acceptance criteria"
description: "Why a missing acceptance criteria section is no finding on a Dependabot pull request, and when to reassess that."
---

# Dependabot pull requests without acceptance criteria

Code Review's [Mandatory Checks](../../../.agents/skills/code-review/references/posted-review-policy.md#mandatory-checks)
require an Important finding when a pull request body states no acceptance
criteria. For a pull request that Dependabot wrote, [REVIEW.md](../../../REVIEW.md)
makes that absence no finding, for every reviewer. The reviewer judges such a
pull request by the update that it describes.

The reason is that Dependabot writes the body itself and cannot state criteria,
so the finding would appear on each of its pull requests and say nothing about
the update.

The exception covers only the missing section. Every other mandatory check still
applies, and so does the finding for a pull request by any other author,
including one that a person wrote to replace a Dependabot pull request.

The maintainer approved the plan in [dotfiles #153](https://github.com/axross/dotfiles/issues/153)
at SHA-256 `0f03a4525bf9ba2bb38ca86d7677e719577f466e83a8c84ea56ec05f09c9fc17` on
2026-12-23. This exception takes effect only when the maintainer merges the pull
request implementing that plan. It was adopted against Code Review at
[3eac48d](https://github.com/axross/skills/commit/3eac48d9839fdc462571fe762a2ba331bc61a1a8),
as `skills-lock.json` records.

Reassess this exception when that rule changes, when Dependabot's pull requests
can carry criteria, or when the maintainer withdraws the decision.
