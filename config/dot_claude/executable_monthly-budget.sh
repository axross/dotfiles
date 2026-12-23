#!/bin/bash
#
# monthly budget reader, installed to ~/.claude/monthly-budget.sh on macOS and
# run by the tui-panes mod (mods/tui-panes).
#
# prints one line, {"used":<dollars>,"limit":<dollars>}, from an answer of
# /api/oauth/usage at most 15 minutes old, and otherwise nothing. enterprise
# accounts carry no weekly window, so their spend is read from this endpoint,
# which ccstatusline reads too. it is undocumented, so a change in its shape
# only hides the figure. an answer older than two minutes is fetched again
# within this run, unless the lock says to wait.
#
# requires jq, curl, security and shasum.

set -u

usage_ttl=120      # seconds before a cached answer is fetched again
usage_max_age=900  # a cached answer older than this is not shown
request_timeout=5
# seconds that the lock holds off the next fetch, by what happened.
claim_wait=30
no_token_wait=300
failure_wait=60
rate_limit_wait=300
rate_limit_max_wait=3600
usage_cache_dir="${XDG_CACHE_HOME:-$HOME/.cache}/claude-statusline"

# Claude Code keeps each config dir's credentials under its own keychain
# service: the plain name, plus a hash of the config dir when one is set.
keychain_service="Claude Code-credentials"
keychain_dir=${CLAUDE_SECURESTORAGE_CONFIG_DIR-${CLAUDE_CONFIG_DIR:-}}
[ -n "$keychain_dir" ] &&
  keychain_service="$keychain_service-$(printf '%s' "$keychain_dir" | shasum -a 256 | cut -c1-8)"
usage_key=$(printf '%s' "$keychain_service" | shasum -a 256 | cut -c1-16)
usage_file="$usage_cache_dir/usage-$usage_key.json"
usage_lock="$usage_cache_dir/usage-$usage_key.lock"  # holds the epoch before which no fetch starts

work=
trap '[ -z "$work" ] || rm -rf "$work"' EXIT

# fetches usage once and replaces the cache, or sets the lock. the token stays
# in this function: it reaches curl through stdin, never through an argument or
# a file.
refresh_usage() {
  local now token code retry
  now=$(date +%s)
  token=$(security find-generic-password -s "$keychain_service" -a "${USER:-$(id -un)}" -w 2>/dev/null |
    jq -r '.claudeAiOauth.accessToken // empty' 2>/dev/null)
  [ -n "$token" ] || token=$(security find-generic-password -s "$keychain_service" -w 2>/dev/null |
    jq -r '.claudeAiOauth.accessToken // empty' 2>/dev/null)
  [ -n "$token" ] || token=$(jq -r '.claudeAiOauth.accessToken // empty' \
    "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/.credentials.json" 2>/dev/null)
  if [ -z "$token" ]; then
    printf '%s\n' $((now + no_token_wait)) >"$usage_lock"
    return
  fi

  work=$(umask 077 && mktemp -d "$usage_cache_dir/fetch.XXXXXX") || return
  code=$(printf 'header = "Authorization: Bearer %s"\n' "$token" |
    curl -sS --max-time "$request_timeout" --config - -H 'anthropic-beta: oauth-2025-04-20' \
      -D "$work/headers" -o "$work/body" -w '%{http_code}' \
      https://api.anthropic.com/api/oauth/usage 2>/dev/null)
  token=

  # `spend` carries minor units and an exponent; `extra_usage` is the older
  # shape of the same monthly budget. `monthly` holds dollars. an answer of
  # neither shape, with no weekly window either, is cached as no budget.
  if [ "$code" = 200 ] && jq -c --argjson at "$now" '
      def minor($m): if ($m | type) == "object" and ($m.amount_minor | type) == "number"
                     then $m.amount_minor / pow(10; $m.exponent // 2) else null end;
      (.spend | if type == "object" and .enabled != false then {used: minor(.used), limit: minor(.limit)} else null end) as $spend
      | (.extra_usage
          | if type == "object" and .is_enabled == true and (.monthly_limit | type) == "number" and (.used_credits | type) == "number"
            then {used: (.used_credits / pow(10; .decimal_places // 2)), limit: (.monthly_limit / pow(10; .decimal_places // 2))}
            else null end) as $extra
      | (if $spend != null and ($spend.used | type) == "number" and ($spend.limit | type) == "number" then $spend else $extra end) as $month
      | {at: $at, monthly: ($month | if . != null and .limit > 0 then . else null end)}' \
      "$work/body" >"$work/usage" 2>/dev/null && [ -s "$work/usage" ]; then
    mv -f "$work/usage" "$usage_file"
    rm -f "$usage_lock"
  else
    retry=$failure_wait
    if [ "$code" = 429 ]; then
      retry=$(awk 'tolower($1) == "retry-after:" { print int($2) }' "$work/headers" 2>/dev/null)
      case $retry in '' | *[!0-9]*) retry=$rate_limit_wait ;; esac
      [ "$retry" -lt "$failure_wait" ] && retry=$failure_wait
      [ "$retry" -gt "$rate_limit_max_wait" ] && retry=$rate_limit_max_wait
    fi
    printf '%s\n' $((now + retry)) >"$usage_lock"
  fi
}

# the seconds since the cached answer was fetched; a missing one reads as old.
usage_age() {
  local at
  at=$(jq -r '((.at? | numbers) // 0) | floor' "$usage_file" 2>/dev/null)
  case $at in '' | *[!0-9]*) at=0 ;; esac
  printf '%s\n' $(($(date +%s) - at))
}

mkdir -p "$usage_cache_dir" || exit 0

blocked=$(cat "$usage_lock" 2>/dev/null)
case $blocked in '' | *[!0-9]*) blocked=0 ;; esac
now=$(date +%s)
if [ "$(usage_age)" -ge "$usage_ttl" ] && [ "$blocked" -le "$now" ]; then
  # claim the lock first so that another session does not start a second fetch.
  printf '%s\n' $((now + claim_wait)) >"$usage_lock"
  refresh_usage </dev/null
fi

if [ "$(usage_age)" -le "$usage_max_age" ]; then
  jq -c '.monthly | objects
    | select((.used | type) == "number" and (.limit | type) == "number" and .limit > 0)
    | {used, limit}' "$usage_file" 2>/dev/null
fi
exit 0
