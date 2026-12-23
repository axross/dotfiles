---
type: "Architecture"
title: "Agent usage telemetry"
description: "What Claude Code and Codex usage the private machines send to Grafana Cloud, how Alloy reduces it first, and how to set up, check and remove it."
---

# Agent usage telemetry

`axmb` and `axpc` send a reduced record of Claude Code and Codex activity to
Grafana Cloud, for dashboards about token cost, repositories and what the agents
do. `pbmb`, the work Mac, receives no telemetry setting, no Alloy
configuration, no hook and no Alloy package.

## Data flow

1. Claude Code and Codex send OTLP logs over HTTP to `127.0.0.1:43180`. Claude
   Code's settings and Codex's `[otel]` table set that address, and both tools'
   prompt and response logging is off.
2. Grafana Alloy listens there and nowhere else. It removes everything from each
   record, then writes back an allowlist of fields.
3. Alloy sends the result over TLS to the Grafana Cloud OTLP endpoint named in
   the [credential file](#the-credential-file). Grafana Cloud stores it in Loki.

`~/.config/alloy/config.alloy`, rendered from
[`config.alloy.tmpl`](../config/dot_config/alloy/config.alloy.tmpl), holds the
allowlist and the classification rules. Redaction happens on the machine, so a
record that the rules do not allow never reaches the network. Alloy's own usage
reporting is off, and its own web page listens on `127.0.0.1:43181`.

Claude Code adds the repository name to its records itself. Codex does not, so
a [hook](../config/dot_codex/hooks/executable_report-repository.sh) sends one
`codex.thread_repository` record when a session or subagent starts. It carries
the thread ID, the repository name, the subagent type and the time. Match it to
other Codex records by `session_id`. The hook sends nothing when it has neither
a repository nor a subagent type to report.

Only two values become Loki index labels:

| Label | Value |
| --- | --- |
| `service_name` | `agent-usage-claude-code` or `agent-usage-codex` |
| `service_instance_id` | The machine name |

The log line is the event name, and every other field is attached to it as
structured metadata.

## What leaves the machine

| Records | Fields |
| --- | --- |
| Every record | `event_name`, `agent`, `machine`, `session_id`, `record_id` where the event has a request, call or sequence number, `model`, `effort`, `tool_version` and, where known, `repository` and `duration_ms` |
| Usage | `input_tokens` (uncached input only), `cache_read_tokens`, `cache_write_tokens`, `output_tokens`, `reasoning_tokens`, `cost_usd`, `query_source`, `ttft_ms` |
| Tool result | `tool_name`, `action`, `program`, `success`, `wrapper`, `mcp_server`, `mcp_tool` |
| Tool decision | `tool_name`, `decision`, `decision_source` |
| Skills and subagents | `skill_name`, `subagent_type` |
| Failed API requests | `status_code` |
| Claude Code compaction and hooks | `compaction_trigger`, `pre_tokens`, `post_tokens`, `success`, `hook_event`, `num_blocking` |

The events behind these rows are Claude Code's `api_request`, `api_error`,
`tool_result`, `tool_decision`, `skill_activated`, `subagent_completed`,
`compaction` and `hook_execution_complete`, and Codex's `sse_event` (completed
responses only), `turn_cost`, `tool_result`, `tool_decision`,
`skill_invocation`, `api_request` and `websocket_connect` (failures only). Every
other event is dropped, and so is an attribute that is not listed, including one
that a later tool version adds.

Prompts, responses, tool output, edited content, error messages, command text,
arguments, file paths, URLs, email addresses and account identifiers are not
sent. Some names are, and a name can say something about your work: repository,
MCP server and tool, skill and subagent names, and `program`, the file name of a
command that no rule classifies, such as a script of your own.

The two tools do send more than this to Alloy on loopback, including command
text and file paths. Any process on the machine can also post to that port, and
what it posts goes through the same allowlist.

### Reading the usage fields

- Total input is `input_tokens` plus `cache_read_tokens` plus
  `cache_write_tokens`.
