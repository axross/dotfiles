---
type: "Procedure"
title: "Mobile-device checks"
description: "Exercise the mobile-device guide and restore dedicated virtual devices, retaining private evidence and native ownership guards."
---

# Mobile-device checks

Contributors verifying the mobile-device guide use this procedure for disposable
fixtures, dedicated virtual-device exercises and restoration. Shared text checks
remain in the agreement procedure linked below.

Before any check, MUST follow [Shared verification prerequisites](./verification-commands.md#shared-verification-prerequisites)
and [select the union of applicable checks](./verification-commands.md#choose-checks-for-the-changed-surface).

Also run the [shared agreement checks](./agreement-checks.md), including its helper
and all shared Mac text checks in their documented shell order. Before any device
provisioning or operation, MUST read and follow the deployed `~/.agents/docs/mobile-devices.md`; it owns device
selection, claims, identity checks and cleanup. To verify a changed guide, MUST read the deployed guide first, then
exercise the candidate rendered in a scratch home. The candidate uses the guide's real state directory, CoreSimulator
device set and AVD home, and only the devices and records it creates may persist. Before starting, confirm that no
other session on the Mac holds a guard or a dedicated device.

Before native exercises, MUST complete the isolated scratch launcher preparation in
[Verify agent-device and its launcher](./tool-checks.md#verify-agent-device-and-its-launcher).
Retain that exact installation through device verification, restoration and
cleanup; remove its scratch resources only after their last dependency finishes.

For the mobile-device guide, keep raw device evidence local and run this checklist:

- Parse every `bash` fence with `bash -n` and read the rendered guide on both Macs.
  Check fixed selections against installed definitions: iPhone 18 Pro, iPad
  (A16) and iPhone Duo on iOS 27.3; official `pixel_10_pro` and
  `pixel_10_pro_fold`, Command-line Tools 24.0, Android 17 API 37.0 Google APIs
  arm64-v8a. Check the device names: `Agentic <model> iOS 27.3` for the three
  simulators, and the unchanged AVD names with their `Agentic` display names.
  Check project, issue and machine names and
  checkout-only links with the [shared Mac guide text checks](./agreement-checks.md#check-shared-agreement-text).
- Exercise first creation, reuse, unmatched records, duplicate/busy targets,
  interrupted creation and missing prerequisites with disposable inventories.
  Confirm errors from the AVD-name search cannot authorize creation.
- Exercise missing, empty, malformed, symlinked and different AVD instance
  markers, plus known copies. Require unchanged records and no device operation.
- Exercise claim contention and each occupied emulator port separately, including
  an empty inventory/record store. Require no AVD creation or boot. Reject all
  documented Android location and adb-server overrides before Android operations.
  Inject `lsof` status 1 with diagnostics and a failed process inventory; both
  must stop before creation or boot. Cover `ANDROID_SDK_HOME`,
  `ANDROID_PREFS_ROOT`, `TEST_TMPDIR` and inconsistent `ANDROID_SDK_ROOT`.
  Provide a competing emulator/qemu process with the exact AVD token but no
  records or files; require no creation. Repeat before boot, and confirm the
  checking shell/awk command and an unrelated AVD do not block it.
- Exercise the adb-server preflight with no listener, the selected compatible
  server, an incompatible protocol, an unknown executable and query errors.
  Require every unsafe case to stop before a server-using adb call, including
  fresh-shell recovery, without replacing the shared server.
- Run these Android package checks with disposable commands after the identity
  checks have written their working files:
  - Require those checks to refresh their files. Compare the saved list with
    the exact query output, including a successful empty result.
  - Repeat capture. Try an existing empty file and a directory. Test both live
    and dangling links. Require failure without changing any entry or target.
  - Fail an identity check. Require no new baseline and no helper use.
    Repeat with a query timeout and with failure after partial output.
  - Make the writer fail after a partial write while the query succeeds.
    Require capture to stop before helper use. Confirm that it leaves no new
    baseline and prints no success digest.
  - Verify the retained digest in the original shell and a fresh shell.
    Preserve an existing helper. With a verified empty baseline, remove
    only the helper this run added and confirm its absence by querying again.
  - Require missing or changed evidence to block removal in both shells.
    Include an empty file without a verified digest.
- Exercise hung simulator boot/status, Android readiness and screenshot retries.
  Hang each process/start-time/command and lsof identity/port/holder probe too.
  Confirm calls and pauses obey their shared deadlines, query timeouts prevent
  device mutation, and records survive.
- Recover in a fresh shell using the original independently retained token and
  `kind`, and helper-only blocks. For a device outside the five, recover before
  its record, after its boot and with a record but no confirmed boot. Verify
  missing or mismatched evidence stops cleanup; compare preserved initial
  inventories and setting originals afterwards.
  Confirm Apple cleanup skips `Shutdown`, shuts down only `Booted` or `Booting`,
  and stops on unknown states or a failed state query.
- Use disposable command substitutes for app installation, launch, interaction,
  logs and connection cleanup. Replace a reverse mapping's host endpoint and
  confirm cleanup leaves it intact. Check the `install -t` example for a
  test-only APK.
- In fixtures only, exercise live and dangling XCTestDevices links, an absent
  main path plus a backup directory/link/other entry, and inconclusive path
  inspection. Require both paths unchanged and no daemon start.
- Seed foreign/unidentifiable daemons across state directories, an unrelated
  stale host claim, and pending IME recovery without a claim. Read both normal
  and stale JSON status through explicit unpinned config: an empty stale
  `.data.claims` cannot prove no live owner; inspect `.data.devices` too. Require zero
  starts, replacements or stops and unchanged claims/recovery records, even
  when the requested platform is iOS. Cover contention with the machine-wide
  guard, a legacy whole-set guard and a legacy per-target guard; fresh-shell
  recovery must reject a different owner or kind and handle interruption before
  CLI config exists. Check override rejection before status,
  jq-generated iOS/Android device pins, Android allowlist/testIme defaults,
  platform-specific flags, wrapper deadlines and retention of its required guard.
  Reject a wrong kind/platform pairing in both platform selectors before
  provisioning/marker writes, and a second kind while the guard is held. Inject an incompatible PATH adb and absent/decoy inherited package
  variables; native paths must use the verified absolute adb and retained bundle.
  Exercise both Apple boot routes with missing/pre-existing/new helpers, requiring
  pre-helper inventory and a proven post-close cleanup route before cold CLI use.
- Simulate a late accessibility write during close for absent, disabled and
  enabled originals. Require restoration only after runner teardown and fresh
  ownership checks. Reject Android settings that match before shutdown but
  differ on cold boot; retain all private evidence on uncertainty.
- Extract the guide's own code from the rendered file and run it under
  `/bin/bash` with a disposable state directory and command substitutes:
  - Run repeated races of two and three contenders, at least 20 rounds, and
    require exactly one winner in each round. Include a dedicated kind against
    `other`.
  - Cover an empty `guards/`, an absent `guards/`, a hidden entry under it, an
    entry that disappears between listing and testing it, a symlink or file at
    each guard path, a failed write and a `mkdir` failure that is not a busy
    guard. Cover a legacy entry that appears after `mkdir`, and `in-use` that
    appears during the wait.
  - Run the waiter against a free and a held guard, a shortened deadline, a
    re-run with the same deadline, and deadlines with a leading zero, an
    overflow, milliseconds, a past value and a value too far ahead. Require an
    unchanged guard, and output that shows only the age and a validated kind.
  - Interrupt a run after `mkdir`, after the `owner` write, after the work
    directory is removed, after `kind` is removed and after `owner` is removed,
    then recover.
  - Stop before a change, after a change with confirmed cleanup and with
    unconfirmed cleanup. Change an unrelated device's state during a run.
  - Run discovery with a runtime that lacks the Duo type and with a missing Fold
    profile. Run an Apple kind with no Android variables set.
  - Run the display-name step with the key absent, correct, different and
    duplicated.
  - Capture an Android screen when `screencap` writes a warning before the image,
    and on the Fold with its inner panel listed and missing. Require a named
    panel on the Fold and a failure for anything that is not a PNG.
  - For `other`, cover the record, matching and mismatching cleanup, and
    recovery.
- Check each host's waiting route with a fixture guard that a timer releases
  after 11 minutes, past Claude Code's 10-minute foreground limit and Codex's
  5-minute default window. On Claude Code, run the wait as a background command
  from an interactive session and count the wake-ups and output lines. On Codex,
  use a session with the configured `background_terminal_max_timeout` and count
  the collection calls.
- Using the exact scratch-installed launcher, give each of iPhone 18 Pro, iPad
  (A16), iPhone Duo and Pixel 10 Pro Fold the full exercise: create, boot, claim,
  CLI open, app launch, snapshots, Japanese input, restoration, shutdown and
  release. Interact from compact current snapshots and capture/read a local PNG.
  Native creation and exact-port Android boot remain guarded. Use app-less CLI
  open first where safe; choose the iOS boot path before any runner/helper
  setting change.
  - Run the iPhone exercise with `ANDROID_HOME` and `ANDROID_SDK_ROOT` unset.
  - Cold-boot the Duo at least twice to check the lit panel and the screen
    deadline. On the Duo and the Fold, run `fold open` and `fold closed`, capture
    the lit screen after each and restore the baseline pose.
  - For the existing Pixel 10 Pro, run only its native check, boot, screenshot
    and release, and confirm that nothing but its display name changed. The Fold
    exercises the same Android code paths in full.
  - For a device outside the five, create one throwaway stock-type simulator,
    name it as the destination, boot, capture, shut down and release through that
    route, then delete the simulator.
  - Confirm that the display names survive a boot and shutdown and that
    `emu avd name` still returns the AVD name. Ask a person to look at the names
    in Xcode and Android Studio, and report that check as not done otherwise.
- While each original session remains usable, open the exact ID under a different
  session from another workspace. Require JSON `DEVICE_IN_USE` with matching
  live owner/target and `DEVICE_CLAIM_LIVE_OWNER` across daemons. Timeout,
  uncertain ownership and pending recovery do not prove contention.
- On each target that gets the full exercise, use the ordinary OS software keyboard, with Android
  `--no-test-ime`, to compose `にほん`, choose `日本` and read back committed text
  as separate observations. Use full JSON snapshots without `-i` for current
  keyboard rectangles and viewport
  coordinates; inspect underlined composition, choose the candidate, and read
  focused committed text plus screenshot without requiring a clearing-field blur.
  Restore the recorded original keyboard/layout selection and remove only added
  layouts.
  Finished text insertion cannot substitute. If normal
  input fails, diagnose, compare alternatives and obtain the owner's decision
  before any workaround or completion claim.
- Require all owned targets shut down, no remaining CLI claim, unrelated
  identities/states unchanged, and every temporary setting restored (including
  original absence). Stop remaining test daemons and remove scratch resources
  after their last use; inspect only recorded own artifacts outside the daemon
  state, never sweep shared agent-device caches. Keep raw evidence private and
  report only sanitized per-target results and limits. These checks establish virtual-device evidence,
  never physical-device or application regression testing.

## Restore and verify mobile devices

Before any restoration action, MUST follow [Shared verification prerequisites](./verification-commands.md#shared-verification-prerequisites),
[select the union of applicable checks](./verification-commands.md#choose-checks-for-the-changed-surface),
and read and follow the deployed `~/.agents/docs/mobile-devices.md` for device
selection, claims, identity checks and cleanup. When the guide itself is under test, read it first, then follow the
candidate rendered in a scratch home, as above. Retain its native ownership guards.
Use the exact retained scratch installation from [Verify agent-device and its
launcher](./tool-checks.md#verify-agent-device-and-its-launcher) through
restoration and cleanup.

Run these steps in order, retaining the native guard:

1. Save complete keyboard/accessibility/NSGlobalDomain originals and app
   inventories before helper use. Native iOS exports follow boot and precede CLI
   open. Cold CLI iOS must first prove app-less open and capture `listapps`
   before a runner; choose native preboot if post-close restoration or helper
   removal needs a running device. Retain the Android baseline digest privately
   outside the guard. Verify it before reusing `$work/packages.before.txt`.
2. Restore in-session changes and close; independently verify claim release,
   shutdown results and final runner exit, stopping only the verified test daemon
   if required. Compare complete keyboard/accessibility domains and relevant
   global keys. Restore attributable differences with original types/absence,
   skipping delete for an already absent key and preserving unrelated OS caches.
3. Compare inventories and remove only newly added verified runner/snapshot
   helpers through checked, bounded native commands. Preserve pre-existing
   helpers. App-build removal needs the independently retained bundle plus
   matching install/absence/cleanup-authority evidence in normal and fresh shells;
   missing or inherited identifiers never authorize uninstall.
4. Verify shutdown and persistence. On iOS compare backing plists with `plutil -p`.
   On Android allow settings writes to settle, shut down, repeat identity/claim/
   port/server checks, cold-boot the same AVD with `-no-snapshot`, compare originals
   before helper/app use, and shut down again.

Back to [Testing](./index.md).
