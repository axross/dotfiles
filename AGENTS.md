# AGENTS.md

This file defines the working agreement for agents contributing to dotfiles.
[`CLAUDE.md`](./CLAUDE.md) imports it and holds the Claude Code mechanics.

## Project overview

This repository manages macOS and Windows dotfiles with chezmoi. The root
[`.chezmoiroot`](./.chezmoiroot) selects `config/` as its source root.
[README.md](./README.md) introduces setup and day-to-day application;
[the verification guide](./docs/contributing/testing/verification-commands.md)
lists the checks for each changed surface, and
[debugging configuration](./docs/contributing/testing/debugging-configuration.md)
says how to reproduce a configuration problem without touching a real home.
[docs/index.md](./docs/index.md) indexes the project's typed engineering
documentation; see [Routing a Change](#routing-a-change). The repository has
no general test suite, formatter or linter.

This project's fixed agent-comment marker is `<!-- ai-agent -->`. Its default
branch is `main`, which agents never push to
([Delivery Defaults](./.agents/skills/loop-engineering/references/phase-progression.md#delivery-defaults));
choose a working branch under
[Branches and Merging](./docs/governance/change-authority.md#branches-and-merging)
as adopted on the default branch, not an unmerged amendment. Merging is left to
the maintainer, `@axross`.

[GitHub Operation](./.agents/skills/github-operation/references/identity-and-targets.md#attribute-comments-without-inventing-a-bot)
owns how an agent comment is marked and recognized.

## Routing a Change

[docs/index.md](./docs/index.md) says which document holds what; this table
names the specific document for a kind of change this project already
distinguishes, so a session does not have to open the index for one of these.

| Kind of change | Document |
| -------------- | -------- |
| A machine, its deployed files or a template | [Configuration safeguards](./docs/contributing/configuration-safety.md) and [Machines and source layout](./docs/profiles.md) |
| Verifying a change | [Verification commands](./docs/contributing/testing/verification-commands.md); for a rendered-file problem, [Debugging configuration](./docs/contributing/testing/debugging-configuration.md) |
| Project changes or tracking issue management, including integration reports | MUST read [Change delivery](./docs/contributing/change-delivery.md) for delivery, affected-machine selection and tracking completion. |
| Applying an integrated change | MUST read [Post-merge application](./docs/contributing/post-merge-application.md) only when integration affects a machine; it owns the apply confirmation, application on each affected machine, handoff and machine status. Pre-PR and checkout-only integration skip application. |
| Disposable-directory mise resource recording during development or cleanup at Release entry | MUST follow [Record and release mise resources](./docs/contributing/mise-resource-release.md) regardless of affected machines. |
| Checkpoints at phase transitions, before review requests, after review results and before stops or handoffs | MUST follow [Write a checkpoint](./docs/contributing/ai-agents/run-state-checkpoints.md#write-a-checkpoint). |
| Before resuming or expanding a run | MUST follow [state recovery](./docs/contributing/ai-agents/resume-run.md#retrieve-state-on-resume) before assignments or implementation. |
| Approval, delivery authorization, branches or merging | [Change authority](./docs/governance/change-authority.md) |
| Assessing a departure from an installed skill | [Active skill exceptions](./docs/governance/skill-exceptions/index.md) |
| Installing, refreshing or diagnosing a skill in either set | [Install and manage skills](./docs/contributing/ai-agents/install-skills.md) |
| Session startup, hooks or settings | [Agent sessions](./docs/contributing/ai-agents/sessions.md) |
| Assigning or changing a subagent | [Project subagents](./docs/contributing/ai-agents/subagents.md) and actual host invocation |
| Which post-push review counts for a pull request | [Post-push review](./docs/governance/post-push-review.md) |
| The Claude CI review workflow, its lockfile, or its secrets and variables | [Claude review adapter](./docs/operations/ci/claude-review-adapter.md). The workflow names no value of this repository. |
| Adding, renaming, or correcting a document under `docs/` | [Documentation](./docs/contributing/documentation.md) |
| The machine agreement's child-session, task-model and ongoing-coordination rules, `~/.agents/docs/rex.md`, `~/.agents/docs/rex-coordination.md`, `~/.agents/docs/child-session-models.md` or `~/.agents/docs/task-models.md` | [Child sessions in Rex](./docs/contributing/ai-agents/child-sessions.md) |
| The machine agreement's mise trust rules, or `~/.agents/docs/mise-disposable-directories.md` | [mise tools](./docs/installation/mise.md) |
| The machine agreement's issue metadata rules, or `~/.agents/docs/github-issues.md` | [Issue metadata](./docs/contributing/ai-agents/issue-metadata.md) |

## Response Approach

For each requested change, the first progress update MUST precede the first
implementation edit. Its content is as
[Loop Engineering's Intake and Defaults](./.agents/skills/loop-engineering/references/phase-progression.md#intake-and-defaults)
defines it.

Load capabilities by task instead of applying every change gate to read-only
work:

- MUST load [Professional Behavior](./.agents/skills/professional-behavior/SKILL.md)
  first in every session, including read-only questions and investigations.
- MUST load [Software Development](./.agents/skills/software-development/SKILL.md)
  when a task touches the project.
- For code, configuration or document changes, MUST load both
  [Loop Engineering](./.agents/skills/loop-engineering/SKILL.md) and
  [Multiagent Orchestration](./.agents/skills/multiagent-orchestration/SKILL.md)
  before planning, assigning or making changes, including for a small edit.
  Follow Loop's change gates and Orchestration's assignments at those
  checkpoints. Standalone read-only work follows host read routing outside the
  change loop.
- MUST read the project copy of each skill by the path this file links. Four
  skills are installed both globally and here, and Claude Code runs the personal
  copy of a same-named skill over the project copy, as
  [Skill sets](./docs/contributing/ai-agents/skill-sets.md) records; the
  project copy is the one this project's guidance was written against.
- MUST follow the applicable [task-table routes](#routing-a-change) for changes,
  tracking, resource recording and release, checkpoint writing and recovery.
- MUST read [README.md](./README.md) and the relevant command guide it links
  before running project commands. Software Development owns the procedure when
  a command is undocumented.
- MUST read [docs/index.md](./docs/index.md) when a task depends on project
  terminology, behavior, conventions, or past decisions, then follow only the
  relevant routes.

This file is the maintainer's standing request that every change run delegate to
the configured subagents, as
[Delegate to the configured subagents](./docs/contributing/ai-agents/subagents.md#delegate-to-the-configured-subagents)
sets out. A standing request satisfies an explicit-request condition only where
the actual host or tool accepts it; where no such condition applies, the
standing request suffices;
[Multiagent Orchestration's delegation matrix](./.agents/skills/multiagent-orchestration/references/subagent-delegation.md#delegation-matrix)
grants no authorization.

This file is also the maintainer's standing request that every change run
deliver through its required verification and the post-push review selected by
the [post-push review policy](./docs/governance/post-push-review.md), then reach
ready or a reported stop naming an unmet gate, without a further prompt. That
applies to every run by default. Where a host asks the plan-gate delivery
question, the answer qualifies the request, as
[Claude Code confirmation](./docs/contributing/ai-agents/claude-code.md#confirming-delivery-at-the-plan-gate) states.
Where a host still requires a per-session confirmation, the run obtains it at the plan gate, or
when a new session resumes the run, and never by stopping after push.

## Host and delivery routing

Choose guidance from the actual session and changed surface:

- **Claude Code:** before change actions, follow [Claude Code change gates](./docs/contributing/ai-agents/claude-code.md),
  including plan-gate confirmation. [Agent sessions](./docs/contributing/ai-agents/sessions.md) owns startup, hooks and
  settings; [Project subagents](./docs/contributing/ai-agents/subagents.md) owns role definitions.
- **Codex:** [Host delivery and reviewer selection](./docs/contributing/ai-agents/host-delivery.md)
  covers Codex subagents and waiting. MUST read its
  [required interactive question exception](./docs/contributing/ai-agents/host-delivery.md#required-interactive-questions-in-codex)
  before waiting for a human reply in Codex.
- **GitHub:** load [GitHub Operation](./.agents/skills/github-operation/SKILL.md)
  for reads and writes. [Change delivery](./docs/contributing/change-delivery.md)
  owns the delivery sequence. [Change authority](./docs/governance/change-authority.md)
  governs branches and merging; [post-push review](./docs/governance/post-push-review.md)
  selects the review route.

For direct review, MUST follow [Direct review authority](./docs/governance/change-authority.md#direct-review-authority)
and [Direct review](./docs/governance/post-push-review.md#direct-review) for the assigned purpose,
including the applicable round limit and [reporting rules](./REVIEW.md#claude-code-review-subagent-arrangement).
For a change to either reviewer definition, MUST follow [Branches and Merging](./docs/governance/change-authority.md#branches-and-merging).

## Code Review Rules

For review, MUST read and apply [REVIEW.md](./REVIEW.md) as this repository's full
review-only policy, and load [Code Review](./.agents/skills/code-review/SKILL.md)
for the review methodology. [Loop Engineering](./.agents/skills/loop-engineering/SKILL.md)
defines plan review, pre-push review, and post-push review. The
[post-push review policy](./docs/governance/post-push-review.md) binds the
[review terms](./docs/governance/post-push-review.md#review-terms) to this
project and selects
[the post-push review route](./docs/governance/post-push-review.md#the-post-push-review).

Changes to the review or CI infrastructure, secret handling, the skill sets,
machine selection and ignore templates, the managed Claude hooks, settings,
mods (tui-panes, agent-usage and rex-sessions) or monthly budget script, the
rex-sessions server, and the managed Codex hooks SHOULD also receive a human
reviewer, in addition to the post-push review, not a lighter path. The mods, the
budget script, the rex-sessions server and the Codex hooks are listed because
they run commands on the host.

## Skill maintenance

Before skill changes, loading diagnostics or acting on an installed skill defect,
read [Configuration safeguards](./docs/contributing/configuration-safety.md#the-agent-skill-set), load
[Agent Skill Management](./.agents/skills/agent-skill-management/SKILL.md) and
follow [Install and manage skills](./docs/contributing/ai-agents/install-skills.md).
For a suspected installed skill defect, follow
[Deviations and Gaps](./docs/contributing/ai-agents/skill-conventions.md#deviations-and-gaps) before acting.
For content and metadata changes, also load
[Agent Skill Authoring](./.agents/skills/agent-skill-authoring/SKILL.md). Source,
installed copies, symlinks, and active loading have distinct evidence; their
layout belongs to [Agent Skills](./docs/contributing/ai-agents/skill-conventions.md).

## Repository map

The [source map](./docs/contributing/configuration-safety.md#repository-map) locates configuration and
repository-owned files.

## Machines and deployed configuration

Before configuration work, read [Configuration
safeguards](./docs/contributing/configuration-safety.md#machines-and-deployed-configuration);
[profiles](./docs/profiles.md) owns machine inventory and selection. Never apply to the real home while developing:
use a scratch home; only [post-merge
application](./docs/contributing/post-merge-application.md#apply-a-merged-change-to-each-machine) governs real-home
application, which waits for the maintainer's confirmation of a commit and machines.

## The agent skill set

[Configuration safeguards](./docs/contributing/configuration-safety.md#the-agent-skill-set) owns the two sets'
obligations, including keeping global skill bodies and links out of this public
repository, preserving unmanaged installations and recording CLI-generated lockfiles.

## Subagents

Before delegation, read [Project subagents](./docs/contributing/ai-agents/subagents.md) for role boundaries,
complete briefs, result reporting and host differences.

### Differences between the two definitions

The [adopted revision](./docs/contributing/ai-agents/subagents.md#differences-between-the-two-definitions)
owns the byte-identical rule, six hashes, paired-update decision and host differences. All six definitions
remain protected. For reference copies, follow [Copy the reviewer pair](./docs/contributing/ai-agents/subagents.md#copy-the-reviewer-pair).

## Environment gotchas

For every mise command that acts on a scratch directory, pass `-C <dir>` rather than changing into it; run the trust
check with the same `-C`. A shell `cd` can make mise activation load a config before its trust is checked.
Before mise work, follow the machine agreement's [tool rules](./config/dot_agents/AGENTS.md.tmpl), deployed at
`~/.agents/AGENTS.md`.
Follow the machine agreement's [Disposable-directory read triggers](./config/dot_agents/AGENTS.md.tmpl#disposable-directory-read-triggers)
for the prerequisites that govern disposable-directory work. They route to `~/.agents/docs/mise-disposable-directories.md`,
whose checkout source is [Disposable directories](./config/dot_agents/docs/mise-disposable-directories.md.tmpl).
[Configuration safeguards](./docs/contributing/configuration-safety.md#environment-gotchas) owns PATH, signing,
generated Git outputs and real-home safeguards.
