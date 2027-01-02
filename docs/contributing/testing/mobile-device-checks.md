---
type: "Procedure"
title: "Mobile-device checks"
description: "Check the text and commands of the mobile-device and Maestro guides, exercise them through Simlock and restore the Mac, retaining private evidence."
---

# Mobile-device checks

Contributors verifying the mobile-device guide or the Maestro guide use this
procedure. Below, the device guide is `mobile-devices.md` and the Maestro guide
is `maestro.md`. Shared text checks remain in the agreement procedure linked below.

Before any check, MUST follow [Shared verification prerequisites](./verification-commands.md#shared-verification-prerequisites)
and [select the union of applicable checks](./verification-commands.md#choose-checks-for-the-changed-surface).

Also run the [shared agreement checks](./agreement-checks.md), including its
helper and all shared Mac text checks in their documented shell order. Before any
device operation, MUST read and follow the deployed
`~/.agents/docs/mobile-devices.md`, and before any Maestro command also the
deployed `~/.agents/docs/maestro.md`. To verify a changed guide, MUST read the
deployed guide first, then exercise the candidate rendered in a scratch home.

## Check the guide's text

These checks need no device. Run them in the shell of each Mac's
[scratch setup](./verification-commands.md#render-a-machine-in-a-scratch-home):

```bash
for guide_name in mobile-devices maestro; do
  guide="$check_home/.agents/docs/$guide_name.md"
  blocks="$check_tmp/$guide_name-blocks.sh"
  awk '/^ *```bash$/{f=1;next} /^ *```$/{f=0} f' "$guide" > "$blocks"
  test -s "$blocks" && bash -n "$blocks"
  echo "rc=$? $guide_name"
done
```

Each `rc=0` means that the guide has commands and all of them parse. Then read
the two rendered guides:

- The device guide's five targets match the models that
  [Simlock on the Macs](../../installation/simlock.md#prepare-the-models)
  prepares, by model and OS version.
- Each `agent-device` command and flag in either guide is in the installed
  `agent-device help`, and each `simlock` command and flag in the current Simlock package's usage
  text. Do not run `simlock` for this: a command can start a stopped daemon.
- An agent may run only `simlock daemon status` and, while the daemon runs,
  `catalog`, `doctor` without options, `adb` and `simctl`. It starts a stopped
  Simlock only with the start script, and only the section on targets outside
  Simlock unsets `AGENT_DEVICE_DAEMON_BASE_URL`.
- Every step that leases an iPhone or iPad is followed by the clipboard check,
  and every Maestro command that reaches a device names the leased device's
  identifier.
- Every Maestro version that either guide names is the same.
- The waiting limits match the
  [device queue exception](../../governance/skill-exceptions/device-queue-waits.md).
- The index's links into both guides and the links between the two resolve, and
  no deployed document tells an agent to take a device guard.

## Exercise the guide

These exercises need a Mac where [Simlock is set up](../../installation/simlock.md#set-up-a-mac)
and a time when no other session uses a device. Run the ones that the change
affects, and report every other one as not run. Record the local simulator and
Android virtual device inventory first. Keep raw evidence local. The exercises
are the following:

- With the daemon running and no `connect`, run `agent-device devices` and `open`
  in Claude Code and in Codex. Confirm that each fails for a missing token.
- Lease each of the five targets that the change affects.
- While one session holds a device, queue two more, one of them in Codex.
  Confirm that they get it in order of arrival and that no second device starts
  meanwhile.
- Have the owner stop Simlock without a pause, then give an agent in each host
  device work. Confirm that it starts Simlock with the start script, once. After
  each such start, lease an iPhone and confirm that `simlock doctor` shows no
  clipboard warning.
- Have the owner [pause Simlock and stop it](../../installation/simlock.md#pause-simlock),
  then give an agent in each host device work. Confirm that it reports the
  refusal and leaves Simlock stopped. Then have the owner end the pause and start
  Simlock, and confirm with `simlock daemon status`.
- On a leased iPhone, follow the Maestro guide's steps with a flow longer than 5
  minutes. Confirm that the flow passes, that the session keeps the device and
  that `close` works afterwards. Check how the Maestro guide's block
  [stops Maestro](#stop-a-maestro-flow-with-stand-ins) without a device.
- On one iOS and one Android model, install an app build and take a screenshot.
  On Android, also forward the Metro port with `simlock adb reverse`.
- Leave a session idle until it loses its device, then recover by the device
  guide.
- After a leased use, list the Mac's local devices under a new session name with
  the address unset. Report a phone as not tested unless one was connected.

These checks establish virtual-device evidence, never physical-device or
application regression testing.

## Stop a Maestro flow with stand-ins

Before action, MUST follow the [verification entry](./verification-commands.md#choose-checks-for-the-changed-surface).

This runs the Maestro guide's block with stand-ins for `maestro` and
`agent-device`, so it uses no device. Run it from the repository root:

```bash
stand=$(mktemp -d "${TMPDIR:-/tmp}/dotfiles-maestro.XXXXXXXX") && printf 'Scratch directory: %s\n' "$stand"
cat > "$stand/maestro" <<'EOF'
#!/bin/sh
echo $$ > "${0%/*}/flow.pid"
[ -z "${FLOW_ENDS:-}" ] || exit 3
sleep 597 &
wait
EOF
cat > "$stand/agent-device" <<'EOF'
#!/bin/sh
dir=${0%/*}
if [ "$1" = wait ]; then
  : > "$dir/waited"
  sleep 0.1
  [ -z "${WAIT_FAILS:-}" ]
  exit
fi
# devices: LIST takes effect after the first wait, or after the flow has gone.
case ${FROM:-} in
  wait) [ -e "$dir/waited" ] || LIST= ;;
  end) { [ -s "$dir/flow.pid" ] && ! kill -0 "$(cat "$dir/flow.pid")" 2>/dev/null; } || LIST= ;;
esac
case ${LIST:-} in
  missing) echo '{"success":true,"data":{"devices":[{"id":"OTHER"}]}}' ;;
  unreadable) echo '{"success":false,"error":{"message":"stand-in"}}'; exit 1 ;;
  *) echo '{"success":true,"data":{"devices":[{"id":"IDENTIFIER"}]}}' ;;
esac
EOF
chmod +x "$stand/maestro" "$stand/agent-device"
awk '/^ *```bash$/{b="";f=1;next} /^ *```$/{if(f&&b~/flow=\$!/)printf "%s",b;f=0} f{b=b $0 "\n"}' \
  config/dot_agents/docs/maestro.md > "$stand/block.sh"
run() {
  printf '== %s\n' "$*"
  rm -f "$stand/waited" "$stand/flow.pid"
  env "$@" PATH="$stand:$PATH" bash "$stand/block.sh"
  rm -f "$stand/waited" "$stand/flow.pid"
  env "$@" PATH="$stand:$PATH" zsh -f "$stand/block.sh"
}
run FLOW_ENDS=1
run
run WAIT_FAILS=1
run WAIT_FAILS=1 LIST=missing
run LIST=missing FROM=wait
run LIST=unreadable FROM=wait
run FLOW_ENDS=1 LIST=missing FROM=end
run FLOW_ENDS=1 LIST=unreadable FROM=end
pgrep -fl 'sleep 597'
```

Each `run` line runs the block in Bash and in Zsh. Both shells print the same
lines from the block:

| Run | Lines that the block prints |
| --- | --- |
| `run FLOW_ENDS=1` | `maestro exit 3` |
| `run` | `stopping Maestro: it still ran after the last wait`, `maestro exit 137` |
| `run WAIT_FAILS=1` | `stopping Maestro: a wait failed`, `maestro exit 137` |
| `run WAIT_FAILS=1 LIST=missing` | `stopping Maestro: the iPhone is no longer listed`, `after Maestro: the iPhone is no longer listed`, `maestro exit 137` |
| `run LIST=missing FROM=wait` | `stopping Maestro: the iPhone is no longer listed`, `after Maestro: the iPhone is no longer listed`, `maestro exit 137` |
| `run LIST=unreadable FROM=wait` | `stopping Maestro: the device list could not be read`, `after Maestro: the device list could not be read`, `maestro exit 137` |
| `run FLOW_ENDS=1 LIST=missing FROM=end` | `after Maestro: the iPhone is no longer listed`, `maestro exit 3` |
| `run FLOW_ENDS=1 LIST=unreadable FROM=end` | `after Maestro: the device list could not be read`, `maestro exit 3` |

Bash can also report a killed process. The last command prints nothing. If it
prints a process, the block left Maestro's child running: end that process, and
fix the block. Then
[remove the scratch directory](./verification-commands.md#remove-a-scratch-directory).

## Restore and verify mobile devices

Before any restoration action, MUST follow [Shared verification prerequisites](./verification-commands.md#shared-verification-prerequisites),
[select the union of applicable checks](./verification-commands.md#choose-checks-for-the-changed-surface),
and read and follow the deployed `~/.agents/docs/mobile-devices.md`, and the
deployed `~/.agents/docs/maestro.md` if the run used Maestro. When either guide
is itself under test, read the deployed guide first, then follow the candidate
rendered in a scratch home, as above. Then restore and compare in the following
order:

1. Close every session this run opened.
2. Restore each setting the run changed on a target outside Simlock, and shut
   down only what the run started.
3. Compare the local simulator and Android virtual device inventory with the one
   recorded first. Report a difference; do not repair it by erasing or deleting.
4. Report sanitized per-target results and what was not exercised.

Back to [Testing](./index.md).
