#!/usr/bin/env bash
#
# Codex SessionStart and SubagentStart hook. it sends the local Alloy the event
# kind, the thread ID, the session it belongs to, the repository name and, for a
# subagent, its type, so that Codex records can be counted by repository.
# nothing else is sent.
#
# a hook must not disturb the session: it prints nothing and always exits 0.

exec >/dev/null 2>&1

report() {
  local jq=/usr/bin/jq input event thread session kind cwd origin name="" body port

  input="$(cat)" || return
  event="$(printf '%s' "$input" | "$jq" -r '.hook_event_name // empty')" || return
  [[ "$event" == SessionStart || "$event" == SubagentStart ]] || return
  # agent_id is the subagent's own thread; session_id stays the parent's there.
  thread="$(printf '%s' "$input" | "$jq" -r 'if .hook_event_name == "SubagentStart" then .agent_id else .session_id end // empty')" || return
  session="$(printf '%s' "$input" | "$jq" -r '.session_id // empty')" || return
  kind="$(printf '%s' "$input" | "$jq" -r 'if .hook_event_name == "SubagentStart" then .agent_type // empty else empty end')" || return
  cwd="$(printf '%s' "$input" | "$jq" -r '.cwd // empty')" || return
  [[ -n "$thread" ]] || return

  if [[ -d "$cwd" ]]; then
    origin="$(GIT_OPTIONAL_LOCKS=0 git -C "$cwd" remote get-url origin)" || origin=""
    name="$(repository_name "$origin")"
  fi
  [[ -n "$name" || -n "$kind" ]] || return

  # shellcheck disable=SC2016 # the $names in the program are jq variables.
  body="$("$jq" -n -c \
    --arg event "$event" \
    --arg thread "$thread" \
    --arg session "$session" \
    --arg repository "$name" \
    --arg kind "$kind" \
    --arg time "$(date +%s)000000000" '
    def attribute($key; $value):
      if $value == "" then empty else {key: $key, value: {stringValue: $value}} end;
    {resourceLogs: [{scopeLogs: [{logRecords: [{
      timeUnixNano: $time,
      attributes: [
        attribute("event.name"; $event),
        attribute("conversation.id"; $thread),
        attribute("session.id"; $session),
        attribute("repository"; $repository),
        attribute("agent_type"; $kind)
      ]
    }]}]}]}')" || return

  # the override exists for tests. the destination stays on loopback.
  port="${AGENT_USAGE_PORT:-43180}"
  [[ "$port" =~ ^[0-9]+$ ]] || return
  printf '%s' "$body" | /usr/bin/curl --silent --noproxy '*' \
    --connect-timeout 1 --max-time 2 \
    --header 'Content-Type: application/json' --data-binary @- \
    "http://127.0.0.1:$port/v1/logs"
}

# print the lowercased last segment of a remote URL, without ".git". print
# nothing for a local path, which names a directory on this machine.
repository_name() {
  local url="$1" name
  while [[ "$url" == */ ]]; do url="${url%/}"; done
  case "$url" in
    "" | /* | .* | "~"* | file:*) return ;;
    *://*/*) ;;
    *://*) return ;;
    *)
      # the scp form, host:path. one letter before the colon is a drive.
      [[ "$url" =~ ^[^/:]{2,}: ]] || return
      ;;
  esac
  name="$(printf '%s' "${url##*[/:]}" | LC_ALL=C tr '[:upper:]' '[:lower:]')"
  name="${name%.git}"
  [[ "$name" =~ ^[a-z0-9_.-]{1,100}$ && "$name" =~ [a-z0-9] ]] || return
  printf '%s' "$name"
}

report
exit 0
