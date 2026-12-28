---
type: Specification
title: Applying configuration
description: How chezmoi chooses this repository's source root and machine data, previews changes and applies configuration.
---

# Applying configuration

Chezmoi stores its checkout in `~/.local/share/chezmoi` by default on both
macOS and Windows. The root [`.chezmoiroot`](../../.chezmoiroot) contains
`config`, so only that subdirectory forms the deployed source state.
README, documentation and repository-local agent skills stay in the checkout.

## Initialize and select the machine

`chezmoi init https://github.com/axross/dotfiles.git` clones into the source
directory when it has no Git repository, then evaluates
[`config/.chezmoi.toml.tmpl`](../../config/.chezmoi.toml.tmpl).
The init template explicitly loads the registry from
`config/.chezmoidata/machines.json` with `include` and `fromJson`, because init
runs before ordinary source-state data is available. It asks for a machine
from the current OS's choices and writes `[data].machine` to local configuration.
During normal evaluation, that registry is available as `.machines`.
Reinitialization reuses the selected machine value. `chezmoi init --prompt` asks again.

The selected machine and OS must agree. An unknown machine or unsupported OS
stops template evaluation before deployment. [Machines and source layout](../profiles.md)
lists the supported combinations.

`chezmoi cd` opens a child shell in the source checkout. `exit` returns to the
calling shell. If a Git checkout already exists there, inspect its origin and
revision before initialization, because passing a URL does not replace it.

## Inspect and apply

