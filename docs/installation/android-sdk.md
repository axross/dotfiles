---
type: Procedure
title: Android SDK
description: Install and update the command-line tools, platform tools and emulator of the Android SDK that both Macs share with Android Studio, check the result, go back to the earlier versions and give a background service its values.
---

# Android SDK

Run this procedure on `axmb` or `pbmb` to install or update three packages of
the Android SDK in `~/Library/Android/sdk`: the command-line tools
(`cmdline-tools/latest`), the platform tools (`platform-tools`) and the emulator
(`emulator`). Terminals, agents, Gradle builds and Android Studio all use that
one folder. The run succeeds when every step of
[Check the result](#check-the-result) passes.

## Before you start

Have the following in place:

- [Applied configuration](./install-command.md) and the [mise tools](./mise.md), which include the `android` command.
- A terminal opened after both, so that it has `ANDROID_HOME` and the SDK folders on `PATH`.
- A network connection for a download of about 560 MB.

**The install command records your acceptance of the Android SDK License without
asking.** Read the
[Android SDK License Agreement](https://developer.android.com/studio/terms)
before you run it. An agent MUST NOT run the install command until the
maintainer has said yes for that Mac, each time.

On a Mac that already has the SDK, install, update and restore only at a safe
moment:

- Android Studio is closed and no emulator is running.
- A person runs the steps while no agent session is doing device work.
- Simlock has no lease active, its devices are shut down and its service is stopped, as [Android SDK and Xcode updates](./simlock.md#android-sdk-and-xcode-updates) describes, from before the copy step until the last check has ended and the owner has [restarted the adb server](#restart-the-adb-server). An agent does this only with the owner's yes.

A Mac with no SDK yet has no devices, so it needs neither the Simlock steps nor
a pause in other work.

## Check that Android Studio uses the same folder

Compare the folder the terminal names with the one Android Studio saved:

```sh
echo "$ANDROID_HOME"
grep -H androidSdkAbsolutePath "$HOME/Library/Application Support/Google/"AndroidStudio*/options/android.sdk.path.xml
```

`ANDROID_HOME` is `<home>/Library/Android/sdk`, where `<home>` is your home
directory. Android Studio's value is `$USER_HOME$/Library/Android/sdk`, which is
the same folder. There is one file for each Android Studio version, and it
exists only after that version has run once. On a new Mac there may be none.

**If Android Studio names another folder,** stop. When that folder holds an SDK,
ask the owner of the Mac before changing anything: its platforms and system
images do not move with the setting. Otherwise open
**Settings > Languages & Frameworks > Android SDK**, set
**Android SDK Location** to `~/Library/Android/sdk`, then check again.

Android Studio also writes the SDK folder into a project's `local.properties`,
as `sdk.dir`. A project that names another folder there needs the same
correction.

## Update the `android` command

mise installs a small launcher, which keeps the full command in `~/.android/bin`.
Update that command, then check which SDK it works on:

1. Update the command:

   ```sh
   android update
   ```

2. Show which SDK it works on:

   ```sh
   android info
   ```

   The SDK path it prints must be `<home>/Library/Android/sdk`.

   **If it prints another path,** stop. Check `ANDROID_HOME` and any `--sdk`
   line in `~/.androidrc`.

## Copy the current folders

Skip this step on a Mac with no SDK.

The following block copies the three folders to
`~/Library/Android/sdk-before-update`, outside the SDK, and records the
installed packages and virtual devices beside them. `cp -Rc` clones the files on
APFS, so the copy is quick and takes little space. The block stops when a package
folder is a symbolic link, because a copy of the link would not keep the earlier
files.

```sh
(
  sdk="$HOME/Library/Android/sdk"
  copy="$HOME/Library/Android/sdk-before-update"
  if [ -e "$copy" ] || [ -e "$copy.partial" ]; then
    echo "stop: $copy or $copy.partial already exists" >&2
    exit 1
  fi
  for d in cmdline-tools/latest platform-tools emulator; do
    if [ -L "$sdk/$d" ]; then
      echo "stop: $sdk/$d is a symbolic link; ask the owner of the Mac" >&2
      exit 1
    fi
  done
  mkdir -p "$copy.partial/cmdline-tools" || exit 1
  for d in cmdline-tools/latest platform-tools emulator; do
    if [ -d "$sdk/$d" ]; then
      cp -Rc "$sdk/$d" "$copy.partial/$d" || exit 1
    else
      echo "not installed: $d"
    fi
  done
  android sdk list > "$copy.partial/packages-before.txt" || exit 1
  find -H "$HOME/.android/avd" -maxdepth 1 -name '*.ini' 2>/dev/null | sort > "$copy.partial/devices-before.txt"
  mv "$copy.partial" "$copy" && echo "copied to $copy"
)
echo "rc=$?"
```

Continue only after `copied to` and `rc=0`.

**If a copy already exists,** it holds the versions from before an earlier run.
[Remove it](#remove-the-copy) only when its owner says it can go. **If the block
failed partway,** remove `~/Library/Android/sdk-before-update.partial` and run
it again.

## Install or update

The same command installs the packages on a new Mac and updates them later. It
[records licence acceptance](#before-you-start).

```sh
android sdk --ignore-outdated-xmls install --no-downgrade cmdline-tools/latest platform-tools emulator
```

`--ignore-outdated-xmls` stops the command from rewriting the metadata files of
other packages. `--no-downgrade` skips a package that Android Studio has already
moved to a newer preview.

Do not take the exit status as success. The command also exits 0 when it cannot
find a package name, after printing `Package … not found.`

## Check the result

Check each result before you end the run:

1. List the packages:

   ```sh
   android sdk list
   ```

   `cmdline-tools/latest`, `platform-tools` and `emulator` are all listed as
   installed, with no newer stable version. The command marks a newer version
   with `->`.

2. Show where each command comes from, in a new terminal:

   ```sh
   command -v android avdmanager sdkmanager adb emulator
   ```

   `android` is mise's copy, under `~/.local/share/mise/`. The other four are
   under `~/Library/Android/sdk/`.

3. Check that the Pixel 10 Pro device profiles are offered:

   ```sh
   avdmanager list device -c | grep -Ex 'pixel_10_pro(_fold)?'
   ```

   It prints `pixel_10_pro` and `pixel_10_pro_fold`.

4. Compare the packages and virtual devices, if you made a copy:

   ```sh
   copy="$HOME/Library/Android/sdk-before-update"
   android sdk list | diff -b "$copy/packages-before.txt" -
   find -H "$HOME/.android/avd" -maxdepth 1 -name '*.ini' 2>/dev/null | sort | diff "$copy/devices-before.txt" -
   ```

   Only the three packages' lines differ in the first comparison. `-b` ignores
   the column widths, which change with the versions listed. The second prints
   nothing.

5. Open Android Studio's SDK Manager, at
   **Settings > Languages & Frameworks > Android SDK**, and select the
   **SDK Tools** tab. It shows the same versions of the three packages as
   `android sdk list`.

6. Run the [background service check](#check-the-values).

A result recorded on a public issue holds only pass or fail, the versions of the
three packages and whether the lists matched. Leave out device, app and other
package names.

## Restart the adb server

An adb server that was running before the update keeps running the old `adb`.
The owner of the Mac restarts it when no phone is in use and no other agent
session is doing device work:

```sh
adb kill-server
```

Agents do not run this command. An agent that ran the update asks the owner to run
it before the agent starts Simlock again. The next `adb` command starts the new
server. Simlock runs a separate adb server, which stops with its service once its
devices are shut down.

## Go back to the earlier versions

Go back at the same [safe moment](#before-you-start) as an update. The following
block moves the three updated folders to `~/Library/Android/sdk-updated` and
copies the earlier ones back:

```sh
(
  sdk="$HOME/Library/Android/sdk"
  copy="$HOME/Library/Android/sdk-before-update"
  aside="$HOME/Library/Android/sdk-updated"
  if [ ! -d "$copy" ]; then
    echo "stop: no copy at $copy" >&2
    exit 1
  fi
  if [ -e "$aside" ]; then
    echo "stop: $aside already exists" >&2
    exit 1
  fi
  mkdir -p "$aside/cmdline-tools" || exit 1
  for d in cmdline-tools/latest platform-tools emulator; do
    if [ -d "$sdk/$d" ]; then
      mv "$sdk/$d" "$aside/$d" || exit 1
    fi
    if [ -d "$copy/$d" ]; then
      cp -Rc "$copy/$d" "$sdk/$d" || exit 1
    fi
  done
  echo "restored; the updated folders are in $aside"
)
echo "rc=$?"
```

Then run `android sdk list`. It shows the earlier versions. A package that the
copy did not hold is no longer installed. The licence record stays.

The owner [restarts the adb server](#restart-the-adb-server) again. Once the
earlier versions work, remove `~/Library/Android/sdk-updated`. The owner can then
remove `~/Library/Android/sdk-before-update` too. It holds the versions you
restored, and the next copy step stops while it exists.

**If the block failed partway,** do not run it again. Compare the three folders
in `sdk`, `sdk-before-update` and `sdk-updated`, and finish the moves by hand.

## Remove the copy

Keep the copy until a virtual device has booted with the new emulator and the
owner says the copy can go. On a Mac with no virtual device, the owner decides.
An agent gets a device only as `~/.agents/docs/mobile-devices.md` describes. Then
remove the copy:

```sh
rm -rf "$HOME/Library/Android/sdk-before-update"
```

## Set up a background service

A process that reads no shell profile, such as a LaunchAgent, gets none of these
values from the zsh environment. Set them in the service, with absolute paths.
Replace `<home>` with the home directory:

| Variable | Value |
| --- | --- |
| `HOME` | `<home>` |
| `ANDROID_HOME` | `<home>/Library/Android/sdk` |
| `JAVA_HOME` | `<home>/.local/share/mise/installs/java/openjdk-20.0.2` |
| `PATH` | `<home>/Library/Android/sdk/cmdline-tools/latest/bin:<home>/Library/Android/sdk/platform-tools:<home>/Library/Android/sdk/emulator:/usr/bin:/bin:/usr/sbin:/sbin` |

The tool paths hold no version. The Java path holds the version that
`config/dot_config/mise/config.toml.tmpl` pins. When that pin changes, change the
version in this table, in the script under [Check the values](#check-the-values)
and in `config/private_Library/private_LaunchAgents/com.callstack.simlock.worker.plist.tmpl`,
the source of Simlock's service file. Do not use the `java/latest` link instead: it can point at
another installed Java. `avdmanager` needs Java 17 or later, and macOS has none of its
own. `sdkmanager` 24.0 and `android` need no Java.

With this `PATH`, `android` is the copy inside the command-line tools, not
mise's.

### Check the values

Run the tools with only those values:

```sh
(
  sdk="$HOME/Library/Android/sdk"
  java="$HOME/.local/share/mise/installs/java/openjdk-20.0.2"
  env -i HOME="$HOME" ANDROID_HOME="$sdk" JAVA_HOME="$java" \
    PATH="$sdk/cmdline-tools/latest/bin:$sdk/platform-tools:$sdk/emulator:/usr/bin:/bin:/usr/sbin:/sbin" \
    /bin/sh -c '
      rc=0
      for t in avdmanager sdkmanager adb emulator; do command -v "$t" || rc=1; done
      avdmanager list device -c | grep -Fx pixel_10_pro || rc=1
      sdkmanager --version | grep -E "^[0-9]+\.[0-9]+" || rc=1
      adb version || rc=1
      emulator -version || rc=1
      echo "rc=$rc"
    '
)
```

The check passes when all four paths are under `~/Library/Android/sdk`,
`pixel_10_pro` and a version number are printed, and the last line is `rc=0`.
The version number matters: `sdkmanager --version` prints
`unknown (Android CLI)` and still exits 0 when it cannot work.

## How the SDK is managed, and why

Each part has one owner:

| Part | Owner |
| --- | --- |
| The `android` command | mise, as `android-cli` at `latest`. `mise upgrade` updates the launcher, and `android update` updates the command. |
| Command-line tools, platform tools and emulator | The `android` command, in `~/Library/Android/sdk`. |
| `ANDROID_HOME` and `PATH` | chezmoi, in `~/.zshenv`. |
| Android Studio's SDK path | Android Studio's own setting, which this page checks. |
| Platforms, build tools, NDK, CMake and system images | App builds and Android Studio, which add them to the same folder. |

An update made in Android Studio's SDK Manager changes the same files, so the
terminal and Android Studio cannot diverge. mise's directories come first on
`PATH`, so `android` is mise's copy although the command-line tools contain one
too. `ANDROID_SDK_ROOT` stays unset, because Google
[deprecated it](https://developer.android.com/tools/variables).
This procedure neither installs nor removes `cmdline-tools/24.0`. The mobile
device guide no longer names it, and Simlock uses `cmdline-tools/latest`.

Updates are run by hand, like Homebrew and mise updates, because applying
configuration never installs packages.

The maintainer decided the following on 2026-12-23, in
[axross/dotfiles#149](https://github.com/axross/dotfiles/issues/149):

- mise's `android-cli` installs the command.
- The managed packages are the command-line tools, platform tools and emulator.
- Both Macs are covered.
- Android Studio uses this same toolset, as the single source of truth.
- The `android` command may send [usage data](https://developer.android.com/tools/agents/android-cli) to Google. It records the commands and option names used, some predefined option values, and anonymized error traces. `--no-metrics` turns this off for one run.

The following alternatives were rejected:

- **mise's `android-sdk`, or Homebrew's `android-commandlinetools`.** Each keeps a separate SDK in its own folder, so Android Studio and the terminal would use different tools.
- **Only the `android` command inside the SDK.** A new Mac would first need Android Studio's SDK Manager.
- **A chezmoi script that installs packages.** This repository installs nothing while it applies configuration.

## What was observed

The following was observed on `axmb` on 2026-12-23, with `android-cli`
1.1.17205650, command-line tools 24.0 and mise 2026.12.6. The install runs used
scratch directories, not the real SDK. The observations were:

- Android Studio 2025.1 and 2026.1 had saved `~/Library/Android/sdk` as the SDK folder.
- `android info` named the folder in `ANDROID_HOME`, and `~/Library/Android/sdk` when that was unset.
- The install command updated a full copy of the SDK from command-line tools 19.0, platform tools 37.0.1 and emulator 37.2.13 to 24.0, 37.0.3 and 37.3.10. Outside those three folders, only the command's index file changed.
- With no SDK folder, the same command installed the three packages and created the licence record.
- Neither run asked about the licence.
- Without `--ignore-outdated-xmls`, the command also rewrote `package.xml` in two packages it was not asked to update.
- Putting the copied folders back brought the earlier versions back.
- `avdmanager` from command-line tools 19.0 offered no Pixel 10 profile, and the one from 24.0 did.
- `android update` reported that the command was already up to date.
- With only the background service values set, the four tools ran and resolved inside the scratch SDK.

`android sdk list` and `avdmanager` also refresh index files in the SDK, `.sdk`
and `.knownPackages`, without changing a package.

The following were not tried: `pbmb`, Android Studio 2026.2, `android update`
with a newer version available, and booting a virtual device with the new
emulator.
