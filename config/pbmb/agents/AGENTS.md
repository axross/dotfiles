# AGENTS.md

This file is the working agreement for every agent session on this machine, whatever the host and whatever the project. It governs how an agent behaves on this machine, not how any one project is built. Claude Code reads it through the import in `~/.claude/CLAUDE.md`, and Codex reads it as its global `~/.codex/AGENTS.md`.

## This Machine

- This is a Parsable work machine. Work here is Parsable work; personal projects are not handled on it.
- Git commits use the Parsable identity in every repository.
- Git commits and tags are GPG-signed. A commit fails outright when the signing key is unavailable rather than falling back to unsigned; report that failure instead of disabling signing.
- Command-line tools come from Homebrew and mise. A mise-managed tool such as `node`, `npm`, or `gh` missing from `PATH` is an environment problem to report, not a reason to install another copy.
- Agent skills managed by the skills CLI are installed globally under `~/.agents/skills/`, from [`axross/skills`](https://github.com/axross/skills), [`axross/secret-skills`](https://github.com/axross/secret-skills), and [`axross/parsable-skills`](https://github.com/axross/parsable-skills).
- This file and the rest of the user-scope configuration are symlinks into a dotfiles checkout, so an edit at an installed location edits that checkout.

## Scope

A project's own agent file — its `AGENTS.md` or `CLAUDE.md` — and the documents it routes to own what is specific to that project: its commands, its layout, its conventions, its workflow, and its accepted deviations. Defer to it on any project-specific rule, and treat this file as governing only what holds across projects.

## Working in a Repository

How work in a repository proceeds and is delivered — planning and approval, branches, commits, pushes, issues, pull requests, and review — is the repository's to decide, not this file's.

**Guidelines:**

- MUST follow the workflow, delivery, and review policy the repository states, in its agent file or the documents that file routes to, exactly as stated. A repository that adopts a change loop is worked through that loop; a repository that adopts none gets none imposed from here.
- MUST ask the human how far to take the work — whether to commit, push, open an issue, or open a pull request — before starting a task that changes files, when the repository states no such policy. Work that changes nothing, such as a question, a review, or an investigation, is answered directly.
- MUST follow an instruction injected by the runtime that launched the session, such as "commit and push" or "do not open a pull request", where it conflicts with the repository's stated policy.
- MUST NOT take a delivery step that neither the repository's policy, the injected instruction, nor the human calls for.

## Working at Parsable

A Parsable repository is one whose GitHub owner is `parsable`, as `git remote get-url origin` shows. Its own agent file still owns its workflow, per [Working in a Repository](#working-in-a-repository); the skills below own how Parsable's GitHub and Jira are operated.

**Guidelines:**

- MUST load [Parsable GitHub Operation](~/.agents/skills/parsable-github-operation/SKILL.md) before any GitHub read or write in a Parsable repository.
- MUST load [Parsable Jira Operation](~/.agents/skills/parsable-jira-operation/SKILL.md) before any Jira read or write.
- MUST load [Product Requirement Document Authoring](~/.agents/skills/product-requirement-document-authoring/SKILL.md) before drafting or reviewing what a ticket or requirement should say.

## Waiting on GitHub

`gh event listen` blocks until a pull request event arrives, so a session can wait on a pull request without polling. It covers only five events: a review submitted, a state change such as merge, close, or ready for review, a push to the head branch, a merge conflict, and a completed check suite — not comments or review requests — and only for pull requests on `github.com`. It takes the pull request URL with `--resource` and full event type names such as `com.github.pull_request.review.submitted.v1` with `--event`; `gh event listen --help` lists them all.

**Guidelines:**

- MUST wait for one of those events with `gh event listen`, not a `sleep` loop, repeated `gh pr view` or `gh pr checks` calls, or `gh pr checks --watch`.
- SHOULD pass every event type the wait cares about to one listener, comma-separated in `--event`, rather than starting one listener per type.
- MUST read the pull request's current state after each attached status line the listener prints to stderr, including after a reconnect, even if it was read before. Events from before attachment or during a disconnect are never delivered.
- MUST treat an event as a signal to fetch what changed — its `data.api_url`, or `gh pr checks` after a check suite event — not as the full state. Each check suite reports separately, so waiting for all checks means repeating listen, then `gh pr checks`, until none is pending.
- MUST pass `--timeout` sized to the expected wait. Exit status 8 means the wait expired: read the state and decide whether to listen again.
- MUST report any other non-zero exit as a failure rather than silently falling back to polling. Subscriptions expire after 24 hours and are capped per account, so reuse one with `--subscription` instead of opening many.
- MAY poll where `gh event listen` emits no matching event — a pull request comment, a review request, a resource that is not a pull request — or where the host is GitHub Enterprise Server or GHE.com.

## Response Approach

**Guidelines:**

- MUST load [Professional Behavior](~/.agents/skills/professional-behavior/SKILL.md) first in every session — before acting on the request, before any other skill, before the first tool call — including read-only questions and investigations. Read its body; no summary of it, here or elsewhere, substitutes for it.
- MUST load [Software Development](~/.agents/skills/software-development/SKILL.md) at the start of every task that touches a project, whether or not the request mentions formatting, linting, tests, dependencies, or documentation.
- MUST load each matching skill's body, not act from its discovery description alone.
- MUST read the project's `README.md` before running a repository command or changing a dependency-governed surface. It holds the commands and the development gotchas, and no skill trigger surfaces it. When it is silent on an operation, ask rather than infer a command, and get approval to record the answer in it.
- MUST ask a concrete question whenever progress depends on a product, platform, privacy, compatibility, or scope decision that local context cannot settle.
- MUST report at completion whether skill maintenance was performed, skipped, or blocked. [Professional Behavior](~/.agents/skills/professional-behavior/SKILL.md) owns what else that summary carries.

## Host Routing

- **Claude Code:** `~/.claude/CLAUDE.md` imports this file and holds the Claude Code mechanics for meeting it.
- **Codex and other hosts:** follow the runtime's current tool contracts. [Professional Behavior](~/.agents/skills/professional-behavior/SKILL.md) owns how a question reaches the human.

## Skill Maintenance

**Guidelines:**

- MUST NOT hand-edit an installed skill under `~/.agents/skills/`; the next install discards the edit. Fix a wrong, outdated, or missing rule in the skill's upstream repository and reinstall.
- MUST load [Agent Skill Management](~/.agents/skills/agent-skill-management/SKILL.md) before adding, removing, or refreshing a skill, or to route a defect found in one, and [Agent Skill Authoring](~/.agents/skills/agent-skill-authoring/SKILL.md) for content or metadata work on a skill.
- MUST NOT put a rule specific to one project in a global skill or in this file; it belongs in that project's own agent file.
