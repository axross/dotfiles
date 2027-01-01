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
available to Claude Code. The managed Claude hook is a Bash script.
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

Claude Code and Codex may stay open. Inspect their settings in a private local
terminal. Before the first apply, [prepare both settings files](./installation/install-command.md#apply-settings-while-clients-are-running)
with private backups, reviewed expected output and input comparisons. Stop if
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

Run the commands below one at a time in the private local terminal. Choose the
[machine](./profiles.md) when prompted. If the source directory already contains
a Git checkout, check its origin and revision before initialization.

The default checkout is `~/.local/share/chezmoi`, and `.chezmoiroot` selects
`config/` within it. The leading `chezmoi cd` is optional on a fresh machine.
It starts a child shell in the working tree, and `exit` returns to the original
shell. Chezmoi 2.75.0 was checked with an absent source directory: `cd` creates
the directory and opens the shell, then `init` can clone into it. The official
hosted-repository setup can also start directly with `chezmoi init <URL>`,
which owns repository initialization. See [chezmoi setup](https://www.chezmoi.io/user-guide/setup/).

```sh
chezmoi cd
chezmoi init https://github.com/axross/dotfiles.git
chezmoi managed --include files
```

Compare the managed file list with the [deployment inventory](./profiles.md#deployed-files)
for the selected machine. On a Mac, complete
[Simlock's prerequisites](./installation/simlock.md#before-the-first-apply-on-a-mac)
before proceeding. They need Xcode and the agents' terminal app, so install both
first.

[Prepare one settings file at a time](./installation/install-command.md#back-up-settings-before-writing).
Back up, render and save the first file's variables before starting the second.
Once both are ready, [review the private preview](./installation/install-command.md#snapshot-and-preview).

```sh
chezmoi diff
```

Check the diff for existing local changes, machine identity, permissions and
type changes. Preserve intended local settings before allowing replacement.
If the selected machine is wrong, run `chezmoi init --prompt` and repeat the
inventory and prerequisite checks. Repeat the preparation one file at a time
and review the new preview. Keep earlier recovery copies. Confirm the
correct identity before continuing. Global skill installations use separate,
explicit CLI commands. For an existing `axmb` installation, follow the
[transition from pm](./installation/install-command.md#retire-pm-on-axmb)
only after verifying the replacement.

On `axmb`, [check for a local command before adopting `/coord`](./contributing/ai-agents/skill-sets.md#check-for-a-local-command-before-adopting-coord)
unless a successful, verified apply managing `/coord` on `axmb` is on record.

Immediately [compare both settings inputs](./installation/install-command.md#compare-immediately-before-apply).
Only continue with unchanged input.

```sh
chezmoi apply
```

Immediately [compare settings with the saved expected output and check access](./installation/install-command.md#verify-immediately-after-apply).
Stop on failure. After both checks pass, finish verification.

```sh
chezmoi verify
chezmoi diff
```

Require a successful verification and an empty final diff.

## Install tools and global skills

1. On macOS, run the [Homebrew bundle command](./installation/homebrew.md). On
   Windows, run the [WinGet Configuration command](./installation/winget.md),
   which installs mise and Starship. On Windows, then open a new terminal,
   because a running shell keeps its old `PATH` without them.
2. Inspect and install the [mise tools](./installation/mise.md). A machine that
   applied an earlier version also
   [retires the old `~/mise.toml`](./installation/mise.md#retire-the-old-misetoml).
3. On macOS, open a new terminal, then install the
   [Android SDK](./installation/android-sdk.md) command-line tools, platform
   tools and emulator. The install command accepts the Android SDK License, so
   read that page's prerequisites first.
4. Sign in with `gh auth login`, then grant GitHub CLI the `project` scope
   once, with `gh auth refresh -h github.com -s project`. In a shell that does
   not have `gh` yet, run each through mise, as in
   `mise -C "$HOME" exec -- gh auth login`. The skill restore in the next step
   needs the sign-in for the private skills, and on Windows Git has no GitHub
   credential from the first apply until then. Agents need the scope to read
   and move an issue's Project status
   ([issue metadata](./contributing/ai-agents/issue-metadata.md)). A machine
   set up earlier needs the scope too.
5. Restore the selected [global skill set](./contributing/ai-agents/install-skills.md#restore-global-skills)
   from the commits its lockfile records, before any agent session starts.
6. Check that the restore left the recorded lockfile in place. It reproduces the
   committed record, so there is nothing to record; record any other change the
   CLI made in its machine's source.
7. Start a new shell.
8. On `axmb` or `axpc`, [set up agent usage telemetry](./agent-usage-telemetry.md#set-up-a-machine).
   It includes adding the Codex hooks and trusting them when Codex next starts,
   once on each of these machines. Until then nothing is collected, and neither
   tool reports that.
9. [Set up Simlock](./installation/simlock.md#set-up-a-mac) on `axmb` or `pbmb`.
   Until then an agent session cannot use a simulator or emulator, because its
   agent-device commands go to Simlock.
10. Start an agent session, then [check the result](#check-the-result).

The macOS zsh files use Homebrew plugins and Starship, so complete the bundle
before starting the new shell. Claude's hook needs mise, and on macOS the
[monthly budget script](./claude-code-mod.md#the-monthly-budget) needs jq. The
[tui-panes mod](./claude-code-mod.md) is written against Claude Code 2.1.354, and
its pull request and issue details need the `gh` sign-in above. Agent agreements
refer to globally installed skills, so check the agent only after these
prerequisites are present.

## Windows

The [deployment inventory](./profiles.md#deployed-files) lists the files for `axpc`.
The managed Git configuration includes `~/.gitconfig.local` after common
settings, and the managed SSH configuration reads `~/.ssh/config.local`
before shared host defaults. These local files hold the owner's identity,
signing setup, private host settings and credential helpers for hosts other
than GitHub. Keep them outside the public source tree. Prepare them before the
first apply.

After that include, the managed Git configuration sets the credential helper
for `https://github.com` and `https://gist.github.com` to the mise-managed
`gh`, so the local file's helpers for those two hosts have no effect
([why](./profiles.md#github-credential-helper-on-windows)). Do not run
`gh auth setup-git` on Windows. It rewrites the managed entries (gh 2.108.0),
with backslashes and with the path of the `gh.exe` that ran, so `~/.gitconfig`
drifts either way, and a versioned path there breaks Git's GitHub
authentication again at the next `gh` upgrade. If it was run, read
`chezmoi diff "$HOME/.gitconfig"`, then run `chezmoi apply "$HOME/.gitconfig"`
and accept the overwrite. `gh auth login` and `gh auth refresh` are not the
same as `gh auth setup-git`: they leave a managed `gh` helper alone (read from
the gh 2.108.0 source, not run interactively).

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
key, signing program where needed, SSH hosts and credential helpers for hosts
other than GitHub. Supply the
actual keys through the machine owner's normal setup. For example, set Git
values in the local file using `git config --file "$HOME/.gitconfig.local"`
with `user.name`, `user.email` and the intended signing configuration. Confirm
`git config --global --includes --show-origin --get user.email` and the effective signing
settings before making a commit. A missing local include may be created later,
and fresh configuration becomes ready for signed commits after the owner has
provided its identity and signing setup. The public Windows template supplies
common Git defaults and the GitHub credential helper, and leaves signing
enablement, key and identity to this local configuration. Its shared SSH host
has no Windows-specific key path.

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
one for PowerShell 7, and each sets `CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT`, then
starts Starship and activates mise ([why one shared body](./profiles.md#deployed-files)).
Note that:

- The Starship and mise lines are skipped until `winget configure` has installed
  Starship and mise, so a shell opened earlier starts without errors and keeps
  its old `PATH`. The Claude Code line does not wait for either, because it
  needs no tool; [Claude Code's TUI](./claude-code-tui.md#cost-of-the-repaint-variable)
  says why it is there.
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
The session-start hook prepares mise's environment for Claude's Bash tool.
Interactive PowerShell gets mise from the managed profiles above. See
[Claude's hooks](https://code.claude.com/docs/en/hooks). The status bar and side
panel come from [the tui-panes mod](./claude-code-mod.md), which runs no shell
script on Windows.

The project's `.claude/skills/` entries are committed symbolic links. Git for
Windows with `core.symlinks=false` can check them out as small text files,
which Claude cannot discover as skills. To restore the links, enable Windows
Developer Mode, run `git config core.symlinks true` in this checkout, preserve
any local changes and check out `.claude/skills` again. Chezmoi configuration
application and global skills do not depend on these project links.

## Check the result

`chezmoi verify` succeeds and a second `chezmoi diff` is empty. In a new shell,
check the Git identity and signing configuration, mise tool availability and
Starship. On macOS, also verify zsh startup and Karabiner. On Windows, check
SSH ownership and ACL with `Get-Acl`, parse the configured host with the actual
`ssh.exe -G <host>`, and test the PowerShell versions you use.

Check the Claude Code TUI with `/tui` in Claude Code, which prints the active
renderer: fullscreen, inside Rex and outside it
([why](./claude-code-tui.md#why)).

Start a new Claude session and verify the three SessionStart hooks, mise-managed
commands, the status bar and pill of [the tui-panes mod](./claude-code-mod.md)
and global skill discovery. A machine that applied an earlier version then
[deletes the old status line script](./claude-code-mod.md#files-checks-and-the-old-status-line-script). Compare
`~/.agents/AGENTS.md` and `~/.codex/AGENTS.md`. They should contain identical
machine agreements. Check the `CLAUDE.md` import. See the repository's
[verification gates](./contributing/testing/verification-commands.md).

Check current access to `~/.claude/settings.json` and `~/.codex/config.toml`
privately. On macOS, use `stat -f '%Su:%Sg:%Lp'` and `ls -le` on each path.
Check owner, group, ACL and the [expected modes](./installation/install-command.md#back-up-settings-before-writing),
including `600` for Codex. On Windows, use `Get-Acl` on each path to inspect
owner, inheritance and effective readers. Unexpected or unverified access
keeps setup pending. The earlier byte comparison belongs immediately after
apply. Hook approvals and new sessions can legitimately change those bytes.

## Recover from a failure

For Claude Code and Codex, follow the [private recovery steps](./installation/install-command.md#verify-immediately-after-apply).
Do not restore approvals blindly.
A failed template or machine check requires correcting selection or source
before retrying. A destination conflict requires comparing and preserving the
local change before replacement. A tool or skill command may fail after files
were already applied, so fix its reported cause and rerun that explicit
command. Check the lockfile even after a partially failed skill run: a restore
or a [switch](./contributing/ai-agents/install-skills.md#switch-a-machines-global-skills)
is finished by running it again, and any other change is recorded.

If a hook fails, check its command, Bash, mise and Git Bash utilities in the
same shell Claude uses. If the status bar is missing, see
[when something fails](./claude-code-mod.md#when-something-fails). Windows paths with spaces, native
ACLs and junctions need native checks. Report untested machine behavior as
unverified.
