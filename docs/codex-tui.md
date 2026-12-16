---
type: "Specification"
title: "Codex starts inline on every machine"
description: "Which TUI Codex starts on each machine, why it starts inline everywhere and not only inside Rex, which settings and launch options can override that, how /tui and an apply interact, and that no start has been observed yet."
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
This is expected, not yet observed; see [Observed](#observed).

## Scope

The keys are set in the user config file. A `-c` override, a `--profile` file,
or another config layer that sets them can take precedence. This list is not
exhaustive; layer precedence was not checked.

## `/tui` and apply

`/tui` writes only `fullscreen_transcript`. A Fullscreen choice writes `true`,
which has no effect while `alternate_screen = "never"` stays in the file. The
picker still marks Fullscreen as current. `chezmoi diff` shows that value as
drift, and the next apply writes `false` again.

For one fullscreen run, pass both keys at launch:
`codex -c tui.fullscreen_transcript=true -c tui.alternate_screen=always`. This
is unobserved, and codex-cli 0.177.4's `--help` marks `-c` deprecated.

## Sidebar

The configuration no longer manages `tui.sidebar_width_percent`. The 0.177.4
source shows the workspace sidebar only in the fullscreen TUI. That is an
inference from its call sites, not an observation. A value already in a
machine's file stays as a local value.

## Why

### Why everywhere, not only inside Rex

The maintainer asked, on 2026-12-16, for Codex to use a non-fullscreen TUI as
[#39 did for Claude Code](./claude-code-tui.md). The maintainer then chose every
machine, inside and outside Rex, over a Rex-only switch.

Codex has no environment variable that turns fullscreen off. In codex-cli
0.177.4 the only `CODEX_TUI_*` variables are for keyboard enhancement and
session recording, and `--no-alt-screen` has no environment binding. A Rex-only
switch would need one of two things:

- A shell function that adds `--no-alt-screen` when `REX_BLOCK` is set. It
  misses commands Rex starts without the shell's startup files. That was
  observed for `rex run`, `rex split` and `rex window new` on Windows, and for
  `--shell=none` on macOS ([Claude Code's TUI](./claude-code-tui.md#why)).
- A `codex` wrapper on `PATH`, which has to come before mise's shims on both
  operating systems.

### Why both keys

- `fullscreen_transcript = false` is what `/tui` writes for Scrollback, and
  Codex's default is `true`, which is Fullscreen.
- `alternate_screen = "never"` matches `--no-alt-screen`.
- The default, `auto`, does not reliably keep Codex off the alternate screen.
  In the 0.177.4 source it
  skips the alternate screen only where a probe finds Terminal.app over SSH.
  The current Codex config reference, read 2026-12-16 and not tied to a
  version, says `auto` skips it in Zellij; the 0.177.4 source shows no such
  case.
- In the 0.177.4 source, the fullscreen transcript needs both the transcript
  setting and the alternate screen. Either key alone ends it, and the two are
  applied independently. Managing both keeps Codex inline whichever key a later
  version weighs.

The source claims on this page were read at the `rust-v0.177.4` tag of
openai/codex, under `codex-rs/`:

- `tui/src/transcript_mode.rs`, for when the transcript is fullscreen.
- `determine_alt_screen_mode` in `tui/src/lib.rs`, with the probe for `auto` in
  `tui/src/terminal_capabilities.rs`,
  `tui/src/terminal_capabilities/terminal_identity.rs` and
  `tui/src/terminal_capabilities/terminal_probe.rs`.
- `tui/src/app/tui_mode_picker.rs`, which writes the `/tui` choice, and
  `tui/src/chatwidget/tui_mode_picker.rs`, which marks the current one.
- `workspace_enabled` in `tui/src/local_settings.rs` and its caller in
  `tui/src/app/side.rs`, for the sidebar.
- `tui/src/cli.rs`, for `--no-alt-screen`.
- `config/src/types.rs`, for the defaults.

The environment variables come from the strings of the installed 0.177.4
binary, and the `-c` deprecation from its `--help`. Codex was not run.

## Observed

Not yet observed.
