---
type: "Architecture"
title: "Agent usage telemetry"
description: "What Claude Code and Codex usage the private machines and the Claude CI review send to Grafana Cloud, how it is reduced first, how to count it, and how to set up, check and remove it."
---

# Agent usage telemetry

`axmb` and `axpc` send a reduced record of Claude Code and Codex activity to
Grafana Cloud, for dashboards about token cost, repositories, GitHub issues, the
phase of the work and what the agents do. `pbmb`, the work Mac, receives no
telemetry setting, no Alloy configuration, no mod, hook or issue job of this
telemetry and no Alloy package.

The [Claude CI review](./operations/ci/claude-review-adapter.md) runs on a
GitHub runner and sends records of its own rounds
[without Alloy](#the-claude-ci-review).

## Data flow

A record takes these steps from a tool on a machine to Loki:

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
a [repository hook](../config/dot_codex/hooks/executable_report-repository.sh)
sends one record when a session or subagent starts. It carries the hook event name, the
thread ID, the ID of the session that the thread belongs to, the repository
name, the subagent type and the time. [A query](#repository-subagent-type-and-session)
looks them up by `thread_id`. The hook sends session context when it has a thread
ID and omits the repository when it cannot resolve one.

Three more senders post records of their own to the same port, which Alloy
turns into records of the [log schema](#log-schema-version-1):

- The Claude Code mod `agent-usage` adds the phase of the work to Claude Code's
  records and reports the skill files that are opened.
- The Codex usage hook, `~/.codex/hooks/report-usage.mjs`, reports each model
  request with its session, repository, subagent type, phase and estimated cost,
  and reports compactions and skill files.
- The [issue job](../config/dot_config/alloy/agent-usage-tasks.mjs), on `axmb`
  alone, reports every 15 minutes which sessions worked on which GitHub issue,
  and every six hours [what work each issue took](#work-per-issue).

Only two values become Loki index labels:

| Label | Value |
| --- | --- |
| `service_name` | `agent-usage-claude-code`, `agent-usage-codex`, or `agent-usage-tasks` for the issue job's records |
| `service_instance_id` | The machine name, or `github-actions` for the Claude CI review |

The log line is the event name, and every other field is attached to it as
structured metadata.

### The Claude CI review

The collector does not run in CI. After Claude ends, a step of the review job
reads the Action's execution file, builds records in
[log schema version 1](#log-schema-version-1) and posts them to the OTLP
endpoint of the repository's settings. It keeps nothing. The
[adapter](./operations/ci/claude-review-adapter.md#usage-records) owns the step
and its settings.

### What the senders keep

The mod and the usage hook keep their state under `~/.local/state/agent-usage/`,
or `$XDG_STATE_HOME/agent-usage/`, and on Windows under
`%LOCALAPPDATA%\agent-usage\`:

- `claude-code/` has one file for each session: its phase, what names the pull
  request of its last delivery, with the local path of the folder to ask `gh`
  in, how often each thread was compacted and which skill files were counted. The mod removes a file that did not change for 14
  days when a session starts.
- `codex/` has one file for each session: how far each log was read, the local
  path of the folder that each thread works in, the phase with what names the
  pull request of its last delivery, and the records that Alloy has not yet
  accepted. The folder also has the IDs sent in the last 14 days, which keep a
  forked session's copied history out, the time of the hook's first run, and lock
  files. Only you can read the folder and its files. When a session starts, the
  hook removes files older than 14 days.

The usage hook only reads Codex's session logs. It reads each from where it
stopped, and when a session starts it also reads what other sessions of the last
two days wrote after their last hook, such as one that was killed. A log that
was cut short or written anew is read again, and counts from after the newest
entry read before.

A state file that is empty, cut off or of another form counts as none, and the
next run writes it anew. The usage hook then reads the session's logs again,
where the list of sent IDs keeps a record from being sent twice; what waited in
that file to be sent is lost. A time of the first run that cannot be read is
noted again, so usage from before then is not sent.

## What leaves the machine

The Claude CI review runs on no machine of yours. It sends the fields of
[its records](#records-of-the-claude-ci-review), which include the repository
name, MCP server, tool and subagent type names, and session, subagent, response
and call IDs, and no prompt, response, tool output, command text or file path.

From a machine, Alloy sends only the fields of [the log schema](#log-schema-version-1), and only
for the events that it lists. Every other source event is dropped, and so is an
attribute that the schema does not list, including one that a later tool version
adds.

Prompts, responses, tool output, edited content, error messages, command text,
arguments, file paths, URLs, email addresses and account identifiers are not
sent. Some names are, and a name can say something about your work: repository,
MCP server and tool, skill and subagent names, and `program`, the file name of a
command that no rule classifies, such as a script of your own. Session, thread
and call IDs are sent too.

The records of the mod, the usage hook and the issue job add these:

- **Tasks.** The number, repository name and Complexity of a GitHub issue of the
  `axross` account, and the ID and machine of each session that its Agent
  Session ID field named. This pass of the issue job does not ask GitHub for a
  title or a body, and reads no other field's value into a record.
- **Work per issue.** The repository names, including those of private
  repositories, issue and pull request numbers, issue types, Complexity values,
  dates and counts that [the work records](#work-records) list. To count them,
  the six-hour pass reads pull request descriptions, the text of the comments
  and reviews of the pull requests that it counts, and the Agent Session ID
  values of issues. It keeps them in memory only and sends none of them, only
  counts. It asks GitHub for no title and no commit message.
- **Skills.** A skill's name, whether a file is its body or a reference, the
  file's name and its size, and the number and total size of the skill's
  reference files. No path and no content.

The two tools do send more than this to Alloy on loopback, including command
text and file paths. Any process on the machine can also post to that port, and
what it posts goes through the same allowlist. From a sender, Alloy accepts only
seven events, the fields that the schema lists for each, and in each text field a
value of that field's form: a session ID cannot hold an address, nor a file
name a path. A name in the right form passes, so `skill_name`, `file_name`,
`repository`, `task_repository`, `pull_numbers` and `issue_numbers` can say
something about your work, as the names above do.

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
| `agent` | always, except on [the work records](#work-records), which describe an issue and not a tool | `claude-code` or `codex`; on `task.session`, the tool of the session |
| `machine` | always | the chezmoi machine name, stamped by Alloy; `github-actions` on the CI review's records |
| `source_event` | always | the tool's own event name, the `agent_usage.*` name that a sender posted, or on the CI review's records `assistant`, `tool_result` or `permission_denials`, for tracing a record back |
| `thread_id` | when known | one line of work: a main conversation or one subagent. Claude Code's `agent_id`, else its session ID; Codex's thread ID |
| `session_id` | Claude Code; on Codex only in records from the two hooks and on `task.session` | the main conversation that a thread belongs to. For a Codex main thread it equals `thread_id` |
| `event_id` | when known | keeps parallel records apart. On `tool.*` events it is the call ID, which an approval and its call share, and on `usage.attributed` and the CI review's `model.request` the response ID. On other events it is not a join key |
| `agent_version` | when known | the tool's version |
| `repository` | when known | see [Repository name](#repository-name) |
| `outcome` | on `model.request`, `tool.call`, `tool.wrapper`, `context.compact` and `hook.run` | `success`, `failure`, `cancelled`, `running` or `unknown` |
| `duration_ms` | when known | how long the work took; a decision has none |

### Events

Each event comes from these source events and adds these fields:

| `event` | Meaning | Claude Code source | Codex source | Added fields |
| --- | --- | --- | --- | --- |
| `model.request` | a model response with token counts | `api_request` | `sse_event` of a completed response with token counts | `outcome`, `model`, `effort`, `tokens_input_uncached`, `tokens_input_cache_read`, `tokens_input_cache_write`, `tokens_output`, `ttft_ms`; Codex only: `tokens_output_reasoning`; Claude Code only: `cost_usd`, `request_origin`, `subagent_type`, `phase` |
| `usage.attributed` | the same Codex request as the usage hook saw it, with what Codex's own records lack | none | the usage hook's `agent_usage.request` | `request_origin`, `request_at`, `subagent_type`, `phase`, `model`, `effort`, `tokens_input_uncached`, `tokens_input_cache_read`, `tokens_input_cache_write`, `tokens_output`, `tokens_output_reasoning`, `cost_usd`, `cost_basis` |
| `model.error` | a failure to get a response | `api_error` | failed `api_request` and `websocket_connect`, and a completed `sse_event` with an error | `model`, `effort`, `error_scope`, `status_code`; Claude Code only: `attempts`, `request_origin`, `subagent_type`; Codex only: `error_phase` |
| `usage.cost` | a cost reported apart from its request | none | `turn_cost` | `model`, `effort`, `cost_usd` |
| `tool.call` | a tool call that returned | `tool_result` | `tool_result` | `outcome`, `tool_name`, `tool_kind`, `action`, `action_area`, `action_impact`, `program`, `mcp_server`, `mcp_tool`; Claude Code only: `phase`, and on the CI review's records `subagent_type`; Codex only: `process_id` |
| `tool.wrapper` | a call that only carries other calls | `tool_result` of `REPL` and `Poll` | `tool_result` of the built-in `exec` and `wait` | `outcome`, `tool_name` |
| `tool.approval` | a decision on a call | `tool_decision` | `tool_decision` | `tool_name`, `decision`, `decision_source`; Claude Code only: the `tool.call` fields from `tool_kind` to `mcp_tool`, and on the CI review's records `subagent_type` |
| `skill.use` | a skill was used | `skill_activated` | `skill_invocation` | `skill_name`; Claude Code only: `phase` |
| `skill.file` | a file of a skill was opened | the mod's `agent_usage.skill_file` | the usage hook's `agent_usage.skill_file` | `request_at`, `phase`, `skill_name`, `file_kind`, `file_name`, `file_bytes`, `compaction_count`; on a body also `reference_count` and `reference_bytes` |
| `subagent.run` | one subagent | `subagent_completed`, when it finishes | the hook's `SubagentStart`, when it starts | `subagent_type`; Claude Code only: `phase` |
| `session.context` | where a main thread works | none | the hook's `SessionStart` | none |
| `context.compact` | a conversation was compacted | `compaction` | the usage hook's `agent_usage.compact` | `outcome`, `tokens_before`, `tokens_after`, `phase`; Claude Code only: `trigger`; Codex only: `request_at` |
| `hook.run` | the hooks of one hook event finished | `hook_execution_complete` | none | `outcome`, `hook_event`, `blocking_count`, `failure_count` |
| `task.session` | a session worked on a GitHub issue | the issue job's `agent_usage.task` | the issue job's `agent_usage.task` | `task_repository`, `task_number`, `complexity`, `task_machine`, `session_tasks`, with `session_id` |

A record from the mod, the usage hook or the issue job carries only the fields
listed for it and the envelope's
`schema_version`, `event`, `agent`, `machine` and `source_event`, with no
`agent_version` or `duration_ms`. [Work records](#work-records), which the issue
job also sends, have no `agent` either. `task.session` has no `thread_id`, `event_id`
or `repository`, and its `machine` is `axmb`, the machine that sends it, not the
session's.

### Work records

The issue job's six-hour pass sends three more events. Each carries the
envelope without `agent`, and `pass_at`, the time of its pass. Adding them kept
schema version 1. These are the events:

| `event` | One record for each | Source | Added fields beside `pass_at` |
| --- | --- | --- | --- |
| `work.issue` | open issue, and completed issue in scope | `agent_usage.work_issue` | the fields below |
| `work.excluded` | [excluded pull request](#work-per-issue) | `agent_usage.work_excluded` | `task_repository`, `pull_number`, `exclusion_reason` (`shared` or `unlinked`), `merged_at`, and on a shared one `issue_numbers` |
| `work.pass` | finished pass, sent after its other records | `agent_usage.work_pass` | `issue_records` and `excluded_records`, the counts of those |

Times are milliseconds since the Unix epoch. A value that is not known is left
out, so it never reads as zero. `issue_numbers` lists the issues that a shared
pull request links, such as `2,3`; one of another repository of the account
reads as `name#8`, and one of another account is left out. The first 20.

A `work.issue` record has these fields:

| Field of `work.issue` | Meaning |
| --- | --- |
| `task_repository`, `task_number` | the issue |
| `issue_state` | `completed` or `open` |
| `started` | `1` when the issue has or had an Agent Session ID, or a linked merged pull request, else `0` |
| `session_count` | the different Agent Session ID values that the issue has had |
| `unmeasured_sessions` | those of them that are no `claude-code` or `codex` session on `axmb` or `axpc`, so that no usage can exist for them |
| `issue_type` | the Issue Type: `Task`, `Bug` or `Feature`, as an Epic gets no record. Left out without one; Alloy also drops a type that is not one of these |
| `complexity_first`, `complexity` | the first and the current Complexity, left out of an issue that has none |
| `rated_at` | when the first Complexity was set |
| `rule_version` | the [version of the rating rules](#rule-versions) |
| `created_at`, `session_at`, `completed_at` | when the issue was made, first got an Agent Session ID, and was completed |
| `completion_month` | the month of completion, `YYYY-MM`, in the time zone of `axmb` |
| `merged_pulls` | the linked merged pull requests that count. Left out when there is none, as is `pull_numbers` |
| `unmerged_pulls`, `shared_pulls` | the pull requests closed without a merge that link this issue and no other, and the merged ones excluded as shared. A closed one that links several issues counts for none. Always present |
| `pull_numbers` | the merged pull requests, such as `127,137`; one of another repository reads as `name#8`. The first 20 |
| `commits`, `elapsed_ms` | their commits without merge commits, and the time from the first of these to the last merge. This field and those below describe completed issues with a merged pull request only |
| `pr_rounds`, `unqualified_rounds` | the review rounds, and those that the review marks as partial |
| `max_pull_rounds` | the most rounds on one of the pull requests |
| `review_requests` | the `@claude review` comments. Left out when a reviewed pull request has none |
| `failed_reviews`, `inline_comments`, `unrecognized_comments` | notices that no review ran; inline comments, replies included, of reviews that have a text and of the review accounts' reviews without one; and comments of `claude` or `chatgpt-codex-connector` that fit no known form |
| `first_round_required`, `last_round_required` | the findings that require changes in the first round and in the last one. Left out when the record does not give them |
| `last_round_reported` | the findings that the last round reports, the important ones and the nits together. Left out when the record does not give them |

### Records of the Claude CI review

The CI review's records have `agent` `claude-code`, the session ID of the round as
`session_id`, and `agent_version` when the execution file
gives it. `phase` is `review` on `model.request` and `tool.call`, and absent from
`tool.approval`, as on a machine.

A round can use [subagents](./operations/ci/claude-review-adapter.md#subagents-and-models).
The record of a subagent's response or call has the subagent's ID as `thread_id`
and its `subagent_type`. One that the execution file gives in another form is
left out, and the record does not take the session ID in its place. Every other
record has the session ID as `thread_id`, except a record of the rest of a
model's tokens that is not the main session's alone, which has none. Each event
comes from a part of that file:

| `event` | `source_event` | One record for | Added fields |
| --- | --- | --- | --- |
| `model.request` | `assistant` | each distinct response | `event_id`, `outcome` `success`, `model`, `tokens_input_uncached`, `tokens_input_cache_read`, `tokens_input_cache_write`, `request_origin` `main` or `subagent`, `phase`, and `subagent_type` of a subagent; on the model's last response also `tokens_output` and `cost_usd` |
| `tool.call` | `tool_result` | each call with a result that was not refused | `event_id`, `outcome` `success` or `failure`, `tool_name`, `tool_kind`, `action`, `action_area`, `action_impact`, `phase`, `mcp_server` and `mcp_tool` for an MCP tool, and `subagent_type` of a subagent |
| `tool.approval` | `permission_denials` | each refused call | `event_id`, `tool_name`, `decision` `denied`, `decision_source` `policy`, `tool_kind`, `action`, `action_area`, `action_impact`, `mcp_server` and `mcp_tool` for an MCP tool, and `subagent_type` of a subagent |

These records differ from a machine's in these ways:

- The input counts of a record with an `event_id` are those of one request, as on
  a machine.
- The execution file gives output tokens and cost only as totals for each model.
  The model's last response carries both, so their sums are right for a round
  and the values of one record are not.
- The execution file leaves out the final response of each subagent, so that
  response shows only in the totals of its model.
- When a model's responses hold fewer input tokens than its totals, or it has
  totals and no response, one more record carries the rest. It has `outcome`
  `unknown` and no `event_id`. Without a response, it also carries
  `tokens_output` and `cost_usd`. It can cover several requests, so leave it out
  of a figure for context size or for the number of requests. Such a count still
  misses each subagent's final response. The record has the session ID as
  `thread_id` when its `request_origin` is `main`, and no `thread_id` otherwise.
- A record that carries the totals of a model, or the rest of them, has
  `request_origin` `subagent` when the model answered subagents alone. It has
  none when the model answered both the main session and subagents, and none
  when a round used subagents and shows no one whom the model answered. The
  cost and output tokens of a CI round therefore cannot be split by origin. The
  last response of a model keeps its own `thread_id` and `subagent_type`, so
  they cannot be split by thread or subagent type either.
- A round that ends in an error does not show that a request failed, so no record
  is a `model.error` or has `outcome` `failure` for `model.request`.
- A refused call that Claude Code leaves out of its `permission_denials` list, as
  reported for file calls in some versions, is recognized by the text of its
  error result. That text is not sent.
- No record has `effort`, `duration_ms`, `ttft_ms` or `program`.

### Values

These fields hold the same values for both tools, except where a tool is named:

- **Tokens and cost.** The three input fields never overlap, so total input is
  their sum. `tokens_output_reasoning` is part of `tokens_output`. `cost_usd`
  is the tool's own estimate on `model.request` and `usage.cost`, and the usage
  hook's estimate from list prices on `usage.attributed`. Do not add Codex's
  `usage.cost` to its `usage.attributed`: both are Codex's cost. A Codex request
  whose model has no listed price has token counts only.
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
  `main` (`sdk` and values that start with `repl_main_thread`) or `other`. The
  CI review has no `query_source` and follows
  [its own rule](#records-of-the-claude-ci-review).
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
- **`phase`** is `planning_research`, shown as "planning and research",
  `implementation`, `review` or `delivery`, as the [phase rule](#phases) decides.
  On Claude Code's records Alloy takes it from the attribute that the mod adds,
  `plugin_attr.phase`, and leaves out any other value. The records of a tool call
  carry the phase from before the call had its effect.
- **`request_at`** is when the request, compaction or opening happened, in UTC
  to the millisecond. A record of the usage hook can carry a
  [later timestamp](#the-codex-estimate-and-coverage).
- **`request_origin` of `usage.attributed`** is `main`, `subagent`, `compact` or
  `approval_review`, Codex's internal review of a call that needs approval. An
  approval review's request counts toward the session that it serves, in the
  main conversation's phase. A Codex subagent without a role has the
  `subagent_type` `default`.
- **Sizes of a Codex compaction.** `tokens_before` is the input of the request
  that wrote the summary, and `tokens_after` is Codex's own estimate of the
  context after it. Either is left out when the log does not give it.
- **`cost_basis`** is `list_price`, which marks `cost_usd` on `usage.attributed`
  as the usage hook's own estimate.
- **`file_kind`** is `body` for a skill's `SKILL.md` and `reference` for another
  Markdown file of the skill. `file_bytes` is the size of the file, and
  `compaction_count` how often the thread had been compacted by then.
- **`complexity`** accepts `Low`, `Moderate`, `High` and historical `Ultra`
  values. It is left out for an issue without a rating. Alloy drops an option
  that the field gains later until the rules list it.
- **`task_machine`** is `axmb` or `axpc`, the machine of the session, and
  `session_tasks` how many issues the session has.

### Repository name

The lowercased last segment of the `origin` URL, without `.git`, for both
tools. A missing `origin`, or one that is a local path, gives no repository. The
CI review takes the name of its repository from GitHub, in lower case. Two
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
so their names never match the table. The CI review's records use the same
names, except for the connector calls below. Among shell commands they name only
one that starts with `gh pr view`, `gh pr diff` or `gh pr comment`, and any other
is `other` without a `program`.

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
| call an MCP tool, except as a [GitHub connector](#action-names) does below | `mcp.call` | `mcp` | `unknown` |
| list or read MCP resources | `mcp.read` | `mcp` | `inspect` |
| manage a worktree | `git.worktree` | `control` | `change` |
| use a skill, keep tasks, plan, ask the user, request permission or look up tools | `skill.use`, `task.update`, `plan.update`, `user.ask`, `permission.request`, `tool.search` | `control` | `none` |
| are not in the table | `other` | `other` | `unknown` |

The names of the tools other than the shell are listed in two places:
[`config.alloy.tmpl`](../config/dot_config/alloy/config.alloy.tmpl), for both
agents, and the usage step of
[`claude-review.yaml`](../.github/workflows/claude-review.yaml), for Claude
Code's tools only. A change to a Claude Code tool's entry goes into both. The
connector tools below are listed in Alloy only, so the CI review records such a
call as `mcp.call`.

A GitHub connector's call that creates, changes, comments on, makes ready or
merges a pull request or an issue has the `action` of the `gh` command with the
same effect, with `tool_kind` `mcp`, `action_area` `github` and `action_impact`
`publish`. Alloy knows these connectors by their server name: GitHub's MCP
server as `github`, as `claude.ai GitHub` or as a plugin's, and the GitHub tools
of Codex's `codex_apps` server. Every other call of a connector stays
`mcp.call`, reads included. The connectors' tools take these actions:

| `action` | Connector tools |
| --- | --- |
| `github.pr.create` | `create_pull_request` |
| `github.pr.update` | `update_pull_request`, `update_pull_request_branch`, `mark_pull_request_ready_for_review`, `convert_pull_request_to_draft`, `label_pr`, `request_pull_request_reviewers`, `remove_pull_request_reviewers` |
| `github.pr.merge` | `merge_pull_request`, `enable_auto_merge` |
| `github.pr.comment` | `reply_to_review_comment`, `add_reply_to_pull_request_comment`, `update_review_comment` |
| `github.pr.review` | `add_review_to_pr`, `create_pull_request_review`, `create_and_submit_pull_request_review`, `pull_request_review_write`, `submit_pending_pull_request_review`, `add_comment_to_pending_review` |
| `github.issue.create` | `create_issue`, and `issue_write` with the method `create` |
| `github.issue.update` | `update_issue`, `add_issue_assignees`, `remove_issue_assignees`, `add_issue_labels`, `remove_issue_label`, `lock_issue_conversation`, `unlock_issue_conversation`, and `issue_write` with the method `update` |
| `github.issue.comment` | `add_comment_to_issue`, `add_issue_comment`, `update_issue_comment` |

A connector comments on a pull request through its issue comment tool, so such a
comment reads as `github.issue.comment`, where `gh pr comment` is
`github.pr.comment`. An `issue_write` record that gives no method, such as an
approval without the call's arguments, stays `mcp.call`.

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
set no action. The rule does not reach a string that holds more than three
substitutions, or backticks in a string that also holds other text: what runs
there is removed with the quoted text. Of a substitution written over several
lines, at most eight lines are read, and none after a line that holds
parentheses.

## Counting rules

A figure made from the records follows these rules.

### Which records to sum

A total over both tools takes Claude Code's `model.request` and Codex's
`usage.attributed`, which report the same requests once each. Codex's own
`model.request` stays as the check on the usage hook, so a query that sums both
of Codex's events counts its requests twice. Skill loads are counted from
`skill.file` alone. `skill.use` stays as before and is not added to them.

### Tasks

A task is one GitHub issue of the `axross` account, with its Complexity. Tasks
are counted as follows:

- The issue job reads the issues that are open or were closed in the last 14
  days, not those lately updated, because setting a field did not change an
  issue's update time in a test.
- A field holds one session and is overwritten when another takes over. The job
  therefore keeps every pair of issue and session that it has seen in
  `~/.local/state/alloy/task-sessions.json`, drops a pair 14 days after it last
  saw it, and sends all of them each time.
- A task's use is the sum of all sessions that have held it. A session with
  several issues is divided equally among them, by `session_tasks`, so that
  totals add up. A session with no issue is "no task".
- The latest record wins, so the latest Complexity counts.
- The job sends the sessions of `axmb` and `axpc` and drops those of `pbmb`,
  which sends no usage. When `gh` fails, it sends the pairs that it already
  knows.

### Work per issue

Every six hours, the issue job counts the work of each issue from GitHub
([`agent-usage-work.mjs`](../config/dot_config/alloy/agent-usage-work.mjs)).
These records join [`task.session`](#tasks) by repository and number.

**Scope.** A repository of the account is in scope when an issue of it that is
not an Epic has had a Complexity value. There, every open issue counts, and
every issue closed as completed at or after the repository's first rating. Epics
are left out, because by rule they have no Complexity. Open issues are only
counted, not compared, so the pass reads no commit, comment or review for them,
and their records have no measure of these.

**First rating.** An issue's first Complexity is the earliest value that the
field's events show. A value with no event that added it counts from the
creation of the issue. An event keeps the option name of its time, so a first
rating of `Medium`, the former name of `Moderate`, counts as `Moderate`. Another
renamed option needs its old name in `FORMER_RATINGS` of `agent-usage-work.mjs`,
or its issues look unrated.

**Linking.** A pull request belongs to an issue through GitHub's closing
references, or through a line of its description that starts with `Part of #N`
or `Part of OWNER/REPOSITORY#N`. Only the first issue of such a line counts, so
"Part of #5, which is part of #2" links 5 alone. A quoted line, fenced code and
an HTML comment do not link, and neither does a list item. A `<!--` in inline
or fenced code opens no comment, here and where a review is read; in an
indented code block it still does. A link to an Epic is ignored. Only the pull
requests of repositories in scope are read, so a link from another repository's
pull request is missed. Open pull requests are not counted. GitHub records a
closing keyword only in a pull request into the default branch, so a stacked
pull request that says "Closes #N" does not link; a `Part of #N` line does.

**Excluded pull requests.** A merged pull request that links several issues, or
none, counts for no issue. One merged since its repository's first rating is a
`work.excluded` record, and so is a shared one of any date that links an issue
with a record. Each issue that it links counts it in `shared_pulls`, so that the
records, by their `issue_numbers`, show what each count holds. Once it is linked
to one issue, it leaves the list at the next pass.

**Commits and elapsed time.** A commit that two pull requests of an issue hold
counts once. Elapsed time starts at the authored time of the first commit, ends
at the last merge and includes waiting.

**Rounds.** A round is one result of a review of a merged pull request:

- A submitted formal review that has a text, from any account.
- An ordinary comment that reads as a result. For `claude` and
  `github-actions`, it starts with a `Code review`, `Review summary` or
  `Review of <commit>` heading or with "No issues" or "No findings", or states a
  number of important findings and nits near its start. For
  `chatgpt-codex-connector`, it starts with `Codex Review`, with a
  `Review result`, `outcome` or `finding` heading, with "No issues" or "No
  findings", or with such a number. Its summary comment, which it edits in
  place, is no round.
- Inline comments that a review account left in reviews without a text, when at
  least one of them is new and not a reply: one round for each account, commit
  and run. The review accounts are these two, `github-actions`, which counts as
  `claude` here, and `amp-for-github`. A review that found something can end with
  inline comments alone. Without this item, that round would be missed, and the
  clean result after the fix would read as the first round.

A run ends at the next review request, or at the account's next result. Inline
comments add no round when the same account posted a result, or a notice that no
review ran, at or after their time in the same run. A result posted before them
covers them too, unless it is a formal review of another commit, or their commit
was authored later than it. A notice posted before them does not. A person's
review without a text is never a round, and neither is a reply.

A notice that no review ran, such as a skipped draft, a usage limit or a diff
that could not be read, is a failed attempt and no round. Another comment of
`claude` or `chatgpt-codex-connector` counts in `unrecognized_comments`. One of
`github-actions`, which also posts other things, or of `amp-for-github` does not.

**Partial reviews.** A review that its own words mark as partial counts in
`unqualified_rounds` and states no number. Within its first 400 characters, a
mark such as "Review incomplete", "coverage is partial", "not a clean result",
"not full coverage" or "this is a partial first round" is enough. So is a clean
outcome that holds only for what was read or could be done, such as "No issues
found in the checks I could complete"; one that holds for the whole diff limits
nothing. Further down, only a statement about the round itself is, such as
"treat this round as incomplete for those files", "the review is partial",
"this is a partial second pass" or "before this is treated as reviewed", and
not one in a quote or in code. A list of coverage gaps or of what was not
checked, without such a statement, is routine: the review keeps the number that
it states.

**Findings.** A review states its findings as important findings and nits, such
as "1 important, 2 nits", near its start or at the start of a line of its own.
The important ones are what requires changes, and nits do not count among them;
the two together are what a review reports. A review that states no number
gives zero, of both, when it says within its first 400 characters that it found
nothing, such as "No issues found", or opens with "0 findings" or "0 issues", and has no inline comment,
neither its own nor one of its run that it covers. Such a count of zero gives
nothing where the review also names important findings that are left or carried
forward. A count in a tally stays, with inline comments or without. Lines of
their own that agree on the important ones and not on the nits give no count of
findings reported. A partial review, and one with findings and no number, give
no record. With several pull requests, the first rounds add up and so do the
last ones; one unknown value leaves its sum out. A pull request without a round
adds nothing to either.

#### Rule versions

`RULE_VERSIONS` in the job lists each version of the Complexity rating rules.
Version 1 has no pull request. Version 2 starts with the pull request for
[three tiers](https://github.com/axross/dotfiles/pull/199). Each change to
the rules adds a `RULE_VERSIONS` entry with its repository and pull request number.

The job reads that pull request's merge time from GitHub. An issue first rated
at or after that time, or unrated and made at or after it, has the new version,
and every other one the earlier. Until the merge, all have the earlier version.
A machine that applies the change later follows the old rule for that time, and
its issues still read as the new version. The separate update to GitHub
field descriptions can also lag behind the merge.

#### When a pass runs

A pass starts with the first run of the job that comes six hours after the last
attempt, and notes the attempt in `~/.local/state/alloy/work-pass.json`; delete
that file to make the next run start one. It repeats a failed request once. If a
request still fails, a list cannot be read to its end or the pass takes more
than 13 minutes, it sends nothing and writes the reason to `tasks.log`, and the
next attempt comes six hours later. The 15-minute pass runs first and does not
depend on it.

A pass on 2026-12-25 made 132 requests for its 279 issue records, cost 132 of
the 5,000 points that GitHub's GraphQL API allows in an hour, and took 185
seconds: 114 for the issues, 50 for the lists of pull requests and 14 for the
commits, comments and reviews of the 119 pull requests that it counted.

Every pass reads all of this again:

- every issue of every repository of the account that has one, 2,858 then;
- every closed pull request of the repositories in scope, for its description
  and closing references;
- the commits, comments and reviews of the pull requests of every completed
  issue in scope, which stays in scope for good.

In the 30 days before, the account gained about 600 issues and closed about 660
pull requests. At that rate, the two lists add about 30 seconds a month, and the
pull requests that are counted at most about 65 more, if every new one is. The
13-minute limit would then be reached after about six months. A pass
that reaches it logs `out of time` and sends nothing, and after 14 days without
a pass the records age out.

The first four passes under `launchd`, on 2026-12-26 and 2026-12-27, took 249,
409, 155 and 157 seconds for 281 to 285 issue records. Why the second took
longer is not known. The estimate above starts from the pass of 185 seconds. From
409 seconds, the same growth would reach the limit after about four months.
[Issue #201](https://github.com/axross/dotfiles/issues/201) tracks keeping a
pass below the limit.

#### Coverage and retention

Each pass sends every issue in scope again with its current values, so an issue
that was completed long ago stays visible although Loki keeps records for 14
days. The values are those that GitHub holds at the time of the pass: an edited
description or a deleted comment changes them. Without a pass for 14 days, the
records age out. What a record joins from telemetry, such as a session's cost,
covers the last 14 days only.

### Phases

The main conversation starts in `planning_research` and moves as follows:

| To | When |
| --- | --- |
| `implementation` | from any phase, at a change: an edit of a file inside a Git work tree, outside temporary and agent-memory folders; a shell command that writes such a file; a `git commit` that succeeds, wherever it is made, and one before `;` or a newline even if it failed; or the start of an `implementer` |
| `review` | from `implementation`, when a `reviewer` starts or a pull request is created as a draft; from `planning_research`, when the session reads a pull request's diff, checks it out or posts a review on it |
| `delivery` | from any phase, when a pull request is created ready, marked ready or merged |
| `planning_research` | after a `delivery`, at the next message that a person sends, even if a later fix moved the phase to `implementation` meanwhile; and at `/clear` |

After a person merges a pull request, the first message usually asks for the
remaining steps, so that message stays `delivery` and the one after it starts
`planning_research`. To tell that message apart, the rule asks GitHub through
`gh` whether the pull request was merged before the message, without delaying the
turn; with no answer within three seconds, or sooner where Codex waits for its
hook at `Interrupt` and `SessionEnd`, or when the agent itself merged, the message
starts `planning_research`. A notification, an agent's message, a
`rex-sessions` notice and a `[child-session report` line are not a person's
message.

A change by a subagent moves the main conversation too, as does a subagent that
reads a pull request's diff, which then counts as review itself. A subagent
keeps the phase in which it got its latest task: a reviewer that starts during
planning counts as planning. A message that resumes a Claude Code subagent is a
new task; one that reaches a Claude Code subagent while it is still running is
not. Fixing what a review found is implementation. A session that never changes anything counts wholly as
planning and research, unless it reviews a pull request. A request belongs to
the phase in force when it was sent, so the request that makes the first edit
still counts as planning. For Codex, the usage hook takes the phase in force when
the request's usage appears in the log, which Codex writes before the results of
the calls that the response made. A compaction counts toward the phase in which
it happens.

A shell command writes a file where it redirects into it, edits it with `sed -i`
or `perl -i`, writes it with `tee`, `patch` or `git apply`, or copies or moves
something to it with `cp` or `mv`. Only the target counts, so moving a file out
of a work tree does not. In PowerShell, redirections, `Set-Content`,
`Add-Content`, `Out-File` and `Tee-Object` count.

A command whose effect cannot be read from its text, such as a script that writes
files, is missed until the next of these events. So are the following commands:

- a `gh api` call that writes, such as one that merges;
- a command inside `$(...)` or backticks, except in `name=$(...)`;
- a command that a script passes as a string to another shell, such as with
  `bash -c` or `zsh -lc`;
- `Copy-Item` and `Move-Item`, also as PowerShell's `cp` and `mv`.

A command that may not have run, or may have failed although its script
succeeded, is not counted either, whether it writes a file, commits or runs `gh`.
These commands are the following:

- a command inside `if`, a loop, `case` or a function body;
- a command behind `!`;
- a command after `||`, or before it unless what follows only leaves, as in
  `cd dir || exit`;
- a command that `&` sends to the background;
- a command in a PowerShell block other than the one after `if ($?)`.

A script succeeds where its last command does. A `gh pr create`, `ready` or
`merge` that anything but `&&` follows therefore counts only where the output
shows that it worked: the pull request's URL for a new one, and `gh`'s message
for one marked ready. `gh` prints nothing for a merge there, so such a merge is
not counted. A `git commit` in a pipeline counts only where the output holds its
commit line.

### Skills

A skill is a folder that holds a `SKILL.md` under a known root: the user's and
the work tree's `.agents/skills`, `.claude/skills` and `.codex/skills`, and
plugin folders. Its body is `SKILL.md`, and its references are its other
Markdown files. Opened skill files are counted as follows:

- A file counts as opened when the Skill or Read tool opens it, or a shell
  command names it as an operand of `cat`, `sed`, `head`, `tail`, `less`, `bat`,
  `rg`, `grep`, `treemd` or `Get-Content`. For Claude Code, a skill typed as
  `/name` or preloaded into a subagent counts too, and for Codex a skill that
  its log holds as a `<skill>` block, which Codex inserts, or lists as a part of
  a person's message. No real log with either has been seen.
- One thread that opens one file counts once between two compactions, however
  many parts it reads.
- A repeat is the same skill body opened by more than one thread of a session,
  or again after a compaction.
- The size is that of the whole file, not of the part that was read.
- Whether a loaded skill was needed cannot be measured.

### The Codex estimate and coverage

Codex reports no cost, so the usage hook estimates `cost_usd` from API list
prices in a table that is kept by hand. The estimate is not a bill and not a
share of a ChatGPT plan. It goes stale when a price changes, and a request of a
model without a listed price has its tokens and no `cost_usd`. An approval
review's model has no list price, so its tokens count and its cost does not.

The hook reads Codex's session log, whose format Codex calls unstable. An
untrusted or failing hook, or a changed format, leaves requests out. The share
of Codex's tokens that it [covered](#hook-coverage) shows that as a gap rather
than as low use. A request from before the hook's installation, or more than two
days old when the hook first sees it, is not sent. Loki does not keep a record
that arrives much later than its timestamp, so the hook puts a record's
timestamp at most 45 minutes back, and `request_at` holds the true time: a chart over time can show
a request of a longer turn up to that turn's length too late. After an outage of
Alloy, or when the hook first sees older records, the whole late period shows
together at about the time it was sent, at most 45 minutes before it; totals and
`request_at` stay right.

The hook writes each batch of records to its state before it sends it, and
removes it after Alloy accepted it. A batch that was interrupted is sent again
unchanged, and Loki keeps identical records once. Records that would share a
timestamp are stamped a nanosecond apart. A batch in which a timestamp
is more than 55 minutes old gets new timestamps first, so that none is sent older
than that. Such a batch can count twice if Alloy had accepted it just before the
hook was stopped.

## Queries

These LogQL queries read records from Claude Code and Codex.
[Limits](#limits) says how they were checked. Run them as
instant queries in Grafana, which fills in `$__range`. Start with the last 24
hours unless the example gives a shorter range. If Loki hits the series limit,
shorten the selected range. A fixed lookback in the query needs its own edit.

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

Claude Code reports no `tool.call` for a denied call, while Codex can report a
failed one. For calls with an `event_id`, the query excludes a call when the
selected range contains its `denied` or `cancelled` decision and no `allowed`
decision. A decision can be missing or fall outside the range. Calls without
an ID from the same tool can count as one.

Start with five minutes and shorten the range if Loki hits the series limit.
At one busy evaluation time, five minutes returned results and 15 minutes
exceeded the limit.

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
`model.request` and Codex reports a `model.error`. The query counts both.
Counts compare only within one `error_scope`, and a broken Claude Code stream
may count twice.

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

### Cost by repository and phase

Claude Code's requests and the usage hook's Codex requests, each once. Records
from before the mod and the hook have no `phase`, and no Codex cost:

```logql
sum by (agent, repository, phase) (
  sum_over_time({service_name="agent-usage-claude-code"} | event="model.request" | keep agent, repository, phase, cost_usd | unwrap cost_usd [$__range])
)
or
sum by (agent, repository, phase) (
  sum_over_time({service_name="agent-usage-codex"} | event="usage.attributed" | keep agent, repository, phase, cost_usd | unwrap cost_usd [$__range])
)
```

### Hook coverage

The share of Codex's output tokens that the usage hook reported:

```logql
sum(sum_over_time({service_name="agent-usage-codex"} | event="usage.attributed" | keep tokens_output | unwrap tokens_output [$__range]))
/
sum(sum_over_time({service_name="agent-usage-codex"} | event="model.request" | keep tokens_output | unwrap tokens_output [$__range]))
```

The two sides carry different timestamps, so a range that starts or ends inside
a turn can give a share a little above or below the true one.

### Splitting by session

Fourteen days can contain more sessions and threads than [Loki's series
limit](#limits) allows. Ask for a figure with one series per session or thread
in sixteen parts, one for each last character of the ID. Merge the parts
outside Loki, for example with a Grafana SQL expression. IDs end in
hexadecimal characters. Use `session_id=~".*0$"` to `session_id=~".*e$"` and a
sixteenth part,
`session_id!~".*[0-9a-e]$"`, which holds `f` and everything else, so that no ID
is left out. In a filter on a field, Loki reads `.*` followed
by literal text, such as `.*c`, as "contains c", which puts most sessions into
several parts, as seen in Grafana Cloud on 2026-12-23. The `$` anchors the
match to the end. A part that comes close to the limit needs a finer split.

The first part of the cost of each session:

```logql
sum by (agent, session_id) (
  sum_over_time({service_name="agent-usage-claude-code"} | event="model.request" | session_id=~".*0$" | keep agent, session_id, cost_usd | unwrap cost_usd [$__range])
)
or
sum by (agent, session_id) (
  sum_over_time({service_name="agent-usage-codex"} | event="usage.attributed" | session_id=~".*0$" | keep agent, session_id, cost_usd | unwrap cost_usd [$__range])
)
```

The first part of each session's tasks, with the latest Complexity and
`session_tasks` of each. The value is the time of that record. Divide a session's
figure by `session_tasks` to give each of its tasks its share:

```logql
topk by (session_id, task_repository, task_number) (1,
  max_over_time({service_name="agent-usage-tasks"} | event="task.session" | session_id=~".*0$" | label_format at=`{{ __timestamp__ | unixEpochMillis }}` | keep session_id, task_repository, task_number, complexity, session_tasks, at | unwrap at [14d]) by (session_id, task_repository, task_number, complexity, session_tasks)
)
```

These two queries ran in Grafana Cloud with real records on 2026-12-23, as did
those under [Cost by repository and phase](#cost-by-repository-and-phase) and
[Hook coverage](#hook-coverage).

### Work of each issue

These queries ran in Grafana Cloud with real records on 2026-12-27. A figure
comes from one pass, the newest whole one, so that sending the records again
changes no total.

The passes, with `issue_records` as the value:

```logql
max_over_time({service_name="agent-usage-tasks"} | event="work.pass" | keep pass_at, issue_records, excluded_records | unwrap issue_records [14d]) by (pass_at, excluded_records)
```

The records of the issues, in the first of ten parts by the last digit of the
number, `.*0$` to `.*9$`. Each series is one set of values that an issue had,
and its value is the last pass that sent that set. The same query with
`min_over_time` gives the first such pass:

```logql
max_over_time({service_name="agent-usage-tasks"} | event="work.issue" | task_number=~".*0$" | keep task_repository, task_number, pass_at, issue_state, started, session_count, unmeasured_sessions, issue_type, complexity_first, complexity, rated_at, rule_version, created_at, session_at, completed_at, completion_month, merged_pulls, unmerged_pulls, shared_pulls, pull_numbers, commits, elapsed_ms, pr_rounds, max_pull_rounds, unqualified_rounds, review_requests, failed_reviews, inline_comments, unrecognized_comments, first_round_required, last_round_required, last_round_reported | unwrap pass_at [14d]) by (task_repository, task_number, issue_state, started, session_count, unmeasured_sessions, issue_type, complexity_first, complexity, rated_at, rule_version, created_at, session_at, completed_at, completion_month, merged_pulls, unmerged_pulls, shared_pulls, pull_numbers, commits, elapsed_ms, pr_rounds, max_pull_rounds, unqualified_rounds, review_requests, failed_reviews, inline_comments, unrecognized_comments, first_round_required, last_round_required, last_round_reported)
```

For excluded pull requests, both use `event="work.excluded"` and `pull_number`:

```logql
max_over_time({service_name="agent-usage-tasks"} | event="work.excluded" | pull_number=~".*0$" | keep task_repository, pull_number, pass_at, exclusion_reason, issue_numbers, merged_at | unwrap pass_at [14d]) by (task_repository, pull_number, exclusion_reason, issue_numbers, merged_at)
```

Loki cannot join these itself. Run the queries as instant queries, and combine
them in a Grafana SQL expression. A label that a record lacks is `NULL` there,
and `=` matches no `NULL`, so a join on the labels with `=` drops rows: stack
the two results of each part with `UNION ALL` and `GROUP BY` the labels, or
join them with `<=>`. By default, Grafana refuses a SQL expression whose inputs
hold more than 100,000 cells, which are rows times columns over every query
that it reads, or whose text is longer than 10,000 bytes, and stops one that
runs longer than 10 seconds. So a panel keeps in `keep` and `by` only the labels
that it needs. The message for a long text says "characters", but on 2026-12-27
Grafana counted bytes, of which a Japanese character has three.

On 2026-12-27, both ways of combining the ten parts of the issue records gave
the same issue counts and the same sums of commits and review rounds, with six
labels besides `pass_at`, in about two seconds each.
[The dashboard's tab](#how-the-tab-reads-the-records) also uses `UNION ALL`, but
on labels that it has joined into one.

Then:

1. An issue belongs to a pass when the lowest first pass of its series is at
   most that pass, and the highest last pass is at least that. The same holds
   for an excluded pull request.
2. A pass is whole when its `work.pass` record is there and as many issues
   belong to it as `issue_records` says, and as many excluded pull requests as
   `excluded_records`.
3. Take the newest whole pass. For each issue that belongs to it, leave out the
   series whose first pass is after it, which a newer unfinished pass sent, and
   take the one with the highest last pass of those that remain.

Step 3 takes a wrong series in one case: a newer unfinished pass gave an issue a
value that it had before the taken pass, and no longer had then.

What a record joins from telemetry, such as a session's cost, is the sum over
the issue's sessions in [`task.session`](#tasks). Divide each session's tokens
and cost by its `session_tasks`, the number of its issues, so that none counts
twice. Reviewer runs and models cannot be divided, so an issue with a session
of several issues shows "shared session" for them. Show instead of any value
from telemetry:

- "expired" when `session_at`, or without it `created_at`, is more than 14 days
  old, whatever else holds, because its telemetry has begun to age out;
- else "no record" when the sum would lack a session: `session_count` is 0,
  `unmeasured_sessions` is above 0, `task.session` holds fewer different
  `session_id` values for the issue than `session_count`, or one of those
  sessions has no usage record.

A part holds one series for each issue, and one more for each time that an
issue's values changed within 14 days. The limit of the SQL expression comes
first, since both queries give each series a row there and the parts add up:
with all 31 labels of an issue, about 1,500 series fit, and with 10, about
3,800. On 2026-12-25 a pass sent 279 issue records. Past that limit, a panel
asks for fewer labels or for one repository. Ten parts reach [Loki's series
limit](#limits) at about 5,000 issues with unchanged values; split by the last
two digits, in 100 parts, before a pass sends 3,000 issue records.

#### How the tab reads the records

The **Complexity Analysis** tab of the Agent usage dashboard compares completed
issues by their first Complexity. Its definition is kept in Grafana, not in this
repository.

To use fewer cells, `label_format` joins the values that a panel needs into one
label, with `|` between them, and the SQL splits them again. A missing value is
then an empty string and not `NULL`, so after `UNION ALL` it is enough to
`GROUP BY` that label. A part without records would make the SQL fail, so the
query of each part also returns one placeholder row, which the SQL drops.

The tab splits its queries less than the sections above advise, into these
numbers of parts:

- issues: five
- excluded pull requests: two
- pairs of tasks and sessions: two
- usage by session: two for Claude Code, one for Codex
- reviewer runs: four for Claude Code, one for Codex

Choosing one repository in the tab does not reduce the series, because the SQL
applies that filter after Loki has returned them all. The following table
compares the largest figures in the tab on 2026-12-27 with their limits:

| What | Largest in the tab | Limit |
| --- | --- | --- |
| Series that a query counts, by session and thread, for reviewer runs | 213 | 500 |
| Series of a query by session | 124 | 500 |
| Series of a query by issue | 63 | 500 |
| SQL text of one panel | 9,856 bytes | 10,000 bytes |

The series by session and thread grow with the use of the last 14 days. With
unchanged values, those by issue reach the limit at about 2,500 issue records,
against 285 on that day. Split a query further before it comes close. Each part
lengthens the SQL, so shorten that of the per-issue panel first.

A panel with tokens, cost or reviewer runs takes about 10 to 18 seconds in all,
with Loki's queries. None has reached the 10-second limit of the SQL expression.

### Repository, subagent type and session

Claude Code's usage records supply their own repository and session, and its
model requests supply their subagent type. Codex's own usage records need a
thread lookup. The usage hook's `usage.attributed` already carries that
context. The queries below read the tools' own records.

The usage queries look up Codex context over 14 days. The tool-call query
looks up both tools over 24 hours because neither reports the subagent type
on its calls, apart from the records of the
[Claude CI review](#records-of-the-claude-ci-review). If Loki hits the series
limit after you shorten the selected range, shorten the fixed lookup in the query
too. Missing values and context outside the lookup appear as `unattributed`.

The three usage attribution queries sum `tokens_output`. For another token
field, or for the tools' own cost in `cost_usd`, replace it in both `keep` and
`unwrap` on each of the two lines that hold them. That cost excludes the usage
hook's Codex estimate. [Cost by repository and phase](#cost-by-repository-and-phase)
reads the estimate from `usage.attributed`. For Codex, the repository query
uses the latest repository the thread reported within the lookback, including
context from the usage hook.

By repository:

```logql
sum by (repository) (
  sum by (agent, repository) (
    sum_over_time({service_name="agent-usage-claude-code"} | event=~"model.request|usage.cost" | label_format repository=`{{ .repository | default "unattributed" }}` | keep agent, repository, tokens_output | unwrap tokens_output [$__range])
  )
  or
  sum by (agent, thread_id) (
    sum_over_time({service_name="agent-usage-codex"} | event=~"model.request|usage.cost" | keep agent, thread_id, tokens_output | unwrap tokens_output [$__range])
  )
  * on (agent, thread_id) group_left (repository)
  (
    topk by (agent, thread_id) (1,
      max_over_time({service_name="agent-usage-codex"} | thread_id!="" | repository!="" | label_format at=`{{ __timestamp__ | unixEpochMillis }}` | keep agent, thread_id, repository, at | unwrap at [14d]) by (agent, thread_id, repository)
      or
      label_replace(
        sum by (agent, thread_id) (count_over_time({service_name="agent-usage-codex"} | event=~"model.request|usage.cost" | keep agent, thread_id [$__range])) * 0,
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
  sum by (agent, subagent_type) (
    sum_over_time({service_name="agent-usage-claude-code"} | event=~"model.request|usage.cost" | label_format subagent_type=`{{ .subagent_type | default "unattributed" }}` | keep agent, subagent_type, tokens_output | unwrap tokens_output [$__range])
  )
  or
  sum by (agent, thread_id) (
    sum_over_time({service_name="agent-usage-codex"} | event=~"model.request|usage.cost" | keep agent, thread_id, tokens_output | unwrap tokens_output [$__range])
  )
  * on (agent, thread_id) group_left (subagent_type)
  (
    topk by (agent, thread_id) (1,
      sum by (agent, thread_id, subagent_type) (count_over_time({service_name="agent-usage-codex"} | event="subagent.run" | thread_id!="" | subagent_type!="" | keep agent, thread_id, subagent_type [14d]))
      or
      label_replace(
        sum by (agent, thread_id) (count_over_time({service_name="agent-usage-codex"} | event=~"model.request|usage.cost" | keep agent, thread_id [$__range])) * 0,
        "subagent_type", "unattributed", "", ""
      )
    ) >= bool 0
  )
)
```

Tool calls by subagent type. Start with a six-hour range.

```logql
sum by (subagent_type) (
  sum by (agent, thread_id) (
    count_over_time({service_name=~"agent-usage-.+"} | event="tool.call" | keep agent, thread_id [$__range])
  )
  * on (agent, thread_id) group_left (subagent_type)
  (
    topk by (agent, thread_id) (1,
      sum by (agent, thread_id, subagent_type) (count_over_time({service_name=~"agent-usage-.+"} | event=~"subagent.run|model.request" | thread_id!="" | subagent_type!="" | keep agent, thread_id, subagent_type [24h]))
      or
      label_replace(
        sum by (agent, thread_id) (count_over_time({service_name=~"agent-usage-.+"} | event="tool.call" | keep agent, thread_id [$__range])) * 0,
        "subagent_type", "unattributed", "", ""
      )
    ) >= bool 0
  )
)
```

By session:

```logql
sum by (session_id) (
  sum by (agent, session_id) (
    sum_over_time({service_name="agent-usage-claude-code"} | event=~"model.request|usage.cost" | label_format session_id=`{{ .session_id | default "unattributed" }}` | keep agent, session_id, tokens_output | unwrap tokens_output [$__range])
  )
  or
  sum by (agent, thread_id) (
    sum_over_time({service_name="agent-usage-codex"} | event=~"model.request|usage.cost" | keep agent, thread_id, tokens_output | unwrap tokens_output [$__range])
  )
  * on (agent, thread_id) group_left (session_id)
  (
    topk by (agent, thread_id) (1,
      sum by (agent, thread_id, session_id) (count_over_time({service_name="agent-usage-codex"} | event=~"session.context|subagent.run" | thread_id!="" | session_id!="" | keep agent, thread_id, session_id [14d]))
      or
      label_replace(
        sum by (agent, thread_id) (count_over_time({service_name="agent-usage-codex"} | event=~"model.request|usage.cost" | keep agent, thread_id [$__range])) * 0,
        "session_id", "unattributed", "", ""
      )
    ) >= bool 0
  )
)
```

## Set up a machine

An apply places the files and starts nothing. The mod loads by itself in a Claude
Code session that starts after the apply. The usage hook needs mise's Node, and
on `axmb` the issue job needs mise's Node and `gh`, logged in to the `axross`
account with `gh auth login`. To start collecting, do these steps on `axmb` or
`axpc`:

1. [Apply the dotfiles](./installation/install-command.md), then install Alloy
   with [Homebrew](./installation/homebrew.md) or
   [WinGet](./installation/winget.md). Do not start the service that either
   package offers.
2. Create an access policy in Grafana Cloud for this machine with only the
   `logs:write` scope, and a token for it.
3. [Create the credential file](#the-credential-file).
4. Register Alloy, which also starts it now and at every later login. On
   `axmb` the same command registers the issue job, which runs at once and then
   every 15 minutes:

   ```sh
   ~/.config/alloy/agent-usage.sh register
   ```

   ```powershell
   pwsh -NoProfile -File "$HOME\.config\alloy\agent-usage.ps1" register
   ```

   Without mise's Node, `register` on `axmb` registers Alloy alone and says
   that it left out the issue job; run it again once Node is installed.

   At every start, the LaunchAgent and the Windows logon task go through the
   owner script's `run` command. It starts nothing unless the credential file is
   complete, names an `https://` endpoint and is readable only by you.

   On `axpc` the task is set to start again up to three times, a minute apart,
   when it fails. A refusal by `run` is not a failure.

   On `axpc` the package also installs a service that runs as SYSTEM. It is not
   used here. `register` and `status` print the command that disables it, which
   needs an administrator shell.

5. Add the Codex hooks, then start Codex and trust the new hooks when it asks.
   Each machine needs this once, and again after a change of a hook's command:

   ```sh
   ~/.config/alloy/agent-usage.sh hook-add
   ```

   ```powershell
   pwsh -NoProfile -File "$HOME\.config\alloy\agent-usage.ps1" hook-add
   ```

   `hook-add` appends these entries to `~/.codex/hooks.json`, which another
   tool also writes, so chezmoi does not manage that file:

   | Hook | Events | Registered |
   | --- | --- | --- |
   | repository | `SessionStart`, `SubagentStart` | with a timeout of 5 seconds |
   | usage | `Stop`, `SubagentStop`, `SessionStart` | as asynchronous, so that a turn does not wait |
   | usage | `Interrupt`, `SessionEnd` | with a timeout of 3 seconds |

   New entries go after existing ones, which keep their place, and Codex's trust
   in them depends on it. `hook-add` keeps the previous file as
   `hooks.json.agent-usage.bak`, refuses a file that is not valid JSON, and
   changes nothing when run again.

   The usage hook's command runs Node by its path under mise's
   `installs/node/latest`, which no Node update changes, so an update does not
   ask for trust again. A missing Node or script makes the command do nothing.
   On `axpc` the command is the unquoted path of
   `~/.config/alloy/report-usage.cmd`, which runs that Node: Codex runs a hook
   under PowerShell or `cmd`, and only an unquoted path reads the same in both.
   `hook-add` therefore refuses a home path that would need quoting.

6. Restart open Claude Code and Codex sessions so that they read the new
   settings.

The other commands of the owner script are `status`, `start`, `stop` and
`unregister`, which on `axmb` cover the issue job too. A running Alloy does not
reload its configuration, so after an apply that changes `config.alloy`, run
`stop` and then `start`. On `axmb`, after an apply that changes the events of
the [six-hour pass](#when-a-pass-runs), delete
`~/.local/state/alloy/work-pass.json` once Alloy has restarted. A pass that ran
before the restart posted to the old configuration, which accepts a work record
and drops what it does not know, so the job counts the pass as sent and waits
six hours. Without the file, the next run starts a pass. After an apply that
adds or changes a LaunchAgent's plist or the Windows task definition in
`agent-usage.ps1`, run `register` again: what is registered keeps the old one.
A machine that was set up before an apply added a hook also runs `hook-add`
again. The Windows task also starts the `pwsh.exe` that ran `register`, so run
it again after PowerShell is upgraded or reinstalled. `status` says when that
file no longer exists.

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
wrote to stderr. On `axmb`, `status` also says whether the issue job is loaded,
and the job writes why `gh` or the upload failed to
`~/.local/state/alloy/tasks.log`. In Grafana, the Explore query
`{service_name=~"agent-usage-.*"}` shows what arrived.

After changing the Alloy configuration, the hook scripts, the issue job or the
owner commands, run the fixture check from the checkout with an Alloy binary. It
needs chezmoi, git, Node and macOS's `python3`, uses synthetic data only and
sends nothing off the machine:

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
checks the hook script, the `hooks.json` commands, that the records of the
hook, the mod and the issue job's work pass come out as sent, the issue job
against a stand-in for `gh`, the registration of both jobs against a stand-in for
`launchctl`, and that `run` refuses a bad credential. The registration check
needs Homebrew's `grafana-alloy`, whose path the owner script names. Add
`--pwsh <path>` to check the PowerShell scripts too, with the
PowerShell binary itself rather than a version manager's shim, because the check
changes `HOME`. The Windows access rules on the credential are checked only on
Windows.

## Limits

The records and the counts made from them have these limits:

- The CI review's records are written when Claude ends. A round that is cancelled
  or reaches the job's time limit reports nothing, and neither does one whose
  execution file holds no result, as after a crash of Claude Code. A failed upload
  is not tried again.
- Alloy keeps unsent records in memory only and retries for the exporter's
  default time, a few minutes. Records are lost when the machine stays offline
  longer, when Alloy or the machine stops with records unsent, and while Alloy
  is not running. The agents work normally in all of these cases. The mod does
  not send a skill file record again when Alloy does not take it; the usage hook
  keeps its records and tries at its next run.
- The repository hook runs before the session goes on, so that a very short run
  does not lose its record. With an Alloy that hangs, each session or subagent
  start waits about two seconds, plus the start of PowerShell on `axpc`. The
  hook then gives up and succeeds, so it does not fail a Codex session.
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
- Grafana Cloud's free plan keeps logs for 14 days. Loki rejects a query if
  any part exceeds 500 series, even inside `count` or `topk`.
- A session that held an issue for less than 15 minutes can be missed, as is a
  pair while the job does not run. The job's searches give at most 1,000 open
  and 1,000 recently closed issues.
- The job runs Node from mise's `latest` install, and `gh` from mise's install,
  else from `PATH`. Without them, or with `gh` logged out, no new pair is learned
  and no work pass succeeds.
- [Work records](#work-per-issue) depend on the form of a comment or review. A
  result in a new form counts as unrecognized or, if it states no number, has no
  record of findings. A round made of inline comments states no number.
- Only the review requests separate the runs of [inline comments](#work-per-issue).
  A request posted while a review is still writing them splits it into two
  rounds. Without a request between two runs, a later run's result comment also
  covers the earlier run's inline comments.
- A work pass makes a request for every 50 issues of each repository of the
  account, every 100 closed pull requests of each repository in scope, every 20
  pull requests that it counts and every 50 of their reviews without a text that
  a review account left. [Its time grows with them](#when-a-pass-runs), and past
  13 minutes it sends nothing.
- Records from before the mod and the usage hook have no `phase`, no skill file
  and no attributed Codex usage. They age out after 14 days.
- A person's merge is learned only from `gh`, as [Phases](#phases) says. On
  Codex the hook asks when it reads the log, after the message, and compares the
  time of the merge with the time of the message.
- The mod and the usage hook run mise's `gh` from its `latest` install, else a
  `gh` from `PATH`. With neither, or with `gh` logged out, the message after a
  merge starts `planning_research`. They run a `git` from `PATH`, and without one
  a skill file record, and a record of the usage hook, has no `repository`.
- The mod, the usage hook and the issue job start `git` and `gh` by their full
  paths only. From `PATH` they take a folder that is named in full and lies
  outside the working folder, so that a repository cannot supply the program that
  runs in it.
- A request that Claude Code makes on the side, outside a turn, takes the phase
  of the thread's last request.
- A skill preloaded into a subagent is counted for the first subagent that then
  makes its first request, so two that start at once can swap.
- A connector's comment on a pull request reads as an issue comment, as
  [Action names](#action-names) says.
- A skill that Codex inserts itself, or that a person attaches to a message,
  counts only where the log holds its `<skill>` block or lists it; no real log
  with either has been seen.
- Codex sometimes writes a call's result before the usage of the request that made
  the call, often for the start of a subagent. That request then counts in the new
  phase.

Synthetic fixtures check the senders' records and the connector action names.
The first macOS end-to-end checks used a local receiver with non-interactive
Claude Code 2.1.354 and Codex 0.179.0. Both tools' token totals matched their
sources, as did Claude Code's cost. Synthetic records in Grafana Cloud also
exercised the two index labels and records that differ only in `event_id`.

No check in this repository covers the content of the CI review's records. The
collector's checker does not read them, and [the live check](#live-checks) shows
only that a real round's records arrive. After a change to the workflow's usage
step, compare a round's records with its totals, as
[Checking the workflow](./operations/ci/claude-review-adapter.md#checking-the-workflow)
says.

### Live checks

- Alloy uploaded both tools' records to Grafana Cloud from macOS and Windows.
  Codex ran the repository hook on both, and a Claude Code compaction arrived.
  See the [macOS and Windows upload record](https://github.com/axross/dotfiles/issues/102#issuecomment-8006091500)
  and the [Windows hook and compaction record](https://github.com/axross/dotfiles/issues/102#issuecomment-8006254024).
- The Claude Code mod reported phases and skill files on macOS and Windows.
  Test sessions on both platforms used the Codex usage hook through the
  entries that `hook-add` writes. Their per-thread token totals matched
  Codex's totals. See the [mod and registration record](https://github.com/axross/dotfiles/issues/116#issuecomment-8018673377)
  and the [usage hook record](https://github.com/axross/dotfiles/issues/116#issuecomment-8019387728).
- On 2026-12-24, three sessions on `axpc` with Claude Code 2.1.357 opened the
  files of a skill installed in the home folder, with a local receiver in place
  of Alloy. The mod recognized `Read`, the `Skill` tool, Bash with a `~/`, a
  `/c/` and a `C:\` path, and PowerShell's `Get-Content` with a `C:\` path. It
  recorded each file once per session, also when the file was opened again
  another way or through the junction in `~/.claude/skills`, and recorded no
  refused read. The sizes, the reference totals and the repository were right.
  See the [Windows skill record](https://github.com/axross/dotfiles/issues/170#issuecomment-8050929052).
- The issue job under `launchd` found its `gh` login and recorded new issue
  and session pairs. See the [issue job record](https://github.com/axross/dotfiles/issues/145#issuecomment-8019684797).
- The guide's queries, except those under [Work of each issue](#work-of-each-issue),
  ran against real records at their stated starting ranges and fixed lookbacks. Independent calculations matched the attribution buckets
  and totals. See the [query verification record](https://github.com/axross/dotfiles/issues/112#issuecomment-8022711398).
- The work pass ran under `launchd` on 2026-12-26, and its records arrived in
  Grafana Cloud. In the **Complexity Analysis** tab, the counts and the medians
  of commits, elapsed time, review rounds and findings matched those computed
  separately from the output of a read-only pass against GitHub. A second pass
  changed no completed issue and no excluded pull request, and while it was
  sending, the tab's queries still used the first. See the
  [check of the tab](https://github.com/axross/dotfiles/issues/182#issuecomment-8090743802).
- The queries under [Work of each issue](#work-of-each-issue) ran against real
  records on 2026-12-27, and both ways of combining the ten parts of the issue
  records gave the counts of the tab. See the
  [check of the queries](https://github.com/axross/dotfiles/issues/182#issuecomment-8107933183).
- The CI review sent the records of a real round on 2026-12-24, and the
  maintainer found CI records of this repository in Grafana Cloud. See the
  [CI record](https://github.com/axross/dotfiles/issues/153#issuecomment-8048114505).

### Unverified live scenarios

- The `delivery` phase, a resumed session and a phase change caused by
  `git commit` for the mod and the usage hook. The mod across `/clear`.
- These cases of the mod's skill files on Windows:
  - a path with a lowercase drive letter
  - a PowerShell path that starts with `$HOME`
  - a typed skill command
  - a subagent
  - a skill of a repository or a plugin
  - a file opened again after a compaction
- Alloy and the issue job after a new login.
- Connector action names, a model failure and a denied Codex call.
- Whether the Windows logon task opens a console window or restarts Alloy
  after an error.
- Monthly log volume, interactive use and the desktop apps.
- The records of a CI review round that used subagents, in Grafana Cloud.

## Remove it

On the machine:

1. Run the owner script's `stop`, then `unregister` and `hook-remove`, which on
   `axmb` also remove the issue job. Codex's trust in a hook depends on its
   place in `hooks.json`, so it can ask again to trust hooks that were added
   after these.
2. Delete `~/.config/alloy/grafana-cloud.json`. Do this only after `stop`,
   because a running Alloy keeps the token that it has read. On `axmb`, delete
   `~/.local/state/alloy/task-sessions.json`, the pairs that the job kept, and
   `~/.local/state/alloy/work-pass.json`, the time of its last work pass.
3. Delete [what the senders keep](#what-the-senders-keep): the `agent-usage`
   state folder.

The tools still send their full events to loopback, where any local program can
listen once Alloy is gone. To stop that:

1. Remove the telemetry settings from the repository, because an apply restores
   the managed ones, then apply on each machine. Removing the settings stops
   Claude Code from sending telemetry.
2. Close Codex on each machine, then delete the `[otel]` table, with its
   subtables, from `~/.codex/config.toml`. An apply keeps every Codex key that
   the repository does not set, so the exporter stays there until you delete it.

To stop the CI review's records, delete the repository's
[secret](./operations/ci/secrets.md#usage-records-of-a-review-round).

To revoke access, delete the machine's token or access policy in the Grafana
Cloud portal. A Grafana service account token made for checking the data is a
separate credential: delete it in Grafana under the service account that owns
it, and delete the copy stored on the machine.
