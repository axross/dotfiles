---
type: "Convention"
title: "Configuration contribution safeguards"
description: "Preserve source attributes, machine boundaries, generated homes and skill records when changing configuration."
---

# Configuration contribution safeguards

Read before changing deployed configuration or either skill set, or operating on generated home files. For a
checkout-only documentation edit these configuration procedures are skippable; follow the documentation owner and
verification route instead.

## Repository map

Use this map to find the source that owns a configuration or repository file:

| Path | Owns |
|---|---|
| `.chezmoiroot` | The `config/` source-root choice |
| `config/.chezmoi.toml.tmpl`, `config/.chezmoiignore` | Initial machine selection, stored data and OS/machine validation |
| `config/` | Home-relative chezmoi source files, attributes and templates |
| `config/.chezmoidata/machines.json`, `config/.chezmoitemplates/check-machine` | Static machine registry and shared validation template |
| `config/.skill-locks/` | Each machine's CLI-generated global lockfile, included as literal bytes |
| `config/dot_agents/AGENTS.md.tmpl`, `config/dot_agents/docs/` | The machine agreement template also rendered for Codex, and the machine documents it links, such as `~/.agents/docs/rex.md` and `~/.agents/docs/mise-disposable-directories.md` |
| `config/dot_claude/` | Installed Claude settings, hook, the `/coord` command on `axmb`, the tui-panes, agent-usage and rex-sessions mods, the monthly budget script and host mechanics |
| `config/dot_codex/modify_private_config.toml`, `config/.chezmoitemplates/codex-config` | Codex preferences and machine-specific handling of local state |
| `config/.chezmoitemplates/path-separator` | The native separator shared by the Codex configuration and the path to mise's Node executable. |
| `config/.chezmoitemplates/mise-node` | The full path of mise's own `node`, which the `rex-sessions` server entries of Claude Code and Codex run |
| `config/dot_config/mise/config.toml.tmpl` | Shared mise tools, macOS agent-device and Simlock with bound Node and `android-cli`, and Windows additions, deployed as mise's global config |
| `config/private_dot_simlock/`, `config/dot_config/simlock/` | [Simlock](../installation/simlock.md)'s settings and start script on the Macs |
| `config/.powershell/` | The PowerShell profile body that the two Windows profile templates include |
| `config/dot_config/alloy/`, `config/dot_codex/hooks/` | The [agent usage telemetry](../agent-usage-telemetry.md) Alloy configuration, owner scripts, issue job and Codex hooks |
| `tests/agent-quota/` | Provider, protocol and selection checks for `agent-quota` |
| `tests/agent-usage/` | The checks for that telemetry |
| `tests/rex-sessions/` | Checks of the MCP server, `config/dot_agents/bin/rex-sessions.mjs` and its modules, that starts, lists and releases agent sessions in Rex and carries messages between them. The tests of its Claude Code mod live in `config/dot_claude/mods/rex-sessions/tests/` |
| `docs/` | Checkout-only living documentation in OKF format |
| `REVIEW.md`, `.github/` | Review policy, pull request template and the Claude CI review workflow |
| `.claude/agents/`, `.codex/agents/` | Project subagents for both hosts |
| `.claude/settings.json`, `.claude/hooks/` | The committed Claude Code project settings and its hook |
| `skills-lock.json`, `.agents/skills/`, `.claude/skills/` | The committed project skill set |

## Machines and deployed configuration

`axmb` is the private Mac, `pbmb` the Parsable work Mac and `axpc` the private Windows machine. A machine has one OS.
[`docs/profiles.md`](../../docs/profiles.md) owns the deployment inventory, selection and layout.

**Guidelines:**

- MUST keep new home configuration inside `config/` using chezmoi source names and attributes. Repository-only files
  stay outside that source root.
- MUST validate machine and OS combinations at initialization and regular source evaluation. Check each supported
  machine when changing shared templates.
