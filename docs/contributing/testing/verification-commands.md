---
type: "Procedure"
title: "Verification commands"
description: "Choose and run the checks a configuration change owes, render each machine in a scratch home and report what ran."
---

# Verification commands

This repository has no test suite, formatter or linter, and no CI beyond the
post-push review. Verification is the set of checks below, run by hand or by an
agent before a change is pushed and again before it is reported done. Run
commands from the repository so mise can resolve its tools; a missing tool is an
environment problem to fix or report, never a reason to skip a check. When a
check fails and the cause is not obvious, use [Debugging a configuration
change](./debugging-configuration.md).

## Choose checks for the changed surface

Find the surface the diff touches, run its checks under [Checks for each
surface](#checks-for-each-surface), and run the scratch-home render for every
machine the change can reach. When one change touches several surfaces, run the
union.

| The change touches | Render these machines | Then run |
| --- | --- | --- |
| A shared template or file in `config/` | All three: `axmb`/`darwin`, `pbmb`/`darwin`, `axpc`/`windows` | [Render a machine in a scratch home](#render-a-machine-in-a-scratch-home) for each, then the surface checks. |
| `config/.chezmoiignore`, `config/.chezmoidata/machines.json`, `config/.chezmoitemplates/check-machine` or `config/.chezmoi.toml.tmpl` | All three, plus the rejected pairs | [Machine selection and initialization](#machine-selection-and-initialization). |
| A macOS-only file (`Brewfile`, `.zshrc`, `.zshenv`, Karabiner, `Repositories`) | `axmb` and `pbmb` on `darwin`, and `axpc` to confirm it stays out | [macOS-only files](#macos-only-files). |
| A Windows-only file (`configuration.winget`) | `axpc`/`windows`, and `axmb` and `pbmb` on `darwin` to confirm it stays out | [Windows-only file](#windows-only-file). |
| `config/dot_agents/AGENTS.md.tmpl`, `config/dot_codex/AGENTS.md.tmpl` or `config/dot_claude/CLAUDE.md` | All three | [Agreement text](#agreement-text). |
| `config/dot_claude/settings.json.tmpl`, the hook or the status line | All three | [Claude settings, hooks and status line](#claude-settings-hooks-and-status-line). |
| `config/mise.toml.tmpl`, `starship.toml`, Git or SSH templates | All three | [TOML and tool definitions](#toml-and-tool-definitions) and [Git and SSH identity](#git-and-ssh-identity). |
| `config/.skill-locks/<machine>.json` or the project skill set | The affected machine | [Skill sets and lockfiles](#skill-sets-and-lockfiles). |
| `.github/workflows/claude-review.yaml` or `.github/scripts/read-head.sh` | None | The hand checks in [Checking the workflow](../../operations/ci/claude-review-adapter.md#checking-the-workflow); a live run is the only proof the reader installs and the review posts. |
| `.claude/agents/*.md` or `.codex/agents/*.toml` | None | The byte-identical rule in [Differences between the two definitions](../../../AGENTS.md#differences-between-the-two-definitions), applied to both files of a pair. |
| `.claude/settings.json` or `.claude/hooks/` | None | `bash -n` on the hook, and the hook and settings behavior in [Agent sessions](../ai-agents/sessions.md#the-settings-file). |
| `skills-lock.json`, `.agents/skills/` or `.claude/skills/` | None | [Skill sets and lockfiles](#skill-sets-and-lockfiles): the three name lists must match. |
| Anything under `docs/` | None | [Documentation](#documentation). |
| A source file renamed or moved | All three | [Attributes and modes](#attributes-and-modes) before and after. |
| Windows-specific behavior | `axpc`/`windows` | [Windows](#windows), and say what stays unverified without a native run. |

Check each supported machine whenever a shared template changes, because a
branch that only one machine reaches can still break another's render.

## Render a machine in a scratch home

A scratch home, local config, state and cache make the render independent of
the real home. The first Bash block below sets up a scratch home for macOS
`axmb` and keeps the argument array `check_args`; set `machine` and `target_os`
to `pbmb`/`darwin` or `axpc`/`windows` for the other rendered cases. A different
OS value exercises template output on this host; it is not native evidence
([Windows](#windows)). The setup block is also the setup for [Debugging a
configuration change](./debugging-configuration.md#reproduce-in-a-scratch-home),
which stops after it and runs its own commands against the same variables.

`umask 022` matters: chezmoi derives file modes from the source attributes and
the umask, so a different umask changes what the mode checks report. Variables
and arrays do not survive between separate tool calls or shells, so run each
block in the shell that ran the setup, or repeat the setup first.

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
```

Then run the checks. The block that follows uses the variables the setup block
defined, so run it in the same shell session:

```bash
chezmoi "${check_args[@]}" managed --include files
chezmoi "${check_args[@]}" apply --dry-run; echo "dry-run rc=$?"
chezmoi "${check_args[@]}" apply; echo "apply rc=$?"
chezmoi "${check_args[@]}" verify; echo "verify rc=$?"
chezmoi "${check_args[@]}" diff; echo "diff rc=$?"
jq empty "$check_home/.claude/settings.json"
jq empty "$check_home/.agents/.skill-lock.json"
cmp "$check_home/.agents/AGENTS.md" "$check_home/.codex/AGENTS.md"
bash -n "$check_home/.claude/hooks/session-start.sh"
bash -n "$check_home/.claude/statusline.sh"
```

Inspect the result, then remove the scratch directory with `rm -rf "$check_tmp"`.
Expect every command that evaluates targets (`apply`, `verify`, `diff`,
`status` and `dump`, but not `managed`, `ignored`, `cat` or `data`) to print a
stderr warning that the config file template has changed; the scratch config is
deliberately hand-written
([why](./debugging-configuration.md#reproduce-in-a-scratch-home)). `verify`
exits 0 and the final `diff` is empty when the apply converged. The block does
not stop at a failing command, so read each printed `rc=` value: every one must
be 0, and the `diff` output must be empty.

## Checks for each surface

### Deployed file list

Check the twelve common files plus four macOS-only files, or one Windows-only
file, against the
[inventory](../../profiles.md#deployed-files), the expected Git identity,
unchanged lockfile bytes and the selected mise definitions. The managed file
list has sixteen entries on macOS and thirteen on Windows. macOS also creates the
`Repositories` directory, which appears in `managed --include dirs`. Its source
`.keep` is for Git and is excluded from deployment and from the managed file
list.

- `chezmoi "${check_args[@]}" managed --include files | wc -l` prints 16 for `axmb` and `pbmb` and 13 for `axpc`.
- `cmp "$check_home/.agents/.skill-lock.json" "config/.skill-locks/$machine.json"` shows the lockfile reached the home byte for byte.

### Machine selection and initialization

Reject invalid machine and OS pairs before any destination write: three
supported pairs render, and the other combinations fail with the destination
still empty. Test initial selection, reuse and explicit reselection when
changing init logic. The exact commands and the expected error for each pair are
in [Check machine selection](./debugging-configuration.md#check-machine-selection).

### macOS-only files

On macOS, parse the Karabiner JSON with `jq empty "$check_home/.config/karabiner/karabiner.json"`,
check that its directory is `0700` and that both Claude scripts are `0755`
(`stat -f '%Lp %N' <path>`). For `axpc`, `chezmoi ... ignored` lists
`.config/karabiner`, `.zshenv`, `.zshrc`, `Brewfile` and `Repositories`, and
none of them appears in `managed`.

### Windows-only file

For `axpc`, `chezmoi ... managed --include files` lists `configuration.winget`.
For `axmb` and `pbmb`, `chezmoi ... ignored` lists it and `managed` does not.
Then run the file through WinGet:

```powershell
winget configure validate -f config/configuration.winget
```

Expect `Validation found no issues.` This check needs native Windows with
WinGet; a render on another OS cannot run it, so report it as unverified there.
Applying the file installs and upgrades packages and stays the machine owner's
explicit command. `winget configure test` changes no package, but it needs
`--accept-configuration-agreements` and may download and run DSC resources, so
leave it to the owner too, unless the approved plan grants it to the agent; see [WinGet packages](../../installation/winget.md).

### Attributes and modes

Preserve executable and private attributes when moving sources, and verify the
resulting destination modes on POSIX and the native ACL requirements on
Windows. See [Check attributes and modes](./debugging-configuration.md#check-attributes-and-modes).

### TOML and tool definitions

Check TOML syntax using an available parser, for example `tomllib` from Python
3.11 or later, against the rendered `mise.toml` and `starship.toml` for each
machine. Confirm the selected mise definitions: the shared tools for every
machine and the two Windows tools, PowerShell and Python, only for `axpc`.
After applying to a real home, `mise -C "$HOME" config ls` and
`mise -C "$HOME" ls --current` show what mise resolved.

### Agreement text

Compare generated private-machine agreement text against
`parsable|pbmb|caisoftware|PBRNR|PBESC`, which must not match:

```bash
chezmoi "${check_args[@]}" cat "$check_home/.agents/AGENTS.md" |
  grep -E 'parsable|pbmb|caisoftware|PBRNR|PBESC'
```

Run it for `axmb` and `axpc` (the personal machines); no output is the passing
result. Also confirm that the two agreement copies are identical (`cmp`), that
`CLAUDE.md` starts with the `@~/.agents/AGENTS.md` import on its first line, and
that every skill link in the rendered text is a home-relative path.

### Git and SSH identity

Check the rendered Git identity for the selected machine
(`chezmoi ... cat "$check_home/.gitconfig"`) and that no other machine's
identity or signing value appears. On Windows, the managed Git and SSH entry
files include `~/.gitconfig.local` and `~/.ssh/config.local`; render shows the
include lines, and the local files are the machine owner's to check.

### Claude settings, hooks and status line

Validate rendered JSON with `jq empty` and each script with `bash -n`. Verify a
shell or hook change in a new shell or harness session with isolated state: a
syntax check does not show that a hook finds mise or `jq` on the `PATH` Claude
exports. Check the real status-line command with supplied fixture JSON,
including missing values:

```bash
echo '{}' | bash "$check_home/.claude/statusline.sh"
```

The command exits 0 and prints a line even for an empty object. For a render
substituted to `axpc` (`target_os=windows`), the script calls `cygpath`, which
macOS does not have, so it also prints `cygpath: command not found` on standard
error and still exits 0; that is expected, and the run is rendered output on a
substituted OS, not native evidence of Git Bash path conversion. Repeat with a
fixture holding the fields the change touches. For the session-start hook, run
it with `CLAUDE_ENV_FILE` pointing at a temporary file: it must exit 0, and a
second run must not add a second line. Keep the real `HOME`; with a different
one mise does not trust the home configuration and the hook fails by design.

### Skill sets and lockfiles

Check skill-set overlap with the selected generated global lockfile and the
project lockfile, `skills-lock.json`. Seven skills are in both sets by design;
see [Skill sets](../ai-agents/skill-sets.md). Inspect installed global skills
only after explicit CLI installation. Verify `SKILL.md` and Claude's links or
junctions, honoring `CLAUDE_CONFIG_DIR` and the actual CLI lockfile path. Check
project links for breakage on POSIX:

```sh
find .claude/skills .agents -type l ! -exec test -e {} \; -print
```

No output means every link resolves. The project set's three inventories must
also agree: the keys of `skills-lock.json`, the directories in `.agents/skills`
and the links in `.claude/skills`. In bash or zsh (the block uses process
substitution, which POSIX `sh` lacks), compare the three name lists:

```bash
lock=$(jq -r '.skills | keys[]' skills-lock.json | LC_ALL=C sort)
bodies=$(find .agents/skills -mindepth 1 -maxdepth 1 -type d -exec basename {} \; | LC_ALL=C sort)
links=$(find .claude/skills -mindepth 1 -maxdepth 1 -type l -exec basename {} \; | LC_ALL=C sort)
if [ "$lock" = "$bodies" ] && [ "$lock" = "$links" ]; then
  echo "skill sets match"
else
  echo "skill sets differ"
  diff <(printf '%s\n' "$lock") <(printf '%s\n' "$bodies")
  diff <(printf '%s\n' "$lock") <(printf '%s\n' "$links")
fi
```

`skill sets match` is the passing result; otherwise each `diff` shows the names
that one list lacks, with `<` for the lockfile. Global skill bodies are never committed;
see [Global skill bodies stay out of the repository](../../governance/skill-exceptions/global-skill-bodies.md#global-skill-bodies-stay-out-of-the-repository).

### Documentation

After a documentation change, run the whole-root check in [documentation
maintenance](../documentation.md#check-the-docs). Follow representative
questions from the root index through the changed pages.

### Windows

On Windows, check Git Bash path conversion, mise command access, PowerShell 5.1
and 7 startup, SSH ACL and parsing, Claude junctions, and that the two
agreement files are regular files. These need a native Windows run; a render on
another OS cannot show them ([Windows evidence](./debugging-configuration.md#windows-evidence)).

## Report what ran

A report of verification MUST state:

- each check that ran, with the machine and OS pair it covered and whether the OS was substituted;
- each failure, with its command and message, and what was changed in response;
- each check that could not run, and why (for example, no native Windows host, or no TOML parser), and what remains unverified as a result;
- that the scratch directories were removed.

This repository has no CI beyond the post-push review, so these results are the
evidence that a change renders; the review does not replace them. A
change is reported to the maintainer as awaiting review with that evidence,
never as verified beyond what ran.

Back to [Testing](./index.md).
