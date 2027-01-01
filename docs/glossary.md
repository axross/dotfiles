---
type: "Definition"
title: "Glossary"
description: "Distinguish common project terms and find the page that defines a specialized word."
---

# Glossary

## Configuration terms

**Machine** names one managed computer and fixes its operating system: `axmb` (private Mac), `pbmb` (Parsable work Mac) and `axpc` (private Windows). The init template saves the choice once; a machine and OS that disagree stop evaluation before any write. [Machines and source layout](./profiles.md) · [Check machine selection](./contributing/testing/debugging-configuration.md#check-machine-selection)

**Source state**, **target** and **destination** are three views of one file. The source state is what lives under `config/` with chezmoi attributes in its name, such as `executable_session-start.sh`. The target is the file chezmoi computes from it for the selected machine. The destination is the file that currently exists in the home directory. `diff` compares target with destination. [Compare source, target and destination](./contributing/testing/debugging-configuration.md#compare-source-target-and-destination)

**Managed file** is a target chezmoi deploys for the selected machine, as `chezmoi managed --include files` lists it. The list has 164 entries on `axmb`, 152 on `axpc` and 144 on `pbmb`. No machine has a managed symlink. A path that `config/.chezmoiignore` excludes for a machine is not managed there. [Deployed files](./profiles.md#deployed-files)

**Scratch home** is a temporary destination directory with its own chezmoi config, state and cache, used to render and apply a machine without touching the real home. A render there with a substituted OS is evidence about template output, not native runtime evidence. [Render a machine in a scratch home](./contributing/testing/verification-commands.md#render-a-machine-in-a-scratch-home) · [Windows evidence](./contributing/testing/debugging-configuration.md#windows-evidence)

**Disposable directory** is a directory that exists only for the work at hand and in which the machine agreement lets an agent grant mise trust itself: a linked git worktree of a trusted checkout, a clone of one that the agent made in a temporary area, or a work directory the agent created there. It is neither a **scratch home**, which is a chezmoi destination used to render a machine, nor the verification guide's scratch directory, which holds what a check needs and is removed by its printed path. The agent undoes the trust and the tool versions it installed there when the directory's life ends. [Where an agent may grant trust](./installation/mise.md#where-an-agent-may-grant-trust-and-why) · [Remove a scratch directory](./contributing/testing/verification-commands.md#remove-a-scratch-directory)

**Global skill set** and **project skill set** are the two places agent skills live. The global set is installed by the skills CLI into `~/.agents/skills/`, may contain private content and is recorded only by each machine's generated lockfile under `config/.skill-locks/`. The project set's bodies, links and `skills-lock.json` are committed, and a session reads a project copy by its path. Some skills are in both sets. `work-coordination` belongs to the global set on `axmb`. [Skill sets](./contributing/ai-agents/skill-sets.md) · [Global skill bodies stay out of the repository](./governance/skill-exceptions/global-skill-bodies.md#global-skill-bodies-stay-out-of-the-repository)

## Delivery terms

**Tracking issue** holds a change's canonical plan in its body and its recoverable run state in append-only comments. Completion requires integration, verification and verified application or verified transfer for each affected machine. [Tracking issue completion](./contributing/change-delivery.md#tracking-issue-completion)

**Application issue** collects outstanding applications for one machine. Each entry identifies a source issue and integration commit. A verified transfer lets the source close once its other obligations are complete. [Track deferred application](./contributing/post-merge-application.md#track-deferred-application)

**Delivery grant** (standing delivery grant) is the maintainer's standing authorization for agent runs to create the tracking issue, publish the plan, push the working branch, open the draft pull request, request review and address findings, and after merge, once the maintainer confirms, to apply the change to each affected machine. It also covers the specified application issue operations. It excludes merge, pushes to `main`, force-push and settings or secrets changes. [Authorizing delivery operations](./governance/change-authority.md#authorizing-delivery-operations)

**Loop driver** is the agent that owns a change's progression through the Change Loop and its run state, as opposed to a subagent staffed for one checkpoint. [The Change Loop](./contributing/change-delivery.md#the-change-loop)

**Plan review**, **pre-push review** and **post-push review** are the three review terms. Plan review judges the plan before approval, pre-push review judges the local change before it is pushed, and both return privately to the driver. Post-push review is posted on the draft pull request, by default through the Claude CI review requested with an `@claude review` comment, and gates readiness. [Review terms](./governance/post-push-review.md#review-terms)

**Agent session**, **subagent** and **Rex session** are three different things. An agent session is a separate top-level Claude Code or Codex process with its own conversation, context and permission prompts, which the human talks to directly. A subagent is a worker the host runs inside a session; it has no dialogue of its own with the human and returns its result to that session. See [direct review](./governance/post-push-review.md#direct-review) for publication duties. A Rex session groups tabs (CLI `window`); each tab holds panes (CLI `block`) that can run their own shells. Each new level gets a purpose name, including ordinary shells; operations use IDs, not names. A session that another session starts, in its own worktree and by default a separate named tab of the starter's verified Rex session, is a **child session** when the starter's work needs its result, and reports to it, and an **independent session** otherwise, which reports to nobody and releases its own worktree and branch. Closely related children may share a tab only when comparison helps the human, with at most four total panes including shells. Neither is the starter's subagent, or a review child in Multiagent Orchestration's sense. [Child sessions in Rex](./contributing/ai-agents/child-sessions.md) · [Subagents](./contributing/ai-agents/subagents.md#subagents)

**Run state** is the recoverable record of a run: its phase, routes, review rounds, created resources and, after merge, the per-machine apply result. It is kept as append-only comments on the tracking issue and, for transferred work, the application issue, or dated PR-description entries for issue-less review recovery. [Checkpoint storage](./contributing/ai-agents/run-state-checkpoints.md#storage-and-authorization) · [Write a checkpoint](./contributing/ai-agents/run-state-checkpoints.md#write-a-checkpoint) · [Resume a development run](./contributing/ai-agents/resume-run.md)

**Machine guides** are the procedures deployed under `~/.agents/docs/`, with an optional task index selected for that machine: fourteen procedures on `axmb`, thirteen on `pbmb` and twelve on Windows. They form a separate documentation collection from checkout-only `docs/`. [Documentation placement](./contributing/documentation.md#choose-the-owner)
