---
type: "Procedure"
title: "Tool checks"
description: "Check rendered TOML, mise definitions, agent-device launchers, the telemetry configuration, the Simlock configuration and Git and SSH identity."
---

# Tool checks

Contributors use this guide to check rendered TOML, mise definitions, agent-device
launchers, the telemetry configuration, the Simlock configuration and Git and SSH
identity.
Select only the applicable operations below; other platform and configuration checks
are selected separately through [verification selection](./verification-commands.md#choose-checks-for-the-changed-surface).

## TOML and tool definitions

Before action, MUST follow the [verification entry](./verification-commands.md#choose-checks-for-the-changed-surface).

Check the rendered `starship.toml` for each machine with an available TOML
parser, for example `tomllib` from Python 3.11 or later. Check the rendered
`.config/mise/config.toml` with mise itself, which parses it offline.

On Windows, including in Git Bash, use the PowerShell form below instead of the
Bash one. mise 2026.12.6 there takes its home directory from the Windows profile
API (`SHGetKnownFolderPath`) and ignores `USERPROFILE` and `HOME`, so setting
them to the scratch home does not redirect it: mise still reads the real
`~/.config/mise/config.toml`. The PowerShell form names the rendered directory
with `MISE_CONFIG_DIR` instead.

On macOS and Linux, run mise under `env -i` so that inherited `__MISE_*`,
`XDG_CONFIG_HOME` and `MISE_CONFIG_DIR` values cannot reach it, with `HOME` set
to the scratch home, scratch `MISE_*_DIR` values, `MISE_OFFLINE=1` and `-C` a
directory outside that home. Take mise's directory from `env -i`, because in zsh
with mise activation `command -v mise` names a shell function, not the binary.
The block uses the `check_home` variable the setup block defined and the
session's `jq`.

Do not paste the Bash block whole. Run only through scratch-directory creation
first. Before its `config ls --json`, repeat the entire shown `env -i` prefix
with the same scratch `HOME`, `PATH`, `MISE_*_DIR`, `MISE_OFFLINE` and
`-C "$mise_scratch"`, replacing `config ls --json` with `trust --show`.
Inspect its exit status and output before running the remaining block. If the
check fails or lists any untrusted directory, do not run `config ls`; follow the machine
agreement's tool rules, including disposable-directory prerequisites and trust
stops, rather than trusting implicitly. Continue only after a fresh successful
check lists nothing untrusted; `No trusted config files found.` permits the
query. These trust requirements also govern the Windows form below.

Use the following example in those separate stages:

```bash
mise_dir=$(env -i PATH="$PATH" sh -c 'dirname "$(command -v mise)"')
mise_scratch=$(mktemp -d "${TMPDIR:-/tmp}/mise-check.XXXXXXXX") &&
  printf 'Scratch directory: %s\n' "$mise_scratch"
case $(uname -s) in
  MINGW* | MSYS* | CYGWIN*)
    echo 'On Windows, use the PowerShell form: mise there ignores HOME.'
    false ;;
  *)
    env -i PATH="$mise_dir:/usr/bin:/bin" HOME="$check_home" MISE_DATA_DIR="$mise_scratch/data" \
      MISE_STATE_DIR="$mise_scratch/state" MISE_CACHE_DIR="$mise_scratch/cache" MISE_OFFLINE=1 \
      mise -C "$mise_scratch" config ls --json > "$mise_scratch/config-ls.json" &&
      jq -r '.[] | .path, (.tools | join(" "))' "$mise_scratch/config-ls.json" ;;
esac
echo "rc=$?"
```

mise writes its output to a file first, so `jq` runs only when mise succeeded,
and `rc` is mise's exit status when it failed and `jq`'s otherwise. On macOS and
Linux the block prints a `Scratch directory:` line and then one configuration,
the rendered
`.config/mise/config.toml`, with the machine's tools: the shared tools for every
machine, `npm:agent-device`, `npm:simlock` and `android-cli` for both Macs, and the
two Windows tools, PowerShell and Python, only for `axpc`, then
`rc=0`. A parse error makes mise exit non-zero, so the block prints no
configuration and `rc` is not 0. In Git Bash and other MINGW, MSYS or Cygwin
shells the block does not run `config ls`: it names the PowerShell form and
prints `rc=1`. When you are done with the Bash block, [remove its scratch
directory](./verification-commands.md#remove-a-scratch-directory); it is separate from the setup block's
scratch home.

The PowerShell form needs PowerShell 7 and stops before doing anything in an
older shell, because Windows PowerShell 5.1's `ConvertFrom-Json` returns a JSON
array as one object, so the form could not read the listed paths and would fail
even a correct run. For the run it removes `XDG_CONFIG_HOME` and every
`MISE_*` and `__MISE_*` variable,
sets `MISE_CONFIG_DIR` to `.config\mise` under the rendered home, with scratch
`MISE_*_DIR` values and `MISE_OFFLINE=1`, and afterwards restores the removed
variables and removes its scratch directory. It prints the `config ls` JSON, in
which you check the machine's tools as above, and then `rc=`. `rc=0` means that
mise exited 0 and listed exactly one configuration, the rendered `config.toml`.
Otherwise `rc` is not 0: it is mise's exit status when mise failed, and 1, after
the paths listed, when mise exited 0 but listed another file, several files or
none. Anything else mise lists, such as a `conf.d` file or an `[env]` `_.file`
entry, would fail that comparison until the check is updated, should the
dotfiles ever manage one. The form was run natively on `axpc` with mise
2026.12.6 on 2026-12-23.

Before executing the PowerShell form, MUST complete the following guard steps:

1. Insert a trust guard in the executed copy inside `try`, after setting all
   scratch environment values and immediately before
   `$json = mise -C $scratch config ls --json`.
2. Run `mise -C $scratch trust --show` in that same environment from the guard.
   The guard MUST capture `$LASTEXITCODE` immediately after a successful launch.
3. Inspect the output under the stops above. Treat launch errors as guard
   failures rather than reading a stale exit code. On failure, an untrusted
   directory or an uninspected result, `throw` before `config ls`; do not
   continue merely because the command exited 0. Only a successful reviewed
   result listing nothing untrusted permits the query.
4. Preserve `finally` unchanged so every guard failure still restores the
   environment and removes scratch state. Do not execute the unmodified whole
   block without this guard.

Use the following example only with that guard in place:

```powershell
$renderedHome = 'C:\path\to\scratch\home'   # cygpath -w "$check_home" in Git Bash
& {
  if ($PSVersionTable.PSVersion.Major -lt 7) { throw 'This check needs PowerShell 7.' }
  $rendered = Join-Path $renderedHome '.config\mise\config.toml'
  # Outside the user profile: under it, mise would read a real ~/mise.toml or ~/mise.local.toml as an ancestor config.
  $scratch = Join-Path "$env:SystemDrive\" ('mise-check-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $scratch | Out-Null
  $saved = @{}
  Get-ChildItem Env: | Where-Object Name -Match '^(XDG_CONFIG_HOME$|MISE_|__MISE_)' | ForEach-Object { $saved[$_.Name] = $_.Value }
  try {
    foreach ($n in $saved.Keys) { Remove-Item "Env:\$n" -ErrorAction Ignore }
    $env:MISE_CONFIG_DIR = Join-Path $renderedHome '.config\mise'
    $env:MISE_DATA_DIR = "$scratch\data"; $env:MISE_STATE_DIR = "$scratch\state"
    $env:MISE_CACHE_DIR = "$scratch\cache"; $env:MISE_OFFLINE = '1'
    $json = mise -C $scratch config ls --json
    $miseRc = $LASTEXITCODE
    $json
    if ($miseRc -eq 0) {
      $paths = @($json | Out-String | ConvertFrom-Json | ForEach-Object path)
      if ($paths.Count -ne 1 -or $paths[0] -ne $rendered) {
        "Expected only $rendered, but mise listed:"
        $paths
        $miseRc = 1
      }
    }
    "rc=$miseRc"
  } finally {
    Get-ChildItem Env: | Where-Object Name -Match '^(__)?MISE_' | ForEach-Object { Remove-Item "Env:\$($_.Name)" -ErrorAction Ignore }
    foreach ($n in $saved.Keys) { Set-Item "Env:\$n" $saved[$n] }
    Remove-Item -Recurse -Force -LiteralPath $scratch
  }
}
```

After applying to a real home under [Post-merge application](../post-merge-application.md),
before either query below, run `mise -C "$HOME" trust --show` in the same
environment and observe the same failure and untrusted-directory stops. Only
then do `mise -C "$HOME" config ls` and `mise -C "$HOME" ls --current` show what
mise resolved. These are post-merge queries, not scratch-development commands.

### Verify agent-device and its launcher

Before action, MUST follow the [verification entry](./verification-commands.md#choose-checks-for-the-changed-surface).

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

Use a [scratch-state experiment](../../../config/dot_agents/docs/installing-tools.md#qualify-a-scratch-state-experiment)
that meets all of the installation guide's conditions to install just the
rendered Node and CLI declarations with a bare install. Save resolved versions
and inspect the actual executable launcher. Under a competing project Node
require that the launcher runs the resolved latest Node and the project retains
its own Node. Check installed CLI help against its versioned upstream contract.
Remove scratch resources after the last check that uses them;
[device exercises](./mobile-device-checks.md#exercise-the-guide) run through the
Mac's installed Simlock and agent-device. Do not apply candidate configuration or install into the real tool
store.

## Simlock configuration

Before action, MUST follow the [verification entry](./verification-commands.md#choose-checks-for-the-changed-surface).

In each Mac's scratch home, check the service file, the settings and the start
script. These commands start no daemon and no service:

```bash
plutil -lint "$check_home/Library/LaunchAgents/com.callstack.simlock.worker.plist"
plutil -convert json -o - "$check_home/Library/LaunchAgents/com.callstack.simlock.worker.plist" | jq .
jq . "$check_home/.simlock/config.json"
node --check "$check_home/.config/simlock/daemon.mjs"
```

Read the printed paths. Each path under a home starts with the real home
directory, because the templates use chezmoi's `homeDir`. A tool path goes
through mise's `latest` link, except `JAVA_HOME`, which holds the Java version
that the mise configuration pins. Neither file holds a token or an
`AGENT_DEVICE_*` variable.

Run the start script against a stand-in through a symlinked folder:

```bash
stand="$check_tmp/start-script"
mkdir -p "$stand/real"
printf '%s\n' 'import { pathToFileURL } from "node:url";' \
  'console.log(import.meta.url === pathToFileURL(process.argv[1]).href, process.argv.length);' \
  > "$stand/real/main.mjs"
ln -s real "$stand/latest"
node "$stand/latest/main.mjs"
node "$check_home/.config/simlock/daemon.mjs" "$stand/latest/main.mjs"
```

The first `node` command prints `false 2`, which shows that the stand-in notices a
symlinked path as Simlock's daemon does. The second `node` command prints `true 2`: the program
runs by its real path and sees no extra argument.

Simlock reads and validates both files, so after a change to either, compare the
keys with the current Simlock package: the service keys with `plistFor` in
`dist/ports/service/service-manager.js`, and the settings with the validators in
`dist/core/config/`. An unknown settings key only logs a warning. These checks do
not load the service or lease a device.

## Git and SSH identity

Before action, MUST follow the [verification entry](./verification-commands.md#choose-checks-for-the-changed-surface).

Check the rendered Git identity for the selected machine
(`chezmoi ... cat "$check_home/.gitconfig"`) and that no other machine's
identity or signing value appears. On Windows, the managed Git and SSH entry
files include `~/.gitconfig.local` and `~/.ssh/config.local`; render shows the
include lines, and the local files are the machine owner's to check.

Check the rendered Git credential entries for each selected machine, in the
file the scratch apply wrote. `--file` follows no include, so the query reads
only that file. A missing file also prints nothing and returns `rc=1`, so test
for it first:

```bash
test -f "$check_home/.gitconfig" || echo "no rendered .gitconfig"
git config --file "$check_home/.gitconfig" --get-regexp '^(include|credential)\.'
echo "rc=$?"
```

For `axpc`, expect the `include.path` line first, then for
`https://github.com` and for `https://gist.github.com` an empty `helper` and
then the `gh` helper under `mise/installs/gh/latest`. For `axmb` and `pbmb`,
expect no line and `rc=1`.

## Agent usage telemetry

Before action, MUST follow the [verification entry](./verification-commands.md#choose-checks-for-the-changed-surface).

Run the tests of the shared usage rules, of the Codex usage hook and of the issue
job's six-hour pass, which need Node and git, use invented data and send nothing
off the machine:

```bash
node --test tests/agent-usage/*.test.mjs
```

Then run the fixture check that [agent usage telemetry](../../agent-usage-telemetry.md#check-it)
describes, with `--pwsh` when the PowerShell scripts changed. It takes about a
minute or less and needs an Alloy binary and Node; installing one follows the
machine agreement's tool rules, and without them the check is reported
unchecked.

Then check the rendered files. `plutil -lint` accepts both `.plist` files under
`.config/alloy` on `axmb`, `bash -n` accepts `.config/alloy/agent-usage.sh` and
`.codex/hooks/report-repository.sh`, `node --check` accepts
`.config/alloy/agent-usage-tasks.mjs`, `.config/alloy/agent-usage-work.mjs`,
`.config/alloy/agent-usage-core.mjs`,
`.codex/hooks/report-usage.mjs` and `.codex/hooks/agent-usage-core.mjs`, and the two `.ps1` files on `axpc` parse
under [the parser rules](./verification-commands.md#powershell-parser-availability).
`pbmb` has no file under `.config/alloy`, `.codex/hooks` or
`.claude/mods/agent-usage`, and no `grafana-alloy` line in its `Brewfile`. The
Scheduled Task, the LaunchAgents, `report-usage.cmd` and the upload need a real
machine and are reported unverified.

Back to [Testing](./index.md).
