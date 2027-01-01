---
type: "Architecture"
title: "Skill sets"
description: "The global and project skill sets, their upstreams, installation locations, generated lockfiles, the four skills in both and which copy a host selects. How to adopt and use /coord on axmb."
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

## Ongoing coordination on axmb

The global set of `axmb` includes `work-coordination`. An ordinary request to
keep coordinating work over time makes the machine agreement route to that
skill; the skill decides whether the role starts. The machine-specific steps
remain in `~/.agents/docs/rex-coordination.md`, whose
[design and boundaries](./child-sessions.md#coordination-guide-decisions-of-2026-12-27)
are recorded with the child-session decisions. Neither `pbmb` nor `axpc`
receives the skill in its recorded set or that routing.

The former `pm` command has no source in this repository. Existing copies and
conversations are handled by the separately confirmed
[retirement on axmb](../../installation/install-command.md#retire-pm-on-axmb).
Applying configuration does not remove those copies.

In Claude Code on `axmb`, [the personal command](../../../config/dot_claude/commands/coord.md)
`/coord` asks the current conversation to take that role. The command loads
the existing skill, whose direct invocation is disabled.

### Check for a local command before adopting /coord

Skip this collision check only with evidence that `axmb` already adopted
`/coord`. Keep the usual drift checks. Either of the following suffices:

- The [machine status](../post-merge-application.md#record-each-machines-status)
  says `applied and verified` for an `axmb` apply that managed `/coord`.
- The owner explicitly confirms a completed, verified apply that managed
  `/coord` on `axmb`, including a manual apply.

None of the following establishes adoption on its own:

- The checkout already contains the command.
- The local file matches the source byte for byte.
- An interrupted apply may have written the command.

If the evidence is unclear, stop and ask the owner whether the machine has
already adopted `/coord`.

If `axmb` has yet to adopt `/coord`, check these paths before the first apply
or any retry:

1. Check `~/.claude/commands` first. Stop if it is a symlink, including a
   dangling link, or if it exists and is not a directory.
2. Check `~/.claude/commands/coord.md`. Stop if anything exists there, including
   a dangling link, even if `chezmoi diff` shows no difference.

Leave any conflicting path in place until its owner resolves the conflict.

### Use /coord in Claude Code

Check for `~/.agents/skills/work-coordination/SKILL.md` and its Claude link
`~/.claude/skills/work-coordination`. Check for the Rex coordination guide at
`~/.agents/docs/rex-coordination.md`.
In the intended project, open `/skills` and filter for `coord`.
Check that the personal entry matches the description in the slash menu,
“Coordinate work over time in this conversation”. If the entry is missing or
another definition competes for the name, resolve that first. A skill named
`coord` can shadow a command. [Claude Code name resolution](https://code.claude.com/docs/en/skills#resolve-skills-that-share-a-name)

Start your message with `/coord` to invoke the command directly. After plain
text, a separate `/coord` with no punctuation attached gives Claude permission
only for that message. Claude decides from context whether to invoke the command.
[How command placement affects invocation in Claude Code](https://code.claude.com/docs/en/skills#where-you-write-the-skills-name)

A scope covers a topic or one or more repositories. You can include both.
For example, type `/coord` alone to have the coordinator ask for a scope.
During coordination, the same request keeps the current scope.

Type `/coord dotfiles` to name the repository. The coordinator names the role
and scope and waits for work.

To include a first task, type `/coord dotfiles #244 の検証を始めて`.
The coordinator follows the usual launch checks.

If you name another scope while coordinating, say whether to add or replace
it. The coordinator asks if the change is unclear.

Claude Code passes the text after `/coord` through `$ARGUMENTS` and can expand
variables such as `${CLAUDE_PROJECT_DIR}` and `${CLAUDE_SESSION_ID}`.
To keep these tokens literal, send them in a subsequent ordinary message.
[Claude Code substitutions](https://code.claude.com/docs/en/skills#available-string-substitutions)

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

The recorded global sets currently contain eleven skills on `axmb`, ten on `axpc`
and twelve on `pbmb`. Every machine holds these nine from `axross/skills`:

- `adaptive-communication`, `technical-grilling`, `technical-writing`
- `agent-skill-authoring`, `agent-skill-management`
- `effective-data-querying`, `goal-driven-development`
- `multiagent-orchestration`, `software-development`

The maintainer chose those nine on 2026-12-23, in
[axross/dotfiles#115](https://github.com/axross/dotfiles/issues/115). The
lockfiles hold the authoritative names, and each entry records the commit it was
installed from. The nine normally share a release commit. On `axmb`,
`work-coordination` and `multiagent-orchestration` instead record the checked
commit `45778ead3adfb1226de37f215f2f6b9846d0c22f`, adopted together under
[axross/dotfiles#205](https://github.com/axross/dotfiles/issues/205).
The [one-time scratch generation](./install-skills.md#axmb-coordination-adoption-record)
preserved every other entry; the other machines' records are unchanged.
Restoring installs each recorded commit again, and
[a later refresh](./install-skills.md#update-skills) installs a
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
