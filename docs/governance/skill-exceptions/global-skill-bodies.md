---
type: "Policy"
title: "Global skill bodies stay out of the repository"
description: "Why this repository commits only the CLI-generated lockfiles of the global skill set, not its bodies, why it owns the pm command outside the skills CLI, and what reopens each decision."
---

# Global skill bodies stay out of the repository

**Active for the global skill set, the skills installed under `~/.agents/skills/` and recorded in [`config/.skill-locks/<machine>.json`](../../../config/.skill-locks/axmb.json).** It does not apply to the project set, whose bodies, links and `skills-lock.json` are committed.

**Rule departed from.** Agent Skill Management's [Distributable Skills: Install and Refresh](../../../.agents/skills/agent-skill-management/SKILL.md#distributable-skills-install-and-refresh) section requires every installed skill root to be committed with its lockfile: "MUST commit every installed skill root — `.claude/skills/<name>/`, `.agents/skills/<name>/`, or both — and `skills-lock.json` alongside the `skills/` source; they are tracked artifacts, not gitignored." The skill's installed-root tracking guidance is written for a repository that owns or consumes its skill roots. The global set's roots live in the home directory of each machine, and the guidance would make the checkout track their bodies.

**Departure.** This repository commits only the CLI-generated global lockfile of each machine, `config/.skill-locks/axmb.json`, `config/.skill-locks/pbmb.json` and `config/.skill-locks/axpc.json`. It never commits the body, link or junction of a global skill that the CLI manages; the one command that dotfiles owns is [recorded below](#the-pm-command-is-owned-by-dotfiles). The lockfile template deploys the selected file as literal bytes, and the skills CLI installs the bodies on each machine through explicit commands, as [Install skills](../../contributing/ai-agents/install-skills.md) describes.

**Local reason.** The global set includes skills from private upstreams, `axross/secret-skills` on every machine and `axross/parsable-skills` on `pbmb`, and this repository is public. Committing bodies would publish private content, including work-only content on a personal repository.

**Related facts.**

- Four skills appear in both sets, so the same name can resolve to a global body and a project body. A session reads the project copy by its path in the checkout, because Claude Code runs the personal copy of a same-named skill over the project one, as [Skill sets](../../contributing/ai-agents/skill-sets.md) states. The project set holds only skills from the public `axross/skills` upstream, so its bodies are safe to commit.
- A skill that exists only in a private upstream must never enter the project set.

**Adoption.** The maintainer decided this, and [Configuration safeguards](../../contributing/configuration-safety.md#the-agent-skill-set) states it as the repository's explicit exception to the installed-root tracking guidance. The installed skill-management revision when this entry was written is [864b6e6](https://github.com/axross/skills/commit/864b6e64850530246ef8f2338df34abc8a9094bc), as `skills-lock.json` records. The maintainer's merge of axross/dotfiles#14, which adds this page, records the decision in the register. This is a transcription of a decision stated in the repository's agent file, not a separate new approval.

Reassess the decision when any of the following holds:

- Every upstream of the global set becomes public, so the privacy reason ends.
- The installed Agent Skill Management section named above changes its tracking rule or adds a way to track a skill's lockfile without its bodies.
- A machine's global set needs a body the project set must also carry, or a private skill is proposed for the project set.
- The maintainer withdraws the decision.
- The repository stops being public. Whether the bodies could then be committed is a separate decision, not an automatic consequence.

## The pm command is owned by dotfiles

**Active for the one global command `pm`**, whose sources are [`config/dot_agents/skills/pm/`](../../../config/dot_agents/skills/pm/SKILL.md) and `config/dot_claude/skills/symlink_pm`. No other global skill or command is covered.

**Rules departed from.** Agent Skill Management's [Choosing a Tier](../../../.agents/skills/agent-skill-management/SKILL.md#choosing-a-tier) places every skill in one of two tiers: distributable, authored under `skills/<name>/` and installed with the CLI, or repository-local, committed under the skill root. Its [Distributable Skills: Install and Refresh](../../../.agents/skills/agent-skill-management/SKILL.md#distributable-skills-install-and-refresh) section installs and refreshes a distributable skill with the CLI.

**Departure.** `pm` is in neither tier. Its body and `agents/openai.yaml` are chezmoi sources. Chezmoi deploys them to `~/.agents/skills/pm/` on `axmb` alone, with a relative link at `~/.claude/skills/pm`. The skills CLI never installs, refreshes, removes or records it, and no global lockfile names it. A change is edited in the source and reaches the machine through [post-merge application](../../contributing/post-merge-application.md). Claude Code and Codex load it only when the user invokes it. Every other body and link in those home directories stays with the CLI and out of this repository, which Git's ignore file and chezmoi's enforce. Before the command's first apply, the [path checks](../../installation/install-command.md#check-the-pm-command-paths-on-axmb) confirm that nothing else owns its paths or name.

**Local reason.** The maintainer classified `pm` as a command and selected dotfiles as its only owner. Publishing it from a separate skills repository would split ownership. It relies on the machine guides that chezmoi deploys from this repository.

**Adoption.** The maintainer decided this in the approved plan, [axross/dotfiles#181](https://github.com/axross/dotfiles/issues/181). The installed skill-management revision then was [864b6e6](https://github.com/axross/skills/commit/864b6e64850530246ef8f2338df34abc8a9094bc), as `skills-lock.json` records.

Reassess the decision when any of the following holds:

- `pm` is proposed for a skills repository, for the CLI to install or for another machine.
- Another skill or command is proposed for dotfiles ownership.
- The body would need private or work-only content.
- The CLI installs a skill named `pm`, or a host gains its own command of that name.
- The installed Agent Skill Management sections named above change their tiers or their install and refresh rules.
- The maintainer withdraws the decision.
