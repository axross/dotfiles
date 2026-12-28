---
type: "Specification"
title: "Claude Code's terminal UI comes from the tui-panes mod"
description: "What the tui-panes mod shows in Claude Code (status bar, tool cards, side panel, drawer and pill), how to open and move it, what it reads and runs, and what happens when a part fails."
---

# Claude Code's terminal UI comes from the tui-panes mod

On `axmb`, `pbmb` and `axpc`, Claude Code's terminal UI has four additions: a
one-row status bar, a small framed card for each tool call, a side panel with
tabs for tasks, changes, agents and the session, and a button on the hint line
that opens the panel. They come from one mod, `tui-panes`, written in this
repository (`config/dot_claude/mods/tui-panes/`) and deployed to
`~/.claude/mods/tui-panes/`. On `axmb` and `axpc` a second mod of this
repository, `agent-usage`, loads beside it for
[agent usage telemetry](./agent-usage-telemetry.md); it is no part of what this
page describes. A third one, `rex-sessions`, is deployed on all three machines,
carries the MCP server of that name and is loaded by the same setting. No
third-party mod is installed. `tui-panes` is written
against Claude Code 2.1.354; no check of an earlier version is recorded.

The managed `~/.claude/settings.json` turns it on with four values:

| Setting | Effect |
| --- | --- |
| `env.CLAUDE_CODE_PLUGIN_DIRS` lists `~/.claude/mods/tui-panes` | Loads the mod in each session. The value lists `~/.claude/mods/rex-sessions` after it, and on `axmb` and `axpc` `~/.claude/mods/agent-usage` after that, separated by `:` on macOS and `;` on Windows. |
| `theme` = `custom:tui-panes:dark` | Selects the [theme the mod carries](#colors). |
| `env.CLAUDE_CODE_ENABLE_TODO_TOOLS` = `1` | Gives every model the [task tools](#the-task-tools-and-claude-codes-own-lists) that fill the tasks tab. |
| `env.CLAUDE_CODE_ENABLE_TASKS` = `0` | Picks the kind of task tool for which Claude Code [draws no list of its own](#the-task-tools-and-claude-codes-own-lists). |

A `SessionStart` hook in the same settings
[asks Claude to keep the list](#why-a-hook-asks-for-the-list) that the tasks tab
shows.

The panel docks beside the transcript, and takes clicks, only in Claude Code's
[fullscreen renderer](./claude-code-tui.md), which the same settings select. The
mod draws for the terminal; other surfaces, such as the desktop app, keep Claude
Code's own drawing.

## The status bar

The row at the bottom shows, from the left, the model with its version and
effort, the Git branch and the issue number as a link. On the right it shows the
prompt cache, context use and plan usage:

| Part | Meaning |
| --- | --- |
| `cache 42m` | Time left before the prompt cache expires: whole minutes from five minutes up, seconds below, then `cold`. Green means more than half of its lifetime is left, yellow more than a fifth, red less. Its gauge shows the time left, unlike the other gauges, which show use. It is left out before the first response and when nothing was cached. |
| `ctx` | Share of the context window in use. |
| `5h`, `wk` | Share of the five-hour and weekly plan limits used. |
| `month $42/$100` | [Monthly budget](#the-monthly-budget), only for an account with no weekly limit. |

The effort is the one that the last request to that model used, or a level saved
since then with `/model` or `/effort`. Before the first request it is the level
saved for the model in the settings. With no saved level, the bar shows none
until the first request. A level picked for the session only shows from the next
request on. So do one given by `--effort` and one changed in the Option+P picker
without changing the model.

The bar always takes one row. In a narrower window it drops parts in this order:
the gauges for context and plan usage; the version and effort, with the cache
gauge becoming a dot; part of the branch name; the whole branch name; the model
name; the cache dot; the word `month`. Anything still too wide is cut at the
right.

Where managed settings name a status line command, that line stands in place of
the bar.

The bar replaced the `statusline.sh` script, because keeping both would have
meant two mechanisms to maintain. It leaves out what the script also showed:
session name and ID, folder, repository, line changes, compactions and token
counts. The [session tab](#session) has the name, ID, compactions, cost and
session time.

## The transcript

Each prompt you type and each tool call has a rounded frame. A prompt's frame is
blue; a call's is grey, a lighter grey while the call runs or works in the
background, and red when it failed. Claude's replies and messages from agents
have none and stay in full. [Task notices](#task-notices) and
[answered questions](#answered-questions) have rows of their own.

Claude Code can put pasted text between a `<pasted_content id="…">` line and its
closing line. The mod leaves those two lines out of the drawn prompt, so a paste
reads like typed text. A prompt that starts with a paste starts beside its `>`,
and the blank line between typed text and a paste stays. Only a pair with the
same `id` goes: an unpaired tag, a tag inside a line and tags with another `id`
inside a paste stay. A paste that itself holds a closing line with its own `id`
is paired too early, and tag lines then show. The tags are undocumented, so a
Claude Code update can change them, and they then show.

A tool call is one card with one line: a state mark, the kind, the target and
the outcome. Calls are not grouped, so three reads give three cards. An
[expanded card](#expanded-cards) holds the whole call.

| Tool | Kind | Target | Outcome |
| --- | --- | --- | --- |
| Read | `Read` | path | line count |
| Write | `Write` | path | `new, N lines`, or for an existing file `+N -N` and a diff toggle |
| Edit | `Edit` | path | `+N -N` and a diff toggle |
| Bash, PowerShell | `Run` | first line of the command, then `+N lines` | output line count |
| Grep, Glob | `Search`, `Find` | pattern and folder | match or file count |
| WebFetch, WebSearch | `Web` | address or query | status or result count |
| Agent | `Agent` | task description | agent type and tokens |
| Skill | `Skill` | skill name | `loaded` |
| A call that [writes an artifact page](#pages) | `Page` | page title | `created` or `updated` |
| Any other MCP tool | `MCP` | server and tool | `done` |
| Any other tool | `Tool` | tool name | `done` |

- `ExitPlanMode` keeps Claude Code's own drawing, so the transcript keeps the
  decision.
- `TaskCreate`, `TaskUpdate` and `TodoWrite` get no row, because the panel shows
  the tasks.
- The marks are a spinner for running or in the background, `✓` done, `✗`
  failed, `■` interrupted or stopped, and `⊘` denied. The spinner is yellow, one
  cell wide, and turns on its own, a frame every 120 ms; where the system asks
  for reduced motion it stands still as `⠿`. A call counts as denied only when
  its result says so. A command or agent sent to the background shows
  `in background` until a notice ends it; after a resume, one without such a
  notice shows as stopped. An agent that waits on its own background work has not
  ended. A task that Claude stops with `TaskStop`, or that you stop in `/tasks`,
  turns to `stopped`, with or without a notice.
- A failed call's outcome is its first output line that names an error, or its
  last line. When that does not fit, it moves to a second line of the card.
- A target that does not fit loses leading folders first, then the word on the
  diff toggle, then its end.
- The diff toggle opens at most 20 lines, followed by the number left out.
- Claude Code folds some calls into one group, which the mod draws as their
  cards. A group with a failed or interrupted call shows the cards alone, without
  the `Ran 1 shell command · 1 failed` line, and so without the hook timings,
  recalled memory or other rows that Claude Code keeps in such a group. A group
  without one keeps the line when it holds something the cards do not show.
- `Ctrl+O` shows the [expanded cards](#expanded-cards) of calls and
  [notices](#task-notices), and Claude Code's own drawing of answers. Your
  prompts keep the mod's frame there. The mod changes only the drawing; the
  stored transcript is whole.
- With a screen reader, the transcript keeps Claude Code's own rows.

### Expanded cards

In the fullscreen renderer, a click on a folded group, where Bash, Read and
search cards come from, opens each of its calls expanded, and a second click
collapses them. `Ctrl+O` and `--verbose` show every call that has a card
expanded. An expanded call is one card as wide as the collapsed one: the
collapsed card's header, without the diff toggle and the inline diff, then a
rule and the whole call, with no second row under it. The frame keeps the
collapsed card's color. As observed on `axmb` on 2026-12-23 with Claude Code
2.1.354, `/export` writes collapsed tool cards but expanded task notices, and a
click on a standalone `Write` or `Edit` card does nothing, so its diff is opened
by the toggle or with `Ctrl+O`.

| Tool | Under the rule |
| --- | --- |
| Bash, PowerShell | the whole command after `$ `, then stdout and stderr |
| Read of text | the lines that were read, numbered and syntax colored |
| Read of an image, a PDF or a page set | `[image, N KB]`, `PDF` or `N pages` |
| Read of a notebook | the source of each cell |
| Write of a new file | the content, numbered and syntax colored |
| Edit, Write of an existing file | the whole diff, syntax colored; where the result has none, the new content or the input |
| Grep, Glob | the input as JSON, then the matching lines or the file names |
| Agent | the prompt, then the report; a background launch shows the prompt alone |
| Any other tool | the input as JSON, then the result: a string as it is, the text of its text blocks or of `result`, else JSON |

- A running call shows its input alone, and a failed, denied or interrupted one
  its input and the error text. A call sent to the background or stopped shows
  its input and whatever its launch result holds.
- Where an agent's report carries auto mode's warning, a security warning or a
  note that the review could not run, the card shows it in red above the report.
  A cut never takes it.
- Image and binary blocks, and command output that Claude Code marks as an image,
  show as `[image, N KB]`. So do `data:` URIs and unbroken runs of 1,024 or more
  base64 characters in JSON, an error, an agent's report or the text of a result
  that the table's last row draws, whatever they hold. Shorter values there, and
  any text of a command, a prompt, a file, a diff, search matches or a command's
  other output, are shown as they are.
- Where Claude Code saved a long output to a file, the card says that it shows
  part of it and names the file.
- A card holds at most 100,000 characters, which is all that Claude Code draws
  of one. A longer one is cut at a line end and says how many lines are left
  out. Outside a diff, a line is cut within where no line of its part would
  otherwise show. A line longer than the whole card can hold is cut within, in a
  diff too. `Ctrl+O` shows the same cut card.
- What Claude Code's own rows held beyond the input and the result, a permission
  note or a subagent's turn-limit note for one, is not shown.
- `AskUserQuestion`, `ExitPlanMode`, `TaskCreate`, `TaskUpdate` and `TodoWrite`
  keep Claude Code's rows when expanded, as does a call whose card cannot be
  drawn.
- Under the pointer, the cards of a folded group turn their frames blue, all of
  one group together, and an expanded card turns its own blue. A card of a call
  that Claude Code does not fold into a group, such as a standalone `Write` or
  `Edit` card, a notice, a prompt and an answers card keep their color.

### Pages

A `Page` card stands for a call of `create_from_type`, `publish_files`,
`publish_version`, `edit_version` or `copy_file` of the `claude-artifacts` MCP
server. It says `created` for `create_from_type`, and for `publish_files` or
`publish_version` without a `slug`, and `updated` for any other. The server's
other tools and Claude Code's `Artifact` tool keep their usual cards, and so
does a finished call whose result names no page with a `slug` and an `https:`
address.

The newest card of a page gives its address a second line. An earlier one takes
one line, and its title is the link:

```text
╭────────────────────────────────────────────────────────────────────────────╮
│ ✓ Page   Prompt box and pasted text options                        created │
╰────────────────────────────────────────────────────────────────────────────╯

╭────────────────────────────────────────────────────────────────────────────╮
│ ✓ Page   Prompt box and pasted text options                        updated │
│   https://claude.ai/artifact/ExamplePageId000000001                        │
╰────────────────────────────────────────────────────────────────────────────╯
```

- Links are blue, dimmed while the drawer is open, and open the full address. A
  title loses its end when it does not fit. An address loses `https://`, then
  the indent of its line, then its end. In a terminal without support for links,
  Claude Code adds the address after the text of a link, so a line can then be
  cut or wrap.
- The newest card of a page is that of the last successful call of the main
  conversation that wrote it. A running, failed, denied or interrupted call and
  a subagent's call do not move the address. While the mod knows no such call,
  as for calls made before it kept pages, each card of the page counts as the
  newest.
- The title is the last one that a successful call gave, in its result or its
  `title` input, a subagent's call and `get_artifact` included, and cards
  already drawn follow. A card without a result, such as a running or failed
  one, shows its own `title` input first, then the known title of the page its
  `slug` input names, and otherwise the tool's name. The `slug` of
  `create_from_type` names a type, so it is not looked up.
- Where the title is unknown, a finished card shows the address in its place
  if it fits beside the outcome. Otherwise the tool's name stands there, with
  the address on the second line of the newest card, or as the link of an
  earlier one.

The mod keeps each page's slug, title, at most 200 characters of it, and newest
call with the transcript, at most 50,000 characters, dropping the page that was
noted longest ago, so a resume keeps the cards. The card of a dropped page takes
the title of its own result or input and counts as the newest.

### Task notices

A background task reports by a notice, which the mod reads from the wording of
its summary. The wording is English and undocumented, so a Claude Code update can
change it. A notice with other wording keeps Claude Code's drawing and is never
left out. So do the notices of workflows, skills, remote and MCP tasks.

| Notice | Frame | Mark and kind | Outcome |
| --- | --- | --- | --- |
| Command, exit code 0 | none | `✓ Run` | `background · done` |
| Command completed with another code | none | `✓ Run` | `background · exit 1: No matches found` |
| Command failed | red | `✗ Run` | `background · exit N` |
| Agent finished | none | `✓ Agent` | `finished · <duration>` |
| Agent waiting | lighter grey | `◆ Agent` | `waiting · <duration>` |
| Agent failed | red | `✗ Agent` | the reason |
| Agent stopped | grey | `■ Agent` | `stopped by <who>` |
| Command you stopped in `/tasks` | grey | `■ Run` | `stopped by the user` |
| Command stopped, reported after a resume | grey | `■ Run` | `stopped` |
| Command cut off by the end of the last session | grey | `■ Run` | `session ended` |
| Several commands completed at once | none | `✓ Run` | `background · done` |
| Monitor event | none | `• Watch` | `event` |
| Monitor stream ended | none | `• Watch` | `ended` |
| Monitor script failed | red | `✗ Watch` | `exit N` |

Expanded, a notice that the mod reads is a framed card with its whole summary
under a rule, also a success that is left out. A notice whose collapsed row is
Claude Code's keeps that row.

A command's notice shows the first line of the command, and an agent's its
description, as the launch card does. A monitor's notice, and that of a task
whose launch the mod did not record, shows the title in the summary; where there
is none, Claude Code's row stays. It also stays for a stop in `/tasks` whose task
the mod did not record as a command. A row without a frame starts in the column of
the text inside a frame.

A success is **left out** when the launch card already shows it: the command
exited with 0 or the agent finished, the main conversation launched the task,
the task is recorded as done, an agent was the only one asked for in its model
request, no `/clear` or compaction of the main conversation came after the
launch, and no earlier notice of the task joined the conversation. Any other
success takes one line, so an agent's finish after a wait or a resumed agent's
next finish is drawn. So is that of agents asked for together, because Claude
Code draws those as one `N background agents launched` block, which has no cards
and does not change when they finish. A row for several commands is left out
only when each of them would be. The choice is made once, as the notice joins
the conversation, and a resume keeps it. The log then does not show when such a
task finished; the maintainer accepted that. The choice assumes a fullscreen
session, which the managed settings select. In any other, whether a launch card
that has scrolled away is drawn again when its task ends was not checked.

The mod keeps the launches and these choices with the transcript, at most 50,000
characters of each, dropping the oldest. A notice whose launch was dropped takes
the summary's title, and a row whose choice was dropped is drawn again.

### Answered questions

An answered `AskUserQuestion` dialog is one card: each question's header and its
answer, and a note on its own line as `note: …`. The question's text is left to
`Ctrl+O`. Where fewer than 16 cells would be left for the answers, each header
stands above its answer. A dialog closed with Esc is a card with `⊘`, the
headers and `declined`. An open dialog is Claude Code's own, and so is one that
resolved itself after idling, asked for another round, got a free response or
left a question without an answer.

## The panel, the drawer and the pill

One pane takes two forms. In a fullscreen window 110 columns or wider it is the
**panel**, docked beside the transcript: 35% of the width, from 42 to 56
columns, or the width you dragged it to. Otherwise it is the **drawer**, in
Claude Code's own frame above the prompt, at most half the window high.

While the pane is closed, the **pill** stands at the end of the hint line, after
the permission mode. Click it to open the pane. It shows a state mark, the done
and total tasks and the number of running and waiting agents, or `Panel` when
there is neither. The mark is the first that applies: an agent is waiting, an
agent failed since your last prompt, something is running, something is pending,
everything is done.

The pill takes the place of Claude Code's other hints on that line, such as
`esc to interrupt`. Claude Code's count of background work, such as `1 shell`
or `2 background tasks`, stays before the pill. When the line is too short, `1 shell · ↓ to manage` shortens to
`1 shell ↓`, then the agent count goes, then the background count, then the task
count.

### When it opens by itself

| Situation | Result |
| --- | --- |
| Fullscreen, 144 columns or more, at startup | The panel is open. |
| Fullscreen, 110 to 143 columns, at startup | The panel is open when you have opened it on that machine before and have not closed it by hand since. Otherwise it waits for the pill, a key or `/panel`. |
| Fullscreen, below 110 columns, at startup | Closed. The pill, a key and `/panel` open the drawer. |
| Not fullscreen, any width | Closed at startup. A key and `/panel` open the drawer; nothing is clickable. |
| The panel is open and the window narrows below 110 | The mod closes it, so that no drawer covers the transcript unasked. |
| The window widens to 110 or more and you have not closed the pane | The mod asks for the panel again, and Claude Code places it under the rules above. |
| You closed the panel or drawer | It stays closed at any width until you open it again. A new session follows the startup rows. |
| The drawer is open and the window widens to 110 | It becomes the panel. |

### Keys and `/panel`

`/panel` opens or closes the pane, also during a turn. `/panel tasks`,
`changes`, `agents` and `session` open it on that tab, and `/panel earlier`
shows or hides the older tasks. Tabs and toggles also take clicks, and
Claude Code's `×` closes the pane.

| Keys | Action |
| --- | --- |
| `Ctrl+X`, then `V` | Open or close |
| `Ctrl+X`, then `T` | Tasks |
| `Ctrl+X`, then `C` | Changes |
| `Ctrl+X`, then `G` | Agents |
| `Ctrl+X`, then `I` | Session |
| `Ctrl+X`, then `E` | Show or hide older tasks |

The keys do nothing while a permission question is open. The letters are not
free choices: of the letters after `Ctrl+X`, a mod receives only
`c e f g i j k l n q s t u v w z` in Claude Code 2.1.354, measured on 2026-12-23
by pressing each one in a real session. `o`, for example, belongs to Claude
Code's permission prompt.

In a long list, the wheel moves the list under the fixed tabs. So do the arrow
keys while the pane holds the keyboard, which `Ctrl+X`, then `Tab` gives it.
Until you move it, the running task or the first active agent stays in view, and
the last row says `+N more`.

### Tasks

The issue number and title, as a link, then the tasks on a vertical line with
the time each took. The running task is a card in the panel and a filled area in
the drawer. Only the latest done task shows; `▸ N earlier` opens the older ones.
The tab's name counts done and total tasks.

### Changes

Pull requests come first, then the changed files.

- A pull request shows its number as a link, one label, its title in at most two
  lines and its checks. The label is `Draft`, `In review`, `Changes requested`,
  `✓ Approved`, `Merged` or `Closed`. A merged or closed one takes one line.
  Where the repository requires no review, each reviewer's last approval or
  request for changes counts, whatever they commented later.
- The mark of a merged one is `✓` and of a closed one `■`. For an open one it is
  the first that applies: `✗` for a failed check or requested changes, `▶` while
  a check runs, `✓` when approved, otherwise `○`. In the
  panel, the card of a `✗` one has a red frame and of a `▶` one a yellow frame.
- Checks are one dot each, failed in red first, then passed in green, then one
  spinner for each running one, followed by a count and the name of the first
  failed or running check. Neutral and skipped checks are left out, and so
  is a cancelled one that a newer run of the same check replaced. When the dots
  do not fit, only the counts show.
- The file list holds what the branch changed since it left the default branch,
  plus what is not committed, including untracked files that Git does not
  ignore. Each row has `M` changed, `A` added, `D` deleted, `R` renamed, `T` type
  changed or `U` in conflict, the path and the added and removed line counts.
  A binary file, or an untracked file over 1 MB, shows `bin` or `new` instead of
  counts. At most 500 files are listed; the heading keeps the full number.

### Agents

Running, waiting, pending and idle agents come first, each with its type, model
or state, elapsed time, task, latest activity and tokens. Finished ones take one
line each and stay for the session. Waiting means that Claude Code reports the
agent held by its own background work, a plan's approval or another agent. The
tab's name counts the running and waiting agents.

### Session

The session's name and, in the panel only, its full ID; context use with the
number of compactions; the prompt cache's time left; plan limits with their
reset times, and the monthly budget where it applies; estimated cost, session
time, model and branch.

### In the drawer

The drawer has no frames of its own, because one rounded frame inside another
looked wrong: a vertical line joins agents, and another joins pull requests.
While it is open, the mod dims Claude's replies and draws its own cards, notices
and prompts darker. The prompt and the rows Claude Code draws, such as slash
command output, stay bright. So do the source and diff text of an expanded card,
which Claude Code colors.

## The task tools and Claude Code's own lists

The panel already shows tasks and agents, so the maintainer had Claude Code's own
two lists turned off:

- **Tasks.** `CLAUDE_CODE_ENABLE_TASKS=0` gives Claude the older `TodoWrite` tool
  in place of `TaskCreate` and the other Task tools. With those, Claude Code draws
  its own task list above the prompt, which a mod cannot remove; with `TodoWrite`
  it draws none. The cost is what only the Task tools have: tasks that wait for
  one another, and one list shared between sessions or an agent team. A subagent
  keeps a `TodoWrite` list of its own, which the tasks tab does not show.
- **Agents.** The mod hides Claude Code's rows of agents under the status bar,
  whatever their state, and with them the keys that select, open and stop an
  agent there. `/tasks` still opens and stops one.

`CLAUDE_CODE_ENABLE_TODO_TOOLS=1` is needed too. Without it, Claude Code gives
either kind of tool only to Opus 4.7, Sonnet 4.6, Haiku 4.5 and earlier models
([Task tool availability](https://code.claude.com/docs/en/tools-reference#task-tool-availability),
read 2026-12-23), and the tasks tab stays empty on a newer one.

### Why a hook asks for the list

Having the tool is not enough. `TodoWrite` is a deferred tool: Claude sees only
its name until it loads it with `ToolSearch`. On `axmb`, counted on 2026-12-23,
32 sessions of at least 20 tool calls that had it made 8,519 tool calls and never
used it. So the third `SessionStart` hook in the settings prints one line, which
Claude Code adds to the session's context at startup and again after a resume, a
fork, `/clear` or a compaction:

```text
For work with three or more steps, load TodoWrite with ToolSearch, write the steps before starting, and update it as each step starts and ends.
```

The instruction makes a list likely, not certain. It asks for none for a question
or a job of one or two steps. A `claude -p` run gets the instruction too, though it has no
panel. The extra calls cost money: a six-file test job on Opus 5.6 cost $0.56 to
$0.64 with the hook and $0.42 in one run without it.

The hook and the other ways were compared on 2026-12-23 with Claude Code 2.1.354,
Opus 5.6 and Sonnet 5.6. Every run did the same six-file job, so the samples are
small and of one kind
([measurements](https://github.com/axross/dotfiles/issues/132#issuecomment-8013404781)
and [their correction](https://github.com/axross/dotfiles/issues/132#issuecomment-8013628500)).
They were `claude -p` runs without the user settings or the mod. In the
`CLAUDE.md` and hook runs, a copy of the machine agreement and of
`~/.claude/CLAUDE.md` was the test folder's own `CLAUDE.md`:

| Way | Runs that wrote a list |
| --- | --- |
| Environment variables only, all runs on Opus: either kind of task tool, or `ENABLE_TOOL_SEARCH=false`, which loads every tool at startup, whose two runs stopped at the budget limit after writing the files | 0 of 6 |
| One bullet in `CLAUDE.md` | 1 of 4 |
| A section of its own in `CLAUDE.md` | 4 of 5, with only one or two `TodoWrite` calls |
| The hook | 5 of 5, with an update at each step |

Claude Code's
[hooks documentation](https://code.claude.com/docs/en/hooks#add-context-for-claude),
read 2026-12-23, advises otherwise: `CLAUDE.md` for an instruction that never changes, and facts
rather than orders in a hook's text, because Claude can take an order for a
prompt injection and show it instead of following it. No reply in the
hook's `claude -p` test runs
[quoted the line](https://github.com/axross/dotfiles/issues/132#issuecomment-8014538435). If the tasks tab stays empty again or Claude quotes the
line, test the wording first.

The line is not printed by the first hook, `session-start.sh`, because that script
exits early when mise or Claude Code's environment file is missing, and the
instruction would go with it.

## Colors

There is one dark palette, drawn on the terminal's own background. Claude Code
fills some rows itself, which no mod can draw, so the mod's theme takes Claude
Code's `dark-ansi` and changes only two fills to the terminal's background,
`#17181c`:

- `userMessageBackground`, behind a prompt that has scrolled out of view and is
  pinned as a header row.
- `userMessageBackgroundHover`, behind a row under the pointer and behind an
  expanded row, over the mod's own drawing too. With it, no row shows a
  background there, and a row without a card that turns blue shows nothing in
  its place.

Claude Code takes no transparent value there: a changed terminal background
needs changed values in `themes/dark.json`.

The selected tab, the pill and the pull request labels have rounded ends made
of Powerline glyphs. On a terminal that cannot draw them, setting
`HAS_ROUNDED_ENDS` to `false` in `hooks/shared/theme.ts` gives square ends on
every machine.

## When something fails

| Failure | What you see |
| --- | --- |
| The mod does not load | Claude Code's own UI, its default dark theme and no status line. Start `claude --debug` and read the debug log for the reason. |
| A transcript row or the hint line fails to draw | Claude Code's own drawing of it. A card that fails also leaves its result showing. |
| The panel fails to draw | It closes and the pill comes back. |
| The status bar fails | No status line until it is fixed. |
| `git` or `gh` fails, is missing or takes over ten seconds | The last known values stay; with none, the part is left out. Outside a Git repository the changes tab says so. |

A failing part never blocks Claude's work.

## Where the figures come from

The mod makes no model calls. It runs `git`, `gh`, the budget script and
`agent-quota` only in an interactive terminal session, and drawing never waits
for them.

| Figure | Source and timing |
| --- | --- |
| Tasks | The main conversation's `TodoWrite` calls. Where a session has the Task tools instead, their calls in the main conversation and its subagents. Kept with the transcript, so a resume brings them back. `/clear` empties the list. |
| Agents | Each agent's start, activity and end, and Claude Code's agent list every five seconds while one is active. Kept with the transcript. `/clear` drops finished ones. |
| Context, limits, cost, prompt cache | Claude Code's session usage. |
| Compactions | Counted when Claude Code announces a compaction's record. Claude Code 2.1.358 on `axmb` wrote the record to the session's transcript file only afterwards, as observed on 2026-12-24. The file is read at startup, after each turn and when `/clear`, `/branch` or a resume starts another conversation, so a resume keeps the number. Each record counts once, by its ID, and a subagent's compaction does not count. |
| Branch | `git`, every ten seconds, so a switch made elsewhere shows. |
| Changed files | `git`, at startup, after a tool call that can change files, when a turn ends and when the branch changes. The base is the merge base with origin's default branch, else the local `main` or `master`, else `HEAD`. The runs set `GIT_OPTIONAL_LOCKS=0`, `core.fsmonitor=` and `safe.bareRepository=explicit`, so no fsmonitor hook runs, and diffs run no external diff or text conversion. A clean or process filter that the repository's own Git configuration names still runs, as with any `git diff`. |
| Issue number | A branch named `issue-<number>-...`. On another branch, the last issue that a `gh issue create`, `edit` or `comment` in the session wrote to. |
| Pull requests | The branch's own (not for `main` or `master`) and those that the session's shell commands created or changed, at most ten. |
| Titles, states, checks, reviews | `gh`, with read requests and your own login: at startup, when the branch changes and after a command in the session, also a failed one, pushes or runs `gh issue` or `gh pr`, at most once every 30 seconds, but at once, or as soon as a running request ends, after a branch switch, `/clear`, `/branch` or a resume; once a minute while the changes tab shows an open pull request, and at once when the tab comes into view with an answer over a minute old. |
| Session name | Claude Code's own session files, `${CLAUDE_CONFIG_DIR:-~/.claude}/sessions/*.json`. Their format is undocumented, so a change in it only leaves the name out. The mod never writes there. |

Every string from outside the mod is stripped of ANSI sequences and control
characters before it is drawn.

### Local quota observations

A user mod cannot rely on Claude Code granting access to session identity.
At interactive startup the mod runs `agent-quota.mjs begin-claude` through
Node and keeps a random, session-specific binding in memory. The local
command derives it from the login profile, account and organization. It
returns no account fields to the mod.

After a new main-conversation model response reports usage and a stop reason,
the mod sends the binding, observation time and limit windows to
`~/.agents/bin/agent-quota.mjs observe-claude` on standard input. The command
checks the local login again. A missing binding or a different login prevents
recording. The local record uses an opaque key and excludes the binding,
account details, credentials, conversation and raw response.

This compares two local login snapshots. It cannot attest which credential
served the response or detect a switch away and back between snapshots.
A gateway's spending estimate cannot establish a weekly allowance.

After a failed startup check or a login change, start a new interactive
Claude Code session with the intended login and get one response. Clearing,
resuming or forking a conversation also repeats the login check.

Startup, resume, display reads, initial measurements and failed requests without
a response cannot refresh this record. A later response can refresh unchanged
limits so stale data can recover. A missing login, Node or command, and a
command failure or timeout after ten seconds, leave the display and Claude's
work running. The observation command makes no remote request.

On macOS, one interactive response wrote a fresh weekly observation using
a temporary copy of the rendered mod with only its command path redirected.
Tests used fixtures for model-specific windows. To verify the Windows path,
check that one interactive response on native Windows updates the local
record through the deployed command.

### The monthly budget

Claude Code's usage figures have no monthly budget, which an enterprise account
has instead of a weekly limit. On macOS, `~/.claude/monthly-budget.sh` reads it
from an undocumented endpoint, `https://api.anthropic.com/api/oauth/usage`, with
Claude Code's own OAuth token from the keychain or `.credentials.json`. The token
reaches `curl` on standard input, never as an argument or in a file. The script
needs `jq`, `curl`, `security` and `shasum`.

The mod runs the script only when the account has no weekly limit: once Claude
Code reports plan limits and none is weekly, or when the first reply brought no
limits. It then runs every 120 seconds. The script asks the endpoint at most
once per two minutes, backs off after a failure, keeps its cache in
`${XDG_CACHE_HOME:-~/.cache}/claude-statusline/` and prints
`{"used": <dollars>, "limit": <dollars>}` only from an answer at most 15 minutes
old. Windows does not receive the script, so `axpc` shows no monthly budget.

## Files, checks and the old status line script

The mod's folder is deployed with its tests, so that the deployed copy can be
tested as it is. In the source tree its manifest folder is `dot_claude-plugin`,
because chezmoi leaves out a source folder named `.claude-plugin`. Claude Code
writes type files into the deployed folder; they stay unmanaged.
[Claude mod checks](./contributing/testing/claude-checks.md#claude-mod) verify a
change.

A machine that applied an earlier version still has `~/.claude/statusline.sh`.
No setting uses it, and an apply does not remove it. Once a new session on that
machine shows the status bar, the pill and the theme, delete the file by hand.

## Why it looks this way

- **The panel is Claude Code's own docked pane,** which keeps a close mark and a
  divider that a mod cannot remove. A painted panel without them needed a layer
  under the interface and guessed sizes, and the maintainer dropped it.
- **The drawer is framed above the prompt.** A full-width drawer floating over
  the transcript was chosen first, but Claude Code cuts such a box at 40 columns
  by 8 rows.
- **An expanded call is one card that the mod draws,** not Claude Code's own
  rows inside a frame. Framing them would keep what only those rows hold, but
  would put two frames around every call in `Ctrl+O` and around a standalone
  call. The maintainer chose the card.
- **No row has a background under the pointer,** because Claude Code paints a
  hovered row and an expanded one with one color: keeping it would keep the grey
  behind the expanded card.
- **The pill is on the hint line.** A pill floating above the prompt could not
  open the drawer on a narrow screen, and one on its own row takes a row.

## Not checked

No check of the following is recorded here: the keys and taps from Rex on an
iPhone, whether a link opens on the device that was tapped, what `copy_file`
returns to a [`Page` card](#pages), the task list hook on
native Windows, [quota recording](#local-quota-observations) on native Windows,
the task list in the docked panel and its counts in the pill, whether
Claude keeps one after a resume, a fork or a compaction, whether PowerShell
calls fold into a group as Bash calls do, and on `pbmb` and `axpc` the Powerline glyphs, the task notices,
the answers, the expanded cards and whether Claude keeps a task list. Four rows are
covered by tests alone: the notices of a failed agent, of a failed monitor and of
a command stopped and reported after a resume, and an answer with a note.
When one is checked, record the result here with the machine, date and Claude
Code version.

Checked on 2026-12-23:

- `pbmb` and `axpc`, Claude Code 2.1.357: the bar and the panel are drawn, and on
  `axpc` a tool card. On `pbmb`, whose account has no weekly limit, the bar shows
  the monthly budget.
- `axmb`, Claude Code 2.1.354: the task notices and answers, apart from the four
  above, most of them at 170 and 60 columns. An agent stopped in `/tasks` gives the notice
  `stopped by user`. A command launched before `/clear` reports to the
  conversation after it, under the summary's title. A resumed session draws a
  dismissed question as before.
- `axmb`, Claude Code 2.1.354, Sonnet 5.6, in a 42-column drawer: with the task
  list hook, a job of five steps filled the tasks tab before its first step and
  counted up as it went, from 1 to 3 and then to 5 of 5, also after `/clear`. A question and a job of two
  steps left it empty, and Claude Code drew no list of its own.

Checked on 2026-12-24:

- `axpc`, Claude Code 2.1.357, Haiku 5.5, in a throwaway Git repository with two
  untracked files, one in a subfolder and one with a Japanese name. The session
  ran `/rename`, two prompts, `/compact` and one more prompt. The files' line
  counts and the session name were right. The path form that failed the mod's
  tests on Windows, with a drive letter and backslashes, did not affect the
  session.
- `axmb`, Claude Code 2.1.358, and `axpc`, Claude Code 2.1.357, Haiku 5.5: the
  session tab showed `compacted ×1` right after `/compact` and still after the
  next turn. On `axmb` also after an automatic compaction in the middle of a
  turn, `/branch` and a resume, and `/clear` removed it. `pbmb` is not checked.
