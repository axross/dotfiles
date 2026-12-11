@AGENTS.md

## Claude Code in This Repository

[`AGENTS.md`](./AGENTS.md) holds every rule for agents in this repository. This file holds only what differs for Claude Code.

**Guidelines:**

- MUST start a project subagent through the Agent tool with `subagent_type` set to `investigator`, `implementer` or `reviewer`. Their Claude Code definitions are `.claude/agents/<name>.md`. For `investigator` and `reviewer`, `disallowedTools` removes the edit tools and the Agent tool, but the Bash tool stays, so their read-only boundary rests on their instructions.
- MUST NOT expect a project subagent to ask the human: Claude Code gives subagents no `AskUserQuestion`, so a decision it meets comes back in its report for the session to put to the human.
- MUST treat a missing `node`, `npm` or `gh` in the Bash tool as a `PATH` problem first. Claude Code re-exports a fixed `PATH` per command that omits mise's shim directory, and `config/dot_claude/hooks/executable_session-start.sh` appends the shims to `$CLAUDE_ENV_FILE` at session start; check that hook before anything else.