- `cost_usd` is the tool's own estimate. Claude Code reports it on each API
  request; Codex reports it in `codex.turn_cost`, and when it reports none, only
  token counts are available.
- `success` for a Codex shell command comes from the exit code in the result's
  header, because Codex marks every command as successful. It is `unknown` when
  the result has no exit code, as for a command that is still running.
- A record with `wrapper` set to `true` is Codex's `exec` tool, which wraps
  other calls. Leave it out when counting tool use.
- Count tool use from result records. A tool decision record says whether a
  call was allowed, not that it ran.

## Action names

Every tool result has one `action`, named `area.verb`. Tools other than the
shell are named from one table for both agents, for example `Read` is
`file.read`, `Grep` is `code.search` and `Edit` and `apply_patch` are
`file.edit`. MCP tools are `mcp.call`. A tool that is not in the table is
`other` and keeps its `tool_name`.

A shell command often runs several programs, so the one with the largest effect
names it. Alloy first opens `bash -c`, `sh -c`, `zsh -c`, `pwsh -Command` and
`cmd /c` wrappers, then removes heredoc bodies, quoted text and comments before
matching.

| Order | Kind | Actions |
| --- | --- | --- |
| 1 | Publish | `git.push`, `github.pr.create`, `.merge`, `.comment`, `.review`, `.update`, `github.issue.create`, `.comment`, `.update`, `github.gist.create`, `github.release.publish`, `github.workflow.run`, `github.repo.update`, `github.api.write`, `package.publish`, `container.push`, `app.deploy`, `http.write` |
| 2 | Commit | `git.commit` |
| 3 | Delete or change | `git.add`, `.checkout`, `.reset`, `.merge`, `.rebase`, `.cherry-pick`, `.revert`, `.stash`, `.pull`, `.fetch`, `.clone`, `.worktree`, `.branch`, `.delete`, `.change`, `github.api.graphql`, `file.delete`, `.move`, `.copy`, `.create`, `.link`, `.chmod`, `.edit`, `.write`, `package.install`, `.remove`, `config.apply`, `.edit`, `container.run`, `infra.apply`, `process.kill`, `service.control`, `code.format` |
| 4 | Test or build | `test.run`, `build.run`, `lint.run` |
| 5 | Unclassified | `other`, with `program` |
| 6 | Inspect | `git.inspect`, `code.search`, `github.pr.view`, `.list`, `.diff`, `.checks`, `github.issue.view`, `.list`, `github.run.view`, `github.search`, `github.api.read`, `github.inspect`, `package.inspect`, `config.inspect`, `container.inspect`, `infra.inspect`, `process.inspect`, `system.inspect`, `file.list`, `http.read` |
| 7 | Read | `file.read` |
| 8 | Shell only | `shell.builtin`, such as `cd` or an assignment on its own |

A script or `make` target named `deploy`, `publish` or `release` counts as
publishing by its name alone, because what it runs is not read. A script name
that ends in `:check` or `:dry-run` does not count, a name such as `deploy-docs`
does not match, and bare `pnpm deploy` is a pnpm command that publishes nothing.
A deploy tool's `deploy` or `publish`, and `publish` of `npm`, `pnpm`, `yarn` or
`cargo`, are not counted as publishing with `--dry-run`; `git push --dry-run` and
a script run with `--dry-run` still are.

`unparsed` marks a shell call whose command could not be read at all, for
example when a tool cut the JSON that holds it. When only the start of a command
can be read, as after an unbalanced quote or a construct that the rules cannot
follow, the action is the publish, commit, delete, change, test or build action
that the start shows, and otherwise `other`.

`program` is sent only with `other`, and only for a plain command: every line is
plain characters and quoted strings that close on their line. A command gets no
`program` when it has, for example, a heredoc, a substitution, parentheses or
braces, a line continuation, a quoted `-c` script, an option on a prefix such as
`sudo`, a `#` that could start a comment, or, in PowerShell, a variable
assignment. So many commands have an empty `program`. The name is at most 32 letters, digits, `.`, `_` and `-`. The rules
are patterns, not a shell parser, so an unusual command can get a less specific
action.

