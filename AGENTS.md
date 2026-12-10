# AGENTS.md

This file is the working agreement for every agent working in this repository, whatever the host. [`CLAUDE.md`](./CLAUDE.md) imports it and adds only what is specific to Claude Code; Codex reads this file directly.

This repository holds macOS and Windows dotfiles managed by [dotbot](https://github.com/anishathalye/dotbot). [`./install.sh`](./install.sh) validates the machine's profile and [`./install.ps1`](./install.ps1) validates Windows and the `axpc` profile. Both then initialize Dotbot and run it directly with the single [`install.conf.yaml`](./install.conf.yaml). Dotbot link conditions and plugin platform settings select the work for each machine. macOS installs symlinks, Homebrew packages, mise tools and agent skills. Windows `axpc` installs file hardlinks, mise tools and global agent skills. [`README.md`](./README.md) carries only the first setup commands. The verification commands and environment gotchas are in this file, under [Verification](#verification) and [Environment Gotchas](#environment-gotchas); [`docs/`](./docs/index.md) holds every procedure and explains how everything works and why.

One consequence shapes every task here. **A linked file is live at its installed location.** Editing `~/.zshrc` or `~/.claude/settings.json` edits this repository through a symlink. Windows uses file hardlinks, which can separate after a replacement save or Git update. [Windows setup](./docs/setting-up-a-machine.md#windows) owns the comparison and relinking procedure. A save takes effect in the next shell or agent session, and `git status` records repository changes.

## Repository Map

Every tracked path and what it owns:

| Path                                                    | Owns                                                                                                              |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `AGENTS.md`, `CLAUDE.md`                                 | This agreement, and the Claude Code entry file that imports it and adds only Claude Code differences.             |
| [`install.conf.yaml`](./install.conf.yaml)               | The link map, then the package directives. A file is not installed until this file lists it. |
| `dotbot-plugins/`                                        | Independent package plugins `homebrew`, `mise` and `skills`, separate condition plugins `if_platform` and `if_profile`, and their shared `conditions` adapters for `link` and `create`. |
| [`install.sh`](./install.sh), [`install.ps1`](./install.ps1) | Bash and PowerShell entry points. Validate the machine, initialize `dotbot`, then invoke it with `install.conf.yaml`. |
| `dotbot/`                                                | Vendored submodule, pinned at v1.23.1. Never edit; `./install.sh` updates it.                                        |
| `config/`                                               | The installed sources, split into `universal/`, `macos/` and one directory per profile. See [Machine Profiles](#machine-profiles). |
| `config/universal/`                                     | Shared sources including `mise.toml`, `gitignore_global`, `ssh/config`, `config/starship.toml`, and `claude/`. Link conditions select the installed subset. |
| `config/universal/claude/hooks/`                        | Claude Code hooks, installed as a directory link. `session-start.sh` restores mise's PATH.                        |
| `config/universal/claude/settings.json`                 | Claude Code harness settings shared by macOS profiles, including the permission allowlist, hooks and display settings. |
| `config/universal/claude/statusline.sh`                 | The Claude Code status line command that `statusLine` in `settings.json` runs. Needs `jq` and `git`.               |
| `config/universal/agents/skills/`                       | The macOS installed skill bodies, written by the `skills` CLI through the `~/.agents/skills` directory link. Gitignored and created by `./install.sh` so the link never dangles on a fresh clone. |
| `config/macos/`                                         | Files linked only on `darwin`, including `Brewfile`, `zshrc`, `zshenv` and `config/karabiner/karabiner.json`. |
| `config/axmb/`, `config/pbmb/`, `config/axpc/`            | One directory per machine profile; see [Machine Profiles](#machine-profiles). |
| `.gitignore`                                             | Ignores `config/universal/agents/skills/`, so no global skill content is ever committed, and `.claude/settings.local.json`. Re-includes `config/axpc/mise.local.toml`, which the global ignore file would otherwise exclude. |
| `.gitattributes`                                        | Keeps shell scripts (`*.sh`, `zshrc`, `zshenv`) at LF so a Windows checkout cannot break or commit them with CRLF, and keeps the `axpc` skill lockfile at LF to match what the skills CLI writes. |
| `docs/`                                                  | The living documentation, an OKF bundle; [`docs/index.md`](./docs/index.md) is its root.                            |
| `.claude/agents/`, `.codex/agents/`                      | The project subagents `implementer`, `investigator` and `reviewer`, for Claude Code and Codex; see [Subagents](#subagents). |
| `skills-lock.json`, `.agents/skills/`, `.claude/skills/` | The project skill set: its lockfile, the committed skill bodies, and the links Claude Code discovers them through.  |

## Machine Profiles

Each machine runs one **profile**, named by the untracked marker file `~/.dotfiles-profile`. A profile is a directory under `config/` holding the files that differ per machine: its `agents/AGENTS.md`, `claude/CLAUDE.md`, `agents/.skill-lock.json` and `gitconfig`. [`docs/profiles.md`](./docs/profiles.md) owns what each file holds, where it is installed, how a profile is selected, how to add one, and how `config/universal/` and `config/macos/` divide the shared files.

`axmb` is the private Mac, `pbmb` the Parsable work Mac and `axpc` the private Windows machine. The macOS profile agreements hold no rule specific to this repository. Windows tracks its machine-specific tools in `config/axpc/mise.local.toml` and its generated global skill lockfile in `config/axpc/agents/.skill-lock.json`.

**Guidelines:**

- MUST NOT mention Parsable anywhere under `config/axmb/`, nor link from `config/axmb/` to a file that does. Check with `grep -riE 'parsable|pbmb|caisoftware|PBRNR|PBESC' config/axmb/`, which must print nothing.
- MUST keep each `config/<profile>/claude/CLAUDE.md` to Claude Code mechanics and put every host-neutral rule in `config/<profile>/agents/AGENTS.md`.
- MUST NOT make either agreement require a change loop. Each repository states its own workflow, and the agreements require following it.

## The Symlink Contract

[`docs/installation/install-command.md`](./docs/installation/install-command.md) owns what each installer runs, in which order, and what each option skips.

**Guidelines:**

- MUST place every new file that belongs in `$HOME` under `config/universal/` when every OS uses it, under `config/macos/` when only macOS does, or under `config/<profile>/` when it differs per machine, at its `$HOME`-relative path without the leading dot ([layout](./docs/profiles.md#shared-files)).
- MUST add a `link:` entry to `install.conf.yaml` for every new file under `config/` that is not inside an already-linked directory, then run `./install.sh --only create link` on macOS or `.\install.ps1 --only create link` on Windows. Files that serve only this repository — `AGENTS.md`, `CLAUDE.md`, `README.md`, the installers, `docs/`, `dotbot-plugins/`, `skills-lock.json`, `.agents/`, `.claude/`, `.codex/` — stay at the root and get no entry. A tracked file with no entry is committed but never reaches `$HOME`, which looks like the change silently doing nothing.
- MUST NOT add an entry for a file created inside an already-linked directory. `~/.claude/hooks` and `~/.agents/skills` are **directory** links, so their contents follow automatically.
- MUST NOT add a `link:` entry under `~/.claude/skills/`. The `skills` CLI owns the per-skill links there, and the Claude desktop app owns `synced/`.
- MUST verify after any `install.conf.yaml` change that no link dangles: `find ~ -maxdepth 2 -type l ! -exec test -e {} \; -print`. A `link:` whose target does not exist yet produces a broken symlink rather than an error.
- MUST put each macOS profile's links in that profile's own `- link:` block, every entry gated by `if_profile: [<profile>]`, and gate every `config/macos/` link with `if_platform: [darwin]`. Keep the initial `defaults.link.if_platform` and `defaults.create.if_platform` limited to `[darwin, linux]`. Give each `axpc` entry its hardlink options, `if_platform: [win32]` and `if_profile: [axpc]` through the `&axpc` anchor, and never add a second `defaults:` task, since Dotbot defaults replace rather than merge and would leak into every later block. Never repeat a link name inside one `link:` mapping ([why](./docs/profiles.md#adding-a-profile)).
- MUST keep both launchers' [profile checks](./docs/profiles.md#how-a-profile-is-selected) passing. They run before submodule initialization and task execution. The macOS launcher also checks profile link sources before applying them.
- MUST load the shared condition adapters and the separate `if_platform` and `if_profile` plugins from both launchers before Dotbot dispatches tasks. Forward caller-supplied `--only` and `--except` options directly. The `create` conditions select supported directories, and Windows links create their parent directories through `link.create`.
- MUST use the platform installer's `--only create link` options to apply a link change. A full run also installs and upgrades mise tools and global skills and can rewrite the skill lockfile. On macOS it also installs Homebrew packages and can prompt for `sudo`.
- MUST preserve the executable mode of `install.sh` when renaming or replacing it, and verify the tracked mode is `100755`.
- MUST compare the Windows installed files and repository sources after a link change or source replacement, and verify each hardlink still refers to the same file. Preserve differences before backing up a conflicting destination and relinking.
- MUST keep the three package plugins under `dotbot-plugins/` [independent](./docs/installation/plugin-design.md#independence), and apply a change to a copied helper to every copy. Keep platform and profile predicates in their separate plugins and directive handling in the shared condition adapters.
- MUST NOT edit anything under `dotbot/`; it is a pinned submodule.
- MUST treat `config/<profile>/agents/.skill-lock.json` as generated output of the `skills` CLI, and leave whatever that CLI writes for the maintainer to commit rather than editing it.

## The Agent Skill Set

Every skill is installed from an upstream; none is authored here. Two sets exist, described in [`docs/agent-skills/skill-sets.md`](./docs/agent-skills/skill-sets.md):

- The **global set** applies to every project on the machine. On macOS, its bodies live in this checkout under `config/universal/agents/skills/` and are gitignored. Windows bodies live in the normal `~/.agents/skills/` directory, with CLI-managed junctions from `~/.claude/skills/`. Every profile's generated `config/<profile>/agents/.skill-lock.json` is committed. Windows installs that lockfile as a file hardlink.
- The **project set** is installed for this repository only. Its lockfile `skills-lock.json`, its bodies under `.agents/skills/` and its links under `.claude/skills/` are all committed.

The upstreams, and which profile uses which, are listed in [`docs/agent-skills/skill-sets.md`](./docs/agent-skills/skill-sets.md#upstreams). After a clone, the common `skills` directive restores and updates the current profile's global set. The project set needs no install step.

Add, update or remove a skill with the CLI as [`docs/agent-skills/managing-skills.md`](./docs/agent-skills/managing-skills.md) shows, then leave what it rewrote for the maintainer to commit. That page also lists the CLI pitfalls.

**Guidelines:**

- MUST consult the `agent-skill-management` skill before adding, renaming, moving, or removing a skill, and to route a defect found in an installed skill.
- MUST pass both `--agent claude-code universal` on every `add`; either agent alone leaves Claude Code without the expected links, as the [CLI pitfalls](./docs/agent-skills/managing-skills.md#cli-pitfalls) describe.
- MUST fix a skill defect in its upstream repository and reinstall. An installed copy under `config/universal/agents/skills/` is gitignored and one under `.agents/skills/` is overwritten by the next install, so a hand edit to either is lost.
- MUST NOT commit global skill content; keep `config/universal/agents/skills/` ignored and Windows bodies in the normal home directory. This deliberately departs from `agent-skill-management`'s rule to commit installed skill roots for the global set only: the common skills directive restores the global set from its profile lockfile.
- MUST leave the project set's `skills-lock.json`, `.agents/skills/` and `.claude/skills/` in the working tree after every project-scope `add`, `update` or `remove`, for the maintainer to commit together.
- MUST NOT install a skill into both sets. Two installed copies with one name make it unclear which one a session loads.
- MUST leave the profile's rewritten lockfile in the working tree for the maintainer to commit after every global `npx skills add` or `remove`, since it is the only record of the installed set. The CLI writes only the current machine's lockfile; change another profile's set by running the CLI on that machine. On Windows the CLI replaces `~/.agents/.skill-lock.json` and separates its hardlink, so the profile copy stays stale until it is relinked as [Managing skills](./docs/agent-skills/managing-skills.md#windows-lockfile-after-a-direct-cli-command) shows.
- MUST NOT put a rule specific to one project in a global skill; it belongs in that project's own agent file.

## Subagents

Three project subagents are defined twice: `.claude/agents/<name>.md` for Claude Code and `.codex/agents/<name>.toml` for Codex. The two definitions of an agent carry the same instructions apart from wording about what each host enforces. The Codex `reviewer` names no model and so inherits the parent's, as in the definitions these were adopted from.

| Agent          | Use it to                                                                                                   | Boundary                                                        |
| -------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `investigator` | Pull one conclusion from a large payload: a sweep across many files, `git log` history, a long CLI output. | No editing or delegation; returns a conclusion and a locator, not the material. |
| `implementer`  | Carry out an implementation whose plan and decisions are already settled, in its own context.               | Edits and runs checks; leaves changes uncommitted.              |
| `reviewer`     | Judge a finished change independently of whoever wrote it.                                                  | No editing or delegation; reports findings, posts nothing.      |

**Guidelines:**

- SHOULD have `reviewer` review a change to `dotbot-plugins/`, `install.sh`, `install.ps1`, `install.conf.yaml`, `config/universal/claude/hooks/` or `config/universal/claude/settings.json` before reporting it done, since this repository has no CI and no other review. Give it the diff scope and the governing rules (this file, the owning page in `docs/`, and the project skills that apply, such as `code-review`, `shell-script-authoring`, `code-maintainability` or `application-security`), not your own conclusion.
- SHOULD delegate a lookup to `investigator` only when it would pull a large payload into the main context; read a file or run a command whose target you already know yourself.
- SHOULD delegate to `implementer` only with a complete brief: the settled decisions, the files to read first, the checks under [Verification](#verification) to run, and what to report back. A decision the brief leaves open comes back to the caller.
- MUST NOT rely on the host to stop a read-only agent from writing. A host may leave the shell available, and a Codex subagent inherits its parent's sandbox whatever its `sandbox_mode` says, so the boundary rests on the agent's instructions.
- MUST relay what a subagent reports, including failed or skipped checks, rather than presenting its result as your own verification.
- MUST edit both definitions of an agent together, so the Claude Code and Codex agents keep the same instructions.

## Verification

This repository has no test suite, formatter, or linter, and no skill content to validate. The gates are the checks below, run against what changed:

```bash
P=$(cat ~/.dotfiles-profile)
jq empty config/universal/claude/settings.json
python3 -I -c 'import ast,sys; [ast.parse(open(f).read(), f) for f in sys.argv[1:]]' dotbot-plugins/*/*.py
./install.sh --dry-run
comm -12 <(jq -r '.skills|keys[]' config/"$P"/agents/.skill-lock.json | sort) <(jq -r '.skills|keys[]' skills-lock.json | sort)
find ~ -maxdepth 2 -type l ! -exec test -e {} \; -print
find ~/.claude/skills ~/.agents -type l ! -exec test -e {} \; -print
find .claude/skills .agents -type l ! -exec test -e {} \; -print
grep -ohE '\(~/[^)#]+' config/"$P"/claude/CLAUDE.md config/"$P"/agents/AGENTS.md | sed "s|^(~|$HOME|" | xargs ls >/dev/null
grep -riE 'parsable|pbmb|caisoftware|PBRNR|PBESC' config/axmb/
```

After `P` names the current profile, the commands check, in order:

1. `config/universal/claude/settings.json` still parses.
2. The plugins still parse under the first `python3` on `PATH`, without writing `__pycache__`.
3. Links and plugin directives resolve without changing links or installed packages. The run still syncs the submodule and fetches the skills CLI.
4. No skill is in both sets; prints nothing.
5. No dotbot link dangles; prints nothing.
6. No global skill link dangles; prints nothing.
7. No project skill link dangles; prints nothing.
8. The profile's agent-file links resolve.
9. Nothing under `config/axmb/` mentions the work profile; prints nothing, so `grep` exits 1.

On Windows, run the relevant checks through PowerShell and the installed
Python. Verify the launcher in Windows PowerShell 5.1 and PowerShell 7.
Use `.\install.ps1 --dry-run` for the selected Windows tasks. After applying links,
compare the three installed TOML files and skill lockfile with their sources
and check that all four hardlinks share file identities. Run
`.\install.ps1 --only plugins skills --dry-run` and check the global skill
bodies and Claude junction targets. Run `mise -C "$HOME" config ls` and
`mise -C "$HOME" ls --current` to verify that common tools come from
`mise.toml` and machine tools from `mise.local.toml`. macOS-only link and
profile checks require a macOS machine.

After a change under `docs/`, also run the documentation check in [`docs/contributing/documentation.md`](./docs/contributing/documentation.md#check-the-docs).

**Guidelines:**

- MUST update the page in `docs/` that owns a behavior, procedure or design reason whenever a change alters it, placing new claims per [`docs/contributing/documentation.md`](./docs/contributing/documentation.md).
- MUST run `jq empty config/universal/claude/settings.json` after editing it. A syntax error there surfaces only when the next session loads it.
- MUST write links from a profile's agent files as home-relative paths: `~/.agents/skills/<name>/SKILL.md` from `config/<profile>/agents/AGENTS.md`, which is read from both `~/.agents/` and `~/.codex/`, and `~/.claude/skills/<name>/…` from `config/<profile>/claude/CLAUDE.md`. A relative link would resolve differently at each installed location. Check them with the link command above, which checks only the current profile, since the other profile's skills are not installed here.
- MUST write the `@~/.agents/AGENTS.md` import only on the first line of `config/<profile>/claude/CLAUDE.md`, and put any other mention of an `@` path in backticks, which the import parser skips.
- MUST verify a shell or hook change by starting a new session or shell, since nothing rebuilds and a syntax error surfaces only at load.
- MUST report which checks ran and which could not, because no CI will catch what a session skips (see below).

## Environment Gotchas

Each of these has cost time before:

- **mise tools can be missing from an agent's shell `PATH`** when the host runs commands with a fixed `PATH` that omits mise's shim directory (`~/.local/share/mise/shims`). `node`, `npm`, and `gh` then become "command not found". Treat it as an environment problem to report or fix in the host's setup, not a reason to install another copy.
- **A mise shim fails outside `$HOME`.** A shim picks its tool version from the mise configuration above the working directory, so from a directory outside `$HOME`, such as `/private/tmp/…`, `gh` or `npx` fails with `No version is set for shim`. Run the command from the repository or `$HOME`.
- **macOS commits are GPG-signed** (`commit.gpgsign = true`, and `tag.gpgSign`). A commit fails outright when the signing key is unavailable. Windows signing is managed by the existing machine configuration.
- **macOS Git identity follows the profile**, and `git config --global` writes into the profile's tracked `gitconfig`. Windows keeps its existing Git configuration. See [Machine profiles](./docs/profiles.md#how-a-profile-is-selected).
- **There is no `.github/` directory** — no CI, and no independent review workflow. Nothing verifies a change after the fact, so the checks above must run in-session.
- **`./install.sh --dry-run` is not entirely side-effect free**; see [what it still touches](./docs/installation/install-command.md#selecting-stages).

## Working Policy

This is the workflow the user-scope agreement defers to for this repository.

The maintainer has approved in-scope file edits under this repository root. Make those edits without asking for confirmation.

An agent changes files in the working tree and verifies them in-session with the checks above. It does not commit, push, open an issue, or open a pull request; the maintainer reviews the working tree, then commits and pushes. Report a finished change as awaiting the maintainer's review, with the checks that ran and those that could not.
