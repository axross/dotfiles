#!/bin/bash
# The one way to start Simlock. A login service cannot do it: launchd may not
# read DeviceHub's settings, so Simlock could not turn the clipboard sync off.
# Run this from a terminal app that may. A running daemon stays as it is.
set -euo pipefail
# only macOS's own commands, whatever the caller's PATH holds.
PATH=/usr/bin:/bin

refuse() {
  echo "simlock start: not started: $*" >&2
  exit 1
}

service="$HOME/Library/LaunchAgents/com.callstack.simlock.worker.plist"
if [ -e "$service" ] || [ -L "$service" ]; then
  refuse "the old login service file exists: $service. The owner switches this Mac first, as the Simlock page of the dotfiles repository says."
fi

pause="$HOME/.simlock/paused"
if [ -e "$pause" ] || [ -L "$pause" ]; then
  refuse "Simlock is paused: $pause exists. Wait until the owner removes it."
fi

if [ -n "${SSH_CONNECTION-}${SSH_CLIENT-}${SSH_TTY-}" ]; then
  refuse "this is an SSH session, where the clipboard sync cannot be turned off. Start it from a terminal app on this Mac."
fi

preferences="$HOME/Library/Containers/com.apple.dt.Devices/Data/Library/Preferences/com.apple.dt.Devices.plist"
# macOS can hold the read while it asks for a permission, and it has no
# "timeout" command, so "read" sets the 10-second limit. A read that ends writes
# a line, so an empty answer means that the limit passed.
answer=
read -r -t 10 answer < <(
  exec </dev/null 2>/dev/null
  LC_ALL=C cat "$preferences" 2>&1 >/dev/null && echo readable || echo failed
) || true
case $answer in
  readable) ;;
  *'No such file or directory')
    refuse "DeviceHub has no settings file yet: $preferences. Open DeviceHub once, then run this again."
    ;;
  *)
    # the end of "cat"'s error line says why it failed.
    why=${answer##*: }
    refuse "DeviceHub's settings could not be read (${why:-no answer within 10 seconds}), so the clipboard sync might stay on: $preferences. Do not allow a macOS permission request for this. Start it from a terminal app that may read the file, or ask the owner."
    ;;
esac

installs="$HOME/.local/share/mise/installs"
node="$installs/node/latest/bin/node"
cli="$installs/npm-simlock/latest/node_modules/simlock/dist/cli/main.js"
if [ ! -x "$node" ] || [ ! -f "$cli" ]; then
  refuse "Node or Simlock is missing under $installs. Install the mise tools first."
fi

sdk="$HOME/Library/Android/sdk"
user="$(id -un)"
tmpdir="$(getconf DARWIN_USER_TEMP_DIR)"
cd "$HOME"
# Nothing else of the caller's reaches Simlock. launchd gave the first line's
# variables to the old login service by itself; that service set the rest.
# JAVA_HOME holds the version that the mise configuration pins.
exec env -i HOME="$HOME" USER="$user" LOGNAME="$user" TMPDIR="$tmpdir" \
  SIMLOCK_HOME="$HOME/.simlock" \
  PATH="$installs/node/latest/bin:$sdk/cmdline-tools/latest/bin:$sdk/platform-tools:$sdk/emulator:/opt/homebrew/bin:/opt/homebrew/sbin:/usr/bin:/bin:/usr/sbin:/sbin" \
  ANDROID_HOME="$sdk" \
  JAVA_HOME="$installs/java/openjdk-20.0.2" \
  "$node" "$cli" daemon start
