---
type: "Procedure"
title: "Maestro"
description: "Run Maestro flows on a leased iPhone and assess Android Maestro without a device."
---

# Maestro

Read [Shared mobile devices](./mobile-devices.md) before this guide. It owns the
following, also for Maestro:

- [session names](./mobile-devices.md#name-your-session), and how to replace a
  word in capitals in a command;
- [leasing a device](./mobile-devices.md#one-use) and
  [waiting for one](./mobile-devices.md#waiting-for-a-device);
- [recovery from errors](./mobile-devices.md#errors-and-recovery);
- [returning the device](./mobile-devices.md#one-use);
- [the rules that always hold](./mobile-devices.md#always).

In Codex, run Maestro with escalated permissions from the first call too. The
rest of what the device guide says about
[the Codex sandbox](./mobile-devices.md#codex-runs-these-commands-outside-its-sandbox)
applies to it. Maestro under Codex has not been tried.

## Maestro flows

Run Maestro only on an iPhone that you leased as in
[One use](./mobile-devices.md#one-use), with the Maestro that the app repository
provides. If the repository provides none, stop and report that, and install
nothing. For Android, see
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
only. For these runs, it replaces the rule to
[ask first for a device outside the five](./mobile-devices.md#targets). It
allows no command of your own on such a device, and no Android run. Run no other
Maestro command that picks or lists devices, such as `hierarchy`,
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
  this Mac can carry the same model name.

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
     lease again as in [Errors and recovery](./mobile-devices.md#errors-and-recovery), then read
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
   it, lease again as in [Errors and recovery](./mobile-devices.md#errors-and-recovery) and read the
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
   runs. When Maestro ends early, the last wait delays this step by at most a
   minute. If you lost your iPhone, do not run `close`, which does not give back
   a replacement device. Run the `connect --force` command of
   [Errors and recovery](./mobile-devices.md#errors-and-recovery) instead, and lease again only to
   run the flow again. If you did not lose your iPhone, run:

   ```bash
   agent-device close
   ```

The limit of 15 minutes for [one use](./mobile-devices.md#one-use) applies to Maestro too, and counts
from your `open`. If minutes passed before the block, lower its 14 by as many.

## Assess Android Maestro without a device

**Do not run Maestro on Android, even for a trial.** Static inspection of
Maestro 2.14.0 shows that discovery can contact other devices before Maestro
compares serials.

Maestro 2.14.0 also writes ADB server port 5038 into its code beside 5037, on
three paths:

- the Android probe of a run with `--host` and no port;
- a `--host` run that names neither a port nor a device;
- the search for a named emulator.

The first two use it only when the usual search finds no device. 5038 is also
the default port of Simlock's own ADB server. So Maestro can reach Simlock's
server without naming the leased emulator, and a server on that port does not
isolate a run. An iPhone run that this guide allows uses none of the three.

Assess the proposal using local files alone. Do not run the mobile tools,
even to query daemon status. Do not contact a device or service.
Do not acquire a lease.

Follow the checks below in order. Reject the proposal at the first unsafe
or unresolved path. Report the stage and code path. Explain the conflict or
gap without private data. Keep tokens private and follow [Always](./mobile-devices.md#always)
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

Require a work cutoff before the [one-use limit](./mobile-devices.md#one-use) to leave time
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
