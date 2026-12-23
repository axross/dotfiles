---
type: Procedure
title: WinGet packages
description: Check, install and update the Windows packages declared in the applied WinGet Configuration file, and move an existing machine onto it.
---

# WinGet packages

The machine owner runs WinGet Configuration after applying configuration on
Windows. Install Git for Windows and chezmoi first using [machine setup](../setting-up-a-machine.md).
The managed `~/configuration.winget` is the Windows counterpart of the
Brewfile: chezmoi deploys it to Windows only, and macOS lists it under
`chezmoi ignored`. Applying configuration installs nothing; the owner runs the
commands below.

The file declares eight tools that WinGet manages on `axpc`: act, chezmoi,
fresh-editor, Git for Windows, Grafana Alloy, lazygit, mise and Starship.
Grafana Alloy is for [agent usage telemetry](../agent-usage-telemetry.md). Its
installer also registers a service that runs as SYSTEM, which is not used here;
the telemetry guide disables it.
Preinstalled Windows apps, GUI applications, fonts and Microsoft Store packages
stay outside it and are installed individually. Tools that mise manages, such
as `gh` and `rg`, are not declared here, so each tool has one installer.
Git for Windows and chezmoi are setup prerequisites that the file also
declares so they are updated with the rest.

## Check, install and update

Inspect the file, then check it and install or update its entries:

```powershell
winget configure validate -f "$HOME\configuration.winget"
winget configure test -f "$HOME\configuration.winget" --accept-configuration-agreements
winget configure -f "$HOME\configuration.winget" --accept-configuration-agreements
```

`validate` reads the file and takes no agreement flag. `test` reports each
resource's state without changing anything, and the third command applies the
file. In a non-interactive session `test` and apply need
`--accept-configuration-agreements`; give it only after reviewing the file.

A conforming check ends with `System is in the described configuration state.`
`System is not in the described configuration state.` is not always a fault,
as the next section explains. To see which packages have an update, which is
the usual reason, list them without changing anything:

```powershell
winget list --id <id> -e --upgrade-available
```

## What `useLatest` does

Each entry is a `Microsoft.WinGet.DSC/WinGetPackage` resource with
`source: winget` and `useLatest: true`. Applying the file installs a missing
package and upgrades an outdated one, like `brew bundle install --upgrade`. For
the same reason `test` reports an installed package as out of the desired state
while an update is available, so an out-of-state unit that
`winget list --id <id> -e --upgrade-available` also lists is waiting for an
upgrade, not broken. Apply the file to upgrade it. Removing an entry from the
file uninstalls nothing; cleanup is an explicit owner operation.

## When an upgrade fails

If an upgrade fails, the resource falls back to uninstalling the package and
installing it again. A failed run can therefore leave the package missing,
which is worse than leaving it outdated.

