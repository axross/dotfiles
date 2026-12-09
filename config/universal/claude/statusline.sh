#!/bin/bash
#
# Claude Code status line, installed to ~/.claude/statusline.sh.
#
# A shell port of the three-line layout this machine used with ccstatusline
# v2.2.34. Values come from the status JSON on stdin, except five that it does
# not carry: git state, the compaction count and the session's cumulative token
# total (both read from the transcript), the effortLevel fallback in
# settings.json, and the usage gauge, which comes from the OAuth usage API (see
# "usage from the OAuth usage API"). Unlike ccstatusline, nothing falls back to
# transcript parsing when stdin lacks a value; the widget is hidden or shows its
# placeholder instead. The width comes only from $COLUMNS, which Claude Code
# sets on every run.
#
# Stdin schema: https://code.claude.com/docs/en/statusline
# Requires: jq 1.7+, git, curl, and macOS (`security`, `stat -f`).

set -u

input=$(cat)

IFS=$'\x1f' read -r transcript gitdir has_effort <<EOF
$(jq -r '[(.transcript_path // ""), (.cwd // .workspace.current_dir // .workspace.project_dir // ""),
          (if (.effort | type) == "object" and (.effort | has("level")) then "1" else "0" end)]
         | map(tostring) | join("\u001f")' <<<"$input")
EOF

# --- git (repository name, branch, line changes) ----------------------------

git_q() {
  GIT_OPTIONAL_LOCKS=0 git -C "$gitdir" -c core.fsmonitor= -c safe.bareRepository=explicit "$@" 2>/dev/null
}

