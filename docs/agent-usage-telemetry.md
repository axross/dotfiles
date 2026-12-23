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

A record takes these steps from a tool to Loki:

1. Claude Code and Codex send OTLP logs over HTTP to `127.0.0.1:43180`. Claude
   Code's settings and Codex's `[otel]` table set that address, and both tools'
   prompt and response logging is off.
2. Grafana Alloy listens there and nowhere else. It removes everything from each
   record, then writes back an allowlist of fields, under one
   [log schema](#log-schema-version-1) for both tools.
3. Alloy sends the result over TLS to the Grafana Cloud OTLP endpoint named in
   the [credential file](#the-credential-file). Grafana Cloud stores it in Loki.

`~/.config/alloy/config.alloy`, rendered from
[`config.alloy.tmpl`](../config/dot_config/alloy/config.alloy.tmpl), holds the
allowlist and the classification rules. Redaction happens on the machine, so a
record that the rules do not allow never reaches the network. Alloy's own usage
reporting is off, and its own web page listens on `127.0.0.1:43181`.

Claude Code adds the repository name to its records itself. Codex does not, so
a [hook](../config/dot_codex/hooks/executable_report-repository.sh) sends one
record when a session or subagent starts. It carries the hook event name, the
thread ID, the ID of the session that the thread belongs to, the repository
name, the subagent type and the time. [A query](#repository-subagent-type-and-session)
looks them up by `thread_id`. The hook sends nothing when it has neither a
repository nor a subagent type to report.

Only two values become Loki index labels:

| Label | Value |
| --- | --- |
| `service_name` | `agent-usage-claude-code` or `agent-usage-codex` |
| `service_instance_id` | The machine name |

The log line is the event name, and every other field is attached to it as
structured metadata.

## What leaves the machine

Alloy sends only the fields of [the log schema](#log-schema-version-1), and only
for the events that it lists. Every other source event is dropped, and so is an
attribute that the schema does not list, including one that a later tool version
adds.

Prompts, responses, tool output, edited content, error messages, command text,
arguments, file paths, URLs, email addresses and account identifiers are not
sent. Some names are, and a name can say something about your work: repository,
MCP server and tool, skill and subagent names, and `program`, the file name of a
command that no rule classifies, such as a script of your own. Session, thread
and call IDs are sent too.

The two tools do send more than this to Alloy on loopback, including command
text and file paths. Any process on the machine can also post to that port, and
what it posts goes through the same allowlist.

## Log schema, version 1

An event is named after what happened, not after the tool that reported it.
Every record has the same envelope, and each event adds a fixed set of fields. A
field whose value the source does not give is left out, never sent as zero or an
empty string.

### Envelope

These fields come before the ones that an event adds:

| Field | Present | Meaning |
| --- | --- | --- |
| `schema_version` | always | `1` |
| `event` | always | the event name, which is also the log line |
| `agent` | always | `claude-code` or `codex` |
| `machine` | always | the chezmoi machine name, stamped by Alloy |
| `source_event` | always | the tool's own event name, for tracing a record back |
| `thread_id` | when known | one line of work: a main conversation or one subagent. Claude Code's `agent_id`, else its session ID; Codex's thread ID |
| `session_id` | Claude Code; on Codex only in records from the hook | the main conversation that a thread belongs to. For a Codex main thread it equals `thread_id` |
| `event_id` | when known | keeps parallel records apart. On `tool.*` events it is the call ID, which an approval and its call share. On other events it is not a join key |
| `agent_version` | when known | the tool's version |
| `repository` | when known | see [Repository name](#repository-name) |
| `outcome` | on `model.request`, `tool.call`, `tool.wrapper`, `context.compact` and `hook.run` | `success`, `failure`, `cancelled`, `running` or `unknown` |
| `duration_ms` | when known | how long the work took; a decision has none |

### Events

Each event comes from these source events and adds these fields:

| `event` | Meaning | Claude Code source | Codex source | Added fields |
| --- | --- | --- | --- | --- |
| `model.request` | a model response with token counts | `api_request` | `sse_event` of a completed response with token counts | `outcome`, `model`, `effort`, `tokens_input_uncached`, `tokens_input_cache_read`, `tokens_input_cache_write`, `tokens_output`, `ttft_ms`; Codex only: `tokens_output_reasoning`; Claude Code only: `cost_usd`, `request_origin`, `subagent_type` |
| `model.error` | a failure to get a response | `api_error` | failed `api_request` and `websocket_connect`, and a completed `sse_event` with an error | `model`, `effort`, `error_scope`, `status_code`; Claude Code only: `attempts`, `request_origin`, `subagent_type`; Codex only: `error_phase` |
| `usage.cost` | a cost reported apart from its request | none | `turn_cost` | `model`, `effort`, `cost_usd` |
| `tool.call` | a tool call that returned | `tool_result` | `tool_result` | `outcome`, `tool_name`, `tool_kind`, `action`, `action_area`, `action_impact`, `program`, `mcp_server`, `mcp_tool`; Codex only: `process_id` |
| `tool.wrapper` | a call that only carries other calls | `tool_result` of `REPL` and `Poll` | `tool_result` of the built-in `exec` and `wait` | `outcome`, `tool_name` |
| `tool.approval` | a decision on a call | `tool_decision` | `tool_decision` | `tool_name`, `decision`, `decision_source`; Claude Code only: the `tool.call` fields from `tool_kind` to `mcp_tool` |
| `skill.use` | a skill was used | `skill_activated` | `skill_invocation` | `skill_name` |
| `subagent.run` | one subagent | `subagent_completed`, when it finishes | the hook's `SubagentStart`, when it starts | `subagent_type` |
| `session.context` | where a main thread works | none | the hook's `SessionStart` | none |
| `context.compact` | a conversation was compacted | `compaction` | none | `outcome`, `trigger`, `tokens_before`, `tokens_after` |
| `hook.run` | the hooks of one hook event finished | `hook_execution_complete` | none | `outcome`, `hook_event`, `blocking_count`, `failure_count` |

### Values

These fields hold the same values for both tools, except where a tool is named:

- **Tokens and cost.** The three input fields never overlap, so total input is
  their sum. `tokens_output_reasoning` is part of `tokens_output`. `cost_usd`
  is the tool's own estimate; each cost is on one event only, so a sum over all
  events counts nothing twice. When Codex reports no cost, only token counts are
  available.
- **`outcome` of `model.request`.** Claude Code's `request_status` of `failed`
  is `failure`, `cancelled` is `cancelled`, any other value is `unknown`, and
  without one it is `success`. A Codex completed response with token counts is
  `success`. One with neither token counts nor an error repeats another record
  and is dropped.
- **`model.error`.** `error_scope` is `request` for Claude Code, which reports
  one error after its last retry with the number of `attempts`, and `attempt`
  for Codex, which reports each try. `error_phase` is `connect`, `request` or
  `stream`. A failed `websocket_request` is dropped, because the same failure
  follows as a stream error, and so are Codex requests for the list of models.
- **`request_origin`** comes from Claude Code's `query_source`, and the first
  match wins: `compact` (`compact`), `internal` (`model_validation`,
  `quota_check`, `verify_api_key`), `subagent` (a record with an `agent_id`),
  `main` (`sdk` and values that start with `repl_main_thread`) or `other`.
- **`outcome` of `tool.call`.** The source's own failure is always `failure`. A
  Codex shell command that still runs is `running`, as is a Claude Code Bash or
  PowerShell call that starts in the background. A shell result that gives
  neither is `unknown`. Exit code 1 from Codex is `success` when the call is one
  command, or one pipeline, whose last command is `grep`, `rg`, `egrep`,
  `fgrep`, `find`, `diff`, `test`, `[`, `git diff` or `git grep`.
- **`duration_ms` of `tool.call`** is the execution time without the wait for an
  approval. For a Codex shell call it is the `Wall time` in the result's header;
  a result without a header has none.
- **`decision`** is `allowed` (Claude Code's `accept`, and every Codex value
  that starts with `approved`), `denied` (`reject`, `denied`,
  `denied_with_network_policy_deny`), `cancelled` (`timed_out`, `abort`, and a
  `reject` whose source is `user_abort`) or `other`.
- **`decision_source`** is `policy`, `hook`, `user`, `reviewer` or `other`.
  Claude Code's `config` is `reviewer` with a `classifier_verdict` and `policy`
  without one, `hook` is `hook`, and `user_*` is `user`. Codex's `Config` is
  `policy`, `User` is `user` and `AutomatedReviewer` is `reviewer`.
- **`hook.run`.** `duration_ms` is the total for the hook event. `outcome` is
  `failure` when any hook failed without blocking, else `cancelled` when any was
  cancelled, else `success`.
- **`tool_name`** is the tool's own name. A Codex tool in a namespace other than
  `functions` is `namespace.name`, such as `web.run`.

### Repository name

The lowercased last segment of the `origin` URL, without `.git`, for both
tools. A missing `origin`, or one that is a local path, gives no repository. Two
repositories with the same name under different owners count as one. A
`repository` attribute that a project sets for itself is ignored.

### Version rule

Whether `schema_version` rises depends on the kind of change:

- Adding a field, an event or a value to a listed set keeps the version, and so
  does giving a name to a tool or command that was `other`. A query therefore
  keeps an unknown value as its own group instead of dropping it.
- Removing or renaming a field, event or value, or moving a source record to
  another meaning, raises it.
- Another tool is added by converting its records to this schema. A source event
  that a tool renames is dropped until its conversion is updated.

### OpenTelemetry names

The records do not use the `gen_ai` semantic conventions' names. For a
dashboard or an export that expects them, these mean the same:

| `gen_ai` attribute | Field |
| --- | --- |
| `gen_ai.provider.name` | from `agent`: `anthropic` for `claude-code`, `openai` for `codex` |
| `gen_ai.conversation.id` | `thread_id` |
| `gen_ai.agent.name` | `subagent_type` |
| `gen_ai.request.model` | `model` |
| `gen_ai.usage.input_tokens` | the sum of the three `tokens_input_*` fields |
| `gen_ai.usage.cache_read.input_tokens` | `tokens_input_cache_read` |
| `gen_ai.usage.cache_creation.input_tokens` | `tokens_input_cache_write` |
| `gen_ai.usage.output_tokens` | `tokens_output` |
| `gen_ai.usage.reasoning.output_tokens` | `tokens_output_reasoning` |
| `gen_ai.response.time_to_first_chunk` | `ttft_ms`, which is in milliseconds, not seconds |
| `gen_ai.tool.name` | `tool_name` |
| `gen_ai.tool.call.id` | `event_id` of a `tool.*` event |

## Action names

Every `tool.call`, and every Claude Code `tool.approval`, has one `action`,
named `area.verb`. `action_area` is the part before the dot, left out for
`other` and `unparsed`. Tools other than the shell are named from one table for
both agents, for example `Read` is `file.read`. MCP tools are recognized first,
so their names never match the table.

The table names the other tools by what they do:

| Tools that | `action` | `tool_kind` | `action_impact` |
| --- | --- | --- | --- |
| read or list files | `file.read`, `file.list` | `file` | `inspect` |
| write or edit files | `file.write`, `file.edit` | `file` | `change` |
| search code | `code.search` | `search` | `inspect` |
| search or fetch the web | `web.search`, `web.fetch` | `web` | `inspect` |
| run a shell command | from the command | `shell` | from the command |
| send input to a running command, or poll it | `shell.input` | `shell` | `none` |
| read or watch a background process | `process.inspect`, `process.watch` | `shell` | `inspect` |
| stop a background process | `process.kill` | `shell` | `change` |
| start, message, await, stop or list agents | `agent.spawn`, `.message`, `.wait`, `.stop`, `.inspect` | `agent` | `none` |
| call an MCP tool | `mcp.call` | `mcp` | `unknown` |
| list or read MCP resources | `mcp.read` | `mcp` | `inspect` |
| manage a worktree | `git.worktree` | `control` | `change` |
| use a skill, keep tasks, plan, ask the user, request permission or look up tools | `skill.use`, `task.update`, `plan.update`, `user.ask`, `permission.request`, `tool.search` | `control` | `none` |
| are not in the table | `other` | `other` | `unknown` |

A shell command often runs several programs, so the one with the largest effect
names it. Alloy first opens `bash -c`, `sh -c`, `zsh -c`, `pwsh -Command` and
`cmd /c` wrappers, then removes heredoc bodies, quoted text and comments before
matching. The order also sets `action_impact`: `publish`, `commit`, `change`,
`verify` for test or build, `unknown` for unclassified, `inspect` for inspect or
read, and `none` for a shell builtin.

The kinds rank in this order, the largest effect first:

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
The forms without `run`, such as `yarn deploy` or `pnpm release`, count too.
A deploy tool's `deploy` or `publish`, and `publish` of `npm`, `pnpm`, `yarn` or
`cargo`, are not counted as publishing with `--dry-run`; `git push --dry-run` and
a script run with `--dry-run` still are.

The PowerShell aliases `sls`, `ni`, `sc` and `ac` are named only in PowerShell
commands, and `sc.exe` is not the alias `sc`.

`unparsed` marks a shell call whose command could not be read, for example when
a tool cut the JSON that holds it, or when a record holds no command. A command
that arrives shortened keeps its action only when that action publishes;
otherwise it is `unparsed`, because the missing part may do more. When only the
start of a whole command can be read, as after an unbalanced quote or a
construct that the rules cannot follow, the action is the publish, commit,
delete, change, test or build action that the start shows, and otherwise
`other`.

`program` is sent only with `other`, and only for a plain command: every line is
plain characters and quoted strings that close on their line. A command gets no
`program` when it has, for example, a heredoc, a substitution, parentheses or
braces, a line continuation, a quoted `-c` script, an option on a prefix such as
`sudo`, a `#` that could start a comment, or, in PowerShell, a variable
assignment. So many commands have an empty `program`. The name is at most 32 letters, digits, `.`, `_` and `-`. The rules
are patterns, not a shell parser, so an unusual command can get a less specific
action.

An output redirect counts as `file.write` only after `cat`, `echo` or `printf`,
or without a command. In PowerShell it also counts after `Write-Output`, a
string or a variable. `jq . a.json > b.json` or `git diff > change.patch` keeps
its `inspect` action, so a count of `action_impact` `change` misses such writes.

A command substitution inside double quotes sets the action like one without
them: `url="$(gh pr create)"` is `github.pr.create`, and
`x="$(acmectl run)"; cat notes.txt` is `other`. The other words of the string
set no action. This does not reach a string that holds more than three
substitutions, or backticks in a string that also holds other text: what runs
there is removed with the quoted text. Of a substitution written over several
lines, at most eight lines are read, and none after a line that holds
parentheses.

## Queries

These LogQL queries read both tools without naming either, unless the question
is about one tool. [Limits](#limits) says how they were checked. Run them as
instant queries in Grafana, which fills in `$__range`. A query that joins by
call or thread makes one series for each, so Loki's series limit bounds its
range.

### Tokens by tool and model

```logql
sum by (agent, model, kind) (
     label_replace(sum by (agent, model) (sum_over_time({service_name=~"agent-usage-.+"} | event="model.request" | keep agent, model, tokens_input_uncached | unwrap tokens_input_uncached [$__range])), "kind", "input_uncached", "", "")
  or label_replace(sum by (agent, model) (sum_over_time({service_name=~"agent-usage-.+"} | event="model.request" | keep agent, model, tokens_input_cache_read | unwrap tokens_input_cache_read [$__range])), "kind", "input_cache_read", "", "")
  or label_replace(sum by (agent, model) (sum_over_time({service_name=~"agent-usage-.+"} | event="model.request" | keep agent, model, tokens_input_cache_write | unwrap tokens_input_cache_write [$__range])), "kind", "input_cache_write", "", "")
  or label_replace(sum by (agent, model) (sum_over_time({service_name=~"agent-usage-.+"} | event="model.request" | keep agent, model, tokens_output | unwrap tokens_output [$__range])), "kind", "output", "", "")
)
```

### Tool calls by impact and outcome

```logql
sum by (agent, action_impact, outcome) (
  count_over_time({service_name=~"agent-usage-.+"} | event="tool.call" | keep agent, action_impact, outcome [$__range])
)
```

### Calls that ran

Claude Code reports no `tool.call` for a denied call, while Codex reports a
failed one. This leaves out a call with a `denied` or `cancelled` approval and
no `allowed` one.

```logql
count by (agent) (
  sum by (agent, event_id) (count_over_time({service_name=~"agent-usage-.+"} | event="tool.call" | keep agent, event_id [$__range]))
  unless
  (
    sum by (agent, event_id) (count_over_time({service_name=~"agent-usage-.+"} | event="tool.approval" | decision=~"denied|cancelled" | keep agent, event_id [$__range]))
    unless
    sum by (agent, event_id) (count_over_time({service_name=~"agent-usage-.+"} | event="tool.approval" | decision="allowed" | keep agent, event_id [$__range]))
  )
)
```

### Final outcome of a long Codex command

A command that outlasts its first wait, 10 seconds by default, is a `running`
call with a `process_id`. Its exit code comes with a later `shell.input` call of
the same `thread_id` and `process_id`. The result has one row for each command
that finished; the value is not meaningful. Codex can, rarely, give two long
commands in one thread the same `process_id`. Both outcomes then appear under
one of the two actions.

```logql
sum by (thread_id, process_id, outcome) (
  count_over_time({service_name="agent-usage-codex"} | event="tool.call" | action="shell.input" | outcome=~"success|failure" | process_id!="" | keep thread_id, process_id, outcome [$__range])
)
* on (thread_id, process_id) group_left (action, action_impact)
topk by (thread_id, process_id) (1,
  sum by (thread_id, process_id, action, action_impact) (
    count_over_time({service_name="agent-usage-codex"} | event="tool.call" | outcome="running" | action!="shell.input" | process_id!="" | keep thread_id, process_id, action, action_impact [$__range])
  )
)
```

### Model failures

Claude Code reports tokens for a stream that broke, so that failure is a
`model.request`; Codex's is a `model.error`. This counts both. Counts compare
only within one `error_scope`, and a broken Claude Code stream may count twice.

```logql
sum by (agent, error_scope, error_phase, status_code) (
  count_over_time({service_name=~"agent-usage-.+"} | event="model.error" | keep agent, error_scope, error_phase, status_code [$__range])
)
or
label_replace(
  sum by (agent) (count_over_time({service_name=~"agent-usage-.+"} | event="model.request" | outcome="failure" | keep agent [$__range])),
  "error_phase", "stream", "", ""
)
```

### Repository, subagent type and session

Codex sends none of the three on its usage records, and Claude Code sends no
subagent type on its tool calls. Each query takes the record's own value, then
one looked up by `thread_id` over a fixed 14 days, then `unattributed`, so no
token or call is dropped.

Each sums `tokens_output`. For another token field, or for cost, replace it in
both `keep` and `unwrap`, on each of the two lines that hold them. Cost is
`cost_usd`, which the event filter already covers. A thread that reported several repositories belongs to the
latest one.

By repository:

```logql
sum by (repository) (
  sum by (repository) (
    sum_over_time({service_name=~"agent-usage-.+"} | event=~"model.request|usage.cost" | repository!="" | keep repository, tokens_output | unwrap tokens_output [$__range])
  )
  or
  sum by (thread_id) (
    sum_over_time({service_name=~"agent-usage-.+"} | event=~"model.request|usage.cost" | repository="" | keep thread_id, tokens_output | unwrap tokens_output [$__range])
  )
  * on (thread_id) group_left (repository)
  (
    topk by (thread_id) (1,
      max_over_time({service_name=~"agent-usage-.+"} | repository!="" | label_format at=`{{ __timestamp__ | unixEpochMillis }}` | keep thread_id, repository, at | unwrap at [14d]) by (thread_id, repository)
      or
      label_replace(
        sum by (thread_id) (count_over_time({service_name=~"agent-usage-.+"} | event=~"model.request|usage.cost" | repository="" | keep thread_id [$__range])) * 0,
        "repository", "unattributed", "", ""
      )
    ) >= bool 0
  )
)
```

By subagent type, where `unattributed` also holds the main threads. A
`usage.cost` record has no subagent type of its own:

```logql
sum by (subagent_type) (
  sum by (subagent_type) (
    sum_over_time({service_name=~"agent-usage-.+"} | event=~"model.request|usage.cost" | subagent_type!="" | keep subagent_type, tokens_output | unwrap tokens_output [$__range])
  )
  or
  sum by (thread_id) (
    sum_over_time({service_name=~"agent-usage-.+"} | event=~"model.request|usage.cost" | subagent_type="" | keep thread_id, tokens_output | unwrap tokens_output [$__range])
  )
  * on (thread_id) group_left (subagent_type)
  (
    topk by (thread_id) (1,
      sum by (thread_id, subagent_type) (count_over_time({service_name=~"agent-usage-.+"} | event=~"subagent.run|model.request" | subagent_type!="" | keep thread_id, subagent_type [14d]))
      or
      label_replace(
        sum by (thread_id) (count_over_time({service_name=~"agent-usage-.+"} | event=~"model.request|usage.cost" | subagent_type="" | keep thread_id [$__range])) * 0,
        "subagent_type", "unattributed", "", ""
      )
    ) >= bool 0
  )
)
```

Tool calls by subagent type:

```logql
sum by (subagent_type) (
  sum by (thread_id) (
    count_over_time({service_name=~"agent-usage-.+"} | event="tool.call" | keep thread_id [$__range])
  )
  * on (thread_id) group_left (subagent_type)
  (
    topk by (thread_id) (1,
      sum by (thread_id, subagent_type) (count_over_time({service_name=~"agent-usage-.+"} | event=~"subagent.run|model.request" | subagent_type!="" | keep thread_id, subagent_type [14d]))
      or
      label_replace(
        sum by (thread_id) (count_over_time({service_name=~"agent-usage-.+"} | event="tool.call" | keep thread_id [$__range])) * 0,
        "subagent_type", "unattributed", "", ""
      )
    ) >= bool 0
  )
)
```

By session:

```logql
sum by (session_id) (
  sum by (session_id) (
    sum_over_time({service_name=~"agent-usage-.+"} | event=~"model.request|usage.cost" | session_id!="" | keep session_id, tokens_output | unwrap tokens_output [$__range])
  )
  or
  sum by (thread_id) (
    sum_over_time({service_name=~"agent-usage-.+"} | event=~"model.request|usage.cost" | session_id="" | keep thread_id, tokens_output | unwrap tokens_output [$__range])
  )
  * on (thread_id) group_left (session_id)
  (
    topk by (thread_id) (1,
      sum by (thread_id, session_id) (count_over_time({service_name=~"agent-usage-.+"} | event=~"session.context|subagent.run|model.request" | session_id!="" | keep thread_id, session_id [14d]))
      or
      label_replace(
        sum by (thread_id) (count_over_time({service_name=~"agent-usage-.+"} | event=~"model.request|usage.cost" | session_id="" | keep thread_id [$__range])) * 0,
        "session_id", "unattributed", "", ""
      )
    ) >= bool 0
  )
)
```

## Set up a machine

An apply places the files and starts nothing. To start collecting, do these
steps on `axmb` or `axpc`:

1. [Apply the dotfiles](./installation/install-command.md), then install Alloy
   with [Homebrew](./installation/homebrew.md) or
   [WinGet](./installation/winget.md). Do not start the service that either
   package offers.
2. Create an access policy in Grafana Cloud for this machine with only the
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

The file has these keys:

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
that come out. It fails when a forbidden value reaches the output, when a record
leaves [the log schema](#log-schema-version-1), and when an event or value that a
tool can produce has no fixture from it. It proves that it can fail by running
with deliberately broken rules, among them one without the test that a command
must pass to give a `program` and one that sends a value outside its set. It then
checks the hook script, the `hooks.json` commands and that `run` refuses a bad
credential. Add `--pwsh <path>` to check the PowerShell scripts too, with the
PowerShell binary itself rather than a version manager's shim, because the check
changes `HOME`. The Windows access rules on the credential are checked only on
Windows.

## Limits

The records and the counts made from them have these limits:

- Alloy keeps unsent records in memory only and retries for the exporter's
  default time, a few minutes. Records are lost when the machine stays offline
  longer, when Alloy or the machine stops with records unsent, and while Alloy
  is not running. The agents work normally in all of these cases.
- The hook runs before the session goes on, so that a very short run does not
  lose its record. With an Alloy that hangs, each session or subagent start
  waits about two seconds, plus the start of PowerShell on `axpc`. The hook
  then gives up and succeeds, so it does not fail a Codex session.
- Claude Code shortens a long value in the field that carries a PowerShell
  command: past 512 characters, only about the first 128 arrive. Such a command
  in Claude Code is `unparsed` unless its start publishes, and has no `program`.
  A Bash command arrives whole, in another field.
- Claude Code's decision on a PowerShell call carries no command, so that
  `tool.approval` is always `unparsed`. A query finds what was decided on
  through the `tool.call` with the same `event_id`, which a denied call does not
  have.
- `tool.approval` counts reported decisions, not every refusal. Codex reports
  none for a command that its policy forbids or a hook blocks, which appears
  only as a failed `tool.call`, and Claude Code none for most file calls that a
  deny rule refuses. Codex reports decisions for shell and patch calls,
  including the ones that it allowed without asking, and not for every other
  tool, so allowed counts do not compare between the tools. Codex reports a
  hook's decision as `policy`. A `decision_source` of `user` is not a count of
  prompts: Claude Code also reports it for a call that a rule allowed without
  asking, as seen with `WebSearch`.
- Codex tools other than the shell, such as `apply_patch`, report only a
  duration that includes the wait for an approval. A duration query leaves out
  the calls whose `event_id` has a `user` or `reviewer` decision.
- A long Codex command that the model never polls again has no final outcome,
  and its `duration_ms` covers only the first wait. A poll that itself fails
  reads as `failure`. Claude Code records no final outcome for a background
  command, and one that moves to the background while it runs, for example at
  its timeout, reads as `success` with the time until then.
- Exit code 1 stays `failure` after a chain with `&&`, `||` or `;`, where the
  deciding command is unknown, and on a later `shell.input` call. In PowerShell
  the two tools can still differ.
- Codex reports a skill that it picks itself once per turn, and Claude Code each
  activation, so `skill.use` counts do not compare.
- Distinct `thread_id` values of `subagent.run` count subagents for both tools,
  except a Claude Code subagent that never finishes.
- `ttft_ms` is approximate across tools: Claude Code measures to the first
  stream event, Codex to the first output item.
- Grafana Cloud's free plan keeps logs for 14 days.

Checked on macOS with Claude Code 2.1.354 and Codex 0.179.0, both
non-interactive: their real records match the schema, and their token counts and
Claude Code's cost add up to the source's. The records went to a local receiver,
not to Grafana Cloud. Checked in Grafana Cloud with synthetic records: the
upload, the two index labels, records that differ only in `event_id`, and the
queries above.

The following have not been verified on a live system: records of a model
failure, a Codex cost, a compaction or a denied Codex call; the hook when Codex
runs it; an upload of real records; the monthly log volume; the records of
either tool on Windows, compared with the fixtures; the Windows logon task,
including that it opens no console window and whether Task Scheduler restarts it
when Alloy exits with an error; interactive use; and the desktop apps.

## Remove it

On the machine:

1. Run the owner script's `stop`, then `unregister` and `hook-remove`. Codex's
   trust in a hook depends on its place in `hooks.json`, so it can ask again to
   trust hooks that were added after this one.
2. Delete `~/.config/alloy/grafana-cloud.json`. Do this only after `stop`,
   because a running Alloy keeps the token that it has read.

The tools still send their full events to loopback, where any local program can
listen once Alloy is gone. To stop that:

1. Remove the telemetry settings from the repository, because an apply restores
   the managed ones, then apply on each machine. This stops Claude Code.
2. Close Codex on each machine, then delete the `[otel]` table, with its
   subtables, from `~/.codex/config.toml`. An apply keeps every Codex key that
   the repository does not set, so the exporter stays there until you delete it.

To revoke access, delete the machine's token or access policy in the Grafana
Cloud portal. A Grafana service account token made for checking the data is a
separate credential: delete it in Grafana under the service account that owns
it, and delete the copy stored on the machine.
