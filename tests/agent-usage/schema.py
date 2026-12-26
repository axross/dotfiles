"""log schema version 1, as every output record must follow it.

this states the schema a second time, apart from the Alloy configuration, so
that a change to one alone fails the check. only the list of shell actions is
read from the configuration, which owns it.
"""

import re

ENVELOPE = ("schema_version", "event", "agent", "machine", "source_event")
# the issue job's work records describe an issue, not a tool, so they name none.
WORK_EVENTS = ("work.issue", "work.excluded", "work.pass")
COMMON = set(ENVELOPE) | {"thread_id", "session_id", "event_id", "agent_version", "repository"}
CLAUDE, CODEX = "claude-code", "codex"

# the source events of each event, by tool.
SOURCES = {
    "model.request": {CLAUDE: ("api_request",), CODEX: ("codex.sse_event",)},
    "usage.attributed": {CODEX: ("agent_usage.request",)},
    "model.error": {CLAUDE: ("api_error",), CODEX: ("codex.api_request", "codex.websocket_connect", "codex.sse_event")},
    "usage.cost": {CODEX: ("codex.turn_cost",)},
    "tool.call": {CLAUDE: ("tool_result",), CODEX: ("codex.tool_result",)},
    "tool.wrapper": {CLAUDE: ("tool_result",), CODEX: ("codex.tool_result",)},
    "tool.approval": {CLAUDE: ("tool_decision",), CODEX: ("codex.tool_decision",)},
    "skill.use": {CLAUDE: ("skill_activated",), CODEX: ("codex.skill_invocation",)},
    "subagent.run": {CLAUDE: ("subagent_completed",), CODEX: ("SubagentStart",)},
    "session.context": {CODEX: ("SessionStart",)},
    "context.compact": {CLAUDE: ("compaction",), CODEX: ("agent_usage.compact",)},
    "hook.run": {CLAUDE: ("hook_execution_complete",)},
    "skill.file": {CLAUDE: ("agent_usage.skill_file",), CODEX: ("agent_usage.skill_file",)},
    "task.session": {CLAUDE: ("agent_usage.task",), CODEX: ("agent_usage.task",)},
    "work.issue": {None: ("agent_usage.work_issue",)},
    "work.excluded": {None: ("agent_usage.work_excluded",)},
    "work.pass": {None: ("agent_usage.work_pass",)},
}

TOOL_FIELDS = "tool_kind action action_area action_impact program mcp_server mcp_tool"
TOKEN_FIELDS = "tokens_input_uncached tokens_input_cache_read tokens_input_cache_write tokens_output"

# the events that the mod, the Codex usage hook and the issue job post carry
# exactly these fields beyond the ones that every record has.
SENDER_PREFIX = "agent_usage."
SENDER_FIELDS = {
    "usage.attributed": "event_id request_origin request_at session_id thread_id repository subagent_type phase model effort "
    "tokens_output_reasoning cost_usd cost_basis " + TOKEN_FIELDS,
    "context.compact": "event_id request_at session_id thread_id repository phase trigger tokens_before tokens_after outcome",
    "skill.file": "event_id request_at session_id thread_id repository phase skill_name file_kind file_name file_bytes "
    "compaction_count reference_count reference_bytes",
    "task.session": "task_repository task_number complexity session_id task_machine session_tasks",
    "work.issue": "pass_at task_repository task_number issue_state started issue_type complexity_first complexity "
    "rated_at rule_version created_at session_at completed_at completion_month commits merged_pulls unmerged_pulls "
    "shared_pulls elapsed_ms pr_rounds unqualified_rounds review_requests failed_reviews inline_comments "
    "unrecognized_comments first_round_required last_round_required last_round_reported pull_numbers session_count unmeasured_sessions "
    "max_pull_rounds",
    "work.excluded": "pass_at task_repository pull_number exclusion_reason merged_at issue_numbers",
    "work.pass": "pass_at issue_records excluded_records",
}

# fields beyond the common ones: (both tools, Claude Code only, Codex only).
FIELDS = {
    "model.request": ("outcome duration_ms model effort ttft_ms " + TOKEN_FIELDS, "cost_usd request_origin subagent_type phase", "tokens_output_reasoning"),
    "model.error": ("duration_ms model effort error_scope status_code", "attempts request_origin subagent_type", "error_phase"),
    "usage.cost": ("duration_ms model effort cost_usd", "", ""),
    "tool.call": ("outcome duration_ms tool_name " + TOOL_FIELDS, "phase", "process_id"),
    "tool.wrapper": ("outcome duration_ms tool_name", "", ""),
    # a decision is not work, so it has no duration.
    "tool.approval": ("tool_name decision decision_source", TOOL_FIELDS, ""),
    "skill.use": ("duration_ms skill_name", "phase", ""),
    "subagent.run": ("duration_ms subagent_type", "phase", ""),
    "session.context": ("", "", ""),
    "context.compact": ("outcome duration_ms trigger tokens_before tokens_after", "phase", ""),
    "hook.run": ("outcome duration_ms hook_event blocking_count failure_count", "", ""),
}

