---
type: "Procedure"
title: "Shared mobile devices"
description: "Use and return a Simlock device, run Maestro on a leased iPhone, assess Android Maestro without a device, recover from errors, and use a target outside Simlock."
---

# Shared mobile devices

Use this guide when you need a simulator, an emulator, a phone, agent-device or
Maestro on this Mac. Agent sessions share five test devices through Simlock, a device queue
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

In Codex, run every `simlock` and `agent-device` command, Simlock's start script
and Maestro with escalated permissions from the first call. The sandbox blocks
the connection to the local service, and `simlock daemon status` then prints
`Daemon stopped` although Simlock runs. Only a result from outside the sandbox
counts. If the escalation is refused, stop and report that. Maestro under Codex
has not been tried.

## One use

Keep one use short: at most 15 minutes from when `open` returns. Split longer
work into separate uses. Simlock takes back a device that stays idle for about 5
minutes, so finish builds and other preparation before step 4. Do each use in the
following order:

1. Build for a generic simulator destination
   (`-destination 'generic/platform=iOS Simulator'`) or with Gradle. Never use
   `expo run:ios`.
2. Check Simlock: `simlock daemon status`. Unless it shows a running daemon and
   `Service: not installed`, follow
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

5. On an iPhone or iPad, check for a clipboard warning after every `open` that
   leases one, before you install anything:

   ```bash
   simlock doctor
   ```

   It exits 0 also when it warns, so read what it prints. If it names
   `devicehub-clipboard-sync` or `simulator-app-clipboard-sync`, the Mac
   clipboard can reach the device. Install nothing, run `agent-device close` and
   report the warning. Do the same when the command itself fails, because then
   nothing checked the clipboard, and report the error.

6. Install and launch the app, then run one focused check. Run `open APP_ID`
   only while you hold the device; otherwise it can ask for another one:

   ```bash
   agent-device install APP_ID APP_OR_APK_PATH
   agent-device open APP_ID
   agent-device snapshot -i
   agent-device screenshot LOCAL_PATH.png
   ```

7. Give the device back as soon as the check ends, also after a failure:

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