A command substitution inside double quotes sets the action like one without
them: `url="$(gh pr create)"` is `github.pr.create`, and
`x="$(acmectl run)"; cat notes.txt` is `other`. The other words of the string
set no action. This does not reach a string that holds more than three
substitutions, or backticks in a string that also holds other text: what runs
there is removed with the quoted text. Of a substitution written over several
lines, at most eight lines are read, and none after a line that holds
parentheses.

## Set up a machine

Do these steps on `axmb` or `axpc`. An apply places the files and starts
nothing.

1. [Apply the dotfiles](./installation/install-command.md), then install Alloy
   with [Homebrew](./installation/homebrew.md) or
   [WinGet](./installation/winget.md). Do not start the service that either
   package offers.
2. In Grafana Cloud, create an access policy for this machine with only the
   `logs:write` scope, and a token for it.
3. [Create the credential file](#the-credential-file).
4. Register Alloy, which also starts it now and at every later login:

   ```sh
   ~/.config/alloy/agent-usage.sh register
   ```

   ```powershell
   pwsh -NoProfile -File "$HOME\.config\alloy\agent-usage.ps1" register
   ```

   At every start, the LaunchAgent and the Windows logon task go through the
   owner script's `run` command. It starts nothing unless the credential file is
   complete, names an `https://` endpoint and is readable only by you.

   On `axpc` the task is set to start again up to three times, a minute apart,
   when it fails. A refusal by `run` is not a failure.

   On `axpc` the package also installs a service that runs as SYSTEM. It is not
   used here. `register` and `status` print the command that disables it, which
   needs an administrator shell.

5. Add the Codex hook, then start Codex and trust the new hook when it asks:

   ```sh
   ~/.config/alloy/agent-usage.sh hook-add
   ```

   ```powershell
   pwsh -NoProfile -File "$HOME\.config\alloy\agent-usage.ps1" hook-add
   ```

   `hook-add` appends a `SessionStart` and a `SubagentStart` entry to
   `~/.codex/hooks.json`, which another tool also writes, so chezmoi does not
   manage that file. Existing entries keep their place, which Codex's trust in
   them depends on. It keeps the previous file as
   `hooks.json.agent-usage.bak`, refuses a file that is not valid JSON, and
   changes nothing when run again.

6. Restart open Claude Code and Codex sessions so that they read the new
   settings.

The other commands of the owner script are `status`, `start`, `stop` and
`unregister`. A running Alloy does not reload its configuration, so after an
apply that changes `config.alloy`, run `stop` and then `start`. After an apply
that changes the LaunchAgent's plist or the Windows task definition in
`agent-usage.ps1`, run `register` again: what is registered keeps the old one.
The Windows task also starts the `pwsh.exe` that ran `register`, so run it again
after PowerShell is upgraded or reinstalled. `status` says when that file no
longer exists.

### The credential file

`~/.config/alloy/grafana-cloud.json` holds the destination and token. It is not
managed by chezmoi and never enters the repository. Alloy does not start without
it, so a machine without the file uploads nothing.

| Key | Value |
| --- | --- |
| `endpoint` | The stack's OTLP endpoint URL, starting with `https://` and ending in `/otlp` |
| `instance_id` | The numeric instance ID that Grafana Cloud shows with that URL |
| `token` | The `logs:write` token |

The file must be a JSON object in UTF-8 without a byte order mark. Alloy refuses
comments, trailing commas and single quotes.

Create it with a command that reads the values from the terminal, so that the
token enters neither the shell history nor a process's arguments. On macOS:

```sh
(
  umask 077
  mkdir -p "$HOME/.config/alloy"
  bash -c '
    read -r -p "OTLP endpoint URL: " endpoint
    read -r -p "Instance ID: " instance_id
    read -r -s -p "Token: " token
    echo
    printf "{\"endpoint\": \"%s\", \"instance_id\": \"%s\", \"token\": \"%s\"}\n" \
      "$endpoint" "$instance_id" "$token" >"$HOME/.config/alloy/grafana-cloud.json"
  '
  chmod 600 "$HOME/.config/alloy/grafana-cloud.json"
)
```

On Windows, in PowerShell 7, the file is limited to your account before the
token is written:

```powershell
$file = "$HOME\.config\alloy\grafana-cloud.json"
New-Item -ItemType Directory -Force -Path (Split-Path $file) | Out-Null
New-Item -ItemType File -Force -Path $file | Out-Null
icacls $file /inheritance:r /grant:r "${env:USERDOMAIN}\${env:USERNAME}:(F)" | Out-Null
@{
  endpoint    = Read-Host 'OTLP endpoint URL'
  instance_id = Read-Host 'Instance ID'
  token       = Read-Host 'Token' -MaskInput
} | ConvertTo-Json | Set-Content -LiteralPath $file
```

## Check it

`status` says whether Alloy is registered and ready, and names its log when it
is not: `~/.local/state/alloy/alloy.log` on macOS and
`%LOCALAPPDATA%\agent-usage-alloy\alloy.log` on Windows. The Windows log starts
empty at each start and holds why `run` refused to start Alloy, or what Alloy
wrote to stderr. In Grafana, the Explore query
`{service_name=~"agent-usage-.*"}` shows what arrived.

After changing the Alloy configuration, the hook scripts or the owner commands,
run the fixture check from the checkout with an Alloy binary. It needs chezmoi,
git and macOS's `python3`, uses synthetic data only and sends nothing off the
machine:

```sh
python3 tests/agent-usage/run.py /opt/homebrew/opt/grafana-alloy/bin/alloy
```

It renders the real configuration with a test port and a local receiver, replays
[the fixtures](../tests/agent-usage/fixtures/) and compares the exact records
that come out. It fails when a forbidden value reaches the output, and proves
that it can by running with deliberately broken rules, among them one without the
test that a command must pass to give a `program`. It then checks the hook
script, the `hooks.json` commands and that `run` refuses a bad credential. Add
`--pwsh <path>` to check the PowerShell scripts too; the Windows access rules on
the credential are checked only on Windows.

## Limits

- Alloy keeps unsent records in memory only and retries for the exporter's
  default time, a few minutes. Records are lost when the machine stays offline
  longer, when Alloy or the machine stops with records unsent, and while Alloy
  is not running. The agents work normally in all of these cases.
- The hook runs before the session goes on, so that a very short run does not
  lose its record. With an Alloy that hangs, each session or subagent start
  waits about two seconds, plus the start of PowerShell on `axpc`. The hook
  then gives up and succeeds, so it does not fail a Codex session.
- Claude Code shortens a long value in the field that carries a PowerShell
  command: past 512 characters, only about the first 128 arrive. A long
  PowerShell command in Claude Code is therefore only partly visible. Its action
  is what the start shows, from publish to test or build, and otherwise `other`,
  without a `program`. A Bash command arrives whole, in another field.
- Grafana Cloud's free plan keeps logs for 14 days.

The following have not been verified on a live system: the records that each
real tool version sends, compared with the fixtures; the upload to Grafana
Cloud, its index labels and its handling of records that differ only in
`record_id`; the monthly log volume; the Windows logon task, including that it
opens no console window and whether Task Scheduler restarts it when Alloy exits
with an error; the hook when Codex runs it on Windows; and the desktop apps.

## Remove it

On the machine:

1. Run the owner script's `stop`, then `unregister` and `hook-remove`. Codex's
   trust in a hook depends on its place in `hooks.json`, so it can ask again to
   trust hooks that were added after this one.
2. Delete `~/.config/alloy/grafana-cloud.json`. Do this only after `stop`,
   because a running Alloy keeps the token that it has read.

The tools still try to send to loopback, where nothing listens. To stop that,
remove the telemetry settings from the repository, because an apply restores the
managed ones.

To revoke access, delete the machine's token or access policy in the Grafana
Cloud portal. A Grafana service account token made for checking the data is a
separate credential: delete it in Grafana under the service account that owns
it, and delete the copy stored on the machine.
