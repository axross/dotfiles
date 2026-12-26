---
type: "Procedure"
title: "Simlock on the Macs"
description: "Check a Mac before the first apply, then set up, load, reload, prepare, update and remove Simlock, the device queue that shares simulators and emulators between agent sessions on axmb and pbmb."
---

# Simlock on the Macs

The machine owner, called the owner below, uses this page for Simlock on `axmb` and `pbmb`. Simlock gives
agent sessions one queue for simulators and emulators, and runs at most one of
its devices at a time on a Mac. Agents follow the deployed
[device guide](../../config/dot_agents/docs/mobile-devices.md), which lets them
run only the few `simlock` commands it lists. The owner chose Simlock in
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
| `~/.simlock/config.json` | one running device, no update check, no downloads and the agent-device program |
| `~/Library/LaunchAgents/com.callstack.simlock.worker.plist` | the login service and its environment |
| `~/.config/simlock/daemon.mjs` | the start script, which runs Simlock by its real path |
| `~/.claude/settings.json` and `~/.codex/config.toml` | `AGENT_DEVICE_DAEMON_BASE_URL`, which sends agent-device to Simlock |

The service starts at login and restarts after a crash, not after a normal stop.
It reaches mise's tools through their `latest` links, so an update needs no edit
to these files. The one exception is the Java version that mise pins, which the
service file also names. An apply only places the files: it installs, downloads
and starts nothing. No file here holds the Simlock token.

The address is in the agents' own settings only, so the owner's terminal still
drives local devices with agent-device.

Do not run `simlock daemon install` or `uninstall`. `install` replaces the managed
service file with paths that hold versions, and `uninstall` deletes it.

## Before the first apply on a Mac

Do these checks before the apply that first places Simlock's files. **After that
apply, the next login or restart of the Mac loads the service**, even if nobody
loads it by hand. Until `npm:simlock` is installed the service fails to start,
and launchd can start it again and again, so install the tool soon after the
apply.

Stop before the apply if any of the following checks fails:

1. Check that nothing, including a symbolic link, exists at the three paths that
   the apply will write. Each line must say `No such file or directory`. If
   something exists, stop until the owner decides. After an earlier removal,
   other files can remain in `~/.simlock`; they do no harm.

   ```sh
   ls -ld ~/.simlock/config.json ~/.config/simlock/daemon.mjs \
     ~/Library/LaunchAgents/com.callstack.simlock.worker.plist
   ```

2. Check that nothing listens on Simlock's port. No output is the good result.

   ```sh
   lsof -nP -iTCP:4701 -sTCP:LISTEN
   ```

3. Check Xcode's test device folders and the free disk space. No path may be a
   link, and `XCTestDevices` may not be missing while the backup exists. On a new
   Mac, both can be missing. At least 40 GB of disk must be free. Five prepared models used 19 GB
   on `axmb`. Simlock starts agent-device's daemon at login without the check of
   that folder that the device guide asks of agents.

   ```sh
   ls -ld ~/Library/Developer ~/Library/Developer/XCTestDevices ~/Library/Developer/XCTestDevices.agent-device-backup
   df -h ~
   ```

4. Check the modes of the two folders. The source declares both as `700`, so an
   apply changes a folder that has another mode. The owner decides whether that
   is fine; an agent reports such a folder and waits for the answer. A missing
   folder is fine, because the apply creates it with that mode.

   ```sh
   stat -f '%Lp %N' ~/Library ~/Library/LaunchAgents
   ```

## Set up a Mac

Do this after the apply, at a time when no session uses a device. The Mac needs
the Android SDK with its latest command-line tools under `cmdline-tools/latest`,
which [Android SDK](./android-sdk.md) installs. Then do the following:

1. [Install the mise tools](./mise.md).
2. Run `simlock daemon status`. If it prints `Service: installed`, a login after
   the apply already loaded the service, so go to step 3. If it prints
   `Service: not loaded`, load it, or log out and in again:

   ```sh
   launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.callstack.simlock.worker.plist
   ```

3. Check it. `status` prints
   `Service: installed (launchd, com.callstack.simlock.worker)`:

   ```sh
   simlock daemon status
   simlock doctor
   simlock config
   ```

   The daemon logs to `~/.simlock/daemon.log`.
4. [Prepare the models](#prepare-the-models).
5. Restart the running agent sessions, which still hold the old guide and have no
   address set.

## Prepare the models

Prepare all five models before agents use them, and again after a model, an OS
image or Simlock's stored copies change. Do it at a quiet time: a model that is
prepared during use can hold the only slot for longer than a session waits.

```sh
simlock catalog
simlock seed ios "iPhone 18 Pro" --os 27.3
simlock seed ios "iPad (A16)" --os 27.3
simlock seed ios "iPhone Duo" --os 27.3
simlock seed android "Pixel 10 Pro" --os 37.0
simlock seed android "Pixel 10 Pro Fold" --os 37.0
```

Simlock downloads nothing, so `catalog` must already list each model and version.
Preparing Pixel 10 Pro took about 16 minutes on `axmb`.

## Reload after a change to the service file

launchd keeps the definition it loaded. After an apply that changes the file,
unload and load it again when no session uses a device:

```sh
launchctl bootout gui/$(id -u)/com.callstack.simlock.worker
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.callstack.simlock.worker.plist
```

## After an update

After `mise upgrade` changes Node, Simlock or agent-device, or an apply changes
`~/.simlock/config.json` or `~/.config/simlock/daemon.mjs`, restart the daemon
when no session uses a device:

```sh
simlock daemon stop
simlock daemon start
```

A new agent-device can be incompatible with Simlock. After an update, check that
`simlock doctor` reports no failure.

## Android SDK and Xcode updates

The owner does this update, or an agent with the owner's yes, and only with no
lease active. Do the following in order:

1. Check that `simlock list --leases` shows none.
2. Shut down Simlock's devices with `simlock nuke`. Without `--delete-devices` it
   releases leases and shuts running devices down, and deletes nothing. It asks
   for confirmation; `--yes` answers without a terminal.
3. Run `simlock daemon stop`.
4. Update. For the Android SDK, follow [Android SDK](./android-sdk.md) through its
   last check and the restart of the adb server.
5. Run `simlock daemon start`.
6. [Prepare the models](#prepare-the-models) again.

## Remove Simlock

A revert of this repository is not enough, because an apply leaves removed files
and merged Codex keys on the Mac. An agent does these steps only with the
owner's yes, and leaves step 3 to the owner. When no session uses a device, do the following:

1. Delete Simlock's own devices, then unload the service. The first command asks
   for confirmation; without a terminal it needs `--yes`:

   ```sh
   simlock nuke --delete-devices &&
     launchctl bootout gui/$(id -u)/com.callstack.simlock.worker
   ```

2. Remove the service file, the settings and the start script:

   ```sh
   rm ~/Library/LaunchAgents/com.callstack.simlock.worker.plist \
     ~/.simlock/config.json ~/.config/simlock/daemon.mjs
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