VALUES = {
    "outcome": {"success", "failure", "cancelled", "running", "unknown"},
    "decision": {"allowed", "denied", "cancelled", "other"},
    "decision_source": {"policy", "hook", "user", "reviewer", "other"},
    "request_origin": {"compact", "internal", "subagent", "main", "other", "approval_review"},
    "phase": {"planning_research", "implementation", "review", "delivery"},
    "file_kind": {"body", "reference"},
    "cost_basis": {"list_price"},
    "complexity": {"Low", "Moderate", "High", "Ultra"},
    "complexity_first": {"Low", "Moderate", "High", "Ultra"},
    "issue_state": {"completed", "open"},
    "issue_type": {"Task", "Bug", "Feature", "Epic"},
    "exclusion_reason": {"shared", "unlinked"},
    "task_machine": {"axmb", "axpc"},
    "error_scope": {"request", "attempt"},
    "error_phase": {"connect", "request", "stream"},
    "tool_kind": {"file", "search", "web", "agent", "control", "shell", "mcp", "other"},
    "action_impact": {"publish", "commit", "change", "verify", "inspect", "none", "unknown"},
    "trigger": {"auto", "manual"},
}

# tools other than the shell: action to (tool kind, impact).
NON_SHELL = {
    name: (kind, impact)
    for kind, impact, names in (
        ("file", "inspect", "file.read file.list"),
        ("file", "change", "file.write file.edit"),
        ("search", "inspect", "code.search"),
        ("web", "inspect", "web.search web.fetch"),
        ("shell", "none", "shell.input"),
        ("shell", "inspect", "process.inspect process.watch"),
        ("shell", "change", "process.kill"),
        ("agent", "none", "agent.spawn agent.message agent.wait agent.stop agent.inspect"),
        ("mcp", "unknown", "mcp.call"),
        ("mcp", "inspect", "mcp.read"),
        ("control", "change", "git.worktree"),
        ("control", "none", "skill.use task.update plan.update user.ask permission.request tool.search"),
        ("other", "unknown", "other"),
    )
    for name in names.split()
}

# the actions that a GitHub connector's call can take, always publishing.
CONNECTOR = set(
    "github.pr.create github.pr.update github.pr.merge github.pr.comment github.pr.review "
    "github.issue.create github.issue.update github.issue.comment".split()
)

# what each tool can produce, so that every value has a fixture from it.
PRODUCED = {
    None: {
        "work.issue issue_state": "completed open",
        "work.excluded exclusion_reason": "shared unlinked",
    },
    CLAUDE: {
        "model.request outcome": "success failure cancelled unknown",
        "tool.call outcome": "success failure running unknown",
        "tool.wrapper outcome": "success failure",
        "context.compact outcome": "success failure",
        "hook.run outcome": "success failure cancelled",
        "decision": "allowed denied cancelled other",
        "decision_source": "policy hook user reviewer other",
        "request_origin": "compact internal subagent main other",
        "phase": "planning_research implementation review delivery",
        "skill.file file_kind": "body",
        "task.session complexity": "Low Moderate High Ultra",
        "task.session task_machine": "axmb axpc",
        "error_scope": "request",
        "tool_kind": "file search web agent control shell mcp other",
        "action_impact": "publish commit change verify inspect none unknown",
    },
    CODEX: {
        "model.request outcome": "success",
        "usage.attributed request_origin": "main subagent compact approval_review",
        "usage.attributed phase": "planning_research implementation review delivery",
        "context.compact outcome": "success",
        "context.compact trigger": "auto manual",
        "skill.file file_kind": "reference",
        "tool.call outcome": "success failure running unknown",
        "tool.wrapper outcome": "success failure",
        "decision": "allowed denied cancelled other",
        "decision_source": "policy user reviewer other",
        "error_scope": "attempt",
        "error_phase": "connect request stream",
        "tool_kind": "file web agent control shell mcp other",
        "action_impact": "publish commit change verify inspect none unknown",
    },
}

NUMBERS = set(
    "schema_version duration_ms ttft_ms status_code attempts tokens_before tokens_after blocking_count "
    "failure_count tokens_output_reasoning file_bytes compaction_count reference_count reference_bytes "
    "task_number session_tasks pass_at started rated_at rule_version created_at session_at completed_at "
    "commits merged_pulls unmerged_pulls shared_pulls elapsed_ms pr_rounds unqualified_rounds review_requests "
    "failed_reviews inline_comments unrecognized_comments first_round_required last_round_required "
    "last_round_reported "
    "pull_number merged_at issue_records excluded_records session_count unmeasured_sessions max_pull_rounds".split()
) | set(TOKEN_FIELDS.split())

