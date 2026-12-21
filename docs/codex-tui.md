---
type: "Specification"
title: "Codex uses its fullscreen TUI on every machine"
description: "Which TUI Codex starts on each machine, why the configuration manages neither TUI key, the one-time removal of the inline values an earlier version wrote, how /tui and an apply interact, the dated observations behind the choice, and the history of the earlier inline setting."
---

# Codex uses its fullscreen TUI on every machine

On `axmb`, `pbmb` and `axpc`, the managed `~/.codex/config.toml` sets neither
`tui.fullscreen_transcript` nor `tui.alternate_screen`, so Codex CLI uses its own
default, the fullscreen TUI, inside Rex and outside it, and so does a child
session that a parent starts in Rex ([Child sessions in
Rex](./contributing/ai-agents/child-sessions.md)). Codex can skip the alternate
screen by itself in some terminals; this page does not list the cases.

The fullscreen default is read from the Codex 0.177.4 source. The default itself
was not observed on this page's machines, because the 2026-12-21 check below
started Codex with both keys set by `-c`. The check after the apply, with
neither key set, is the observation. A machine whose `/tui` shows "Scrollback"
with neither key set does not match this page.

## One-time removal of the inline values

An earlier version of the configuration wrote `fullscreen_transcript = false` and
`alternate_screen = "never"` under `[tui]` on every machine (see [History](#history)).
`config/.chezmoitemplates/codex-config` therefore unsets both keys, on every
machine, whatever the local value is. This is a one-time removal: once every
machine has applied it, a follow-up change deletes the removal from the template.
Until then every apply removes both keys again, so a `/tui` choice that writes
either key is lost at the next apply. After the follow-up change, neither key is
managed, and a value a machine holds stays as it is.

The [managed preferences](./profiles.md#codex-preferences-and-local-state) list the
other common values.

## Scope

A `-c` override, a `--profile` file, or another config layer that sets the keys can
take precedence over the user config file. This list is not exhaustive; layer
precedence was not checked.

## `/tui` and apply

A `/tui` choice is saved in `~/.codex/config.toml`. While the one-time removal is
in the template, a choice that writes `fullscreen_transcript` or `alternate_screen`
shows as drift in `chezmoi diff`, and the next apply removes it.

## Sidebar

The configuration does not manage `tui.sidebar_width_percent`, which only the
fullscreen TUI uses. The maintainer decided on 2026-12-21 not to manage it again
after the fullscreen move; an earlier version stopped managing it on 2026-12-16
(see [History](#history)). A value already in a machine's file stays as a local
value.

## Why

The maintainer wants Claude Code and Codex in the same TUI mode, and moved Claude
Code to its fullscreen renderer because its classic renderer keeps scrolled-off
text at the width it was printed at ([Claude Code's TUI](./claude-code-tui.md#why)).
Codex's inline TUI did not have that problem. Observed on `axmb` on 2026-12-21
with codex-cli 0.178.0 and Rex 1.0.1, resizing a terminal from 40 to 78 columns
(narrow to wide only, the only direction the setup reproduces faithfully), Codex
inline cleared the screen and the scrollback and reprinted the whole history at the
new width, with no 40-column remnant ([the evidence is a comment on the tracking
issue](https://github.com/axross/dotfiles/issues/80)). So Codex goes fullscreen
for consistency, not to fix wrapping. The cost is the terminal's native
scrollback, which a fullscreen TUI does not fill, and a `rex capture` of a Codex
pane that holds only the visible screen ([the protocol](./contributing/ai-agents/child-sessions.md)
records what that means for a child's report).

The maintainer checked a Codex session started with `-c tui.alternate_screen=auto -c tui.fullscreen_transcript=true`
in Rex, moved between a Mac and an iPhone in both directions, on 2026-12-21, and
reported that it works. Codex's `/tui` showed "Fullscreen (current)".

## History

- **2026-12-16, [#51](https://github.com/axross/dotfiles/issues/51):** Codex was made
  to start inline on every machine, with `fullscreen_transcript = false` (the
  "Scrollback" choice of `/tui`) and `alternate_screen = "never"` (the inline mode
  that `--no-alt-screen` also selects), as a counterpart to Claude Code's classic
  renderer inside Rex ([#39](https://github.com/axross/dotfiles/pull/39)). Codex
  has no environment variable for this, so a Rex-only switch would have needed a
  shell function that misses commands Rex starts without the shell's startup files,
  or a wrapper ahead of mise's shims on `PATH`; the maintainer chose every machine
  instead. It also stopped managing `tui.sidebar_width_percent`. On 2026-12-16
  the maintainer started `codex` in a Rex pane and at a prompt outside Rex on each
  machine and reported that every start stayed off the alternate screen (codex-cli
  0.177.4 on `axmb`, the version not reported on the others).
- **2026-12-21, [#80](https://github.com/axross/dotfiles/issues/80):** both TUIs
  go back to fullscreen. The configuration stopped managing both keys and removes
  the values #51 wrote, once.

An earlier live run found that Codex's alternate screen hid a child's report from
`rex capture`; `--no-alt-screen` and a blank-skipping check fixed it, and #80
removed `--no-alt-screen` from the child launch.
