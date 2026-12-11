---
type: "Policy"
title: "Credentials in the Claude CI review job"
description: "The residual credential access accepted for the Claude CI reviewer and which changes reopen the decision."
---

# Credentials in the Claude CI review job

**Active only for the `review` job in [claude-review.yaml](../../../.github/workflows/claude-review.yaml).** Code Review's [CI credential rule](../../../.agents/skills/code-review/references/posted-review-policy.md#running-a-reviewer-safely-in-ci) requires least privilege and prohibits repository contents write permission for a reviewer. The review action uses the Claude GitHub App token, whose grant includes repository contents write.

**Departure.** The job narrows its own token to `contents: read` and OpenID Connect token issuance, restricts the reviewer's tools, fixes the allowed commands and uses a settings file that holds only `effortLevel`. The reviewer still can read the App token, the model-access OAuth token and the job token, and the App token's grant exceeds the rule. The action's App credential may outlive its best-effort revocation, and the job does not revoke the OAuth credential. The comment permission is broader than publication to the reviewed pull request. The [review adapter](../../operations/ci/claude-review-adapter.md#job-permissions-and-the-tokens-the-reviewer-can-reach) owns the precise grant, exposure and controls, and lists each read path with its certainty.

**Local reason.** The App token posts as `claude[bot]`, and a different token changes that posting identity, which the adapter gives as the reason not to pass the job token. This repository records its own acceptance here, on the reason above and the maintainer's decision under Adoption; it does not rely on another project's records for either.

**Hosting.** The job runs on a GitHub-hosted `ubuntu-latest` runner, which is a fresh virtual machine for each job. It shares no host with other jobs and reaches no maintainer network, so no shared-host exposure exists here. This repository is public, so two checks stand between an outside author and a run that spends the secret: the comment gate in the workflow, and the job's first step, the [pull request source guard](../../operations/ci/claude-review-adapter.md#pull-request-source-guard). The guard fails the job unless the pull request's head repository is this repository and its author is an owner, member or collaborator.