ID = r"[A-Za-z0-9_.:|-]{1,128}"
NUMBERED = r"(?:[a-z0-9_.-]{1,100}#)?[0-9]{1,7}"
NUMBER_LIST = NUMBERED + "(?:," + NUMBERED + "){0,19}"
PATTERNS = {
    "thread_id": ID,
    "session_id": ID,
    "event_id": ID,
    "process_id": r"[0-9]{1,10}",
    "repository": r"[a-z0-9_.-]{1,100}",
    "task_repository": r"[a-z0-9_.-]{1,100}",
    "model": r"[A-Za-z0-9._:\[\]-]{1,100}",
    "effort": r"[a-z]{1,16}",
    "subagent_type": r"[A-Za-z0-9_.:-]{1,128}",
    "skill_name": r"[A-Za-z0-9_.:-]{1,128}",
    "file_name": r"[A-Za-z0-9_.-]{1,125}\.(?i:md)",
    "request_at": r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z",
    "program": r"[A-Za-z0-9._][A-Za-z0-9._-]{0,31}",
    "completion_month": r"[0-9]{4}-[0-9]{2}",
    "pull_numbers": NUMBER_LIST,
    "issue_numbers": NUMBER_LIST,
}


def shell_impacts(template):
    """the shell actions of the configuration's rules, each with its impact."""
    with open(template, encoding="utf-8") as handle:
        text = handle.read()
    impacts = {"1": "publish", "2": "commit", "3": "change", "4": "verify", "6": "inspect", "7": "inspect", "8": "none"}
    found = {"other": {"unknown"}, "unparsed": {"unknown"}}
    for number, action in re.findall(r'^  \(list "([1-8])" "([a-z._-]+)" ', text, re.M):
        found.setdefault(action, set()).add(impacts[number])
    several = sorted(action for action, values in found.items() if len(values) != 1)
    assert len(found) > 50 and not several, "the shell rules are not read: %r" % several
    return {action: values.pop() for action, values in found.items()}


def check(record, shell):
    """the ways in which one output record leaves the schema."""
    problems = []
    event, agent = record.get("event"), record.get("agent")
    required = [field for field in ENVELOPE if field != "agent" or event not in WORK_EVENTS]
    if any(field not in record for field in required):
        problems.append("an always-present field is missing")
    if agent not in SOURCES.get(event, {}):
        return problems + ["no such event for the tool"]
    source = record.get("source_event", "")
    is_sender = source.startswith(SENDER_PREFIX)
    if agent == CLAUDE and not is_sender:
        source = source[len("claude_code.") :] if source.startswith("claude_code.") else None
    if source not in SOURCES[event][agent]:
        problems.append("source_event is not a source of the event")

    if is_sender:
        allowed = set(ENVELOPE) | set(SENDER_FIELDS.get(event, "").split())
    else:
        both, claude, codex = FIELDS[event]
        allowed = COMMON | set(both.split()) | set((claude if agent == CLAUDE else codex).split())
        if agent == CODEX:
            # among a tool's own records, only the hook's say which session a
            # thread belongs to.
            if record.get("source_event") not in ("SessionStart", "SubagentStart"):
                allowed.discard("session_id")
    problems += ["field not listed for the event: " + field for field in sorted(set(record) - allowed)]

    if record.get("schema_version") != 1:
        problems.append("schema_version is not 1")
    for field, value in record.items():
        if field in NUMBERS:
            if type(value) is not int or value < 0:
                problems.append(field + " is not a count")
        elif field == "cost_usd":
            if not isinstance(value, (int, float)):
                problems.append(field + " is not a number")
        elif not isinstance(value, str) or not value:
            problems.append(field + " is empty or not a string")
        elif field in VALUES and value not in VALUES[field]:
            problems.append("value not listed for %s: %s" % (field, value))
        elif field in PATTERNS and not re.fullmatch(PATTERNS[field], value):
            problems.append(field + " has an unexpected form")

    # a sender's field that does not match its pattern is left out.
    if "outcome" in allowed and "outcome" not in record and not is_sender:
        problems.append("outcome is missing")
    is_classified = event == "tool.call" or (event == "tool.approval" and agent == CLAUDE)
    if is_classified:
        action, kind, impact = (record.get(key) for key in ("action", "tool_kind", "action_impact"))
        known = [NON_SHELL[action]] if action in NON_SHELL else []
        if action in shell:
            known.append(("shell", shell[action]))
        if action in CONNECTOR:
            known.append(("mcp", "publish"))
        if (kind, impact) not in known:
            problems.append("action is not known with this tool kind and impact")
        area = action.split(".")[0] if action and "." in action else None
        if record.get("action_area") != area:
            problems.append("action_area does not match the action")
    return problems


def uncovered(records):
    """the events and values that no record of a tool shows."""
    missing = []
    for event, sources in SOURCES.items():
        for agent in sources:
            if not any(item.get("event") == event and item.get("agent") == agent for item in records):
                missing.append("%s has no %s fixture" % (agent, event))
    for agent, produced in PRODUCED.items():
        for name, values in produced.items():
            event, _, field = name.rpartition(" ")
            seen = {
                item.get(field)
                for item in records
                if item.get("agent") == agent and (not event or item.get("event") == event)
            }
            missing += ["%s has no fixture for %s %s" % (agent, name, value) for value in values.split() if value not in seen]
    return missing
