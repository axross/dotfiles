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
a local regression check for the review workflow and no general test suite,
formatter or linter.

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
| A machine, its deployed files or a template | [Machines and source layout](./docs/profiles.md) |
| Verifying a change, or debugging a rendered file | [Verification commands](./docs/contributing/testing/verification-commands.md) and [Debugging configuration](./docs/contributing/testing/debugging-configuration.md) |
| Delivering a change, a tracking issue, an integration report or the post-merge apply | [Change delivery](./docs/contributing/change-delivery.md) |
| Approval, delivery authorization, branches or merging | [Change authority](./docs/governance/change-authority.md) |
| Assessing a departure from an installed skill | [Active skill exceptions](./docs/governance/skill-exceptions/index.md) |
| Installing, refreshing or diagnosing a skill in either set | [Install and manage skills](./docs/contributing/ai-agents/install-skills.md) |
| How an agent session starts, its hooks, its settings or its subagents | [Agent sessions](./docs/contributing/ai-agents/sessions.md) |
| Which post-push review counts for a pull request | [Post-push review](./docs/governance/post-push-review.md) |
| The Claude CI review workflow or its secret | [Claude review adapter](./docs/operations/ci/claude-review-adapter.md) |
| Adding, renaming, or correcting a document under `docs/` | [Documentation](./docs/contributing/documentation.md) |
| The machine agreement's child-session rules, or `~/.agents/docs/rex.md` | [Child sessions in Rex](./docs/contributing/ai-agents/child-sessions.md) |
| The machine agreement's mise trust rules, or `~/.agents/docs/mise-disposable-directories.md` | [mise tools](./docs/installation/mise.md) |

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
- MUST read the project copy of each skill by the path this file links. Nine
  skills are installed both globally and here, and Claude Code runs the personal
  copy of a same-named skill over the project copy, as
  [Skill sets](./docs/contributing/ai-agents/skill-sets.md) records; the
  project copy is the one this project's guidance was written against.
- MUST read [Change delivery](./docs/contributing/change-delivery.md) for
  project changes or tracking issue management, including integration reports
  and the post-merge apply.
- MUST read [README.md](./README.md) and the relevant command guide it links
  before running project commands. Software Development owns the procedure when
  a command is undocumented.
- MUST read [docs/index.md](./docs/index.md) when a task depends on project
  terminology, behavior, conventions, or past decisions, then follow only the
  relevant routes.

