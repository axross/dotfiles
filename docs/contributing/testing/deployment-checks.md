---
type: "Procedure"
title: "Deployment checks"
description: "Check deployed inventory, machine selection, macOS exclusions and source attributes."
---

# Deployment checks

Contributors use this guide to check deployed inventory, machine selection, macOS
exclusions and source attributes.
Select only the applicable operations below; other platform and configuration checks
are selected separately through [verification selection](./verification-commands.md#choose-checks-for-the-changed-surface).

## Deployed file list

Before any action in this section, MUST follow [Shared verification prerequisites](./verification-commands.md#shared-verification-prerequisites)
and [select the union of applicable checks](./verification-commands.md#choose-checks-for-the-changed-surface).
For rendered checks, MUST use [scratch setup and apply checks](./verification-commands.md#render-a-machine-in-a-scratch-home)
for each selected profile, keeping dependent blocks in that setup shell. Complete
setup before the checks below; seed preservation cases before their apply and
follow the shared inspection and apply sequence when the operation calls for it.

Check the twenty common files plus five files on each Mac, or three
additional files on Windows, against the
[inventory](../../profiles.md#deployed-files), the expected Git identity,
unchanged lockfile bytes and the selected mise definitions. The managed file
list has twenty-five entries on each Mac and twenty-three on `axpc`.
Both Macs add `~/.agents/docs/mobile-devices.md`. macOS also creates the
`Repositories` directory, which appears in `managed --include dirs`. Its source
`.keep` is for Git and is excluded from deployment and from the managed file
list.

- `chezmoi "${check_args[@]}" managed --include files | wc -l` prints 25 for each Mac and 23 for `axpc`.
- `cmp "$check_home/.agents/.skill-lock.json" "config/.skill-locks/$machine.json"` shows the lockfile reached the home byte for byte.

For the index and procedures, run [Deployed guide checks](./deployed-guide-checks.md).

For `mobile-devices.md`, check that both Macs manage identical guide bytes and
that both agreement copies on each Mac link to `~/.agents/docs/mobile-devices.md`.
Confirm Windows has neither link nor managed path. Before applying Windows,
seed an unrelated file at that destination; confirm it survives byte for byte.
Separately seed an unmanaged guide on the work Mac and rehearse the rollout
stop: leave it unchanged and unadopted until its owner reconciles the conflict.
A guide-only change affects both Macs; shared ignore-rule edits affect all three.

## Machine selection and initialization

Before any action in this section, MUST follow [Shared verification prerequisites](./verification-commands.md#shared-verification-prerequisites)
and [select the union of applicable checks](./verification-commands.md#choose-checks-for-the-changed-surface).
For rendered checks, MUST use [scratch setup and apply checks](./verification-commands.md#render-a-machine-in-a-scratch-home)
for each selected profile, keeping dependent blocks in that setup shell. Complete
setup before the checks below; seed preservation cases before their apply and
follow the shared inspection and apply sequence when the operation calls for it.

Reject invalid machine and OS pairs before any destination write: three
supported pairs render, and the other combinations fail with the destination
still empty. Test initial selection, reuse and explicit reselection when
changing init logic. The exact commands and the expected error for each pair are
in [Check machine selection](./debugging-configuration.md#check-machine-selection).

## macOS-only files

Before any action in this section, MUST follow [Shared verification prerequisites](./verification-commands.md#shared-verification-prerequisites)
and [select the union of applicable checks](./verification-commands.md#choose-checks-for-the-changed-surface).
For rendered checks, MUST use [scratch setup and apply checks](./verification-commands.md#render-a-machine-in-a-scratch-home)
for each selected profile, keeping dependent blocks in that setup shell. Complete
setup before the checks below; seed preservation cases before their apply and
follow the shared inspection and apply sequence when the operation calls for it.

On macOS, parse the Karabiner JSON with `jq empty "$check_home/.config/karabiner/karabiner.json"`,
check that its directory is `0700` and that both Claude scripts are `0755`
(`stat -f '%Lp %N' <path>`). For `axpc`, `chezmoi ... ignored` lists
`.config/karabiner`, `.zshenv`, `.zshrc`, `Brewfile` and `Repositories`, and
none of them appears in `managed`.

## Attributes and modes

Before any action in this section, MUST follow [Shared verification prerequisites](./verification-commands.md#shared-verification-prerequisites)
and [select the union of applicable checks](./verification-commands.md#choose-checks-for-the-changed-surface).
For rendered checks, MUST use [scratch setup and apply checks](./verification-commands.md#render-a-machine-in-a-scratch-home)
for each selected profile, keeping dependent blocks in that setup shell. Complete
setup before the checks below; seed preservation cases before their apply and
follow the shared inspection and apply sequence when the operation calls for it.

Preserve executable and private attributes when moving sources, and verify the
resulting destination modes on POSIX and the native ACL requirements on
Windows. See [Check attributes and modes](./debugging-configuration.md#check-attributes-and-modes).

Back to [Testing](./index.md).
