---
type: Procedure
title: Setting up a machine
description: Prepare macOS or Windows, name the machine profile and run the appropriate installer, with recovery for existing configuration.
---

# Setting up a machine

The machine's owner runs this procedure in a terminal on the machine being
set up. The macOS procedure needs an administrator account, because Homebrew
and some casks ask for the account password through `sudo`. Windows setup
uses the [Windows procedure](#windows).

## Prerequisites

`./install.sh` runs dotbot with the first `python3` on `PATH`, clones its submodule with
`git`, and expects Homebrew to exist before it installs packages. Install the
Xcode Command Line Tools and Homebrew first:

```sh
xcode-select --install
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

The Homebrew command is the one published on [brew.sh](https://brew.sh/).
The [homebrew plugin](./installation/homebrew.md#when-homebrew-is-missing) can
run it instead, but this repository leaves that option off.

The [skills directive](./installation/skills.md) installs from private
repositories: [`axross/secret-skills`](https://github.com/axross/secret-skills)
on all profiles, and on the work profile one more, listed under
[upstreams](./agent-skills/skill-sets.md#upstreams). Authenticate Git to
GitHub before the first run, or expect that directive to fail.

## Install

1. Clone the repository and enter it.
2. Name the machine's [profile](./profiles.md), `axmb` or `pbmb`:

   ```sh
   printf 'axmb\n' > ~/.dotfiles-profile
   ```

3. Run the installer:

   ```sh
   ./install.sh
   ```

`./install.sh` links the configuration files, then installs the Homebrew
packages, mise tools and agent skills. [The install command](./installation/install-command.md)
describes each stage and the options that skip some of them.

## Check the result

The run succeeds with exit status 0. With `-v`, Dotbot also prints
`All tasks executed successfully`. Open a new shell so that `~/.zshrc` and
`~/.zshenv` take effect.

## Recover from a failure

- **The profile, or on Windows the operating system, is rejected by the launcher.** The launcher stops before applying tasks. The Bash launcher checks only the profile; the PowerShell launcher also requires Windows. Use the launcher for the machine's operating system and a profile with a link block in `install.conf.yaml`, or [add a profile](./profiles.md#adding-a-profile), then rerun it.
- **A macOS profile's link source is missing.** The Bash launcher stops before applying tasks. Restore the listed profile files or correct their paths in `install.conf.yaml`, then run `./install.sh` again.
- **A package directive failed.** The links are already in place, because the package directives run after them. Read the failed command in the output, fix its cause (for example, GitHub access for a private skill upstream) and run `./install.sh` again. Every stage is idempotent.
- **`~/.agents/skills` cannot be linked because it is a real directory.** This happens on a machine set up before skill bodies moved into this repository. Move its contents in once, then run `./install.sh` again:

  ```sh
  mkdir -p config/universal/agents/skills
  mv ~/.agents/skills/* config/universal/agents/skills/
  rm -f ~/.agents/skills/.DS_Store && rmdir ~/.agents/skills
  ./install.sh
  ```

- **`~/.claude/skills/*` dangle after updating a checkout from before the `config/` layout.** The skill bodies are still in the old, now unignored `agents/skills/`, and `~/.agents/skills` points at the new, empty directory. Move them once and relink:

  ```sh
  mkdir -p config/universal/agents/skills
  mv agents/skills/* config/universal/agents/skills/ && rmdir agents/skills agents
  ./install.sh --only create link
  ```

## Linux and WSL

`./install.sh` has no operating-system check, so it also runs on Linux,
including WSL. There is no Linux profile: write a macOS profile name such as
`axmb` to `~/.dotfiles-profile`. The launcher refuses the Windows profile
`axpc`. Dotbot then applies the shared links and the profile's links,
skips macOS-only links through `if_platform` and Homebrew through its
`platforms` condition, and runs mise and skills. `git`, `python3` and mise
must be available, with mise providing Node for `npx`.

In WSL, clone the repository inside the Linux file system, for example under
`~/Repositories`, rather than using the Windows checkout under `/mnt/c`. Git
for Windows checks the Dotbot submodule out with CRLF line endings, which the
root `.gitattributes` cannot pin, so `dotbot/bin/dotbot` cannot start from
`/mnt/c`. The `axpc` hardlink conditions skip themselves under WSL even
though `powershell.exe` is reachable there.

Only the link stage has been checked on Linux, as a WSL dry run. Treat a
first full run as unverified and read its output.

## Windows

The `axpc` profile uses Windows PowerShell 5.1 or PowerShell 7. Git, mise and
a working native `python` command must be on `PATH`. Check `python -V`
before running the installer. A Microsoft Store execution alias that exits
with code 9009 does not provide Python for Dotbot.
Authenticate Git to GitHub before the first full run. The global skill set
includes private upstreams, and `--yes` cannot supply their credentials.

Windows PowerShell 5.1 refuses to run scripts under its default
`Restricted` execution policy, which a fresh Windows 11 install has. Check
it with `Get-ExecutionPolicy -List`. Either allow local scripts for your
account once with `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`,
run the installer from PowerShell 7, whose Windows default is
`RemoteSigned`, or start it as
`powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install.ps1`.

1. Clone the repository onto the same volume as your home directory and
   enter it. Windows uses file hardlinks, which require the same volume.
2. Name the profile:

   ```powershell
   Set-Content -Encoding ascii "$HOME/.dotfiles-profile" axpc
   ```

   If an existing `~/.agents/.skill-lock.json` conflicts with the profile
   lockfile, [back up both files and select the lockfile to keep](#migrating-a-windows-skill-lockfile).

3. Apply the links:

   ```powershell
   .\install.ps1 --only create link
   ```

   If Python is missing, use the existing mise installation for the first run:

   ```powershell
   mise exec python@3.13 -- powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install.ps1 --only create link
   ```

4. Inspect the shared `~/mise.toml` and the machine-specific
   `~/mise.local.toml`, then trust both files and check the selected tools:

   ```powershell
   mise trust "$HOME/mise.toml"
   mise trust "$HOME/mise.local.toml"
   mise -C "$HOME" config ls
   mise -C "$HOME" ls --current
   ```

   If `~/.config/mise/config.toml` repeats these tools, back up that file
   after confirming that both linked files load. Preserve any unique
   settings or tools when removing the repeated definitions. The home
   files apply to the home directory and its descendants. Tools needed
   outside that tree still need global or project configuration.
5. Run the full Windows installer to install and upgrade mise tools and
   restore and update global agent skills:

   ```powershell
   .\install.ps1
   ```

   Use the `mise exec python@3.13 -- powershell.exe -NoProfile -ExecutionPolicy Bypass -File`
   prefix again if the calling shell still lacks a working `python`.
   After the profile links are in place, a skills-only run is:

   ```powershell
   .\install.ps1 --only plugins skills
   ```
6. The Windows mise configuration also installs Starship. Add the following
   lines to the shell's `$PROFILE` in this order. Reuse an existing mise
   activation line once. Windows PowerShell 5.1 and PowerShell 7 use separate
   profiles.

   ```powershell
   Invoke-Expression (&mise -C $HOME exec -- starship init powershell)
   (&mise activate pwsh) | Out-String | Invoke-Expression
   ```

   Starship uses the linked `~/.config/starship.toml`. Enable a Nerd Font in
   the terminal to display its symbols. The commands follow the official
   [Starship guide](https://starship.rs/guide/) and
   [mise shell setup](https://mise.jdx.dev/shell-setup.html).

The installer succeeds with exit status 0. With `-v`, Dotbot also prints
`All tasks executed successfully`. Open a new shell, run
`mise -C "$HOME" config ls` and `mise -C "$HOME" ls --current`, and check
the Starship prompt. The shared tools
must come from `~/mise.toml`, and PowerShell, Python and Starship from
`~/mise.local.toml`.
The skills plugin maintains the hardlink between `~/.agents/.skill-lock.json`
and `config/axpc/agents/.skill-lock.json` across the CLI's atomic replacement
saves. It verifies their identity before work and after relinking, including
when a CLI command partially fails. Windows setup requires `XDG_STATE_HOME`
to be unset so the CLI uses this home lockfile.

Global bodies live in `~/.agents/skills/`. The plugin checks every required
`<name>/SKILL.md` and verifies that Claude's per-skill directory refers to
the same body. After a successful add or update, it repeats those checks
for the whole required set. Claude's directory is `~/.claude` by default,
or `CLAUDE_CONFIG_DIR` when set. The CLI manages its Windows junctions.

If an existing TOML destination blocks a hardlink, compare its contents with
the repository source and save any differences. Move the destination to a
backup path, then rerun `.\install.ps1 --only create link`. Git updates and
editors that replace a file can also break a hardlink. Use the same recovery
after comparing both copies. A plain rerun preserves a conflicting file.

The project skill links under `.claude/skills/` are committed as symbolic
links. Git for Windows usually clones with `core.symlinks=false`, which
checks each one out as a small text file holding its target path. Claude Code
then cannot discover the project skills from this checkout, and the
link checks under Verification in `AGENTS.md` do not apply. To restore the
links, enable Windows Developer Mode, run `git config core.symlinks true`, then
check out `.claude/skills` again. The installer and global skills do not
depend on these links.

### Migrating a Windows skill lockfile

Dotbot preserves an existing lockfile that conflicts with its new hardlink.
The skills plugin also stops when the installed and profile files already
identify different files. This can happen during first setup, after Git
replaces the profile source, or after running `npx skills` directly. Direct
CLI commands bypass the plugin's hardlink repair.

Compare the names and upstream sources in both lockfiles and decide which
CLI-generated output records the desired set. If neither does, use the
[skills CLI](./agent-skills/managing-skills.md#add-a-skill) to generate that
set first. Preserve both files before restoring their hardlink. Do not merge
the generated JSON by hand or overwrite the updated home output with an
older profile copy.

Run these commands from the repository root. They back up both copies and
select the current home output. If the profile copy is the desired output,
set `$chosenLock` to `profile.json` in the backup directory instead.

```powershell
$homeLock = Join-Path $HOME '.agents/.skill-lock.json'
$profileLock = Join-Path $PWD 'config/axpc/agents/.skill-lock.json'
$lockBackupRoot = Join-Path $HOME ('.agents/lockfile-backups/' + (Get-Date -Format yyyyMMddHHmmss))
$null = New-Item -ItemType Directory -Path $lockBackupRoot -ErrorAction Stop
Copy-Item -LiteralPath $homeLock -Destination (Join-Path $lockBackupRoot 'home.json') -ErrorAction Stop
Copy-Item -LiteralPath $profileLock -Destination (Join-Path $lockBackupRoot 'profile.json') -ErrorAction Stop
$chosenLock = Join-Path $lockBackupRoot 'home.json'
Move-Item -LiteralPath $homeLock -Destination (Join-Path $lockBackupRoot 'home-installed.json') -ErrorAction Stop
Copy-Item -LiteralPath $chosenLock -Destination $profileLock -ErrorAction Stop
```

During first setup, resume the [Windows procedure](#windows) at step 3 to
apply the links, then install mise tools and skills in order. On a machine
that already has the tools, apply the links and restore skills directly:

```powershell
.\install.ps1 --only create link
if ($LASTEXITCODE -ne 0) { throw 'Apply the profile links before running skills.' }
.\install.ps1 --only plugins skills
```

The copy into `$profileLock` transfers the chosen CLI output without
editing its contents. Dotbot then recreates the home hardlink, and the
skills directive validates and maintains it. Keep the backups until the
installer succeeds and the installed bodies, Claude junctions and final
lockfile identity have been checked. The existing skill bodies can stay in
their normal home directory throughout recovery.