# All three stay empty, and so hidden, outside a git work tree.
repo=
branch=
changes=  # "<insertions> <deletions>"
if [ -n "$gitdir" ] && [ -d "$gitdir" ]; then
  # Each git call costs ~25ms, so run the independent ones concurrently.
  tmp=$(mktemp -d "${TMPDIR:-/tmp}/claude-statusline.XXXXXX") || exit 1
  trap 'rm -rf "$tmp"' EXIT
  git_q rev-parse --is-inside-work-tree >"$tmp/inside" &
  git_q symbolic-ref -q HEAD >"$tmp/head" &
  git_q config --get-regexp '^remote\..*\.url$' >"$tmp/remotes" &
  git_q rev-parse --symbolic-full-name '@{upstream}' >"$tmp/tracking" &
  git_q diff --no-ext-diff --no-textconv --ignore-submodules=dirty --shortstat >"$tmp/unstaged" &
  git_q diff --no-ext-diff --no-textconv --ignore-submodules=dirty --cached --shortstat >"$tmp/staged" &
  wait

  head_ref=$(cat "$tmp/head")
  # The `upstream` remote wins; otherwise the remote of the branch the current
  # branch tracks. Remote names may contain "/", so the longest match wins.
  url=$(awk -v tracking="$(cat "$tmp/tracking")" '
    { name = substr($1, 8, length($1) - 11); sub(/^[^ ]+ /, "") }
    name == "upstream" { upstream = $0 }
    tracking ~ /^refs\/remotes\// && index(tracking, "refs/remotes/" name "/") == 1 && length(name) > length(best) {
      best = name; url = $0
    }
    END { if (upstream != "") print upstream; else if (url != "") print url }
  ' "$tmp/remotes")
  if [ -n "$url" ]; then
    name=${url%/}
    name=${name##*/}
    name=${name##*:}
    name=${name%.git}
    [ -n "$name" ] && repo=$name
  fi

  if [ "$(cat "$tmp/inside")" = true ]; then
    [ -n "$repo" ] || repo="no upstream"
    if [ -n "$head_ref" ]; then
      branch="${head_ref#refs/heads/}"
    else
      branch="($(git_q rev-parse --short HEAD))"
    fi
    changes=$(cat "$tmp/unstaged" "$tmp/staged" | awk '{
      for (i = 1; i < NF; i++) {
        if ($(i + 1) ~ /^insertion/) a += $i
        if ($(i + 1) ~ /^deletion/) d += $i
      }
    } END { printf "%d %d", a, d }')
  else
    repo=
  fi
fi

# --- transcript-derived values ----------------------------------------------

compactions=0
tokens=
if [ -n "$transcript" ]; then
  tokens=0
  if [ -f "$transcript" ]; then
    compactions=$(
      grep -F 'compact_boundary' "$transcript" | jq -nR '
        [inputs | fromjson? | objects
          | select(.type == "system" and .subtype == "compact_boundary" and .isSidechain != true)]
        | length'
    )

    # Cumulative tokens over every API call in the session. The full scan is
    # cached under the transcript's size and mtime, so it reruns only when the
    # transcript has changed.
    cache_dir="${XDG_CACHE_HOME:-$HOME/.cache}/claude-statusline"
    cache_file="$cache_dir/tokens-$(printf '%s' "$transcript" | shasum -a 256 | cut -c1-16)"
    stamp=$(stat -f '%z:%m' "$transcript")
    cached=
    [ -f "$cache_file" ] && read -r cached_stamp cached <"$cache_file"
    if [ -n "$cached" ] && [ "$cached_stamp" = "$stamp" ]; then
      tokens=$cached
    else
      # Streaming writes several records per message: count each message.id
      # once, adding only later growth in its output tokens. Once any record
      # carries a stop_reason key, only finished records count, plus a trailing
      # record that is still streaming (stop_reason null).
      tokens=$(
        grep -F '"usage"' "$transcript" | jq -nR '
          def nn: if type == "number" and . >= 0 then . else 0 end;
          def truthy: . != null and . != false and . != "" and . != 0;
          def acc($e):
            if $e.id != null and (.seen | has($e.id)) then
              ($e.out - .seen[$e.id]) as $d
              | if $d > 0 then .seen[$e.id] = $e.out | .total += $d else . end
            else
              (if $e.id != null then .seen[$e.id] = $e.out else . end)
              | .total += $e.sum
            end;
          reduce (inputs | fromjson? | objects
                  | select((.message | type) == "object" and (.message.usage | type) == "object")
                  | .message) as $m
            ({stopped: false, seen: {}, total: 0, last: null};
              (($m.usage | {out: (.output_tokens | nn),
                            sum: ([.input_tokens, .output_tokens, .cache_creation_input_tokens, .cache_read_input_tokens] | map(nn) | add)})
               + {id: ($m.id | if type == "string" and length > 0 then . else null end),
                  sr: $m.stop_reason, has_sr: ($m | has("stop_reason"))}) as $e
              | (if $e.has_sr and (.stopped | not) then .stopped = true | .seen = {} | .total = 0 else . end)
              | (if (.stopped | not) or ($e.sr | truthy) then acc($e) else . end)
              | .last = $e)
          | if .stopped and .last != null and .last.has_sr and .last.sr == null then acc(.last) else . end
          | .total'
      ) || tokens=0
      mkdir -p "$cache_dir" &&
        printf '%s %s\n' "$stamp" "$tokens" >"$cache_file.$$" &&
        mv -f "$cache_file.$$" "$cache_file"
    fi
  fi
fi

settings_file="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/settings.json"
settings_effort=
[ "$has_effort" = 0 ] && [ -f "$settings_file" ] && settings_effort=$(jq -r '.effortLevel // empty | strings' "$settings_file" 2>/dev/null)

# --- usage from the OAuth usage API -------------------------------------------
#
# The weekly limit and the monthly budget come from /api/oauth/usage, the
# endpoint ccstatusline reads. It is undocumented, so a change in its shape only
# hides the gauge. Enterprise accounts carry no weekly window, and Claude Code
# omits `rate_limits` from stdin for them, so the monthly budget is read from
# here. A detached refresh keeps the network off the render path; the render
# reads the last answer from a cache and, until one exists, falls back to
# stdin's `rate_limits`.

usage_ttl=120      # seconds before a cached answer is fetched again
usage_max_age=900  # a cached answer older than this is not shown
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

# Fetches usage once and replaces the cache, or sets the lock. The token stays
# in this function: it reaches curl through stdin, never through an argument or
# a file.
refresh_usage() {
  local now token work code retry
  now=$(date +%s)
  token=$(security find-generic-password -s "$keychain_service" -a "${USER:-$(id -un)}" -w 2>/dev/null |
    jq -r '.claudeAiOauth.accessToken // empty' 2>/dev/null)
  [ -n "$token" ] || token=$(security find-generic-password -s "$keychain_service" -w 2>/dev/null |
    jq -r '.claudeAiOauth.accessToken // empty' 2>/dev/null)
  [ -n "$token" ] || token=$(jq -r '.claudeAiOauth.accessToken // empty' \
    "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/.credentials.json" 2>/dev/null)
  if [ -z "$token" ]; then
    printf '%s\n' $((now + 300)) >"$usage_lock"
    return
  fi

  work=$(umask 077 && mktemp -d "$usage_cache_dir/fetch.XXXXXX") || return
  code=$(printf 'header = "Authorization: Bearer %s"\n' "$token" |
    curl -sS --max-time 5 --config - -H 'anthropic-beta: oauth-2025-04-20' \
      -D "$work/headers" -o "$work/body" -w '%{http_code}' \
      https://api.anthropic.com/api/oauth/usage 2>/dev/null)
  token=

  # `spend` carries minor units and an exponent; `extra_usage` is the older
  # shape of the same monthly budget. `weekly` is a percentage and `monthly`
  # holds dollars.
  if [ "$code" = 200 ] && jq -c --argjson at "$now" '
      def minor($m): if ($m | type) == "object" and ($m.amount_minor | type) == "number"
                     then $m.amount_minor / pow(10; $m.exponent // 2) else null end;
      (.spend | if type == "object" and .enabled != false then {used: minor(.used), limit: minor(.limit)} else null end) as $spend
      | (.extra_usage
          | if type == "object" and .is_enabled == true and (.monthly_limit | type) == "number" and (.used_credits | type) == "number"
            then {used: (.used_credits / pow(10; .decimal_places // 2)), limit: (.monthly_limit / pow(10; .decimal_places // 2))}
            else null end) as $extra
      | (if $spend != null and ($spend.used | type) == "number" and ($spend.limit | type) == "number" then $spend else $extra end) as $month
      | {at: $at,
         weekly: ((.seven_day.utilization? | numbers)
                  // ([.limits[]? | select(.kind == "weekly_all" and .resets_at != null) | .percent | numbers][0])),
         monthly: ($month | if . != null and .limit > 0 then . else null end)}' \
      "$work/body" >"$work/usage" 2>/dev/null && [ -s "$work/usage" ]; then
    mv -f "$work/usage" "$usage_file"
    rm -f "$usage_lock"
  else
    retry=60
    if [ "$code" = 429 ]; then
      retry=$(awk 'tolower($1) == "retry-after:" { print int($2) }' "$work/headers" 2>/dev/null)
      case $retry in '' | *[!0-9]*) retry=300 ;; esac
      [ "$retry" -lt 60 ] && retry=60
      [ "$retry" -gt 3600 ] && retry=3600
    fi
    printf '%s\n' $((now + retry)) >"$usage_lock"
  fi
  rm -rf "$work"
}

now=$(date +%s)
mkdir -p "$usage_cache_dir"
cached=$(jq -c 'select(type == "object")' "$usage_file" 2>/dev/null)
usage_at=$(jq -r '((.at? | numbers) // 0) | floor' <<<"${cached:-null}" 2>/dev/null)
usage=null
[ $((now - usage_at)) -lt "$usage_max_age" ] && usage=${cached:-null}

blocked=$(cat "$usage_lock" 2>/dev/null)
case $blocked in '' | *[!0-9]*) blocked=0 ;; esac
if [ $((now - usage_at)) -ge "$usage_ttl" ] && [ "$blocked" -le "$now" ]; then
  # Claim the lock before forking so the next render does not start a second fetch.
  printf '%s\n' $((now + 30)) >"$usage_lock"
  refresh_usage </dev/null >/dev/null 2>&1 &
fi

# --- layout and rendering -----------------------------------------------------

jq -r \
  --arg home "$HOME" \
  --arg columns "${COLUMNS:-}" \
  --arg repo "$repo" \
  --arg branch "$branch" \
  --arg changes "$changes" \
  --arg compactions "$compactions" \
  --arg tokens "$tokens" \
  --arg settings_effort "$settings_effort" \
  --argjson usage "$usage" \
  '
  # Display width, following the string-width rules ccstatusline uses closely
  # enough for this layout: East Asian wide characters and emoji take two
  # columns, combining marks none, and a VS16 emoji sequence such as ❄️ two.
  def wide:
    (. >= 4352 and . <= 4447) or (. >= 11904 and . <= 12350) or (. >= 12353 and . <= 13311)
    or (. >= 13312 and . <= 19903) or (. >= 19968 and . <= 40959) or (. >= 40960 and . <= 42191)
    or (. >= 44032 and . <= 55203) or (. >= 63744 and . <= 64255) or (. >= 65072 and . <= 65103)
    or (. >= 65280 and . <= 65376) or (. >= 65504 and . <= 65510) or (. >= 127744 and . <= 128591)
    or (. >= 128640 and . <= 128767) or (. >= 128992 and . <= 129003) or (. >= 129280 and . <= 129535)
    or (. >= 131072 and . <= 262141);
  def zero_width:
    (. >= 768 and . <= 879) or (. >= 8203 and . <= 8207) or (. >= 65024 and . <= 65039) or . == 8419;
  def clusters:
    explode | reduce .[] as $c ([];
      if length > 0 and ($c | zero_width) then .[-1] += [$c] else . + [[$c]] end);
  def cluster_width:
    if .[0] | zero_width then 0
    elif .[0] | wide then 2
    elif any(.[]; . == 65039) then 2
    else 1 end;
  def vwidth: [clusters[] | cluster_width] | add // 0;
  def rep($s): [range(0; .) | $s] | join("");

  # JavaScript toFixed rounds ties away from zero; printf would not.
  def fixed1: ((. * 10 + 0.5) | floor) as $r | "\($r / 10 | floor).\($r % 10)";
  def fixed2: ((. * 100 + 0.5) | floor) as $r
    | "\($r / 100 | floor).\($r % 100 | tostring | if length < 2 then "0" + . else . end)";
  def tokens_short:
    if . >= 999950 then (. / 1000000 | fixed1) + "M"
    elif . >= 1000 then (. / 1000 | fixed1) + "k"
    else floor | tostring end;
  def bar: ([0, ([100, .] | min)] | max) as $p | ((($p / 10) + 0.5) | floor) as $n
    | ($n | rep("▓")) + ((10 - $n) | rep("░"));

  def clock:
    if type != "number" then "0m" else
      (. / 60000 | floor) as $m | ($m / 60 | floor) as $h | ($m % 60) as $mm
      | if $m < 1 then "<1m"
        elif $h == 0 then "\($m)m"
        elif $mm == 0 then "\($h)hr"
        else "\($h)hr \($mm)m" end
    end;
  # Whole minutes from five minutes up (59m, not 59m 12s), seconds below.
  def countdown:
    if . <= 0 then "COLD"
    elif . >= 300 then "\(. / 60 | floor)m"
    else "\(floor)s" end;
  def fish($home):
    (if $home != "" and (. == $home or startswith($home + "/")) then "~" + .[($home | length):] else . end) as $p
    | [$p | split("/")[] | select(length > 0)] as $s
    | ($s | length) as $n
    | [range(0; $n) as $i | $s[$i]
        | if $i == 0 or $i == $n - 1 then . elif startswith(".") then .[0:2] else .[0:1] end]
    | (if $p | startswith("/") then "/" else "" end) + join("/");
  def effort_name:
    if type != "string" then null else
      ascii_downcase | gsub("^\\s+|\\s+$"; "")
      | if IN("low", "medium", "high", "xhigh", "max") then .
        elif test("^(?=.*[a-z0-9])[a-z0-9-]{2,20}$") then . + "?"
        else null end
    end;

  def w($text; $color): {t: "w", x: ($text // "" | tostring), c: $color};
  def sep($ch): {t: "s", ch: $ch};
  def flex: {t: "f"};

  # Colors (256-color): Claude orange 173 (closest to #D97757), gray 245,
  # violet 135, yellow 178, green 70, red 160, brightCyan 80.
  . as $d
  | ($d.model | if type == "object" then (.display_name // .id) elif type == "string" then . else null end
      | if type == "string" then sub("\\s*\\(.*\\)$"; "") else null end) as $model
  | (if ($d.effort | type) == "object" and ($d.effort | has("level")) then $d.effort.level | effort_name
     elif $settings_effort != "" then $settings_effort | effort_name
     else null end // "default") as $effort
  # Before the first API response there is no usage yet; show an empty gauge.
  | ($d.context_window
      | if type != "object" then 0 | bar else
          (.context_window_size | if type == "number" and . > 0 then . else 200000 end) as $size
          | (.current_usage
              | if type == "object" then [.input_tokens, .cache_creation_input_tokens, .cache_read_input_tokens] | map(numbers) | add // 0
                elif type == "number" then .
                else null end) as $cu
          | ($cu // (.used_percentage | if type == "number" then . / 100 * $size else null end))
          | if . == null then 0 | bar else . / $size * 100 | bar end
        end) as $context
  # The glyph tracks the share of the TTL left, and the text takes the
  # color of the glyph: green 70, yellow 178, red 160.
  | ($d.prompt_cache
      | if type != "object" or .caching_observed == false then {x: "n/a", c: 80} else
          (if .warm == false then 0
           elif (.expires_at | type) == "number" then .expires_at - now
           else null end) as $rem
          | if $rem == null then {x: "n/a", c: 80} else
              ({"5m": 300, "1h": 3600}[.ttl | tostring] // 300) as $ttl
              | (if $rem <= 0 then {g: "❄️", c: 80}
                 else ($rem / ($ttl - 5)) as $p
                   | if $p > 0.5 then {g: "🟢", c: 70}
                     elif $p > 0.2 then {g: "🟡", c: 178}
                     else {g: "🔴", c: 160} end
                 end)
              | {x: (.g + " " + ($rem | countdown)), c}
            end
        end) as $cache_timer
  | ($d.prompt_cache.recache_tokens_if_cold? | if type == "number" then tokens_short else null end) as $cache_if_cold
  | ($d.cost.total_cost_usd? | if type == "string" then tonumber? else . end
      | if type == "number" then "$" + fixed2 else null end) as $cost
  # The weekly limit, else the monthly budget (an enterprise account has no
  # weekly window). The OAuth usage answer wins; the `rate_limits` on stdin covers
  # the time before the first fetch lands.
  | (($usage.weekly | numbers) // ($d.rate_limits.seven_day.used_percentage? | numbers) // null) as $week_pct
  | ($usage.monthly
      | if type == "object" then {pct: (.used / .limit * 100), used, limit}
        else ($d.rate_limits.spend_limit?
              | if type == "object" and (.used_percentage | type) == "number"
                then {pct: .used_percentage, used: .used_usd?, limit: .limit_usd?} else null end)
        end) as $month
  # A list of widgets: the monthly amount greys the decimal point and cents of
  # the used amount.
  | (def gauge: ([0, ([100, .] | min)] | max) | (bar + " " + fixed1 + "%");
     if $week_pct != null then [w($week_pct | gauge; 173)]
     elif $month != null then
       if ($month.used | type) == "number" and ($month.limit | type) == "number"
       then ($month.used | fixed2 | split(".")) as [$whole, $cents]
         | [w(($month.pct | bar) + " $" + $whole; 173), w("." + $cents; 245), w("/\($month.limit | floor)"; 173)]
       else [w(($month.pct | bar) + " " + ($month.pct | fixed1) + "%"; 173)] end
     else [] end) as $weekly
  | ($columns | if test("^[0-9]+$") then [0, (tonumber - 5)] | max else null end) as $width

  | [
      [w($d.session_name | if type == "string" and . != "" then . else "Untitled" end; 173), sep(" "), w("("; 245), w($d.session_id; 245), w(")"; 245), sep("-"),
       w($d.cost.total_duration_ms? | clock; 245)],
      [w($d.cwd | if type == "string" and . != "" then fish($home) else null end; null),
       flex,
       # <repo>/r/h/<branch> imitates the refs/heads/<branch> of `git show-ref`; a detached HEAD is no head.
       w($repo; null), w(if $branch == "" then "" elif ($branch | startswith("(")) then "/" else "/r/h/" end; 245),
       w($branch; null), sep(" "), (if $changes == "" then []
        else ($changes | split(" ")) as [$added, $deleted]
          | [w("("; 245), w("+\($added)"; 70), w(","; 245), w("-\($deleted)"; 160), w(")"; 245)] end)[]],
      [w($model; 173), sep(" "), w($effort; 245), sep("|"), w($context; 245), sep(" "),
       w("↻ \($compactions)"; 245), sep("|"), w($cache_timer.x; $cache_timer.c), sep("-"), w($cache_if_cold; 245),
       sep("|"), w($tokens | if . == "" then null else tonumber | tokens_short end; 173), sep(" "),
       w("("; 245), w($cost; 245), w(")"; 245), flex, $weekly[]]
    ][]

  # Separators: a separator is kept only when a widget with content precedes
  # it, looking back past other separators and empty widgets but not past a
  # flex. A non-spacing separator before an empty widget blocks the look-back;
  # a spacing one is replaced by the new separator.
  | map(if .t == "s" then
          (.ch // "|") as $ch
          | . + {x: ({"|": " | ", " ": " ", ",": ", ", "-": " - "}[$ch] // $ch),
                 sp: (($ch | gsub("\\s"; "")) == ""), c: 59}
        else . end)
  | . as $items
  | def look($j; $crossed; $follows; $replaces):
      if $j < 0 then null else $items[$j] as $p
        | if $p.t == "s" then
            if ($crossed | not) then look($j - 1; false; true; $replaces)
            elif ($p.sp | not) then null
            else look($j - 1; true; $follows; true) end
          elif $p.t == "f" then null
          elif ($p.x | length) > 0 then {follows: $follows, replaces: $replaces}
          else look($j - 1; true; $follows; $replaces) end
      end;
    def drop_trailing_spacing: if length > 0 and .[-1].t == "s" and .[-1].sp then .[:-1] | drop_trailing_spacing else . end;
    # Trailing separators go, and so does a trailing flex, whose padding would
    # only fill the line with blanks.
    def drop_trailing_seps: if length > 0 and (.[-1].t == "s" or .[-1].t == "f") then .[:-1] | drop_trailing_seps else . end;
    reduce range(0; $items | length) as $i ([];
      $items[$i] as $it
      | if $it.t == "s" then
          look($i - 1; false; false; false) as $r
          | if $r == null then .
            else (if $r.replaces and ($r.follows | not) then drop_trailing_spacing else . end) + [$it] end
        elif $it.t == "f" then . + [$it]
        elif ($it.x | length) > 0 then . + [$it]
        else . end)
  | drop_trailing_seps
  | if $width == null then
      . as $e | [range(0; length) as $i | $e[$i]
        | select((.t == "s" and .sp and (($i > 0 and $e[$i - 1].t == "f") or ($e[$i + 1].t? == "f"))) | not)]
    else . end
  | select(length > 0)

  # Flex separators share the free width; without a known width each one
  # renders as a gray " | ".
  | (if $width != null and any(.[]; .t == "f") then
       (reduce .[] as $e ([[]]; if $e.t == "f" then . + [[]] else .[-1] += [$e] end)) as $parts
       | ($parts | length - 1) as $nflex
       | ([0, $width - ([$parts[][] | .x | vwidth] | add // 0)] | max) as $free
       | [range(0; $parts | length) as $i
           | $parts[$i][],
             (if $i < $nflex then
                {x: (($free / $nflex | floor) + (if $i < ($free % $nflex) then 1 else 0 end) | rep(" ")), c: null}
              else empty end)]
     else
       map(if .t == "f" then {x: " | ", c: "90", sgr: true} else . end)
     end) as $segments

  | ($segments | map(.x) | join("")) as $plain
  | select(($plain | gsub("^\\s+|\\s+$"; "")) != "")
  | def open: if .c == null then "" elif .sgr then "\u001b[\(.c)m" else "\u001b[38;5;\(.c)m" end;
    def close: if .c == null then "" else "\u001b[39m" end;
    ($segments | map(open + .x + close) | join("")) as $line
    | if $width != null and ($plain | vwidth) > $width then
        if $width <= 3 then $width | rep(".")
        else
          # Cut at the last cluster that fits, then append "...".
          ($width - 3) as $target
          | (reduce $segments[] as $s ({out: "", w: 0, done: false};
              if .done then . else
                .out += ($s | open)
                | reduce ($s.x | clusters[]) as $cl (.;
                    if .done then .
                    elif .w + ($cl | cluster_width) > $target then .done = true
                    else .out += ($cl | implode) | .w += ($cl | cluster_width) end)
                | if .done then . else .out += ($s | close) end
              end)) | .out + "..."
        end
      else $line end
  | "\u001b[0m" + gsub(" "; " ")
  ' <<<"$input"
