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
if the shell exits, recover the claim before continuing. Check the SDK location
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

Keep that token and work path in private session state. Do not install an exit
trap that releases the claim: an interruption may leave a device running.
Use these helpers in the same shell:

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
# Bound a command, including a hung adb/simctl call, to this many seconds.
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
    sleep 1
  done
  wait "$child" || rc=$?
  return "$rc"
}
```

## Create or reuse the Apple devices

Operate one target at a time. Select `kind=iphone` first, then repeat this section
with `kind=ipad`. The inventory query requires a unique matching name across all
runtimes, not merely the first result:

```bash
kind=iphone
case "$kind" in
  iphone) name='Agent iPhone 18 Pro'; type='com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro' ;;
  ipad) name='Agent iPad A16'; type='com.apple.CoreSimulator.SimDeviceType.iPad-A16' ;;
  *) exit 1 ;;
esac
runtime='com.apple.CoreSimulator.SimRuntime.iOS-27-2'
record="$state/$kind.udid"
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
claim
sim_inventory
matches=$(jq --arg n "$name" '[.devices[][] | select(.name == $n)] | length' "$work/simulators.json")
if test ! -e "$record" && test ! -L "$record" && test "$matches" = 0; then
  (set -C; xcrun simctl create "$name" "$type" "$runtime" > "$work/$kind.new.udid")
  uuid_file "$work/$kind.new.udid"
  # A separate, non-clobbering record preserves each target's identity.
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
xcrun simctl boot "$udid"
printf '%s\n' "$udid" > "$work/$kind.started"
limited 180 xcrun simctl bootstatus "$udid" -b
sim_check
xcrun simctl io "$udid" screenshot "$work/$kind.png"
sips -g pixelWidth -g pixelHeight "$work/$kind.png"
```

Open the PNG with your image viewer and verify its content. A boot logo or
placeholder icons do not establish screen readiness. For up to 60 seconds,
recheck with `sim_check` and recapture at five-second intervals to a fresh path,
for example `"$work/$kind-$(date +%s).png"`, using the same screenshot command.
Inspect each capture; stop and recover if the expected screen never renders.
`simctl` here treats
`-` as a literal screenshot filename; use a file. A timeout ends this wait and
goes to [recovery](#recover-and-clean-up); keep the identity records.

## Create or reuse the Android device

Use the standard AVD (Android Virtual Device) home. Stop if environment overrides
point elsewhere; reconcile that location rather than creating a second copy:

```bash
test "${ANDROID_USER_HOME:-$HOME/.android}" = "$HOME/.android"
test "${ANDROID_AVD_HOME:-$HOME/.android/avd}" = "$HOME/.android/avd"
avd='Agent_Pixel_10_Pro_API_37'
image='system-images;android-37.0;google_apis;arm64-v8a'
avdroot="$HOME/.android/avd"
avddir="$avdroot/$avd.avd"
ini="$avdroot/$avd.ini"
marker="$avddir/.agent-mobile-instance"
key() { awk -F= -v k="$2" '$1 == k {sub(/^[^=]*=/, ""); print}' "$1"; }
android_check() {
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
claim
limited 10 "$emulator" -list-avds > "$work/avds"
if test ! -e "$state/android.avd" && test ! -L "$state/android.avd" &&
   test ! -e "$state/android.instance" && test ! -L "$state/android.instance" &&
   test ! -e "$ini" && test ! -L "$ini" &&
   test ! -e "$avddir" && test ! -L "$avddir" &&
   ! grep -Fxq "$avd" "$work/avds"; then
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

Before boot, inspect `ps -axo pid=,command=`, `"$adb" devices -l`, the AVD's lock
files and both TCP ports. Stop if the AVD has a process or a held lock, or either port is in
use. Choose an unused even console port; never kill a holder to free it:

```bash
port=5580
serial="emulator-$port"
android_check
ps -axo pid=,command= | grep -F -- "$avd" > "$work/processes.before" || test "$?" = 1
"$adb" devices -l > "$work/adb.before"
# Inspect both saved inventories for this AVD/serial and any competing use.
find "$avddir" -name '*.lock' -print
# Empty lock files can persist after shutdown; inspect holders with lsof.
lsof +D "$avddir" > "$work/avd.holders" || test "$?" = 1
test ! -s "$work/avd.holders"
lsof -nP -iTCP:"$port" -iTCP:"$((port + 1))" > "$work/ports.before" || test "$?" = 1
test ! -s "$work/ports.before"
# Continue only after confirming no AVD process, held lock or selected serial exists.
printf '%s\n' "$serial" > "$work/android.starting"
"$emulator" -avd "$avd" -port "$port" -no-window -no-audio -no-snapshot \
  > "$work/emulator.log" 2>&1 &
emulator_pid=$!
printf '%s\n' "$emulator_pid" > "$work/android.pid"
emulator_start=$(ps -p "$emulator_pid" -o lstart=)
printf '%s\n' "$emulator_start" > "$work/android.start-time"
```

Check process identity before **every** targeted adb operation, including shutdown. Inspect
`ps -p "$emulator_pid" -o command=` for the SDK emulator/qemu executable, the
exact `-avd` name and `-port`. Stop if it exited or the PID/port was reused.
Only then ask that serial for its AVD name; require exactly the name plus `OK`:

```bash
android_live() {
  android_check || return 1
  kill -0 "$emulator_pid" 2>/dev/null || return 1
  test "$(ps -p "$emulator_pid" -o lstart=)" = "$emulator_start" || return 1
  ps -p "$emulator_pid" -o command= > "$work/emulator.command" || return 1
  local command
  command=" $(cat "$work/emulator.command") "
  case "$command" in " $ANDROID_HOME/emulator/"*) ;; *) return 1 ;; esac
  case "$command" in *" -avd $avd "*) ;; *) return 1 ;; esac
  case "$command" in *" -port $port "*) ;; *) return 1 ;; esac
  limited 5 "$adb" -s "$serial" emu avd name > "$work/live.avd" || return 1
  printf '%s\nOK\n' "$avd" > "$work/expected.avd" || return 1
  tr -d '\r' < "$work/live.avd" > "$work/live.clean" || return 1
  cmp -s "$work/expected.avd" "$work/live.clean"
}
# Inspect the process first. Startup can take a few seconds before adb connects.
deadline=$((SECONDS + 180))
ready=false
while (( SECONDS < deadline )); do
  android_check
  kill -0 "$emulator_pid"
  if android_live && limited 5 "$adb" -s "$serial" shell getprop sys.boot_completed > "$work/boot"; then
    if test "$(tr -d '\r\n' < "$work/boot")" = 1; then ready=true; break; fi
  fi
  sleep 2
done
unset deadline
"$ready"
android_live
limited 10 "$adb" -s "$serial" exec-out screencap -p > "$work/android.png"
sips -g pixelWidth -g pixelHeight "$work/android.png"
```

The calls share a 180-second deadline; the final polling pause can add two
seconds. Open the screenshot and verify its content. If a boot logo or
placeholder screen remains, allow at most 60 more seconds for screen readiness.
Recheck `android_live` before each recapture at five-second intervals, using the
same screenshot command with a fresh path such as
`"$work/android-$(date +%s).png"`. Inspect each capture; stop and recover if the
expected screen never renders. A timeout
requires recovery; it never discards records or grants authority to kill a
process whose identity is uncertain.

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

`simctl openurl "$udid" '<app-owned-url>'` supports app deep links. `simctl io`
supports screenshots; it does not provide general tapping or text entry. Use
Simulator's UI or a repository-approved automation tool for those actions,
confirming the selected device in the UI first. Do not add an automation service.

For Android, use the verified serial for each operation:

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
after `android_live`, record it, then remove only that mapping at cleanup with
`"$adb" -s "$serial" reverse --remove tcp:<device-port>` after `android_live`.
Do not use `reverse --remove-all`, `forward --remove-all`, `disconnect` without
a target, `kill-server`, broad log clearing or commands affecting all devices.

## Recover and clean up

After timeout, failed creation or interruption, keep the claim and identity
records. Inspect private `*.starting`, `*.started`, `android.pid`, process
command lines and current inventories. A create that succeeded before its record
was saved leaves an orphan; stop for reconciliation rather than adopting it.
A boot that succeeded before its success record was written needs the same
ownership check. A stale claim is never proof that its holder is gone.

Restore temporary device settings and verify them against the starting state.
Remove only this run's port mappings. Uninstall only builds this run installed,
when their app data is disposable and no other work needs them; otherwise keep
and report them. Use `sim_check` before `simctl uninstall "$udid" "$bundle"`
and `android_live` before `adb -s "$serial" uninstall "$package"`.

Shut down only targets this run started, after rechecking identities:

```bash
# Repeat with the matching kind/name/type/record variables for each Apple target.
sim_check
test "$(cat "$work/$kind.started")" = "$udid"
xcrun simctl shutdown "$udid"
# Requery inventory and require Shutdown before considering cleanup successful.
sim_check
jq -e --arg u "$udid" '[.devices[][] | select(.udid == $u)][0].state == "Shutdown"' "$work/simulators.json" >/dev/null
# For Android, verify process identity and serial/AVD immediately before kill.
android_live
limited 10 "$adb" -s "$serial" emu kill
# Wait up to 30 seconds for the recorded process to exit; never kill a reused PID.
end=$((SECONDS + 30))
while kill -0 "$emulator_pid" 2>/dev/null && (( SECONDS < end )); do sleep 1; done
if kill -0 "$emulator_pid" 2>/dev/null; then
  echo "Emulator still running; retain claim and stop" >&2
  exit 1
fi
```

Confirm the serial disappeared, both ports were released, and unrelated device
states match the starting inventories. Leave the shared adb server running.
If any resource cannot be confirmed safe, retain the claim and private evidence,
report the exact uncertainty and stop. Never delete a target to clear a lock.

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