A new device is fresh, so on iOS check for a clipboard warning again, as in step
5 of [One use](#one-use), then install the app again. After a restart of Simlock
on iOS, if you still hold the device, run `agent-device open APP_ID` again.

### When the service is down

Run `simlock daemon status` before any other `simlock` command, because most
others start a stopped Simlock, without the checks of its start script. In Codex,
first make sure that it ran
[outside the sandbox](#codex-runs-these-commands-outside-its-sandbox). Then act
on what it prints:

- **A `Service:` line other than `Service: not installed`:** this Mac still has
  Simlock's old login service, which cannot turn the clipboard sync off. Do not
  use iOS devices, and report it.
- **`Daemon stopped`:** start Simlock with the managed start script, once, and in
  no other way. In Codex, run it outside the sandbox, and only after
  `simlock daemon status` outside the sandbox showed `Daemon stopped`.

  ```bash
  ~/.config/simlock/start.sh
  ```

  If it refuses or fails, stop and report the reason that it prints, also when
  your work is on Android. The owner can have paused Simlock on purpose, so do not
  remove or change what it names, and do not wait for it. Do not allow a
  macOS permission request for this start; treat such a request as a refusal. If
  it starts, go on with step 3 of [One use](#one-use), and leave Simlock running
  afterwards.
- **No running daemon in any other case**, such as a refused handshake, or a
  Simlock that is still not running after the start: stop, report it and point to
  `~/.simlock/daemon.log`.

## App work

The following points apply when you test an app on a leased device:

- **Install:** use `agent-device install`, as in [One use](#one-use).
- **Metro:** open the app with its development-client link:

  ```bash
  agent-device open APP_ID "exp+SCHEME://expo-development-client/?url=PERCENT_ENCODED_METRO_URL"
  ```

- **Metro on Android:** first forward the port, naming your device's serial. Read
  it right after your own successful `open`:

  ```bash
  agent-device devices --platform android --json | jq -r '.data.devices[].id'
  ```

  Without `--json` the list has no serial. It holds every device leased with the
  shared token, not only yours. Unless the command prints exactly one serial, stop,
  run `agent-device close` and report. Then forward the port; `open --metro-port` does not work here:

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

## Maestro flows

Run Maestro only on an iPhone that you leased as in [One use](#one-use), with the
Maestro that the app repository provides. If the repository provides none, stop
and report that, and install nothing. For Android, see
[Assess Android Maestro without a device](#assess-android-maestro-without-a-device).

**Accepted exception for iPhone runs.** Maestro 2.14.0 looks for Android devices
even when you name an iPhone. It asks the ADB server on port 5037, and starts
one if none runs and it finds `adb`. Leave that server running. It can later
attach to Android phones, and to emulators outside Simlock, that appear. Maestro
runs read-only commands on each device the server lists. If no server lists a
device, Maestro connects to ports 5555 to 5683 with your user's ADB key. It runs
`echo success`, and the same read-only commands on each device that answers.
Maestro creates that key if there is none. The port range includes the ports of
Simlock's own emulators. Simlock runs none while you hold the iPhone, because it
runs one device at a time. If you lose the lease just before Maestro looks,
Maestro can reach an emulator that another session has started.

The maintainer accepts all of this for `maestro test` on your leased iPhone
only. For these runs, it replaces the rule to ask first for a device outside the
five. It allows no command of your own on such a device, and no Android run. Run
no other Maestro command that picks or lists devices, such as `hierarchy`,
`record`, `query`, `list-devices`, `start-device` or `mcp`. Before you lease,
check both conditions:

```bash
MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_DISABLE_UPDATE_CHECK=true maestro --version
jq -e '(.capacity.strategy // "resource") == "resource" and
  .capacity.config.limits.maxRunning == 1' ~/.simlock/config.json
```

Use the same Maestro that will run the flow. The version command reaches no
device, so it alone runs without a lease and without `--device`. If the version
is not 2.14.0, or the second command does not print `true`, do not run Maestro,
and report it. Do not probe for other devices. If you know from the human, your
task or your own work that an Android device, such as a phone, tablet or watch,
or an emulator outside Simlock is connected or running on this Mac, do not start
the run, and report it.

The following rules hold for every Maestro command:

- Set `MAESTRO_CLI_NO_ANALYTICS=1`, because Maestro sends usage data unless you
  turn it off.
- For every command that reaches a device, name your iPhone's identifier with
  `--device`. Never pick a simulator by name or as `booted`: other simulators on
  this Mac can carry the same model name. Never touch a `simlock-…` simulator
  that your session did not lease.

Do the following:

1. Right after your own successful `open` and the clipboard check, read the
   identifier:

   ```bash
   agent-device devices --platform ios --json | jq -r '.data.devices[].id'
   ```

   Without `--json` the list has no identifier. Take it only when the command
   prints exactly one. Otherwise run `agent-device close` and report. Never take an identifier from this list at
   another time: it shows every device leased with the shared token, so it can
   show another session's iPhone.
2. Before each `maestro test`, confirm that your session still holds your
   iPhone. This command never asks for a device:

   ```bash
   agent-device devices --platform ios --json |
     jq -e --arg id IDENTIFIER 'any(.data.devices[]; .id == $id)'
   ```

   Act on what it prints:

   - `true`: your session holds that iPhone. Go on with the command below.
   - `false`: your session no longer holds it. Connect again with `--force` and
     lease again as in [Errors and recovery](#errors-and-recovery), then read
     the new identifier. If you only stop, still run that `connect --force`
     command. A replacement device is one that `wait` leased in place of your
     iPhone. `connect --force` gives it back too, and `close` does not.
   - Anything else: the list could not be read. Run the `agent-device` command
     alone to see the error. If it says `refused: simlock picks the device` or
     that the lease ended, Simlock no longer knows the lease: do as for `false`.
     If the list now lacks your identifier, also do as for `false`. Otherwise
     run `agent-device close` and report.

   After `true`, run:

   ```bash
   agent-device wait 1
   ```

   It passes with no app open. `wait` alone is not enough, because it can lease a
   different device when an earlier `close` did not finish cleanly. Do not use
   `open` or `install` for this check, because they can ask for another device.
   If the error says that your session has no active lease, or that Simlock ended
   it, lease again as in [Errors and recovery](#errors-and-recovery) and read the
   new identifier. On any other failure, stop and report.
3. Run the flow. Maestro's actions do not renew your lease, which ends about 5
   minutes after your last `agent-device` command, so this block waits beside
   Maestro until Maestro ends, for at most 14 waits of a minute. Before each wait,
   and once after Maestro ends, it checks your iPhone as in step 2:

   ```bash
   export AGENT_DEVICE_SESSION=YOUR_NAME
   udid=IDENTIFIER
   check_iphone() {
     list=$(agent-device devices --platform ios --json) || list=
     case $(printf '%s\n' "$list" |
       jq -e --arg id "$udid" 'any(.data.devices[]; .id == $id)') in
       true) return 0 ;;
       false) lost='the iPhone is no longer listed' ;;
       *) lost='the device list could not be read' ;;
     esac
     return 1
   }
   MAESTRO_CLI_NO_ANALYTICS=1 maestro --device "$udid" test FLOW &
   flow=$!
   why='it still ran after the last wait'
   for i in {1..14}; do
     kill -0 "$flow" 2>/dev/null || break
     check_iphone || { why=$lost; break; }
     agent-device wait 60000 || { why='a wait failed'; break; }
   done
   if kill -0 "$flow" 2>/dev/null; then
     echo "stopping Maestro: $why"
     kill -KILL "$flow" $(pgrep -P "$flow")
   fi
   wait "$flow"
   maestro_rc=$?
   check_iphone || echo "after Maestro: $lost"
   echo "maestro exit $maestro_rc"
   ```

   In Claude Code, run the block as a background command (`run_in_background`), so
   that Maestro and the waits both run in the background: a foreground command
   there ends after at most 10 minutes. A subagent's background command can stop
   when the subagent returns, so a subagent does not return before the block has
   ended and it has given the device back as in step 4. Read the `maestro exit`
   line for the flow's result: the block itself always ends with 0. That result
   counts only when the block prints neither `stopping Maestro` nor
   `after Maestro`. Report such a line. If it says
   `the iPhone is no longer listed`, you lost your iPhone. If it says
   `the device list could not be read`, run the `devices` command alone, as in
   step 2. You also lost your iPhone if the error shows that the lease is gone,
   or if the list lacks your identifier. Otherwise report the error, if there is
   one. Then give the device back as in step 4.
4. Give the device back after the block ends, because `close` fails while a wait
   runs. If you lost your iPhone, run the `connect --force` command of
   [Errors and recovery](#errors-and-recovery) instead of `close`, which does not
   give back a replacement device, and lease again only to run the flow again.
   If you did not lose it, run `close`. When Maestro ends early, the last wait
   delays giving the device back by at most a minute:

   ```bash
   agent-device close
   ```

The limit of 15 minutes for [one use](#one-use) applies to Maestro too, and counts
from your `open`. If minutes passed before the block, lower its 14 by as many.

## Assess Android Maestro without a device

**Do not run Maestro on Android, even for a trial.** Static inspection of
Maestro 2.14.0 shows that discovery can contact other devices before Maestro
compares serials.

Assess the proposal using local files alone. Do not run the mobile tools,
even to query daemon status. Do not contact a device or service.
Do not acquire a lease.

Follow the checks below in order. Reject the proposal at the first unsafe
or unresolved path. Report the stage and code path. Explain the conflict or
gap without private data. Keep tokens private and follow [Always](#always)
for what to omit from reports.

### Match the versions

Start with the app's Maestro launcher. Match its exact version and every
dependency version to local source or installed code. Check Simlock and
agent-device the same way. Reject missing or conflicting versions.
Reject any path you cannot trace.

### Trace connections before and after selection

Follow every Android Debug Bridge (ADB) connection attempt in order. Each
caller must use Simlock's dedicated server and target only the emulator
leased by the active session. Check the settings and defaults each caller uses.

Start with discovery. If discovery uses another port despite a dedicated
server setting, report discovery as the first conflict. A later serial match
cannot undo earlier contact.

Reject direct probes of device ports. Check for probes even when discovery
returns nothing.

Follow selection into the driver's operations. Trace retries and error
paths through cleanup. Reject fallback to another server or device.

### Check lease ownership

Trace how the check would prove that this session still holds the same lease
for that emulator without acquiring any lease. A serial alone cannot
prove ownership. Neither can a single entry in the shared list.

Reject access if ownership is unknown or ambiguous. Reject access on an
expired or replaced lease.

### Evidence for a future trial

Review the proposed evidence on paper. Reject the proposal at the first
missing or conflicting item and report the path as above. A trial would require a
permitted procedure and explicit device authorization.

#### Connection records

Require evidence of every ADB attempt from discovery through cleanup. Each
attempt must use the dedicated server and target only the leased emulator.
Contact with another device during discovery fails the check even if cleanup
succeeds.

#### Lease checks and timing

Require proof of current ownership before access. The check must be
incapable of acquiring any lease. Renewal must finish before each idle expiry.

Require a work cutoff before the [one-use limit](#one-use) to leave time
for cleanup and confirmed return within the limit.

#### Every exit

Require proof that all workers and waits stop and are reaped on every exit.
Check both success and failure. Apply the same rule to interruption and
timeout. On lease loss, also rule out further device access, even for cleanup.

Require confirmation that the original lease was returned. If return is
uncertain, report cleanup as unresolved.

### Report the result

If every check holds, send only a sanitized report for separate review.
Summarize the versions and paths. Describe the proposed evidence.
No assessment permits a trial or Android use.

## Simlock commands

Run only these:

- `simlock daemon status`;
- while the daemon runs: `simlock catalog`, `simlock doctor` without options, and
  `simlock adb` or `simlock simctl` on the device you hold, naming its serial or
  UDID.

To start a stopped Simlock, run its start script as
[When the service is down](#when-the-service-is-down) says, not a `simlock`
command. Every other `simlock` command needs the human's yes, even when a Simlock
message suggests it, because it can end other sessions' leases, delete devices or
bring back the old login service.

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
- Never touch a `simlock-…` simulator that your session did not lease.
- Never copy the Mac clipboard to a device, or a device's clipboard to the Mac,
  for example with `simctl pbsync`, and never print a device's clipboard.
- Do not run `adb kill-server`, or a command that affects all devices.
