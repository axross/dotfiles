---
type: "Procedure"
title: "Verification commands"
description: "Choose and run the checks a configuration change owes, render each machine in a scratch home, remove scratch directories and report what ran."
---

# Verification commands

This repository has no general test suite, formatter or linter, and no CI beyond the
post-push review. Verification is the set of checks below, run by hand or by an
agent before a change is pushed and again before it is reported done. Run
commands from the repository root, because they pass `$PWD` as the chezmoi source.
A missing tool is an environment problem to fix or report, never a reason to
skip a check; the machine agreement's [Installing Tools](../../../config/dot_agents/AGENTS.md.tmpl)
section says how to get a tool that is not installed. When a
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
| A Windows-only file (`configuration.winget`, the PowerShell profiles under `Documents` or their body under `config/.powershell/`) | `axpc`/`windows`, and `axmb` and `pbmb` on `darwin` to confirm it stays out | [Windows-only file](#windows-only-file), and for the profiles [Check the PowerShell profiles](#check-the-powershell-profiles). |
| `config/dot_codex/modify_private_config.toml` or its helpers in `config/.chezmoitemplates/` | All three | [Codex preferences and local state](#codex-preferences-and-local-state). |
| `config/dot_agents/AGENTS.md.tmpl`, `config/dot_agents/docs/`, `config/dot_codex/AGENTS.md.tmpl` or `config/dot_claude/CLAUDE.md` | All three | [Agreement text](#agreement-text), [Deployed guide collection](#deployed-guide-collection) for changes under `config/dot_agents/docs/`, and for an added or removed file the [Deployed file list](#deployed-file-list). |
| `config/dot_claude/settings.json.tmpl`, the hook or the status line | All three | [Claude settings, hooks and status line](#claude-settings-hooks-and-status-line). |
| `config/dot_config/mise/config.toml.tmpl`, `starship.toml`, Git or SSH templates | All three | [TOML and tool definitions](#toml-and-tool-definitions) and [Git and SSH identity](#git-and-ssh-identity). |
| `config/.skill-locks/<machine>.json` or the project skill set | The affected machine | [Skill sets and lockfiles](#skill-sets-and-lockfiles). |
| `.github/workflows/claude-review.yaml` or `.github/scripts/test-claude-review.sh` | None | Run `bash .github/scripts/test-claude-review.sh` and follow [Checking the workflow](../../operations/ci/claude-review-adapter.md#checking-the-workflow). Only a live run can show the plugin posting a review. |
| `.claude/agents/*.md` or `.codex/agents/*.toml` | None | The byte-identical rule in [Differences between the two definitions](../ai-agents/subagents.md#differences-between-the-two-definitions), applied to both files of a pair. |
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
to `pbmb`/`darwin` or `axpc`/`windows` for the other rendered cases. It prints
the scratch directory it creates. A different OS value exercises template
output on this host; it is not native evidence ([Windows](#windows)). The setup
block is also the setup for [Debugging a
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
check_tmp=$(mktemp -d "${TMPDIR:-/tmp}/dotfiles-check.XXXXXXXX") &&
  printf 'Scratch directory: %s\n' "$check_tmp"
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

Inspect the result. Expect every command that evaluates targets (`apply`,
`verify`, `diff`, `status` and `dump`, but not `managed`, `ignored`, `cat` or
`data`) to print a stderr warning that the config file template has changed; the
scratch config is deliberately hand-written
([why](./debugging-configuration.md#reproduce-in-a-scratch-home)). `verify`
exits 0 and the final `diff` is empty when the apply converged. The block does
not stop at a failing command, so read each printed `rc=` value: every one must
be 0, and the `diff` output must be empty. Keep the scratch home for the checks
below, and [remove its directory](#remove-a-scratch-directory) when every check
that uses it has run.

## Checks for each surface

### Deployed file list

Check the twenty common files plus five files on each Mac, or three
additional files on Windows, against the
[inventory](../../profiles.md#deployed-files), the expected Git identity,
unchanged lockfile bytes and the selected mise definitions. The managed file
list has twenty-five entries on each Mac and twenty-three on `axpc`.
Both Macs add `~/.agents/docs/mobile-devices.md`. macOS also creates the
`Repositories` directory, which appears in `managed --include dirs`. Its source
`.keep` is for Git and is excluded from deployment and from the managed file
list.

- `chezmoi "${check_args[@]}" managed --include files | wc -l` prints 25 for each Mac and 23 for `axpc`.
- `cmp "$check_home/.agents/.skill-lock.json" "config/.skill-locks/$machine.json"` shows the lockfile reached the home byte for byte.

For the index and procedures, run [Deployed guide collection](#deployed-guide-collection).

For `mobile-devices.md`, check that both Macs manage identical guide bytes and
that both agreement copies on each Mac link to `~/.agents/docs/mobile-devices.md`.
Confirm Windows has neither link nor managed path. Before applying Windows,
seed an unrelated file at that destination; confirm it survives byte for byte.
Separately seed an unmanaged guide on the work Mac and rehearse the rollout
stop: leave it unchanged and unadopted until its owner reconciles the conflict.
A guide-only change affects both Macs; shared ignore-rule edits affect all three.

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

For `axpc`, `chezmoi ... managed --include files` lists `configuration.winget`
and the two PowerShell profiles, `Documents/PowerShell/Microsoft.PowerShell_profile.ps1`
and `Documents/WindowsPowerShell/Microsoft.PowerShell_profile.ps1`, and
`managed --include dirs` adds `Documents`, `Documents/PowerShell` and
`Documents/WindowsPowerShell`. For `axmb` and `pbmb`, `ignored` lists
`Documents` and then `configuration.winget`, `managed` lists neither, and no
`Documents/...` path appears in it. Observed with chezmoi v2.74.2.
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

#### Check the PowerShell profiles

Both profiles render byte for byte from the one body, which is ASCII with LF
line endings, so a `cmp` difference means a profile template stopped including
the body. From the repository root, after rendering `axpc` in a scratch home:

```bash
for d in PowerShell WindowsPowerShell; do
  cmp "$check_home/Documents/$d/Microsoft.PowerShell_profile.ps1" config/.powershell/profile.ps1
done
LC_ALL=C tr -d '\n -~' < config/.powershell/profile.ps1 | wc -c
tail -c 1 config/.powershell/profile.ps1 | od -An -tx1
```

`cmp` prints nothing. The `tr` pipeline counts every byte other than LF and
printable ASCII, so it prints `0`, which rules out non-ASCII bytes, CR and
tabs. The last byte is ` 0a`. Then parse the source in both shells, each from
its own executable (run it in Windows PowerShell 5.1 and again in PowerShell 7):

```powershell
$tokens = $null; $errors = $null
[void][System.Management.Automation.Language.Parser]::ParseFile("$PWD\config\.powershell\profile.ps1", [ref]$tokens, [ref]$errors)
$errors.Count
```

Expect `0` in each. Parsing and `cmp` do not show that the profile loads, so run
it in both shells natively. The block below dot-sources each shell's
scratch-rendered profile in two children, once with the real `PATH` and once
with `PATH` set to `C:\Windows\System32`, which has neither Starship nor mise.
It launches the real executables by absolute path, taking `pwsh.exe` from
`mise where powershell` because the mise shim fails under a stripped `PATH`.
Each child starts with `-NoLogo -NoProfile -ExecutionPolicy RemoteSigned` in
`$HOME`; the explicit policy wins over one the parent inherited, such as the
`Bypass` that Claude Code's PowerShell tool starts with. A parent that has
already loaded the managed profile exports mise's state to its children
(`MISE_SHELL`, `MISE_PWSH_CHPWD_WARNING`, `__MISE_DIFF`, `__MISE_ORIG_PATH`,
`__MISE_SESSION` and `__MISE_SHIM_TARGET`), which would hide a broken profile.
The block clears those variables for the children and restores them afterwards,
so it is valid from any parent shell. It points `MISE_CACHE_DIR` at a scratch
directory and `MISE_STATE_DIR` at a copy of `~/.local/state/mise`, so mise's
trust record carries over while the real state stays untouched, and it reads the
real `~/.config/mise/config.toml`, which needs no trust record. The state copy
and its trust-record reason stay for as long as the old `~/mise.toml` or an
owner-managed `~/mise.local.toml` that needs trust exists. Set `$renderedHome` to
the scratch home, then run the block:

```powershell
$renderedHome = 'C:\path\to\scratch\home'   # cygpath -w "$check_home" in Git Bash
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('profile-check-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $scratch | Out-Null
Copy-Item -Recurse -LiteralPath (Join-Path $HOME '.local\state\mise') -Destination (Join-Path $scratch 'mise-state')
$cases = @(
  @{ Name = 'PowerShell 7'; Dir = 'PowerShell'; Exe = Join-Path (mise where powershell) 'pwsh.exe' },
  @{ Name = 'Windows PowerShell 5.1'; Dir = 'WindowsPowerShell'; Exe = 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe' }
)
$common = '-NoLogo', '-NoProfile', '-ExecutionPolicy', 'RemoteSigned'
$observables = '. $env:PROFILE_UNDER_TEST; ''errors='' + $Error.Count; ''MISE_SHELL='' + $env:MISE_SHELL; ''wrapper='' + ((Get-Command prompt).Definition -match ''__mise_pwsh_previous_prompt_function''); ''starship='' + (('''' + $Global:__mise_pwsh_previous_prompt_function) -match ''starship'')'
$inherited = 'MISE_SHELL', 'MISE_PWSH_CHPWD_WARNING', '__MISE_DIFF', '__MISE_ORIG_PATH', '__MISE_SESSION', '__MISE_SHIM_TARGET'
$names = @('PATH', 'MISE_CACHE_DIR', 'MISE_STATE_DIR', 'PROFILE_UNDER_TEST') + $inherited
$saved = @{}
foreach ($n in $names) { $saved[$n] = [Environment]::GetEnvironmentVariable($n, 'Process') }
try {
  [Environment]::SetEnvironmentVariable('MISE_CACHE_DIR', (Join-Path $scratch 'mise-cache'), 'Process')
  [Environment]::SetEnvironmentVariable('MISE_STATE_DIR', (Join-Path $scratch 'mise-state'), 'Process')
  foreach ($n in $inherited) { Remove-Item "Env:\$n" -ErrorAction Ignore }
  Push-Location $HOME
  foreach ($pathCase in 'real PATH', 'C:\Windows\System32') {
    $env:PATH = if ($pathCase -eq 'real PATH') { $saved['PATH'] } else { 'C:\Windows\System32' }
    foreach ($c in $cases) {
      $env:PROFILE_UNDER_TEST = Join-Path $renderedHome "Documents\$($c.Dir)\Microsoft.PowerShell_profile.ps1"
      $silent = @(& $c.Exe @common -Command '. $env:PROFILE_UNDER_TEST' *>&1)
      $seen = @(& $c.Exe @common -Command $observables *>&1)
      '{0} | PATH: {1} | profile-only output lines: {2}' -f $c.Name, $pathCase, $silent.Count
      $silent | ForEach-Object { '  > ' + $_ }
      $seen | ForEach-Object { '  ' + $_ }
    }
  }
} finally {
  Pop-Location
  foreach ($n in $names) { if ($null -eq $saved[$n]) { Remove-Item "Env:\$n" -ErrorAction Ignore } else { Set-Item "Env:\$n" $saved[$n] } }
  Remove-Item -Recurse -Force -LiteralPath $scratch
}
```

The first child per case only dot-sources the profile; its merged output
(`*>&1`: standard output, standard error including mise's native `WARN` lines,
and warnings) must be empty, so each header reports `output lines: 0`. The
second child prints the observables. With the real `PATH` each shell prints
`errors=0`, `MISE_SHELL=pwsh`, `wrapper=True` and `starship=True`: no error was
recorded, mise activated, `prompt` is mise's wrapper, and the prompt it wraps is
Starship's. With the stripped `PATH` each profile still prints nothing and
`errors=0`, while `MISE_SHELL` is empty and the other two are `False`. Observed
on `axpc` on 2026-12-13 with chezmoi v2.74.2, PowerShell 7.6.6, Windows
PowerShell 5.1.26100.10248 and mise 2026.12.6; without `MISE_PWSH_CHPWD_WARNING`
set, the same Windows PowerShell 5.1 child prints mise's chpwd warning, so the
check does fail when the profile lacks it. This check needs native Windows; a
render on another OS cannot run it, so report it as unverified there.

### Attributes and modes

Preserve executable and private attributes when moving sources, and verify the
resulting destination modes on POSIX and the native ACL requirements on
Windows. See [Check attributes and modes](./debugging-configuration.md#check-attributes-and-modes).

### TOML and tool definitions

Check the rendered `starship.toml` for each machine with an available TOML
parser, for example `tomllib` from Python 3.11 or later. Check the rendered
`.config/mise/config.toml` with mise itself, which parses it offline. Run mise
under `env -i` so that inherited `__MISE_*`, `XDG_CONFIG_HOME` and
`MISE_CONFIG_DIR` values cannot reach it, with `HOME` set to the scratch home,
scratch `MISE_*_DIR` values, `MISE_OFFLINE=1` and `-C` a directory outside that
home. Take mise's directory from `env -i`, because in zsh with mise activation
`command -v mise` names a shell function, not the binary. The block uses the
`check_home` variable the setup block defined and the session's `jq`:

```bash
mise_dir=$(env -i PATH="$PATH" sh -c 'dirname "$(command -v mise)"')
mise_scratch=$(mktemp -d "${TMPDIR:-/tmp}/mise-check.XXXXXXXX") &&
  printf 'Scratch directory: %s\n' "$mise_scratch"
env -i PATH="$mise_dir:/usr/bin:/bin" HOME="$check_home" MISE_DATA_DIR="$mise_scratch/data" \
  MISE_STATE_DIR="$mise_scratch/state" MISE_CACHE_DIR="$mise_scratch/cache" MISE_OFFLINE=1 \
  mise -C "$mise_scratch" config ls --json > "$mise_scratch/config-ls.json" &&
  jq -r '.[] | .path, (.tools | join(" "))' "$mise_scratch/config-ls.json"
echo "rc=$?"
```

mise writes its output to a file first, so `jq` runs only when mise succeeded,
and `rc` is mise's exit status when it failed and `jq`'s otherwise. The block
prints a `Scratch directory:` line and then one configuration, the rendered
`.config/mise/config.toml`, with the machine's tools: the shared tools for every
machine, `npm:agent-device` for both Macs, and the two Windows tools,
PowerShell and Python, only for `axpc`, then
`rc=0`. A parse error makes mise exit non-zero, so the block prints no
configuration and `rc` is not 0. The Windows form below sets and restores the
variables instead of clearing the environment, and prints mise's exit status the
same way. It is unverified until the native post-merge run on `axpc`. When you
are done with the Bash block, [remove its scratch
directory](#remove-a-scratch-directory); it is separate from the setup block's
scratch home.

```powershell
$renderedHome = 'C:\path\to\scratch\home'   # cygpath -w "$check_home" in Git Bash
# Outside the user profile: under it, mise would read a real ~/mise.toml or ~/mise.local.toml as an ancestor config.
$scratch = Join-Path "$env:SystemDrive\" ('mise-check-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $scratch | Out-Null
$names = 'USERPROFILE', 'HOME', 'XDG_CONFIG_HOME', 'MISE_CONFIG_DIR', 'MISE_GLOBAL_CONFIG_FILE', 'MISE_DATA_DIR', 'MISE_STATE_DIR', 'MISE_CACHE_DIR', 'MISE_OFFLINE'
$saved = @{}
foreach ($n in $names) { $saved[$n] = [Environment]::GetEnvironmentVariable($n, 'Process') }
try {
  foreach ($n in 'XDG_CONFIG_HOME', 'MISE_CONFIG_DIR', 'MISE_GLOBAL_CONFIG_FILE') { Remove-Item "Env:\$n" -ErrorAction Ignore }
  $env:USERPROFILE = $renderedHome; $env:HOME = $renderedHome
  $env:MISE_DATA_DIR = "$scratch\data"; $env:MISE_STATE_DIR = "$scratch\state"
  $env:MISE_CACHE_DIR = "$scratch\cache"; $env:MISE_OFFLINE = '1'
  $json = mise -C $scratch config ls --json
  $miseRc = $LASTEXITCODE
  $json
  "rc=$miseRc"
} finally {
  foreach ($n in $names) { if ($null -eq $saved[$n]) { Remove-Item "Env:\$n" -ErrorAction Ignore } else { Set-Item "Env:\$n" $saved[$n] } }
  Remove-Item -Recurse -Force -LiteralPath $scratch
}
```

After applying to a real home, `mise -C "$HOME" config ls` and
`mise -C "$HOME" ls --current` show what mise resolved.

#### Verify agent-device and its launcher

Compare managed lists and rendered bytes for all three profiles against the
expected changes. Check Windows preservation with a separately seeded unrelated
mobile guide. On the work Mac, check that these remain unchanged:

- Work-only instructions in both agreements
- Git identity and signing settings
- Skill lockfile

When extending support from the private Mac alone to both Macs, require exactly
five changed outputs on `pbmb` relative to that earlier release:

- `~/.config/mise/config.toml`
- `~/.agents/AGENTS.md`
- `~/.codex/AGENTS.md`
- `~/.agents/docs/index.md`
- `~/.agents/docs/mobile-devices.md` (newly managed)

Require unchanged output on `axmb` and `axpc` for that migration.

Both Macs declare the same tool entry:
`npm:agent-device` has both `version = "latest"` and `node = "latest"`.
The shared Node definition and project Node selection remain unchanged.

Use an isolated scratch HOME and mise data/state/cache to install just the
rendered Node and CLI declarations with a bare install, following the machine
agreement's scratch-state exception. Save resolved versions and inspect the
actual executable launcher. Under a competing project Node require that the
launcher runs the resolved latest Node and the project retains its own Node.
Check installed CLI help against its versioned upstream contract. Keep this
exact installation through device verification, then remove scratch resources.
Do not apply candidate configuration or install into the real tool store.

### Codex preferences and local state

Use the [scratch setup](#render-a-machine-in-a-scratch-home) for each machine.
Use synthetic values only: never copy real Codex files, previews, logs or errors
into scratch evidence. Real-home operations instead follow the
[private preflight](../../installation/install-command.md#privately-preview-codex-configuration).
An empty input and a populated input must both resolve the named machine
blocks through `includeTemplate` and produce valid TOML. Parse with an available
TOML parser, such as Python 3.11+ `tomllib`; a missing parser is an environment
limit to report. Run these checks:

1. Render a fresh home with the [scratch sequence](#render-a-machine-in-a-scratch-home).
   Confirm these results:

   - The managed list has twenty-five files on each Mac and twenty-three on `axpc`.
   - `.codex/config.toml`, which carries the Codex preferences, and
     `.codex/AGENTS.md`, the copy of the machine agreement, are the only Codex
     files in the list.
   - No project or hook trust was seeded.
   - No connector approval was seeded.
   - Unrelated Codex files remain untouched.
   - The macOS file mode is `0600`.
   - Verification succeeds and the final diff is empty.

2. Seed populated synthetic TOML with these per-machine records:

   - Notifications and plugin options.
   - Marketplaces and nested MCP environment values.
   - Connector approvals and hooks.
   - Local skills and unrelated application state, including onboarding markers.
   - `[tui]` with `fullscreen_transcript = true`, `alternate_screen = "always"` and `sidebar_width_percent = 50`.

   Preview and apply the result. Compare common preferences with
   [the configuration contract](../../profiles.md#codex-preferences-and-local-state)
   and confirm each machine retains only its own local values. Expect
   `fullscreen_transcript = false` and `alternate_screen = "never"` under `[tui]`
   for every input, and a seeded `sidebar_width_percent` kept as it was. Check
   these formatting properties, then reapply and expect no change:

   - Ordinary tables in the specified section order.
   - Exactly one blank line between sections.
   - No empty sections or inline tables.

3. Seed these project records:

   - Every eligible trusted project.
   - An unlisted trusted sibling.
   - An explicit untrusted child under a trusted parent.

   Expect nine trusted entries for `axmb`, one for `pbmb` and two for `axpc`.
   Retain the parent and denial; remove the sibling's trust. Exercise these
   path cases:

   - Omitted entries and literal tilde keys.
   - Eligible native Windows backslash paths with ASCII case variations.
     Test both drive and UNC destinations with forward slashes in
     `.chezmoi.destDir`. Expect both native trust keys to survive.
   - Trusted Unicode near-matches such as `reposİtory`, which must be rejected.
   - Trusted forward-slash drive aliases, which must be rejected.
   - Explicit untrusted records with any spelling above, which must survive.

   A Unix scratch home with a Windows OS override uses the Unix destination
   root; that render does not establish native Windows path behavior. Missing
   or deleted entries remain absent.

4. Remove a connector approval and a hook trust record. Apply again and confirm
   both remain absent. Seed `features.memory_tool = false`; expect only canonical
   `features.memories = true` for that feature. Confirm these obsolete or default
   preferences are omitted:

   - Both `personality` and `features.personality`, plus JS REPL preferences.
   - Default service tier.
   - Both memory flags under `[memories]`. Test each combination of
     `generate_memories` and `use_memories` with each flag absent, `true`
     or `false`. Every apply restores both enabled defaults.
   - The status color flag.
   - Empty font overrides.

5. Supply each invalid or conflicting input separately:

   - Malformed TOML, including NBSP-only input.
   - `default_permissions = ":danger-full-access"`.
   - `default_permissions = ":read-only"`.

   Expect failure and a byte-identical destination after each attempted apply.
   Do not capture real errors.

6. Exercise the [private preview procedure](../../installation/install-command.md#privately-preview-codex-configuration)
   in scratch with a synthetic MCP environment marker. Complete each phase in
   the documented order:

   - Save a private backup and preview snapshot.
   - Capture raw output only inside the private scratch directory.
   - Remove an approval after preview; confirm the immediate byte comparison
     fails and apply is withheld.
   - Take a new snapshot and repeat preview.
   - Compare immediately before applying once; confirm the approval stays absent.
   - Verify before resuming simulated writers.
   - Confirm the final file retains the marker and sanitized evidence excludes it.

   Check both presence transitions and the inspection stop:

   - Present-to-absent input requires a new preview.
   - Absent-to-present input requires a new preview.
   - Unavailable private inspection or exclusive access stops without apply.

Inspect the public source diff for private values, and [remove scratch
inputs and outputs](#remove-a-scratch-directory). These checks establish
procedure and rendered settings only. Live power management and installed
plugin availability are outside scope. Native Windows paths and ACLs require
the [post-merge handoff](../post-merge-application.md#hand-off-the-other-machines).

### Agreement text

For the mobile-device guide, keep raw device evidence local and run this checklist:

- Parse every `bash` fence with `bash -n` and read the rendered guide on both Macs.
  Check fixed selections against installed definitions: iPhone 18 Pro and iPad
  (A16), iOS 27.2; official `pixel_10_pro`, Command-line Tools 24.0, Android 17
  API 37.0 Google APIs arm64-v8a. Check project, issue and machine names and
  checkout-only links with the explicit Mac guide checks below.
- Exercise first creation, reuse, unmatched records, duplicate/busy targets,
  interrupted creation and missing prerequisites with disposable inventories.
  Confirm errors from the AVD-name search cannot authorize creation.
- Exercise missing, empty, malformed, symlinked and different AVD instance
  markers, plus known copies. Require unchanged records and no device operation.
- Exercise claim contention and each occupied emulator port separately, including
  an empty inventory/record store. Require no AVD creation or boot. Reject all
  documented Android location and adb-server overrides before Android operations.
  Inject `lsof` status 1 with diagnostics and a failed process inventory; both
  must stop before creation or boot. Cover `ANDROID_SDK_HOME`,
  `ANDROID_PREFS_ROOT`, `TEST_TMPDIR` and inconsistent `ANDROID_SDK_ROOT`.
  Provide a competing emulator/qemu process with the exact AVD token but no
  records or files; require no creation. Repeat before boot, and confirm the
  checking shell/awk command and an unrelated AVD do not block it.
- Exercise the adb-server preflight with no listener, the selected compatible
  server, an incompatible protocol, an unknown executable and query errors.
  Require every unsafe case to stop before a server-using adb call, including
  fresh-shell recovery, without replacing the shared server.
- Exercise hung simulator boot/status, Android readiness and screenshot retries.
  Hang each process/start-time/command and lsof identity/port/holder probe too.
  Confirm calls and pauses obey their shared deadlines, query timeouts prevent
  device mutation, and records survive.
- Recover in a fresh shell using the original independently retained token/work
  path and helper-only blocks. Verify missing or mismatched evidence stops
  cleanup; compare preserved initial inventories and setting originals afterwards.
  Confirm Apple cleanup skips `Shutdown`, shuts down only `Booted` or `Booting`,
  and stops on unknown states or a failed state query.
- Use disposable command substitutes for app installation, launch, interaction,
  logs and connection cleanup. Replace a reverse mapping's host endpoint and
  confirm cleanup leaves it intact. Check the `install -t` example for a
  test-only APK.
- In fixtures only, exercise live and dangling XCTestDevices links, an absent
  main path plus a backup directory/link/other entry, and inconclusive path
  inspection. Require both paths unchanged and no daemon start.
- Seed foreign/unidentifiable daemons across state directories, an unrelated
  stale host claim, and pending IME recovery without a claim. Read both normal
  and stale JSON status through explicit unpinned config: an empty stale
  `.data.claims` cannot prove no live owner; inspect `.data.devices` too. Require zero
  starts, replacements or stops and unchanged claims/recovery records, even
  when the requested platform is iOS. Cover legacy whole-set and per-device
  guard contention; fresh-shell recovery must reject a different owner and handle
  interruption before CLI config exists. Check override rejection before status,
  jq-generated iOS/Android device pins, Android allowlist/testIme defaults,
  platform-specific flags, wrapper deadlines and retention of its required guard.
  Reject wrong kind/guard in both platform selectors before provisioning/marker
  writes. Inject an incompatible PATH adb and absent/decoy inherited package
  variables; native paths must use the verified absolute adb and retained bundle.
  Exercise both Apple boot routes with missing/pre-existing/new helpers, requiring
  pre-helper inventory and a proven post-close cleanup route before cold CLI use.
- Simulate a late accessibility write during close for absent, disabled and
  enabled originals. Require restoration only after runner teardown and fresh
  ownership checks. Reject Android settings that match before shutdown but
  differ on cold boot; retain all private evidence on uncertainty.
- Using the exact scratch-installed launcher, boot and claim all three dedicated
  devices, launch an app, inspect and interact from compact current snapshots,
  capture/read a local PNG and close. Native creation and exact-port Android
  boot remain guarded. Use app-less CLI open first where safe; choose the iOS
  boot path before any runner/helper setting change.
- While each original session remains usable, open the exact ID under a different
  session from another workspace. Require JSON `DEVICE_IN_USE` with matching
  live owner/target and `DEVICE_CLAIM_LIVE_OWNER` across daemons. Timeout,
  uncertain ownership and pending recovery do not prove contention.
- On each target use the ordinary OS software keyboard, with Android
  `--no-test-ime`, to compose `にほん`, choose `日本` and read back committed text
  as separate observations. Use full JSON snapshots without `-i` for current
  keyboard rectangles and viewport
  coordinates; inspect underlined composition, choose the candidate, and read
  focused committed text plus screenshot without requiring a clearing-field blur.
  Restore the recorded original keyboard/layout selection and remove only added
  layouts.
  Finished text insertion cannot substitute. If normal
  input fails, diagnose, compare alternatives and obtain the owner's decision
  before any workaround or completion claim.
- Require all owned targets shut down, no remaining CLI claim, unrelated
  identities/states unchanged, and every temporary setting restored (including
  original absence). Stop remaining test daemons and remove scratch resources
  after their last use; inspect only recorded own artifacts outside the daemon
  state, never sweep shared agent-device caches. Keep raw evidence private and
  report only sanitized per-target results and limits. These checks establish virtual-device evidence,
  never physical-device or application regression testing.

#### Restore and verify mobile devices

Run these steps in order, retaining the native guard:

1. Save complete keyboard/accessibility/NSGlobalDomain originals and app
   inventories before helper use. Native iOS exports follow boot and precede CLI
   open. Cold CLI iOS must first prove app-less open and capture `listapps`
   before a runner; choose native preboot if post-close restoration or helper
   removal needs a running device. Reuse Android `$work/packages.before.txt`.
2. Restore in-session changes and close; independently verify claim release,
   shutdown results and final runner exit, stopping only the verified test daemon
   if required. Compare complete keyboard/accessibility domains and relevant
   global keys. Restore attributable differences with original types/absence,
   skipping delete for an already absent key and preserving unrelated OS caches.
3. Compare inventories and remove only newly added verified runner/snapshot
   helpers through checked, bounded native commands. Preserve pre-existing
   helpers. App-build removal needs the independently retained bundle plus
   matching install/absence/cleanup-authority evidence in normal and fresh shells;
   missing or inherited identifiers never authorize uninstall.
4. Verify shutdown and persistence. On iOS compare backing plists with `plutil -p`.
   On Android allow settings writes to settle, shut down, repeat identity/claim/
   port/server checks, cold-boot the same AVD with `-no-snapshot`, compare originals
   before helper/app use, and shut down again.

#### Check shared agreement text

Check for work-only names in the applied scratch files on private machines.
Run this block on each profile. It defines the helper for later checks and
skips the private-machine check on `pbmb`.

```bash
check_absent() {
  query_rc=0
  grep "$@" || query_rc=$?
  case "$query_rc" in
    1) echo 'clean (grep status 1)'; return 0 ;;
    0) echo 'unexpected match (grep status 0)'; return 1 ;;
    *) echo "query error (grep status $query_rc)"; return 2 ;;
  esac
}
if [ "$machine" != pbmb ]; then
  check_absent -nE 'parsable|pbmb|caisoftware|PBRNR|PBESC' \
    "$check_home/.agents/AGENTS.md" \
    "$check_home/.agents/docs/rex.md" \
    "$check_home/.agents/docs/rex-naming.md" \
    "$check_home/.agents/docs/installing-tools.md" \
    "$check_home/.agents/docs/github-waits.md" \
    "$check_home/.agents/docs/mise-disposable-directories.md" \
    "$check_home/.agents/docs/codex-questions.md"
fi
```

Expect `clean` on both private machines and no output on `pbmb`.
A match or a read error fails the check.

With the same scratch setup, check the deployed mobile-device guide on both Macs. No output
from these searches is the passing result:

```bash
if test "${target_os:?Run the scratch setup first}" = darwin; then
  mobile_guide="$check_tmp/mobile-devices-rendered.md"
  chezmoi "${check_args[@]}" cat "$check_home/.agents/docs/mobile-devices.md" > "$mobile_guide" || exit "$?"
  grep -nE 'parsable|pbmb|caisoftware|PBRNR|PBESC' "$mobile_guide" || { test "$?" = 1 || exit 1; }
  grep -nE 'axmb|axpc|pbmb|axross|dotfiles|#[0-9]' "$mobile_guide" || { test "$?" = 1 || exit 1; }
  awk '{
    line=$0
    gsub(/\]\(~\/\.agents\/docs\/[^)]*\)/, "", line)
    gsub(/\]\(https?:\/\/[^)]*\)/, "", line)
    if (line ~ /\]\([^)]*docs\//) print NR ":" $0
  }' "$mobile_guide"
fi
```

Run the mobile guide checks in the shell that ran
[the scratch setup](#render-a-machine-in-a-scratch-home). Its `$target_os`
selects both Mac profiles and skips the excluded Windows target.
Also confirm that the two agreement copies are
identical (`cmp`), that `CLAUDE.md` starts with the `@~/.agents/AGENTS.md` import on its first line, and that every
skill link in the rendered text is a home-relative path. `rex.md`, `rex-naming.md` and
`mise-disposable-directories.md` are templates with an OS branch, so also read
each rendered file for `axmb` (Bash/Zsh blocks in the Rex guides, POSIX shell
blocks in `mise-disposable-directories.md`) and for `axpc` (PowerShell blocks). The
`Sessions and Subagents` section is at most 3,072 bytes, measured from its
heading to the next heading in the rendered agreement:

```bash
chezmoi "${check_args[@]}" cat "$check_home/.agents/AGENTS.md" |
  awk '/^## Sessions and Subagents/{f=1} f&&/^## /&&!/^## Sessions and Subagents/{exit} f' | wc -c
```

Measure exactly one nonempty disposable-directory core and require at most
1,536 UTF-8 bytes on every profile. Missing, repeated or empty sections fail
rather than reporting a misleading zero:

```bash
check_disposable_core() {
  python3 - "$1" <<'PY'
from pathlib import Path
import re
import sys

lines = Path(sys.argv[1]).read_bytes().splitlines(keepends=True)
heading = b"### Disposable-directory read triggers"
starts = [i for i, line in enumerate(lines) if line.rstrip(b"\r\n") == heading]
if len(starts) != 1:
    sys.exit("expected exactly one disposable-directory core heading")
start = starts[0]
end = next((i for i in range(start + 1, len(lines))
            if re.match(rb"^#{1,3} ", lines[i])), len(lines))
if not b"".join(lines[start + 1:end]).strip():
    sys.exit("disposable-directory core is empty")
size = len(b"".join(lines[start:end]))
if size > 1536:
    sys.exit("disposable-directory core exceeds 1536 bytes")
print(f"disposable-directory core: {size} bytes")
PY
}
check_disposable_core "$check_home/.agents/AGENTS.md" || exit "$?"
wc -c "$check_home/.agents/AGENTS.md" AGENTS.md
```

With the function still defined, exercise its rejection paths in the same
scratch directory. Fixture generation must succeed. Each rejection must have
status 1 and exactly its expected reason; read failures, Python errors and
unexpected output fail the check. The valid render must pass:

```bash
python3 - "$check_tmp" <<'PY' || exit "$?"
from pathlib import Path
import sys

root = Path(sys.argv[1])
heading = "### Disposable-directory read triggers\n"
fixtures = {
    "missing": "## Other\ntext\n",
    "multiple": (heading + "text\n") * 2,
    "empty": heading + " \n## Next\n",
    "oversized": heading + "x" * 1537 + "\n",
}
for name, text in fixtures.items():
    (root / f"core-{name}.md").write_text(text, encoding="utf-8")
PY
for fixture in missing multiple empty oversized; do
  case "$fixture" in
    missing|multiple) expected='expected exactly one disposable-directory core heading' ;;
    empty) expected='disposable-directory core is empty' ;;
    oversized) expected='disposable-directory core exceeds 1536 bytes' ;;
  esac
  fixture_rc=0
  fixture_output=$(check_disposable_core "$check_tmp/core-$fixture.md" 2>&1) || fixture_rc=$?
  if [ "$fixture_rc" -ne 1 ] || [ "$fixture_output" != "$expected" ]; then
    printf 'unexpected fixture result: %s rc=%s\n%s\n' "$fixture" "$fixture_rc" "$fixture_output"
    exit 1
  fi
done
check_disposable_core "$check_home/.agents/AGENTS.md"
```

The whole rendered agreement is at most 32,768 bytes on each of the three
machines. That is Codex's 32 KiB `project_doc_max_bytes` default, which also
counts the repository's own files ([why the agreement stays short](../ai-agents/child-sessions.md#why-the-agreement-section-is-short));
report the combined figure, which is not limited here, and measure again after
any rebase:

```bash
chezmoi "${check_args[@]}" cat "$check_home/.agents/AGENTS.md" | wc -c
```

The deployed procedures name no project, issue or machine and link no page under
`docs/`, as [Choose the owner](../documentation.md#choose-the-owner) requires.
Check the naming, installation, GitHub wait, disposable-directory and Codex
reply guides on all three machines, using the helper defined above.
The link check saves grep output before filtering permitted home-relative links
so a failed read cannot become a clean result. Extract links individually so
a permitted link cannot hide another link on the same line.

```bash
check_absent -nE 'axmb|axpc|pbmb|axross|dotfiles|#[0-9]' \
  "$check_home/.agents/docs/rex-naming.md" \
  "$check_home/.agents/docs/installing-tools.md" \
  "$check_home/.agents/docs/github-waits.md" \
  "$check_home/.agents/docs/mise-disposable-directories.md" \
  "$check_home/.agents/docs/codex-questions.md" && {
  query_rc=0
  doc_links=$(grep -ohE '\]\([^)]*docs/[^)]*\)' \
    "$check_home/.agents/docs/rex-naming.md" \
    "$check_home/.agents/docs/installing-tools.md" \
    "$check_home/.agents/docs/github-waits.md" \
    "$check_home/.agents/docs/mise-disposable-directories.md" \
    "$check_home/.agents/docs/codex-questions.md") || query_rc=$?
  if [ "$query_rc" -eq 0 ]; then
    check_absent -vF '](~/.agents/docs/' <<< "$doc_links"
  elif [ "$query_rc" -eq 1 ]; then
    echo 'clean (no docs links)'
  else
    echo "query error (grep status $query_rc)"
    (exit "$query_rc")
  fi
}
```

Expect `clean` from both checks. Treat every match or query error as a failed
check and resolve it before proceeding.

For `codex-questions.md`, verify that each rendered guide matches the source
byte for byte and its home-relative skill and reference paths and named sections resolve in the
installed global set. Follow the conditional route in both agreements. Codex
reads the guide at every session start after Professional Behavior and Effective
Data Querying, including read-only work, and re-reads after context loss before
asking again. Other hosts can skip it. Claude keeps its import and mechanism.
Follow the project's Codex route through Host delivery to the active exception
register and both named Loop clauses.

Check each reply path:

- A matching answer releases only the work it settles.
- A partial answer without a lost prompt preserves answers and keeps the live prompt pending.
- A partial answer with a lost remaining prompt recovers only outstanding applicable items.
- Unrelated input and timeout trigger a recheck without resending a live prompt or supplying approval.
- Cancellation and changed instructions trigger reassessment without supplying an answer.
- A failed or unavailable wait leaves pending decisions unresolved at handoff.
- A forced handoff preserves an answer route for outstanding questions.
- Optional and synchronous questions follow their usual rules.
- Agents without a human channel and waits for machine events stay outside this procedure.

These are document checks. Report observed live controls separately and do not
infer them from rendering.

`rex.md` and `rex-naming.md` embed Bash/Zsh and PowerShell scripts; `mise-disposable-directories.md`
embeds POSIX shell and PowerShell scripts. These procedures are their only callers, so
check that each parses. Do it for
a macOS render and a Windows render: run the [setup
block](#render-a-machine-in-a-scratch-home) once with `axmb`/`darwin` and once
with `axpc`/`windows`, and run the block below in the shell of each setup. It
extracts the fenced `sh` blocks (macOS) or `powershell` blocks (Windows) of each
document into its own new directory under the scratch directory the setup
printed. It checks rendering and extraction separately, rejects unsupported
fence languages and requires the expected count for every guide before parsing.
Only the Rex child guide also has one non-executable `text` fence; require
exactly that count and zero `text` fences in the other guides.
The expected counts are Rex child 8, naming 6 on macOS or 7 on Windows,
installation 0, GitHub waits 0 and disposable directories 11: totals 25 and 26.
A zero is valid only for the two documented zero cases; empty extraction of a
scripted guide fails. Use a fresh scratch setup for another extraction attempt:

```bash
if [ "$target_os" = windows ]; then doc_lang=powershell doc_ext=ps1; else doc_lang=sh doc_ext=sh; fi
for doc in rex rex-naming installing-tools github-waits mise-disposable-directories; do
  case "$doc" in
    rex) expected=8 ;;
    rex-naming) if [ "$target_os" = windows ]; then expected=7; else expected=6; fi ;;
    installing-tools|github-waits) expected=0 ;;
    mise-disposable-directories) expected=11 ;;
  esac
  doc_blocks="$check_tmp/$doc-blocks-$target_os"
  mkdir "$doc_blocks" || exit "$?"
  doc_render="$check_tmp/$doc-rendered.md"
  chezmoi "${check_args[@]}" cat "$check_home/.agents/docs/$doc.md" > "$doc_render" || exit "$?"
  python3 - "$doc_render" "$doc_blocks" "$doc_lang" "$doc_ext" "$expected" <<'PY' || exit "$?"
from pathlib import Path
import hashlib
import json
import sys

source, destination, language, extension, expected = sys.argv[1:]
blocks = []
body = None
kind = None
text_count = 0
for line in Path(source).read_text(encoding="utf-8").splitlines(keepends=True):
    fence = line.rstrip("\r\n")
    if body is not None:
        if fence == "```":
            if kind == language:
                blocks.append("".join(body))
            else:
                text_count += 1
            body = None
        else:
            body.append(line)
    elif fence.startswith("```"):
        kind = fence[3:]
        if kind not in (language, "text"):
            sys.exit("unsupported fence: " + fence)
        body = []
if body is not None:
    sys.exit("unclosed fence")
expected_text = 1 if Path(source).name == "rex-rendered.md" else 0
if text_count != expected_text:
    sys.exit("unexpected text fence count")
if len(blocks) != int(expected):
    sys.exit(f"unexpected block count: {source}: {len(blocks)} != {expected}")
manifest = {}
for number, block in enumerate(blocks, 1):
    if not block.strip():
        sys.exit("empty script block")
    name = f"block-{number:02d}.{extension}"
    data = block.encode("utf-8")
    (Path(destination) / name).write_bytes(data)
    manifest[name] = hashlib.sha256(data).hexdigest()
written = list(Path(destination).glob(f"*.{extension}"))
if len(written) != int(expected):
    sys.exit("extracted file count differs from expected count")
(Path(destination) / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
print(f"{Path(source).name}: {len(written)} blocks")
PY
done
```

Before either parse loop, define this helper in the same shell invocation as
the loop. It requires the exact per-guide files and extraction hashes, including
the documented zero cases. Missing, partial, extra or unreadable inputs fail
before parsing; the totals are 25 on macOS and 26 on Windows:

```bash
check_extracted_files() {
  python3 - "$check_tmp" "$target_os" <<'PY'
from pathlib import Path
import hashlib
import json
import sys

root, target = sys.argv[1:]
if target not in ("darwin", "windows"):
    sys.exit("unsupported parse target")
extension = "ps1" if target == "windows" else "sh"
counts = {"rex": 8, "rex-naming": 7 if target == "windows" else 6,
          "installing-tools": 0, "github-waits": 0, "mise-disposable-directories": 11}
if {p.name for p in Path(root).glob(f"*-blocks-{target}")} != {f"{g}-blocks-{target}" for g in counts}:
    sys.exit("unexpected extraction directories")
for guide, count in counts.items():
    directory = Path(root) / f"{guide}-blocks-{target}"
    names = {f"block-{i:02d}.{extension}" for i in range(1, count + 1)}
    if {p.name for p in directory.iterdir()} != names | {"manifest.json"}:
        sys.exit(f"unexpected extracted files: {guide}")
    manifest = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))
    if not isinstance(manifest, dict) or set(manifest) != names:
        sys.exit(f"unexpected extraction manifest: {guide}")
    for name in names:
        data = (directory / name).read_bytes()
        if not data.strip() or hashlib.sha256(data).hexdigest() != manifest[name]:
            sys.exit(f"partial or changed extracted input: {guide}/{name}")
print(f"validated {sum(counts.values())} extracted files")
PY
}
```

On `darwin`, run `bash -n` and `zsh -n` on every extracted file across all
guide directories, including the currently empty installation and GitHub wait
directories. An unmatched glob is skipped:

```bash
check_extracted_files || exit "$?"
syntax_rc=0
for f in "$check_tmp"/*-blocks-"$target_os"/*.sh; do
  [ -f "$f" ] || continue
  bash -n "$f" && zsh -n "$f" || { echo "syntax error: $f"; syntax_rc=1; }
done
(exit "$syntax_rc")
```

On `windows`, parse every extracted file across the same guide directories
with the PowerShell parser, skipping an unmatched glob. That needs the `pwsh`
that mise installs (`mise where powershell`, after the trust check for the
checkout). The global mise config declares powershell only for `axpc`, so on a
Mac the check works only if powershell is installed there. The block below
checks `mise where powershell` first. When it fails, the block prints `unchecked`
and parses nothing: report the PowerShell blocks as unchecked, not as parse
errors.

```bash
check_extracted_files || exit "$?"
syntax_rc=0
if pwsh_home=$(mise -C "$PWD" where powershell); then
  for f in "$check_tmp"/*-blocks-"$target_os"/*.ps1; do
    [ -f "$f" ] || continue
    "$pwsh_home/pwsh" -NoProfile -Command '& { param($f)
      try {
        $text = Get-Content -Raw -LiteralPath $f -ErrorAction Stop
        $errors = $null
        [void][System.Management.Automation.Language.Parser]::ParseInput($text, [ref]$null, [ref]$errors)
        if ($errors.Count) { $errors | ForEach-Object { "$f`: $_" }; exit 1 }
      } catch { Write-Error $_; exit 1 }
    }' "$f" || { echo "parse error: $f"; syntax_rc=1; }
  done
else
  echo "unchecked: powershell is not installed, so the PowerShell blocks were not parsed"
  syntax_rc=2
fi
(exit "$syntax_rc")
```

No `syntax error` or `parse error` line is the passing result for the render's
loop, and an `unchecked` line is not a pass. Parsing does not run the scripts,
so it is not evidence that they behave as written; the Windows form stays
unverified until a native run. When both renders are done, [remove the scratch
directories](#remove-a-scratch-directory) that hold them.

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
second run must not add a second line. A scratch `HOME` works; print its path
when you create it, as [Remove a scratch
directory](#remove-a-scratch-directory) says. With mise
2026.12.6 on `axmb` on 2026-12-14, the hook exited 0 twice and wrote the shims
activation line once under `env -i` with a scratch `HOME`, scratch `MISE_*_DIR`
values, `MISE_OFFLINE=1`, stdin from `/dev/null` and a working directory outside
the scratch home, with the old `~/mise.toml` layout and with the new
`~/.config/mise/config.toml` one. Run it that way, with a timeout, so the real
mise state stays untouched, and stop any process still running from the scratch
directory (`pgrep -f` with its path) before
[removing it](#remove-a-scratch-directory), because `timeout` does not reach
orphaned children.

### Skill sets and lockfiles

Check skill-set overlap with the selected generated global lockfile and the
project lockfile, `skills-lock.json`. Nine skills are in both sets by design;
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

### Deployed guide collection

Verify each profile's clean applied `~/.agents/docs/` as a separate OKF 0.3
bundle. Use a clean home for this check. Test preservation of unrelated excluded
files separately so they do not become part of the bundle under inspection.
The index lists seven guides on each Mac and six on `axpc`. Confirm
that each index destination is managed, each managed guide is reached, and no
excluded guide is listed. The agreement's index link is optional on both copies.

Prepare the pinned validator once with [Check the docs](../documentation.md#check-the-docs).
Retain `validator_tmp` and use the scratch render's `check_home` for each profile:

```sh
PATH="$validator_tmp/venv/bin:$PATH" node "$validator_tmp/scripts/check-docs.mjs" --validator "$validator_tmp/venv/validate-okf-v0.3.py" "$check_home/.agents/docs"
```

Require exit 0 and zero errors, without `--source-root`. The check runs offline
after setup. Confirm the installed destinations and Procedure types separately.
A format check cannot decide whether a link answers the reader's question.
Compare existing headings and fenced examples with the pre-change render.
Follow these routes from the index and their original agreement callers:

- Check ordinary Rex naming with its platform prerequisites, then child identity, launch failure, location recovery and cleanup. After an interrupted launch with duplicate names, require reconciliation of full session/window/block IDs before retrying; uncertainty stops.
- Check installation triggers before mise, shims, unknown commands and declaration edits, on discovering a missing required command or a needed lazy tool, and before temporary tool use outside mise without installation. Trace project/global additions, lazy/task tools, failure and cleanup without changing their obligations. An optional query in an untrusted linked worktree still reads the disposable procedure and takes a bounded fallback without asking for or granting trust.
- Check GitHub listener eligibility, attachment/reconnect gaps, timeout 8, other failures, subscription reuse and unsupported-event polling.
- Check mise eligibility, the child worktree exclusion, handback and cleanup.
- Check Codex live prompts, partial replies, lost controls and handoff.
- Check mobile prerequisites, ownership checks and recovery on both Macs.

Open each external citation from the delivered guide and verify its pinned
revision and cited file. Open literal installed prerequisite paths and their
named sections. Their runtime availability is separate from offline bundle
links. Keep all mandatory reads, authority and stop conditions intact. Report
live controls, native Windows and device evidence separately.
Remove every scratch directory after its last check, including the validator
setup directory, as [Remove a scratch directory](#remove-a-scratch-directory)
describes.

### Documentation

After a documentation change, run the whole-root check in [documentation
maintenance](../documentation.md#check-the-docs). Follow representative
questions from the root index through the changed pages. Include maintained
callers outside `docs/`, such as `AGENTS.md`, `README.md` and the pull request
template, in local path and fragment checks; inspect bare path references too.

When moving delivery procedures, compare the pre-change revision's complete
heading list with the retained routes. Compare every moved operational section
with its new owner. Account for required link and positional-reference repairs;
map every other edit to its governing authority, including warranted
reconciliations. Reject unexplained differences. Inventory every fenced example
by language, order and body hash before and after the move, and require exact extraction coverage before parsing.
Check all extracted `sh` and `bash` examples with `bash -n` and `zsh -n`.
Parse all `powershell` examples with the PowerShell parser under
[the installed-runtime and unchecked rules](#check-shared-agreement-text).
Parsing these real-home examples does not execute their application commands
or establish native Windows behavior. Keep the extraction in the docs check's
scratch directory until its checks finish, then remove it using
[Remove a scratch directory](#remove-a-scratch-directory).

### Windows

On Windows, check Git Bash path conversion, mise command access, [PowerShell 5.1
and 7 startup](#check-the-powershell-profiles), SSH ACL and parsing, Claude junctions, and that the two
agreement files are regular files. These need a native Windows run; a render on
another OS cannot show them ([Windows evidence](./debugging-configuration.md#windows-evidence)).

## Remove a scratch directory

Remove each scratch directory a setup block printed by writing its path
literally; never remove it through the shell variable. A scratch directory holds
what a check needs outside the checkout: a scratch home with its config, state
and cache, or the docs check's installed validators. Each Bash block that
creates a scratch directory in this guide, in [Debugging
configuration](./debugging-configuration.md) and in [Check the
docs](../documentation.md#check-the-docs) prints the directory it creates on a
line such as
`Scratch directory: /private/var/folders/ab/cd1234/T/living-project-documentation.Q1w2E3r4`.
Each run prints a new one, so a session that ran setup blocks more than once has
several.

When every check that uses a directory has run, whatever the result, including
after a failed or interrupted run:

1. Copy the whole path after `Scratch directory:`, including any double slash such as `…/T//dotfiles-check.Ab12Cd34`.
2. Check the path. It lies under `${TMPDIR:-/tmp}` as the block wrote it, or under the directory `(cd "${TMPDIR:-/tmp}" && pwd -P)` prints (on macOS a `/private/var/…` form), and it ends in the block's `mktemp` prefix plus eight characters.
3. Remove it with the path written literally in single quotes, as a command of its own, not inside `sh -c` or `bash -c`.
4. Run the existence check. Expect `removed`; if it prints `still-there`, report the path.

For the example path above, remove it:

```sh
rm -rf '/private/var/folders/ab/cd1234/T/living-project-documentation.Q1w2E3r4'
```

Then check it is gone:

```sh
if [ -e '/private/var/folders/ab/cd1234/T/living-project-documentation.Q1w2E3r4' ]; then echo still-there; else echo removed; fi
```

Repeat for each printed directory. If the line is lost, for example to `tail`,
list the candidates with the prefix from the block's `mktemp` line, for example
`ls -ltd "${TMPDIR:-/tmp}"/dotfiles-check.*` (it prints an error when nothing
matches). Pick the one whose time matches your run and remove it by its literal
path; never remove the parent or a glob, which can hold other sessions'
directories. These blocks are procedures run step by step, so the removal is a
step of its own rather than part of the block.

A scratch directory you create yourself rather than through a block follows the
same rule. The scratch `HOME` and `MISE_*_DIR` for the session-start hook check
in [Claude settings, hooks and status
line](#claude-settings-hooks-and-status-line) are an example. Print its path
when you create it with `printf 'Scratch directory: %s\n' "<variable>"`, then
remove it by that literal path.

The path is written out because of Claude Code's permission check. In auto mode,
its [classifier](https://code.claude.com/docs/en/permission-modes#what-the-classifier-blocks-by-default)
blocks a recursive forced delete whose target is a shell variable it cannot
resolve. Claude Code's permission modes documentation says the block "clears
when you name the exact path being deleted".

A variable that the same command assigns from a directory-printing
substitution, such as `$(pwd)`, is a [critical-path
removal](https://code.claude.com/docs/en/permission-modes#other-targets-that-count-as-critical-paths).
The setup blocks assign from `mktemp` in an earlier command, so they fall under
the classifier rule above instead. The documentation's [rewrite guidance](https://code.claude.com/docs/en/permission-modes#rewrite-a-flagged-command)
gives a literal path as the remedy. In auto mode, an unanswered prompt for such a
removal times out and is denied ([time limits and
denials](https://code.claude.com/docs/en/permission-modes#time-limits-and-denials-in-auto-and-bypasspermissions-modes)).

In other modes a literal removal can be an ordinary approval prompt, which for a
background subagent [surfaces in the main
session](https://code.claude.com/docs/en/sub-agents#run-subagents-in-foreground-or-background).
In Claude Code v2.1.302 or later, a `claude -p` or Agent SDK run that sets no
permission mode denies a call that needs approval unless an allow rule, a hook
or another approval route approves it ([tool calls denied in `claude -p` and Agent SDK
runs](https://code.claude.com/docs/en/permission-modes#which-mode-a-non-interactive-run-starts-in)).

The removal also runs as a command of its own. The documentation's rule for
[removals inside nested commands and inline
scripts](https://code.claude.com/docs/en/permission-modes#removals-inside-nested-commands-and-inline-scripts)
matches what was observed on 2026-12-13 in Claude Code 2.1.340 in auto mode
([run-state record](https://github.com/axross/dotfiles/issues/24#issuecomment-7712543953)): a literal
`rm -rf` sharing a command line with `sh -c '<script>'` was refused with
"could not check the script for dangerous removals". That wording is the
observed message, which differs from the documented one.

Observed on 2026-12-13, in Claude Code 2.1.340 in auto mode: the check denied
two background subagents the removal of the docs check's scratch directory
through `$validator_tmp` ([run-state record of the
denial](https://github.com/axross/dotfiles/issues/24#issuecomment-7712076361)),
and on the same version a background subagent removed a directory under
`$TMPDIR` by its literal path without a prompt ([run-state record of the
probe](https://github.com/axross/dotfiles/issues/24#issuecomment-7681938683)).
After a Claude Code upgrade, re-check that a literal-path removal still runs. If
a literal removal is denied, stop and report the path left behind.

The maintainer rejected two alternatives: keeping the variable removal and
asking a person to approve it, because an unattended run has nobody to approve
it; and leaving the directory in place, because each docs check leaves its npm
packages and a Python virtual environment behind. This section does not cover
the PowerShell blocks' `Remove-Item` in [Check the PowerShell
profiles](#check-the-powershell-profiles) and in the Windows form of [TOML and
tool definitions](#toml-and-tool-definitions): the same classifier rule names
`Remove-Item -Recurse -Force $dir`, so those removals may be denied too; they
run on `axpc` and have not been checked there.

## Report what ran

A report of verification MUST state:

- each check that ran, with the machine and OS pair it covered and whether the OS was substituted;
- each failure, with its command and message, and what was changed in response;
- each check that could not run, and why (for example, no native Windows host, or no TOML parser), and what remains unverified as a result;
- that each scratch directory was removed (by the steps in [Remove a scratch directory](#remove-a-scratch-directory) or by a PowerShell block's own cleanup), or, if one remains, its path and why.

This repository has no CI beyond the post-push review, so these results are the
evidence that a change renders; the review does not replace them. A
change is reported to the maintainer as awaiting review with that evidence,
never as verified beyond what ran.

Back to [Testing](./index.md).
