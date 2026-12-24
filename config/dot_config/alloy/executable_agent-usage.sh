#!/usr/bin/env bash
#
# owner commands for agent usage telemetry on macOS:
#
#   agent-usage.sh register     start Alloy and the issue job, now and at
#                               every login
#   agent-usage.sh start        start the registered jobs again
#   agent-usage.sh stop         stop them until the next start or login
#   agent-usage.sh status       say whether they are registered and running
#   agent-usage.sh unregister   stop them and remove the login items
#   agent-usage.sh hook-add     add the Codex hooks to hooks.json
#   agent-usage.sh hook-remove  remove those hooks again
#
# hook-add and hook-remove take another hooks.json as an optional argument.
# "run" is what Alloy's LaunchAgent calls.

set -euo pipefail

label=local.agent-usage-alloy
# the issue job, which sends which sessions worked on which issue.
tasks_label=local.agent-usage-tasks
config="$HOME/.config/alloy/config.alloy"
credential="$HOME/.config/alloy/grafana-cloud.json"
tasks_script="$HOME/.config/alloy/agent-usage-tasks.mjs"
agents="$HOME/Library/LaunchAgents"
state="$HOME/.local/state/alloy"
# mise's Node by its full path. "latest" stays the same path at every update.
node="$HOME/.local/share/mise/installs/node/latest/bin/node"
alloy=/opt/homebrew/opt/grafana-alloy/bin/alloy
jq=/usr/bin/jq
domain="gui/$(id -u)"

fail() {
  printf 'agent-usage: %s\n' "$1" >&2
  exit 1
}

# say why the credential file cannot be used, without printing anything in it.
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

# each of the following takes a job's label.
is_loaded() {
  launchctl print "$domain/$1" >/dev/null 2>&1
}

load() {
  if is_loaded "$1"; then
    launchctl kickstart "$domain/$1"
  else
    launchctl bootstrap "$domain" "$agents/$1.plist"
  fi
}

# bootout can return before the job is gone, and a load would then race it.
unload() {
  is_loaded "$1" || return 0
  launchctl bootout "$domain/$1" || true
  local attempt
  for ((attempt = 0; attempt < 50; attempt++)); do
    is_loaded "$1" || return 0
    sleep 0.2
  done
  fail "$1 is still loaded 10 seconds after launchctl bootout"
}

# everything is checked before the first job is touched.
register() {
  require_ready
  local name jobs=("$label" "$tasks_label")
  for name in "${jobs[@]}"; do
    [[ -f "$HOME/.config/alloy/$name.plist" ]] ||
      fail "$HOME/.config/alloy/$name.plist is missing; apply the dotfiles first"
  done
  [[ -f "$tasks_script" ]] || fail "$tasks_script is missing; apply the dotfiles first"
  # only the issue job needs Node, so Alloy is registered without it.
  if [[ ! -x "$node" ]]; then
    printf 'agent-usage: not registering the issue job: %s is missing; install Node with mise, then register again\n' "$node" >&2
    jobs=("$label")
  fi
  mkdir -p "$state" "$agents"
  for name in "${jobs[@]}"; do
    unload "$name"
    cp "$HOME/.config/alloy/$name.plist" "$agents/$name.plist"
    load "$name"
  done
}

start() {
  require_ready
  [[ -f "$agents/$label.plist" ]] || fail "not registered; run agent-usage.sh register"
  load "$label"
  if [[ -f "$agents/$tasks_label.plist" ]]; then
    load "$tasks_label"
  else
    echo "the issue job is not registered; run agent-usage.sh register"
  fi
}

run() {
  local problem
  problem="$(credential_problem)"
  if [[ -n "$problem" ]]; then
    # exit 0 so that launchd does not restart it in a loop.
    printf 'agent-usage: not starting Alloy: %s\n' "$problem" >&2
    exit 0
  fi
  exec "$alloy" run "$config" \
    --disable-reporting \
    --storage.path="$state/data" \
    --server.http.listen-addr=127.0.0.1:43181
}

status() {
  if [[ -f "$agents/$label.plist" ]]; then
    echo "registered: yes ($agents/$label.plist)"
  else
    echo "registered: no"
  fi
  if /usr/bin/curl --silent --fail --noproxy '*' --max-time 2 http://127.0.0.1:43181/-/ready >/dev/null; then
    echo "running: yes"
  else
    echo "running: no (log: $state/alloy.log)"
  fi
  if [[ ! -f "$agents/$tasks_label.plist" ]]; then
    echo "issue job: not registered"
  elif is_loaded "$tasks_label"; then
    echo "issue job: loaded, every 15 minutes (log: $state/tasks.log)"
  else
    echo "issue job: registered, stopped"
  fi
}

