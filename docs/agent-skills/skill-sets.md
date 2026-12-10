---
type: Architecture
title: Skill sets
description: Where the global and project agent skill sets are recorded and installed, which upstreams supply them, and why only the project set is committed.
---

# Skill sets

All skills are installed with the [skills CLI](https://github.com/vercel-labs/skills)
from upstream repositories. None is authored here. Two sets exist, and a
skill belongs to exactly one of them.

Three similar paths are easy to confuse: `config/universal/agents/skills/` holds the global
set's bodies (gitignored), `.agents/skills/` holds the project set's bodies
(committed), and `config/<profile>/agents/` holds a profile's agent agreement and
global lockfile. Windows keeps the global skill bodies in the normal
`~/.agents/skills/` directory and hardlinks only its lockfile into the profile.

| Set                               | Applies to                         | Recorded in                         | Installed to                                       | Committed bodies |
| --------------------------------- | ---------------------------------- | ----------------------------------- | -------------------------------------------------- | ---------------- |
| [Global](#global-skill-set)       | Every project on the machine       | `config/<profile>/agents/.skill-lock.json` | `~/.agents/skills/`, linked from `~/.claude/skills/` | No               |
| [Project](#project-skill-set)     | Work inside this repository only   | `skills-lock.json`                  | `.agents/skills/`, linked from `.claude/skills/`     | Yes              |

## Upstreams

| Upstream                                                              | Visibility | Used by                       |
| --------------------------------------------------------------------- | ---------- | ----------------------------- |
| [`axross/skills`](https://github.com/axross/skills)                   | public     | all profiles, project set |
| [`axross/secret-skills`](https://github.com/axross/secret-skills)     | private    | all profiles              |
| `axross/parsable-skills`                                              | private    | the work profile only         |

## Global skill set

The global set holds skills that apply to any work on the machine, such as
`professional-behavior` and `software-development`, which the machine's agent
agreement requires in every session.

- Each profile's set is recorded in the CLI-generated `config/<profile>/agents/.skill-lock.json`, linked to `~/.agents/.skill-lock.json`. Windows uses a file hardlink. The CLI writes only the current machine's lockfile, so another profile's set is changed on that machine.
- On macOS, `~/.agents/skills` is a Dotbot directory link to `config/universal/agents/skills/` in this checkout, so every global install lands here. That directory is gitignored and created by `./install.sh`, so the link never dangles on a fresh clone.
- On Windows, the bodies stay in the normal home directory `~/.agents/skills/`. The skills CLI creates junctions from `~/.claude/skills/<name>` to those bodies.
- Global bodies are not committed. The common [skills plugin](../installation/skills.md) restores missing skills from the profile lockfile and updates installed global skills on every platform.

## Project skill set

The project set holds skills that matter for this repository's own content
but not for every project: documentation upkeep, shell scripts, the Python
plugins, review and security.

| Skill                          | Why this repository needs it                                                                 |
| ------------------------------ | -------------------------------------------------------------------------------------------- |
| `living-project-documentation` | Keeps `docs/` current and shaped as an OKF bundle.                                           |
| `shell-script-authoring`       | `install.sh`, `install.ps1`, `config/macos/zshrc`, `config/macos/zshenv`, `config/universal/claude/hooks/` and `config/universal/claude/statusline.sh` are shell scripts. |
| `code-maintainability`         | Naming, shared helpers and comments in `dotbot-plugins/`.                                     |
| `code-review`                  | The repository has no CI or review workflow, so changes are reviewed in-session.             |
| `application-security`         | SSH and Git configuration and installers fetched from the network.                           |

- The set is recorded in `skills-lock.json` at the repository root.
- The bodies are installed into `.agents/skills/<name>/` and linked from `.claude/skills/<name>/`, and **both are committed**, so a clone works without an install step. This is the owner's choice for the project set and the opposite of the global set's rule.
- The skills plugin does not manage this set.

A skill is never in both sets. When two installed copies share a name, which
one a session loads becomes unclear, and an update to one silently diverges
from the other.
