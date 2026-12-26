---
type: "Procedure"
title: "Simlock on the Macs"
description: "Check a Mac before the first apply, then set up, start, pause, switch, prepare, update and remove Simlock, the device queue that shares simulators and emulators between agent sessions on axmb and pbmb."
---

# Simlock on the Macs

The machine owner, called the owner below, uses this page for Simlock on `axmb` and `pbmb`. Simlock gives
agent sessions one queue for simulators and emulators, and runs at most one of
its devices at a time on a Mac. Agents follow the deployed
[device guide](../../config/dot_agents/docs/mobile-devices.md), which lets them
run only the few `simlock` commands it lists, and Simlock's start script. The
owner chose Simlock in
[axross/dotfiles#146](https://github.com/axross/dotfiles/issues/146). `axpc`
receives none of it.

Behavior below is that of Simlock 0.12.0. The
[mise guide](./mise.md#agent-device-and-simlock-on-the-macs) names the tested
versions.

## What the configuration provides

An apply places the following files and settings on each Mac:

| Deployed to | Holds |
| --- | --- |
| `~/.config/mise/config.toml` | the `npm:simlock` tool entry |
| `~/.simlock/config.json` | one running device, no update check, no downloads, the agent-device program and iOS simulators in Xcode's device set |
| `~/.config/simlock/start.sh` | the start script, the one way to start Simlock |
| `~/.claude/settings.json` and `~/.codex/config.toml` | `AGENT_DEVICE_DAEMON_BASE_URL`, which sends agent-device to Simlock |

An apply only places the files: it installs, downloads and starts nothing. No
login service starts Simlock. The script reaches mise's tools through their
`latest` links, so an update needs no edit to it. The one exception is the Java
version that mise pins, which the script also names. No file here holds the
Simlock token.

The address is in the agents' own settings only, so the owner's terminal still
drives local devices with agent-device.

`drivers.ios.deviceSet` is `default`, which is Xcode's own device set, so that
tools such as Maestro can reach a leased iPhone. Finished prepared copies stay in
a folder of Simlock's own. A leased simulator is in Xcode's set while it is
leased, and so is a temporary one while Simlock prepares a copy. Their names
start with `simlock-`. **They belong to Simlock: leave them alone**, also in
Xcode and DeviceHub. Simlock lists and deletes only simulators that carry its own
mark, so your other simulators are out of its reach.

## Start Simlock

`~/.config/simlock/start.sh` is the one way to start Simlock. Agents run it when
they find Simlock stopped, as the device guide says, and you run it the same way.
After a restart of the Mac or a crash of Simlock, it stays stopped until one of
you does.

The script does the following, in this order. Each refusal prints its reason and
starts nothing:

1. Refuses while the old login service file exists, because the next login would
   load that service again. [Switch the Mac](#switch-a-mac).
2. Refuses while Simlock is [paused](#pause-simlock).
3. Refuses in an SSH session, where Simlock cannot turn the clipboard sync off.
4. Refuses if it cannot read DeviceHub's preference file within 10 seconds. If the
   file does not exist, open DeviceHub once.
5. Refuses if mise's Node or Simlock is not installed.
6. Starts Simlock from your home folder with a fixed set of variables. Nothing
   else from the calling session, such as a project's variables or secrets,
   reaches Simlock.

If Simlock already runs, the script changes nothing. **If macOS asks for a
permission when Simlock is started, do not allow it, and treat the start as
refused.**

**Before any other `simlock` command, check whether Simlock runs:**

```sh
simlock daemon status
```

If it prints `Daemon stopped`, start Simlock with the script first:

```sh
~/.config/simlock/start.sh
```

Most other commands, `simlock status` included, start a stopped Simlock without
the script's checks, and ignore the pause. `simlock daemon status`,
`simlock daemon stop` and `simlock daemon logs` leave it stopped. Do not run
`simlock daemon install`: it would bring back a login service, which cannot turn
off the clipboard sync. The daemon logs to `~/.simlock/daemon.log`.

### Why no login service starts Simlock

A program that launchd starts gets `Operation not permitted` on DeviceHub's
preference file, so Simlock as a login service cannot turn off the clipboard sync
for a simulator in Xcode's set. macOS decides this by the app that the program
runs under. A terminal app with the permission can read and write the file. On
`axmb` on 2026-12-24, Rex had Full Disk Access and could read it, and Mac's own
Terminal app could not. Simlock that Rex starts therefore reaches as much as every
agent session in Rex already can, which is more than it could as a login service.
Do not add a macOS permission for this. Giving Node Full Disk Access was
rejected: every program that this Node runs would get it, and a Node update could
end it without a message.

It is not known whether Simlock keeps its access after the terminal app that
started it has quit. An agent's check after leasing would show a loss.

## Pause Simlock

A pause keeps agents from starting Simlock while you want it stopped. Use it for
an update and for every other deliberate stop, because the next agent otherwise
starts Simlock again. Pause when no session uses or waits for a device:
`simlock daemon status` shows `Queue depth: 0`, and `simlock list --leases`,
which you run only while the daemon runs, shows none.

```sh
touch ~/.simlock/paused &&
  simlock daemon stop
```

To end the pause, remove the file and then start Simlock:

```sh
rm ~/.simlock/paused &&
  ~/.config/simlock/start.sh
```

Only the start script honors the pause. While Simlock is stopped, run no other
`simlock` command than `daemon status`, `daemon stop` and `daemon logs`.

## Before the first apply on a Mac

Do these checks before the apply that first places Simlock's files.

Stop before the apply if any of the following checks fails:

1. Check that nothing, including a symbolic link, exists at the paths that the
   apply will write, or at the two files of the old login service. Each line must
   say `No such file or directory`. If a file of the old service exists, follow
   [Switch a Mac](#switch-a-mac). If something else exists, stop until the owner
   decides. After an earlier removal, other files can remain in `~/.simlock`;
   they do no harm.

   ```sh
   ls -ld ~/.simlock/config.json ~/.config/simlock/start.sh \
     ~/Library/LaunchAgents/com.callstack.simlock.worker.plist ~/.config/simlock/daemon.mjs
   ```

2. Check that nothing listens on Simlock's port. No output is the good result.

   ```sh
   lsof -nP -iTCP:4701 -sTCP:LISTEN
   ```

3. Check Xcode's test device folders and the free disk space. No path may be a
   link, and `XCTestDevices` may not be missing while the backup exists. On a new
   Mac, both can be missing. At least 40 GB of disk must be free. Five prepared models used 19 GB
   on `axmb`. Simlock starts agent-device's daemon without the check of that
   folder that the device guide asks of agents.

   ```sh
   ls -ld ~/Library/Developer ~/Library/Developer/XCTestDevices ~/Library/Developer/XCTestDevices.agent-device-backup
   df -h ~
   ```

4. [Check DeviceHub and Simulator.app](#check-devicehub-and-simulatorapp).

### Check DeviceHub and Simulator.app

Do these two checks before you set up or switch a Mac. They need Xcode, which
brings DeviceHub, and the terminal app that the agents run in. On a new Mac,
install both first.

**DeviceHub's settings.** Open DeviceHub once if it was never opened, because its
settings file does not exist before that. Then, in the terminal app that the
agents run in, read the file without printing it:

```sh
cat ~/Library/Containers/com.apple.dt.Devices/Data/Library/Preferences/com.apple.dt.Devices.plist >/dev/null &&
  echo readable
```

It must print `readable`. If macOS asks for a permission, do not allow it, and
treat that as a failure. If the terminal app may not read the file, the apply on
that Mac waits, and the maintainer decides how to go on.

**Simulator.app.** It must be absent, or its clipboard sync must be off. Both of
the following commands find nothing when it is absent:

```sh
ls -d "$(xcode-select -p)/Applications/Simulator.app"
mdfind "kMDItemCFBundleIdentifier == 'com.apple.iphonesimulator'"
```

If it exists, turn off **Edit > Automatically Sync Pasteboard** in it, and keep it
closed while agents use iOS devices or models are prepared.

## Set up a Mac

This is for a Mac that never had Simlock. Do it after the apply, at a time when
no session uses a device. The Mac needs the Android SDK with its latest
command-line tools under `cmdline-tools/latest`, which
[Android SDK](./android-sdk.md) installs. Then do the following:

1. [Install the mise tools](./mise.md).
2. Start Simlock from the terminal app that the agents run in:

   ```sh
   ~/.config/simlock/start.sh
   ```

3. Check it. `status` prints `Service: not installed`:

   ```sh
   simlock daemon status
   simlock doctor
   simlock config
   ```

4. [Prepare the models](#prepare-the-models).
5. [Check for clipboard warnings](#check-for-clipboard-warnings).
6. Restart the running agent sessions, which still hold the old guide and have no
   address set.

## Prepare the models

Prepare all five models before agents use them, and again after a model, an OS
image or Simlock's stored copies change. Do it at a quiet time: a model that is
prepared during use can hold the only slot for longer than a session waits.
[Check that Simlock runs](#start-simlock) first.

```sh
simlock catalog
simlock seed ios "iPhone 18 Pro" --os 27.3
simlock seed ios "iPad (A16)" --os 27.3
simlock seed ios "iPhone Duo" --os 27.3
simlock seed android "Pixel 10 Pro" --os 37.0
simlock seed android "Pixel 10 Pro Fold" --os 37.0
```

Simlock downloads nothing, so `catalog` must already list each model and version.
Preparing Pixel 10 Pro took about 16 minutes on `axmb`. After you prepare iOS
models, [check for clipboard warnings](#check-for-clipboard-warnings).

## Keep the Mac clipboard out of simulators

In Xcode's device set, two Xcode apps can copy the Mac clipboard into a
simulator:

- **DeviceHub** has a clipboard sync for each device, in both directions. Simlock
  turns it off before it boots a simulator and reads the setting back. If that
  fails, `simlock doctor` reports `devicehub-clipboard-sync`.
- **Simulator.app** copies the clipboard into every simulator it shows, and
  Simlock cannot stop it. While it runs, `simlock doctor` reports
  `simulator-app-clipboard-sync`. Xcode 27.3 on `axmb` does not contain this app.

Every lease copies the whole content of a prepared copy, so clipboard content that
reached a simulator during preparation could come back in every later lease. This
is read from Simlock's code, not tested.

The following measures apply:

| Who | When | Measure |
| --- | --- | --- |
| Start script | Before each start | Refuses over SSH and where DeviceHub's settings cannot be read. |
| Simlock | Before each boot, also while preparing | Turns off DeviceHub's sync for that simulator and reads it back. |
| Agent | Right after leasing an iOS device | Runs `simlock doctor`. On either clipboard warning: installs nothing, gives the device back and reports it. |
| Agent | During a lease | Never copies the Mac clipboard to the device or back, and never prints a device's clipboard. |
| Owner | Before setting up or switching a Mac, and after each Xcode update | [Checks whether Simulator.app exists](#check-devicehub-and-simulatorapp). If so, turns off its automatic sync, and keeps the app closed while agents use iOS devices or models are prepared. |
| Owner | After preparing iOS models, and after each Xcode or iOS runtime update | [Checks for clipboard warnings](#check-for-clipboard-warnings). |
| Owner | In DeviceHub | Does not turn on clipboard sync for a `simlock-…` simulator, or send the clipboard to it. |

### Check for clipboard warnings

Do this after you prepare iOS models, and after each Xcode or iOS runtime update.
With Simlock running, run `doctor` and search its log:

```sh
simlock doctor
grep 'could not disable DeviceHub clipboard sync' ~/.simlock/daemon.log*
date +%s000
```

Simlock moves a full log to `daemon.log.1` at 5 MB, so the search covers both
files. Each match holds its `timestamp`, and the last command prints the
current time in the same form, milliseconds since 1970. Note that number at each
check: a match with a larger `timestamp` than your last note is newer.

On a clipboard warning, or a match that is newer than your last check, delete the
iOS copies and prepare them again when no session uses or waits for a device. This
command removes every prepared iOS copy and cancels waiting requests on
both platforms:

```sh
simlock nuke --delete-devices --platform ios
```

Then [prepare the iOS models](#prepare-the-models). If a failure happens a second
time, [switch the Mac back](#switch-a-mac-back).

### After an agent reports a clipboard warning

Recover in this order:

1. If the warning names Simulator.app, check whether its automatic sync is on.
   Then turn the sync off and close the app. If the sync was already off and
   nothing else was reported, stop here. If it was on, or you cannot tell, delete
   the iOS copies and prepare them again, as
   [Check for clipboard warnings](#check-for-clipboard-warnings) says.
2. [Pause Simlock and stop it](#pause-simlock), then end the pause and start it.
3. Search the log as in [Check for clipboard warnings](#check-for-clipboard-warnings).
   If a failure happened while a copy was prepared or improved, or if that is
   unclear, delete the iOS copies and prepare them again as that section says.

### Known gaps

The measures leave five gaps:

- The start script tests reading DeviceHub's settings, not writing them. If macOS
  allowed one and not the other, only the agent's check after leasing would show
  it.
- If someone runs another `simlock` command while Simlock is stopped, it starts
  without the script's checks, and the script then changes nothing. The agent's
  check after leasing covers this.
- If Simulator.app starts after the agent's check, nobody notices until the next
  check. Turning off its automatic sync closes this gap. The warning appears
  whenever the app runs, also with its sync off, so the agent still stops and you
  close the app.
- Simlock can improve a prepared copy in the background, with no lease. A failure
  there shows in its log, but `simlock doctor` forgets it after the next success.
  Search the log when a clipboard warning was reported.
- Simlock can also remake a missing or outdated copy during an ordinary lease. If
  turning off the sync fails there and then succeeds for the lease itself, no
  warning remains. Only the log shows it.

## Switch a Mac

This is for a Mac where Simlock runs as the old login service, with simulators in
a device set of its own. Such a Mac has the service file
`~/Library/LaunchAgents/com.callstack.simlock.worker.plist` or the start script
`~/.config/simlock/daemon.mjs`, and an apply deletes neither. Do this yourself, or
let an agent do it with your yes, when no session uses or waits for a device.

Steps 2 and 3 come after the update of the dotfiles checkout and before the apply.
Earlier, the [apply procedure](../contributing/post-merge-application.md) would
stop on the deleted files. Later, a login or a crash could start the old service
with the new setting, which is the unsafe combination.

If a Mac only received the files of the old service, and Simlock was never set up
there, follow [Set up a Mac](#set-up-a-mac) instead of the steps below. Before the
apply, [check DeviceHub and Simulator.app](#check-devicehub-and-simulatorapp),
and, after the update of the checkout, unload the service and delete both files.
`bootout` fails if the service is not loaded, which is fine. Each line of the last
command must say `No such file or directory`:

```sh
launchctl bootout gui/$(id -u)/com.callstack.simlock.worker
rm -f ~/Library/LaunchAgents/com.callstack.simlock.worker.plist ~/.config/simlock/daemon.mjs
ls -ld ~/Library/LaunchAgents/com.callstack.simlock.worker.plist ~/.config/simlock/daemon.mjs
```

On a Mac that ran the old service, do the following:

1. [Check DeviceHub and Simulator.app](#check-devicehub-and-simulatorapp), and
   that at least 20 GB of disk is free.
2. After the update of the checkout, pause Simlock and stop it. Then unload the
   login service. `bootout` fails if the service is not loaded, which is fine:

   ```sh
   touch ~/.simlock/paused &&
     simlock daemon stop
   launchctl bootout gui/$(id -u)/com.callstack.simlock.worker
   ```

3. Delete the service file and `daemon.mjs`, and check that both are gone. Each
   line of the second command must say `No such file or directory`:

   ```sh
   rm -f ~/Library/LaunchAgents/com.callstack.simlock.worker.plist ~/.config/simlock/daemon.mjs
   ls -ld ~/Library/LaunchAgents/com.callstack.simlock.worker.plist ~/.config/simlock/daemon.mjs
   ```

4. Apply the change.
5. End the pause, and start Simlock. It refuses iOS until step 6, because its old
   device set still holds simulators:

   ```sh
   rm ~/.simlock/paused &&
     ~/.config/simlock/start.sh
   ```

   If `simlock doctor` now shows no `Unavailable [ios]` line, the old device set
   is already empty. Then skip step 6, and also step 7 if the three iOS models
   were already prepared in Xcode's set.

6. Delete the old prepared iOS copies. This removes every prepared iOS copy and
   cancels waiting requests on both platforms. The command asks for confirmation;
   without a terminal it needs `--yes`:

   ```sh
   simlock nuke --delete-devices --platform ios
   ```

   Then pause Simlock, stop it, end the pause, and start it:

   ```sh
   touch ~/.simlock/paused &&
     simlock daemon stop &&
     rm ~/.simlock/paused &&
     ~/.config/simlock/start.sh
   ```

7. [Prepare the three iOS models](#prepare-the-models) again, and
   [check for clipboard warnings](#check-for-clipboard-warnings). This took 32
   minutes on `axmb`.
8. Restart the running agent sessions, which still hold the old guide.

## After an update

After `mise upgrade` changes Node, Simlock or agent-device, or an apply changes
`~/.simlock/config.json` or `~/.config/simlock/start.sh`, restart Simlock when no
session uses or waits for a device. [Pause it and stop it](#pause-simlock), then
end the pause and start it:

```sh
touch ~/.simlock/paused &&
  simlock daemon stop &&
  rm ~/.simlock/paused &&
  ~/.config/simlock/start.sh
```

A new agent-device can be incompatible with Simlock. After an update, check that
`simlock doctor` reports no failure.

## Android SDK and Xcode updates

The owner does this update, or an agent with the owner's yes, and only with no
lease active. Do the following in order:

1. [Check that Simlock runs](#start-simlock), and that `simlock list --leases`
   shows none.
2. Pause Simlock, so that no agent starts it again before the update ends:
   `touch ~/.simlock/paused`.
3. Shut down Simlock's devices with `simlock nuke`. Without `--delete-devices` it
   releases leases and shuts running devices down, and deletes nothing. It asks
   for confirmation; `--yes` answers without a terminal.
4. Run `simlock daemon stop`.
5. Update. For the Android SDK, follow [Android SDK](./android-sdk.md) through its
   last check and the restart of the adb server.
6. After an Xcode update, first
   [check DeviceHub and Simulator.app](#check-devicehub-and-simulatorapp). Then end
   the pause, and start Simlock:
   `rm ~/.simlock/paused && ~/.config/simlock/start.sh`.
7. [Prepare the models](#prepare-the-models) again. After an Xcode or iOS runtime
   update, also [check for clipboard warnings](#check-for-clipboard-warnings).

## Remove Simlock

A revert of this repository is not enough, because an apply leaves removed files
and merged Codex keys on the Mac. An agent does these steps only with the
owner's yes, and leaves step 3 to the owner. When no session uses or waits for a
device, do the following:

1. [Check that Simlock runs](#start-simlock). Then delete Simlock's own devices,
   pause Simlock and stop it. The first command asks for confirmation; without a
   terminal it needs `--yes`:

   ```sh
   simlock nuke --delete-devices &&
     touch ~/.simlock/paused &&
     simlock daemon stop
   ```

2. Remove the settings and the start script:

   ```sh
   rm ~/.simlock/config.json ~/.config/simlock/start.sh
   ```

3. Remove `AGENT_DEVICE_DAEMON_BASE_URL` under `[shell_environment_policy.set]`
   from `~/.codex/config.toml`, keeping the other keys. The owner does this step
   by hand, because the file holds private values that an agent's tools would
   record. First
   [back up the file](./install-command.md#back-up-settings-before-writing).
   Codex may stay open. If the key is present, make a private copy of
   `input` named `expected` in the backup directory with mode `600`. Edit
   only that copy. The managed render cannot predict this manual deletion.
   Review the full difference privately and require only the intended removal.
   Capture `settings_evidence=$(agent_settings_evidence 2>/dev/null)` in
   the same shell. Stop on failure. [Compare the live input](./install-command.md#compare-immediately-before-apply)
   immediately before saving the reviewed bytes to the live file once.
   Immediately [verify the saved result and native access](./install-command.md#verify-immediately-after-apply).
   Leave the managed verification for step 4, which uses a fresh backup and
   preview.
4. Apply the reverted configuration with the common settings comparisons.
   Before another device command, use an agent session that has loaded the
   updated environment, so it no longer sends requests to the removed service.
5. Delete the pause file: `rm ~/.simlock/paused`.

## Switch a Mac back

This returns a Mac to the old login service and Simlock's own device set. **It is
untested.** It needs the maintainer's yes, also when the change that you go back
from was closed without a merge.

A revert in the repository switches every Mac back, so run step 1 on each Mac
that holds `default`, before its checkout takes in the revert. After a merge,
revert the change in the repository first, because the next apply would undo
files restored by hand. **Keep a copy of these steps before that**, because the
revert also removes them from this page. Start only when no session uses or waits
for a device, because step 1 cancels waiting requests.

1. With `default` still set, [check that Simlock runs](#start-simlock). Then
   delete its iOS simulators and prepared copies, and pause and stop it, so that
   no agent starts it again. The first command asks for confirmation; without a
   terminal it needs `--yes`:

   ```sh
   simlock nuke --delete-devices --platform ios &&
     touch ~/.simlock/paused &&
     simlock daemon stop
   ```

2. Put the old setting, the login service file and `daemon.mjs` back, by applying
   the revert or, before a merge, from the source on `main`. Then delete the start
   script and the pause file, and check that the daemon is stopped:

   ```sh
   rm -f ~/.config/simlock/start.sh ~/.simlock/paused
   simlock daemon status
   ```

   If it runs, run `simlock daemon stop` and check again. Only after `status`
   shows it stopped, load the service:

   ```sh
   launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.callstack.simlock.worker.plist
   ```

   An apply stops at a file that was changed or deleted by hand. Which files these
   are depends on when the way back starts, so the maintainer's yes for the way
   back names all three: `~/.simlock/config.json`, the service file and
   `daemon.mjs`. Apply each one that chezmoi reports as changed at home with
   `--force`, or by answering "overwrite", also when you repeat this step below.
   That yes also lets the drift check and the listing of the
   [apply procedure](../contributing/post-merge-application.md) pass over these
   three files, and the run reports that it did.
3. [Prepare the three iOS models](#prepare-the-models) again.
4. Restart the running agent sessions.

### If Simlock still refuses iOS

If Simlock refuses iOS after step 2, some of its simulators remain in Xcode's
set, and it can remove them only with `default` set. Then do the following:

1. Unload the service and set its file aside, and set `drivers.ios.deviceSet` in
   `~/.simlock/config.json` to `default` again.
2. Start Simlock with `simlock daemon start` from Rex, because the start script is
   gone by now. Rex can read DeviceHub's settings; on another Mac, use a terminal
   app that passes [that check](#check-devicehub-and-simulatorapp).
3. Delete again with `simlock nuke --delete-devices --platform ios`, and then run
   `simlock doctor --purge-orphans`. The second command also deletes Android
   devices that Simlock has lost track of, so it needs a separate yes. Both ask for
   confirmation, and need `--yes` without a terminal.
4. Only now pause Simlock and stop it. Any `simlock` command except
   `simlock daemon status`, `simlock daemon stop` and `simlock daemon logs` would
   start it again with `default`.
5. Repeat steps 2 to 4 of the way back.

The last resort is to delete a named leftover simulator with
`xcrun simctl delete`, also with a separate yes. For a leftover among the prepared
copies, that command needs `--set ~/.simlock/devices/ios-sources`.