**Residual exposure the maintainer accepts on merge.** The guard narrows who can put content in front of the reviewer; it does not make the tokens unreadable by the reviewer, which the [Departure](#credentials-in-the-claude-ci-review-job) paragraph records. A pull request from a branch in this repository by a trusted author is reviewed by a reviewer that can read the App token, the model-access OAuth token and the job token, and a trusted author's branch can carry content that steers it.

**Outsider comments are part of that exposure.** The guard checks the pull request's author and the gate checks who asks for the review; neither checks who else has commented. On a public repository any account can comment on a trusted author's pull request or open issues. The reviewer reads pull request comments (the action's system prompt and `gh pr view`) and, through the `code-review` plugin command's pre-approved `gh issue view`, `gh search` and `gh issue list`, issues. Text an outsider writes there could lead the reviewer to read a token and post it in a public `claude[bot]` comment. It could also lead `claude[bot]` to post `@claude review`, which re-triggers a review through the gate's bot clause. These routes are not observed on a run. The maintainer accepts them on merge with the rest of the residual exposure. Two mitigations exist and the maintainer has not chosen either, so neither is implemented: lock the pull request's conversation before the trigger comment is posted, and add a guard that also checks the associations of the pull request's commenters. The [adapter](../../operations/ci/claude-review-adapter.md#comments-from-accounts-that-are-not-trusted) describes the routes and the options. The default branch has no protection: on 2026-12-11 the API reported `protected: false` for `main` and no repository rulesets (`[]`), so a leaked token with contents write could change `main` directly. [Secrets](../../operations/ci/secrets.md#recommended-protect-the-default-branch) recommends that the maintainer enable branch protection or a ruleset, a settings change that is outside the agents' delivery grant. The maintainer's merge of the pull request that adds this entry accepts this exposure as it stands.

**What is observed and what is not.** No run of the review job has executed in this repository, and no review has posted. The repository secret `CLAUDE_CODE_OAUTH_TOKEN` exists, verified by name through the secrets API on 2026-12-11 and updated at 06:47 UTC that day. The maintainer reported the Claude GitHub App installed on this repository on 2026-12-10 (maintainer's local date); an agent could not confirm it through the API. How the pinned action obtains and uses the App token, and every claim about token placement and read paths, is inherited from the route's earlier description, whose source this repository has not recorded, and was not observed here. That the guard step reads a pull request with a job token that holds no `pull-requests` scope is likewise unobserved. Neither Claude Code's permission rules at the pinned action's installed version nor whether the runner lets the reviewer read another process's environment has been tested here.

**Adoption.** The maintainer decided on 2026-12-10 to port the route to this repository on a GitHub-hosted `ubuntu-latest` runner. This entry records its residual access as an adopted departure only from the maintainer's merge of the pull request that adds it, following the plan approved in that pull request's tracking issue; until that merge it is a proposal and a review reports the access as an uncovered departure. The adoption revision of the installed code-review skill is [3eac48d](https://github.com/axross/skills/commit/3eac48d9839fdc462571fe762a2ba331bc61a1a8), as `skills-lock.json` records. At that revision the CI credential rule requires least privilege and prohibits repository contents write permission for a reviewer. These statements transcribe a decision made in session.

Reassess the decision when any of the following holds:

- The first live run of the review job completes or fails, whichever comes first, so the recorded unknowns are replaced by observations.
- The installed code-review section [Running a Reviewer Safely in CI](../../../.agents/skills/code-review/references/posted-review-policy.md#running-a-reviewer-safely-in-ci) differs from its text at `3eac48d`.
- The action pin changes the Claude Code version it installs. This repository records no version at which the known permission-rule gaps close, and the version at the current pin has not been determined or tested here.
- The route is to be selected again, or the runner changes to a self-hosted one.
- The `code-review` plugin changes. The workflow installs it from the `claude-code-plugins` marketplace without a pin, so its tools, prompts and behavior can change between runs with no change here.
- The `ubuntu-latest` image changes. The label floats to the current GitHub-hosted image, so the tools the head reader resolves and the runner's behavior can change without a change here.
- The branch protection or ruleset on the default branch is enabled, changed or confirmed absent, since the residual exposure above depends on it.
- The guard step changes, or its first live run is refused for lack of a `pull-requests` scope.
- The maintainer withdraws the decision.
- A change is made to any of the following:
  - the App grant
  - the OIDC permission
  - the trigger
  - bot or non-write-user admission, which [its own entry](./claude-ci-review-arrangements.md#admitting-the-claudebot-login) also records
  - the pull request source guard
  - the token inputs
  - the action's exchange, placement or revocation of tokens
- Tracked settings, skills or commands add allowed tools.
- The review settings gain a key beyond `effortLevel`.

Inspect every action pin bump using the [adapter's procedure](../../operations/ci/claude-review-adapter.md#reading-an-action-pin-bump).

Adopting the job token in place of the App token would mean the following:

- taking job permissions of contents read and pull requests write
- updating the workflow
- updating the pages that rely on the `claude[bot]` identity, starting with the adapter's [Workflow request and identity checks](../../operations/ci/claude-review-adapter.md#workflow-request-and-identity-checks) section
- updating the pages that state the job's permissions or its OIDC token exchange, including the adapter's [job permissions section](../../operations/ci/claude-review-adapter.md#job-permissions-and-the-tokens-the-reviewer-can-reach), the [delivery grant](../change-authority.md#authorizing-delivery-operations) and the post-push review policy's [Claude CI review](../post-push-review.md#claude-ci-review) section

If the first live run fails at the action's fetch of the default branch, the checkout's `persist-credentials: false` input is the first suspect, and reverting it is a decision for the maintainer that updates the pages that state the checkout does not persist its credential.
