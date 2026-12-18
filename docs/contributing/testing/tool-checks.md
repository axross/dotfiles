---
type: "Procedure"
title: "Tool checks"
description: "Check rendered TOML, mise definitions, agent-device launchers and Git and SSH identity."
---

# Tool checks

Contributors use this guide to check rendered TOML, mise definitions, agent-device
launchers and Git and SSH identity.
Select only the applicable operations below; other platform and configuration checks
are selected separately through [verification selection](./verification-commands.md#choose-checks-for-the-changed-surface).

## TOML and tool definitions

Before any action in this section, MUST follow [Shared verification prerequisites](./verification-commands.md#shared-verification-prerequisites)
and [select the union of applicable checks](./verification-commands.md#choose-checks-for-the-changed-surface).
For rendered checks, MUST use [scratch setup and apply checks](./verification-commands.md#render-a-machine-in-a-scratch-home)
for each selected profile, keeping dependent blocks in that setup shell. Complete
setup before the checks below; seed preservation cases before their apply and
follow the shared inspection and apply sequence when the operation calls for it.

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
directory](./verification-commands.md#remove-a-scratch-directory); it is separate from the setup block's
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

### Verify agent-device and its launcher

Before any action here, MUST complete [TOML and tool definitions](#toml-and-tool-definitions)
through its prerequisites and setup; retain its same-shell dependencies.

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

## Git and SSH identity

Before any action in this section, MUST follow [Shared verification prerequisites](./verification-commands.md#shared-verification-prerequisites)
and [select the union of applicable checks](./verification-commands.md#choose-checks-for-the-changed-surface).
For rendered checks, MUST use [scratch setup and apply checks](./verification-commands.md#render-a-machine-in-a-scratch-home)
for each selected profile, keeping dependent blocks in that setup shell. Complete
setup before the checks below; seed preservation cases before their apply and
follow the shared inspection and apply sequence when the operation calls for it.

Check the rendered Git identity for the selected machine
(`chezmoi ... cat "$check_home/.gitconfig"`) and that no other machine's
identity or signing value appears. On Windows, the managed Git and SSH entry
files include `~/.gitconfig.local` and `~/.ssh/config.local`; render shows the
include lines, and the local files are the machine owner's to check.

Back to [Testing](./index.md).
