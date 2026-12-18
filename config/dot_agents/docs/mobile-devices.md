---
type: "Procedure"
title: "Dedicated mobile devices"
description: "Prepare and claim dedicated simulators or emulators, operate from current evidence and recover with ownership checks."
---

# Dedicated mobile devices

Use this guide as an agent operating reusable test devices on this Mac. Success
means the selected device is ready, its screenshot is readable, and cleanup
leaves other devices unchanged. You need Bash, jq, mise-managed agent-device and
Node, Xcode's selected command-line tools and the installed Android SDK. App
repositories own build/run commands, accounts and test frameworks; read their
guidance before installing a build.

Follow the machine agreement at `~/.agents/AGENTS.md`, section "Installing Tools",
for tool installation and mise trust. Missing prerequisites mean stop, not download, license acceptance
or target substitution. Do not reset, erase, delete or adopt a device by default.
Keep UDIDs, logs, screenshots and app data local. Do not put them in reports.

Before provisioning or operating, follow these checks in order:

1. [Discover prerequisites](#discover-prerequisites).
2. [Guard native work](#guard-native-work).
3. [Check every daemon startup](#check-every-daemon-startup).

After an interruption, use [fresh-shell recovery](#recover-after-an-interruption)
with retained ownership evidence.

## Reusable task request

> Read `~/.agents/docs/mobile-devices.md` and this repository's build and test
> instructions. Use the dedicated [iPhone / iPad / Pixel] to [specific task] with
> agent-device. Provision only a missing matching target, claim it, verify its
> identity, launch the intended app, inspect and act from current UI evidence,
> and capture a local screenshot. Test ordinary Japanese composition, candidate
> selection and committed text separately if input is in scope. Restore settings,
> close the session and verify shutdown and claim release. Stop on contention,
> mismatched records or unsafe recovery, preserving private evidence.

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
# reject operator overrides before any agent-device call, including status.
overrides=$(env | sed -n 's/^\(AGENT_DEVICE_[^=]*\)=.*/\1/p')
test -z "$overrides"
xcode-select -p
xcodebuild -checkFirstLaunchStatus
xcrun simctl help >/dev/null
jq --version
: "${ANDROID_HOME:?Set ANDROID_HOME to the installed SDK after checking it}"
avdmanager="$ANDROID_HOME/cmdline-tools/24.0/bin/avdmanager"
emulator="$ANDROID_HOME/emulator/emulator"
adb="$ANDROID_HOME/platform-tools/adb"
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

## Guard native work

Use agent-device's host claim for app operations. Native creation, external
builds, fixed-port Android boot and post-close restoration ignore CLI claims;
keep a cooperative per-device guard for those gaps. Check the legacy whole-set
`in-use` guard first and again before mutation; it blocks every device. Never
remove another run's guard, including an old-looking one. Before every native
mutation, inspect both host-claim views with `claims_snapshot` below: the exact
target must be unclaimed or demonstrably owned by this run. Before its first
CLI claim, any live, stale or uncertain target claim blocks native work. A
cooperative guard cannot exclude an external tool that ignores it.
Choose one target for this shell (`iphone`, `ipad` or `android`):

```bash
umask 077
state="$HOME/.local/state/agent-mobile-devices"
test ! -L "$state"
mkdir -p "$state"
test "$(stat -f %Lp "$state")" = 700
test ! -e "$state/in-use" || exit 1
test ! -L "$state/in-use" || exit 1
kind=iphone
case "$kind" in iphone|ipad|android) ;; *) exit 1 ;; esac
test ! -L "$state/guards"
mkdir -p "$state/guards"
guard="$state/guards/$kind"
test ! -L "$guard"
mkdir "$guard"  # fails if a session already holds this target
owner=$(uuidgen)
printf '%s\n' "$owner" > "$guard/owner"
work=$(mktemp -d "$guard/run.XXXXXXXX")
printf 'Claim token: %s\nWork directory: %s\n' "$owner" "$work"
```

Independently retain the printed token and absolute work path in private session
state outside the claim directory. Recovery must compare that original token,
never adopt the token currently in the claim. If either retained value is lost,
stop for ownership reconciliation. Do not release the claim in an exit trap.
The next block defines helpers only; it is safe to reload during recovery:

```bash
claim() {
  test ! -e "$state/in-use" || return 1
  test ! -L "$state/in-use" || return 1
  test -d "$guard" || return 1
  test ! -L "$guard" || return 1
  test -f "$guard/owner" || return 1
  test ! -L "$guard/owner" || return 1
  test "$(cat "$guard/owner")" = "$owner" || return 1
  return 0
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
[v0.22.5 command contract](https://github.com/callstack/agent-device/blob/95b895ff1d16d12fc9f4f1dea54712abf99dda10/website/docs/docs/commands.md)
and [sessions](https://github.com/callstack/agent-device/blob/95b895ff1d16d12fc9f4f1dea54712abf99dda10/website/docs/docs/sessions.md).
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
  android_environment || return 1
  limited "$seconds" env ANDROID_HOME="$ANDROID_HOME" ANDROID_SDK_ROOT="$ANDROID_HOME" \
    PATH="$ANDROID_HOME/platform-tools:$PATH" AGENT_DEVICE_SESSION="$session" AGENT_DEVICE_SESSION_LOCK=reject \
    "$agent_cli" --config "$config" --session "$session" --session-lock reject "$@"
}
```

Run `claims_snapshot` before native mutation, startup/restart and after close.
Use the unpinned status config so target selection cannot hide other host claims.
Read **both** results: in v0.22.5 stale `.data.claims` omits live records;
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

Operate one target at a time. Use the `kind` whose guard this shell holds;
repeat in a new guarded run for the other Apple target. Require a unique matching
name across all runtimes.
This block defines helpers only:

```bash
sim_select() {
  test "$guard" = "$state/guards/$kind" || return 1
  claim || return 1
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
  test "$guard" = "$state/guards/$kind" && claim && uuid_file "$record" || return 1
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
reconciliation. Do not recreate, rename, overwrite or adopt automatically.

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
hold the cooperative claim. Record the intention before boot, then record success:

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
sim_capture
```

Open `$shot` with your image viewer. If it shows a boot logo or placeholder
icons, run `pause 5; sim_capture` and inspect the fresh capture. All identity
checks, captures and pauses share the 60-second screen deadline. After the
expected screen renders, require `(( SECONDS < deadline ))`, then run
`unset deadline`. On timeout, keep the records and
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
use relevant saved keyboard/language/locale keys from the global export. Observed
v0.22.5 changed keys include:

- Keyboard tips: `DidShowContinuousPathIntroduction`, `MultilingualKeyboardTip`
  and `UIKeyboardDidShowInternationalInfoIntroduction`.
- Keyboard selection: `KeyboardLastUsed` and `KeyboardsCurrentAndNext`.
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
  test "$kind" = android || return 1
  test "$guard" = "$state/guards/android" || return 1
  claim || return 1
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
  test "$kind" = android || return 1
  android_environment || return 1
  test "$guard" = "$state/guards/android" || return 1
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
  android_adb 10 exec-out screencap -p > "$shot" || return 1
  limited 5 sips -g pixelWidth -g pixelHeight "$shot"
}
```

Select an unused even console port (default 5580). Check both ports before
creating a missing AVD and again before boot; never kill a holder to free them:

```bash
android_select || exit 1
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
settings before first helper use. At that pre-helper stage, save each Pixel query
through `android_adb 10 shell`:

- `getprop persist.sys.locale` and `getprop ro.product.locale`.
- `settings get secure default_input_method` and
  `settings get secure enabled_input_methods`.
- `settings get secure show_ime_with_hard_keyboard`.

Reuse the pre-helper `$work/packages.before.txt`; do not overwrite that baseline.
Also retain the keyboard UI's original language/layout list.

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
if test "$kind" = android; then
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
if test "$kind" = android; then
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
On `DEVICE_IN_USE`, uncertain ownership, recovery warnings or ambiguity stop;
retain evidence, never borrow the holder's session name. Keep the guard through all CLI calls, teardown and native restoration;
`ad` deliberately refuses to run after its release.

For cold iOS only, **after** the preceding identity/session/claim inspection
passes and **before** first runner/app use, capture the pre-helper inventory:

```bash
if test "$kind" != android && test "$apple_boot" = cli; then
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
    test "$kind" = android || exit 1
    android_adb 30 install -t "$app" || exit 1
    ;;
  *) exit 1 ;;
esac
(set -C; printf '%s\n' "$bundle" > "$work/app.installed")
if test "$kind" = android; then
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

Before CLI Android work, check its own resolver too: [v0.22.5 SDK setup](https://github.com/callstack/agent-device/blob/95b895ff1d16d12fc9f4f1dea54712abf99dda10/packages/platform-android/src/sdk.ts)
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

## Test ordinary Japanese input

Use the original settings and package baselines captured before helper use.
Keep system language unchanged if adding a keyboard suffices. On the observed
iOS 27.2 Settings search field, Japanese – Romaji was already available:
long-press the globe with `ad 60 longpress <x> <y>` and choose it from the current
UI. On the observed Pixel API 37 Google APIs image, open Gboard Settings →
Languages → Add keyboard → Japanese → QWERTY, then select it with the globe.
Save the original layout list; do not add Japanese again if already present.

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

Restore in-session changes before close, then use plain `ad 180 close --json` and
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
and records. In a fresh Bash shell, run the discovery block, then reload only
the **definition-only** helper blocks under Guard native work, Create or reuse
the Apple devices, Create or reuse the Android device, and Check every daemon
startup. Do not rerun claim creation, initial snapshots, provisioning or boot blocks.

Fill in the token and work path retained independently by this session. Never
read the claim's current token as your expected token:

```bash
set -euo pipefail
umask 077
state="$HOME/.local/state/agent-mobile-devices"
kind=iphone  # the original retained target
guard="$state/guards/$kind"
owner='ORIGINAL_RETAINED_TOKEN'
work='/absolute/original/retained/work/path'
unset deadline
test ! -L "$state" || exit 1
test "$(stat -f %Lp "$state")" = 700 || exit 1
uuid_file "$guard/owner" || exit 1
claim || exit 1
test "$(dirname "$work")" = "$guard" || exit 1
test -d "$work" || exit 1
test ! -L "$work" || exit 1
test "$(cd "$work" && pwd -P)" = "$work" || exit 1
```

If interruption preceded CLI config creation, skip CLI reload and do not call
`ad` or rerun setup to invent a new run. Under this sequence device mutation
follows config creation: confirm from independently retained progress that none
began, then clean up only this run's verified guard/local files. If any device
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
if test "$kind" != android; then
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

1. Set `kind=iphone` or `kind=ipad` and run `sim_select`.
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
if test "$kind" = android; then
  android_adb 30 uninstall "$bundle" || exit 1
else
  sim_check || exit 1
  limited 30 xcrun simctl uninstall "$udid" "$bundle"
fi
```

A missing grant, uncertain install result, pre-existing build or unmatched
identifier means keep/report it. Requery the app inventory to verify removal.

### Guarded native shutdown

For each Apple target this run started, restore its selection with `sim_select`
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

The real home may also hold this run's artifacts in `~/.agent-device/logs`,
`~/.agent-device/apple-runner/derived` or `~/.agent-device/snapshot-source`, outside
its private state. Inspect only artifacts whose identity/paths this run recorded;
keep/report uncertain or shared files. Never sweep these caches.

After confirmed cleanup, stop any remaining daemon this run owns and verify its
exit and no host claim or pending recovery. Inspect and remove only this run's
private CLI state directory by its retained literal path. Keep all state on
uncertainty. Then remove only the work directory printed by this run
(after inspecting its contents), then release only your own claim:

```bash
claim || exit 1
test "$(dirname "$work")" = "$guard" || exit 1
test -d "$work" || exit 1
test ! -L "$work" || exit 1
rm -r -- "$work"
claim || exit 1
rm -- "$guard/owner"
rmdir "$guard"
```

Keep `iphone.udid`, `ipad.udid`, `android.avd` and `android.instance` for the next
session. Report sanitized readiness, screenshot dimensions, cleanup and any
remaining artifacts. Device setup and screenshots alone do not establish app
or physical-device testing.
