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

[Start the private Codex procedure through the backup step](#privately-preview-codex-configuration) before any real
preview. After initialization, run `chezmoi managed` and compare its paths with
the deployment inventory. Follow [Snapshot and preview](#snapshot-and-preview),
then [Compare immediately before apply](#compare-immediately-before-apply).
Run `chezmoi apply` once in the private terminal, then follow
[Verify before resuming writers](#verify-before-resuming-writers).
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
the modifier. Remove a local approval in Codex or the local file; a later apply
does not seed it again. Public preference edits belong in the shared source.

Before a real preview, follow the procedure below. For development, use only
[synthetic scratch inputs](../contributing/testing/verification-commands.md#codex-preferences-and-local-state).

## Privately preview Codex configuration

Use these phases within the calling setup or update procedure. The preparation
and preview phases never apply configuration. The caller runs its one apply
only after the immediate comparison, then verifies before resuming writers.

**Every apply enables memory generation and use on all three machines.**
The modifier sets `features.memories = true` and removes both
`memories.generate_memories` and `memories.use_memories`, even when either
is explicitly `false`. Codex defaults both to `true`. If you need either
disabled, stop before applying and change the shared policy first.

The operator needs a private local terminal and editor. Keep these outside the
inspection environment:

- Agent tools and transcripts.
- Session recording and captured logs.
- Screen sharing and diagnostics sent to others.

An agent hands inspection to the local operator when its tools would record
raw output. Keep the following material private, including errors:

- Raw TOML and full previews.
- Verbose command output.
- Credentials and connector IDs.
- Individual tool approvals and hook hashes.
- Local runtime paths.

Mask private values before capturing evidence; report only the result. The
procedure assumes exclusive access and provides no atomic file lock. Stop
without applying if private, complete inspection or exclusive access is
unavailable. Existing stops in
[post-merge application](../contributing/post-merge-application.md#apply-on-the-runs-own-machine)
still apply. Do not force an overwrite in a real home.

### Pause writers and back up

Complete only this phase before the caller's first preview:

1. Pause every other writer to `~/.codex/config.toml`. Include Codex desktop,
   CLI and remote sessions, sync processes and editors. Keep writers paused
   through any pull and until verification finishes. If pausing interrupts the
   agent driving the run, hand the remaining steps to the operator and resume
   the agent after verification.
2. Save an independent backup before first migration in an owner-only local
   directory outside the checkout and captured logs. On macOS use a `0700`
   directory and `0600` backup. On Windows inspect the directory with `Get-Acl`
   and restrict unexpected readers before copying. Record destination presence;
   if present, copy its bytes and preserve its permissions or ACL privately.
   Do not overwrite the recovery backup on a retry.

Do not apply at this phase. For an update, proceed to the caller's pre-pull
drift check. Stop on unexplained drift; never apply to make that check pass.

### Snapshot and preview

Run this phase for each preview. For an update, run it before the pre-pull
drift check and repeat it after the pull, while writers remain paused:

1. Save a separate snapshot with the backup's private protection. Record
   whether the destination is present or absent. On Windows save its current
   ACL privately for the before/after comparison; for an absent file record the
   private user directory's expected readers. Read the existing file locally
   in full if it exists. If TOML is invalid, stop and repair it privately. If
   `default_permissions` is selected, stop and report the conflict privately;
   explicitly resolve the selection before retrying because it overrides the
   requested sandbox. Do not silently discard the selection.
2. Inspect the entire `chezmoi diff` locally. Include all Codex removals and
   retained integration values. Inspect a dry-run privately if needed. Keep
   stdout and stderr outside agent tools. Check trust filtering against the
   [eligible locations](../profiles.md#codex-preferences-and-local-state),
   including trust granted since the last apply. Stop if inspection is
   incomplete, unsafe or unexplained.

A successful preview writes nothing. Before a pull, return to the caller's
clean-home and checkout checks; keep writers paused over the pull. After a
pull or a source correction, take a new snapshot and repeat this phase. Proceed
to comparison only when the caller's checks permit apply.

### Compare immediately before apply

Compare destination presence and bytes with the latest reviewed snapshot:

- If the snapshot was absent, confirm the destination is still absent.
- If the snapshot was present, confirm the destination still exists and compare
  its bytes with `cmp -s` on macOS or compare `Get-FileHash -Algorithm SHA256`
  values locally in PowerShell.
- If comparison or reading fails, stop without applying.

On changed presence or content, investigate the writer and repeat
[Snapshot and preview](#snapshot-and-preview). With unchanged input, return
to the caller's apply command and execute it exactly once, with writers paused.
Do not restart the calling procedure or run another apply from this section.

### Verify before resuming writers

After the caller's single apply, keep writers paused and run these checks in
the same private local terminal, one command at a time:

1. Run `chezmoi verify`, then `chezmoi diff`, keeping errors local. Expect
   verification to succeed and the final diff to be empty.
2. Check native access. On macOS `stat -f '%Lp' "$HOME/.codex/config.toml"`
   must print `600`. On Windows compare `Get-Acl "$HOME/.codex/config.toml"`
   before and after apply, inspecting owner, inheritance and effective readers.
   For a new file compare with the private user directory's expected readers.
   Keep the machine pending if readers broadened, access is unexpected or the
   ACL cannot be verified; Git Bash POSIX bits are insufficient.
3. Resume writers only after successful verification. Retain the recovery
   backup until migration is accepted. Remove preview snapshots and private
   output files locally. Record only sanitized results with the machine and
   final diff outcome.

If a check fails, leave writers paused while investigating. Do not repeatedly
overwrite local edits. For recovery, compare the original backup with the
current file privately and preserve newer local changes before restoring
intended values. Correct source or destination as appropriate, then repeat
[Snapshot and preview](#snapshot-and-preview). Restoring a backup can restore
revoked approvals: inspect them explicitly and never restore blindly or copy
the backup into public source.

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
