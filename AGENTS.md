# AGENTS.md

This agreement governs work in this repository on every host. [`CLAUDE.md`](./CLAUDE.md)
imports it and holds Claude Code mechanics.

This repository manages macOS and Windows dotfiles with chezmoi. The root
[`.chezmoiroot`](./.chezmoiroot) selects `config/` as its source root. The
[`README.md`](./README.md) contains first setup commands. [`docs/`](./docs/index.md)
owns setup, machine selection, configuration and package operations.

## Repository map

| Path | Owns |
|---|---|
| `.chezmoiroot` | The `config/` source-root choice |
| `config/.chezmoi.toml.tmpl`, `config/.chezmoiignore` | Initial machine selection, stored data and OS/machine validation |
| `config/` | Home-relative chezmoi source files, attributes and templates |
| `config/.chezmoidata/machines.json`, `config/.chezmoitemplates/check-machine` | Static machine registry and shared validation template |
| `config/.skill-locks/` | Each machine's CLI-generated global lockfile, included as literal bytes |
| `config/dot_agents/AGENTS.md.tmpl` | The agreement template also rendered by Codex |
| `config/dot_claude/` | Installed Claude settings, hook, status line and host mechanics |
| `config/mise.toml.tmpl` | Shared mise tools with the Windows machine additions |
| `docs/` | Checkout-only living documentation in OKF format |
| `.claude/agents/`, `.codex/agents/` | Project subagents for both hosts |
| `skills-lock.json`, `.agents/skills/`, `.claude/skills/` | The committed project skill set |

## Machines and deployed configuration

`axmb` is the private Mac, `pbmb` the Parsable work Mac and `axpc` the private
Windows machine. A machine has one OS. [`docs/profiles.md`](./docs/profiles.md)
owns the deployment inventory, selection and layout.

**Guidelines:**

