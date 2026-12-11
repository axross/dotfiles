---
type: "Policy"
title: "Credentials in the Claude CI review job"
description: "The residual credential access accepted for the Claude CI reviewer and which changes reopen the decision."
---

# Credentials in the Claude CI review job

**Active only for the `review` job in [claude-review.yaml](../../../.github/workflows/claude-review.yaml).** Code Review's [CI credential rule](../../../.agents/skills/code-review/references/posted-review-policy.md#running-a-reviewer-safely-in-ci) requires least privilege and prohibits repository contents write permission for a reviewer. The review action uses the Claude GitHub App token, whose grant includes repository contents write.

**Departure.** The job narrows its own token to `contents: read` and OpenID Connect token issuance, restricts the reviewer's tools, fixes the allowed commands and uses a settings file that holds only `effortLevel`. The reviewer still can read the App token, the model-access OAuth token and the job token, and the App token's grant exceeds the rule. The action's App credential may outlive its best-effort revocation, and the job does not revoke the OAuth credential. The comment permission is broader than publication to the reviewed pull request. The [review adapter](../../operations/ci/claude-review-adapter.md#job-permissions-and-the-tokens-the-reviewer-can-reach) owns the precise grant, exposure and controls, and lists each read path with its certainty.

**Local reason.** The App token posts as `claude[bot]`, and a different token changes that posting identity, which the adapter gives as the reason not to pass the job token. This repository records its own acceptance here, on the reason above and the maintainer's decision under Adoption; it does not rely on another project's records for either.

