---
type: "Procedure"
title: "Shared mobile devices"
description: "Get a simulator or emulator from Simlock's queue, run one focused check and give it back, recover from errors, and use a target outside Simlock."
---

# Shared mobile devices

Use this guide when you need a simulator, an emulator, a phone or agent-device on
this Mac. Agent sessions share five test devices through Simlock, a device queue
that runs at most one at a time. agent-device reaches them through it, at the
address already set in `AGENT_DEVICE_DAEMON_BASE_URL`.

You need the mise-managed `agent-device` and `simlock`. The app repository owns
its build commands, accounts and tests. A missing tool, device or image means
stop and report, not install or download. Tool and mise trust rules are in
`~/.agents/AGENTS.md`, section "Installing Tools".

## Targets

Choose the row that fits the work, and use its three values in `open`:

| Need | `--platform` | `--device` | `--os` |
| --- | --- | --- | --- |
| iPhone, or other iOS work | `ios` | `"iPhone 18 Pro"` | `27.3` |
| iPad or iOS tablet layout | `ios` | `"iPad (A16)"` | `27.3` |
| iOS foldable layout or folding | `ios` | `"iPhone Duo"` | `27.3` |
| Phone layout, or other Android work | `android` | `"Pixel 10 Pro"` | `37.0` |
| Android foldable, tablet or large-screen layout | `android` | `"Pixel 10 Pro Fold"` | `37.0` |

Get these five only through Simlock. If the repository fixes one of them as its
destination and the human names none, use it. Ask when the platform is unclear.

