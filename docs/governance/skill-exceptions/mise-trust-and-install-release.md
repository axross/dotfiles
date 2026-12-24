---
type: "Policy"
title: "Releasing a worktree's mise trust and the versions a run installed"
description: "Why this repository's runs record a worktree's mise trust and newly installed tool versions as created resources, release a record that no longer verifies, and uninstall on tracked-config evidence, and what reopens that decision."
---

# Releasing a worktree's mise trust and the versions a run installed

**Active for a run that works in a disposable directory of a trusted checkout, as [the procedure](../../../config/dot_agents/docs/mise-disposable-directories.md.tmpl) defines it, and that grants mise trust or runs a bare `mise install` there.** It covers the worktrees that the run records under the source checkout root, and the run-wide list of versions that its installs newly added. It does not cover any other resource, and it is inert until the checkout has a root mise config that the maintainer trusts, because until then no worktree of this repository passes the procedure's trusted-source test. [mise tools](../../installation/mise.md#where-an-agent-may-grant-trust-and-why) records why and where the exception applies.

**Rules departed from.** Loop Engineering's [Release a Finished Change](../../../.agents/skills/loop-engineering/references/phase-progression.md#release-a-finished-change) section and its [Semantic Run State](../../../.agents/skills/loop-engineering/references/run-state-and-reporting.md#semantic-run-state) and [Scoped Operation Grants](../../../.agents/skills/loop-engineering/references/run-state-and-reporting.md#scoped-operation-grants) sections. The quotations below are exact except that a link inside one is shown as its link text. The section on release states:

> Release touches only what the run state records as created by this run, under Semantic Run State, and only while that record still verifies against what is there. It needs no separate operation grant, under the carve-out in Scoped Operation Grants; host permission prompts and tool usage conditions remain boundaries. A **series** is the set of open changes the run state records as building on this change's resources, such as a stacked change on its branch or a follow-up using its install.

Its guidelines state:

> SHOULD release each recorded resource once its own conditions below hold, and MUST NOT release a resource whose conditions do not hold, that the run state does not record as created by this run, whose recorded identity no longer matches what is there, or that a recorded open change in the same series still needs before the last change in that series is observed merged or closed; keep and report a recorded resource the driver cannot reach.

> MUST route a recorded install to the project's device-check practices for its uninstall conditions where present, and keep and report it where they are absent or the target's other holders cannot be determined.

The run-state section defines the resources that a run must free:

> **Created resources** are what the run makes outside the delivered material and must later free under Release a Finished Change: each branch, working copy, process, port forward and install on a shared runtime target, plus the open changes in the same series that still need them. A record names each by an identity release can check against what is there, never by an absolute local path: a branch by name, a working copy by its name relative to the repository, a process by its role, port and the working copy it served, and an install by its target and a build identity. Processes and port forwards end with the session that started them; branches, working copies, installs and series dependencies outlast it.

The release carve-out sits in the last guideline of Scoped Operation Grants:

> Nor is releasing created resources the run state records as this run's, under Release a Finished Change's conditions, which are their own warrant; that carve-out does not reach merge, remote-branch deletion, artifact release or deployment, an unrecorded or unverified resource, or discarding changes.

The quotations are from the project copy at the revision below. The global set holds no copy of Loop Engineering: the [machine agreement](../../../config/dot_agents/AGENTS.md.tmpl) has a session here follow this repository's linked copy instead of the global `goal-driven-development`, never beside it.

**Departure.** A run that works in a disposable directory records the mise trust it granted and the tool versions its installs newly added, as [Record and release mise resources](../../contributing/mise-resource-release.md#release-the-mise-trust-and-versions-a-run-recorded) sets out, and releases them at its Release entry:

- It releases a mise trust record, which is not one of the resource kinds that Created resources lists.
- It releases that record for a worktree that is already gone, by recreating the path as an empty directory and untrusting it, although a gone worktree's record no longer verifies against anything that is there, and the release carve-out does not reach an unverified resource.
- It uninstalls a version on tracked-config evidence, that is, when `mise ls --prunable` lists it and the record names it, where Release would keep an install whose other holders it cannot determine.

**Conflicts.**

- A trust record is not a listed resource kind. Release frees branches, working copies, processes, port forwards and installs on a shared runtime target, and a mise trust record is none of those.
- A gone worktree's record can no longer be checked against the worktree, so Release must keep it, and the carve-out does not extend to an unverified resource.
- mise installs are shared by every project on the machine. Release keeps an install when the target's other holders cannot be determined, and mise's tracked configs show only the holders that mise has loaded.

**Local reason.** The maintainer decided on 2026-12-15 that an agent may trust a disposable directory itself and must clean up after itself, including the tool versions it installed there, because the stop to ask fired in directories that exist only for the work at hand. A trust record outlives the directory: a new directory at the same path inherits it, and `mise trust --untrust` fails for a path that no longer exists. A version that the run installed stays in a store that every project shares. Cleaning up only what Release can verify would leave both behind, so the procedure releases them on the evidence it can get: the recorded entries, a recreated empty path, and the tracked configs that `mise ls --prunable` reflects.

**Boundary.** The departure covers the worktree trust and the versions that this repository's runs record under [Record and release mise resources](../../contributing/mise-resource-release.md), and the cleanup steps that the procedure names: Decide, Untrust, Remove, Uninstall, and Keep and report. It does not cover `mise prune`, which the cleanup never runs, any other mise state, a worktree outside the source checkout root (whose directory entry the run does not write to run state and reports as kept), or the worktree of a child or independent session under `rex.md`, which stays under the ask rule. A release still keeps what does not verify, a version that another recorded worktree still selects, and a worktree that the host owns until it is gone.

**Adoption.** The maintainer decided this on 2026-12-15 and 2026-12-16 in the session that opened [axross/dotfiles#37](https://github.com/axross/dotfiles/issues/37), as the plan's assumptions record. The run-state comments that record the decisions are the [2026-12-15 comment on the maintainer's decisions](https://github.com/axross/dotfiles/issues/37#issuecomment-7750030366), the [2026-12-16 comment on the maintainer's answers](https://github.com/axross/dotfiles/issues/37#issuecomment-7775460933) and the [2026-12-16 comment on the plan's approval](https://github.com/axross/dotfiles/issues/37#issuecomment-7784520620). The maintainer's merge of the pull request that adds this page records the decision in the register. The [plan approved on 2026-12-23](https://github.com/axross/dotfiles/issues/119) added an independent session's worktree to the Boundary, beside a child's. This is a transcription of decisions made in session. The installed Loop Engineering revision when this entry was written is [864b6e6](https://github.com/axross/skills/commit/864b6e64850530246ef8f2338df34abc8a9094bc), as `skills-lock.json` records, and at that revision the sections above read as quoted.

**Upstream.** No upstream issue is filed. The maintainer judged on 2026-12-15 that the gap between Release and a mise trust record is this repository's own decision.

Reassess the decision when any of the following holds:

- An upstream Release covers a trust record, a gone worktree's record or an install on tracked-config evidence.
- The installed text of any quoted section differs from its text at `864b6e6`.
- The maintainer withdraws the decision, or the deployed procedure stops recording a worktree's trust or the versions a run installed.
