---
type: "Architecture"
title: "Skill sets"
description: "The global and project skill sets, their upstreams, installation locations, generated lockfiles, the four skills in both and which copy a host selects."
---

# Skill sets

Skills come from upstream repositories through the skills CLI. The global
set applies to every project on a machine. The project set applies to work
inside this repository. [Install and manage skills](./install-skills.md) holds
every command for both.

| Set | Recorded in | Installed bodies | Tracked bodies |
|---|---|---|---|
| Global | `config/.skill-locks/<machine>.json` | `~/.agents/skills/` | No |
| Project | `skills-lock.json` | `.agents/skills/` in this checkout | Yes |

## The global set

Global skills include private upstreams, while dotfiles is public. Keep their
bodies outside the source tree and install them with authenticated Git access.
The CLI also uses the machine's `gh` login, as a clone fallback after a Git
authentication failure and for version checks; see
[CLI pitfalls](./install-skills.md#cli-pitfalls).
The decision and its register entry are
[Global skill bodies stay out of the repository](../../governance/skill-exceptions/global-skill-bodies.md#global-skill-bodies-stay-out-of-the-repository).
The lockfile template uses `include` to copy the selected JSON as literal
bytes to `~/.agents/.skill-lock.json`. Keeping CLI output in `.skill-locks/`
also keeps it out of chezmoi's reusable template directory. See the
[include function](https://www.chezmoi.io/reference/templates/functions/include/).
After a CLI change, the owner copies the generated output back to that
machine's source file. This records the machine's selection and installation
metadata without publishing its skill text.

Claude discovers global skills through CLI-managed per-skill links or Windows
junctions in `~/.claude/skills/`. `CLAUDE_CONFIG_DIR` changes that location.
With `XDG_STATE_HOME` set, the CLI uses
`$XDG_STATE_HOME/skills/.skill-lock.json`. This repository deploys the default
home lockfile, so [resolve and reconcile the CLI path](./install-skills.md#select-the-global-cli-lockfile)
before installation and when collecting generated output.

## The command dotfiles owns

One global command is in neither set. This repository owns `pm`, keeps its
source under [`config/dot_agents/skills/pm/`](../../../config/dot_agents/skills/pm/SKILL.md),
and deploys it with chezmoi to `~/.agents/skills/pm/` and, as a relative link,
to `~/.claude/skills/pm` on `axmb` alone. No lockfile records it, and the skills
CLI never installs, refreshes or removes it. Its source is tracked because it is
written for this public repository. The maintainer's decision, its boundaries
and what reopens it are in the
[register entry](../../governance/skill-exceptions/global-skill-bodies.md#the-pm-command-is-owned-by-dotfiles).

## The project set

The project set holds sixteen skills, all from `axross/skills`. Their bodies,
the `.claude/skills/` links and `skills-lock.json` are committed together:

- `agent-skill-authoring`, `agent-skill-management`
- `application-security`, `code-maintainability`, `code-review`
- `conventional-commits`, `github-operation`
- `living-project-documentation`, `loop-engineering`, `multiagent-orchestration`
- `product-requirement-document-authoring`, `professional-behavior`
- `quality-assurance`, `shell-script-authoring`
- `software-development`, `technical-document-authoring`

`skills-lock.json` holds the authoritative names and, for each entry, its own
upstream commit; two commits are present today (`864b6e6` for eleven skills,
`3eac48d` for five), as [Revision Pinning](./skill-conventions.md#revision-pinning)
lists. The set is
the project flow this repository adopted from the maintainer's other project,
without that project's application-specific skills, plus `shell-script-authoring` for the
hook, monthly budget and provisioning scripts here.

## Upstreams

| Upstream | Visibility | Used by |
|---|---|---|
| `axross/skills` | Public | All machines and the project set |
| `axross/secret-skills` | Private | All machines |
| `axross/parsable-skills` | Private | `pbmb` |

The recorded global sets currently contain ten skills on `axmb`, ten on `axpc`
and twelve on `pbmb`. Every machine holds these nine from `axross/skills`:

- `adaptive-communication`, `technical-grilling`, `technical-writing`
- `agent-skill-authoring`, `agent-skill-management`
- `effective-data-querying`, `goal-driven-development`
- `multiagent-orchestration`, `software-development`

The maintainer chose them on 2026-12-23, in
[axross/dotfiles#115](https://github.com/axross/dotfiles/issues/115). The
lockfiles hold the authoritative names, and each entry records the commit it was
installed from, one release commit for these nine. Restoring installs that
commit again, and [a later refresh](./install-skills.md#update-skills) installs a
newly named one. The project set's bodies and lockfile are already included in a
normal clone.

`goal-driven-development` and `multiagent-orchestration` are global so the
machine agreement can route a repository that adopts a change loop to them where
it links no copy of its own. They are not loaded for change work in a repository
that adopts no such loop, and a globally installed skill's defaults impose no
loop there.

## Skills in both sets

Four skills are in both the global set and the project set:
`agent-skill-authoring`, `agent-skill-management`, `multiagent-orchestration` and
`software-development`. The other project skills that the global set once held
have a successor there under another name, or none. The machine agreement's
[repository copies and retired names](../../../config/dot_agents/AGENTS.md.tmpl)
rules say which of the two a session reads.

**Guidelines:**

- A skill MAY be in both sets. This repository's former rule against installing
  one skill in both sets is retired, because the project set carries the rules
  a checkout needs to be worked on without the maintainer's global state.
- MUST NOT commit the body of a global skill that the CLI manages. Only the
  CLI-generated machine lockfiles are tracked for the set. The decision is
  recorded as the
  [global skill bodies exception](../../governance/skill-exceptions/global-skill-bodies.md#global-skill-bodies-stay-out-of-the-repository).
- MUST link a project skill from `AGENTS.md` and from these pages by its path,
  `./.agents/skills/<name>/SKILL.md`, never by name alone, and a session that
  needs the body this repository's rule was written against MUST read it by
  that path.
- MUST NOT assume the loaded body for an overlapping skill is the project copy.
  The two copies are installed separately and can sit at different upstream
  revisions.

The reason is the host's precedence. Claude Code's
[Resolve skills that share a name](https://code.claude.com/docs/en/skills)
section, read on 2026-12-10, says that for a same-named skill the personal
skill under `~/.claude/skills` runs over the project skill. On a machine with
the global set installed, a session in this checkout therefore loads the global
copy of each overlapping skill by name, while the project copy is the one under
version control and the one `AGENTS.md` links. Which copy Codex selects was not
established here; verify it with
[the loading check](./install-skills.md#verify-the-skill-loaded-in-the-current-session)
before relying on either.

## Change ownership

Use [Install and manage skills](./install-skills.md) for restoration and
changes. Fix a skill defect in its upstream, then reinstall. The project's
installed bodies and links are versioned together with `skills-lock.json`.
Global bodies remain CLI-owned home state.
