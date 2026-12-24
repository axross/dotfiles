@~/.agents/AGENTS.md

## Machine Agreement within Claude Code

This entry file holds the Claude Code mechanics a session needs to meet the machine agreement imported above, [`~/.agents/AGENTS.md`](~/.agents/AGENTS.md). Everything host-neutral lives there. How Claude Code meets a project's own gates is that project's `CLAUDE.md` to say.

## Host Mechanics

- `AskUserQuestion` is the channel for every decision put to the human.
- A subagent has no `AskUserQuestion`. [Returning a Question You Cannot Ask](~/.claude/skills/adaptive-communication/references/asking-the-human.md#returning-a-question-you-cannot-ask) says what it returns.
- Subagents run in the background. Their completion notification is how delegated work reports back, and the session resumes on it.
- Run `gh event listen` without `--follow` through the Bash tool with `run_in_background`; the session resumes when it exits on an event or at `--timeout`. Wait for its attached status line with Monitor, not a sleep loop, before reading the pull request's state. Stream a `--follow` listener with Monitor, since it never exits to wake the session.
- Skills load through the Skill tool. The skills CLI links or junctions each skill it installs from `~/.claude/skills/<name>` to `~/.agents/skills/<name>`; never add or edit one of those links by hand.
- Visual deliverables publish through the `claude-artifacts` MCP tools (`mcp__claude-artifacts__*`), as [Showing visual deliverables](~/.agents/docs/visual-deliverables.md) and its [Claude Code route](~/.agents/docs/visual-deliverables-claude-code.md) set out. Their publishing tools are allowlisted in `~/.claude/settings.json`.
- On Windows, Claude Code runs the PowerShell blocks of [Rex child sessions](~/.agents/docs/rex.md), of [Disposable directories](~/.agents/docs/mise-disposable-directories.md) and of [GitHub issues](~/.agents/docs/github-issues.md) through its PowerShell tool, not through its Bash tool.

## Settings and Hooks

- `~/.claude/settings.json` holds the permission allowlist, the hooks, and the display settings.
- The first `SessionStart` hook, `~/.claude/hooks/session-start.sh`, appends mise's shim directory to `$CLAUDE_ENV_FILE`, because the Bash tool re-exports a fixed `PATH` that omits it. When a mise-managed tool such as `node`, `npm`, or `gh` goes missing mid-session, check that hook first.
- The second `SessionStart` hook runs Rex's session-start integration and ignores its failure.
- The third `SessionStart` hook prints the instruction to keep a `TodoWrite` list, which fills the Tasks tab of the `tui-panes` panel.
