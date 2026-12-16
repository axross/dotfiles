---
type: "Specification"
title: "Codex starts inline on every machine"
description: "Which TUI Codex starts on each machine, why it starts inline everywhere and not only inside Rex, which settings and launch options can override that, how /tui and an apply interact, and what was observed on each machine."
---

# Codex starts inline on every machine

Codex CLI starts in its fullscreen TUI by default. On `axmb`, `pbmb` and
`axpc`, the managed `~/.codex/config.toml` sets these two keys under `[tui]`:

- `fullscreen_transcript = false`, the "Scrollback" choice of Codex's `/tui`
  command.
- `alternate_screen = "never"`, the inline mode that `--no-alt-screen` also
  selects.

Both come from `config/.chezmoitemplates/codex-config`, and every apply writes
both on every machine, whatever the local value was. The
[managed preferences](./profiles.md#codex-preferences-and-local-state) list
them with the other common values. Claude Code gets its classic TUI only
inside Rex ([Claude Code's TUI](./claude-code-tui.md)).

## Expected effect

Codex starts inline, without the alternate screen. Its output stays in the
terminal's scrollback, and inside Rex in Rex's scrollback and `rex capture`.
[Observed](#observed) records the starts that confirmed the alternate-screen
and scrollback parts; `rex capture` was not checked.

## Scope

The keys are set in the user config file. A `-c` override, a `--profile` file,
or another config layer that sets them can take precedence. This list is not
exhaustive; layer precedence was not checked.

## `/tui` and apply

A `/tui` choice is saved in the same file. A Fullscreen choice therefore shows
as drift in `chezmoi diff`, and the next apply writes
`fullscreen_transcript = false` again.

## Sidebar

The configuration no longer manages `tui.sidebar_width_percent`, because the
maintainer chose to stop managing it together with the move to the inline TUI
(2026-12-16). A value already in a machine's file stays as a local value.

## Why

### Why everywhere, not only inside Rex

The maintainer asked, on 2026-12-16, for Codex to use a non-fullscreen TUI as
[#39 did for Claude Code](./claude-code-tui.md). Codex offers no environment
variable for this, unlike Claude Code, so a Rex-only switch would need one of
two things:

- A shell function that adds `--no-alt-screen` when `REX_BLOCK` is set. It
  misses commands Rex starts without the shell's startup files. That was
  observed for `rex run`, `rex split` and `rex window new` on Windows, and for
  `--shell=none` on macOS ([Claude Code's TUI](./claude-code-tui.md#why)).
- A `codex` wrapper on `PATH`, which has to come before mise's shims on both
  operating systems.

The maintainer chose every machine, inside and outside Rex, instead.

### Why both keys

`fullscreen_transcript` is the setting `/tui` changes, and `alternate_screen`
is the one `--no-alt-screen` overrides. The maintainer chose to manage both, so
that Codex stays inline even if one of them stops being enough on its own in a
later version.

## Observed

On 2026-12-16, after the apply that wrote both keys, the maintainer started
`codex` in a Rex pane and at a prompt outside Rex on each machine (the
maintainer's report). Every start stayed off the alternate screen: the prompt
line from before the launch stayed above Codex's output, and the output stayed
in the terminal's scrollback after Codex exited.

| Machine | Result | Codex |
| --- | --- | --- |
| `axmb` | Inline inside and outside Rex. | codex-cli 0.177.4 |
| `pbmb` | Inline inside and outside Rex. | Not reported. |
| `axpc` | Inline inside and outside Rex. | Not reported. |

The `axmb` version was read after the starts. `rex capture` was not part of
the check, and the Rex version and the terminal used outside Rex were not
recorded.
