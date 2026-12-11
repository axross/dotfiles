---
type: Architecture
title: Skill sets
description: The global and project skill sets, their upstreams, installation locations and generated lockfiles.
---

# Skill sets

Skills come from upstream repositories through the skills CLI. The global
set applies to every project on a machine. The project set applies to work
inside this repository.

| Set | Recorded in | Installed bodies | Tracked bodies |
|---|---|---|---|
| Global | `config/.skill-locks/<machine>.json` | `~/.agents/skills/` | No |
| Project | `skills-lock.json` | `.agents/skills/` in this checkout | Yes |

Global skills include private upstreams, while dotfiles is public. Keep their
bodies outside the source tree and install them with authenticated Git access.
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
home lockfile, so [resolve and reconcile the CLI path](./managing-skills.md#select-the-global-cli-lockfile)
before installation and when collecting generated output.

## Upstreams

| Upstream | Visibility | Used by |
|---|---|---|
| `axross/skills` | Public | All machines and the project set |
| `axross/secret-skills` | Private | All machines |
| `axross/parsable-skills` | Private | `pbmb` |

The recorded global sets currently contain eight skills on `axmb` and `axpc`,
and ten on `pbmb`. The lockfiles hold the authoritative names. Installing from
upstream without a revision selector takes its current content, so the CLI
can update the generated lockfile during restoration. The project set's
bodies and lockfile are already included in a normal clone.

## Change ownership

Use [Managing skills](./managing-skills.md) for restoration and changes.
Fix a skill defect in its upstream, then reinstall. A skill belongs in one
set. The project's installed bodies and links are versioned together with
`skills-lock.json`. Global bodies remain CLI-owned home state.