- MUST keep new home configuration inside `config/` using chezmoi source names and attributes. Repository-only files stay outside that source root.
- MUST validate machine and OS combinations at initialization and regular source evaluation. Check each supported machine when changing shared templates.
- MUST inspect `chezmoi managed` and `diff` before applying configuration. Use an isolated source/destination while developing a migration that would invalidate live checkout links.
- MUST keep global skills and CLI-owned per-skill links outside the managed source. Preserve unmanaged directory children and Claude's `synced/` directory.
- MUST preserve executable attributes and private directory attributes when moving sources. Verify resulting destination modes on POSIX and native ACL requirements on Windows.
- MUST keep individual-machine Git identity and signing choices tied to the selected machine. Check generated personal-machine agreement text and its skill references for work-only names and instructions.
- MUST keep host-neutral rules in the common machine agreement and Claude-specific mechanics in `CLAUDE.md`. Machine agreements defer each repository's workflow to that repository.
- MUST write machine agreement skill links as home-relative paths. `CLAUDE.md` starts with `@~/.agents/AGENTS.md` only on its first line. Other mentions of import paths belong inside backticks.
- MUST treat home files as generated targets. Bring intended local changes back into their owning sources before a later apply, following [editing configuration](./docs/installation/install-command.md#edit-configuration).
- MUST run package and skill commands explicitly. Configuration application must complete without package installation or automatic trust operations.

## The agent skill set

The global set is installed through the skills CLI in `~/.agents/skills/`.
Its bodies can contain private content and stay outside this public repository.
Only the CLI-generated machine lockfiles are tracked under
`config/.skill-locks/`. The project set's bodies, links and `skills-lock.json`
are committed. [`docs/agent-skills/`](./docs/agent-skills/index.md) owns both sets.

**Guidelines:**

- MUST consult `agent-skill-management` before changing a skill installation or routing a defect in an installed skill.
- MUST pass `--agent claude-code universal` on every add, and repeat `--skill` for multiple names.
- MUST fix a distributable skill in its upstream and reinstall. An installed copy is overwritten by a later install.
- MUST NOT commit global skill content. This is the repository's explicit exception to the global skill's installed-root tracking rule, because the set includes private upstreams.
- MUST record the current machine's CLI-written global lockfile as a whole generated file after add, update or remove. Preserve competing changes before selecting output. Leave its source modified for the maintainer to commit.
- MUST leave project bodies, links and `skills-lock.json` together for maintainer review after a project-scope change.
- MUST NOT install the same skill in both sets or place project-specific rules in a global skill.

## Subagents

Three project subagents are defined twice: `.claude/agents/<name>.md` for Claude Code and `.codex/agents/<name>.toml` for Codex. The two definitions of an agent carry the same instructions apart from wording about what each host enforces. The Codex `reviewer` names no model and so inherits the parent's, as in the definitions these were adopted from.

| Agent          | Use it to                                                                                                   | Boundary                                                        |
| -------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `investigator` | Pull one conclusion from a large payload: a sweep across many files, `git log` history, a long CLI output. | No editing or delegation; returns a conclusion and a locator, not the material. |
| `implementer`  | Carry out an implementation whose plan and decisions are already settled, in its own context.               | Edits and runs checks; leaves changes uncommitted.              |
| `reviewer`     | Judge a finished change independently of whoever wrote it.                                                  | No editing or delegation; reports findings, posts nothing.      |

**Guidelines:**

- SHOULD have `reviewer` review a change to chezmoi selection or ignore templates, the managed Claude hooks, status line or settings before reporting it done, since this repository has no CI and no other review. Give it the diff scope and the governing rules (this file, the owning page in `docs/`, and the project skills that apply, such as `code-review`, `shell-script-authoring`, `code-maintainability` or `application-security`), not your own conclusion.
- SHOULD delegate a lookup to `investigator` only when it would pull a large payload into the main context; read a file or run a command whose target you already know yourself.
- SHOULD delegate to `implementer` only with a complete brief: the settled decisions, the files to read first, the checks under [Verification](#verification) to run, and what to report back. A decision the brief leaves open comes back to the caller.
- MUST NOT rely on the host to stop a read-only agent from writing. A host may leave the shell available, and a Codex subagent inherits its parent's sandbox whatever its `sandbox_mode` says, so the boundary rests on the agent's instructions.
- MUST relay what a subagent reports, including failed or skipped checks, rather than presenting its result as your own verification.
- MUST edit both definitions of an agent together, so the Claude Code and Codex agents keep the same instructions.

## Verification

This repository has no test suite, formatter or linter. Follow the checks
below for affected behavior. Run commands from the repository so mise can
resolve its tools. A missing tool is an environment problem to fix or report.

For a supported machine, use a scratch home, local config, state and cache.
The following Bash example checks macOS `axmb` without applying to the real home.
Set `machine` and `target_os` to `pbmb`/`darwin` or `axpc`/`windows` for the other
rendered cases. A different OS value exercises template output on this host.
Native Windows verification remains required for Windows runtime behavior.

```bash
umask 022
machine=axmb
target_os=darwin
check_tmp=$(mktemp -d "${TMPDIR:-/tmp}/dotfiles-check.XXXXXXXX")
check_home="$check_tmp/home"
mkdir -p "$check_home"
printf '[data]\nmachine = "%s"\n' "$machine" > "$check_tmp/chezmoi.toml"
check_args=(--source "$PWD" --destination "$check_home"
  --config "$check_tmp/chezmoi.toml" --persistent-state "$check_tmp/state.db"
  --cache "$check_tmp/cache" --override-data "{\"chezmoi\":{\"os\":\"$target_os\"}}")
chezmoi "${check_args[@]}" managed --include files
chezmoi "${check_args[@]}" apply --dry-run
chezmoi "${check_args[@]}" apply
chezmoi "${check_args[@]}" verify
chezmoi "${check_args[@]}" diff
jq empty "$check_home/.claude/settings.json"
jq empty "$check_home/.agents/.skill-lock.json"
cmp "$check_home/.agents/AGENTS.md" "$check_home/.codex/AGENTS.md"
bash -n "$check_home/.claude/hooks/session-start.sh"
bash -n "$check_home/.claude/statusline.sh"
```

Check the twelve common files plus four macOS-only files
against the [inventory](./docs/profiles.md#deployed-files), expected Git identity,
unchanged lockfile bytes and selected mise definitions. The managed file list
has sixteen entries on macOS and twelve on Windows. macOS also creates the
`Repositories` directory, which appears in `managed --include dirs`. Its
source `.keep` is for Git and is excluded from deployment and the managed
file list. On macOS, parse the
Karabiner JSON, check its directory is `0700` and both scripts are `0755`.
Check TOML syntax using an available parser. Compare generated private-machine
agreement text against `parsable|pbmb|caisoftware|PBRNR|PBESC`, which must not
match. Reject invalid machine/OS pairs before any destination write. Test
initial selection, reuse and explicit reselection when changing init logic.

Check skill-set overlap with the selected generated global lockfile and the
project lockfile. Inspect installed global skills only after explicit CLI
installation. Verify `SKILL.md` and Claude's links or junctions, honoring
`CLAUDE_CONFIG_DIR` and the actual CLI lockfile path. Check project links with
`find .claude/skills .agents -type l ! -exec test -e {} \; -print` on POSIX.

Verify a shell or hook change in a new shell or harness session with isolated
state. Check the real status-line command with supplied fixture JSON, including
missing values. On Windows, check Git Bash path conversion, mise command access,
PowerShell 5.1/7 startup, SSH ACL and parsing, Claude junctions, and the two
regular agreement files. One-time old hardlink cleanup is documented in
[setup](./docs/setting-up-a-machine.md#remove-old-windows-hardlinks).

After a documentation change, run the whole-root check in
[documentation maintenance](./docs/contributing/documentation.md#check-the-docs).
Remove the scratch directory after inspecting the result.

**Guidelines:**

- MUST update the owning documentation whenever behavior or procedure changes.
- MUST validate rendered Claude JSON, lockfiles, scripts and applicable configuration formats after editing their sources.
- MUST distinguish rendered output on a substituted OS from native runtime evidence.
- MUST report checks run, failures and checks that could not run, including what remains unverified. This repository has no CI.

## Environment gotchas

- mise shims resolve versions from ancestor configuration. Run tooling from home or this checkout, including commands that act on a scratch directory.
- Claude's fixed PATH snapshots can omit mise tools. The managed session-start hook prepares Bash. Windows PowerShell needs its own mise activation.
- Git commits and tags use the machine's signing configuration. Report signing failure instead of disabling it.
- `git config --global` updates a home output. Review and adopt that change before applying again. On Windows, use `git config --file "$HOME/.gitconfig.local"` for owner-managed machine values.
- Keep each live Dotbot checkout at its recorded path and revision until that machine passes cutover and rollback checks. Do not pull or merge the migration there. Use the standard chezmoi checkout after [cutover](./docs/setting-up-a-machine.md#migrate-from-dotbot).

## Working Policy

This is the workflow the user-scope agreement defers to for this repository.

The maintainer has approved in-scope file edits under this repository root. Make those edits without asking for confirmation.

An agent changes files in the working tree and verifies them in-session with the checks above. It does not commit, push, open an issue, or open a pull request; the maintainer reviews the working tree, then commits and pushes. Report a finished change as awaiting the maintainer's review, with the checks that ran and those that could not.
