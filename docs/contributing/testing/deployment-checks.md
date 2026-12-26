---
type: "Procedure"
title: "Deployment checks"
description: "Check deployed inventory and lockfile bytes, machine selection, macOS exclusions and source attributes."
---

# Deployment checks

Contributors use this guide to check deployed inventory and lockfile bytes,
machine selection, macOS exclusions and source attributes.
Select only the applicable operations below; other platform and configuration checks
are selected separately through [verification selection](./verification-commands.md#choose-checks-for-the-changed-surface).

## Deployed file list

Before action, MUST follow the [verification entry](./verification-commands.md#choose-checks-for-the-changed-surface).

Check the ninety-four common files plus nine files on each Mac, or three
additional files on Windows, the telemetry files (eighteen on `axmb`,
fourteen on `axpc`, none on `pbmb`) and, on `axmb` alone, the two files of
[the `pm` command](#pm-command), against the
[inventory](../../profiles.md#deployed-files), the expected Git identity,
unchanged lockfile bytes and the selected mise definitions. The managed file
list has one hundred and twenty-three entries on `axmb`, one hundred and eleven on `axpc` and
one hundred and three on `pbmb`.
Both Macs add `~/.agents/docs/mobile-devices.md`, `~/.simlock/config.json`,
`~/Library/LaunchAgents/com.callstack.simlock.worker.plist` and
`~/.config/simlock/daemon.mjs`. macOS also creates the
`Repositories` directory, which appears in `managed --include dirs`. Its source
`.keep` is for Git and is excluded from deployment and from the managed file
list.

Check the inventory outputs:

- `chezmoi "${check_args[@]}" managed --include files | wc -l` prints 123 for `axmb`, 111 for `axpc` and 103 for `pbmb`.
- `chezmoi "${check_args[@]}" managed --include symlinks` prints `.claude/skills/pm` for `axmb` and nothing for `axpc` and `pbmb`.
- On every machine, the list holds `.claude/mods/tui-panes/.claude-plugin/plugin.json`, and `grep -rl 'statusline\.sh' "$check_home"` prints nothing.
- [Deployed lockfile bytes](#deployed-lockfile-bytes) checks that the selected lockfile reached the home unchanged.

For the index and procedures, run [Deployed guide checks](./deployed-guide-checks.md).

For `mobile-devices.md`, check that both Macs manage identical guide bytes and
that both agreement copies on each Mac link to `~/.agents/docs/mobile-devices.md`.
Confirm Windows has neither link nor managed path. Before applying Windows,
seed an unrelated file at that destination; confirm it survives byte for byte.
Separately seed an unmanaged guide on the work Mac and rehearse the rollout
stop: leave it unchanged and unadopted until its owner reconciles the conflict.
A guide-only change affects both Macs; shared ignore-rule edits affect all three.

For Simlock's three files, check in each Mac's scratch home that `~/.simlock` is
`0700` and `~/.simlock/config.json` is `0600`, and run
[Simlock's configuration](./tool-checks.md#simlock-configuration).
Seed `~/Library` and `~/Library/LaunchAgents` at `0700` before a scratch apply,
and confirm that both keep that mode. Confirm that Windows manages none of the
three.

## pm command

Before action, MUST follow the [verification entry](./verification-commands.md#choose-checks-for-the-changed-surface).

The command's two files and one link reach `axmb` alone, inside two directories
that the skills CLI also fills. In an `axmb` scratch home, before the first
apply, seed a skill folder under `.agents/skills/`, its relative link and a
`synced/` folder under `.claude/skills/`, and a `.agents/.skill-lock.json`
identical to the source. After the apply:

- `cmp` finds the deployed `SKILL.md` and `agents/openai.yaml` identical to
  their sources, and `readlink "$check_home/.claude/skills/pm"` prints
  `../../.agents/skills/pm`.
- The seeded folder, link and `synced/` content are unchanged, both skill
  directories keep mode `755`, and the lockfile holds the same bytes.
- `diff` is empty, and a second apply changes nothing.

For `pbmb` and `axpc`, `managed --include files,dirs,symlinks` prints no `pm`
path and neither skill directory, and `ignored` lists `.agents/skills` and
`.claude/skills`. For a change to the
[path checks](../../installation/install-command.md#check-the-pm-command-paths-on-axmb),
rehearse them with `HOME` set to a scratch directory: a clean home prints
`clear`, and each case the procedure names stops.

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
`chezmoi ... ignored` lists `.agents/docs/mobile-devices.md`, `.claude/monthly-budget.sh`,
`.codex/hooks/report-repository.sh`,
`.config/alloy/agent-usage-core.mjs`, `.config/alloy/agent-usage-tasks.mjs`,
`.config/alloy/agent-usage-work.mjs`,
`.config/alloy/agent-usage.sh`,
`.config/alloy/local.agent-usage-alloy.plist`,
`.config/alloy/local.agent-usage-tasks.plist`, `.config/karabiner`,
`.config/simlock`, `.simlock`, `.zshenv`, `.zshrc`, `Brewfile`, `Library` and
`Repositories`, and none of them appears in `managed`.

## Attributes and modes

Before action, MUST follow the [verification entry](./verification-commands.md#choose-checks-for-the-changed-surface).

Preserve executable and private attributes when moving sources, and verify the
resulting destination modes on POSIX and the native ACL requirements on
Windows. See [Check attributes and modes](./debugging-configuration.md#check-attributes-and-modes).

Back to [Testing](./index.md).
