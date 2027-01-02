---
type: "Procedure"
title: "Claude checks"
description: "Check rendered Claude settings, the session-start hook, the monthly budget script and the tui-panes, agent-usage and rex-sessions mods in isolated state."
---

# Claude checks

Contributors use this guide to check rendered Claude settings, the session-start
hook, the monthly budget script, the
[tui-panes mod](../../claude-code-mod.md), the agent-usage mod of
[agent usage telemetry](../../agent-usage-telemetry.md) and the rex-sessions mod
in isolated state.
Select only the applicable operations below; other platform and configuration checks
are selected separately through [verification selection](./verification-commands.md#choose-checks-for-the-changed-surface).

## Claude settings, hooks and budget script

Before action, MUST follow the [verification entry](./verification-commands.md#choose-checks-for-the-changed-surface).

Validate rendered JSON with `jq empty` and each script with `bash -n`. For each
profile, list the rendered allowlist's artifact tools and compare the sorted
result with the eighteen names that [Agent Sessions](../ai-agents/sessions.md#visual-deliverables)
records; no other `mcp__claude-artifacts__` entry may appear. The comparison
prints no difference and `allowlist rc=0` when the list matches:

```bash
expected=$(printf 'mcp__claude-artifacts__%s\n' \
  copy_asset copy_file create_from_type describe_capabilities describe_type \
  edit_version get_artifact guide list_artifacts list_files list_types \
  publish_files publish_version read_artifact read_asset read_comments \
  read_file upload_asset | sort)
actual=$(jq -r '.permissions.allow[] | select(startswith("mcp__claude-artifacts__"))' \
  "$check_home/.claude/settings.json" | sort)
diff <(printf '%s\n' "$expected") <(printf '%s\n' "$actual"); echo "allowlist rc=$?"
```

Compare the session allowlist with the five names below. `start_session` remains
subject to the host's approval. Expect `session allowlist rc=0`:

```bash
expected=$(printf 'mcp__plugin_rex-sessions_rex-sessions__%s\n' \
  accept_assignment list_sessions read_message release_session send_message | sort)
actual=$(jq -r '.permissions.allow[] | select(test("rex-sessions"))' \
  "$check_home/.claude/settings.json" | sort)
diff <(printf '%s\n' "$expected") <(printf '%s\n' "$actual"); echo "session allowlist rc=$?"
```

On each profile, compare the `rex-sessions` mod's server command with the Codex
entry. Both must use the full path to mise's own `node` under the rendered home.
Expect `.local/share/mise/installs/node/latest/bin/node` there, or
`AppData/Local/mise/installs/node/latest/node.exe` on `axpc`. Check the single
argument and the 90-minute timeout in milliseconds as well:

```bash
jq -e '.mcpServers["rex-sessions"] |
  select(.args == ["${CLAUDE_PLUGIN_ROOT}/../../../.agents/bin/rex-sessions.mjs"]
    and .timeout == 5400000) | .command' "$check_home/.claude/mods/rex-sessions/.mcp.json"
```

Then read the values that load [the mod](../../claude-code-mod.md) and the
`rex-sessions` mod:

```bash
jq -c '{env: (.env | with_entries(select(.key | test("TASKS|TODO_TOOLS|PLUGIN_DIRS")))), theme, statusLine: has("statusLine")}' \
  "$check_home/.claude/settings.json"
```

On `pbmb` it prints:

```text
{"env":{"CLAUDE_CODE_ENABLE_TASKS":"0","CLAUDE_CODE_ENABLE_TODO_TOOLS":"1","CLAUDE_CODE_PLUGIN_DIRS":"~/.claude/mods/tui-panes:~/.claude/mods/rex-sessions"},"theme":"custom:tui-panes:dark","statusLine":false}
```

On `axmb` and `axpc`, `CLAUDE_CODE_PLUGIN_DIRS` lists a third mod:
`~/.claude/mods/tui-panes:~/.claude/mods/rex-sessions:~/.claude/mods/agent-usage`
in a `darwin` render, and the same three paths joined by `;` in a `windows`
render.

On `axmb` and `axpc`, `jq .env` of the rendered settings also lists the telemetry
variables, with the four content-logging ones at `0` and both endpoints on
`127.0.0.1`. On `pbmb`, `env` has the mod's three variables and the
agent-device address only.

`jq -r .env.AGENT_DEVICE_DAEMON_BASE_URL "$check_home/.claude/settings.json"`
prints `http://127.0.0.1:4701/v1/agent-device` in an `axmb` or `pbmb` render and
`null` in an `axpc` render.

Check the `SessionStart` hooks. The third one gives Claude the
[task list instruction](../../claude-code-mod.md#why-a-hook-asks-for-the-list):

```bash
jq -c '.hooks.SessionStart | {hooks: length, matchers: map(has("matcher")) | any, shell: .[2].hooks[0].shell}' \
  "$check_home/.claude/settings.json"
bash -c "$(jq -r '.hooks.SessionStart[2].hooks[0].command' "$check_home/.claude/settings.json")"; echo "task hook rc=$?"
```

The first line is `{"hooks":3,"matchers":false,"shell":null}` in a `darwin`
render and has `"shell":"bash"` in a `windows` one. Then come the instruction, as
the mod's page quotes it, and `task hook rc=0`. Whether Claude follows it shows
only in a real session.

Verify a shell or hook change in a new shell or harness session with isolated
state: a syntax check does not show that a hook finds mise or `jq` on the `PATH`
Claude exports. Before executing the rendered monthly budget script, MUST prepare
the isolated fixture runtime with the following steps:

1. Clear inherited values with `env -i`, set `HOME` and `CLAUDE_CONFIG_DIR` to
   scratch locations, and set `XDG_CONFIG_HOME`, `XDG_CACHE_HOME` and `TMPDIR`
   to scratch locations.
2. Use synthetic credentials and fixture paths only. Remove credential
   environment values and isolate `CLAUDE_SECURESTORAGE_CONFIG_DIR` too.
3. Enforce runtime isolation. It MUST prevent host keychain access, real
   `security` execution, real credential reads and outbound network access,
   including background children. Use controlled, non-forwarding fixture
   implementations of `security` and `curl` that cannot obtain credentials or
   make requests, and enforce isolation against host credential stores and
   network access. A scratch `HOME` alone does not isolate the macOS keychain.
4. Stop before execution if these controls cannot be established. Report the
   fixture unchecked and retain syntax-only evidence.
5. Print any fixture scratch directory when creating it and retain it through
   the last dependent check. Use a timeout, stop verified remaining fixture
   children before cleanup, and follow [scratch cleanup](./verification-commands.md#remove-a-scratch-directory)
   even after failure.
6. Run the rendered script with synthetic answers, including the failing ones,
   only inside that isolated runtime, as below.

The script is deployed to the Macs only, so run the fixture on a Mac against a
`darwin` render, in the shell that ran the
[scratch setup and apply](./verification-commands.md#render-a-machine-in-a-scratch-home).
First create the stand-ins and check that they are what the script will find:

```bash
budget_tmp=$(mktemp -d "${TMPDIR:-/tmp}/dotfiles-budget.XXXXXXXX") &&
  printf 'Scratch directory: %s\n' "$budget_tmp"
mkdir -p "$budget_tmp/bin"
cat >"$budget_tmp/bin/security" <<'EOF'
#!/bin/bash
[ -e "$FIXTURE/no-credential" ] && exit 44
echo '{"claudeAiOauth":{"accessToken":"fixture-token"}}'
EOF
cat >"$budget_tmp/bin/curl" <<'EOF'
#!/bin/bash
# forwards nothing; answers from the case's files, and only if the token came on stdin
grep -q 'Bearer fixture-token' || exit 1
printf '%s\n' "$*" >>"$FIXTURE/arguments"
while [ $# -gt 0 ]; do
  case $1 in
    -D) : >"$2" ;;
    -o) cp "$FIXTURE/body" "$2" ;;
  esac
  shift
done
cat "$FIXTURE/code"
EOF
chmod +x "$budget_tmp/bin/security" "$budget_tmp/bin/curl"
env -i HOME="$budget_tmp" PATH="$budget_tmp/bin:/usr/bin:/bin" \
  /bin/bash -c 'command -v security; command -v curl' </dev/null
```

Stop unless both printed paths are the two stand-ins under `$budget_tmp/bin`.
`HOME` and the empty standard input are part of the isolation: macOS's Bash
reads `~/.bashrc` for a `-c` command when its input is a socket, as an agent's
shell can be.
Then run the cases in the same shell:

```bash
budget_case() {  # name, HTTP status, body, and optionally no-credential
  local dir="$budget_tmp/$1" out rc
  mkdir -p "$dir/home" "$dir/cache" "$dir/tmp"
  printf '%s' "$2" >"$dir/code"
  printf '%s' "$3" >"$dir/body"
  [ "${4:-}" != no-credential ] || : >"$dir/no-credential"
  out=$(env -i PATH="$budget_tmp/bin:/usr/bin:/bin" HOME="$dir/home" \
    CLAUDE_CONFIG_DIR="$dir/home/.claude" XDG_CONFIG_HOME="$dir/home/.config" \
    XDG_CACHE_HOME="$dir/cache" TMPDIR="$dir/tmp" FIXTURE="$dir" \
    /bin/bash "$check_home/.claude/monthly-budget.sh")
  rc=$?
  printf '%s: rc=%s [%s]\n' "$1" "$rc" "$out"
}
spend='{"spend":{"enabled":true,"used":{"amount_minor":4200,"exponent":2},"limit":{"amount_minor":10000,"exponent":2}}}'
extra='{"extra_usage":{"is_enabled":true,"monthly_limit":10000,"used_credits":1234,"decimal_places":2}}'
budget_case spend 200 "$spend"
budget_case extra 200 "$extra"
budget_case no-credential 200 "$spend" no-credential
budget_case failed 500 ''
budget_case unknown 200 '{"something":1}'
grep -rl --exclude-dir=bin fixture-token "$budget_tmp"; echo "token search rc=$?"
```

Every case prints `rc=0`. The brackets hold:

| Case | Printed |
| --- | --- |
| `spend` | `{"used":42,"limit":100}` |
| `extra` | `{"used":12.34,"limit":100}` |
| `no-credential`, `failed`, `unknown` | nothing |

The token search lists no file and prints `token search rc=1`: the token is in no
argument or cache file, and the printed lines above show that it is in no output.
These cases cover the two answer shapes and the failures. A change to the cache,
the lock or the `Retry-After` handling adds a case for it, ageing the `at` value
in a case's `cache/claude-statusline/usage-*.json` where needed. The stand-ins do
not show what the real endpoint or keychain answers.

For the session-start hook, run it with `CLAUDE_ENV_FILE` pointing at a temporary
file: it must exit 0, and a second run must not add a second line. A scratch
`HOME` works; print its path when you create it, as [Remove a scratch
directory](./verification-commands.md#remove-a-scratch-directory) says. With mise
2026.12.6 on `axmb` on 2026-12-14, the hook exited 0 twice and wrote the shims
activation line once under `env -i` with a scratch `HOME`, scratch `MISE_*_DIR`
values, `MISE_OFFLINE=1`, stdin from `/dev/null` and a working directory outside
the scratch home, with the old `~/mise.toml` layout and with the new
`~/.config/mise/config.toml` one. Run it that way, with a timeout, so the real
mise state stays untouched, and stop any process still running from the scratch
directory (`pgrep -f` with its path) before
[removing it](./verification-commands.md#remove-a-scratch-directory), because `timeout` does not reach
orphaned children.

## Claude mod

Before action, MUST follow the [verification entry](./verification-commands.md#choose-checks-for-the-changed-surface).

Run these against a rendered copy of each mod that the change touches: the source
folder's manifest folder is `dot_claude-plugin`, which Claude Code does not read,
`agent-usage` also renders its core from a template, and `rex-sessions` renders
its `hooks/contract.mjs` from the MCP server's module and its `.mcp.json` from
the machine's path of mise's `node`. A mod's files are the
same on every machine that receives it, that path aside, so one rendered `axmb`
home is enough;
`pbmb` has no `agent-usage`. Some changes to a mod also need the
[native Windows test run](#native-windows-tests-of-a-mod). In the shell that ran the
[scratch setup and apply](./verification-commands.md#render-a-machine-in-a-scratch-home):

```bash
mod="$check_home/.claude/mods/tui-panes" # or .../mods/agent-usage, .../mods/rex-sessions
CLAUDE_CONFIG_DIR="$check_tmp/claude-config" claude plugin validate "$mod"; echo "validate rc=$?"
CLAUDE_CONFIG_DIR="$check_tmp/claude-config" claude plugin test "$mod"; echo "test rc=$?"
```

Both print `rc=0`, and the tests report `0 fail`. Validation of each mod passes
with one warning, for the missing author, as observed in Claude Code 2.1.354 for
`tui-panes` and `agent-usage` and in 2.1.358 for `rex-sessions`.
Validation also lists what the plugin directory would refuse (no README or license), which
concerns publishing; these mods are not published. Report the `claude --version`
that ran them. A change to the rules that `agent-usage` shares with the Codex
hook also takes the [agent usage telemetry](./tool-checks.md#agent-usage-telemetry)
checks.

`claude plugin validate` does not report type errors. A type check needs `tsc`
(TypeScript 5.4 or later), which this repository does not declare; follow the
machine agreement's [rules](../../../config/dot_agents/AGENTS.md.tmpl), section
"Installing Tools", before installing it. Without it, report type errors as
unchecked. Claude Code writes the mod API's types when a session loads a mod from
a folder passed with `--plugin-dir`, so use a copy:

1. Copy the rendered mod, so that the type files stay out of the rendered home:

   ```bash
   mkdir -p "$check_tmp/typed" && cp -R "$mod" "$check_tmp/typed/"
   ```

2. From the checkout, start a session on the copy and leave it with `/exit`
   without sending a prompt:

   ```bash
   claude --plugin-dir "$check_tmp/typed/${mod##*/}"
   ```

3. Confirm that the copy now has `tsconfig.json` and `.claude-plugin/types/`,
   then run:

   ```bash
   tsc -p "$check_tmp/typed/${mod##*/}"; echo "tsc rc=$?"
   ```

   A clean run prints only `tsc rc=0`. If the files were not written, report type
   errors as unchecked.

The tests answer for the engine from memory. For `tui-panes`, what Claude Code
itself draws, the keys and clicks, and the width rules in
[the mod's situation table](../../claude-code-mod.md#when-it-opens-by-itself)
show only in a real session, started on a copy as in step 2 with
`--settings '{"theme":"custom:tui-panes:dark","env":{"CLAUDE_CODE_ENABLE_TASKS":"0","CLAUDE_CODE_ENABLE_TODO_TOOLS":"1"}}'`. Report what was not tried there
as unchecked. A render on a substituted OS is not evidence of behavior on
Windows.

### Native Windows tests of a mod

A change to `tui-panes` that touches its test host, a test's own file hook, or
how the mod builds, lists or reads file paths also needs its tests run natively
on `axpc`. A change to `agent-usage` needs that run when it touches any of these:

- the mod's test host
- a test's own file hook
- how the mod builds, lists or reads file paths
- how the rules that the mod shares with the Codex hook do so

A change to `rex-sessions` needs that run when it touches the mod's test host, a
test's own file hook, or how the mod builds, lists or reads file paths.

Other changes to a mod need no native run of these tests. Claude Code
2.1.357 on `axpc` rewrote a path before the hooks saw it, to one with a drive
letter and backslashes, so a test that passes on a Mac can fail there. Without
access to `axpc`, report the Windows tests as unchecked.

For `agent-usage`, a pass on `axpc` does not show that the mod's Windows rules
work, because its tests always present the machine as a Mac. Of the Windows rules
it shares with the Codex hook, `tests/agent-usage/` covers only PowerShell paths
and finding `git` and `gh`. The others, and the mod's own Windows branches, are
checked, if at all, only by [real sessions](../../agent-usage-telemetry.md#live-checks).

The run uses a temporary copy and applies nothing to a real home. `MOD` below is
`tui-panes`, `agent-usage` or `rex-sessions`, and `NAME` is a name of your choice. Run steps 5
and 6 after a failure too.

1. Render and apply `axpc`
   [in a scratch home](./verification-commands.md#render-a-machine-in-a-scratch-home),
   with `machine=axpc` and `target_os=windows`.
2. Open a session on `axpc` with `rex -S axpc new SESSION_NAME --json`, and name
   it as [Rex naming](../../../config/dot_agents/docs/rex-naming.md.tmpl) sets
   out (deployed as `~/.agents/docs/rex-naming.md`). In that session, check that
   the name is free, because a copy into an existing directory lands inside it
   and the old copy is tested too:

   ```powershell
   Test-Path "$HOME\AppData\Local\Temp\NAME", "$HOME\AppData\Local\Temp\NAME-config"
   ```

   Expect `False` twice. Otherwise choose another name.
3. In the shell that ran the render, copy the mod to `axpc`:

   ```bash
   rex cp -r "$check_home/.claude/mods/MOD" axpc:AppData/Local/Temp/NAME
   ```

4. In the session on `axpc`, run the tests with a scratch configuration
   directory:

   ```powershell
   $env:CLAUDE_CONFIG_DIR = "$HOME\AppData\Local\Temp\NAME-config"
   New-Item -ItemType Directory $env:CLAUDE_CONFIG_DIR | Out-Null
   claude --version
   claude plugin test "$HOME\AppData\Local\Temp\NAME"; "test rc=$LASTEXITCODE"
   ```

   Expect `0 fail` and `test rc=0`.
5. Remove both directories on `axpc`:

   ```powershell
   Remove-Item -Recurse -Force "$HOME\AppData\Local\Temp\NAME", "$HOME\AppData\Local\Temp\NAME-config"
   Test-Path "$HOME\AppData\Local\Temp\NAME", "$HOME\AppData\Local\Temp\NAME-config"
   ```

   Expect `False` twice.
6. Close the session with `rex -S axpc session kill SESSION_ID`, using the ID
   that step 2 printed, and [remove the scratch
   home](./verification-commands.md#remove-a-scratch-directory).

Back to [Testing](./index.md).
