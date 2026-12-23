#!/usr/bin/env bash
#
# Owner commands for agent usage telemetry on macOS:
#
#   agent-usage.sh register     start Alloy now and at every login
#   agent-usage.sh start        start a registered Alloy again
#   agent-usage.sh stop         stop it until the next start or login
#   agent-usage.sh status       say whether it is registered and running
#   agent-usage.sh unregister   stop it and remove the login item
#   agent-usage.sh hook-add     add the Codex hook to hooks.json
#   agent-usage.sh hook-remove  remove that hook again
#
# hook-add and hook-remove take another hooks.json as an optional argument.
# "run" is what the LaunchAgent calls.

set -euo pipefail

label=local.agent-usage-alloy
config="$HOME/.config/alloy/config.alloy"
credential="$HOME/.config/alloy/grafana-cloud.json"
definition="$HOME/.config/alloy/$label.plist"
installed="$HOME/Library/LaunchAgents/$label.plist"
state="$HOME/.local/state/alloy"
alloy=/opt/homebrew/opt/grafana-alloy/bin/alloy
jq=/usr/bin/jq
domain="gui/$(id -u)"

fail() {
  printf 'agent-usage: %s\n' "$1" >&2
  exit 1
}

# Say why the credential file cannot be used, without printing anything in it.
credential_problem() {
  if [[ ! -f "$credential" ]]; then
    echo "$credential does not exist"
  elif [[ "$(stat -f %Lp "$credential")" != [46]00 ]]; then
    echo "$credential is readable by others; run chmod 600 on it"
  elif ! "$jq" -e '[.endpoint, .instance_id, .token] | all(type == "string" and length > 0)' "$credential" >/dev/null 2>&1; then
    echo "$credential is not JSON with endpoint, instance_id and token strings"
  elif ! "$jq" -e '.endpoint | startswith("https://")' "$credential" >/dev/null 2>&1; then
    echo "the endpoint in $credential does not start with https://"
  fi
}

require_ready() {
  local problem
  problem="$(credential_problem)"
  [[ -z "$problem" ]] || fail "$problem"
  [[ -x "$alloy" ]] || fail "$alloy is missing; install it with brew install grafana-alloy"
  [[ -f "$config" ]] || fail "$config is missing; apply the dotfiles first"
}

loaded() {
  launchctl print "$domain/$label" >/dev/null 2>&1
}

load() {
  if loaded; then
    launchctl kickstart "$domain/$label"
  else
    launchctl bootstrap "$domain" "$installed"
  fi
}

# bootout can return before the job is gone, and a load would then race it.
unload() {
  loaded || return 0
  launchctl bootout "$domain/$label" || true
  local attempt
  for ((attempt = 0; attempt < 50; attempt++)); do
    loaded || return 0
    sleep 0.2
  done
  fail "$label is still loaded 10 seconds after launchctl bootout"
}

run() {
  local problem
  problem="$(credential_problem)"
  if [[ -n "$problem" ]]; then
    # Exit 0 so that launchd does not restart it in a loop.
    printf 'agent-usage: not starting Alloy: %s\n' "$problem" >&2
    exit 0
  fi
  exec "$alloy" run "$config" \
    --disable-reporting \
    --storage.path="$state/data" \
    --server.http.listen-addr=127.0.0.1:43181
}

status() {
  if [[ -f "$installed" ]]; then
    echo "registered: yes ($installed)"
  else
    echo "registered: no"
  fi
  if /usr/bin/curl --silent --fail --noproxy '*' --max-time 2 http://127.0.0.1:43181/-/ready >/dev/null; then
    echo "running: yes"
  else
    echo "running: no (log: $state/alloy.log)"
  fi
}

# Rewrite hooks.json with the given jq program. Other entries stay as they are,
# and the previous file is kept next to it.
edit_hooks() {
  local program="$1" file="$2" command updated temporary mode=600
  command="/bin/bash '$HOME/.codex/hooks/report-repository.sh'"

  [[ ! -L "$file" ]] || fail "$file is a symbolic link; not editing it"
  if [[ -e "$file" ]]; then
    "$jq" -e -s 'length == 1 and (.[0] | type == "object")' "$file" >/dev/null 2>&1 ||
      fail "$file is not a JSON object; not editing it"
    updated="$("$jq" --arg command "$command" "$program" "$file")" ||
      fail "$file does not have the expected shape; not editing it"
    # shellcheck disable=SC2016 # $updated is a jq variable.
    if "$jq" -e --argjson updated "$updated" '. == $updated' "$file" >/dev/null; then
      echo "$file already is as wanted"
      return
    fi
    mode="$(stat -f %Lp "$file")"
    cp -p "$file" "$file.agent-usage.bak"
  else
    updated="$("$jq" -n --arg command "$command" "{} | $program")"
    if [[ "$("$jq" -c . <<<"$updated")" == "{}" ]]; then
      echo "$file does not exist"
      return
    fi
    mkdir -p "$(dirname "$file")"
  fi

  temporary="$(mktemp "$file.XXXXXX")"
  trap 'rm -f "$temporary"' EXIT
  printf '%s\n' "$updated" >"$temporary"
  chmod "$mode" "$temporary"
  mv -f "$temporary" "$file"
  trap - EXIT
  echo "updated $file"
}

# Both programs act only on handlers whose command is exactly ours. Appending
# after existing entries keeps the positions that Codex's hook trust is keyed by.
# shellcheck disable=SC2016
add_program='
  def mine: .type == "command" and .command == $command;
  if has("hooks") and (.hooks | type) != "object" then error("hooks") else . end
  | reduce ("SessionStart", "SubagentStart") as $event (.;
      if (.hooks[$event] // [] | type) != "array" then error($event)
      elif any(.hooks[$event][]?.hooks[]?; mine) then .
      else .hooks[$event] += [{hooks: [{type: "command", command: $command, timeout: 5}]}]
      end)'

# shellcheck disable=SC2016
remove_program='
  def mine: .type == "command" and .command == $command;
  reduce ("SessionStart", "SubagentStart") as $event (.;
    if any(.hooks[$event]?[]?.hooks[]?; mine) then
      .hooks[$event] |= [.[]
        | if any(.hooks[]?; mine)
          then (.hooks |= map(select(mine | not))) | select(.hooks | length > 0)
          else . end]
      | if (.hooks[$event] | length) == 0 then del(.hooks[$event]) else . end
    else . end)'

default_hooks="${CODEX_HOME:-$HOME/.codex}/hooks.json"

case "${1:-}" in
  register)
    require_ready
    [[ -f "$definition" ]] || fail "$definition is missing; apply the dotfiles first"
    mkdir -p "$state" "$(dirname "$installed")"
    unload
    cp "$definition" "$installed"
    load
    ;;
  start)
    require_ready
    [[ -f "$installed" ]] || fail "not registered; run agent-usage.sh register"
    load
    ;;
  stop) unload ;;
  status) status ;;
  unregister)
    unload
    rm -f "$installed"
    ;;
  run) run ;;
  hook-add)
    edit_hooks "$add_program" "${2:-$default_hooks}"
    echo "Codex asks you to trust the new hook the next time it starts."
    ;;
  hook-remove) edit_hooks "$remove_program" "${2:-$default_hooks}" ;;
  *)
    echo "usage: agent-usage.sh register|start|stop|status|unregister|hook-add|hook-remove" >&2
    exit 2
    ;;
esac