**Hosting.** The job runs on a GitHub-hosted `ubuntu-latest` runner, which is a fresh virtual machine for each job. It shares no host with other jobs and reaches no maintainer network, so no shared-host exposure exists here. This repository is public, so two checks stand between an outside author and a run that spends the secret: the comment gate in the workflow, and the job's first step, the [pull request source guard](../../operations/ci/claude-review-adapter.md#pull-request-source-guard). The guard fails the job unless the pull request's head repository is this repository and its author is an owner, member or collaborator. The Install Head Reader step depends on details of that image: `gh` and `jq` in `/usr/bin`, GNU `stat -c` and `readlink -f`, and a chain through `/usr/local` that only root can change. None of that has been observed on a live run, and the label floats, so `runs-on` is to be pinned to the image the first live run verifies (see the [adapter](../../operations/ci/claude-review-adapter.md#reading-head-files)).

**Residual exposure the maintainer accepts on merge.** The guard narrows who can put content in front of the reviewer; it does not make the tokens unreadable by the reviewer, which the [Departure](#credentials-in-the-claude-ci-review-job) paragraph records. A pull request from a branch in this repository by a trusted author is reviewed by a reviewer that can read the App token, the model-access OAuth token and the job token, and a trusted author's branch can carry content that steers it.

**Outsider comments are part of that exposure.** The guard checks the pull request's author and the gate checks who asks for the review; neither checks who else has commented. The gate admits only owner, member and collaborator comments, so text an outsider writes cannot start a run, and the reviewer's own summary comment, which posts as `claude[bot]`, cannot start one either. What remains is a run that a trusted account legitimately triggered and that then reads outsider text. On a public repository any account can comment on a trusted author's pull request or open issues. The reviewer reads pull request comments (the action's system prompt and `gh pr view`) and, through the `code-review` plugin command's pre-approved `gh issue view`, `gh search` and `gh issue list`, issues. Text an outsider writes there could lead the reviewer to read a token and post it in a public `claude[bot]` comment, and the App token holds contents write. This route is not observed on a run. The maintainer accepts it on merge with the rest of the residual exposure, with the ruleset on `main` and the open item below. Two mitigations exist and the choice between them is still the maintainer's and open, so neither is implemented: lock the pull request's conversation before the trigger comment is posted, and add a guard that also checks the associations of the pull request's commenters. The [adapter](../../operations/ci/claude-review-adapter.md#comments-from-accounts-that-are-not-trusted) describes the route and the options.

**What a leaked token reaches.** In this repository `main` is what `chezmoi apply` writes into the real homes of axmb, pbmb (the work Mac) and axpc, including `dot_zshrc`, `dot_zshenv`, `private_dot_ssh/config.tmpl`, `dot_gitconfig.tmpl` and the hooks. A commit that reached `main` through a leaked token would therefore become shell code that runs on those machines at the next apply or the next new shell. An agent-run apply stops on an unexplained `chezmoi diff`, but a manual apply or a fresh `chezmoi init --apply` has no stop on an unexplained diff. Without protection on `main`, the exposure accepted here would be code execution on the maintainer's machines, including a work machine; the ruleset below is what limits it.

**Precondition for the first live run: protect `main`, which is met.** A ruleset on `main` that allows no direct pushes and no force pushes was a precondition for the first live run of the workflow, so that a leaked token with contents write cannot change `main` without a pull request. The maintainer enabled one on 2026-12-11, and an agent read it back the same day. [Protection of the default branch](../../operations/ci/secrets.md#protection-of-the-default-branch) holds that read-back and is the one record of the ruleset; a change to the ruleset is recorded there. Rulesets are a repository settings change outside the agents' delivery grant.

**Residual exposure after the ruleset.** The reviewer can still read the tokens, and outsider comment text can still steer it within a legitimately triggered run; the ruleset limits what a leaked token does to `main`, and removing the bot clause removed only the self-trigger route. **Open item for the maintainer: non-default branches.** The ruleset targets only the default branch. If the Claude GitHub App holds the `workflows` permission, a leaked App token could push a non-default branch that carries a push-triggered workflow, and that workflow would run with the repository's secrets. The App's permissions are unconfirmed here, since the installations API answered HTTP 403 to the operator's token. Confirming whether the App holds `workflows`, and what to do if it does, is the maintainer's decision, and this entry does not accept that route until it is confirmed.

**What is observed and what is not.** No run of the review job has executed in this repository, and no review has posted. The repository secret `CLAUDE_CODE_OAUTH_TOKEN` exists, verified by name through the secrets API on 2026-12-11 and updated at 06:47 UTC that day. The maintainer reported the Claude GitHub App installed on this repository on 2026-12-10 (maintainer's local date); an agent could not confirm it through the API. How the pinned action obtains and uses the App token, and each claim about token placement and read paths, was re-read from the action's source at `8ce9314f` on 2026-12-11, as the adapter's labels (verified, inferred, unknown) record, and not observed on a run. That the guard step reads a pull request with a job token that holds no `pull-requests` scope is likewise unobserved. Neither Claude Code's permission rules at the pinned action's installed version nor whether the runner lets the reviewer read another process's environment has been tested here.

**Adoption.** The maintainer decided on 2026-12-10 to port the route to this repository on a GitHub-hosted `ubuntu-latest` runner. This entry records its residual access as an adopted departure only from the maintainer's merge of axross/dotfiles#14, which predates the tracking-issue policy and has no tracking issue; until that merge it is a proposal and a review reports the access as an uncovered departure. The adoption revision of the installed code-review skill is [3eac48d](https://github.com/axross/skills/commit/3eac48d9839fdc462571fe762a2ba331bc61a1a8), as `skills-lock.json` records. At that revision the CI credential rule requires least privilege and prohibits repository contents write permission for a reviewer. These statements transcribe a decision made in session.

Reassess the decision when any of the following holds:

- The first live run of the review job completes or fails, whichever comes first, so the recorded unknowns are replaced by observations.
- The installed code-review section [Running a Reviewer Safely in CI](../../../.agents/skills/code-review/references/posted-review-policy.md#running-a-reviewer-safely-in-ci) differs from its text at `3eac48d`.
- The action pin changes the Claude Code version it installs. This repository records no version at which the known permission-rule gaps close, and the version at the current pin has not been determined or tested here.
- The route is to be selected again, or the runner changes to a self-hosted one.
- The `code-review` plugin changes. The workflow installs it from the `claude-code-plugins` marketplace without a pin, so its tools, prompts and behavior can change between runs with no change here.
- The `ubuntu-latest` image changes, or `runs-on` is pinned. The label floats to the current GitHub-hosted image, so the tools the head reader resolves and the runner's behavior can change without a change here; the first live run is to fix the image it verified.
- The ruleset on the default branch is changed, loosened, bypassed by a GitHub App or removed, since the residual exposure above depends on it, or the Claude GitHub App is confirmed to hold the `workflows` permission.
- The guard step changes, or its first live run is refused for lack of a `pull-requests` scope.
- The maintainer withdraws the decision.
- A change is made to any of the following:
  - the App grant
  - the OIDC permission
  - the trigger
  - the associations the gate admits
  - the pull request source guard
  - the token inputs
  - the action's exchange, placement or revocation of tokens
- Tracked settings, skills or commands add allowed tools, or the tracked `.claude/settings.json` gains a hook beyond the one entry script or an environment variable. The pinned action loads project settings, as the [adapter](../../operations/ci/claude-review-adapter.md#what-the-reviewer-can-run) records.
- The review settings gain a key beyond `effortLevel`.

Inspect every action pin bump using the [adapter's procedure](../../operations/ci/claude-review-adapter.md#reading-an-action-pin-bump).

Adopting the job token in place of the App token would mean the following:

- taking job permissions of contents read and pull requests write
- updating the workflow
- updating the pages that rely on the `claude[bot]` posting identity, starting with the adapter's [Workflow request and identity checks](../../operations/ci/claude-review-adapter.md#workflow-request-and-identity-checks) section
- updating the pages that state the job's permissions or its OIDC token exchange, including the adapter's [job permissions section](../../operations/ci/claude-review-adapter.md#job-permissions-and-the-tokens-the-reviewer-can-reach), the [delivery grant](../change-authority.md#authorizing-delivery-operations) and the post-push review policy's [Claude CI review](../post-push-review.md#claude-ci-review) section

If the first live run fails at the action's fetch of the default branch, the checkout's `persist-credentials: false` input is the first suspect, and reverting it is a decision for the maintainer that updates the pages that state the checkout does not persist its credential.
