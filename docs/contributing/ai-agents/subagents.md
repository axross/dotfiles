---
type: "Architecture"
title: "Project subagents"
description: "Choose the configured roles, brief them, preserve host boundaries and verify their adopted definitions."
---

# Project subagents

Read before assigning a project subagent or changing a definition. Host invocation and grants govern availability.

## Subagents

Each role has a Claude Code definition in `.claude/agents/<name>.md` and a Codex definition in
`.codex/agents/<name>.toml`. These repository files are not skills, are absent from `skills-lock.json`, and are not
deployed by chezmoi. A child session is separate from a subagent; [Rex child sessions](./child-sessions.md) governs it.

Choose the role for the assignment and retain its boundary:

| Role | Assignment and boundary | Claude model / effort |
| --- | --- | --- |
| `investigator` | Read a large payload for one conclusion and precise locator; no editing or delegation. Return unresolved decisions, not the payload. | `sonnet` / `high` |
| `implementer` | Implement settled decisions, verify, self-review and commit locally; no push, publication or plan changes. | `sonnet` / `high` |
| `reviewer` | Independently judge a plan or change; no editing or delegation. Return privately except for an authorized direct post-push assignment under the adopted policy. | `sonnet` / `xhigh` |

Prepare and accept role contributions under these requirements:

- MUST give the implementer settled decisions, first reads, [verification checks](../testing/verification-commands.md)
  and required report. Missing decisions return to the caller.
- MUST give the reviewer the material and governing AGENTS.md, REVIEW.md, owning docs and applicable project skills, not
  the author's conclusion.
- MUST relay reported results, including failed or skipped checks, without presenting them as the caller's verification.
- MUST NOT rely on a host to prevent reader writes: shell access remains; Codex can inherit the parent's sandbox despite
  its requested override.
- MUST preserve each definition under the adopted rule below unless the maintainer decides otherwise.

### Differences between the two definitions

