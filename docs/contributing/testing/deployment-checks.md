---
type: "Procedure"
title: "Deployment checks"
description: "Check deployed inventory and lockfile bytes. Verify machine selection and macOS exclusions. Inspect source attributes. Check the Claude Code /coord menu on axmb."
---

# Deployment checks

Check the deployed inventory and lockfile bytes. Verify machine selection and
macOS exclusions. Inspect source attributes.
The `/coord` menu check on `axmb` requires the Claude Code client.
Get separate maintainer authorization for the isolated check before merge
or to start a fresh loading session after apply.
Select only the applicable operations below; other platform and configuration checks
are selected separately through [verification selection](./verification-commands.md#choose-checks-for-the-changed-surface).

## Deployed file list

Before action, MUST follow the [verification entry](./verification-commands.md#choose-checks-for-the-changed-surface).

Compare the managed files with the [inventory](../../profiles.md#deployed-files).
Check the following counts for the selected machine:

| Machine | Common files | OS additions | Telemetry files | Coordination guide | `/coord` command | Total files |
|---|---:|---:|---:|---:|---:|---:|
| `axmb` | 135 | 10 | 18 | 1 | 1 | 165 |
| `axpc` | 135 | 3 | 14 | 0 | 0 | 152 |
| `pbmb` | 135 | 10 | 0 | 0 | 0 | 145 |

Both Macs receive the following files among their OS additions:

- `~/.agents/docs/mobile-devices.md`
- `~/.agents/docs/maestro.md`
- `~/.simlock/config.json`
- `~/.config/simlock/start.sh`

On macOS, `managed --include dirs` also lists `Repositories`. Chezmoi excludes
its source `.keep` from deployment and the managed file list.

Check the inventory outputs:

- `chezmoi "${check_args[@]}" managed --include files | wc -l` prints the total for the selected machine.
- `chezmoi "${check_args[@]}" managed --include symlinks` prints nothing for all three machines.
- On every machine, the list holds `.claude/mods/tui-panes/.claude-plugin/plugin.json`, and `grep -rl 'statusline\.sh' "$check_home"` prints nothing.

Check the following contents separately:

- Compare the rendered Git identity with the expected identity for the machine.
- Verify [deployed lockfile bytes](#deployed-lockfile-bytes) against the selected lockfile.
- Compare the rendered mise definitions with the selected machine's definitions.

For the index and procedures, run [Deployed guide checks](./deployed-guide-checks.md).

For `rex-coordination.md`, check that `axmb` alone manages it, and that both of
its agreement copies link to `~/.agents/docs/rex-coordination.md`. On `pbmb` and
`axpc`, `ignored` lists `.agents/docs/rex-coordination.md`, and neither the
agreement nor the index names it.

For [`/coord`](../ai-agents/skill-sets.md#ongoing-coordination-on-axmb), check
that only `axmb` lists `.claude/commands` in `managed --include dirs` and
`.claude/commands/coord.md` in `managed --include files`. After the scratch
apply, compare the command with its source on `axmb`:

```sh
cmp "$check_home/.claude/commands/coord.md" config/dot_claude/commands/coord.md
```

On `pbmb` and `axpc`, `ignored` lists `.claude/commands` and a fresh scratch
home has no such directory. On `axmb`, check for `disable-model-invocation: true`
and one `$ARGUMENTS` placeholder.

Review [delivery authorization](../../governance/change-authority.md#authorizing-delivery-operations)
before checking the Claude Code menus. Limit discovery to those menus.
Before merge, use an isolated session only with the maintainer's authorization.
Supply no real credentials.
The settings below alone do not block network access or macOS Keychain access.
Follow these steps in the isolated session:

1. Record the original working directory and `TMPDIR`. Create one private
   scratch directory under the original `TMPDIR` and print its path immediately:

   ```bash
   coord_tmp=$(mktemp -d "${TMPDIR:-/tmp}/dotfiles-coord.XXXXXXXX") &&
     printf 'Scratch directory: %s\n' "$coord_tmp"
   ```

   Stop on failure. Under that directory, create separate directories for
   `HOME` and `CLAUDE_CONFIG_DIR`. Copy only `commands/coord.md` from the
   scratch `axmb` render into the config directory. Omit settings and hooks.
   Use synthetic onboarding state only if needed.
2. Create a private `TMPDIR` and an empty working directory under the same
   scratch root. Clear inherited variables with `env -i` and set the temporary
   paths explicitly.
   Set `ANTHROPIC_API_KEY` to a dummy value and
   `ANTHROPIC_BASE_URL=http://127.0.0.1:1`. Disable nonessential traffic with
   `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`.
3. Start Claude Code from the empty working directory with
   `--setting-sources user --strict-mcp-config --mcp-config '{"mcpServers":{}}'`.
   Stop if Claude Code asks for login.
4. Open `/skills` and filter for `coord`. Verify that the personal entry is
   user-only. Match the slash menu's purpose to the rendered `description`.
   Do not submit a prompt, send examples or launch a task.

Close the isolated session even on failure or interruption. Restore the
original working directory and `TMPDIR` before following
[scratch cleanup](./verification-commands.md#remove-a-scratch-directory).

After the confirmed apply on `axmb`, repeat only the menu check in step 4.
Confirmation to apply alone does not authorize a fresh Claude Code session.
Start one only if the maintainer's confirmation names a loading session on
`axmb`. Otherwise, use an existing client or leave the check to the maintainer
if none is open.

For `mobile-devices.md` and `maestro.md`, check that both Macs manage identical
guide bytes and that both agreement copies on each Mac link to
`~/.agents/docs/mobile-devices.md`. Confirm Windows has neither that link nor
either managed path. Before applying Windows, seed an unrelated file at each of
the two destinations; confirm both survive byte for byte. Separately seed an
unmanaged guide at each destination on the work Mac and rehearse the rollout
stop: leave it unchanged and unadopted until its owner reconciles the conflict.
A guide-only change affects both Macs; shared ignore-rule edits affect all three.

For Simlock's two files, check in each Mac's scratch home that `~/.simlock` is
`0700`, `~/.simlock/config.json` is `0600` and `~/.config/simlock/start.sh` is
`0755`, and run
[Simlock's configuration](./tool-checks.md#simlock-configuration).
Confirm that neither Mac manages a login service file or `daemon.mjs` for
Simlock, and that Windows manages none of Simlock's files.

## Global skill directories

Before action, MUST follow the [verification entry](./verification-commands.md#choose-checks-for-the-changed-surface).

In a disposable source copy, create `config/dot_agents/skills/probe/SKILL.md`
with sample text and `config/dot_claude/skills/symlink_probe` containing
`../../.agents/skills/probe`. For each machine, inspect
`managed --include files,dirs,symlinks` with that source in the scratch run.
Neither `.agents/skills` nor `.claude/skills` nor anything below
either directory may appear. Check [Git's exclusions](./skill-checks.md#skill-sets-and-lockfiles)
separately. The recorded lockfile remains a managed file.

Seed a scratch home with a skill body, a relative Claude Code link, a
`synced/` folder with an unrelated file, and a copy of the selected lockfile.
Include the former command's two files and link on the upgrade path.
Record file hashes, modes and link targets. Inspect the preview, apply twice
and verify the inventory and bytes are unchanged on both passes. A clean
installation receives no old command. The CLI installs the new skills.

Before [retiring pm on axmb](../../installation/install-command.md#retire-pm-on-axmb),
rehearse the exact instructions there in separate scratch homes. A matching
installation loses only the two files, the relative link and the two empty
directories. Check each deviation independently. Change a file, add an extra
one, redirect the link, replace it with a real directory, link either source
directory or either file, or add a lockfile entry. Also try a neighboring
link to the old skill, a chained link through the old Claude Code link, a
path through `pm/../other`, a dangling link and a linked external directory
whose `SKILL.md` points into the old skill. Every deviation must stop
before the first removal. Compare neighboring skill hashes, link targets and
lockfile bytes before and after every run.

## Deployed lockfile bytes

Before action, MUST follow the [verification entry](./verification-commands.md#choose-checks-for-the-changed-surface).

After the selected scratch render, run `cmp "$check_home/.agents/.skill-lock.json" "config/.skill-locks/$machine.json"`.
No output and exit 0 mean the CLI-generated lockfile reached the home byte for
byte. This check does not require the deployed-guide bundle procedure. Select
[skill checks](./skill-checks.md#skill-sets-and-lockfiles) separately for the
applicable overlap and inventory obligations.

## Machine selection and initialization

Before action, MUST follow the [verification entry](./verification-commands.md#choose-checks-for-the-changed-surface).

Reject invalid machine and OS pairs before any destination write: three
supported pairs render, and the other combinations fail with the destination
still empty. An expected preview failure does not replace the independent
invalid-pair apply or its empty-destination assertion. Test initial selection,
reuse and explicit reselection when changing init logic. The exact commands and
the expected error for each pair are
in [Check machine selection](./debugging-configuration.md#check-machine-selection).

## macOS-only files

Before action, MUST follow the [verification entry](./verification-commands.md#choose-checks-for-the-changed-surface).

On macOS, parse the Karabiner JSON with `jq empty "$check_home/.config/karabiner/karabiner.json"`,
check that its directory is `0700` and that both Claude scripts,
`session-start.sh` and `monthly-budget.sh`, are `0755`
(`stat -f '%Lp %N' <path>`). Parse `.zshenv` and `.zshrc` with `zsh -n`, and
check that `.zshenv` appends the Android SDK directories to `PATH` after the
mise activation, so that mise's `android` comes before the SDK's. For `axpc`,
`chezmoi ... ignored` lists `.agents/docs/maestro.md`,
`.agents/docs/mobile-devices.md`,
`.agents/docs/rex-coordination.md`, `.claude/commands`,
`.claude/monthly-budget.sh`, `.codex/hooks/report-repository.sh`,
`.config/alloy/agent-usage-core.mjs`, `.config/alloy/agent-usage-tasks.mjs`,
`.config/alloy/agent-usage-work.mjs`,
`.config/alloy/agent-usage.sh`,
`.config/alloy/local.agent-usage-alloy.plist`,
`.config/alloy/local.agent-usage-tasks.plist`, `.config/karabiner`,
`.config/simlock`, `.local`, `.simlock`, `.zshenv`, `.zshrc`, `Brewfile` and
`Repositories`, and none of them appears in `managed`.

## Attributes and modes

Before action, MUST follow the [verification entry](./verification-commands.md#choose-checks-for-the-changed-surface).

Preserve executable and private attributes when moving sources, and verify the
resulting destination modes on POSIX and the native ACL requirements on
Windows. See [Check attributes and modes](./debugging-configuration.md#check-attributes-and-modes).

Back to [Testing](./index.md).