These steps are for a person applying by hand. An agent applies only a merged
change, under [post-merge application](../contributing/post-merge-application.md#apply-a-merged-change-to-each-machine).

Use a private local terminal for previews that include settings. Before an
intended write, [prepare the affected settings files](#apply-settings-while-clients-are-running).
After initialization, run `chezmoi managed` and compare its paths with
the deployment inventory. Follow [Snapshot and preview](#snapshot-and-preview).
On a Mac, when the preview adds Simlock's files, do
[the checks before their first apply](./simlock.md#before-the-first-apply-on-a-mac).
A Mac that still has Simlock's old login service follows
[Switch a Mac](./simlock.md#switch-a-mac) instead, which has steps before the apply.
On `axmb`, before the first apply that places the `pm` command, do
[its path checks](#check-the-pm-command-paths-on-axmb).

Except on first setup, next run the comparison in [Switch a machine's global
skills](../contributing/ai-agents/install-skills.md#switch-a-machines-global-skills),
even if there is nothing to pull. When it finds a skill to install or remove, a
single apply is not enough: the steps of the switch take the place of `chezmoi
apply` below.

Then follow [Compare immediately before apply](#compare-immediately-before-apply).
In a switch, do so before each operation that can write either settings file.

Run `chezmoi apply` once in the private terminal, then immediately follow
[Verify immediately after apply](#verify-immediately-after-apply).
For an update from GitHub, use the [README sequence](../../README.md#apply-dotfiles-to-a-machine)
instead; its pre-pull check never applies configuration.

`managed` lists target paths. Confirm that only the [machine's deployment
list](../profiles.md#deployed-files) appears, especially when adopting a source
directory that already exists. `diff` includes content, type and POSIX mode
changes. `apply` writes configuration and may ask about an existing target
that changed locally. Resolve that difference before overwriting it.
`verify` exits successfully when managed destinations match the target state.
A second `diff` is empty after successful application.

The deployed Claude `.sh` files run when Claude invokes them. Chezmoi's
`.chezmoiscripts/` directory holds entries with `run_` that are executed by chezmoi during apply. This repository uses explicit commands for
Homebrew, WinGet, mise tool installation and skill installation. See [setup](../setting-up-a-machine.md)
for their order and prerequisites.

## Check the pm command paths on axmb

Chezmoi owns one global command, `pm`, on `axmb`: two files under
`~/.agents/skills/pm` and the relative link `~/.claude/skills/pm`. The other
entries beside them belong to the skills CLI. Run this check before the first
apply that places `pm` there, because an apply would replace, or silently adopt,
a file or link that something else put at those paths. A file whose content
already matches shows in no diff.

The check also stops on anything that would compete with the command or change
a directory the CLI fills:

- another `pm` in the Claude Code personal commands, or in the personal skills
  or Codex prompts;
- a `pm` entry in a global CLI lockfile;
- a `CLAUDE_CONFIG_DIR` that points away from `~/.claude`;
- `~/.agents/skills` or `~/.claude/skills` as a link, a non-directory or a mode
  other than `755`, or a umask other than `022`. Chezmoi manages both
  directories from this command's first apply and would reset their mode.

Run it in the environment that launches Claude Code and Codex, in Bash or Zsh
with `jq`:

```sh
(
  found=0
  stop() { found=1; printf 'stop: %s\n' "$*"; }

  for target in "$HOME/.agents/skills/pm" "$HOME/.claude/skills/pm"; do
    if [ -e "$target" ] || [ -L "$target" ]; then stop "$target exists"; fi
  done

  for codex in "$HOME/.codex" ${CODEX_HOME:+"$CODEX_HOME"}; do
    for target in "$codex/skills/pm" "$codex/prompts/pm.md"; do
      if [ -e "$target" ] || [ -L "$target" ]; then stop "$target exists"; fi
    done
  done

  if [ -d "$HOME/.claude/commands" ]; then
    hits=$(find -L "$HOME/.claude/commands" -name pm.md) || stop "cannot search $HOME/.claude/commands"
    [ -z "$hits" ] || stop "a personal Claude Code command is named pm: $hits"
  fi

  for dir in "$HOME/.agents/skills" "$HOME/.claude/skills" "$HOME/.codex/skills" \
    ${CODEX_HOME:+"$CODEX_HOME/skills"}; do
    if [ -d "$dir" ]; then
      hits=$(find -L "$dir" -name SKILL.md \( -path '*/pm/SKILL.md' -print -o \
        -exec grep -qE "^name:[[:space:]]*[\"']?pm[\"']?[[:space:]]*(#.*)?\$" {} \; -print \)) &&
        find -L "$dir" -name SKILL.md -exec cat {} + >/dev/null ||
        stop "cannot search $dir"
      [ -z "$hits" ] || stop "a skill named pm: $hits"
    fi
  done

  for lock in "$HOME/.agents/.skill-lock.json" \
    ${XDG_STATE_HOME:+"$XDG_STATE_HOME/skills/.skill-lock.json"}; do
    if [ -e "$lock" ] || [ -L "$lock" ]; then
      jq -e '.skills | has("pm") | not' "$lock" >/dev/null ||
        stop "$lock records pm or cannot be read"
    fi
  done

  if [ -n "${CLAUDE_CONFIG_DIR:-}" ] && [ "$CLAUDE_CONFIG_DIR" != "$HOME/.claude" ]; then
    stop "CLAUDE_CONFIG_DIR is $CLAUDE_CONFIG_DIR"
  fi

  case $(umask) in 022 | 0022) ;; *) stop "umask is $(umask)" ;; esac
  for dir in "$HOME/.agents/skills" "$HOME/.claude/skills"; do
    if [ -L "$dir" ] || { [ -e "$dir" ] &&
      { [ ! -d "$dir" ] || [ "$(/usr/bin/stat -f '%Lp' "$dir")" != 755 ]; }; }; then
      stop "$dir is not a plain directory of mode 755"
    fi
  done

  if [ "$found" = 0 ]; then echo clear; fi
)
```

Go on only when it prints `clear` and nothing else. Any other line, including an
error, stops the rollout on this machine. Do not move, delete or re-mode anything
to make the check pass. The owner decides what the existing content is and
reconciles it, and then the check runs again. Once chezmoi has placed `pm`, the
files and link at its two paths are its own.

## Edit configuration

Use `chezmoi cd` to edit the source, then inspect and apply the diff. Files in
home are generated outputs, so an application or `git config --global` can
change a destination without updating the source. `chezmoi status` and `diff`
show those changes.

For a static file, `chezmoi re-add <target>` can adopt its current contents.
For a template, edit the corresponding common or machine-specific source
using `chezmoi edit <target>` or its file inside the checkout.
On Windows, edit `~/.gitconfig.local` and `~/.ssh/config.local` for private
machine settings. `git config --global` writes the managed main file, so use
`git config --file "$HOME/.gitconfig.local"` when setting those local values.
Use `chezmoi edit "$HOME/.config/mise/config.toml"` to edit the source template
for mise, including the `axpc` additions. Its `.tmpl` extension avoids source
discovery by mise. A PowerShell profile change belongs in `config/.powershell/profile.ps1`
in the checkout, because `chezmoi edit` of a profile opens only its one-line
include template. `re-add` preserves template sources rather than replacing
them with home-side output, so it skips both profiles. See [chezmoi edit](https://www.chezmoi.io/reference/commands/edit/)
and [re-add](https://www.chezmoi.io/reference/commands/re-add/).

[Install and manage skills](../contributing/ai-agents/install-skills.md#record-a-global-lockfile)
owns adoption of the generated global lockfile. Capture its CLI changes before
a later apply. Ordinary directories preserve unmanaged children.

## Edit Codex configuration

Edit common preferences or the selected machine block in
`config/.chezmoitemplates/codex-config`; the entry source
`config/dot_codex/modify_private_config.toml` delegates through `includeTemplate`.
Do not `chezmoi add` or `re-add` the live Codex TOML: it contains private state.
Local integrations and approvals remain in the destination and are preserved by
the modifier, except that it replaces the whole `mcp_servers.rex-sessions`
table. Remove a local approval in Codex or the local file; a later apply
does not seed it again. Public preference edits belong in the shared source.
When the template sets or removes another key, add it to both copies of the
[public list](#compare-codex-configuration-without-showing-values).

Before a real preview, follow the procedure below. For development, use only
[synthetic scratch inputs](../contributing/testing/codex-checks.md#codex-preferences-and-local-state).

## Apply settings while clients are running

Claude Code and Codex may stay open during an apply. Both can save settings
while they run. Use this procedure whenever an operation can write
`~/.claude/settings.json` or `~/.codex/config.toml`, including a full apply.
For a targeted apply that writes neither file, these precautions add no backup
or shutdown requirement. Inspecting a file alone needs no recovery backup.

Avoid deliberate settings changes during the short apply and verification
window. The comparisons below detect many concurrent edits but provide no
atomic lock. A save between the last comparison and replacement can be lost
without detection. A backup holds only the state captured at that time.

For an agent, [post-merge application](../contributing/post-merge-application.md#apply-on-a-confirmed-machine)
owns authorization, drift decisions and masked inspection. It uses the same
snapshots and comparisons, keeping all file contents and diagnostics private.
The steps below do not authorize an apply. A person applying by hand uses a
private local terminal and reviews the full preview. Stop if that inspection
cannot be done privately.

### Load settings helpers

Define the functions for the machine's shell once. These blocks only define
functions. Select the target separately before using them. For an inspection
alone, return to the caller after loading the functions.

On macOS, use Bash or Zsh.

```sh
agent_settings_private() {
  local details owner acl
  owner=$(id -u) && [ ! -L "$1" ] && [ -r "$1" ] &&
    [ "$(stat -f '%u:%Lp' "$1")" = "$owner:$2" ] &&
    details=$(ls -lde "$1") && acl=$(printf '%s\n' "$details" | sed -n '2,$p') &&
    [ -z "$acl" ]
}
agent_settings_evidence() {
  local copy
  [ -d "$settings_backup" ] && agent_settings_private "$settings_backup" 700 || return 1
  for copy in state expected input; do
    if [ "$copy" = input ] && [ ! -e "$settings_backup/input" ] &&
      [ ! -L "$settings_backup/input" ]; then continue; fi
    [ -f "$settings_backup/$copy" ] &&
      agent_settings_private "$settings_backup/$copy" 600 &&
      shasum -a 256 <"$settings_backup/$copy" || return 1
  done
  [ -s "$settings_backup/expected" ]
}
agent_settings_state() {
  local parent access
  parent=$(dirname "$settings_target") || return 1
  while [ ! -d "$parent" ]; do
    { [ ! -e "$parent" ] && [ ! -L "$parent" ]; } || return 1
    [ "$parent" != / ] || return 1
    parent=$(dirname "$parent") || return 1
  done
  [ -r "$parent" ] && [ -x "$parent" ] || return 1
  [ ! -L "$settings_target" ] || return 1
  if [ -e "$settings_target" ]; then
    [ -f "$settings_target" ] && [ -r "$settings_target" ] || return 1
    access=$(ls -lde "$settings_target") || return 1
    shasum -a 256 <"$settings_target" &&
      stat -f '%u:%g:%Lp' "$settings_target" &&
      printf '%s\n' "$access" | sed -n '2,$p'
  else
    printf 'absent\n'
  fi
}
```

On Windows, use PowerShell.

```powershell
function Assert-SettingsAccess([string]$Path, [bool]$Directory) {
    $item = Get-Item -LiteralPath $Path -Force -ErrorAction Stop
    if ($item.PSIsContainer -ne $Directory -or
        ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'unsafe type' }
    $acl = Get-Acl -LiteralPath $Path -ErrorAction Stop
    $userSid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $allowed = @($userSid, 'S-1-5-18', 'S-1-5-32-544')
    $rules = $acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])
    if ($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -cne $userSid -or
        @($rules | Where-Object { $_.AccessControlType -eq 'Allow' -and
            $_.IdentityReference.Value -notin $allowed }).Count -gt 0) { throw 'unsafe access' }
}
function Get-SettingsEvidence {
    Assert-SettingsAccess $settingsBackup $true
    foreach ($name in 'state', 'expected', 'input') {
        $copy = Join-Path $settingsBackup $name
        if ($name -eq 'input' -and -not (Test-Path -LiteralPath $copy -ErrorAction Stop)) { continue }
        Assert-SettingsAccess $copy $false
        (Get-FileHash -Algorithm SHA256 -LiteralPath $copy -ErrorAction Stop).Hash
    }
}
function Get-AgentSettingsState {
    if (Test-Path -LiteralPath $settingsTarget -ErrorAction Stop) {
        $item = Get-Item -LiteralPath $settingsTarget -Force -ErrorAction Stop
        if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'unsupported target'
        }
        (Get-FileHash -Algorithm SHA256 -LiteralPath $settingsTarget -ErrorAction Stop).Hash
        (Get-Acl -LiteralPath $settingsTarget -ErrorAction Stop).Sddl
    } else { 'absent' }
}
```

### Back up settings before writing

[Load the settings helpers](#load-settings-helpers) first.
Identify every settings file the caller's apply can write. A full apply includes
both files. Work on one target at a time. Back up the first target, [render
its expected output](#snapshot-and-preview), [save its variables](#keep-both-targets-for-a-full-apply)
and check its input before selecting the next target. Repeat the sequence
for the second file. Review the complete diff only after both sets are saved.
Use a new owner-only directory per file outside the checkout and captured
logs. Keep every recovery copy
until the maintainer accepts the result. Never replace an older backup on retry.

On macOS, choose `settings_target="$HOME/.codex/config.toml"` for Codex or
`settings_target="$HOME/.claude/settings.json"` for Claude Code. Before
writing, set `settings_mode` from the reviewed source permissions after
removing the bits masked by the effective chezmoi umask. Check the shell's
`umask` and any chezmoi override. With the current templates, masks `022`,
`027` and `077` give Claude Code `644`, `640` and `600` respectively. Codex's
private file requires `600` with all three. Stop before writing if access is
unsafe or the expected mode is unknown. Keep the same shell and mask through
verification. Set the target and mode before creating the directory, for
example `settings_target="$HOME/.codex/config.toml"` and `settings_mode=600`.

```sh
settings_backup=$(mktemp -d "$HOME/.agent-settings.XXXXXXXX" 2>/dev/null) &&
  printf 'Backup directory: %s\n' "$settings_backup"
```

Stop if directory creation failed. Verify that the directory belongs to the
user and its mode is `700`. Save input state, bytes and access before the
preview. Files in this directory, including expected output,
must be readable only by the user. Verify that they have no unexpected ACL
entries. Copy bytes into new files under this protection, keeping the source
access metadata in the state file instead of copying its ACL onto a backup.

```sh
if (umask 077
  agent_settings_private "$settings_backup" 700 &&
    agent_settings_state >"$settings_backup/state" &&
    { [ ! -e "$settings_target" ] ||
      cat "$settings_target" >"$settings_backup/input"; }
) 2>/dev/null; then
  echo 'backup captured'
else
  echo 'backup failed: stop'
fi
```

On Windows, use Windows PowerShell 5.1 during first setup if PowerShell 7
is not yet installed. Before creating the directory, set
`$settingsTarget = Join-Path $HOME '.codex/config.toml'` or
`$settingsTarget = Join-Path $HOME '.claude/settings.json'`. Keep
the variables and functions in the same shell.

```powershell
$settingsBackup = Join-Path $HOME ('.agent-settings.' + [guid]::NewGuid().ToString('N'))
try {
    $null = New-Item -ItemType Directory -Path $settingsBackup -ErrorAction Stop
    Assert-SettingsAccess $settingsBackup $true
    "Backup directory: $settingsBackup"
} catch { 'backup directory unsafe or unavailable: stop' }
```

Before copying anything, privately check owner, inheritance and effective readers with
`Get-Acl`. Stop unless only the user, `SYSTEM` and `Administrators` have access.
Restrict unexpected readers privately and check again. Every file created here
must inherit this protection. Then record the input. A symlink, another reparse
point, a non-file target or an unreadable target stops the operation.

```powershell
try {
    $settingsState = (Get-AgentSettingsState) -join "`n"
    $settingsState | Set-Content -LiteralPath (Join-Path $settingsBackup 'state') -ErrorAction Stop
    if (Test-Path -LiteralPath $settingsTarget -ErrorAction Stop) {
        Copy-Item -LiteralPath $settingsTarget -Destination (Join-Path $settingsBackup 'input') -ErrorAction Stop
    }
    'backup captured'
} catch { 'backup failed: stop' }
```

Do not apply in this phase. For a pre-pull inspection alone, use the private
preview without a recovery copy. After a pull, source correction, interruption
or conflict, prepare a fresh snapshot for the write and retain earlier backups.

### Snapshot and preview

For a read-only inspection, review the private diff and return to the caller.
Before writing, use the protected backup directory for the following checks:

1. Capture the expected output from the current source into the protected
   directory with this macOS block.

   ```sh
   if (umask 077
     agent_settings_private "$settings_backup" 700 &&
     chezmoi cat "$settings_target" >"$settings_backup/expected"
   ) 2>/dev/null && settings_evidence=$(agent_settings_evidence 2>/dev/null); then
     echo 'expected output saved'
   else
     echo 'render failed: stop'
   fi
   ```

   On Windows, let chezmoi write the bytes directly so the shell cannot
   change the encoding. Use the same command during first setup.

   ```powershell
   $settingsExpected = Join-Path $settingsBackup 'expected'
   try {
       $settingsEvidence = & {
           $ErrorActionPreference = 'Stop'
           Assert-SettingsAccess $settingsBackup $true
           chezmoi cat --output $settingsExpected $settingsTarget *> $null
           if (-not $? -or $LASTEXITCODE -ne 0) { throw 'render failed' }
           if ((Get-Item -LiteralPath $settingsExpected -Force).Length -le 0) { throw 'empty output' }
           (Get-SettingsEvidence) -join "`n"
       }
       'expected output saved'
   } catch { 'render failed or unavailable: stop' }
   ```

   On either platform, require `expected output saved` and check that every
   copy still has the private access required above. Keep the captured hashes
   (`settings_evidence` or `$settingsEvidence`) private and separate for each
   target. [Save this set](#keep-both-targets-for-a-full-apply) now, before
   changing targets. Never replace the hashes during review. Stop on any failure.

2. Compare the live input with the captured state using
   [Compare immediately before apply](#compare-immediately-before-apply).
   Also compare the backup's bytes with the live file when it was present.
   A change while copying or rendering invalidates this preview. Stop and
   reconcile privately before taking another snapshot.
3. For a full apply, repeat the backup and steps 1 and 2 for the remaining
   target first. For a manual apply, review the captured inputs, expected outputs and complete
   diff privately. For Codex, complete the [private Codex inspection](#privately-preview-codex-configuration),
   including trust, retained integrations and the memory policy. An agent
   follows the masked checks in post-merge application and never prints the
   copies. If source or destination changes, start a fresh snapshot and review
   the changes again. Never regenerate `expected` to accept a newer state.

### Keep both targets for a full apply

For each target, save the variables **before** preparing the next file. Use
the matching command below after a successful render. On macOS:

```sh
case "$settings_target" in
  "$HOME/.codex/config.toml")
    codex_saved_dir=$settings_backup
    codex_saved_hashes=$settings_evidence
    codex_saved_mode=$settings_mode ;;
  "$HOME/.claude/settings.json")
    claude_saved_dir=$settings_backup
    claude_saved_hashes=$settings_evidence
    claude_saved_mode=$settings_mode ;;
  *) echo 'unexpected target: stop' ;;
esac
```

On Windows:

```powershell
if ($settingsTarget -ceq (Join-Path $HOME '.codex/config.toml')) {
    $codexSavedDir = $settingsBackup
    $codexSavedHashes = $settingsEvidence
} elseif ($settingsTarget -ceq (Join-Path $HOME '.claude/settings.json')) {
    $claudeSavedDir = $settingsBackup
    $claudeSavedHashes = $settingsEvidence
} else { throw 'unexpected target: stop' }
```

To check one file again, run just its restore line, then the check. For
a full apply, restore Codex and run the check, then restore Claude Code
and run the same check. Never run the two lines together. On macOS:

```sh
settings_target="$HOME/.codex/config.toml" settings_backup=$codex_saved_dir settings_evidence=$codex_saved_hashes settings_mode=$codex_saved_mode
settings_target="$HOME/.claude/settings.json" settings_backup=$claude_saved_dir settings_evidence=$claude_saved_hashes settings_mode=$claude_saved_mode
```

On Windows:

```powershell
$settingsTarget, $settingsBackup, $settingsEvidence = (Join-Path $HOME '.codex/config.toml'), $codexSavedDir, $codexSavedHashes
$settingsTarget, $settingsBackup, $settingsEvidence = (Join-Path $HOME '.claude/settings.json'), $claudeSavedDir, $claudeSavedHashes
```

For each file the operation can write, use the [input check](#compare-immediately-before-apply)
after preview and immediately before applying. Run the [output check](#verify-immediately-after-apply)
on each immediately afterwards. Stop on missing variables or any failed check.
A previous targeted apply does not cover a later directory or full apply.

### Compare immediately before apply

Recheck the directory and all copies for private access, including inherited
permissions. Require the saved hashes and every original file. A missing or
altered copy, unsafe access or lost evidence stops the write.
On macOS, compare presence, bytes, owner, group and mode with the captured input.
An absent input must still be absent. Stop on an unreadable file or comparison
failure.

```sh
if evidence_now=$(agent_settings_evidence 2>/dev/null) &&
  [ "$evidence_now" = "$settings_evidence" ] &&
  settings_now=$(agent_settings_state 2>/dev/null) &&
  settings_before=$(cat "$settings_backup/state") &&
  [ "$settings_now" = "$settings_before" ] &&
  { { [ "$settings_before" = absent ] && [ ! -e "$settings_backup/input" ]; } ||
    cmp -s "$settings_backup/input" "$settings_target"; }; then
  echo 'input unchanged'
else
  echo 'input changed or unreadable: stop'
fi
```

On Windows, the state includes the native ACL.

```powershell
try {
    if (((Get-SettingsEvidence) -join "`n") -cne $settingsEvidence) { throw 'changed backup' }
    $settingsBefore = (Get-Content -Raw -LiteralPath (Join-Path $settingsBackup 'state') -ErrorAction Stop).TrimEnd("`r", "`n")
    $settingsNow = (Get-AgentSettingsState) -join "`n"
    $settingsCopy = Join-Path $settingsBackup 'input'
    $sameBytes = if ($settingsBefore -ceq 'absent') {
        -not (Test-Path -LiteralPath $settingsCopy -ErrorAction Stop)
    } else {
        (Get-FileHash -Algorithm SHA256 -LiteralPath $settingsCopy -ErrorAction Stop).Hash -ceq
            (Get-FileHash -Algorithm SHA256 -LiteralPath $settingsTarget -ErrorAction Stop).Hash
    }
    if ($settingsNow -cne $settingsBefore -or -not $sameBytes) { throw 'changed input' }
    'input unchanged'
} catch { 'input changed or unreadable: stop' }
```

Only `input unchanged` permits the caller's single apply. With multiple files,
every comparison must pass. Avoid any other work between this check and apply.
A mismatch, overwrite prompt, failure or unknown result stops the machine.
Never answer a conflict prompt or use `--force` to bypass it. Report any files
already written. A new attempt needs private reconciliation and a fresh
snapshot, with the caller's authorization still valid.

### Verify immediately after apply

Immediately after each write, including a skill switch's apply, compare each
settings file with the expected output saved before the write. Run the following on macOS.

```sh
agent_settings_access_matches() {
  local before after current
  before=$(cat "$settings_backup/state") || return 1
  if [ "$before" = absent ]; then
    agent_settings_private "$settings_target" "$settings_mode"
  else
    current=$(agent_settings_state) || return 1
    after=$(printf '%s\n' "$current" | sed -E '1d;2s/:[0-7]+$//') &&
      before=$(printf '%s\n' "$before" | sed -E '1d;2s/:[0-7]+$//') &&
      [ "$after" = "$before" ]
  fi
}
if evidence_now=$(agent_settings_evidence 2>/dev/null) &&
  [ "$evidence_now" = "$settings_evidence" ] &&
  [ -f "$settings_target" ] && [ ! -L "$settings_target" ] &&
  cmp -s "$settings_backup/expected" "$settings_target" &&
  [ "$(stat -f '%Lp' "$settings_target")" = "$settings_mode" ] &&
  agent_settings_access_matches 2>/dev/null; then
  echo 'output and access match'
else
  echo 'output or access differs: stop'
fi
```

The macOS check preserves the owner, group and ACL on an existing file. A new
file must belong to the user and have no extra ACL entries. On Windows, compare bytes and, for an existing file, the complete saved
ACL. A new file must allow only the user, `SYSTEM` and `Administrators`.

```powershell
try {
    if (((Get-SettingsEvidence) -join "`n") -cne $settingsEvidence) { throw 'changed backup' }
    $settingsBefore = (Get-Content -Raw -LiteralPath (Join-Path $settingsBackup 'state') -ErrorAction Stop).TrimEnd("`r", "`n")
    $settingsExpected = Join-Path $settingsBackup 'expected'
    $settingsNow = @(Get-AgentSettingsState)
    $expectedHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $settingsExpected -ErrorAction Stop).Hash
    if ($settingsNow.Count -ne 2 -or $settingsNow[0] -cne $expectedHash) { throw 'unexpected output' }
    if ($settingsBefore -cne 'absent' -and
        $settingsNow[1] -cne ($settingsBefore -split "`n", 2)[1]) { throw 'changed ACL' }
    if ($settingsBefore -ceq 'absent') {
        Assert-SettingsAccess $settingsTarget $false
    }
    'output and ACL match'
} catch { 'output or access differs: stop' }
```

Then finish the caller's `chezmoi verify`, final diff and rendered-file checks.
Those later checks must also succeed. A fresh render of Codex's current file
alone cannot establish that retained local data survived the write.

Keep recovery backups on success until the maintainer accepts the result.
The maintainer removes private comparison copies locally.
Report only sanitized results and the backup directories. Success verifies
the files on disk. It does not mean a running client has loaded every change,
and it starts no restart or wait for a restart.

On failure or interruption, keep the machine pending and the copies intact.
Before accepting an interrupted write, check the result against its original
saved output and access evidence. Missing evidence requires a recovery decision.
The maintainer
compares the backup, expected output and current file privately, preserving
newer edits before restoring intended values. Never blindly restore a backup
or automatically retry. Restoring a Codex backup can restore revoked approvals.
After reconciliation, take a fresh snapshot before another authorized apply.

## Privately preview Codex configuration

A person reads Codex's complete input and proposed output only in a private
local terminal and editor. Keep the following out of agent tools, recordings,
shared screens and captured logs:

- Raw TOML, full previews and verbose output.
- Credentials, connector IDs and approvals.
- Hook hashes and local runtime paths.

Mask values before reporting evidence. An agent uses
[post-merge application](../contributing/post-merge-application.md#apply-on-a-confirmed-machine)
and the [masked comparison](#compare-codex-configuration-without-showing-values).
A file that needs a full private inspection is handed to the maintainer.
Running clients alone never require that handoff.

Read the existing TOML in full privately. During a write preview, inspect the
captured input and saved output. For inspection alone, no backup is needed.
Invalid TOML stops replacement. An explicit `default_permissions`
selection also stops the modifier, because it overrides the requested sandbox.
Resolve it privately before retrying. Check all removals, retained integration
values and [eligible trust locations](../profiles.md#codex-preferences-and-local-state),
including trust granted since the last apply. Stop on unsafe, unexplained or
incomplete inspection. Use only
[synthetic inputs](../contributing/testing/codex-checks.md#codex-preferences-and-local-state)
during development.

**Every apply enables memory generation and use on all three machines.**
The modifier sets `features.memories = true` and removes both
`memories.generate_memories` and `memories.use_memories`, even when either is
explicitly `false`. Codex defaults both to `true`. If either must stay
disabled, stop before applying and change the shared policy first.
Return to the caller after inspection. A later write still requires the
[shared checks](#apply-settings-while-clients-are-running).

## Compare Codex configuration without showing values

An agent applying a merged change compares the current
`~/.codex/config.toml` with what chezmoi would write, using the commands below,
under [post-merge application](../contributing/post-merge-application.md#apply-a-merged-change-to-each-machine).
The comparison first requires that both versions evaluate, with their output
discarded. It then prints two things:

- each differing setting whose exact key path is on the public list, one per
  line;
- `other changes: N`, the number of every other differing key path, including
  project entries. An array counts as one value.

It prints no value, and no key name, connector ID or path outside the list. A
result with no name and `other changes: 0` means that only the layout,
comments or the file's mode differ.

`cannot be evaluated: stop` means that one version failed: invalid TOML, a
`default_permissions` selection or another error. `comparison failed: stop`, or
a `comparison rc=` other than 0, is a stop too, never "unchanged".

The list holds the keys that the shared public template,
[`codex-config`](../../config/.chezmoitemplates/codex-config), sets or removes. A
change that makes the template set or remove another key adds it here. Use the
full list when the merge leaves the Codex config unchanged. When the merge
changes it, use the full list for the drift check before the update. After the
update, narrow the list to the keys that the confirmed commits change, so
that every other difference is counted.

Run the whole block in one shell call. In Bash or Zsh, with `jq`:

```sh
codex="$HOME/.codex/config.toml"
public='
model model_reasoning_effort model_context_window model_auto_compact_token_limit
approval_policy approvals_reviewer sandbox_mode
personality service_tier windows.sandbox background_terminal_max_timeout
shell_environment_policy.set.AGENT_DEVICE_DAEMON_BASE_URL
features.memories features.memory_tool features.js_repl features.js_repl_tools_only features.personality
memories.generate_memories memories.use_memories
tui.theme tui.status_line_use_colors tui.status_line tui.terminal_title
otel.exporter otel.exporter.otlp-http.endpoint otel.exporter.otlp-http.protocol
otel.log_user_prompt otel.log_agent_responses otel.log_guardian_assessments
otel.log_sse_deltas otel.tool_result.max_bytes
mcp_servers.rex-sessions.command mcp_servers.rex-sessions.args
mcp_servers.rex-sessions.env_vars mcp_servers.rex-sessions.tool_timeout_sec
mcp_servers.rex-sessions.tools.accept_assignment.approval_mode
mcp_servers.rex-sessions.tools.list_sessions.approval_mode
mcp_servers.rex-sessions.tools.send_message.approval_mode
mcp_servers.rex-sessions.tools.read_message.approval_mode
mcp_servers.rex-sessions.tools.release_session.approval_mode
mcp_servers.rex-sessions.tools.start_session.approval_mode
plugins.github@openai-curated.enabled
plugins.browser@openai-bundled.enabled plugins.computer-use@openai-bundled.enabled
plugins.unified-computer-use@openai-bundled.enabled plugins.codex-app-tools@openai-bundled.enabled
plugins.sites@openai-bundled.enabled plugins.plan@openai-bundled.enabled
plugins.visualize@openai-bundled.enabled
plugins.documents@openai-primary-runtime.enabled plugins.pdf@openai-primary-runtime.enabled
plugins.presentations@openai-primary-runtime.enabled plugins.spreadsheets@openai-primary-runtime.enabled
plugins.template-creator@openai-primary-runtime.enabled
desktop.code-review-github-link-target desktop.dock-icon-preference desktop.mac-menu-bar-enabled
desktop.conversationDetailMode desktop.ambient-suggestions-enabled
desktop.keepRemoteControlAwakeWhilePluggedIn desktop.preventSleepWhileRunning
desktop.composerEnterBehavior desktop.show-context-window-usage
desktop.worktree-auto-cleanup-enabled
desktop.appearanceLightCodeThemeId desktop.appearanceDarkCodeThemeId desktop.codeFontSize
desktop.appearanceLightChromeTheme.accent desktop.appearanceLightChromeTheme.contrast
desktop.appearanceLightChromeTheme.ink desktop.appearanceLightChromeTheme.opaqueWindows
desktop.appearanceLightChromeTheme.surface
desktop.appearanceLightChromeTheme.semanticColors.diffAdded
desktop.appearanceLightChromeTheme.semanticColors.diffRemoved
desktop.appearanceLightChromeTheme.semanticColors.skill
desktop.appearanceDarkChromeTheme.accent desktop.appearanceDarkChromeTheme.contrast
desktop.appearanceDarkChromeTheme.ink desktop.appearanceDarkChromeTheme.opaqueWindows
desktop.appearanceDarkChromeTheme.surface
desktop.appearanceDarkChromeTheme.semanticColors.diffAdded
desktop.appearanceDarkChromeTheme.semanticColors.diffRemoved
desktop.appearanceDarkChromeTheme.semanticColors.skill
'
current_json() {
  chezmoi execute-template '{{ $p := joinPath .chezmoi.destDir `.codex/config.toml` }}{{ if stat $p }}{{ include $p | fromToml | toJson }}{{ else }}{}{{ end }}' </dev/null 2>/dev/null
}
target_json() (
  set -o pipefail
  chezmoi cat "$codex" </dev/null 2>/dev/null |
    chezmoi execute-template --with-stdin '{{ .chezmoi.stdin | fromToml | toJson }}' 2>/dev/null
)
if current_json >/dev/null && target_json >/dev/null; then
  jq -rn --arg public "$public" --slurpfile old <(current_json) --slurpfile new <(target_json) '
    def leaves($path):
      if type == "object" and length > 0
      then to_entries[] | .key as $key | .value | leaves($path + [$key])
      else {($path | tojson): .} end;
    def flat: [to_entries[] | .key as $key | .value | leaves([$key])] | add // {};
    if ($old | length) != 1 or ($new | length) != 1 then error("input") else . end
    | ($old[0] | flat) as $a
    | ($new[0] | flat) as $b
    | [$public | splits("[[:space:]]+") | select(length > 0) | split(".") | tojson] as $names
    | [($a + $b) | keys[] | . as $k
        | select(($a | has($k)) != ($b | has($k)) or $a[$k] != $b[$k])] as $changed
    | ($changed[] | select(IN($names[])) | fromjson | join(".")),
      "other changes: \([$changed[] | select(IN($names[]) | not)] | length)"
  ' 2>/dev/null
  echo "comparison rc=$?"
else
  echo 'cannot be evaluated: stop'
fi
```

On `axpc`, in PowerShell 7.5 or later, with the same list:

```powershell
& {
    $ErrorActionPreference = 'Stop'
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
    $OutputEncoding = [Console]::OutputEncoding
    $codex = Join-Path $HOME '.codex/config.toml'
    $public = -split @'
model model_reasoning_effort model_context_window model_auto_compact_token_limit
approval_policy approvals_reviewer sandbox_mode
personality service_tier windows.sandbox background_terminal_max_timeout
shell_environment_policy.set.AGENT_DEVICE_DAEMON_BASE_URL
features.memories features.memory_tool features.js_repl features.js_repl_tools_only features.personality
memories.generate_memories memories.use_memories
tui.theme tui.status_line_use_colors tui.status_line tui.terminal_title
otel.exporter otel.exporter.otlp-http.endpoint otel.exporter.otlp-http.protocol
otel.log_user_prompt otel.log_agent_responses otel.log_guardian_assessments
otel.log_sse_deltas otel.tool_result.max_bytes
mcp_servers.rex-sessions.command mcp_servers.rex-sessions.args
mcp_servers.rex-sessions.env_vars mcp_servers.rex-sessions.tool_timeout_sec
mcp_servers.rex-sessions.tools.accept_assignment.approval_mode
mcp_servers.rex-sessions.tools.list_sessions.approval_mode
mcp_servers.rex-sessions.tools.send_message.approval_mode
mcp_servers.rex-sessions.tools.read_message.approval_mode
mcp_servers.rex-sessions.tools.release_session.approval_mode
mcp_servers.rex-sessions.tools.start_session.approval_mode
plugins.github@openai-curated.enabled
plugins.browser@openai-bundled.enabled plugins.computer-use@openai-bundled.enabled
plugins.unified-computer-use@openai-bundled.enabled plugins.codex-app-tools@openai-bundled.enabled
plugins.sites@openai-bundled.enabled plugins.plan@openai-bundled.enabled
plugins.visualize@openai-bundled.enabled
plugins.documents@openai-primary-runtime.enabled plugins.pdf@openai-primary-runtime.enabled
plugins.presentations@openai-primary-runtime.enabled plugins.spreadsheets@openai-primary-runtime.enabled
plugins.template-creator@openai-primary-runtime.enabled
desktop.code-review-github-link-target desktop.dock-icon-preference desktop.mac-menu-bar-enabled
desktop.conversationDetailMode desktop.ambient-suggestions-enabled
desktop.keepRemoteControlAwakeWhilePluggedIn desktop.preventSleepWhileRunning
desktop.composerEnterBehavior desktop.show-context-window-usage
desktop.worktree-auto-cleanup-enabled
desktop.appearanceLightCodeThemeId desktop.appearanceDarkCodeThemeId desktop.codeFontSize
desktop.appearanceLightChromeTheme.accent desktop.appearanceLightChromeTheme.contrast
desktop.appearanceLightChromeTheme.ink desktop.appearanceLightChromeTheme.opaqueWindows
desktop.appearanceLightChromeTheme.surface
desktop.appearanceLightChromeTheme.semanticColors.diffAdded
desktop.appearanceLightChromeTheme.semanticColors.diffRemoved
desktop.appearanceLightChromeTheme.semanticColors.skill
desktop.appearanceDarkChromeTheme.accent desktop.appearanceDarkChromeTheme.contrast
desktop.appearanceDarkChromeTheme.ink desktop.appearanceDarkChromeTheme.opaqueWindows
desktop.appearanceDarkChromeTheme.surface
desktop.appearanceDarkChromeTheme.semanticColors.diffAdded
desktop.appearanceDarkChromeTheme.semanticColors.diffRemoved
desktop.appearanceDarkChromeTheme.semanticColors.skill
'@
    function Add-Leaf($Value, [string[]]$Path, $Into) {
        if ($Value -is [Collections.IDictionary] -and $Value.PSBase.Count -gt 0) {
            foreach ($key in $Value.PSBase.Keys) { Add-Leaf $Value[$key] ($Path + $key) $Into }
        } else {
            $Into[(ConvertTo-Json -InputObject $Path -Compress)] = ConvertTo-Json -InputObject $Value -Compress -Depth 100
        }
    }
    function Get-Leaves([string]$Json) {
        $leaves = [Collections.Generic.Dictionary[string, string]]::new([StringComparer]::Ordinal)
        $document = ConvertFrom-Json -InputObject $Json -AsHashtable -DateKind String
        foreach ($key in $document.PSBase.Keys) { Add-Leaf $document[$key] @($key) $leaves }
        , $leaves
    }
    try {
        $current = chezmoi execute-template '{{ $p := joinPath .chezmoi.destDir `.codex/config.toml` }}{{ if stat $p }}{{ include $p | fromToml | toJson }}{{ else }}{}{{ end }}' 2>$null
        if ($LASTEXITCODE -ne 0) { throw 'current' }
        $rendered = chezmoi cat $codex 2>$null
        if ($LASTEXITCODE -ne 0) { throw 'target' }
        $target = ($rendered -join "`n") | chezmoi execute-template --with-stdin '{{ .chezmoi.stdin | fromToml | toJson }}' 2>$null
        if ($LASTEXITCODE -ne 0) { throw 'parse' }
    } catch { 'cannot be evaluated: stop'; return }
    try {
        $old = Get-Leaves ($current -join "`n")
        $new = Get-Leaves ($target -join "`n")
        $names = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
        foreach ($name in $public) { $null = $names.Add((ConvertTo-Json -InputObject ([string[]]$name.Split('.')) -Compress)) }
        $paths = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
        foreach ($path in $old.Keys) { $null = $paths.Add($path) }
        foreach ($path in $new.Keys) { $null = $paths.Add($path) }
        $other = 0
        foreach ($path in $paths) {
            if ($old.ContainsKey($path) -and $new.ContainsKey($path) -and
                [string]::Equals($old[$path], $new[$path], [StringComparison]::Ordinal)) { continue }
            if ($names.Contains($path)) { (ConvertFrom-Json -InputObject $path) -join '.' } else { $other++ }
        }
        "other changes: $other"
        'comparison done'
    } catch { 'comparison failed: stop' }
}
```

The Bash commands were run on synthetic data with chezmoi 2.75.0 on macOS. The
PowerShell commands were run there with PowerShell 7.6.6 and are unverified
natively on Windows.

## Permissions

Source-name attributes encode common POSIX modes. `executable_` marks the
Claude scripts and `private_` protects the Codex TOML and restricted directories such as
Karabiner's configuration. With umask `022`, a `private_` directory becomes
`0700`, its ordinary JSON child becomes `0644`, and an executable file becomes
`0755`. Chezmoi 2.75.0 was exercised through add, fresh apply, mode drift,
reapply and verify for these modes. Arbitrary numeric modes and Windows DACLs
need separate treatment if a deployed file actually requires them.

On Windows, check the applied SSH configuration's ownership and ACL with
`Get-Acl`, and parse it using the `ssh.exe` the machine uses. A POSIX mode
printed by Git Bash does not establish the native ACL. See the
[chezmoi permission attributes](https://www.chezmoi.io/reference/source-state-attributes/)
and [Windows OpenSSH permissions](https://github.com/PowerShell/Win32-OpenSSH/wiki/Security-protection-of-various-files-in-win32-openssh).