The maintainer adopted six files from another project on 2026-12-11. The comparison below covers each pair's front
matter and instructions, including the [model choices approved on 2026-12-28](https://github.com/axross/dotfiles/issues/211#issuecomment-8139342829).

**Guidelines:**

- MUST keep each of the six files byte-identical to the revision listed below. A change requires a maintainer
  decision and an update to both files of the pair.
- MUST keep this list and the hashes below current whenever the maintainer decides to change a file.

For [#211](https://github.com/axross/dotfiles/issues/211) only, the maintainer exempted the three Codex model
settings from the 2026-12-11 byte-identical rule and paired update requirement. All three Claude Code files retain their
original hashes. This decision sets a new baseline for the six files. Future changes require a fresh decision.

For [#217](https://github.com/axross/dotfiles/issues/217), the maintainer approved
changing both reviewer definitions together under plan
`9b69f60450247d3ba20966ca741213b2b10aa21ea003c2ea36e0a82b9e09056e`.
The main agent checks the reviewer's own submission on GitHub using its URL
and reviewed commit. This verification keeps the evidence with the PR. The decision covers
the pair only. [Change authority](../../governance/change-authority.md#direct-review-authority)
governs use. The default branch remains the comparison source until integration.

The two reviewer hashes below identify the [accepted pair](#copy-the-reviewer-pair).
Run `shasum -a 256 -b .claude/agents/*.md .codex/agents/*.toml` from the
checkout root in a POSIX shell (Git Bash on Windows). Expect these values:

```text
a7c3ebc762483f0f10a26e35774e6ddc22f189df0b2c198bc77f22c5c24af062 *.claude/agents/implementer.md
69ce67bc958aaa4cfe593b79920b42179c60e33aa39c1121452abac789ad880e *.claude/agents/investigator.md
b3b98fbc6454a69d0377afac0a7b89c4563c02853d5b5471e14e410691983774 *.claude/agents/reviewer.md
e4832bb720ee18ffdf125a660e223efde5d7d8eceb3b9d1e451aa631389ac10d *.codex/agents/implementer.toml
f946a754bb27858db603ffefbde2c9881cbe48fe906851fdbb3627dd922dfc02 *.codex/agents/investigator.toml
e7773c0b138ab4f58d2f705c50c12749bd39fc2b7e126bc5110950a8e0d03311 *.codex/agents/reviewer.toml
```

`.gitattributes` checks these six files out with LF on every machine, so that `core.autocrlf` cannot change their bytes.
`-b` hashes the bytes as they are and puts `*` before each path on every platform; without it, the mode and that mark
depend on the platform. The LF checkout and output format were observed with Git 2.56.1 on both Windows
(`axpc`, `shasum` 6.04, 2026-12-23) and macOS (`axmb`, `shasum` 6.02, 2026-12-28).
A checkout made before the attribute existed may need a
[one-time refresh](#refresh-a-checkout-that-still-has-crlf-definitions).

Each pair uses host-specific syntax and model IDs. Claude Code selects `sonnet` with `effort`. Codex selects
`gpt-6.2-sol` with `model_reasoning_effort` for every role. Both hosts use `high` for investigation and implementation
and `xhigh` for review.

The definitions listed above differ as follows:

- **`implementer`.** The descriptions and instructions match. The front matter differs as described above.
- **`investigator`.** The descriptions are the same.
  - Host-enforced difference, not syntax: the Claude Code front matter sets `disallowedTools: Edit, Write, NotebookEdit,
    Agent`, which removes those tools from the agent. The Codex file sets `sandbox_mode = "read-only"`, which is a
    request that the client may not enforce.
  - The Claude Code file closes with a paragraph that says it has no tools to edit or create files or to spawn another
    agent, that the shell remains, and so that mutation is enforced against the editing tools rather than the shell.
    That paragraph does not name `disallowedTools`; the front matter does. The Claude Code file does not carry the
    sentence that the Codex file ends with: "Return your answer to whoever asked; do not commit, push, post, or publish
    anything."
  - The Codex file closes with a host-enforcement paragraph instead: do not edit or create files or spawn or delegate to
    another agent, use the shell and network only for reading, honor the boundaries even when write-capable tools
    remain, treat the read-only sandbox as no proof of enforcement, and request no broader permission.
- **`reviewer`.**
  - Host-enforced difference, not syntax: the Claude Code front matter sets `disallowedTools: Edit, Write, NotebookEdit,
    Agent`, and the Codex file sets `sandbox_mode = "read-only"`, with the same enforcement difference as the
    `investigator`.
  - The descriptions match. Apart from the front matter, model IDs and the
    Codex `developer_instructions` wrapper, one instruction differs.
    Claude Code requires a separate worktree for post-push review and permits
    fetching and checking out the assigned commit there only. Codex requires
    immutable PR material without checkout writes and warns that the requested
    sandbox proves no enforcement. Both share the same publication limits.

### Copy the reviewer pair

Dotfiles alone maintains the pair. The [maintainer accepted](https://github.com/axross/dotfiles/issues/217#issuecomment-8241822673)
[`7351e904e184642f1ad6b34bc327882f71705d62`](https://github.com/axross/dotfiles/commit/7351e904e184642f1ad6b34bc327882f71705d62)
as the shared copy source for both reviewers across all seven repositories.
Verify both files against the [SHA-256 list above](#differences-between-the-two-definitions).

Show these three items before requesting fresh acceptance of a replacement:

- The candidate commit
- Both SHA-256 values
- The verification limits

After review and explicit maintainer acceptance, update the immutable dotfiles
commit and both hashes here.

Use the accepted commit for both `.claude/agents/reviewer.md` and
`.codex/agents/reviewer.toml`. Each adopting repository MUST obtain its own
approvals and copy both files verbatim. Follow the
[reference checks](../testing/verification-commands.md#verify-the-reviewer-pair)
at every PR head and on every default branch.

Local paths, existing review criteria, unrelated checks and administrative
records may vary. Escalate conflicts to the migration lead before diverging.
Correct the pair only in dotfiles and repeat the comparisons everywhere.

### Refresh a checkout that still has CRLF definitions

A checkout made before the attribute existed can keep CRLF: Git does not rewrite an unchanged file, and `git status`
reports nothing. Where `git ls-files --eol .claude/agents .codex/agents` shows `w/crlf`, in a linked worktree too,
update that checkout to a revision that has the attribute and run this from its root:

```bash
changes=$(git status --porcelain --untracked-files=no -- .claude/agents .codex/agents) &&
  test -z "$changes" &&
  git ls-files -z -- .claude/agents .codex/agents | xargs -0 rm -- &&
  git checkout -- .claude/agents .codex/agents
```

The block removes nothing when `git status` fails or a tracked definition has an uncommitted change. That second refusal prints
nothing, so run the [hash command](#differences-between-the-two-definitions) afterwards. If `rm` or `git checkout` fails,
for example on a file another program holds open or on a leftover `index.lock`, definitions can stay deleted. Recover as
follows:

1. Clear the cause.
2. Run `git checkout -- .claude/agents .codex/agents`.
3. Run the block again.

## Host boundaries

The Claude definitions' `model` and `effort` values predate the change loop and remain unchanged. Implementer pins
`sonnet` / `high` to avoid inheriting a more expensive configuration. Declarations alone do not prove what ran; report
actual evidence separately under [Model and Effort
Certainty](../../../.agents/skills/multiagent-orchestration/references/role-reporting.md#model-and-effort-certainty).
[Host delivery](./host-delivery.md#use-codex-subagents) owns Codex invocation and settings.

Claude investigator and reviewer deny Edit, Write, NotebookEdit and Agent, leaving Bash available. The reviewer
deny-list MUST NOT be widened: review needs the issue, plan artifacts and external factual sources as well as the diff.
Inaccessible required material returns as an explicit gap, not a clean result. Only the tool denial is documented as
enforced; shell mutation and all other boundaries remain instructions, with no live enforcement evidence here.

For reviewer use, follow [review terms and route selection](../../governance/post-push-review.md#review-terms),
[direct review authority](../../governance/change-authority.md#direct-review-authority)
and the [direct review procedure](../../governance/post-push-review.md#direct-review).

Investigator keeps large logs, threads, trees and history out of the caller's context under [Investigator assignments](./host-delivery.md#investigator-assignments).

### Missing definitions

Qualify alternatives against the actual host and assignment before using them. Direct reading or implementation can
qualify, but self-approval cannot replace missing plan or pre-push review. Record the unavailable checkpoint; preserve
post-push review. A missing or unspawnable reviewer leaves pre-push review unmet; use the
[draft exception](../change-delivery.md#deliver-a-draft-when-pre-push-review-is-unavailable) only within its conditions.
An unavailable reviewer leaves the selected direct review unmet.
Claude CI is assessed independently and cannot be selected or replaced automatically. Follow the [no-substitute rule](../../governance/post-push-review.md#alternative-claude-code-review-subagent),
[Review Terms](../../../.agents/skills/loop-engineering/references/review-workflow.md#review-terms),
[Delegation Matrix](../../../.agents/skills/multiagent-orchestration/references/subagent-delegation.md#delegation-matrix)
and [Not counted](../../governance/post-push-review.md#not-counted). For Claude's alternative post-push spawn settings,
follow [Claude mechanics](./claude-code.md#host-mechanics).

### Delegate to the configured subagents

[AGENTS.md](../../../AGENTS.md#response-approach) owns the standing request and cross-host acceptance condition.
Codex delegation does not require the Claude-only procedure. Map Orchestration's driver to the main agent, reader to
`investigator`, writer to `implementer` and reviewer to `reviewer`. On the new direct route, the main agent assigns
implementation and review to these peers separately. Follow the [delegation matrix](../../../.agents/skills/multiagent-orchestration/references/subagent-delegation.md#delegation-matrix),
including its exact-lookup rule. Apply the [short-edit exception for the new direct route](../../governance/change-authority.md#delegating-short-edits).
The matrix grants no authority.
Orchestration owns [qualification](../../../.agents/skills/multiagent-orchestration/references/subagent-delegation.md#checkpoint-qualification),
[briefs/results](../../../.agents/skills/multiagent-orchestration/references/implementation-package.md),
[review-child lifecycle](../../../.agents/skills/multiagent-orchestration/references/review-sessions.md) and
[role reporting](../../../.agents/skills/multiagent-orchestration/references/role-reporting.md#model-and-effort-certainty).
Loop selects routes; child procedures apply only when the route creates a child. Claude Code alone follows
[pre-gate requests](./claude-code.md#subagents-before-the-plan-gate) and [plan-gate confirmation](./claude-code.md#confirming-delivery-at-the-plan-gate).