Avoid the fallback by not upgrading a package that is running. A running
`chezmoi.exe`, such as the parent of a shell that `chezmoi cd` started, can
block its own upgrade, and so can Git under a running Git Bash and mise under
its shims. Apply from a shell that has no Claude Code, Git Bash, `chezmoi cd` or
mise child process. Before an Alloy upgrade, stop a running telemetry Alloy with
its [owner script](../agent-usage-telemetry.md#set-up-a-machine), and start it
again afterwards.

To recover, read the failing resource's output, then install the package again
with `winget install --id <id> -e`, using the `id` from the file, and rerun
`test`.

## Move an existing machine onto the file

A machine set up before this file may still run a standalone
`~\.local\bin\mise.exe` and a mise-installed Starship. Once `chezmoi apply` has
deployed `~/.config/mise/config.toml` without Starship and `winget configure`
has succeeded, remove the old copies so each tool has one installer. Open a new
terminal after `winget configure` so that `PATH` includes WinGet's mise; a
running shell keeps its old `PATH`.

First fix any PowerShell profile that calls the old binary by its path, for
example `& "$HOME\.local\bin\mise.exe" activate pwsh`, because removing the
file would make that shell print an error at startup. Chezmoi manages each
shell's current-user, current-host profile, and its
[managed profiles](../setting-up-a-machine.md#windows) find Starship and mise by
name, so look only in the profiles chezmoi does not manage: each shell's
all-hosts `profile.ps1` and the `AllUsers` ones. Windows PowerShell 5.1 and
PowerShell 7 have separate `$PROFILE` files; run this in each and read the
hits:

```powershell
$profiles = $PROFILE.AllUsersAllHosts, $PROFILE.AllUsersCurrentHost, $PROFILE.CurrentUserAllHosts |
  Where-Object { Test-Path -LiteralPath $_ }
if ($profiles) { Select-String -LiteralPath $profiles -Pattern 'mise|starship' }
```

Remove a call by path from a hit. A mise or Starship line there duplicates the
managed profile, which already starts both.

`~\.local\bin` comes before WinGet's directories in the user `PATH`, so the old
`mise.exe` shadows the WinGet copy until it is removed. Observed on 2026-12-12
with WinGet's `jdx.mise` 2026.12.6, the package ships its own `mise-shim.exe`
beside its `mise.exe`, so the standalone `mise-shim.exe` goes too. Then remove
the old copies:

```powershell
where.exe mise
Remove-Item -LiteralPath "$HOME\.local\bin\mise.exe", "$HOME\.local\bin\mise-shim.exe" -Confirm
mise -C "$HOME" uninstall starship --all
mise reshim
```

Installed tools under `%LOCALAPPDATA%\mise` stay in place for the new binary.
Follow [Inspect and apply](./install-command.md#inspect-and-apply) before
removing Starship, so that the deployed `~/.config/mise/config.toml` no longer
lists it. The protected procedure includes private preview and verification.
Delete a stale `~/mise.toml`
too ([retire it](./mise.md#retire-the-old-misetoml)); until then a
`mise install` or `mise exec` under home would install Starship again from that
file. Then open a new shell and check that:

- `where.exe mise` lists the WinGet `jdx.mise` path only.
- `where.exe starship` lists `C:\Program Files\starship\bin\starship.exe` only.
- `powershell.exe -NoLogo -Command exit 0` and `pwsh -NoLogo -Command exit 0`
  exit 0 and print no error. Observed on 2026-12-12 with `jdx.mise` 2026.12.6,
  mise's activation in Windows PowerShell 5.1 prints a chpwd warning on stdout;
  the managed profile now silences it, as [Windows setup](../setting-up-a-machine.md#windows)
  says, so a warning there means the managed profile has not run, or an
  unmanaged profile (an all-hosts or `AllUsers` one, which load first) activated
  mise before it.
- `mise -C "$HOME" ls --current` no longer lists Starship.

Update mise and Starship through the file, not through `mise self-update` or a
mise tool entry.

## Remove the WinGet GitHub CLI

mise manages `gh`, and an earlier WinGet install of `GitHub.cli` is found first
on `PATH`. The file does not declare it, so remove it explicitly:

```powershell
winget uninstall --id GitHub.cli -e
where.exe gh
```

In a new terminal, `where.exe gh` lists the mise shim,
`%LOCALAPPDATA%\mise\shims\gh.exe`, and no `C:\Program Files\GitHub CLI` path.

## Remove the WinGet ripgrep

ripgrep was installed with WinGet on `axpc`. On 2026-12-14 the maintainer moved
it to mise, which declares `ripgrep` in the shared part of the global
configuration, so that it keeps a single installer, as `gh` does. The file no
longer declares `BurntSushi.ripgrep.MSVC`, and removing an entry uninstalls
nothing, so remove the package explicitly. Install the mise copy first so `rg`
stays available:

```powershell
mise -C "$HOME" install
winget uninstall --id BurntSushi.ripgrep.MSVC -e
where.exe rg
```

In a new terminal, `where.exe rg` lists the mise shim,
`%LOCALAPPDATA%\mise\shims\rg.exe`, and no path under WinGet's
`BurntSushi.ripgrep.MSVC` package directory. This ran on `axpc` on 2026-12-15
(local time), with WinGet v1.30.320. The uninstall reported "Successfully
uninstalled", and `where.exe rg` in a new process listed the mise install's
`rg.exe` and the mise shim and no WinGet path. WinGet's message said it
preserved `PATH` entries whose ownership it could not establish, and the user
`PATH` still lists the removed `ripgrep-15.2.0-x86_64-pc-windows-msvc`
directory, which no longer exists; remove that entry by hand if wanted.

## Why Git for Windows is declared

Windows does not ship Git, and the only `git` on the `PATH` of `axpc` used to be
copies that other applications bundled. The managed Claude hook and status line
are Bash scripts, and Git for Windows supplies the Git Bash that Claude Code's
Bash and Monitor tools use; without it Claude Code falls back to its PowerShell
tool. See [Claude Code setup](https://code.claude.com/docs/en/setup). WinGet
installs it under `C:\Program Files\Git` and adds only its `cmd` directory to
the machine `PATH`, so `C:\Program Files\Git\bin\bash.exe` is not on `PATH`.
Declaring it keeps it updated with the other tools. Check that `where.exe git`
lists `C:\Program Files\Git\cmd\git.exe` before any bundled copy.

## Modules and failures

The first `test` or apply downloads the `Microsoft.WinGet.DSC` module from the
PowerShell Gallery into `%LOCALAPPDATA%\Microsoft\WinGet\Configuration\Modules`.
On `axpc`, winget 1.30.320 used module 1.29.380 (observed 2026-12-12).
WinGet asks to accept the configuration agreement before running it. Some
installers may raise a UAC prompt, so apply from an interactive session. Read a
failing resource's output, fix the cause and rerun the command; resources that
do not depend on the failed one still run.

The file uses the `.winget` extension that Microsoft names as the convention
for configuration files. See [WinGet Configuration](https://learn.microsoft.com/en-us/windows/package-manager/configuration/),
[authoring a configuration file](https://learn.microsoft.com/en-us/windows/package-manager/configuration/create)
and the [`WinGetPackage` resource source](https://github.com/microsoft/winget-cli/blob/000f6b55151cb0f1afd2933bb54c62a4724b9ca8/src/PowerShell/Microsoft.WinGet.DSC/Microsoft.WinGet.DSC.psm1) at the commit of the `v1.29.380` tag, which matches the module version observed above.
