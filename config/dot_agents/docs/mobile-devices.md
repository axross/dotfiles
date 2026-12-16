# Dedicated mobile devices

Use this guide as an agent operating reusable test devices on this Mac. Success
means the selected device is ready, its screenshot is readable, and cleanup
leaves other devices unchanged. You need Bash, jq, Xcode's selected command-line
tools and the installed Android SDK. App repositories own build/run commands,
accounts and test frameworks; read their guidance before installing a build.

Follow [the machine agreement](~/.agents/AGENTS.md) for tool installation and
mise trust. Missing prerequisites mean stop, not download, license acceptance
or target substitution. Do not reset, erase, delete or adopt a device by default.
Keep UDIDs, logs, screenshots and app data local. Do not put them in reports.

## Discover prerequisites

Use these fixed targets; a newer generation requires a human decision:

| Target | Definition | Runtime/image |
| --- | --- | --- |
| Agent iPhone 18 Pro | `com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro` | iOS 27.2 (`com.apple.CoreSimulator.SimRuntime.iOS-27-2`) |
| Agent iPad A16 (iPad (A16)) | `com.apple.CoreSimulator.SimDeviceType.iPad-A16` | iOS 27.2 (`com.apple.CoreSimulator.SimRuntime.iOS-27-2`) |
| Agent_Pixel_10_Pro_API_37 | official `pixel_10_pro` | Android 17, API 37.0, `system-images;android-37.0;google_apis;arm64-v8a` |

Run the following blocks in one dedicated Bash shell. Stop on any failed check;
if the shell exits, use [fresh-shell recovery](#recover-and-clean-up). Check the SDK location
rather than assuming a PATH alias selects the right avdmanager:

```bash
set -euo pipefail
xcode-select -p
xcrun simctl help >/dev/null
jq --version
: "${ANDROID_HOME:?Set ANDROID_HOME to the installed SDK after checking it}"
avdmanager="$ANDROID_HOME/cmdline-tools/24.0/bin/avdmanager"
emulator="$ANDROID_HOME/emulator/emulator"
adb="$ANDROID_HOME/platform-tools/adb"
android_environment() {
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
android_environment
for tool in "$avdmanager" "$emulator" "$adb"; do
  test -x "$tool" || exit 1
done
cat "$ANDROID_HOME/cmdline-tools/24.0/source.properties"
grep -Eq '^Pkg.Revision[[:space:]]*=[[:space:]]*24\.0[[:space:]]*$' "$ANDROID_HOME/cmdline-tools/24.0/source.properties"
image_dir="$ANDROID_HOME/system-images/android-37.0/google_apis/arm64-v8a"
test -d "$image_dir"
cat "$image_dir/source.properties"
"$emulator" -version
"$adb" version
xcrun simctl list runtimes
xcrun simctl list devicetypes
"$avdmanager" list device
```

Confirm the exact runtime is available, both Apple types exist, and version 24.0
lists `pixel_10_pro`. The unversioned `latest` directory can point at 19.0,
which does not recognize this profile. Confirm the image properties identify
Android 17, API 37.0, Google APIs and
arm64-v8a. Do not invoke `sdkmanager` here: even `--list_installed` can trigger
an implicit command-line tools download. Do not accept licenses, install a
runtime or change the selected Xcode here. To reassess generations, compare these inventories with official
platform definitions, then ask before changing this selection.

## Claim the set

All sessions using these devices cooperate through one directory claim. Claim
before changing devices or records. An occupied claim blocks you even if it
looks old. Never remove another session's claim:

```bash
umask 077
state="$HOME/.local/state/agent-mobile-devices"
test ! -L "$state"
mkdir -p "$state"
test "$(stat -f %Lp "$state")" = 700
test ! -L "$state/in-use"
mkdir "$state/in-use"  # fails if any session already holds the set
owner=$(uuidgen)
printf '%s\n' "$owner" > "$state/in-use/owner"
work=$(mktemp -d "$state/in-use/run.XXXXXXXX")
printf 'Claim token: %s\nWork directory: %s\n' "$owner" "$work"
```

Independently retain the printed token and absolute work path in private session
state outside the claim directory. Recovery must compare that original token,
never adopt the token currently in the claim. If either retained value is lost,
stop for ownership reconciliation. Do not release the claim in an exit trap.
The next block defines helpers only; it is safe to reload during recovery:

```bash
claim() {
  test -d "$state/in-use" && test ! -L "$state/in-use" &&
    test -f "$state/in-use/owner" && test ! -L "$state/in-use/owner" &&
    test "$(cat "$state/in-use/owner")" = "$owner"
}
uuid_file() {
  test -f "$1" && test ! -L "$1" &&
    test "$(stat -f %Lp "$1")" = 600 &&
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

Save initial inventories once, before provisioning or booting. Current checks
write different files, preserving these baselines for cleanup:

```bash
claim
android_environment
(set -C; limited 10 xcrun simctl list devices --json > "$work/simulators.initial.json")
adb_server_check
(set -C; limited 10 "$adb" devices -l > "$work/android.initial.txt")
(set -C; limited 10 "$emulator" -list-avds > "$work/avds.initial.txt")
```

For each device-wide setting you change, follow this checklist:

1. Save the target identity, query command, original value and exact restoration
   command in `$work/settings.before` before mutation.
2. Restore the saved original and requery it before cleanup.
3. Stop if the original was not saved or restoration cannot be verified.

## Create or reuse the Apple devices

Operate one target at a time. Select `kind=iphone` first, then repeat this section
with `kind=ipad`. Require a unique matching name across all runtimes.
This block defines helpers only:

```bash
sim_select() {
  case "$kind" in
    iphone) name='Agent iPhone 18 Pro'; type='com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro' ;;
    ipad) name='Agent iPad A16'; type='com.apple.CoreSimulator.SimDeviceType.iPad-A16' ;;
    *) return 1 ;;
  esac
  runtime='com.apple.CoreSimulator.SimRuntime.iOS-27-2'
  record="$state/$kind.udid"
}
sim_inventory() {
  limited 10 xcrun simctl list devices --json > "$work/simulators.json"
}
sim_check() {
  claim && uuid_file "$record" || return 1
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
  limited 30 xcrun simctl io "$udid" screenshot "$shot" || return 1
  limited 5 sips -g pixelWidth -g pixelHeight "$shot"
}
```

Select and provision the target:

```bash
kind=iphone
sim_select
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
reconciliation. Do not recreate, rename, overwrite or adopt automatically.

