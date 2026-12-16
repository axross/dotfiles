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

Before any real-home `diff`, dry-run, apply or verify, complete the
[private Codex preflight](#privately-preview-codex-configuration). Run these
commands after initialization in that private local terminal, one at a time:

```sh
chezmoi managed
chezmoi diff
chezmoi apply -v
chezmoi verify
```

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

Use this procedure for first migration and every reapply, including before the
pre-pull drift check. The operator needs a local terminal and editor outside
agent tools, session recording, screen sharing and captured logs. An agent
must hand this inspection to the local operator if its tools would record raw
output. Keep raw TOML, previews, verbose output and errors out of agent
transcripts, diagnostics sent to others and public evidence. They can expose
credentials, connector IDs, per-tool approvals, hook hashes and runtime paths.
Mask private values before capturing any evidence; report only the result.

The procedure assumes exclusive access; it provides no atomic file lock. Stop
without applying if private, complete inspection or exclusive access is
unavailable. Existing checkout, clean-home and merge-only stops in
[change delivery](../contributing/change-delivery.md#apply-on-the-runs-own-machine)
still apply. In a real home, do not force an overwrite. Work through these steps:

1. Pause every other writer to `~/.codex/config.toml`, including Codex desktop,
   CLI and remote sessions, automatic sync and editors. Keep them paused until
   verification finishes. If this interrupts the agent driving the run, hand
   the remaining steps to the operator and resume the agent after verification.
2. Save an independent backup before the first migration in an owner-only local
   directory outside the checkout and all captured logs. On macOS use a `0700`
   directory and `0600` backup; on Windows inspect that directory's ACL with
   `Get-Acl` and restrict unexpected readers before copying. Record whether the
   destination exists. If present, copy its bytes and preserve its original
   permissions or ACL privately. Do not overwrite this recovery backup on a retry.
3. Save a separate snapshot for this preview, with the same private protection,
   and record whether the destination is present or absent. Read the existing
   file locally in full if it exists. If TOML is invalid, stop and repair it privately. If it
   selects `default_permissions`, stop and report that conflict privately;
   explicitly resolve the selection before retrying, because it overrides the
   requested sandbox. Do not silently discard the selection.
4. Inspect the entire `chezmoi diff` locally, including all Codex removals and
   retained integration values. Inspect a dry-run privately if needed. Never
   send these commands' raw stdout or stderr through an agent tool. Check
   trust filtering against the [eligible locations](../profiles.md#codex-preferences-and-local-state),
   including any trust granted since the last apply. If inspection is incomplete,
   unsafe or unexplained, stop. Reconcile intended source changes before retrying.
5. Compare destination presence and bytes with the snapshot immediately before
   apply. If the snapshot was absent, confirm the file is still absent. If it
   was present, confirm it still exists and compare with `cmp -s` on macOS, or
   compare `Get-FileHash -Algorithm SHA256` values locally in PowerShell. A failed
   comparison or read is a stop. If presence or content changed, do not apply:
   investigate the writer, take a new preview snapshot and repeat the full preview.
6. Apply and verify in the same private local terminal, with writers still
   paused. Run `chezmoi apply`, `chezmoi verify` and `chezmoi diff` one at a time;
   keep errors local too. Expect successful verification and an empty final diff.
   On macOS check `stat -f '%Lp' "$HOME/.codex/config.toml"` prints `600`.
   On Windows compare `Get-Acl "$HOME/.codex/config.toml"` before and after:
   inspect owner, inheritance and effective readers. For a new file compare with
   the private user directory's expected readers. If readers broadened, access
   is unexpected or the ACL cannot be verified, stop and keep the machine
   pending; POSIX bits from Git Bash are insufficient.
7. Resume writers after successful verification and retain the private recovery
   backup until migration is accepted. Remove temporary preview snapshots and
   any private output files locally. Record only sanitized success or failure,
   the machine and whether the final diff was empty. If an error occurs, leave
   writers paused while investigating; do not repeatedly overwrite local edits.

For recovery, compare the original backup with the current file privately,
preserving any newer local changes before restoring intended values. Correct
source or destination as appropriate, then repeat the whole preview procedure.
Restoring a backup can restore revoked approvals, so inspect them explicitly;
never restore it blindly or copy it into the public source.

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