This file is the maintainer's standing request that every change run delegate to
the configured subagents, as
[Delegate to the configured subagents](./docs/contributing/ai-agents/sessions.md#delegate-to-the-configured-subagents)
sets out, within the host-acceptance rule in
[CLAUDE.md](./CLAUDE.md#project-specific-mechanics);
[Multiagent Orchestration's delegation matrix](./.agents/skills/multiagent-orchestration/references/subagent-delegation.md#delegation-matrix)
grants no authorization.

This file is also the maintainer's standing request that every change run
deliver through its required verification and the post-push review selected by
the [post-push review policy](./docs/governance/post-push-review.md), then reach
ready or a reported stop naming an unmet gate, without a further prompt. That
applies to every run by default. Where a host asks the plan-gate delivery
question, the answer qualifies the request, as
[CLAUDE.md](./CLAUDE.md#confirming-delivery-at-the-plan-gate) states.
[Change delivery](./docs/contributing/change-delivery.md) owns the delivery
sequence, the handoff boundary and the post-merge apply. Where a host still
requires a per-session confirmation, the run obtains it at the plan gate, or
when a new session resumes the run, and never by stopping after push;
[CLAUDE.md](./CLAUDE.md#confirming-delivery-at-the-plan-gate) describes the
Claude Code confirmation.

## Host and delivery routing

Choose guidance from the actual session and changed surface:

- **Claude Code:** [CLAUDE.md](./CLAUDE.md) is the entry file for how this host
  meets the project's gates, including the plan-gate delivery confirmation.
  Consult [Agent sessions](./docs/contributing/ai-agents/sessions.md) for
  startup, hooks, settings and the subagent definitions.
- **Codex:** [Host delivery and reviewer selection](./docs/contributing/ai-agents/host-delivery.md)
  covers Codex subagents and waiting. MUST read its
  [required interactive question exception](./docs/contributing/ai-agents/host-delivery.md#required-interactive-questions-in-codex)
  before waiting for a human reply in Codex.
- **GitHub:** load [GitHub Operation](./.agents/skills/github-operation/SKILL.md)
  for reads and writes. [Change delivery](./docs/contributing/change-delivery.md)
  owns the delivery sequence. [Change authority](./docs/governance/change-authority.md)
  governs branches and merging; [post-push review](./docs/governance/post-push-review.md)
  selects the review route.

## Code Review Rules

MUST read and apply [REVIEW.md](./REVIEW.md) as this repository's full
review-only policy, and load [Code Review](./.agents/skills/code-review/SKILL.md)
for the review methodology. [Loop Engineering](./.agents/skills/loop-engineering/SKILL.md)
defines plan review, pre-push review, and post-push review. The
[post-push review policy](./docs/governance/post-push-review.md) binds the
[review terms](./docs/governance/post-push-review.md#review-terms) to this
project and selects
[the post-push review route](./docs/governance/post-push-review.md#the-post-push-review).

Changes to the review or CI infrastructure, secret handling, the skill sets,
machine selection and ignore templates, and the managed Claude hooks, status
line or settings SHOULD also receive a human reviewer, in addition to the
post-push review, not a lighter path.

## Skill maintenance

For skill changes or loading diagnostics, load
[Agent Skill Management](./.agents/skills/agent-skill-management/SKILL.md) and
follow [Install and manage skills](./docs/contributing/ai-agents/install-skills.md).
For content and metadata changes, also load
[Agent Skill Authoring](./.agents/skills/agent-skill-authoring/SKILL.md). Source,
installed copies, symlinks, and active loading have distinct evidence; their
layout belongs to [Agent Skills](./docs/contributing/ai-agents/skill-conventions.md).

## Repository map

| Path | Owns |
|---|---|
| `.chezmoiroot` | The `config/` source-root choice |
| `config/.chezmoi.toml.tmpl`, `config/.chezmoiignore` | Initial machine selection, stored data and OS/machine validation |
| `config/` | Home-relative chezmoi source files, attributes and templates |
| `config/.chezmoidata/machines.json`, `config/.chezmoitemplates/check-machine` | Static machine registry and shared validation template |
| `config/.skill-locks/` | Each machine's CLI-generated global lockfile, included as literal bytes |
| `config/dot_agents/AGENTS.md.tmpl`, `config/dot_agents/docs/` | The machine agreement template also rendered for Codex, and the machine documents it links, such as `~/.agents/docs/rex.md` and `~/.agents/docs/mise-disposable-directories.md` |
| `config/dot_claude/` | Installed Claude settings, hook, status line and host mechanics |
| `config/dot_codex/modify_private_config.toml`, `config/.chezmoitemplates/codex-config` | Codex preferences and machine-specific handling of local state |
| `config/dot_config/mise/config.toml.tmpl` | Shared mise tools, private-Mac agent-device with bound Node, and Windows additions, deployed as mise's global config |
| `config/.powershell/` | The PowerShell profile body that the two Windows profile templates include |
| `docs/` | Checkout-only living documentation in OKF format |
| `REVIEW.md`, `.github/` | Review policy, pull request template and the Claude CI review workflow |
| `.claude/agents/`, `.codex/agents/` | Project subagents for both hosts |
| `.claude/settings.json`, `.claude/hooks/` | The committed Claude Code project settings and its hook |
| `skills-lock.json`, `.agents/skills/`, `.claude/skills/` | The committed project skill set |

## Machines and deployed configuration

`axmb` is the private Mac, `pbmb` the Parsable work Mac and `axpc` the private
Windows machine. A machine has one OS. [`docs/profiles.md`](./docs/profiles.md)
owns the deployment inventory, selection and layout.

**Guidelines:**

- MUST keep new home configuration inside `config/` using chezmoi source names and attributes. Repository-only files stay outside that source root.
- MUST validate machine and OS combinations at initialization and regular source evaluation. Check each supported machine when changing shared templates.
- MUST inspect `chezmoi managed` and `diff` before applying configuration, in a scratch home while developing and in the real home only as [Apply a merged change to each machine](./docs/contributing/change-delivery.md#apply-a-merged-change-to-each-machine) sets out.
- MUST keep global skills and CLI-owned per-skill links outside the managed source. Preserve unmanaged directory children and Claude's `synced/` directory.
- MUST preserve executable attributes and private directory attributes when moving sources. Verify resulting destination modes on POSIX and native ACL requirements on Windows.
- MUST keep individual-machine Git identity and signing choices tied to the selected machine. Check generated personal-machine agreement text and its skill references for work-only names and instructions.
- MUST keep host-neutral rules in the common machine agreement and Claude-specific mechanics in the machine `CLAUDE.md`. Machine agreements defer each repository's workflow to that repository.
- MUST write machine agreement skill links as home-relative paths. The machine `CLAUDE.md` starts with `@~/.agents/AGENTS.md` only on its first line. Other mentions of import paths belong inside backticks.
- MUST treat home files as generated targets. Bring intended local changes back into their owning sources before a later apply, following [editing configuration](./docs/installation/install-command.md#edit-configuration).
- MUST run package and skill commands explicitly. Configuration application must complete without package installation or automatic trust operations.

## The agent skill set

The global set is installed through the skills CLI in `~/.agents/skills/`.
Its bodies can contain private content and stay outside this public repository;
only the CLI-generated machine lockfiles are tracked under
`config/.skill-locks/`. The project set's bodies, links and `skills-lock.json`
are committed. [Skill sets](./docs/contributing/ai-agents/skill-sets.md) owns
both sets.

**Guidelines:**

- MUST consult `agent-skill-management` before changing a skill installation or routing a defect in an installed skill.
- MUST pass `--agent claude-code universal` on every add, and repeat `--skill` for multiple names.
- MUST fix a distributable skill in its upstream and reinstall. An installed copy is overwritten by a later install.
- MUST NOT commit global skill content; [the register entry](./docs/governance/skill-exceptions/global-skill-bodies.md) records this departure.
- MAY install a skill in both sets. The project set follows the maintainer's other project's set without its application-specific skills, so it overlaps the global set; read the project copy by path as [Response Approach](#response-approach) requires.
- MUST record the current machine's CLI-written global lockfile as a whole generated file after a global add, update or remove, and deliver it in the run's pull request. Preserve competing changes before selecting output. A lockfile generated by another machine's own CLI may be collected whole from that machine through a remote session and recorded in the run's pull request, never regenerated or edited here; this grants no authority to run anything on another machine, which still needs the maintainer's explicit request and a scoped grant.
- MUST deliver project bodies, links and `skills-lock.json` together in one change.
- MUST NOT place project-specific rules in a global skill.

## Subagents

Three project subagents are defined twice: `.claude/agents/<name>.md` for Claude Code and `.codex/agents/<name>.toml` for Codex. The two definitions of an agent are not identical; [the differences](#differences-between-the-two-definitions) and the rule that keeps each file unchanged are below. [Agent sessions](./docs/contributing/ai-agents/sessions.md#subagents) owns their use.

| Agent          | Use it to                                                                                                   | Boundary                                                        |
| -------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `investigator` | Pull one conclusion from a large payload: a sweep across many files, `git log` history, a long CLI output. | No editing or delegation; returns a conclusion and a locator, not the material. |
| `implementer`  | Carry out an implementation whose plan and decisions are already settled, in its own context.               | Edits, runs checks and commits locally; never pushes or publishes. |
| `reviewer`     | Judge a plan or a change independently of whoever wrote it.                                                 | No editing or delegation; posts only when assigned as a round's post-push review (Claude Code definition; the Codex reviewer posts nothing). |

**Guidelines:**

- MUST give `implementer` a complete brief: the settled decisions, the files to read first, the checks under [Verification commands](./docs/contributing/testing/verification-commands.md) to run, and what to report back. A decision the brief leaves open comes back to the caller.
- MUST give `reviewer` the material and the governing rules (this file, REVIEW.md, the owning page in `docs/`, and the project skills that apply), not your own conclusion.
- MUST NOT rely on the host to stop a read-only agent from writing. A host may leave the shell available, and a Codex subagent inherits its parent's sandbox whatever its `sandbox_mode` says, so the boundary rests on the agent's instructions.
- MUST relay what a subagent reports, including failed or skipped checks, rather than presenting its result as your own verification.
- MUST keep each definition as [the adopted revision](#differences-between-the-two-definitions) records, unless the maintainer decides otherwise.

### Differences between the two definitions

Verified by diffing each of the three pairs in full on 2026-12-11, front matter and instruction text. The six files were adopted from the maintainer's other project, and the maintainer decided on 2026-12-11 that each stays byte-identical to the file adopted from there. The differences below are therefore inherited, not chosen here.

**Guidelines:**

- MUST keep each of the six files byte-identical to the adopted revision, the form it had when the maintainer adopted it on 2026-12-11, unless the maintainer decides otherwise. This is the one statement of the rule; other pages link here. A change to one file needs that decision and then goes into both files of its pair.
- MUST keep this list and the hashes below current whenever the maintainer decides to change a file.

The adopted revision, as the SHA-256 of each file. `shasum -a 256 .claude/agents/*.md .codex/agents/*.toml` run from the checkout root must print exactly these values:

```text
a7c3ebc762483f0f10a26e35774e6ddc22f189df0b2c198bc77f22c5c24af062  .claude/agents/implementer.md
69ce67bc958aaa4cfe593b79920b42179c60e33aa39c1121452abac789ad880e  .claude/agents/investigator.md
76aebd080c9ab9e95337f5bd2f2406f5fa39d2d7a338b938dbc89f6dc112ebb1  .claude/agents/reviewer.md
356e60077b128fb9cc8745d1f3ee215eb5e4d240d6354196f02d6f5d3c855493  .codex/agents/implementer.toml
68c92a6fe11e21a47de624507b1365a4e2dc0008151c46d8d220f816d8dcddff  .codex/agents/investigator.toml
04128e9077ea6bab466150e3ca4c840084ead8967bceb5f7a375e6c9ed8b6ac0  .codex/agents/reviewer.toml
```

Host syntax differs in every pair's front matter. The Claude Code files give `model: sonnet` and an `effort`. The Codex files give `model_reasoning_effort` and, except for the `reviewer`, `model = "gpt-6.1-sol"`. The Codex `reviewer` names no model and so inherits the parent's.

- **`implementer`.** The descriptions and the instruction text are the same in both. Only the host syntax of the front matter differs.
- **`investigator`.** The descriptions are the same.
  - Host-enforced difference, not syntax: the Claude Code front matter sets `disallowedTools: Edit, Write, NotebookEdit, Agent`, which removes those tools from the agent. The Codex file sets `sandbox_mode = "read-only"`, which is a request that the client may not enforce.
  - The Claude Code file closes with a paragraph that says it has no tools to edit or create files or to spawn another agent, that the shell remains, and so that mutation is enforced against the editing tools rather than the shell. That paragraph does not name `disallowedTools`; the front matter does. The Claude Code file does not carry the sentence that the Codex file ends with: "Return your answer to whoever asked; do not commit, push, post, or publish anything."
  - The Codex file closes with a host-enforcement paragraph instead: do not edit or create files or spawn or delegate to another agent, use the shell and network only for reading, honor the boundaries even when write-capable tools remain, treat the read-only sandbox as no proof of enforcement, and request no broader permission.
- **`reviewer`.**
  - Host-enforced difference, not syntax: the Claude Code front matter sets `disallowedTools: Edit, Write, NotebookEdit, Agent`, and the Codex file sets `sandbox_mode = "read-only"`, with the same enforcement difference as the `investigator`.
  - The Claude Code description says the reviewer returns its report to whoever asked and posts nothing "except when its assignment names it as a round's post-push review of a pull request". The Codex description has no such sentence and says instead that the reviewer is not a stand-in for review by a party outside this session.
  - The first five instruction paragraphs are the same. The Claude Code file closes with three paragraphs and the Codex file with one that replaces all three.
  - The Codex file lacks the Claude Code file's prohibition wording on approving and requesting changes, its "Start and message no other actor" paragraph (no starting or messaging of sessions, agents or MCP session tools, and no `SendMessage`) and its post-push posting exception. It tells the Codex reviewer never to post, and it adds the host-enforcement wording that the Codex `investigator` also carries.

## Environment gotchas

- mise's global config applies everywhere, and a project config can override it. For a `mise` command that acts on a scratch directory, pass `-C <dir>` instead of changing into it, because a `cd` in a shell with mise activation makes the hook load that directory's config, which may need trust; run the trust check with the same `-C`. The machine agreement's [Installing Tools](./config/dot_agents/AGENTS.md.tmpl) section says how to get a tool that is missing.
- Claude's fixed PATH snapshots can omit mise tools. The managed session-start hook prepares Bash. Interactive PowerShell gets mise and Starship from the managed profiles, while an agent's `-NoProfile` PowerShell inherits `PATH` from its launcher.
- Git commits and tags use the machine's signing configuration. Report signing failure instead of disabling it.
- `git config --global` updates a home output. Review and adopt that change before applying again. On Windows, use `git config --file "$HOME/.gitconfig.local"` for owner-managed machine values.
- Never run `chezmoi apply` against the real home while developing; use a scratch home as [Debugging configuration](./docs/contributing/testing/debugging-configuration.md#reproduce-in-a-scratch-home) sets out.