Require `Shutdown` before boot; an already booted device is busy even if you
hold the cooperative claim. Record the intention before boot, then record success:

```bash
sim_check
jq -e --arg u "$udid" '[.devices[][] | select(.udid == $u)][0].state == "Shutdown"' "$work/simulators.json" >/dev/null
printf '%s\n' "$udid" > "$work/$kind.starting"
deadline=$((SECONDS + 180))
limited 180 xcrun simctl boot "$udid"
printf '%s\n' "$udid" > "$work/$kind.started"
limited 180 xcrun simctl bootstatus "$udid" -b
unset deadline
deadline=$((SECONDS + 60))
sim_capture
```

Open `$shot` with your image viewer. If it shows a boot logo or placeholder
icons, run `pause 5; sim_capture` and inspect the fresh capture. All identity
checks, captures and pauses share the 60-second screen deadline. After the
expected screen renders, require `(( SECONDS < deadline ))`, then run
`unset deadline`. On timeout, keep the records and
[recover](#recover-and-clean-up). `simctl` treats `-` as a literal filename here;
use a file.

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
  avd='Agent_Pixel_10_Pro_API_37'
  image='system-images;android-37.0;google_apis;arm64-v8a'
  avdroot="$HOME/.android/avd"
  avddir="$avdroot/$avd.avd"
  ini="$avdroot/$avd.ini"
  marker="$avddir/.agent-mobile-instance"
  port=5580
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
  android_environment || return 1
  claim && uuid_file "$state/android.instance" && uuid_file "$marker" || return 1
  cmp -s "$state/android.instance" "$marker" || return 1
  test -f "$state/android.avd" && test ! -L "$state/android.avd" &&
    test "$(stat -f %Lp "$state/android.avd")" = 600 &&
    test "$(wc -l < "$state/android.avd" | tr -d ' ')" = 1 &&
    test "$(cat "$state/android.avd")" = "$avd" || return 1
  test -d "$avddir" && test ! -L "$avddir" &&
    test -f "$ini" && test ! -L "$ini" &&
    test -f "$avddir/config.ini" && test ! -L "$avddir/config.ini" || return 1
  test "$(key "$ini" path)" = "$avddir" &&
    test "$(key "$avddir/config.ini" hw.device.name)" = pixel_10_pro &&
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
android_capture() {
  android_live || return 1
  shot="$work/android-$SECONDS.png"
  test ! -e "$shot" || return 1
  limited 10 "$adb" -s "$serial" exec-out screencap -p > "$shot" || return 1
  limited 5 sips -g pixelWidth -g pixelHeight "$shot"
}
```

Select an unused even console port (default 5580). Check both ports before
creating a missing AVD and again before boot; never kill a holder to free them:

```bash
android_select
claim
android_environment
limited 10 "$emulator" -list-avds > "$work/avds"
avd_match=0
grep -Fxq "$avd" "$work/avds" || avd_match=$?
case "$avd_match" in 0|1) ;; *) exit "$avd_match" ;; esac
if test ! -e "$state/android.avd" && test ! -L "$state/android.avd" &&
   test ! -e "$state/android.instance" && test ! -L "$state/android.instance" &&
   test ! -e "$ini" && test ! -L "$ini" &&
   test ! -e "$avddir" && test ! -L "$avddir" &&
   test "$avd_match" = 1; then
  processes_free
  ports_free
  printf 'no\n' | "$avdmanager" create avd --name "$avd" --package "$image" --device pixel_10_pro
  uuidgen > "$work/new.instance"
  uuid_file "$work/new.instance"
  (set -C; cat "$work/new.instance" > "$marker")
  (set -C; cat "$work/new.instance" > "$state/android.instance")
  printf '%s\n' "$avd" > "$work/new.avd"
  (set -C; cat "$work/new.avd" > "$state/android.avd")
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
holders. Stop if this target is busy; recheck both ports:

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
  if android_live && limited 5 "$adb" -s "$serial" shell getprop sys.boot_completed > "$work/boot"; then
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

