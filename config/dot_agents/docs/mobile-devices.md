---
type: "Procedure"
title: "Dedicated mobile devices"
description: "Prepare and claim simulators or emulators, one at a time on each Mac, operate from current evidence and recover with ownership checks."
---

# Dedicated mobile devices

Use this guide as an agent operating a simulator or emulator on this Mac: one of
five reusable test devices, or a device that the human or the app repository
names. A Mac runs at most one guarded device at a time, and a session that finds
the guard held [waits for it](#wait-for-the-device-guard). Success means the
selected device is ready, its screenshot is readable, and cleanup leaves other
devices unchanged. You need Bash, jq, mise-managed agent-device and Node, plus
Xcode's selected command-line tools for an Apple target or the installed Android
SDK for an Android target. App repositories own build/run commands, accounts and
test frameworks; read their guidance before installing a build.

Follow the machine agreement at `~/.agents/AGENTS.md`, section "Installing Tools",
for tool installation and mise trust. Missing prerequisites mean stop, not download, license acceptance
or target substitution. Do not reset, erase, delete or adopt a device by default.
Keep UDIDs, logs, screenshots and app data local. Do not put them in reports.

Before provisioning or operating, follow these checks in order:

1. [Choose a target](#choose-a-target).
2. [Discover prerequisites](#discover-prerequisites).
3. [Guard native work](#guard-native-work).
4. [Check every daemon startup](#check-every-daemon-startup).

After an interruption, use [fresh-shell recovery](#recover-after-an-interruption)
with retained ownership evidence.

## Reusable task request

> Read `~/.agents/docs/mobile-devices.md` and this repository's build and test
> instructions. Use the dedicated [iPhone / iPad / iPhone Duo / Pixel / Pixel
> Fold] to [specific task] with agent-device. Provision only a missing matching
> target, claim it, verify its identity, launch the intended app, inspect and act
> from current UI evidence, and capture a local screenshot. Test ordinary
> Japanese composition, candidate selection and committed text separately if
> input is in scope. Restore settings, close the session and verify shutdown and
> claim release. If another session holds the device guard, wait for it as the
> guide sets out. Stop on a busy target, mismatched records or unsafe recovery,
> preserving private evidence.

## Choose a target

Use these five dedicated targets; a newer generation requires a human decision.
The blocks below call each one by its `kind`:

| `kind` | Name or AVD | Definition | Runtime/image | Port |
| --- | --- | --- | --- | --- |
| `iphone` | `Agentic iPhone 18 Pro iOS 27.3` | `com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro` | iOS 27.3 (`com.apple.CoreSimulator.SimRuntime.iOS-27-3`) | - |
| `ipad` | `Agentic iPad A16 iOS 27.3` | `com.apple.CoreSimulator.SimDeviceType.iPad-A16` | iOS 27.3 | - |
| `iphone-duo` | `Agentic iPhone Duo iOS 27.3` | `com.apple.CoreSimulator.SimDeviceType.iPhone-Duo` | iOS 27.3 | - |
| `android` | `Agent_Pixel_10_Pro_API_37`, shown as `Agentic Pixel 10 Pro API 37` | official `pixel_10_pro` | Android 17, API 37.0, `system-images;android-37.0;google_apis;arm64-v8a` | 5580 |
| `android-fold` | `Agent_Pixel_10_Pro_Fold_API_37`, shown as `Agentic Pixel 10 Pro Fold API 37` | official `pixel_10_pro_fold` | The same as `android` | 5582 |

A name that starts with `Agentic` means that the device is reserved for agents. A
person who needs a device uses another one. The prefix is a sign, not a lock.
Match a device by its exact full name: a similar name is another device. Earlier
Apple simulators and their records can remain on a Mac. Do not read, adopt,
change or delete them; they are left for the human.

### Which target to use

First split the task into separate device needs, such as "iPad" and "Android".
For each need, take the first matching row. Run the needs one after another,
each in its own guarded run.

| Need | Target |
| --- | --- |
| The human explicitly asks for a device, OS version or API level that none of the five has | That device; see [Devices outside the five](#devices-outside-the-five) |
| The human names no device or form factor, and the app repository's instructions fix a destination for this platform | That destination: its own `kind` if it is one of the five, otherwise [outside the five](#devices-outside-the-five) |
| iPad, or iOS tablet layout | `ipad` |
| iPhone Duo, iOS foldable layout or folding behavior | `iphone-duo` |
| Other iOS work | `iphone` |
| Pixel Fold, Android foldable, tablet or large-screen layout, or folding behavior | `android-fold` |
| Other Android work | `android` |
| The platform is not stated and the repository does not settle it | Ask the human |

A model name in the human's request, such as "iPhone Duo", means the dedicated
target of that model, not a stock simulator with that name. The human's request
always comes before the repository's destination.

## Discover prerequisites

Discovery checks only the selected target, so choose `kind` first. A missing
prerequisite blocks that target and no other, and you never wait for a target
whose prerequisites are missing.

Run the following blocks in one dedicated Bash shell. Stop on any failed check;
if the shell exits, use [fresh-shell recovery](#recover-and-clean-up). The first
block defines the platform rules that every later block uses:

```bash
set -euo pipefail
# reject operator overrides before any agent-device call, including status.
overrides=$(env | sed -n 's/^\(AGENT_DEVICE_[^=]*\)=.*/\1/p')
test -z "$overrides"
jq --version
# the platform of a dedicated kind; every other value fails, `other` included
dedicated_platform() {
  case "$1" in
    iphone|ipad|iphone-duo) echo ios ;;
    android|android-fold) echo android ;;
    *) return 1 ;;
  esac
}
# a dedicated kind of the named platform
dedicated_target() {
  test "$platform" = "$1" && test "$(dedicated_platform "$kind")" = "$1"
}
# the Apple device type or Android device profile of a dedicated kind
target_definition() {
  case "$1" in
    iphone) echo com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro ;;
    ipad) echo com.apple.CoreSimulator.SimDeviceType.iPad-A16 ;;
    iphone-duo) echo com.apple.CoreSimulator.SimDeviceType.iPhone-Duo ;;
    android) echo pixel_10_pro ;;
    android-fold) echo pixel_10_pro_fold ;;
    *) return 1 ;;
  esac
}
android_environment() {
  case "$ANDROID_HOME" in /*) ;; *) return 1 ;; esac
  test "${ANDROID_USER_HOME:-$HOME/.android}" = "$HOME/.android" &&
    test "${ANDROID_AVD_HOME:-$HOME/.android/avd}" = "$HOME/.android/avd" &&
    test "${ANDROID_EMULATOR_HOME+x}" != x &&
    test "${ANDROID_SDK_HOME+x}" != x &&
    test "${ANDROID_PREFS_ROOT+x}" != x &&
    test "${TEST_TMPDIR+x}" != x &&
    test "${ANDROID_SDK_ROOT-$ANDROID_HOME}" = "$ANDROID_HOME" &&
    test "${ADB_SERVER_SOCKET+x}" != x &&
    test "${ANDROID_ADB_SERVER_ADDRESS+x}" != x &&
    test "${ANDROID_ADB_SERVER_PORT+x}" != x
}
```

Select the target of this run. For a device outside the five, set `kind=other`
and write the resolved device's platform:

```bash
kind=iphone  # one of the five, or `other`
case "$kind" in
  other) platform=ios ;;  # the resolved device's platform: ios or android
  *) platform=$(dedicated_platform "$kind") ;;
esac
case "$platform" in ios|android) ;; *) exit 1 ;; esac
avdmanager='' emulator='' adb=''
```

Then check that platform only. An Apple target needs no Android SDK:

```bash
if test "$platform" = ios; then
  xcode-select -p
  xcodebuild -checkFirstLaunchStatus
  xcrun simctl help >/dev/null
  if test "$kind" != other; then
    xcrun simctl list runtimes --json | jq -e --arg t "$(target_definition "$kind")" '
      [.runtimes[] | select(.identifier == "com.apple.CoreSimulator.SimRuntime.iOS-27-3" and .isAvailable == true)] |
      length == 1 and any(.[0].supportedDeviceTypes[]; .identifier == $t)' >/dev/null
  fi
fi
```

An Android target needs no iOS runtime. Check the SDK location rather than
assuming a PATH alias selects the right avdmanager:

```bash
if test "$platform" = android; then
  : "${ANDROID_HOME:?Set ANDROID_HOME to the installed SDK after checking it}"
  avdmanager="$ANDROID_HOME/cmdline-tools/24.0/bin/avdmanager"
  emulator="$ANDROID_HOME/emulator/emulator"
  adb="$ANDROID_HOME/platform-tools/adb"
  android_environment
  test -x "$adb"
  if test "$kind" != other; then
    for tool in "$avdmanager" "$emulator"; do
      test -x "$tool" || exit 1
    done
    cat "$ANDROID_HOME/cmdline-tools/24.0/source.properties"
    grep -Eq '^Pkg.Revision[[:space:]]*=[[:space:]]*24\.0[[:space:]]*$' "$ANDROID_HOME/cmdline-tools/24.0/source.properties"
    image_dir="$ANDROID_HOME/system-images/android-37.0/google_apis/arm64-v8a"
    test -d "$image_dir"
    cat "$image_dir/source.properties"
    "$emulator" -version
    profiles=$("$avdmanager" list device -c)
    grep -Fxq "$(target_definition "$kind")" <<< "$profiles"
  fi
fi
```

The Apple block requires an available iOS 27.3 runtime that lists the target's
device type. The Android block requires that version 24.0 lists the target's
profile; the unversioned `latest` directory can point at 19.0, which does not
recognize these profiles. Confirm the image properties identify Android 17, API
37.0, Google APIs and arm64-v8a. Do not invoke `sdkmanager` here: even
`--list_installed` can trigger an implicit command-line tools download. Do not
accept licenses, install a runtime or change the selected Xcode here. To reassess
generations, compare the installed inventories with official platform
definitions, then ask before changing this selection.

## Guard native work

One guard covers the whole Mac: the directory `$state/guards/device`, which
holds `owner` (this run's token), `kind` and this run's work directory. A run
takes it before native work on any device and keeps it until cleanup is
confirmed. So a session operates at most one device at a time. Do not start,
delegate or spawn another guarded run while you hold it.

Only this guard counts as "in use". A device started outside the guard causes no
wait, and the target's own state, process, port and host-claim checks still stop
on a busy target. The guard is cooperative: it cannot exclude a tool or a person
that ignores it.

Use agent-device's host claim for app operations. Native creation, external
builds, fixed-port Android boot and post-close restoration ignore CLI claims;
the guard covers those gaps. Check the legacy whole-set `in-use` guard first and
again before mutation; it blocks every device. An earlier per-target guard under
`guards/` also counts as busy. Never remove another run's guard, including an
old-looking one. Before every native mutation, inspect both host-claim views with
`claims_snapshot` below: the exact target must be unclaimed or demonstrably owned
by this run. Before its first CLI claim, any live, stale or uncertain target
claim blocks native work.

Prepare the private state directory:

```bash
umask 077
state="$HOME/.local/state/agent-mobile-devices"
guard="$state/guards/device"
test ! -L "$state"
mkdir -p "$state"
test "$(stat -f %Lp "$state")" = 700
test ! -e "$state/in-use" || exit 1
test ! -L "$state/in-use" || exit 1
test ! -L "$state/guards"
mkdir -p "$state/guards"
```

Then generate this run's token as a call of its own, and retain it in private
session state before any acquire attempt. Retain `kind` and `platform` with it.
An interrupted attempt then leaves a guard whose token you already hold:

```bash
owner=$(uuidgen)
printf 'Claim token: %s\n' "$owner"
```

The next block defines helpers only; it is safe to reload during recovery:

```bash
private_file() {
  test -f "$1" && test ! -L "$1" && test "$(stat -f %Lp "$1")" = 600
}
claim() {
  test "$guard" = "$state/guards/device" || return 1
  test ! -e "$state/in-use" || return 1
  test ! -L "$state/in-use" || return 1
  test -d "$guard" || return 1
  test ! -L "$guard" || return 1
  private_file "$guard/owner" || return 1
  test "$(cat "$guard/owner")" = "$owner" || return 1
  private_file "$guard/kind" || return 1
  test "$(cat "$guard/kind")" = "$kind" || return 1
  return 0
}
# 0 nothing is held, 2 busy, 1 unsafe
guard_scan() {
  local entry found=0
  test ! -e "$state/in-use" && test ! -L "$state/in-use" || return 1
  test ! -L "$state/guards" || return 1
  test -e "$state/guards" || return 0
  test -d "$state/guards" && test -r "$state/guards" && test -x "$state/guards" || return 1
  for entry in "$state/guards"/* "$state/guards"/.[!.]* "$state/guards"/..?*; do
    if test -d "$entry" && test ! -L "$entry"; then found=2; continue; fi
    # not a plain directory: unsafe, unless it was released just now
    if test -e "$entry" || test -L "$entry"; then
      test -d "$entry" && test ! -L "$entry" || return 1
      found=2
    fi
  done
  return "$found"
}
# fails when anything other than this run's guard is under guards/
sole_guard() {
  local entry
  for entry in "$state/guards"/* "$state/guards"/.[!.]* "$state/guards"/..?*; do
    test -e "$entry" || test -L "$entry" || continue
    test "$entry" = "$guard" || return 1
  done
}
# one attempt: 0 acquired, 2 busy, 1 stop. Call it as: rc=0; acquire || rc=$?
acquire() {
  case "$kind" in iphone|ipad|iphone-duo|android|android-fold|other) ;; *) return 1 ;; esac
  case "$owner" in ''|*[!0-9A-Fa-f-]*) return 1 ;; esac
  test "$guard" = "$state/guards/device" || return 1
  guard_scan || return "$?"
  if ! mkdir "$guard"; then
    test ! -L "$guard" || return 1
    test ! -d "$guard" || return 2
    test ! -e "$guard" || return 1
    if ! mkdir "$guard"; then
      test -d "$guard" && test ! -L "$guard" && return 2
      return 1
    fi
  fi
  (set -C; printf '%s\n' "$owner" > "$guard/owner") || return 1
  (set -C; printf '%s\n' "$kind" > "$guard/kind") || return 1
  if ! sole_guard; then
    rm -- "$guard/kind" && rm -- "$guard/owner" && rmdir "$guard" || return 1
    return 2
  fi
  work="$guard/run.$owner"
  mkdir "$work" || return 1
  claim || return 1
  unset guard_wait_until
  printf 'Work directory: %s\n' "$work"
}
# after a busy attempt, keep one 30-minute window; 3 means it has expired
wait_window() {
  : "${guard_wait_until:=$(($(date +%s) + 1800))}"
  printf 'Wait deadline: %s\n' "$guard_wait_until"
  (( $(date +%s) < guard_wait_until )) || return 3
}
# what this run's guard holds: normal, no-work or owner-only; all else fails
guard_contents() {
  local entry has_kind=0 has_work=0
  test ! -e "$state/in-use" && test ! -L "$state/in-use" || return 1
  test -d "$guard" && test ! -L "$guard" || return 1
  private_file "$guard/owner" && test "$(cat "$guard/owner")" = "$owner" || return 1
  for entry in "$guard"/* "$guard"/.[!.]* "$guard"/..?*; do
    test -e "$entry" || test -L "$entry" || continue
    case "$entry" in
      "$guard/owner") ;;
      "$guard/kind") has_kind=1 ;;
      "$guard/run.$owner") test -d "$entry" && test ! -L "$entry" || return 1; has_work=1 ;;
      *) return 1 ;;
    esac
  done
  test "$has_kind" = 0 || claim || return 1
  case "$has_kind$has_work" in
    11) echo normal ;;
    10) echo no-work ;;
    00) echo owner-only ;;
    *) return 1 ;;
  esac
}
# release this run's guard, or finish an interrupted release
release_guard() {
  local found
  found=$(guard_contents) || return 1
  if test "$found" = normal; then
    test "$work" = "$guard/run.$owner" && test "$(dirname "$work")" = "$guard" || return 1
    rm -r -- "$work" || return 1
  fi
  if test "$found" != owner-only; then
    rm -- "$guard/kind" || return 1
  fi
  private_file "$guard/owner" && test "$(cat "$guard/owner")" = "$owner" || return 1
  rm -- "$guard/owner" || return 1
  rmdir "$guard" || return 1
  unset guard_wait_until
}
# keep the run's evidence outside the guard, then release
release_after_stop() {
  local evidence
  claim && test -d "$work" && test ! -L "$work" || return 1
  evidence=$(mktemp -d "$state/evidence.XXXXXXXX") || return 1
  cp -Rp "$work/." "$evidence/" || return 1
  printf 'Evidence directory: %s\n' "$evidence"
  release_guard
}
uuid_file() {
  private_file "$1" &&
    test "$(wc -c < "$1" | tr -d ' ')" = 37 &&
    test "$(wc -l < "$1" | tr -d ' ')" = 1 &&
    LC_ALL=C grep -Eq '^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$' "$1"
}
# bound commands to their limit and any shared deadline
limited() {
  local seconds=$1 child end rc=0
  shift
  if test -n "${deadline:-}"; then
    (( SECONDS < deadline )) || return 124
    (( seconds <= deadline - SECONDS )) || seconds=$((deadline - SECONDS))
  fi
  "$@" & child=$!
  end=$((SECONDS + seconds))
  while kill -0 "$child" 2>/dev/null; do
    if (( SECONDS >= end )); then
      kill -KILL "$child" 2>/dev/null || true
      wait "$child" 2>/dev/null || true
      return 124
    fi
    sleep 0.1
  done
  wait "$child" || rc=$?
  if test "$rc" = 0 && (( SECONDS >= end )); then return 124; fi
  return "$rc"
}
pause() {
  local seconds=$1
  if test -n "${deadline:-}"; then
    (( SECONDS < deadline )) || return 124
    (( seconds <= deadline - SECONDS )) || seconds=$((deadline - SECONDS))
  fi
  sleep "$seconds"
  if test -n "${deadline:-}" && (( SECONDS >= deadline )); then return 124; fi
  return 0
}
adb_server_check() {
  local rc=0 pid reply
  android_environment || return 1
  limited 3 "$adb" version > "$work/adb.client" || return 1
  test "$(head -n 1 "$work/adb.client")" = 'Android Debug Bridge version 1.0.41' || return 1
  limited 5 lsof -nP -a -iTCP:5037 -sTCP:LISTEN -Fpcn > "$work/adb.listener" 2> "$work/adb.query.err" || rc=$?
  test ! -s "$work/adb.query.err" || return 1
  test "$rc" = 0 || test "$rc" = 1 || return "$rc"
  test -s "$work/adb.listener" || return 0
  test "$rc" = 0 || return 1
  pid=$(awk '/^p/ {print substr($0,2)}' "$work/adb.listener")
  case "$pid" in ''|*[!0-9]*) return 1 ;; esac
  test "$(awk '/^c/ {print substr($0,2)}' "$work/adb.listener")" = adb || return 1
  test "$(awk '/^n/ {print substr($0,2)}' "$work/adb.listener")" = 127.0.0.1:5037 || return 1
  limited 5 lsof -nP -a -p "$pid" -d txt "$adb" > "$work/adb.executable" 2> "$work/adb.query.err" || return "$?"
  test ! -s "$work/adb.query.err" && test -s "$work/adb.executable" || return 1
  reply=$(limited 5 /bin/bash -o pipefail -c 'printf "000Chost:version" | nc -w 2 127.0.0.1 5037') || return 1
  test "$reply" = OKAY00040029
}
```

Before any server-using adb call, including recovery, check the listener with
`adb_server_check`. It permits no listener, or the selected adb executable on
loopback with protocol 41 (`0029` hexadecimal), matching client 1.0.41. It uses
`nc` for a read-only version query so an incompatible client cannot kill the
shared server. Diagnostics, another executable, an unknown listener or a
protocol mismatch mean stop; do not restart or replace that server.

Make one acquire attempt, with the prerequisites above already confirmed. A
missing one means stop before this step, never a wait:

```bash
rc=0
acquire || rc=$?
case "$rc" in
  0) echo acquired ;;
  2) wait_window || { unset guard_wait_until; echo 'wait window expired: ask the human'; } ;;
  *) echo 'stop: the guard is unsafe or the attempt failed partway'; exit 1 ;;
esac
```

Once acquired, the work directory is `run.<token>` inside the guard. Recovery
must compare your retained token, never adopt the token currently in the guard.
If the token or `kind` is lost, stop for ownership reconciliation. Do not release
the guard in an exit trap. A busy result means
[wait for the device guard](#wait-for-the-device-guard).

### Wait for the device guard

A busy attempt means that another session holds the guard. Do not stop there and
do not touch that guard: wait for it in one read-only script, then make one more
attempt. `wait_window` keeps one window of up to 30 minutes as an absolute
deadline in `guard_wait_until`; retain that value in private session state. If
this shell lost it after a wait began, set your retained value again, and if you
no longer have it, ask the human. Never start a new window on your own.
Acquiring and releasing discard the value. When you stop the run for another
reason, including expiry, discard it yourself (`unset guard_wait_until`), so a
later run never inherits it.

Run this script with the retained deadline written in. It runs in any shell,
creates nothing, checks every 30 seconds, and prints one line when it starts and
one when it ends. Those lines show only how long ago the guard changed and its
kind:

```bash
/bin/bash -s -- "$HOME/.local/state/agent-mobile-devices" RETAINED_DEADLINE <<'WAIT'
set -u
state=$1
until=$2
seen() {
  local age=unknown kind=unknown changed value
  if changed=$(stat -f %m "$state/guards/device" 2>/dev/null); then
    age=$(($(date +%s) - changed))
    (( age >= 0 )) || age=0
    age="${age}s ago"
  fi
  if test -f "$state/guards/device/kind" && test ! -L "$state/guards/device/kind"; then
    value=$(cat "$state/guards/device/kind" 2>/dev/null)
    case "$value" in iphone|ipad|iphone-duo|android|android-fold|other) kind=$value ;; esac
  fi
  printf 'guard changed %s, kind %s\n' "$age" "$kind"
}
# 0 nothing is held, 2 busy, 1 unsafe
guard_scan() {
  local entry found=0
  test ! -e "$state/in-use" && test ! -L "$state/in-use" || return 1
  test ! -L "$state/guards" || return 1
  test -e "$state/guards" || return 0
  test -d "$state/guards" && test -r "$state/guards" && test -x "$state/guards" || return 1
  for entry in "$state/guards"/* "$state/guards"/.[!.]* "$state/guards"/..?*; do
    if test -d "$entry" && test ! -L "$entry"; then found=2; continue; fi
    # not a plain directory: unsafe, unless it was released just now
    if test -e "$entry" || test -L "$entry"; then
      test -d "$entry" && test ! -L "$entry" || return 1
      found=2
    fi
  done
  return "$found"
}
[[ $until =~ ^[1-9][0-9]{9}$ ]] || { echo 'wait_for_guard: stop: malformed deadline'; exit 1; }
left=$((until - $(date +%s)))
(( left <= 1860 )) || { echo 'wait_for_guard: stop: deadline too far ahead'; exit 1; }
(( left > 0 )) || { echo "wait_for_guard: expired; $(seen)"; exit 3; }
test -d "$state" && test ! -L "$state" || { echo 'wait_for_guard: stop: no private state directory'; exit 1; }
echo "wait_for_guard: waiting; $(seen)"
while :; do
  rc=0
  guard_scan || rc=$?
  case "$rc" in
    0) echo "wait_for_guard: free; $(seen)"; exit 0 ;;
    2) ;;
    *) echo "wait_for_guard: stop: unsafe guard state; $(seen)"; exit 1 ;;
  esac
  left=$((until - $(date +%s)))
  (( left > 0 )) || { echo "wait_for_guard: expired; $(seen)"; exit 3; }
  (( left < 30 )) || left=30
  sleep "$left"
done
WAIT
```

| Exit | Meaning | Next step |
| --- | --- | --- |
| 0 | Nothing under `guards/` and no `in-use` | Make one acquire attempt. If it is busy again and the deadline has not passed, run the script again with the same deadline; a passed deadline is expiry. |
| 3 | The deadline passed | Stop and ask the human. A new window needs the human's decision and a new deadline. |
| 1 | A bad argument or an unsafe state, including `in-use` | Stop and ask the human. Remove nothing. |

Run the script once per wait and let it do the checking. Never run it, or check
on it, once per cycle. When it ends, read its last line and exit status before
anything else: a completion notice alone does not mean that the guard is free.
How you run it depends on your host:

- **Claude Code, interactive top-level session:** run it as a background command
  (`run_in_background`) with an explicit `timeout` longer than the remaining
  wait, because the foreground limit is 10 minutes. The session resumes when the
  command exits.
- **A subagent, on any host:** do not wait. Return "guard held" to your caller.
  The caller waits under one deadline of its own, reassigns the work when the
  guard is free and asks the human when that deadline passes. A reassignment
  starts no new window. The caller discards its deadline when a reassigned run
  reports that it acquired the guard, or when the caller stops.
- **Codex on these Macs:** start the command, then collect its exit with one
  `write_stdin` whose `yield_time_ms` covers the remaining wait. The configured
  `background_terminal_max_timeout` allows up to 35 minutes. When that call runs
  inside an outer tool call, such as `functions.exec` followed by
  `functions.wait`, give each outer call a `yield_time_ms` that covers the
  remaining wait too: a short outer yield wakes you every time it ends. Human
  input can return the call early, and a Codex session started before that
  setting keeps a 5-minute window. In either case collect again with the
  remaining time.
- **Any other host:** wait only if it can wake you once when the command exits.
  Otherwise report the held guard and ask the human.

Some skills, such as Loop Engineering or its successor, forbid watching another
session's claim, or waiting inside a turn. The owner of this machine adopted one
narrow exception for this guide: you may run `wait_for_guard`, with its polling
inside the script, and, in Codex only, collect its exit inside the turn. The
first window of up to 30 minutes starts without asking; every further window
needs the human. Everything else stays in force: never change a target another
session holds, never break its claim, and follow every rule on waiting for CI,
reviews, delegated workers and human replies.

### Stop and release the guard

The guard covers every device, so a kept guard blocks every target for every
session. Release it whenever you can confirm the state you leave behind:

- **Nothing changed.** For a stop or a question to the human before any device,
  record or setting changed, such as mismatched records or a target that is
  already booted, run `release_after_stop`. It moves the evidence to a private
  directory outside the guard and releases.
- **Something changed.** For any other stop, or a question that ends your turn,
  such as a failed app build or a question about Japanese input, run the normal
  [cleanup](#recover-and-clean-up), confirm it, then run `release_after_stop`.
- **Acquiring itself failed partway:** run
  [fresh-shell recovery](#recover-after-an-interruption), whose first block
  releases what an interrupted acquire left, or stops.
- **Cleanup cannot be completed and confirmed**, or that recovery stops: keep
  the guard, and tell the human that it blocks every target until they reconcile
  it.

A failed check that ends the dedicated shell does not change these rules. Use
[fresh-shell recovery](#recover-after-an-interruption) to reload the guard
helpers with your retained token and `kind`, then follow this list.

## Check every daemon startup

The following checks apply to Android too. On macOS, startup can unlink any
`~/Library/Developer/XCTestDevices` symlink, including a user-created or dangling
link. When the main path is absent, startup can restore
`XCTestDevices.agent-device-backup`. Xcode first-launch cleanup can delete devices
through a redirected path. Keep both paths outside symlink management. Do not
unlink, move, restore or repair either path here; a hazard or inconclusive
inspection requires owner reconciliation.

Define this helper, then call it before **every potentially daemon-starting
command**, including discovery, snapshots, session listing and retries:

```bash
tool_identity() {
  case "$agent_cli" in /*) ;; *) return 1 ;; esac
  case "$agent_node" in /*) ;; *) return 1 ;; esac
  test -x "$agent_cli" || return 1
  test -x "$agent_node" || return 1
  test "$(shasum -a 256 "$agent_cli" | awk '{print $1}')" = "$cli_sha" || return 1
  test "$(shasum -a 256 "$agent_node" | awk '{print $1}')" = "$node_sha"
}
config_identity() {
  case "$config_phase" in bootstrap|selected) ;; *) return 1 ;; esac
  test ! -e "$work/config.selected.json" || return 1
  test ! -L "$work/config.selected.json" || return 1
  for file in "$config" "$status_config"; do
    test -f "$file" || return 1
    test ! -L "$file" || return 1
  done
  test "$(shasum -a 256 "$config" | awk '{print $1}')" = "$config_sha" || return 1
  test "$(shasum -a 256 "$status_config" | awk '{print $1}')" = "$status_sha" || return 1
  jq -e --arg state "$cli_state" '. == {stateDir:$state}' "$status_config" >/dev/null || return 1
  jq -e --arg state "$cli_state" '.stateDir == $state' "$config" >/dev/null || return 1
  case "$config_phase" in
    bootstrap) cmp -s "$config" "$status_config" ;;
    selected) jq -e --arg session "$session" '.session == $session and (.devicePin|type) == "object"' "$config" >/dev/null ;;
  esac
}
xctest_paths_safe() {
  tool_identity || return 1
  "$agent_node" - "$HOME/Library/Developer" <<'NODE'
const fs = require('node:fs');
const path = require('node:path');
function inspect(p) {
  try { return fs.lstatSync(p); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}
try {
  const parent = process.argv[2];
  const directory = inspect(parent);
  if (!directory || !directory.isDirectory() || directory.isSymbolicLink()) throw Error('unsafe parent');
  fs.accessSync(parent, fs.constants.R_OK | fs.constants.X_OK);
  const entry = path.join(parent, 'XCTestDevices');
  const current = inspect(entry);
  const backup = inspect(entry + '.agent-device-backup');
  if (current?.isSymbolicLink() || (!current && backup)) throw Error('unsafe device path');
} catch { process.exitCode = 1; }
NODE
}
```

Use the inspected mise executable and its bound Node by absolute paths,
`$agent_cli` and `$agent_node`. Retain both paths, SHA-256 values and the verified
package/build identity independently in private run state outside the guard.
Never fall back to PATH. The helper uses nonfollowing `lstatSync` on the parent
and both children: only `ENOENT` means missing; every other metadata error stops,
even when the main path exists. A symlinked parent or child is not followed.
Check installed version/help through that executable with the explicit bootstrap
config below against the
[v0.22.7 command contract](https://github.com/callstack/agent-device/blob/4c550c60ce7b0e85246c2bfa13a1cd566022ac19/website/docs/docs/commands.md)
and [sessions](https://github.com/callstack/agent-device/blob/4c550c60ce7b0e85246c2bfa13a1cd566022ac19/website/docs/docs/sessions.md).
If latest differs, recheck the installed contract before use; stop for a decision
when this workflow no longer holds. First inspect the actual mise launcher and
its bound Node: use the machine agreement's trust/install rules before mise or
shims. Project Node selection remains the project's choice.

Before the first startup or restart, inspect all local daemon processes,
including custom state directories. Match PID, start time, executable/build and
state records. Use the verified absolute `$agent_cli` and an explicit config on
**every** CLI call, including status; never let cwd or user defaults choose it.
First create this run's bootstrap config (no target selection or daemon start):

```bash
agent_cli='/absolute/path/to/verified/mise/agent-device'
agent_node='/absolute/path/to/verified/mise/node'
case "$agent_cli" in /*) ;; *) exit 1 ;; esac
case "$agent_node" in /*) ;; *) exit 1 ;; esac
test -x "$agent_cli" || exit 1
test -x "$agent_node" || exit 1
cli_sha=$(shasum -a 256 "$agent_cli" | awk '{print $1}')
node_sha=$(shasum -a 256 "$agent_node" | awk '{print $1}')
tool_identity || exit 1
cli_state=$(mktemp -d "$state/cli.XXXXXXXX")
config="$work/agent-device.json"
status_config="$work/agent-device-status.json"
session="mobile-$(uuidgen)"
printf '%s\n' "$cli_state" > "$work/cli-state"
printf '%s\n' "$session" > "$work/cli-session"
printf '%s\n' "$PWD" > "$work/cli-workspace"
jq -n --arg state "$cli_state" '{stateDir:$state}' > "$status_config"
cp "$status_config" "$config"
config_sha=$(shasum -a 256 "$config" | awk '{print $1}')
status_sha=$(shasum -a 256 "$status_config" | awk '{print $1}')
config_phase=bootstrap
```

Retain both digests, `cli_state` and the completed `bootstrap` config phase
independently outside the guard before the first CLI call. Never reconstruct
these expected values from current files during recovery. Stop if retention or
completion is uncertain, including interruption before version evidence exists.
Bootstrap permits only nonstarting identity/status reads; `ad` requires selection.

```bash
config_identity || exit 1
printf '%s\n' "$agent_cli" > "$work/cli-executable"
printf '%s\n' "$agent_node" > "$work/cli-node"
limited 10 "$agent_cli" --config "$status_config" --version > "$work/cli-version"
```

These helpers only define commands and can be reloaded during recovery:

```bash
claims_snapshot() {
  claim || return 1
  tool_identity || return 1
  config_identity || return 1
  limited 10 "$agent_cli" --config "$status_config" device status --json \
    > "$work/claims.current.json" || return 1
  limited 10 "$agent_cli" --config "$status_config" device status --stale --json \
    > "$work/claims.stale.json"
}
ad() {
  local seconds=$1
  shift
  claim || return 1
  test "$config_phase" = selected || return 1
  config_identity || return 1
  xctest_paths_safe || return 1
  # complete the manual host-daemon/claim/recovery check before startup/restart.
  local android=()
  if test "$platform" = android; then
    android_environment || return 1
    android=(ANDROID_HOME="$ANDROID_HOME" ANDROID_SDK_ROOT="$ANDROID_HOME" PATH="$ANDROID_HOME/platform-tools:$PATH")
  fi
  limited "$seconds" env ${android[@]+"${android[@]}"} \
    AGENT_DEVICE_SESSION="$session" AGENT_DEVICE_SESSION_LOCK=reject \
    "$agent_cli" --config "$config" --session "$session" --session-lock reject "$@"
}
```

Run `claims_snapshot` before native mutation, startup/restart and after close.
Use the unpinned status config so target selection cannot hide other host claims.
Read **both** results: in v0.22.7 stale `.data.claims` omits live records;
`.data.devices` carries availability/owners in both views. An empty stale claim
array alone never proves release. Inspect live, stale, unrelated and reclaimable
owners; acquirable is not permission to adopt. Use the unpinned status config with
`daemon status --state-dir <inspected-path> --json` to read each daemon's record
without starting it. Stop on a different/unidentifiable build, uncertain
compatibility, an unrelated stale claim, corrupt record or pending recovery.
Never let the CLI replace another run's daemon, even idle; never force-release,
blanket-release stale claims or stop a shared daemon.

Keep the real HOME and shared host claims; use only the fresh private daemon
state above. Before recovery can restart it, inspect its
`android-test-ime-pending/` and `android-test-ime-flush/`, including unexpected or
unreadable entries. Startup can restore Android keyboards even on an iOS request.
A pending marker without a claim still blocks startup. Leave all records intact
and stop if ownership or recovery is uncertain. Recheck after interruption.

`ad` requires this guard through the final CLI call; do not release it early.
Every ad call sets the session/lock environment explicitly, including recovery.
Its first argument bounds the entire command: `ad 750 open ... --timeout 600000`
allows the ten-minute open budget plus daemon-start margin. Use shorter explicit
budgets for other calls. A timeout preserves evidence and requires inspection,
not a blind retry. Before any CLI call that can use adb, run `adb_server_check`.
The wrapper enforces path/guard/deadline checks; daemon/recovery inspection is
still an operator step.

Save initial inventories once, before provisioning or booting. Current checks
write different files, preserving these baselines for cleanup:

```bash
claim
if test "$platform" = ios; then
  (set -C; limited 10 xcrun simctl list devices --json > "$work/simulators.initial.json")
else
  android_environment
  adb_server_check
  (set -C; limited 10 "$adb" devices -l > "$work/android.initial.txt")
  (set -C; limited 10 "$emulator" -list-avds > "$work/avds.initial.txt")
fi
```

For each device-wide setting you change, follow this checklist:

1. Save the target identity, query command, original value and exact restoration
   command in `$work/settings.before` before mutation.
2. Restore the saved original and requery it before cleanup.
3. Stop if the original was not saved or restoration cannot be verified.

## Create or reuse the Apple devices

Operate one target at a time. Use the `kind` whose guard this shell holds;
repeat in a new guarded run for another Apple target. Require a unique matching
name across all runtimes.
This block defines helpers only:

```bash
sim_select() {
  dedicated_target ios || return 1
  claim || return 1
  case "$kind" in
    iphone) name='Agentic iPhone 18 Pro iOS 27.3' ;;
    ipad) name='Agentic iPad A16 iOS 27.3' ;;
    iphone-duo) name='Agentic iPhone Duo iOS 27.3' ;;
  esac
  type=$(target_definition "$kind") || return 1
  runtime='com.apple.CoreSimulator.SimRuntime.iOS-27-3'
  record="$state/$kind.ios-27-3.udid"
}
sim_inventory() {
  limited 10 xcrun simctl list devices --json > "$work/simulators.json"
}
sim_check() {
  dedicated_target ios && claim && uuid_file "$record" || return 1
  udid=$(cat "$record")
  sim_inventory || return 1
  jq -e --arg n "$name" --arg u "$udid" --arg t "$type" --arg r "$runtime" '
    [.devices | to_entries[] | .key as $actual_runtime | .value[] |
      select(.name == $n or .udid == $u) | . + {runtime: $actual_runtime}] |
    length == 1 and (.[0] | .name == $n and .udid == $u and
      .deviceTypeIdentifier == $t and .runtime == $r and .isAvailable == true)
  ' "$work/simulators.json" >/dev/null
}
sim_capture() {
  sim_check || return 1
  shot="$work/$kind-$SECONDS.png"
  test ! -e "$shot" || return 1
  local panel=''
  # the Duo boots closed, so capture its outer panel by name
  if test "$kind" = iphone-duo; then panel=--display=primary; fi
  limited 30 xcrun simctl io "$udid" screenshot ${panel:+"$panel"} "$shot" || return 1
  limited 5 sips -g pixelWidth -g pixelHeight "$shot"
}
```

Select and provision the target:

```bash
sim_select || exit 1
claim
sim_inventory
matches=$(jq --arg n "$name" '[.devices[][] | select(.name == $n)] | length' "$work/simulators.json")
if test ! -e "$record" && test ! -L "$record" && test "$matches" = 0; then
  (set -C; xcrun simctl create "$name" "$type" "$runtime" > "$work/$kind.new.udid")
  uuid_file "$work/$kind.new.udid"
  # save a separate record without clobbering existing evidence
  (set -C; cat "$work/$kind.new.udid" > "$record")
fi
sim_check
jq --arg u "$udid" '.devices[][] | select(.udid == $u) | {state, name}' "$work/simulators.json"
```

A record without its device, a device without its record, a duplicate name or a
profile mismatch stops here. Keep both sides unchanged and ask for ownership
reconciliation. Do not recreate, rename, overwrite or adopt automatically. When
nothing has changed, [release the guard](#stop-and-release-the-guard) as you ask.

Choose and retain `apple_boot=native` or `apple_boot=cli` before mutation.
The native path is the default: **boot, export originals/listapps, then open**.
Use the cold CLI path only with all of these established before choosing it:

- Original preferences can be captured without a runner and restored/verified
  after automatic shutdown.
- This version's app-less open starts no runner; after proving its identity,
  `simctl listapps` can capture the baseline before any helper/app use.
- No planned app/helper removal or restoration needs a running device after close.
  Preserve pre-existing helpers. If a newly installed helper would require a
  running device for removal, choose native preboot instead. The same applies
  to a new app build whose authorized cleanup needs the device running.

```bash
apple_boot=native
case "$apple_boot" in native|cli) ;; *) exit 1 ;; esac
(set -C; printf '%s\n' "$apple_boot" > "$work/apple.boot-path")
```

For `cli`, skip the native boot/export blocks below, retain verified offline
preference originals and continue to the pinned app-less open. Before first
runner use, stop if its proven pre-helper inventory invalidates the chosen
cleanup route; close the app-less session and verify shutdown. Never proceed
hoping to repair settings or uninstall a helper after automatic shutdown.
For `native`, keep the simulator running through post-close restoration.

Require `Shutdown` before boot; an already booted device is busy even if you
hold the cooperative claim. A busy target changes nothing, so
[release the guard](#stop-and-release-the-guard) as you report it. Record the
intention before boot, then record success:

```bash
test "$apple_boot" = native || exit 1
sim_check
jq -e --arg u "$udid" '[.devices[][] | select(.udid == $u)][0].state == "Shutdown"' "$work/simulators.json" >/dev/null
printf '%s\n' "$udid" > "$work/$kind.starting"
deadline=$((SECONDS + 180))
limited 180 xcrun simctl boot "$udid"
printf '%s\n' "$udid" > "$work/$kind.started"
limited 180 xcrun simctl bootstatus "$udid" -b
unset deadline
deadline=$((SECONDS + 60))
if test "$kind" = iphone-duo; then deadline=$((SECONDS + 120)); fi
sim_capture
```

Open `$shot` with your image viewer. If it shows a boot logo, placeholder icons
or a black frame, run `pause 5; sim_capture` and inspect the fresh capture. All
identity checks, captures and pauses share the screen deadline: 60 seconds, or
120 for `iphone-duo`, whose outer panel can stay dark for a while after a cold
boot. After the expected screen renders, require `(( SECONDS < deadline ))`,
then run `unset deadline`. On timeout, keep the records and
[recover](#recover-and-clean-up). `simctl` treats `-` as a literal filename here;
use a file.

After native boot, before any CLI app/runner/helper use, capture complete guest
keyboard, accessibility and global domains and the installed app inventory:

```bash
test "$apple_boot" = native || exit 1
for domain in com.apple.keyboard.preferences com.apple.Accessibility NSGlobalDomain; do
  sim_check
  (set -C; limited 10 xcrun simctl spawn "$udid" defaults export "$domain" - \
    > "$work/$domain.before.plist")
done
sim_check
(set -C; limited 15 xcrun simctl listapps "$udid" > "$work/apps.before.plist")
```

If export fails, inspect the verified simulator's backing preferences under
`~/Library/Developer/CoreSimulator/Devices/<verified-UDID>/data/Library/Preferences/`
to establish original absence; a failed command alone proves none. Record
presence, types, values and exact restoration commands in `$work/settings.before`.
Compare complete keyboard/accessibility exports later, not just three keys;
use relevant saved keyboard/language/locale keys from the global export. Keys
observed to change include:

- Keyboard tips: `DidShowContinuousPathIntroduction`, `MultilingualKeyboardTip`
  and `UIKeyboardDidShowInternationalInfoIntroduction`.
- Keyboard selection: `KeyboardLastUsed`, `KeyboardLastUsedForLanguage`,
  `KeyboardsCurrentAndNext` and `KeyboardInputModeUpdateDate`.
- Keyboard features: `DictationLanguagesEnabled` and
  `IsMixmojiSuggestionsEnabled`.
- Accessibility: `ApplicationAccessibilityEnabled`, `AccessibilityEnabled`,
  `AutomationEnabled` and `LocalizedStringLookupInfoEnabled`.

Recheck the installed contract on updates.

## Create or reuse the Android device

Use the standard AVD (Android Virtual Device) home and local default adb server.
`android_environment` rejects location and server overrides, including any set
`ANDROID_EMULATOR_HOME`, `ANDROID_SDK_HOME`, `ANDROID_PREFS_ROOT`, `TEST_TMPDIR`,
`ADB_SERVER_SOCKET`, `ANDROID_ADB_SERVER_ADDRESS` or `ANDROID_ADB_SERVER_PORT`.
If set, `ANDROID_SDK_ROOT` must equal `ANDROID_HOME`. Reconcile overrides before
any Android operation.
This block defines helpers only:

```bash
android_select() {
  dedicated_target android || return 1
  claim || return 1
  profile=$(target_definition "$kind") || return 1
  case "$kind" in
    android) avd='Agent_Pixel_10_Pro_API_37'; display='Agentic Pixel 10 Pro API 37'; port=5580 ;;
    android-fold) avd='Agent_Pixel_10_Pro_Fold_API_37'; display='Agentic Pixel 10 Pro Fold API 37'; port=5582 ;;
  esac
  image='system-images;android-37.0;google_apis;arm64-v8a'
  avdroot="$HOME/.android/avd"
  avddir="$avdroot/$avd.avd"
  ini="$avdroot/$avd.ini"
  marker="$avddir/.agent-mobile-instance"
  serial="emulator-$port"
}
ports_free() {
  local rc=0
  android_environment || return 1
  limited 5 lsof -nP -iTCP:"$port" -iTCP:"$((port + 1))" > "$work/ports.current" 2> "$work/ports.err" || rc=$?
  test "$rc" = 0 || test "$rc" = 1 || return "$rc"
  test ! -s "$work/ports.err" && test ! -s "$work/ports.current"
}
processes_free() {
  local rc=0
  android_environment || return 1
  limited 5 ps -axo pid=,command= 2> "$work/processes.err" |
    awk -v a="$avd" '
      NF < 2 || $1 !~ /^[0-9]+$/ {exit 2}
      $2 ~ /(^|\/)(emulator|qemu-system-[[:alnum:]_-]+)$/ {
        for (i=3; i<=NF; i++)
          if (($i == "-avd" && $(i+1) == a) || $i == "@" a) {print; break}
      }
      END {if (!NR) exit 2}
    ' > "$work/processes.current" || rc=$?
  test "$rc" = 0 || return "$rc"
  test ! -s "$work/processes.err" && test ! -s "$work/processes.current"
}
key() { awk -F= -v k="$2" '$1 == k {sub(/^[^=]*=/, ""); print}' "$1"; }
android_check() {
  dedicated_target android || return 1
  android_environment || return 1
  claim && uuid_file "$state/$kind.instance" && uuid_file "$marker" || return 1
  cmp -s "$state/$kind.instance" "$marker" || return 1
  private_file "$state/$kind.avd" &&
    test "$(wc -l < "$state/$kind.avd" | tr -d ' ')" = 1 &&
    test "$(cat "$state/$kind.avd")" = "$avd" || return 1
  test -d "$avddir" && test ! -L "$avddir" &&
    test -f "$ini" && test ! -L "$ini" &&
    test -f "$avddir/config.ini" && test ! -L "$avddir/config.ini" || return 1
  test "$(key "$ini" path)" = "$avddir" &&
    test "$(key "$avddir/config.ini" hw.device.name)" = "$profile" &&
    test "$(key "$avddir/config.ini" hw.device.manufacturer)" = Google &&
    test "$(key "$avddir/config.ini" target)" = android-37.0 &&
    test "$(key "$avddir/config.ini" abi.type)" = arm64-v8a &&
    test "$(key "$avddir/config.ini" tag.id)" = google_apis &&
    test "$(key "$avddir/config.ini" image.sysdir.1)" = 'system-images/android-37.0/google_apis/arm64-v8a/' || return 1
  limited 10 "$emulator" -list-avds > "$work/avds" || return 1
  test "$(grep -Fxc "$avd" "$work/avds")" = 1
}
android_live() {
  android_check || return 1
  kill -0 "$emulator_pid" 2>/dev/null || return 1
  local command current_start
  current_start=$(limited 5 ps -p "$emulator_pid" -o lstart=) || return "$?"
  test -n "$current_start" && test "$current_start" = "$emulator_start" || return 1
  limited 5 ps -p "$emulator_pid" -o command= > "$work/emulator.command" || return "$?"
  command=" $(cat "$work/emulator.command") "
  case "$command" in " $ANDROID_HOME/emulator/"*) ;; *) return 1 ;; esac
  case "$command" in *" -avd $avd "*) ;; *) return 1 ;; esac
  case "$command" in *" -port $port "*) ;; *) return 1 ;; esac
  adb_server_check || return 1
  limited 5 "$adb" -s "$serial" emu avd name > "$work/live.avd" || return 1
  printf '%s\nOK\n' "$avd" > "$work/expected.avd" || return 1
  tr -d '\r' < "$work/live.avd" > "$work/live.clean" || return 1
  cmp -s "$work/expected.avd" "$work/live.clean"
}
android_adb() {
  local seconds=$1
  shift
  android_live || return 1
  adb_server_check || return 1
  limited "$seconds" "$adb" -s "$serial" "$@"
}
android_capture() {
  android_live || return 1
  shot="$work/android-$SECONDS.png"
  test ! -e "$shot" || return 1
  local panel=''
  # the Fold has two panels, so name the inner one, which is lit when it boots
  if test "$kind" = android-fold; then
    android_adb 10 shell dumpsys SurfaceFlinger --display-id > "$work/displays" || return 1
    panel=$(tr -d '\r' < "$work/displays" | sed -n 's/^Display \([0-9][0-9]*\) (HWC display 0):.*/\1/p')
    test -n "$panel" || return 1
  fi
  android_adb 30 exec-out screencap -p ${panel:+-d "$panel"} > "$shot" || return 1
  # screencap can write a warning before the image and still succeed
  test "$(head -c 8 "$shot" | xxd -p)" = 89504e470d0a1a0a || return 1
  limited 5 sips -g pixelWidth -g pixelHeight "$shot"
}
# the name people see in device lists; identity checks never read it
android_display_name() {
  local file="$avddir/config.ini" count value
  android_check && processes_free && ports_free || return 1
  count=$(grep -Ec '^[[:space:]]*avd\.ini\.displayname[[:space:]]*=' "$file") || test "$count" = 0 || return 1
  case "$count" in
    0)
      test -z "$(tail -c 1 "$file")" || printf '\n' >> "$file" || return 1
      printf 'avd.ini.displayname=%s\n' "$display" >> "$file" || return 1
      ;;
    1)
      value=$(sed -n 's/^[[:space:]]*avd\.ini\.displayname[[:space:]]*=[[:space:]]*//p' "$file" | tr -d '\r')
      test "$value" = "$display" || echo 'Report: the AVD has another display name; left unchanged'
      ;;
    *) echo 'Report: the AVD repeats the display name key; left unchanged' ;;
  esac
}
```

Each Android target has a fixed console port. Check it and the next port before
creating a missing AVD and again before boot; never kill a holder to free them:

```bash
android_select || exit 1
claim
android_environment
limited 10 "$emulator" -list-avds > "$work/avds"
avd_match=0
grep -Fxq "$avd" "$work/avds" || avd_match=$?
case "$avd_match" in 0|1) ;; *) exit "$avd_match" ;; esac
if test ! -e "$state/$kind.avd" && test ! -L "$state/$kind.avd" &&
   test ! -e "$state/$kind.instance" && test ! -L "$state/$kind.instance" &&
   test ! -e "$ini" && test ! -L "$ini" &&
   test ! -e "$avddir" && test ! -L "$avddir" &&
   test "$avd_match" = 1; then
  processes_free
  ports_free
  printf 'no\n' | "$avdmanager" create avd --name "$avd" --package "$image" --device "$profile"
  uuidgen > "$work/new.instance"
  uuid_file "$work/new.instance"
  (set -C; cat "$work/new.instance" > "$marker")
  (set -C; cat "$work/new.instance" > "$state/$kind.instance")
  printf '%s\n' "$avd" > "$work/new.avd"
  (set -C; cat "$work/new.avd" > "$state/$kind.avd")
fi
android_check
```

A missing, empty, malformed, symlinked or different marker blocks every operation,
including boot and installation. Older unmarked devices require explicit human
ownership reconciliation. Never repair a mismatch by copying a marker or updating
records. A copied/restored directory can retain the UUID and pass the comparison;
the marker cannot establish provenance. **If you learn of any copy or restore,
stop until ownership is reconciled**, even when all checks pass.

Before boot, inspect the current process/device inventories and AVD lock
holders. Stop if this target is busy, and
[release the guard](#stop-and-release-the-guard) if nothing has changed; recheck
both ports. While the emulator is still stopped, this block also sets the AVD's
display name when it has none. A different or repeated value stays as it is:
report it and continue.

```bash
android_check
processes_free
adb_server_check
limited 10 "$adb" devices -l > "$work/android.current.txt"
# inspect current process/device inventories for competing use
find "$avddir" -name '*.lock' -print
# empty lock files can persist; check their holders
holders_rc=0
limited 5 lsof +D "$avddir" > "$work/avd.holders" 2> "$work/holders.err" || holders_rc=$?
case "$holders_rc" in 0|1) ;; *) exit "$holders_rc" ;; esac
test ! -s "$work/holders.err"
test ! -s "$work/avd.holders"
ports_free
# continue only with no AVD process, held lock or selected serial
android_display_name
printf '%s\n' "$port" > "$work/android.port"
printf '%s\n' "$serial" > "$work/android.starting"
deadline=$((SECONDS + 180))
"$emulator" -avd "$avd" -port "$port" -no-window -no-audio -no-snapshot \
  > "$work/emulator.log" 2>&1 &
emulator_pid=$!
printf '%s\n' "$emulator_pid" > "$work/android.pid"
emulator_start=$(limited 5 ps -p "$emulator_pid" -o lstart=)
test -n "$emulator_start"
printf '%s\n' "$emulator_start" > "$work/android.start-time"
```

Check process identity before **every** targeted adb operation, including shutdown. Inspect
`limited 5 ps -p "$emulator_pid" -o command=` for the SDK emulator/qemu executable, the
exact `-avd` name and `-port`. Stop if it exited or the PID/port was reused.
Only then ask that serial for its AVD name; require exactly the name plus `OK`:

```bash
# keep the startup deadline set immediately before launching the emulator
ready=false
while (( SECONDS < deadline )); do
  android_check
  kill -0 "$emulator_pid"
  if android_adb 5 shell getprop sys.boot_completed > "$work/boot"; then
    if test "$(tr -d '\r\n' < "$work/boot")" = 1; then ready=true; break; fi
  fi
  pause 2 || break
done
"$ready"
unset deadline
deadline=$((SECONDS + 60))
android_capture
```

Startup calls and polling pauses share the 180-second deadline. Open `$shot`;
if the expected screen has not rendered, run `pause 5; android_capture` and
inspect each fresh capture. These retries share the 60-second screen deadline;
require `(( SECONDS < deadline ))` before `unset deadline`. A timeout keeps the
claim and records for recovery.

Before any Android CLI app or helper use, save the package baseline once.
The identity checks refresh working files, so leave overwriting enabled for
`android_adb`. With `pipefail`, a failed query or a write error from `cat`
stops capture. After both commands succeed, `link` creates the final name
without replacing any existing entry.

```bash
baseline="$work/packages.before.txt"
test ! -e "$baseline" && test ! -L "$baseline" || exit 1
pending=$(mktemp "$work/packages.XXXXXXXX") || exit "$?"
android_adb 10 shell pm list packages -3 | cat > "$pending" || exit "$?"
packages_sha=$(shasum -a 256 < "$pending" | awk '{print $1}') || exit "$?"
link "$pending" "$baseline" || exit "$?"
unlink "$pending" || exit "$?"
printf 'Package baseline SHA-256: %s\n' "$packages_sha"
```

Retain the printed digest privately with the original claim token before
continuing. A successful query can return an empty list. On failure, stop
before helper use and keep the guard and files for recovery. Never use a
temporary file as the baseline.

Before changing language/keyboard settings, save original presence and values,
including Android default/enabled IMEs, language/locale and helper/accessibility
settings before first helper use. At that pre-helper stage, save each Android
query through `android_adb 10 shell`:

- `getprop persist.sys.locale` and `getprop ro.product.locale`.
- `settings get secure default_input_method` and
  `settings get secure enabled_input_methods`.
- `settings get secure show_ime_with_hard_keyboard`.

Reuse the pre-helper `$work/packages.before.txt`; do not overwrite that baseline.
Also retain the keyboard UI's original language/layout list.

## Devices outside the five

Use such a device only as [the selection table](#which-target-to-use) allows. The
app repository's own procedure does the device work; this guide supplies the
guard and these rules. The dedicated names, records, markers, `sim_*` and
`android_*` helpers do not apply.

1. Before acquiring, resolve the device the way the repository's tool would, for
   example name plus OS, with the latest OS when none is given. Resolve it to one
   identifier (a simulator UDID or an AVD name) and one platform, and use that
   identifier from then on. Ask the human only if several devices still match or
   none does.
2. Set `kind=other` and `platform`, run discovery, then acquire or wait like any
   other run. On Android, discovery checks the SDK variables and `adb` only.
3. After acquiring, check that the device is idle, inside `if` so that the answer
   does not end the shell:
   `if other_idle; then echo idle; else echo 'running or unconfirmed'; fi`.
   Anything but `idle` can mean use outside the guard: run `release_after_stop`,
   read the saved query to tell a running device from a failed query, and ask the
   human. A yes to using a running device covers this one use: acquire again and
   check again, because the device may have stopped meanwhile. If the new query
   shows it running, record the prior state `booted` and never shut the device
   down. If it is idle now, go on as for any idle device, with the prior state
   `shutdown`. A failed query proves neither: run `release_after_stop` and ask.
4. Run `other_record` immediately before the command that boots the device. Run
   `other_booted` once the boot is confirmed, including when the repository's own
   tool booted it. For an emulator, run `other_emulator` as soon as its process
   ID and console port exist.
5. At the end, or at a stop after `other_record`, run `other_shutdown`. When it
   succeeds, run `release_after_stop`. When it fails, a boot may have happened
   that the record cannot prove: keep the guard and stop for the human. With no
   record and no boot command run, nothing changed: run `release_after_stop`.

The guard, waiting, release and recovery rules apply, and so does the rule on
restoring settings. When the run uses agent-device, the host-claim and daemon
checks apply too; when it uses adb, so does `adb_server_check`. Without the
human's explicit request, never create, rename, erase or delete such a device or
change its device-wide settings, and never use a command that acts on all
devices, such as `simctl erase all` or `simctl shutdown all`. This guide adds no
agent-device session, screenshot or input procedure for these devices.

This block defines helpers only. Set `identifier` to the resolved value and
retain it privately. An emulator also needs `processes_free` from the helper
block under
[Create or reuse the Android device](#create-or-reuse-the-android-device):

```bash
# succeeds only when the named device is confirmed not running
other_idle() {
  claim && test "$kind" = other && test -n "$identifier" || return 1
  if test "$platform" = ios; then
    limited 10 xcrun simctl list devices --json > "$work/other.devices.json" || return 1
    jq -e --arg u "$identifier" '[.devices[][] | select(.udid == $u)] |
      length == 1 and .[0].state == "Shutdown"' "$work/other.devices.json" >/dev/null
  else
    avd=$identifier
    processes_free
  fi
}
# $1 is the prior state: shutdown (this run boots it) or booted
other_record() {
  claim && test "$kind" = other && test -n "$identifier" || return 1
  case "$1" in shutdown|booted) ;; *) return 1 ;; esac
  (set -C; jq -n --arg i "$identifier" --arg p "$platform" --arg s "$1" \
    '{identifier:$i,platform:$p,prior:$s}' > "$work/other.json")
}
other_booted() {
  claim && private_file "$work/other.json" || return 1
  (set -C; printf '%s\n' "$identifier" > "$work/other.booted")
}
# $1 is the emulator process ID, $2 its console port
other_emulator() {
  local start
  claim && private_file "$work/other.json" || return 1
  case "$1" in ''|0*|*[!0-9]*) return 1 ;; esac
  case "$2" in ''|0*|*[!0-9]*) return 1 ;; esac
  start=$(limited 5 ps -p "$1" -o lstart=) && test -n "$start" || return 1
  (set -C; jq -n --arg pid "$1" --arg start "$start" --arg port "$2" --arg serial "emulator-$2" \
    '{pid:$pid,start:$start,port:$port,serial:$serial}' > "$work/other.emulator.json")
}
# shuts down only what the record shows this run booted, and confirms it
other_shutdown() {
  local prior pid start serial command end
  claim && test "$kind" = other && private_file "$work/other.json" || return 1
  prior=$(jq -er --arg i "$identifier" --arg p "$platform" \
    'select(.identifier == $i and .platform == $p) | .prior' "$work/other.json") || return 1
  case "$prior" in booted) return 0 ;; shutdown) ;; *) return 1 ;; esac
  private_file "$work/other.booted" && test "$(cat "$work/other.booted")" = "$identifier" || return 1
  if test "$platform" = ios; then
    other_idle && return 0
    jq -e --arg u "$identifier" '[.devices[][] | select(.udid == $u)] |
      length == 1 and (.[0].state == "Booted" or .[0].state == "Booting")' \
      "$work/other.devices.json" >/dev/null || return 1
    limited 30 xcrun simctl shutdown "$identifier" || return 1
    other_idle
    return
  fi
  private_file "$work/other.emulator.json" || return 1
  pid=$(jq -er .pid "$work/other.emulator.json") || return 1
  start=$(jq -er .start "$work/other.emulator.json") || return 1
  serial=$(jq -er .serial "$work/other.emulator.json") || return 1
  case "$pid" in ''|0*|*[!0-9]*) return 1 ;; esac
  case "$serial" in emulator-*) ;; *) return 1 ;; esac
  if kill -0 "$pid" 2>/dev/null; then
    test "$(limited 5 ps -p "$pid" -o lstart=)" = "$start" || return 1
    command=" $(limited 5 ps -p "$pid" -o command=) "
    case "$command" in *" -avd $identifier "*|*" @$identifier "*) ;; *) return 1 ;; esac
    adb_server_check || return 1
    test "$(limited 5 "$adb" -s "$serial" emu avd name | tr -d '\r')" = "$(printf '%s\nOK' "$identifier")" || return 1
    limited 10 "$adb" -s "$serial" emu kill || return 1
    end=$((SECONDS + 30))
    while kill -0 "$pid" 2>/dev/null && (( SECONDS < end )); do sleep 1; done
    ! kill -0 "$pid" 2>/dev/null || return 1
  fi
  adb_server_check || return 1
  limited 10 "$adb" devices -l > "$work/other.android.txt" || return 1
  awk -v s="$serial" '$1 == s {found=1} END {exit found ? 1 : 0}' "$work/other.android.txt" || return 1
  other_idle
}
```

To recover in a fresh shell, follow
[fresh-shell recovery](#recover-after-an-interruption) with `kind=other` and the
retained `platform`; it has a branch for these devices. The record in the work
directory is the only evidence of what this run booted.

## Claim, launch and operate with the CLI

Use supplied builds and identifiers from the app's own instructions. Rerun
`sim_check` or `android_live` before operations. Never select `booted`, a
first-device default, a name alone for Android, `adb -d` or `adb -e`.

Use the guarded open block below only after pinning and claim inspection.
On the cold iOS route, let that app-less open perform the boot; a separate native
boot would lose CLI boot ownership. The native-preboot route opens the already
running target. Android retains the verified fixed-port boot and exact serial.

Build the final config with jq **after** verified selection, preserving JSON
quoting and pinning the device even before its session exists. First retain
`config_phase=promoting` independently outside the guard; no CLI call or automatic
recovery is permitted until promotion and its new digests are retained complete:

```bash
config_phase=promoting
if test "$platform" = android; then
  android_live
  adb_server_check
  jq -n --arg state "$cli_state" --arg session "$session" --arg serial "$serial" \
    '{stateDir:$state,session:$session,sessionLock:"reject",target:"mobile",
      devicePin:{platform:"android",serial:$serial},androidDeviceAllowlist:$serial,testIme:false}' \
    > "$work/config.selected.json"
else
  sim_check
  jq -n --arg state "$cli_state" --arg session "$session" --arg udid "$udid" \
    '{stateDir:$state,session:$session,sessionLock:"reject",target:"mobile",
      devicePin:{platform:"ios",udid:$udid}}' > "$work/config.selected.json"
fi
mv "$work/config.selected.json" "$config"
config_sha=$(shasum -a 256 "$config" | awk '{print $1}')
status_sha=$(shasum -a 256 "$status_config" | awk '{print $1}')
config_phase=selected
```

Retain the new digests and completed `selected` phase independently before
continuing. Interruption during generation, move or retention is unresolved:
keep all evidence and stop; matching some current files never authorizes adoption.

```bash
config_identity || exit 1
claims_snapshot
(set -C; cat "$work/claims.current.json" > "$work/claims.pre-open.json")
(set -C; cat "$work/claims.stale.json" > "$work/claims.pre-open-stale.json")
```

Inspect both preserved pre-open files now. Stop on a live/stale/uncertain target
owner, unrelated reclaimable owner, pending recovery or a daemon/build mismatch.
Do not execute the next block until this inspection passes; a successful status
command alone grants nothing. Keep these files unchanged for failure recovery.

```bash
if test "$platform" = android; then
  android_live
  ad 750 open --platform android --serial "$serial" --no-test-ime --timeout 600000 --json > "$work/open.json"
else
  sim_check
  if test "$apple_boot" = cli; then
    jq -e --arg u "$udid" '[.devices[][] | select(.udid == $u)][0].state == "Shutdown"' "$work/simulators.json" >/dev/null
    printf '%s\n' "$udid" > "$work/$kind.starting"
  fi
  ad 750 open --platform ios --udid "$udid" --timeout 600000 --json > "$work/open.json"
fi
ad 30 session list --json > "$work/session.json"
claims_snapshot
```

Require the selected device ID, platform, model/OS, workspace, named session and
live host claim to match the private record. A CLI success alone is insufficient.
For an emulator, the CLI shows the AVD name with spaces, not the display name.
On `DEVICE_IN_USE`, uncertain ownership, recovery warnings or ambiguity stop;
retain evidence, never borrow the holder's session name. Keep the guard through all CLI calls, teardown and native restoration;
`ad` deliberately refuses to run after its release.

For cold iOS only, **after** the preceding identity/session/claim inspection
passes and **before** first runner/app use, capture the pre-helper inventory:

```bash
if test "$platform" = ios && test "$apple_boot" = cli; then
  sim_check || exit 1
  printf '%s\n' "$udid" > "$work/$kind.started"
  (set -C; limited 15 xcrun simctl listapps "$udid" > "$work/apps.before.plist")
fi
```

If the baseline is unavailable or shows that cleanup needs a running device,
stop before helper use and require the native route for a new run. An existing
runner helper stays installed; a missing helper must not be introduced on a
cold path whose automatic shutdown would prevent verified removal.

For an already installed app, skip the installation/evidence blocks and open
its verified identifier directly; no build-removal authority follows. For a
supplied build, define its verified identifier **before choosing exactly one
installation method**. Keep app policy, credentials and disposable-data
permission with the app repository. Save the original identifier independently
for normal and fresh-shell cleanup; never inherit another shell's `package`.

```bash
app='/absolute/path/to/supplied/build'
bundle='com.example.test'
(set -C; printf '%s\n' "$bundle" > "$work/app.bundle")
```

Before installation, verify the build's identifier and whether it was already
installed; retain that evidence. Create `$work/app.was-absent` containing the
bundle only when its absence is proven. If app guidance authorizes removal of
this run's disposable build/data, record the grant source privately and write
only the bundle to `$work/app.cleanup-approved`; otherwise keep/report the build.
Choose one method:

```bash
install_method=cli
case "$install_method" in
  cli) ad 180 install "$app" || exit 1 ;;
  android-test-only)
    test "$platform" = android || exit 1
    android_adb 30 install -t "$app" || exit 1
    ;;
  *) exit 1 ;;
esac
(set -C; printf '%s\n' "$bundle" > "$work/app.installed")
if test "$platform" = android; then
  ad 750 open "$bundle" --no-test-ime --timeout 600000
else
  ad 750 open "$bundle" --timeout 600000
fi
ad 60 snapshot -i --depth 4 --timeout 30000
# replace @e1 with a ref from that snapshot, never a remembered ref.
ad 60 press @e1
ad 60 snapshot -i --depth 4 --timeout 30000
ad 60 screenshot "$work/current.png"
sips -g pixelWidth -g pixelHeight "$work/current.png"
limited 10 "$agent_cli" --config "$config" help logs
```

Use `--no-test-ime` on every Android `open`, `test` or `replay`. An external
build/install still needs both the CLI claim and guard plus the exact target.
`android_adb` always uses verified absolute `$adb`, `limited`, `android_live` and
`adb_server_check`; use it for **every** device-scoped native query, install,
log, reverse mapping, removal and shutdown. Its internal `android_live` identity
probe necessarily calls the same absolute adb after server preflight. Host-wide
version/inventory checks use that adb and server preflight without a device.

Before CLI Android work, check its own resolver too: [v0.22.7 SDK setup](https://github.com/callstack/agent-device/blob/4c550c60ce7b0e85246c2bfa13a1cd566022ac19/packages/platform-android/src/sdk.ts)
prepends detected SDK tool directories to the daemon's PATH. Confirm the
installed contract and this fresh daemon's SDK environment resolve the same
`$ANDROID_HOME/platform-tools/adb`; another root, cached daemon environment or
uncertain executable blocks use. A compatible parent-shell adb does not prove
which binary the CLI uses. The wrapper supplies the verified SDK root and puts
its platform-tools first on PATH; still compare the installed resolver and
daemon environment. Do not replace a daemon/server to correct a mismatch.

Read the actual local PNG; dimensions do not prove readability. Refresh refs
after navigation, dialogs, scrolling or input. Use scoped compact snapshots and
bounded `wait` for a visible condition. Use current help for focused `logs read`
limits and save raw diagnostics locally. For missing CLI diagnostics use the
verified UDID's bounded `simctl ... log stream`, or
`android_adb 15 logcat --pid=<verified-app-pid>`, never broad log clearing. Project guidance owns
Metro and app listeners; inspect ownership before starting them.

For a local dev server, first inspect `android_adb 10 reverse --list`. If a
mapping already occupies the needed device port, stop. Otherwise create only
that mapping with
`android_adb 10 reverse --no-rebind tcp:<device-port> tcp:<host-port>`. Save both
endpoints in `$work/reverse.owned`, for example
`tcp:8081 tcp:8081`, only after creation succeeds. Before cleanup, recheck
`android_live` and save a fresh `android_adb 10 reverse --list` and compare
both endpoint columns with the saved pair. Require exactly one mapping with the
same device **and** host endpoint before running
`android_adb 10 reverse --remove tcp:<device-port>`. A missing, different or
ambiguous mapping stops cleanup;
leave it intact until ownership is reconciled.
Do not use `reverse --remove-all`, `forward --remove-all`, `disconnect` without
a target, `kill-server`, broad log clearing or commands affecting all devices.

## Fold and unfold

Only `iphone-duo` and `android-fold` change pose. Their baseline is `closed` for
`iphone-duo` and `open` for `android-fold`. A run that leaves the baseline
returns to it before it closes the session. Before the first fold, record that in
the settings file, so that recovery in a fresh shell knows to restore it:

```bash
case "$kind" in
  iphone-duo) baseline_pose=closed ;;
  android-fold) baseline_pose=open ;;
  *) exit 1 ;;
esac
printf 'pose: restore with ad fold %s before close\n' "$baseline_pose" >> "$work/settings.before"
```

Then fold through the wrapper. The first fold on a host builds a helper, so give
it a longer budget:

```bash
ad 300 fold open  # closed, half-open or open
ad 60 snapshot -i --depth 4 --timeout 30000
ad 60 screenshot "$work/pose-$SECONDS.png"
```

- Take a new snapshot after every fold, even a failed one. Refs and coordinates
  from before it are stale. A snapshot taken at once can be empty; take another.
- Capture with `ad ... screenshot` after any fold, which picks the lit panel.
  `sim_capture` and `android_capture` are for the boot screen: they name the
  baseline panel, which is black in another pose.
- `fold` reports a pose only after the device confirms it. Before close, run
  `ad 300 fold "$baseline_pose"`. An unconfirmed return is an unrestored
  setting, so stop as for any other.
- In recovery, `$work/settings.before` shows that the pose changed. Restore the
  baseline while the session is still open. If it is already closed, a confirmed
  shutdown is enough: both devices cold-boot in their baseline, even after a
  shutdown in another pose.

## Test ordinary Japanese input

Use the original settings and package baselines captured before helper use.
Keep system language unchanged if adding a keyboard suffices. In the Settings
search field on the three iOS 27.3 simulators, Japanese – Romaji (`日本語ローマ字`)
was already available: long-press the globe with `ad 60 longpress <x> <y>` and
choose it from the current UI. On the iPad, clearing that field also hides the
keyboard, so focus the field again before you restore the layout.

On the API 37 Google APIs image, open Gboard Settings → Languages → Add keyboard
→ Japanese (`日本語`), then select it with the globe. Choose the QWERTY layout
and clear the preselected 12-key one: swipe the layout row to reach it. The CLI's
`type` is refused in Gboard's own language search, so press its keys. Save the
original layout list; do not add Japanese again if already present.

Use `ad 60 snapshot --json` (without `-i`) to inspect keyboard key rectangles. Derive
current viewport coordinates from that snapshot (no scale conversion from a
resized image). Gboard can report duplicate labels: use clickable rectangles
and verify their positions in the full screenshot. For a small batch, save this
run's observed key centers as
`$work/key-centers.json`, for example the shape
`{"n":{"x":0,"y":0},"i":{"x":0,"y":0},"h":{"x":0,"y":0},"o":{"x":0,"y":0}}`;
replace every zero with the observed center and confirm all points lie inside
the current viewport before running:

```bash
jq -e '[.n,.i,.h,.o] | all(.[]; (.x|type) == "number" and
  (.y|type) == "number" and .x > 0 and .y > 0)' "$work/key-centers.json" >/dev/null
jq '["n","i","h","o","n","n"] as $keys |
  . as $centers | [$keys[] | {command:"press",input:$centers[.]}]' \
  "$work/key-centers.json" > "$work/japanese-steps.json"
ad 120 batch --steps-file "$work/japanese-steps.json" --on-error stop --json
ad 60 snapshot -i --json > "$work/composing.json"
```

On batch failure, inspect partial/dispatched steps and the current screen before
retrying; earlier key presses may have happened. Inspect the **underlined `にほん`** composition and visible candidates. Select
`日本` from a fresh snapshot/keyboard screenshot, then take another snapshot and
read the focused field's committed text plus a local screenshot. Keep composition,
candidate selection and committed text as three separate observations. Do not
require blur in a search field that clears on losing focus. Restore the recorded
original selection (English in this verification) and remove only a layout this
run added; then verify the full originals.

`fill`, `type`, clipboard/paste, raw adb text and a test IME can insert finished
text without exercising Japanese conversion; they cannot establish this result.
Do not install a new keyboard. If ordinary controls fail, collect focused local
evidence, diagnose whether keyboard UI, candidate selection or commit failed,
compare the available alternatives and ask the owner to choose before adopting
any workaround or treating input verification as complete. Restore the original
keyboard/language and synthetic field in-session, then check persistence after
teardown as below.

## Recover and clean up

After a timeout, failed creation, `set -e` exit or interruption, start with
[fresh-shell recovery](#recover-after-an-interruption). For an uninterrupted
session, continue below.

### Close an active session

Restore in-session changes before close, including the baseline pose, then use
plain `ad 180 close --json` and
save its result. Never use forced shutdown to bypass ownership. For a CLI-owned
start require `data.shutdown.success`; for a native preboot, absence of shutdown
is expected and the native guard still owes shutdown. Read warnings and require
session disappearance and host claim release independently. A warm iOS runner
can survive close: confirm the final runner has exited, stopping **only this
run's verified daemon** with explicit config and
`daemon stop --state-dir "$cli_state" --clean` if needed. Record its PID/start
time before stopping and verify exit afterwards.
Never stop a shared daemon or use a broad process kill.

### Verify restoration and shutdown

For a running device, follow the [mapping and build cleanup](#mapping-and-build-cleanup)
route before the first native shutdown. After each shutdown, resume the
applicable verification step here.

Complete restoration and shutdown in order:

1. Recheck exclusive ownership after the last runner exits. Compare complete
   keyboard/accessibility exports and relevant global keys with originals.
   Restore only attributable changes, preserving types and absence. For a boolean
   use `sim_check` then bounded `xcrun simctl spawn "$udid" defaults write
   <domain> <key> -bool <original-value>`. For original absence, skip an already
   absent key. Delete only when the original was absent and the key is currently
   present in a fresh export from the running simulator: run `sim_check`,
   confirm its `Booted` state, then
   `limited 10 xcrun simctl spawn "$udid" defaults delete <domain> <key>`.
   Run `sim_check` again and re-export with
   `limited 10 xcrun simctl spawn "$udid" defaults export <domain> -`; confirm
   the key is absent. A failed read is not proof. Never run host `defaults delete`.
   Keep unrelated OS-managed caches and reconcile unknown relevant differences.
2. Compare the post-teardown app inventory with the saved pre-helper baseline:
   use `sim_check` then `limited 15 xcrun simctl listapps "$udid"`, or
   `android_adb 10 shell pm list packages -3` against `$work/packages.before.txt`.
   Before comparing on Android, check the baseline in both normal and recovered
   shells. Use only the digest retained independently after successful capture.
   Stop on missing or uncertain evidence. Never rebuild it from a later query.

   ```bash
   baseline="$work/packages.before.txt"
   test -f "$baseline" && test ! -L "$baseline" || exit 1
   current_sha=$(shasum -a 256 < "$baseline" | awk '{print $1}') || exit "$?"
   test -n "${packages_sha:-}" && test "$current_sha" = "$packages_sha" || exit 1
   ```

   Remove only a newly added `com.callstack.agentdevice.runner.uitests.xctrunner`
   with `sim_check` then `limited 30 xcrun simctl uninstall "$udid" <helper-id>`,
   or a newly added `com.callstack.agentdevice.snapshothelper` with
   `android_adb 30 uninstall <helper-id>`. Preserve a helper present in the
   original inventory and verify the resulting inventory. Cold CLI use requires
   its pre-established post-shutdown cleanup route; otherwise it was ineligible.
3. Restore Android settings while running, requery through `android_adb`,
   allow at least 2.5 seconds after the last write, then use the
   [guarded native shutdown sequence starting with live cleanup](#mapping-and-build-cleanup)
   below. Keep the guard, repeat identity/claim/process/port/server
   checks, and cold-boot the same AVD with `-no-snapshot`. Compare originals
   **before app/helper use**, then [shut down again](#guarded-native-shutdown).
   A pre-shutdown-only match cannot establish persistence.
4. Re-export and compare complete iOS keyboard/accessibility domains and
   relevant global keys. After verified shutdown inspect backing plists with
   `plutil -p` (`NSGlobalDomain` uses `.GlobalPreferences.plist`). If a cold
   verification is needed, repeat guarded identity checks and compare before a
   runner starts. Preserve evidence on any mismatch.

After Android's second shutdown or the iOS post-shutdown checks, continue
to [final checks](#final-checks).

### Recover after an interruption

After timeout, failed creation, `set -e` exit or interruption, keep the claim
and records. In a fresh Bash shell, run the discovery blocks with your retained
`kind` and `platform`, because discovery checks only that target. Then reload only
the **definition-only** helper blocks under Guard native work, Create or reuse
the Apple devices, Create or reuse the Android device, Devices outside the five
and Check every daemon startup, as the target needs them. Do not rerun claim
creation, initial snapshots, provisioning or boot blocks.

Fill in the token retained independently by this session; the work directory
follows from it. Never read the guard's current token as your expected token:

```bash
set -euo pipefail
umask 077
state="$HOME/.local/state/agent-mobile-devices"
guard="$state/guards/device"
owner='ORIGINAL_RETAINED_TOKEN'
work="$guard/run.$owner"
unset deadline
test ! -L "$state" || exit 1
test "$(stat -f %Lp "$state")" = 700 || exit 1
found=$(guard_contents) || exit 1
sole_guard || exit 1
case "$found" in
  normal) test "$(cd "$work" && pwd -P)" = "$work" || exit 1 ;;
  *) release_guard || exit 1; echo 'released an interrupted run; nothing else to recover' ;;
esac
```

The block handles each state of the guard. Stop here when it released the guard.

| The guard holds | Result |
| --- | --- |
| `owner`, `kind` and the work directory | Resume or clean up as below. |
| `owner` and `kind`, or `owner` alone | An interrupted acquire or release; the block finishes the release. |
| Anything else: nothing, a missing or different `owner`, an empty or different `kind`, an extra entry, or another guard beside it | Stop for the human. |

For a device outside the five, `other_record` comes before any boot, so its
record decides. If the run used agent-device, first reload its CLI values as
below, close its session and stop its daemon; skip that when it never created a
CLI config.

If your retained progress shows that a boot may have started and
`$work/other.json` is missing, do not run this block: keep the guard and stop for
the human. Otherwise run it. It replaces every other step of this section,
including the boot choice and target selection:

```bash
identifier='ORIGINAL_RETAINED_IDENTIFIER'
test "$kind" = other || exit 1
if test -e "$work/other.json" || test -L "$work/other.json"; then
  other_shutdown || exit 1
fi
release_after_stop
```

If it fails, keep the guard and stop for the human. Apart from that CLI reload,
the rest of this section is for the five targets.

If interruption preceded CLI config creation, skip CLI reload and do not call
`ad` or rerun setup to invent a new run. Under this sequence device mutation
follows config creation: confirm from independently retained progress that none
began, then release only this run's verified guard with `release_after_stop`. If any device
operation or partial config creation may have begun, retain all evidence and stop
for reconciliation. Missing CLI files are expected only when retained progress
proves they were never created. Otherwise reload the retained config,
CLI state, session and workspace paths; read these
files as data, never source them. Match independently retained CLI/daemon and
guard identities. Before the first Node or CLI call, restore the independently
retained absolute paths and hashes below. Match the launcher, Node and installed
package/build to their original identities, then compare the saved CLI version;
unknown identity/build means stop, never select a replacement through PATH.
Use independently retained digests and completed config phase to verify both
config files before **any** recovered CLI call. The status config must be exactly
`{stateDir: <retained cli_state>}` with no pin or other defaults. A pending or
uncertain transition, changed bytes or missing independent evidence means stop;
never regenerate expected hashes from the files being checked.
Inspect daemon builds, both host-claim views and pending IME recovery before any
restart. The pre-config branch above makes no Node or CLI call. After matching
them to the independently retained paths, reload the original run's values in its original workspace:

```bash
agent_cli='ORIGINAL_RETAINED_ABSOLUTE_CLI'
agent_node='ORIGINAL_RETAINED_ABSOLUTE_NODE'
cli_sha='ORIGINAL_RETAINED_CLI_SHA256'
node_sha='ORIGINAL_RETAINED_NODE_SHA256'
config_sha='ORIGINAL_RETAINED_CONFIG_SHA256'
status_sha='ORIGINAL_RETAINED_STATUS_SHA256'
config_phase='ORIGINAL_RETAINED_COMPLETED_CONFIG_PHASE'
cli_state='ORIGINAL_RETAINED_CLI_STATE'
tool_identity || exit 1
config="$work/agent-device.json"
status_config="$work/agent-device-status.json"
for evidence in cli-executable cli-node cli-state cli-session cli-workspace cli-version; do
  test -f "$work/$evidence" || exit 1
  test ! -L "$work/$evidence" || exit 1
  test -s "$work/$evidence" || exit 1
done
test "$(cat "$work/cli-executable")" = "$agent_cli" || exit 1
test "$(cat "$work/cli-node")" = "$agent_node" || exit 1
test "$(cat "$work/cli-state")" = "$cli_state" || exit 1
session=$(cat "$work/cli-session")
workspace=$(cat "$work/cli-workspace")
test "$PWD" = "$workspace" || exit 1
test -f "$config" || exit 1
test ! -L "$config" || exit 1
test -f "$status_config" || exit 1
test ! -L "$status_config" || exit 1
test -d "$cli_state" || exit 1
test ! -L "$cli_state" || exit 1
test "$(stat -f %Lp "$cli_state")" = 700 || exit 1
config_identity || exit 1
limited 10 "$agent_cli" --config "$status_config" --version > "$work/cli-version.recovery"
cmp -s "$work/cli-version" "$work/cli-version.recovery" || exit 1
```

For iOS, also restore the independently retained boot choice before cleanup:

```bash
if test "$platform" = ios; then
  apple_boot='ORIGINAL_RETAINED_BOOT_PATH'
  case "$apple_boot" in native|cli) ;; *) exit 1 ;; esac
  test -f "$work/apple.boot-path" || exit 1
  test ! -L "$work/apple.boot-path" || exit 1
  test "$(cat "$work/apple.boot-path")" = "$apple_boot" || exit 1
fi
```

Resume only your own run; a foreign claim or pending recovery
requires reconciliation. If close already succeeded, do not reopen merely to
retry cleanup. Continue guarded settings restoration and shutdown instead.
Stop if either retained value or any required evidence is missing. Recover the
Apple target this guarded run started:

1. Run `sim_select` with the retained `kind`.
2. Run `sim_check` to verify the target against its private record.
3. Run `uuid_file "$work/$kind.started"` and require its contents to equal
   `$udid` before cleanup. If only `*.starting` exists, stop for ownership
   reconciliation; a partial create or boot never authorizes adoption.

For Android cleanup, run `android_select` to restore the fixed target paths.
For package comparison, restore `packages_sha` from this run's independently
retained pre-helper digest. Never accept an inherited value or recapture the list.
Require regular, non-symlinked, nonempty `android.port`, `android.starting`,
`android.pid` and `android.start-time` files under the verified `$work`, then
reload their values without executing their contents:

```bash
for evidence in android.port android.starting android.pid android.start-time; do
  test -f "$work/$evidence" || exit 1
  test ! -L "$work/$evidence" || exit 1
  test -s "$work/$evidence" || exit 1
done
port=$(cat "$work/android.port")
serial=$(cat "$work/android.starting")
emulator_pid=$(cat "$work/android.pid")
emulator_start=$(cat "$work/android.start-time")
case "$port" in ''|*[!0-9]*) exit 1 ;; esac
case "$emulator_pid" in ''|*[!0-9]*) exit 1 ;; esac
(( port >= 5554 && port <= 5682 && port % 2 == 0 && emulator_pid > 0 )) || exit 1
test "$serial" = "emulator-$port" || exit 1
if kill -0 "$emulator_pid" 2>/dev/null; then
  android_live || exit 1
else
  android_check || exit 1
  ports_free || exit 1
  adb_server_check || exit 1
  limited 10 "$adb" devices -l > "$work/android.current.txt"
  awk -v s="$serial" '$1 == s {found=1} END {exit found ? 1 : 0}' "$work/android.current.txt"
fi
```

`android_live` rechecks the recorded PID/start time, process command, instance
markers and serial/AVD name. If the process has already exited, confirm its
serial is absent and both ports are free instead of issuing shutdown. If a PID,
serial or port was reused, stop. A stale claim alone proves no ownership.

If ownership or session state is uncertain, stop. For a verified session
that is still open, return to [Close an active session](#close-an-active-session)
for restoration, close and runner checks. If close already succeeded, do not
reopen the session. [Verify restoration and shutdown](#verify-restoration-and-shutdown)
using the retained evidence and complete only the outstanding checks.

### Mapping and build cleanup

Restore settings and remove only this run's port mappings first. For an app
build, use the same cleanup block in normal or fresh-shell recovery **only**
when app policy authorizes removing its disposable data and exclusive ownership
still holds. Replace the identifier with the independently retained original,
not a value read from today's environment or adopted from a file:

```bash
bundle='ORIGINAL_RETAINED_APP_IDENTIFIER'
for evidence in app.bundle app.installed app.was-absent app.cleanup-approved; do
  test -f "$work/$evidence" || exit 1
  test ! -L "$work/$evidence" || exit 1
  test "$(cat "$work/$evidence")" = "$bundle" || exit 1
done
claim || exit 1
if test "$platform" = android; then
  android_adb 30 uninstall "$bundle" || exit 1
else
  sim_check || exit 1
  limited 30 xcrun simctl uninstall "$udid" "$bundle"
fi
```

A missing grant, uncertain install result, pre-existing build or unmatched
identifier means keep/report it. Requery the app inventory to verify removal.

### Guarded native shutdown

For the Apple target this run started, restore its selection with `sim_select`
and check its evidence. Skip shutdown if it is already `Shutdown`:

```bash
sim_check || exit 1
uuid_file "$work/$kind.started" || exit 1
test "$(cat "$work/$kind.started")" = "$udid" || exit 1
sim_state=$(jq -er --arg u "$udid" '[.devices[][] | select(.udid == $u)][0].state' "$work/simulators.json")
case "$sim_state" in
  Shutdown) ;;
  Booted|Booting) limited 30 xcrun simctl shutdown "$udid" ;;
  *) exit 1 ;;
esac
# require shutdown before considering cleanup successful
sim_check || exit 1
jq -e --arg u "$udid" '[.devices[][] | select(.udid == $u)][0].state == "Shutdown"' "$work/simulators.json" >/dev/null
```

For a still-running Android process this run started, verify its identity again
before shutdown. Skip this block if recovery confirmed it already exited:

```bash
android_adb 10 emu kill || exit 1
# wait at most 30 seconds for exit; never kill a reused PID
deadline=$((SECONDS + 30))
while kill -0 "$emulator_pid" 2>/dev/null && (( SECONDS < deadline )); do pause 1 || break; done
unset deadline
if kill -0 "$emulator_pid" 2>/dev/null; then
  echo "Emulator still running; retain claim and stop" >&2
  exit 1
fi
```

Return to [restoration and shutdown verification](#verify-restoration-and-shutdown)
for outstanding checks, including Android's cold boot. Once verified, go
to [final checks](#final-checks).

### Final checks

Complete this final cleanup checklist before releasing the claim. Items 1 and 2
are for the five targets; for a device outside the five, a successful
`other_shutdown` replaces them:

1. For an Android target, run `adb_server_check` before collecting fresh
   inventories. Save fresh inventories of the run's platform under `$work` and
   compare them with `simulators.initial.json`, or with `android.initial.txt`
   and `avds.initial.txt`.
2. Require this run's own target to be down: its simulator `Shutdown`, or its
   serial gone and both ports free. A difference confined to devices this run
   never targeted, for example because a person booted one, is reported and does
   not keep the guard. Account for newly provisioned dedicated targets
   separately.
3. Retain the guard and private evidence if this run's target cannot be confirmed
   safe; report the exact uncertainty, and that it blocks every target, and stop.
   Never delete a target to clear a lock.
4. Leave the shared adb server running.

This block defines the comparison and runs it, except for a device outside the
five. A failure means the target is not confirmed down:

```bash
final_check() {
  claim || return 1
  if test "$platform" = ios; then
    sim_check || return 1
    jq -e --arg u "$udid" '[.devices[][] | select(.udid == $u)][0].state == "Shutdown"' \
      "$work/simulators.json" >/dev/null || return 1
    local query='.devices[][] | select(.udid != $u) | "\(.udid) \(.state)"'
    jq -r --arg u "$udid" "$query" "$work/simulators.initial.json" | sort > "$work/others.before" || return 1
    jq -r --arg u "$udid" "$query" "$work/simulators.json" | sort > "$work/others.after" || return 1
  else
    adb_server_check || return 1
    limited 10 "$adb" devices -l > "$work/android.current.txt" || return 1
    awk -v s="$serial" '$1 == s {found=1} END {exit found ? 1 : 0}' "$work/android.current.txt" || return 1
    ports_free || return 1
    limited 10 "$emulator" -list-avds > "$work/avds.current.txt" || return 1
    { awk -v s="$serial" '$1 != s {print $1, $2}' "$work/android.initial.txt" &&
      awk -v a="$avd" '$0 != a' "$work/avds.initial.txt"; } | sort > "$work/others.before" || return 1
    { awk -v s="$serial" '$1 != s {print $1, $2}' "$work/android.current.txt" &&
      awk -v a="$avd" '$0 != a' "$work/avds.current.txt"; } | sort > "$work/others.after" || return 1
  fi
  cmp -s "$work/others.before" "$work/others.after" ||
    echo 'Report: devices this run never targeted differ from the initial inventory'
}
test "$kind" = other || final_check
```

The real home may also hold this run's artifacts in `~/.agent-device/logs`,
`~/.agent-device/apple-runner/derived`, `~/.agent-device/snapshot-source` or
`~/.agent-device/fold-helper`, outside its private state. Inspect only artifacts
whose identity/paths this run recorded; keep/report uncertain or shared files.
Never sweep these caches.

After confirmed cleanup, stop any remaining daemon this run owns and verify its
exit and no host claim or pending recovery. Inspect and remove only this run's
private CLI state directory by its retained literal path. Keep all state on
uncertainty. Then release only your own guard, which removes the work directory
printed by this run (inspect its contents first):

```bash
release_guard || exit 1
```

Keep `iphone.ios-27-3.udid`, `ipad.ios-27-3.udid`, `iphone-duo.ios-27-3.udid`,
`android.avd`, `android.instance`, `android-fold.avd` and `android-fold.instance`
for the next session. Report sanitized readiness, screenshot dimensions, cleanup
and any remaining artifacts. Device setup and screenshots alone do not establish
app or physical-device testing.