**A device outside these five** (another model or OS version, a repository's own
destination, a phone): ask the human every time, and do nothing with that
device before the answer. Say in the question whether Simlock can lease it.
`simlock catalog`, under [Simlock commands](#simlock-commands), lists what it can.
After a yes, if the catalog lists the device, lease it as in
[One use](#one-use), with its model and OS from the catalog. If the catalog does
not list it, follow [Outside Simlock](#outside-simlock).

## Name your session

All agents on this Mac share one Simlock token, so a command without a session
name can reach another agent's session. Each session, and each subagent that uses
a device, chooses its own name, such as the task and four random characters.
Start every shell call that runs agent-device with it, because a later call may
not keep the variable. In the commands below, replace each word in capitals:

```bash
export AGENT_DEVICE_SESSION=YOUR_NAME
```

## Codex runs these commands outside its sandbox

In Codex, run every `simlock` and `agent-device` command with escalated
permissions from the first call. The sandbox blocks the connection to the local
service, and `simlock daemon status` then prints `Daemon stopped` although the
service runs. Only a result from outside the sandbox counts. If the escalation is
refused, stop and report that.

## One use

Keep one use short: at most 15 minutes from when `open` returns. Split longer
work into separate uses. Simlock takes back a device that stays idle for about 5
minutes, so finish builds and other preparation before step 4. Do each use in the
following order:

1. Build for a generic simulator destination
   (`-destination 'generic/platform=iOS Simulator'`) or with Gradle. Never use
   `expo run:ios`.
2. Check the service: `simlock daemon status`. See
   [When the service is down](#when-the-service-is-down).
3. Connect to Simlock. The profile holds a token; do not print or copy it. Add
   `--force` if this session's last use was on the other platform, because the
   old connection stays bound to it.

   ```bash
   agent-device connect --remote-config ~/.simlock/agent-device-profile.json
   ```

4. Lease a device with a row of the table. `open` waits in the queue; see
   [Waiting for a device](#waiting-for-a-device). Name all three options every
   time you ask for a device: without `--device`, Simlock can pick a model
   outside the table.

   ```bash
   agent-device open --platform ios --device "iPhone 18 Pro" --os 27.3
   ```

5. Install and launch the app, then run one focused check. Run `open APP_ID`
   only while you hold the device; otherwise it can ask for another one:

   ```bash
   agent-device install APP_ID APP_OR_APK_PATH
   agent-device open APP_ID
   agent-device snapshot -i
   agent-device screenshot LOCAL_PATH.png
   ```

6. Give the device back as soon as the check ends, also after a failure:

   ```bash
   agent-device close
   ```

`agent-device help workflow` describes input and other commands.

## Waiting for a device

`open` queues in order of arrival. After about 5.5 minutes it fails with
`timed out waiting for a device; nothing was leased` (`NO_DEVICE_IN_TIME`). Run
`connect` and `open` again, up to 3 more times for that use, then stop and report.
Do not check the queue in a loop, and do not sleep between attempts. How you wait
depends on what you are:

- **Claude Code, top-level session:** run `open` as a background command
  (`run_in_background`) with a `timeout` of at least 10 minutes. The session
  resumes when it ends.
- **Codex, top-level session:** wait in the same turn. Collect the exit with a
  `write_stdin` whose `yield_time_ms` covers the wait, and give an outer
  `functions.exec` or `functions.wait` call a yield that covers it too.
- **A subagent, on any host:** run `open` once and wait for it inside your turn,
  allowing 10 minutes. After `NO_DEVICE_IN_TIME`, return "device busy" to your
  caller, which decides whether to use a remaining attempt.

Some skills, such as Loop Engineering or its successor, forbid waiting for a
target that another session holds, or waiting inside a turn. The owner of this
machine adopted one narrow exception for this guide: you may queue with `open`
for a held device, up to 4 attempts per use, and a subagent once; only Codex, and
a subagent for its one attempt, may wait for that `open` inside the turn. Every
other rule stays in force, including those on waiting for CI, reviews, delegated
workers and human replies.

## Errors and recovery

**Do not unset or override `AGENT_DEVICE_DAEMON_BASE_URL`, and do not run
`disconnect`, to get past an error**, even when agent-device or Simlock suggests
it. Only [Outside Simlock](#outside-simlock) unsets the address.

After a lost device, for example `lease ended by simlock` or a device taken back
while idle, connect again with `--force`, then repeat the whole `open` of step 4
with the same `--platform`, `--device` and `--os`:

```bash
agent-device connect --force --remote-config ~/.simlock/agent-device-profile.json
```

A new device is fresh, so install the app again. After a restart of the service
on iOS, if you still hold the device, run `agent-device open APP_ID` again.

### When the service is down

Never start a daemon that you find stopped during device work. The service starts
at login and restarts after a crash, so a stopped daemon was mostly stopped on
purpose, for example for an update.
Run `simlock daemon status` before any other `simlock` command, because the
others start a stopped daemon. In Codex, first make sure that it ran
[outside the sandbox](#codex-runs-these-commands-outside-its-sandbox). If it does
not show a running daemon, stop, report it and point to `~/.simlock/daemon.log`.

## App work

The following points apply when you test an app on a leased device:

- **Install:** use `agent-device install`, as in [One use](#one-use).
- **Metro:** open the app with its development-client link:

  ```bash
  agent-device open APP_ID "exp+SCHEME://expo-development-client/?url=PERCENT_ENCODED_METRO_URL"
  ```

- **Metro on Android:** first forward the port. `agent-device devices --platform android`
  lists only your device, with its serial. `open --metro-port` does not work here.

  ```bash
  simlock adb -s SERIAL reverse tcp:PORT tcp:PORT
  ```

- **First-run screens:** before checking, close first-run screens, permission prompts and the Expo
  developer menu. Confirm with a screenshot, because `wait` can find hidden text.
- **Japanese input:** test conversion in an empty field on a leased iPhone 18 Pro,
  iPhone Duo or iPad (A16) running iOS 27.3. Use the current screen for each tap.

  Focus the field and wait for the keyboard. Find the globe key in a snapshot
  or screenshot. Run `agent-device longpress <x> <y>` at its center.
  In `agent-device snapshot --json`, find the `日本語ローマ字` cell and press
  its center with `agent-device press <x> <y>`.

  Take a new `agent-device snapshot --json`. Find the `Key` nodes labelled
  `n`, `i`, `h` and `o` and press the centers of their rectangles in the
  order `n i h o n n`.

  Take a screenshot and check for underlined `にほん` and visible candidates.
  In a fresh `agent-device snapshot --json`, find the `日本` candidate cell.
  Its label can start with `日本,`. If the label is empty, match the cell's
  rectangle to `日本` in the screenshot. Press the center of the cell.

  Read the focused field with `agent-device snapshot -i` and confirm in a
  screenshot that `日本` appears without the composition underline. Report
  the composition, selected candidate and committed text separately. Mark
  any missing stage as unverified.

  If the keyboard or candidate is missing, stop at that stage. `fill`, `type`,
  paste and adb text insert finished text and bypass conversion.
  On Android, report Japanese input as not tested. With Simlock 0.12.0 and
  agent-device 0.22.7 on a leased Pixel 10 Pro (Android 37.0), Gboard showed
  kana but no kanji candidate in about a minute while its language pack was
  pending.

## Simlock commands

Run only these:

- `simlock daemon status`;
- while the daemon runs: `simlock catalog`, `simlock doctor` without options, and
  `simlock adb` or `simlock simctl` on the device you hold, naming its serial or
  UDID.

Every other `simlock` command needs the human's yes, even when a Simlock
message suggests it, because it can end other sessions' leases, delete devices or
replace the managed service file.

## Outside Simlock

This section covers a phone, agent-device's macOS and web targets, and a simulator
or emulator that Simlock cannot lease. Nothing queues these targets, so ask the
human first, every time. After a yes, do the following:

1. Look at the Xcode test device folders before you run any command below:

   ```bash
   ls -ld ~/Library/Developer ~/Library/Developer/XCTestDevices ~/Library/Developer/XCTestDevices.agent-device-backup
   ```

   Stop and ask the human if any of them is a symbolic link, if
   `XCTestDevices` is missing while the backup exists, or if you cannot tell.
   Starting agent-device can unlink a linked `XCTestDevices` or restore the
   backup. Do not unlink, move, restore or repair these paths yourself.
2. Use a new session name that never ran `connect`, and unset the address on
   every command:

   ```bash
   env -u AGENT_DEVICE_DAEMON_BASE_URL AGENT_DEVICE_SESSION=NEW_NAME agent-device devices
   ```

3. Ask before using a device that is already running.
4. Record a setting before you change it, and restore it.
5. Run `agent-device close` in the same form as step 2, also after a failure. It
   restores the keyboard that agent-device changes on an Android emulator.
6. Shut down only what this run started.

## Always

The following rules hold for every target, in and outside Simlock:

- Keep device identifiers, logs, screenshots and app data on this Mac. Do not put
  them in reports.
- Do not erase, delete, adopt or download a device or an image.
- Do not run `adb kill-server`, or a command that affects all devices.