## Install, launch and observe an app

Use supplied builds and identifiers from the app's own instructions. Replace
these sample paths and identifiers before running. Rerun the target check before
each command. Do not use `booted`, `adb -d`, `adb -e` or a tool's first-device
default. A project dev server may broadcast discovery to other devices; select
this target explicitly and bind its listeners/forwards as that project requires.

For the selected simulator, use the recorded UDID:

```bash
app='/absolute/path/to/Test.app'
bundle='com.example.test'
sim_check
xcrun simctl install "$udid" "$app"
sim_check
xcrun simctl launch "$udid" "$bundle"
sim_check
limited 15 xcrun simctl spawn "$udid" log stream --style compact \
  --predicate "subsystem == '$bundle'" > "$work/apple-app.log" || test "$?" = 124
```

`xcrun simctl openurl "$udid" '<app-owned-url>'` supports app deep links. `xcrun simctl io`
supports screenshots; it does not provide general tapping or text entry. Use
Simulator's UI or a repository-approved automation tool for those actions,
confirming the selected device in the UI first. Do not add an automation service.

For Android, use the verified serial for each operation. For an APK marked
`android:testOnly="true"`, use `install -t "$apk"` in the installation command;
use plain `install` for other supplied APKs:

```bash
apk='/absolute/path/to/test.apk'
package='com.example.test'
activity='com.example.test/.MainActivity'
android_live
limited 30 "$adb" -s "$serial" install "$apk"
android_live
limited 10 "$adb" -s "$serial" shell am start -n "$activity"
android_live
app_pid=$(limited 5 "$adb" -s "$serial" shell pidof -s "$package")
android_live
limited 15 "$adb" -s "$serial" logcat --pid="$app_pid" > "$work/android-app.log" || test "$?" = 124
android_live
limited 5 "$adb" -s "$serial" shell input tap 100 200
android_live
limited 5 "$adb" -s "$serial" shell input text 'sample'
```

Choose coordinates/text from the actual app screen. For a local dev server,
first inspect `"$adb" -s "$serial" reverse --list` after `android_live`. If a
mapping already occupies the needed device port, stop. Otherwise create only
that mapping with `"$adb" -s "$serial" reverse --no-rebind tcp:<device-port> tcp:<host-port>`
after `android_live`. Save both endpoints in `$work/reverse.owned`, for example
`tcp:8081 tcp:8081`, only after creation succeeds. Before cleanup, recheck
`android_live`, save a fresh `"$adb" -s "$serial" reverse --list` and compare
both endpoint columns with the saved pair. Require exactly one mapping with the
same device **and** host endpoint before running
`"$adb" -s "$serial" reverse --remove tcp:<device-port>` after another
`android_live`. A missing, different or ambiguous mapping stops cleanup;
leave it intact until ownership is reconciled.
Do not use `reverse --remove-all`, `forward --remove-all`, `disconnect` without
a target, `kill-server`, broad log clearing or commands affecting all devices.

## Recover and clean up

After timeout, failed creation, `set -e` exit or interruption, keep the claim
and records. In a fresh Bash shell, run the discovery block, then reload only
the **definition-only** helper blocks under Claim the set, Create or reuse the
Apple devices, and Create or reuse the Android device. Do not rerun claim
creation, initial snapshots, provisioning or boot blocks.

Fill in the token and work path retained independently by this session. Never
read the claim's current token as your expected token:

