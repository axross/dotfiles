---
type: Procedure
title: Setting up a machine
description: Initialize chezmoi for a supported machine, apply its configuration and explicitly install tools and skills.
---

# Setting up a machine

The owner runs this procedure on the destination machine. A successful setup
has an empty `chezmoi diff`, a successful `chezmoi verify`, the intended Git
identity and working tools and agent skills.

## Prerequisites

On macOS, install Xcode Command Line Tools and Homebrew, then install chezmoi.
The current shell configuration expects Apple silicon Homebrew under
`/opt/homebrew`. Homebrew setup and some Brewfile entries require administrator
interaction. Follow the command published on [brew.sh](https://brew.sh/).

```sh
xcode-select --install
brew install chezmoi
```

On Windows, install Git for Windows and chezmoi by hand, then make Git Bash
available to Claude Code. The managed hooks and status line are Bash scripts.
The [WinGet Configuration file](./installation/winget.md) declares both tools
again, so later updates come from it. It also installs mise and Starship, and
its first `winget configure` runs before the mise-tools step below.

```powershell
winget install --id Git.Git -e
winget install --id twpayne.chezmoi -e
```

Private global skills require authenticated GitHub access before skill
installation. The owner also supplies the machine's SSH and signing keys.
These secrets stay outside the repository. See the
[chezmoi installation guide](https://www.chezmoi.io/install/).

## Preserve existing configuration

Before inspection, [start the private Codex procedure through the backup step](./installation/install-command.md#privately-preview-codex-configuration).
Keep writers paused until verification. Preparation applies nothing; stop if
private inspection is unavailable.

Before the first apply, save independent copies of existing `~/.gitconfig`,
`~/.ssh/config`, managed Claude files, `~/.codex/config.toml`, on Windows both PowerShell profiles
(`~/Documents/PowerShell/Microsoft.PowerShell_profile.ps1` and
`~/Documents/WindowsPowerShell/Microsoft.PowerShell_profile.ps1`), and both the
home and actual CLI skill lockfiles. The first apply overwrites a differing
profile without a prompt (observed with chezmoi v2.74.2 on 2026-12-13).
Inspect their includes, Git identity and signing setup, SSH hosts, Claude
permission rules, hooks and display settings. Compare the proposed
machine's generated content with these copies in `chezmoi diff` before
allowing replacement. Carry intended local changes into the appropriate
source or owner-managed include. Keep private settings and secrets out of
the public source tree.

On Windows, prepare the [local Git and SSH includes](#windows). If
`CLAUDE_CONFIG_DIR` points elsewhere, back up that directory and compare it
with `~/.claude` before applying. To use the managed configuration, unset the
override in the environment that launches Claude Code. After installing the
tools, [check the hooks](#check-the-result) in a new session from that environment.

Resolve any alternative
[global CLI lockfile](./contributing/ai-agents/install-skills.md#select-the-global-cli-lockfile)
so an independently updated XDG copy is included in this comparison.

## Initialize and apply

After preparation, run the commands below one at a time in the private local
terminal. Before `diff`, [snapshot and preview](./installation/install-command.md#snapshot-and-preview).
Before the single `apply`, [compare the destination](./installation/install-command.md#compare-immediately-before-apply).
After apply, [verify before resuming writers](./installation/install-command.md#verify-before-resuming-writers):

```sh
chezmoi cd
chezmoi init https://github.com/axross/dotfiles.git
chezmoi managed --include files
chezmoi diff
chezmoi apply
chezmoi verify
```

Choose the [machine](./profiles.md) when prompted. The default checkout is
`~/.local/share/chezmoi`, and `.chezmoiroot` selects `config/` within it.
The leading `chezmoi cd` is optional on a fresh machine. It starts a child
shell in the working tree; `exit` returns to the original shell. Chezmoi 2.75.0
was checked with an absent source directory: `cd` creates the directory and
opens the shell, then `init` can clone into it. The official hosted-repository
setup can also start directly with `chezmoi init <URL>`, which owns repository
initialization. See [chezmoi setup](https://www.chezmoi.io/user-guide/setup/).

Inspect `managed` before applying. Compare its file list with the
[deployment inventory](./profiles.md#deployed-files). If the source directory
already contains a Git checkout, check its origin and revision.

Check `diff` for existing local changes, machine identity, permissions and
type changes. Preserve intended local settings before allowing replacement.
If the selected machine is wrong, run `chezmoi init --prompt`, inspect the new
diff and confirm the identity before applying. Global skill installations are
managed separately through explicit CLI commands.

## Install tools and global skills

1. On macOS, run the [Homebrew bundle command](./installation/homebrew.md). On
   Windows, run the [WinGet Configuration command](./installation/winget.md),
   which installs mise and Starship. On Windows, then open a new terminal,
   because a running shell keeps its old `PATH` without them.
2. Inspect and install the [mise tools](./installation/mise.md). A machine that
   applied an earlier version also
   [retires the old `~/mise.toml`](./installation/mise.md#retire-the-old-misetoml).
3. Restore the selected [global skill set](./contributing/ai-agents/install-skills.md#restore-global-skills).
4. Record any CLI-generated lockfile changes in its machine's source.
5. Start a new shell and agent session, then [check the result](#check-the-result).

The macOS zsh files use Homebrew plugins and Starship, so complete the bundle
before starting the new shell. Claude's hook needs mise and its status line
needs jq. Agent agreements refer to globally installed skills, so check the
agent only after these prerequisites are present.

## Windows

The [deployment inventory](./profiles.md#deployed-files) lists the files for `axpc`.
The managed Git configuration includes `~/.gitconfig.local` after common
settings, and the managed SSH configuration reads `~/.ssh/config.local`
before shared host defaults. These local files hold the owner's identity,
signing setup, credential helpers and private host settings. Keep them
outside the public source tree. Prepare them before the first apply.

If Git or SSH is already configured, preserve both the entry files and any
existing local includes before combining settings. Keep relative includes
resolvable and check the effective SSH settings with `ssh.exe -G <host>`.

Before applying, save the global ignore file named by
`git config --global --includes --path --get core.excludesFile`. If the setting
is unset and PowerShell's `$env:XDG_CONFIG_HOME` has a value, use
`Join-Path $env:XDG_CONFIG_HOME 'git/ignore'` to locate the file. If neither
is set, check `~/.config/git/ignore`. The shared Git settings select `~/.gitignore_global`.
To keep both sets of patterns, combine the shared patterns followed by your
personal ones in a file outside the checkout and set `core.excludesFile` in
`~/.gitconfig.local` to that file. Refresh it when either input changes. After
applying, run `git check-ignore -v` in a repository with an example path from
each set to verify the effective rules.

On a new machine, create the local files with the intended identity, signing
key, signing program where needed, credential setup and SSH hosts. Supply the
actual keys through the machine owner's normal setup. For example, set Git
values in the local file using `git config --file "$HOME/.gitconfig.local"`
with `user.name`, `user.email` and the intended signing configuration. Confirm
`git config --global --includes --show-origin --get user.email` and the effective signing
settings before making a commit. A missing local include may be created later,
and fresh configuration becomes ready for signed commits after the owner has
provided its identity and signing setup. The public Windows template supplies
common Git defaults and leaves signing enablement, key and identity to this
local configuration. Its shared SSH host has no Windows-specific key path.

Install the tools from the generated `~/.config/mise/config.toml`, mise's
global configuration, which needs no trust step. It combines the shared tools
and the two Windows tools, PowerShell and Python. Check its source and the
selected versions with `mise -C "$HOME" config ls` and
`mise -C "$HOME" ls --current` before installing. mise and Starship come from
the [WinGet Configuration file](./installation/winget.md) instead, so run its
first `winget configure` and open a new terminal before this step.

Until a shell has the mise activation from the managed profiles, invoke the
global tools through `mise -C "$HOME" exec --`. For project skill operations,
stay in the checkout and use `mise exec -- npx.cmd`. The skill commands use
`npx.cmd` so PowerShell selects the executable wrapper.

Chezmoi deploys both PowerShell profiles, one for Windows PowerShell 5.1 and
one for PowerShell 7, and each sets `CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT` and, inside Rex,
`CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN`, then starts
Starship and activates mise ([why one shared body](./profiles.md#deployed-files)).
Note that:

- The Starship and mise lines are skipped until `winget configure` has installed
  Starship and mise, so a shell opened earlier starts without errors and keeps
  its old `PATH`. The two Claude Code lines do not wait for either, because they
  need no tool; [Claude Code's TUI inside and outside Rex](./claude-code-tui.md)
  says why they are there.
- Windows PowerShell 5.1 has no mise `cd` hook, and mise prints a warning about
  that at every start. The profile sets `MISE_PWSH_CHPWD_WARNING` to `0`, the
  variable mise's own warning names (mise 2026.12.6, read on 2026-12-13), to
  silence it.
- Windows PowerShell 5.1 runs the profile only under an execution policy that
  allows local scripts, such as `RemoteSigned`, which
  `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` sets. Under the
  default `Restricted` it prints a script-disabled error at each start.
- A mise activation in an unmanaged all-hosts `profile.ps1` now duplicates the
  managed one. Remove it.
- Until the mise-tools step (`mise install`) is done, mise itself may print
  missing-tool warnings.

Enable a Nerd Font in the terminal. Verify each shell you use after opening
a new session. Follow [Starship setup](https://starship.rs/guide/)
and [mise shell setup](https://mise.jdx.dev/shell-setup.html).

Claude runs the managed `.sh` files through Bash with quoted home paths.
The Windows status line uses GNU utilities and `cygpath` from Git Bash and
uses the supplied `rate_limits` JSON for usage display. It avoids macOS
Keychain access. The session-start hook prepares mise's environment for
Claude's Bash tool. Interactive PowerShell gets mise from the managed profiles
above. See
[Claude's hooks](https://code.claude.com/docs/en/hooks) and
[Windows status lines](https://code.claude.com/docs/en/statusline#windows-configuration).

The project's `.claude/skills/` entries are committed symbolic links. Git for
Windows with `core.symlinks=false` can check them out as small text files,
which Claude cannot discover as skills. To restore the links, enable Windows
Developer Mode, run `git config core.symlinks true` in this checkout, preserve
any local changes and check out `.claude/skills` again. Chezmoi configuration
application and global skills do not depend on these project links.

### Pass the classic-renderer variable to the Rex server

This step applies to a machine that runs Rex. Claude Code starts in the classic
TUI inside Rex when `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1` is set, and the
managed PowerShell profile sets it only in a terminal where Claude Code is typed
at the prompt. A command started by `rex run` does not load the profile
(maintainer's report, `axpc`, 2026-12-14, with
`rex run --keep-open -- cmd /c "set REX_BLOCK & set MISE_SHELL"`). The COMMAND
of `rex split` and `rex window new` behaves the same: on `axpc` on 2026-12-15
(Rex 1.0.1), after the server step below, each of them printed
`CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1` and no `MISE_SHELL`, and a `rex new`
start also had the variable (the
[TUI page](./claude-code-tui.md#the-windows-server-flag) quotes the commands).
So the Rex server's environment has to carry the variable
([why](./claude-code-tui.md#why)). The step is manual and outside chezmoi,
because applying configuration must not reinstall services.

The retention and restart rules below are from the Rex Windows documentation
(windows/running.md, read 2026-12-15, documentation version not recorded). Each
is documentation, not exercised, unless this paragraph says otherwise. The
step's effect was observed on `axpc` on 2026-12-15 (Rex 1.0.1):
after the server step, commands started by `rex run`, `rex split`,
`rex window new` and `rex new` carried the variable. The route exercised is the
maintainer's report (the date it ran is not recorded):
`rex server install --user -- --env CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1`,
then, from outside Rex, `rex server stop` followed by
`rex server install --user`. The order of that route relative to the
observations is not recorded. These were not exercised and stay documentation,
not exercised:

- autostart after `rex server stop` (step 4's last sentence relies on it);
- carrying over earlier flags (steps 1 and 2);
- signing out and in (step 3);
- `rex server install --user --` removing flags (step 2);
- whether a later plain `rex server install --user` keeps the flag (step 2).

[The page on the TUI](./claude-code-tui.md#the-windows-server-flag) lists the
observations with their commands.

1. Read the flags already installed. The sign-in entry holds them, and the step
   applies only when the Windows Service is not installed, because the Service
   refuses `--env`:

   ```powershell
   Get-ItemPropertyValue HKCU:\Software\Microsoft\Windows\CurrentVersion\Run -Name 'Rex Server'
   Get-Service 'RexServer-*' -ErrorAction Ignore
   ```

   When the `Rex Server` value is absent, there are no flags to carry over. When
   the second command lists a service, the step does not apply.

   On `axpc` on 2026-12-15, after the step, a Rex check session opened from
   `pbmb` with `rex -S axpc new --keep-open` read the `Rex Server` value
   (`"C:\Program Files\Rex Server\rex.exe" server start --env CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1`)
   and found no `RexServer-*` service. The commands it used are not recorded, so
   these two commands are not shown to have been run as written.

2. Install the sign-in entry with the variable, writing every flag from step 1
   after `--` as well, because `-- <flags>` replaces the installed flags
   silently:

   ```powershell
   rex server install --user -- --env CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1
   ```

   A later plain `rex server install --user` keeps the flag, while
   `rex server install --user --` removes it, so keep `-- --env ...` whenever
   you pass `--` (documentation, not exercised).

3. Restart the server by signing out and in. Or, from a terminal outside Rex,
   run `rex server stop` and then `rex server install --user`. Do not run
   `rex server stop` in a Rex terminal: it ends every program running in Rex's
   sessions, including the terminal that typed it and any agent session there.

4. After each restart, check:

   ```powershell
   rex run --keep-open -- cmd /c set CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN
   ```

   Then close that window.

   It prints `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1` when the server carries
   the flag, and "Environment variable CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN not
   defined" when it does not. If it prints "not defined" after a restart, sign
   out and in, because any `rex` command run between `rex server stop` and
   `rex server install --user` autostarts a server without the flag
   (documentation, not exercised).

   This command was not run in that exact form. The check on `axpc` on
   2026-12-15 used
   `cmd /c "set CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN & set MISE_SHELL"`.

The flag does not outlive a server started any other way, `rex server uninstall`
or a disabled startup entry; [the page on the TUI](./claude-code-tui.md#the-windows-server-flag)
lists the cases.

## Check the result

`chezmoi verify` succeeds and a second `chezmoi diff` is empty. In a new shell,
check the Git identity and signing configuration, mise tool availability and
Starship. On macOS, also verify zsh startup and Karabiner. On Windows, check
SSH ownership and ACL with `Get-Acl`, parse the configured host with the actual
`ssh.exe -G <host>`, and test the PowerShell versions you use.

Check the Claude Code TUI with `/tui` in Claude Code, which prints the active
renderer: classic in a Claude Code session started inside Rex, before any
`/tui fullscreen`, and fullscreen outside it
([the launch paths this covers](./claude-code-tui.md#covered-starts)). On a
Windows machine that runs Rex, also
[check the server flag](#pass-the-classic-renderer-variable-to-the-rex-server).

Start a new Claude session and verify both SessionStart hooks, mise-managed
commands, the status line and global skill discovery. Compare
`~/.agents/AGENTS.md` and `~/.codex/AGENTS.md`. They should contain identical
machine agreements. Check the `CLAUDE.md` import. See the repository's
[verification gates](./contributing/testing/verification-commands.md).

For Codex, check mode `0600` on macOS and [compare native ACLs](./installation/install-command.md#privately-preview-codex-configuration)
on Windows. A broadened or unverified Windows ACL keeps setup pending.

## Recover from a failure

For Codex, use the [private backup recovery steps](./installation/install-command.md#privately-preview-codex-configuration); do not restore approvals blindly.
A failed template or machine check requires correcting selection or source
before retrying. A destination conflict requires comparing and preserving the
local change before replacement. A tool or skill command may fail after files
were already applied, so fix its reported cause and rerun that explicit
command. Check and record a lockfile even after a partially failed skill run.

If a hook or status line fails, check its command, Bash, mise, jq and Git Bash
utilities in the same shell Claude uses. Windows paths with spaces, native
ACLs and junctions need native checks. Report untested machine behavior as
unverified.
