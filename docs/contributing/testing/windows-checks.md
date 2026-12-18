---
type: "Procedure"
title: "Windows checks"
description: "Check Windows exclusions, PowerShell profiles and native Windows behavior."
---

# Windows checks

Contributors use this guide to check Windows exclusions, PowerShell profiles and native
Windows behavior.
Select only the applicable operations below; other platform and configuration checks
are selected separately through [verification selection](./verification-commands.md#choose-checks-for-the-changed-surface).

## Windows-only file

Before any action in this section, MUST follow [Shared verification prerequisites](./verification-commands.md#shared-verification-prerequisites)
and [select the union of applicable checks](./verification-commands.md#choose-checks-for-the-changed-surface).
For rendered checks, MUST use [scratch setup and apply checks](./verification-commands.md#render-a-machine-in-a-scratch-home)
for each selected profile, keeping dependent blocks in that setup shell. Complete
setup before the checks below; seed preservation cases before their apply and
follow the shared inspection and apply sequence when the operation calls for it.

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

### Check the PowerShell profiles

Before any action here, MUST complete [Windows-only file](#windows-only-file)
through its prerequisites and setup; retain its same-shell dependencies.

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

## Windows

Before any action in this section, MUST follow [Shared verification prerequisites](./verification-commands.md#shared-verification-prerequisites)
and [select the union of applicable checks](./verification-commands.md#choose-checks-for-the-changed-surface).
For rendered checks, MUST use [scratch setup and apply checks](./verification-commands.md#render-a-machine-in-a-scratch-home)
for each selected profile, keeping dependent blocks in that setup shell. Complete
setup before the checks below; seed preservation cases before their apply and
follow the shared inspection and apply sequence when the operation calls for it.

On Windows, check Git Bash path conversion, mise command access, [PowerShell 5.1
and 7 startup](./windows-checks.md#check-the-powershell-profiles), SSH ACL and parsing, Claude junctions, and that the two
agreement files are regular files. These need a native Windows run; a render on
another OS cannot show them ([Windows evidence](./debugging-configuration.md#windows-evidence)).

Back to [Testing](./index.md).
