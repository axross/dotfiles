---
type: Procedure
title: Setting up a machine
description: Initialize chezmoi for a supported machine, apply its configuration and explicitly install tools and skills.
---

# Setting up a machine

The owner runs this procedure on the destination machine. A successful setup
has an empty `chezmoi diff`, a successful `chezmoi verify`, the intended Git
identity and working tools and agent skills. Existing machines first use
[migration from Dotbot](#migrate-from-dotbot).

## Prerequisites

On macOS, install Xcode Command Line Tools and Homebrew, then install chezmoi.
The current shell configuration expects Apple silicon Homebrew under
`/opt/homebrew`. Homebrew setup and some Brewfile entries require administrator
interaction. Follow the command published on [brew.sh](https://brew.sh/).

```sh
xcode-select --install
brew install chezmoi
```

On Windows, install Git for Windows and chezmoi, then make Git Bash available
to Claude Code. The managed hooks and status line are Bash scripts. Python is
no longer an installer dependency. Install mise before the later tool commands.

```powershell
winget install --id twpayne.chezmoi -e
```

Before applying on an existing Windows machine, complete
[Windows cutover](#windows-cutover).

Private global skills require authenticated GitHub access before skill
installation. The owner also supplies the machine's SSH and signing keys.
These secrets stay outside the repository. See the
[chezmoi installation guide](https://www.chezmoi.io/install/).

## Preserve existing configuration

Before the first apply, save independent copies of existing `~/.gitconfig`,
`~/.ssh/config`, managed Claude files and both the home and actual CLI skill
lockfiles. Inspect their includes, Git identity and signing setup, SSH hosts,
Claude permission rules, hooks and display settings. Compare the proposed
machine's generated content with these copies in `chezmoi diff` before
allowing replacement. Carry intended local changes into the appropriate
source or owner-managed include. Keep private settings and secrets out of
the public source tree.

Existing Dotbot machines follow [migration from Dotbot](#migrate-from-dotbot)
first, preserving their old link targets. On Windows, prepare the
[Windows cutover](#windows-cutover) before apply. Resolve any alternative
[global CLI lockfile](./agent-skills/managing-skills.md#select-the-global-cli-lockfile)
so an independently updated XDG copy is included in this comparison.

## Initialize and apply

After the configuration preflight, run these commands in the existing terminal:

```sh
chezmoi cd
chezmoi init https://github.com/axross/dotfiles.git
chezmoi managed --include files
chezmoi diff
chezmoi apply -v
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
[deployment inventory](./profiles.md#deployed-files). In particular, an older
repository revision without `.chezmoiroot` would expose repository files as
home targets. Use the migration revision before applying, and check the
origin and revision if the source directory already contains a Git checkout.

Check `diff` for existing local changes, machine identity, permissions and
type changes. Preserve intended local settings before allowing replacement.
If the selected machine is wrong, run `chezmoi init --prompt`, inspect the new
diff and confirm the identity before applying. Global skill installations are
managed separately through explicit CLI commands.

## Install tools and global skills

1. On macOS, run the [Homebrew bundle command](./installation/homebrew.md).
2. Inspect, trust and install the [mise tools](./installation/mise.md).
3. Restore the selected [global skill set](./agent-skills/managing-skills.md#restore-global-skills).
4. Record any CLI-generated lockfile changes in its machine's source.
5. Start a new shell and agent session, then [check the result](#check-the-result).

The macOS zsh files use Homebrew plugins and Starship, so complete the bundle
before starting the new shell. Claude's hook needs mise and its status line
needs jq. Agent agreements refer to globally installed skills, so check the
agent only after these prerequisites are present.

## Windows

`axpc` receives the common [twelve files](./profiles.md#deployed-files).
The managed Git configuration includes `~/.gitconfig.local` after common
settings, and the managed SSH configuration reads `~/.ssh/config.local`
before shared host defaults. These local files hold the owner's identity,
signing setup, credential helpers and private host settings. Keep them
outside the public source tree. Prepare them before the first apply.

Existing Windows machines first follow [Windows cutover](#windows-cutover).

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

Trust the generated `~/mise.toml`. It combines the shared tools and the three
Windows tools. Check its source and the selected versions with
`mise -C "$HOME" config ls` and `mise -C "$HOME" ls --current` before installing.
Existing machines review their former `~/mise.local.toml` during cutover.

Until the shell has mise activation, invoke home tools through
`mise -C "$HOME" exec --`. For project skill operations, stay in the checkout
and use `mise exec -- npx.cmd`. The skill commands use `npx.cmd` so PowerShell
selects the executable wrapper. Windows PowerShell 5.1 and PowerShell 7 have
separate `$PROFILE` files. Add these lines in order, reusing an existing mise
activation once:

```powershell
Invoke-Expression (&mise -C $HOME exec -- starship init powershell)
(&mise activate pwsh) | Out-String | Invoke-Expression
```

Enable a Nerd Font in the terminal. Verify each shell you use after opening
a new session. Follow [Starship setup](https://starship.rs/guide/)
and [mise shell setup](https://mise.jdx.dev/shell-setup.html).

Claude runs the managed `.sh` files through Bash with quoted home paths.
The Windows status line uses GNU utilities and `cygpath` from Git Bash and
uses the supplied `rate_limits` JSON for usage display. It avoids macOS
Keychain access. The session-start hook prepares mise's environment for
Claude's Bash tool. PowerShell uses its own activation above. See
[Claude's hooks](https://code.claude.com/docs/en/hooks) and
[Windows status lines](https://code.claude.com/docs/en/statusline#windows-configuration).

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

Start a new Claude session and verify both SessionStart hooks, mise-managed
commands, the status line and global skill discovery. Compare
`~/.agents/AGENTS.md` and `~/.codex/AGENTS.md`. They should contain identical
machine agreements. Check the `CLAUDE.md` import. See the repository's
[verification gates](../AGENTS.md#verification).

## Migrate from Dotbot

Before changing an existing machine, record every old Dotbot checkout's
absolute path, full revision and branch in that machine's cutover notes:

```sh
git -C "/path/to/old-checkout" rev-parse HEAD
git -C "/path/to/old-checkout" branch --show-current
```

An empty branch result means detached HEAD. Record that explicitly alongside
the revision. Keep each old checkout at its recorded path and revision until
that machine's cutover and rollback checks have succeeded. During that time,
do not run `git pull`, merge migration commits or check out the migration
branch in that old checkout. Merge on GitHub or in another clone. After the
merge, keep each machine still using Dotbot at its recorded revision. Update
or retire its old checkout only after that machine passes both checks.

On macOS, updating the old checkout can break home symlinks such as
`~/.zshenv`, which sets up Homebrew’s `PATH` in new zsh sessions.
On Windows, existing home hardlinks can retain their file contents after Git
replaces or removes old checkout entries, while the old `install.ps1` and
configuration needed for recovery can disappear. Keep the recorded Git state
as well as the path. See [recovering an updated old checkout](#recover-an-updated-old-checkout)
if this has already happened.

Assemble the migrated source separately, and initialize the standard chezmoi
checkout from the migration revision. Save local edits, independently
generated lockfile changes, additional hooks and local TOML settings before
applying. Resolve both the home and any
[XDG CLI lockfile](./agent-skills/managing-skills.md#select-the-global-cli-lockfile)
before choosing the lockfile content to retain.

On macOS, `~/.agents/skills` may still be a directory symlink into the old
checkout. Before removing it, compare the old `SKILL.md` entries, the selected
lockfile and the agents' existing per-skill references. Record separately
provided skills that are absent from that lockfile and their current sources
or local references. Remove only the confirmed directory link, retain its old
referent for rollback, and restore the declared set through `npx skills` into
the real home directory. Reinstall separately provided skills through their
original provider or restore their necessary local references in the new home
location. Confirm that each retained skill's `SKILL.md` and every agent
reference finally resolve outside the old checkout, without traversing it,
before completing cutover. Skill text stays outside the public source
tree. Do not apply this link-removal step to a real skills directory.

`~/.claude/hooks` can also be an old directory symlink. Preserve locally added
hooks and return them to the resulting real directory after apply. Preserve
Claude's `synced/` directory. Compare home-side and source lockfiles before
choosing the desired CLI-generated output. Restore and check the global skills
before starting a new agent session.

On Windows, complete [Windows cutover](#windows-cutover), apply the migration
and perform the [one-time hardlink cleanup](#remove-old-windows-hardlinks).

After checking the new setup, restore any deliberately preserved unmanaged
children. To roll back, save new local edits and check that the old checkout
still has its recorded revision. If it was updated, follow
[checkout recovery](#recover-an-updated-old-checkout) first. Restore the affected
home files and their old links from the recorded backup, and confirm that the
old checkout remains usable. A newly created real directory may need to be moved aside before
restoring its former directory symlink. Installed packages are separate owner
operations. Remove `~/.dotfiles-profile` when the old setup is retired.

### Recover an updated old checkout

Before checking out the saved revision, preserve uncommitted changes outside
the old checkout. Include tracked edits, untracked files and any needed
ignored state, such as locally installed skills or machine-local settings.
Record its current HEAD and branch too so that state can be recovered. Inspect
the backup before proceeding. Then return the checkout to the exact revision
recorded before migration:

```sh
git -C "/path/to/old-checkout" checkout --detach "<recorded-revision>"
git -C "/path/to/old-checkout" rev-parse HEAD
```

Confirm the resulting revision equals the recorded value. If local changes
block checkout, preserve them outside the checkout and resolve the conflicting
paths before retrying. Restore needed local changes from the saved copies,
then verify macOS symlink targets and the old launcher and configuration paths
before continuing the home-file rollback. Windows home hardlink contents may
still be present, so compare them with the saved copies before restoring the
recorded link relationships. The old checkout stays at this revision until
that machine completes its cutover and rollback checks.

### Windows cutover

First complete the shared [old-checkout recording and preservation](#migrate-from-dotbot).
Before the first apply, back up the twelve [managed target paths](./profiles.md#deployed-files)
and the former `~/mise.local.toml`, thirteen paths in total, in a new private
backup directory. For the four former hardlinks, save both home and old-checkout
contents as independent byte copies. For all thirteen paths, record whether
each originally existed, its type and link target,
contents, owner and DACL. `Get-Item -Force` exposes the type and link target,
and `Get-Acl` exposes `Owner` and `Sddl`. Saving SDDL records the security
descriptor for later `Set-Acl` restoration. Use independent file copies so a
later write through an old hardlink cannot change the backup. For example,
after creating the new backup directory, save a normal file's contents with
`[IO.File]::WriteAllBytes($backupFile, [IO.File]::ReadAllBytes($originalFile))`.
Also preserve any existing local include files before changing them. Record
unexpected directories or directory links and preserve their contents before
allowing a file to replace them.

Compare the old Claude root with the applied `~/.claude` root. If the machine
already uses `CLAUDE_CONFIG_DIR`, preserve that effective root and select the
intended root before the cutover. The migration deploys files to `~/.claude`.

Before installing tools from the new `~/mise.toml`, compare the former
`~/mise.local.toml` with the shared definitions and three Windows tools. When
that former local file exists, use this sequence to preserve its contents and
any old hardlink identity:

1. Save the independent content backup described above outside the old checkout.
2. Create a private holding directory on the same NTFS volume as the home file, outside mise's lookup chain for home, and choose an unused destination name. A new directory under `~/.dotfiles-migration/` can serve this purpose. Record the original file ID, then move its entry with `Move-Item -LiteralPath "<old-path>" -Destination "<holding-path>" -ErrorAction Stop`. Record the holding path and verify its file ID matches the original. A move to another volume would copy and delete the file, losing that identity. Keep the old checkout in place.
3. If private settings or deliberate overrides are still needed, create a new independent `~/mise.local.toml` and enter those retained definitions there. If all definitions duplicate the generated `~/mise.toml`, leave the home-local path absent. Keep every legitimate preexisting override that the owner chooses to retain, including when the former file was not hardlinked.

The held original remains intact for hardlink checks and rollback. Check
`mise -C "$HOME" config ls` and `mise -C "$HOME" ls --current` after choosing
the retained settings and before installation. Chezmoi leaves the local file
unmanaged.

Before moving either configuration file, record
`git config --global --includes --path --get core.excludesFile` and preserve
the file it names. If that option is unset, preserve an existing
`$XDG_CONFIG_HOME/git/ignore`, or `~/.config/git/ignore` when XDG config home is
unset. Keep this old effective path and its contents with the cutover record.

On an existing machine, inspect the current files and their includes first.
If the two local paths are unused, move the existing settings into them with
these guarded commands in PowerShell:

```powershell
$gitSettings = Join-Path $HOME '.gitconfig'
$gitLocal = Join-Path $HOME '.gitconfig.local'
$sshSettings = Join-Path $HOME '.ssh/config'
$sshLocal = Join-Path $HOME '.ssh/config.local'
if (Test-Path -LiteralPath $gitLocal) { throw 'Inspect the existing .gitconfig.local before moving Git settings.' }
if (Test-Path -LiteralPath $sshLocal) { throw 'Inspect the existing SSH config.local before moving SSH settings.' }
if (Test-Path -LiteralPath $gitSettings) {
    Move-Item -LiteralPath $gitSettings -Destination $gitLocal -ErrorAction Stop
}
if (Test-Path -LiteralPath $sshSettings) {
    Move-Item -LiteralPath $sshSettings -Destination $sshLocal -ErrorAction Stop
}
```

Each file stays in its original directory, so directory-relative includes
retain their base. Check includes for cycles back to the newly managed entry
file, and review conditional Git includes and SSH host matching after applying.
If a local file already exists, preserve both versions at distinct backup
paths and deliberately merge their intended settings into the local file.
Review `git config --global --includes --list --show-origin` and `ssh.exe -G <host>`
after apply. Git's later local values override shared scalar defaults. SSH
normally takes the first value it reads for an option, with additive options
such as `IdentityFile`, so inspect the effective host settings.

After apply, the shared `core.excludesFile` points to `~/.gitignore_global`,
while a value preserved in the later local Git include takes precedence.
Git uses one effective global excludes file. If personal patterns
need to remain active with the shared patterns, keep the personal input in a
local file outside the public checkout and generate a local combined file
from the applied shared file followed by that personal input. Point
`.gitconfig.local` at the combined file. Rebuild it after either input changes,
review the order of any negated patterns, and use `git check-ignore -v` on a
representative shared pattern and personal pattern to verify their source.
If the shared file supplies everything needed, the owner can instead remove
the preserved local override after comparison. See [Git's excludes configuration](https://git-scm.com/docs/git-config#Documentation/git-config.txt-coreexcludesFile).

For rollback, use the [shared checkout recovery order](#migrate-from-dotbot),
preserving post-cutover edits to each target first. Restore the
recorded original file or link and its owner and DACL, using `Set-Acl` with
the saved security descriptor where needed. For a path recorded as absent,
move aside any subsequently created file after checking it for new edits.
If needed, remove an added parent directory only when it was originally absent
and remains empty. Restore the original local includes and effective Git
ignore selection too. If retaining the old checkout as an archive, restore saved independent copies;
when returning to the former Dotbot operation, restore the recorded hardlink
relationships too. Check contents, link targets and ACLs against the cutover record.

### Remove old Windows hardlinks

The former Dotbot setup had four hardlinks. After applying the migration,
inspect the three paths that remain managed:

```powershell
fsutil hardlink list "$HOME/mise.toml"
fsutil hardlink list "$HOME/.config/starship.toml"
fsutil hardlink list "$HOME/.agents/.skill-lock.json"
```

For the fourth, run `fsutil hardlink list` against the recorded holding path
of the original `mise.local.toml` entry moved during cutover. Skip this fourth
check if that original file did not exist. The new independent home override,
when needed, stays owner-managed.

If a listing contains the old checkout's matching file, compare the inspected
file's contents, whether at home or held aside, with its independent backup.
Then manually delete that old checkout-side link entry. Keep the
managed home entry, or the recorded held original `mise.local.toml` entry.
If retaining the old checkout for rollback, restore its
saved independent copy afterward. Repeat the listing and check that the old
link is gone. A matching file's contents can pass `chezmoi verify` while its
old hardlink still exists. This cleanup runs once after migration. See
[Microsoft's hardlink reference](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/fsutil-hardlink).

## Recover from a failure

A failed template or machine check requires correcting selection or source
before retrying. A destination conflict requires comparing and preserving the
local change before replacement. A tool or skill command may fail after files
were already applied, so fix its reported cause and rerun that explicit
command. Check and record a lockfile even after a partially failed skill run.

If a hook or status line fails, check its command, Bash, mise, jq and Git Bash
utilities in the same shell Claude uses. Windows paths with spaces, native
ACLs and junctions need native checks. Report untested machine behavior as
unverified.