# the handlers that hook-add appends, in order, each with its event.
hook_entries() {
  local repository usage
  repository="/bin/bash '$HOME/.codex/hooks/report-repository.sh'"
  # Codex's trust holds as long as this text does. a missing Node or script must
  # neither fail the hook nor print anything into the session.
  usage="'$node' '$HOME/.codex/hooks/report-usage.mjs' >/dev/null 2>&1 || true"
  # shellcheck disable=SC2016 # the $names in the program are jq variables.
  "$jq" -n --arg repository "$repository" --arg usage "$usage" '
    def entry($event; $handler): {event: $event, handler: ({type: "command"} + $handler)};
    [
      (("SessionStart", "SubagentStart") as $event | entry($event; {command: $repository, timeout: 5})),
      (("Stop", "SubagentStop", "SessionStart") as $event | entry($event; {command: $usage, async: true})),
      (("Interrupt", "SessionEnd") as $event | entry($event; {command: $usage, timeout: 3}))
    ]'
}

# rewrite hooks.json with the given jq program. other entries stay as they are,
# and the previous file is kept next to it.
edit_hooks() {
  local program="$1" file="$2" entries updated temporary mode=600
  entries="$(hook_entries)"

  [[ ! -L "$file" ]] || fail "$file is a symbolic link; not editing it"
  if [[ -e "$file" ]]; then
    "$jq" -e -s 'length == 1 and (.[0] | type == "object")' "$file" >/dev/null 2>&1 ||
      fail "$file is not a JSON object; not editing it"
    updated="$("$jq" --argjson entries "$entries" "$program" "$file")" ||
      fail "$file does not have the expected shape; not editing it"
    # shellcheck disable=SC2016 # $updated is a jq variable.
    if "$jq" -e --argjson updated "$updated" '. == $updated' "$file" >/dev/null; then
      echo "$file already is as wanted"
      return
    fi
    mode="$(stat -f %Lp "$file")"
    cp -p "$file" "$file.agent-usage.bak"
  else
    updated="$("$jq" -n --argjson entries "$entries" "{} | $program")"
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

# both programs act only on handlers whose command is exactly ours. appending
# after existing entries keeps the positions that Codex's hook trust is keyed by.
# shellcheck disable=SC2016
add_program='
  def is_mine($command): .type == "command" and .command == $command;
  if has("hooks") and (.hooks | type) != "object" then error("hooks") else . end
  | reduce $entries[] as $entry (.;
      $entry.event as $event
      | if (.hooks[$event] // [] | type) != "array" then error($event)
        elif any(.hooks[$event][]?.hooks[]?; is_mine($entry.handler.command)) then .
        else .hooks[$event] += [{hooks: [$entry.handler]}]
        end)'

# shellcheck disable=SC2016
remove_program='
  def is_mine($command): .type == "command" and .command == $command;
  reduce $entries[] as $entry (.;
    $entry.event as $event
    | $entry.handler.command as $command
    | if any(.hooks[$event]?[]?.hooks[]?; is_mine($command)) then
        .hooks[$event] |= [.[]
          | if any(.hooks[]?; is_mine($command))
            then (.hooks |= map(select(is_mine($command) | not))) | select(.hooks | length > 0)
            else . end]
        | if (.hooks[$event] | length) == 0 then del(.hooks[$event]) else . end
      else . end)'

default_hooks="${CODEX_HOME:-$HOME/.codex}/hooks.json"

case "${1:-}" in
  register) register ;;
  start) start ;;
  stop)
    unload "$label"
    unload "$tasks_label"
    ;;
  status) status ;;
  unregister)
    for name in "$label" "$tasks_label"; do
      unload "$name"
      rm -f "$agents/$name.plist"
    done
    ;;
  run) run ;;
  hook-add)
    edit_hooks "$add_program" "${2:-$default_hooks}"
    echo "Codex asks you to trust the new hooks the next time it starts."
    ;;
  hook-remove) edit_hooks "$remove_program" "${2:-$default_hooks}" ;;
  *)
    echo "usage: agent-usage.sh register|start|stop|status|unregister|hook-add|hook-remove" >&2
    exit 2
    ;;
esac