- MUST inspect `chezmoi managed` and `diff` before applying configuration in a scratch home while developing. Inspect and
  apply in the real home only as [Apply a merged change to each
  machine](../../docs/contributing/post-merge-application.md#apply-a-merged-change-to-each-machine) sets out.
- MUST keep global skills and per-skill links outside the managed source. Git and chezmoi ignore every body and
  link in those directories on every machine. Preserve unmanaged directory children and Claude's `synced/`
  directory, and MUST NOT give either skill directory an `exact_` attribute.
- MUST preserve executable attributes and private directory attributes when moving sources. Verify resulting destination
  modes on POSIX and native ACL requirements on Windows.
- MUST keep individual-machine Git identity and signing choices tied to the selected machine. Check generated
  personal-machine agreement text and its skill references for work-only names and instructions.
- MUST keep host-neutral rules in the common machine agreement and Claude-specific mechanics in the machine `CLAUDE.md`.
  Machine agreements defer each repository's workflow to that repository.
- MUST write machine agreement skill links as home-relative paths. The machine `CLAUDE.md` starts with
  `@~/.agents/AGENTS.md` only on its first line. Other mentions of import paths belong inside backticks.
- MUST treat home files as generated targets. Bring intended local changes back into their owning sources before a later
  apply, following [editing configuration](../../docs/installation/install-command.md#edit-configuration).
- MUST run package and skill commands explicitly. Configuration application must complete without package installation
  or automatic trust operations.

## The agent skill set

The global set is installed through the skills CLI in `~/.agents/skills/`. Its bodies can contain private content and
stay outside this public repository; only the CLI-generated machine lockfiles are tracked under `config/.skill-locks/`.
On `axmb`, the set includes `work-coordination`; the
[skill-set inventory](./ai-agents/skill-sets.md#ongoing-coordination-on-axmb) describes its routing and the former
command's separately confirmed retirement.
The project set's bodies, links and `skills-lock.json` are committed. [Skill
sets](../../docs/contributing/ai-agents/skill-sets.md) owns both sets.

**Guidelines:**

- MUST load [Agent Skill Management](../../.agents/skills/agent-skill-management/SKILL.md) before changing a skill installation or routing a defect in an installed skill.
- MUST pass `--agent claude-code universal` on every add, and repeat `--skill` for multiple names.
- MUST fix a distributable skill in its upstream and reinstall. An installed copy is overwritten by a later install.
- MUST NOT commit the content of a CLI-managed global skill; [the register
  entry](../../docs/governance/skill-exceptions/global-skill-bodies.md) records this departure.
- MUST leave any existing `pm` copy and link alone until the separately confirmed
  [retirement procedure](../installation/install-command.md#retire-pm-on-axmb) permits removal. Neither chezmoi
  application nor a skills CLI operation removes them.
- MAY install a skill in both sets. The project set follows the maintainer's other project's set without its
  application-specific skills, so it overlaps the global set; read the project copy by path as [Response
  Approach](../../AGENTS.md#response-approach) requires.
- MUST record the current machine's CLI-written global lockfile as a whole generated file after a global add, update or
  remove that changes what it records, and deliver it in the run's pull request. A restore or a
  [switch](./ai-agents/install-skills.md#switch-a-machines-global-skills) reproduces the committed record and is not
  recorded again. Preserve competing changes before selecting output. For a lockfile
  from another machine, follow [Collect another machine's CLI output](./ai-agents/install-skills.md#collect-another-machines-cli-output), including
  its remote-collection limits and separate authorization requirement.
- MUST deliver project bodies, links and `skills-lock.json` together in one change.
- MUST NOT place project-specific rules in a global skill.

## Environment gotchas

Check these environment conditions before the operation they govern:

- mise's global config applies everywhere, and a project config can override it. Before scratch mise work, follow
  [the agreement's scratch-directory rule](../../AGENTS.md#environment-gotchas). For a missing tool, follow the
  machine agreement's [Installing Tools](../../config/dot_agents/AGENTS.md.tmpl) rules.
- Claude's fixed PATH snapshots can omit mise tools. The managed session-start hook prepares Bash. Interactive
  PowerShell gets mise and Starship from the managed profiles, while an agent's `-NoProfile` PowerShell inherits `PATH`
  from its launcher.
- Git commits and tags use the machine's signing configuration. Report signing failure instead of disabling it.
- `git config --global` updates a home output. Review and adopt that change before applying again. On Windows, use `git
  config --file "$HOME/.gitconfig.local"` for owner-managed machine values.
- On Windows, do not run `gh auth setup-git`: it rewrites the managed GitHub credential entries in `~/.gitconfig`.
  [Windows setup](../setting-up-a-machine.md#windows) gives the recovery.
- Never run `chezmoi apply` against the real home while developing; use a scratch home as [Debugging
  configuration](../../docs/contributing/testing/debugging-configuration.md#reproduce-in-a-scratch-home) sets out.
