---
type: "Procedure"
title: "Codex CI review adapter"
description: "Activate, verify and recover the isolated Codex assessment and separate advisory publisher for eligible new Codex pull requests."
---

# Codex CI review adapter

Use this guide for the repository's [Codex workflow](../../../.github/workflows/codex-review.yaml).
A round succeeds only when its submitted advisory review and every inline post
are verified against current material. First reconcile [route selection and the
shared request budget](../../governance/post-push-review.md#creation-time-selection).
This guide authorizes no setup or paid trial.

## Activate or disable the route

After adoption, the maintainer provisions a dedicated OpenAI API key as the
repository secret `OPENAI_API_KEY`, then records the UTC cutover in repository
variable `CODEX_REVIEW_ENABLED_FROM`. Its only accepted form is
`YYYY-MM-DDTHH:mm:ssZ`. Only Codex PRs created strictly after the cutover select
Codex CI; earlier PRs keep Claude CI. Activation bills the API separately from
ChatGPT and transmits the bounded review packet to OpenAI.

Provisioning, rotation and configuration changes require explicit maintainer
authority. This delivery does none of them and establishes no activation or
live publication evidence. Removing the variable disables inference. It blocks
already selected Codex rounds without switching their provider. Restore the
recorded cutover to resume; do not move it to reclassify existing PRs.
For new PRs during a disable, recover that recorded cutover before selection.
If its history is unresolved, stop for maintainer resolution.

## Request and inspect a round

Use only [the dedicated request](../../governance/post-push-review.md#codex-ci-review).
The workflow accepts a newly created PR comment by an owner, member or
collaborator. It checks the live request and declaration, activation, trusted
same-repository author and head, open PR, default target and exact revisions.
The live PR body must match the comment event's body snapshot. GitHub's stored
PR base SHA can lag the verified default-branch policy commit; admission checks
its ancestry and stability rather than requiring equality with that commit.
Forks, stale requests, mixed commands, reruns and repeated rounds are rejected.
Per-PR serialization continues through publication.

Before inference, the receipt job reads every page of PR comments. An existing
GitHub Actions bot receipt for this repository, PR and round blocks reuse,
including at another head. Uncertain history blocks too. The job posts and
reads back one receipt binding the request, run and reviewed head. A receipt
survives failure and cancellation and is never sent to the model.

The assessment uses fresh GitHub-hosted Linux runners and the official
`openai/codex-action` at `72a8252ca7bc8723ad872daa57b92783c378dc11` in
setup-only mode. CLI and proxy are pinned to `0.180.0`. A separate CLI process
uses a fresh trusted home, read-only permissions and schema-constrained output,
with no shell, subagents, hooks, external tools or web. The assessment limit is
30 minutes. Checkout credentials are not persisted. Only inference receives
the API secret; only receipt and publication jobs receive PR write access.
Neither write job runs the model. There is no OIDC or contents-write grant.

The packet is limited to 600,000 encoded bytes, including trusted default-branch
policy. PR material stays outside instruction discovery. The complete GitHub PR
diff is checked against the local merge-base diff. The packet includes that
complete diff, changed head files, PR criteria, direct local links and imports
identified on changed lines, and directory neighbors of non-document changes.
Six definition hashes are compared with trusted policy. Overflow or unavailable
mandatory inputs stop assessment before inference. A broad change can exceed
the limit even with a small diff. Check the supplied material against the
applicable policy and dependencies. Any missing required context blocks
completion even if the model reports no findings. PR code, settings, hooks and
instructions are never executed or loaded. Streams are privately redirected;
credentials and raw inputs must not reach public logs. No telemetry is exported.

The publisher treats output as untrusted data. It validates the schema, limits
and diff anchors, derives destination and commit from trusted admission, then
rechecks request, revisions, body and prior publication. It submits one COMMENT
review with inline findings, Important/Nit tally including zero, unanchored
findings, missing material, reachability and correlation identifiers. Finding
and limitation text is rendered literally. The publisher builds the summary
from validated records and trusted identities, accepting no free-form model
summary. It verifies
submitted state, author, exact content, commit and every page of inline posts,
then rechecks currency. Any gap leaves review incomplete.

Save [round evidence](../../governance/post-push-review.md#codex-ci-review) in run
state. Job status, available packet bytes and observed model consumption are
different facts. Only a separately authorized live run can establish actual
GitHub execution and publication.

## Recover without repeating inference

Read all request, receipt, workflow and publication history before retrying an
unknown outcome. Match the receipt across heads and retain independent run
state. Edited or deleted requests cannot release a consumed round. Never rerun
the workflow to repeat assessment or erase a receipt to retry. A privileged
actor can erase GitHub history; the maintainer accepts that residual risk.
Any discrepancy with independent state stops requests for maintainer resolution.

After confirmed failure, correct the cause and request the next authorized
round, counting the failure toward the shared four-request cap. Partial or
uncertain publication stays unresolved until readback establishes what posted.
An unavailable provider blocks; it supplies no fallback authorization. Watching
uses [host delivery](../../contributing/ai-agents/host-delivery.md#local-sessions)
and its separate consent and waiting bound.

## Checking the workflow

From the repository root, run actionlint with ShellCheck on the workflow and
`gh actions-lock --no-fix` for action references and the lockfile. Parse helper
syntax without writing bytecode:

```sh
python3 -c 'import ast,pathlib; [ast.parse(p.read_text()) for p in pathlib.Path(".github/codex-review").glob("*.py")]'
```

Exercise the actual admission, receipt, packet and publisher steps in scratch with synthetic
events, paginated API stubs, dummy credentials and fake model output. Cover
both creation routes, manual and bot authors, handoff, ambiguity, activation
boundaries and the fifth-request boundary. Cover duplicate/rerun, cancellation,
receipt readback and history failure, request deletion/edit, drift, hostile
input, overflow, invalid anchors and partial or uncertain publication.

Exercise the pinned CLI with an isolated local response stub and dummy key.
Attempt a sentinel command and require that it never runs. Check both public
streams for key and raw-input sentinels on success and failure. Inspect captured
requests for forbidden tools and complete material. Run [documentation checks](../../contributing/documentation.md#check-the-docs)
and inspect each updated caller. These checks prove only the exercised local
boundaries, not model review quality or live publication.