```bash
set -euo pipefail
umask 077
state="$HOME/.local/state/agent-mobile-devices"
owner='ORIGINAL_RETAINED_TOKEN'
work='/absolute/original/retained/work/path'
unset deadline
test ! -L "$state"
test "$(stat -f %Lp "$state")" = 700
uuid_file "$state/in-use/owner"
claim
test "$(dirname "$work")" = "$state/in-use"
test -d "$work"
test ! -L "$work"
test "$(cd "$work" && pwd -P)" = "$work"
```

Stop if either retained value or any required evidence is missing. Recover each
Apple target this run started in order:

1. Set `kind=iphone` or `kind=ipad` and run `sim_select`.
2. Run `sim_check` to verify the target against its private record.
3. Run `uuid_file "$work/$kind.started"` and require its contents to equal
   `$udid` before cleanup. If only `*.starting` exists, stop for ownership
   reconciliation; a partial create or boot never authorizes adoption.

For Android cleanup, run `android_select` to restore the fixed target paths.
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
(( port >= 5554 && port <= 5682 && port % 2 == 0 && emulator_pid > 0 ))
test "$serial" = "emulator-$port"
if kill -0 "$emulator_pid" 2>/dev/null; then
  android_live
else
  android_check
  ports_free
  adb_server_check
  limited 10 "$adb" devices -l > "$work/android.current.txt"
  awk -v s="$serial" '$1 == s {found=1} END {exit found ? 1 : 0}' "$work/android.current.txt"
fi
```

`android_live` rechecks the recorded PID/start time, process command, instance
markers and serial/AVD name. If the process has already exited, confirm its
serial is absent and both ports are free instead of issuing shutdown. If a PID,
serial or port was reused, stop. A stale claim alone proves no ownership.

Restore temporary device settings and verify them against the starting state.
Remove only this run's port mappings. Uninstall only builds this run installed,
when their app data is disposable and no other work needs them; otherwise keep
and report them. Use `sim_check` before `xcrun simctl uninstall "$udid" "$bundle"`
and `android_live` before `"$adb" -s "$serial" uninstall "$package"`.

For each Apple target this run started, restore its selection with `sim_select`
and check its evidence. Skip shutdown if it is already `Shutdown`:

```bash
sim_check
uuid_file "$work/$kind.started"
test "$(cat "$work/$kind.started")" = "$udid"
sim_state=$(jq -er --arg u "$udid" '[.devices[][] | select(.udid == $u)][0].state' "$work/simulators.json")
case "$sim_state" in
  Shutdown) ;;
  Booted|Booting) limited 30 xcrun simctl shutdown "$udid" ;;
  *) exit 1 ;;
esac
# require shutdown before considering cleanup successful
sim_check
jq -e --arg u "$udid" '[.devices[][] | select(.udid == $u)][0].state == "Shutdown"' "$work/simulators.json" >/dev/null
```

For a still-running Android process this run started, verify its identity again
before shutdown. Skip this block if recovery confirmed it already exited:

```bash
android_live
limited 10 "$adb" -s "$serial" emu kill
# wait at most 30 seconds for exit; never kill a reused PID
deadline=$((SECONDS + 30))
while kill -0 "$emulator_pid" 2>/dev/null && (( SECONDS < deadline )); do pause 1 || break; done
unset deadline
if kill -0 "$emulator_pid" 2>/dev/null; then
  echo "Emulator still running; retain claim and stop" >&2
  exit 1
fi
```

Complete this final cleanup checklist before releasing the claim:

1. Run `adb_server_check` before collecting fresh Android inventories. Save fresh
   simulator and Android inventories under `$work` and compare them with
   `simulators.initial.json`, `android.initial.txt` and `avds.initial.txt`.
2. Require the run's Android serial to disappear, both ports to be free and
   unrelated identities/states to match their initial snapshots. Account for
   newly provisioned dedicated targets separately.
3. Retain the claim and private evidence if any resource cannot be confirmed safe;
   report the exact uncertainty and stop. Never delete a target to clear a lock.
4. Leave the shared adb server running.

After confirmed cleanup, remove only the work directory printed by this run
(after inspecting its contents), then release only your own claim:

```bash
claim
test "$(dirname "$work")" = "$state/in-use"
test -d "$work"
test ! -L "$work"
rm -r -- "$work"
claim
rm -- "$state/in-use/owner"
rmdir "$state/in-use"
```

Keep `iphone.udid`, `ipad.udid`, `android.avd` and `android.instance` for the next
session. Report sanitized readiness, screenshot dimensions, cleanup and any
remaining artifacts. Device setup and screenshots alone do not establish app
or physical-device testing.
