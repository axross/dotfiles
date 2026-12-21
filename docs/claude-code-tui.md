---
type: "Specification"
title: "Claude Code uses its fullscreen renderer on every machine"
description: "Which Claude Code renderer every machine starts, why fullscreen replaced the classic renderer inside Rex, the dated observations behind that, the Windows repaint variable and the risk for its child sessions, the one-time Windows step for the Rex sign-in entry, and what has no recorded observation."
---

# Claude Code uses its fullscreen renderer on every machine

Claude Code starts in its fullscreen renderer on `axmb`, `pbmb` and `axpc`,
inside Rex and outside it, and so does a child session that a parent starts in
Rex ([Child sessions in Rex](./contributing/ai-agents/child-sessions.md)). One
managed setting causes this: `"tui": "fullscreen"` in `~/.claude/settings.json`
(`config/dot_claude/settings.json.tmpl`, immediately before `"theme"`, where
Claude Code writes it). No managed file sets `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN`.
On `axpc`, a Rex sign-in entry that still carries
`CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1` keeps Rex-started commands classic until
the [one-time step](#one-time-step-remove-the-classic-renderer-variable-from-the-rex-sign-in-entry).
Claude Code's own automatic choices of the classic renderer still apply: tmux
`-CC`, Windows over SSH, and a recorded failed fullscreen start. Screen-reader mode
is classic either way, because it ignores the `tui` setting. A session that sets
`CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN` by hand also gets the classic renderer, because
the variable takes precedence over the setting at startup (Claude Code docs, read
2026-12-14).

Rex is a terminal with a built-in multiplexer. It is installed outside this
repository, its Windows app is in alpha, and it sets `REX_BLOCK` and other
`REX_` variables in each terminal it opens. Rex is 1.0.1 on all three machines.

## What each machine does

| Part | Where | Effect |
| --- | --- | --- |
| `"tui": "fullscreen"` in `~/.claude/settings.json` | All three machines | Fullscreen renderer for every launch, inside Rex and outside it, unless Claude Code's own automatic choice or a variable set by hand overrides it. |
| `CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT=1`, always | Windows only, the shared PowerShell profile body (`config/.powershell/profile.ps1`) | Repaints every cell on every frame in fullscreen. [Cost of the repaint variable](#cost-of-the-repaint-variable) says what that costs. |

## Why

The reason is how each renderer keeps text that has scrolled out of view when the
terminal changes width, which happens whenever a Rex terminal moves between Rex
macOS and Rex iOS. Observed on `axmb` on 2026-12-21 with Claude Code 2.1.351,
codex-cli 0.178.0 and Rex 1.0.1 ([the evidence is a comment on the tracking issue](https://github.com/axross/dotfiles/issues/80)):

- **Method.** A background Rex tab keeps an 80x24 pty whatever the server-side
  split, so the run used a small Python proxy that runs the CLI in an inner pty whose
  size it controls, relays the output to the Rex pane and logs the raw bytes. Each
  CLI started at 40 columns, answered a three-paragraph prompt, and the inner pty
  was then widened to 78 columns. Only the narrow-to-wide direction is faithful in
  this setup, because the outer pane stays 80 columns wide.
- **Claude Code classic** (`CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1`) redraws only the
  visible screen at the new width and leaves the scrollback at the old width. On
  resize it cleared and redrew the 24 visible rows, with no full-screen clear and no
  scrollback clear, so the redraw starts in the middle of a paragraph at 78 columns
  while the lines above it stay at 40. That matches the unnatural line breaks that
  [#80](https://github.com/axross/dotfiles/issues/80) describes after moving a
  terminal between Rex macOS and Rex iOS.
- **Claude Code fullscreen** uses the alternate screen and redraws everything. The
  screen, and the earlier text scrolled back inside the app, are at 78 columns.
- **The maintainer's check.** The maintainer switched a Claude Code session with
  `/tui fullscreen` in Rex and moved it between a Mac and an iPhone, in both
  directions, and reported on 2026-12-21 that it works. `chezmoi diff` of
  `~/.claude/settings.json` stayed empty after `/tui fullscreen`.
- **The earlier breakage was not reproduced.** [#39](https://github.com/axross/dotfiles/pull/39)
  recorded that the fullscreen TUI's drawing and resizing broke with the viewport of
  the client device (maintainer, 2026-12-15, Claude Code 2.1.340 to 2.1.347). The
  2026-12-21 check on 2.1.351 did not reproduce it, and its cause is unknown. The
  post-apply device check on each machine is the evidence that it does not return.
  If it does return, record the version, the machine and the client devices here.

Other choices:

- **A saved setting, not `CLAUDE_CODE_NO_FLICKER=1`.** The setting keeps Claude
  Code's automatic classic-renderer choices in force (tmux `-CC`, Windows over SSH,
  a recorded failed fullscreen start). `CLAUDE_CODE_NO_FLICKER=1` also overrides that
  automatic disabling (read from Claude Code 2.1.340's binary).
- **Children follow their parent.** A Claude Code child that a parent starts in Rex
  is fullscreen too, so a parent's `rex capture` of it holds only the child's visible
  screen ([the protocol](./contributing/ai-agents/child-sessions.md) records what
  that means for the report).

## History

- **2026-12-15, [#39](https://github.com/axross/dotfiles/pull/39):** Claude Code
  started in the classic renderer inside Rex, through `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1`
  set when `REX_BLOCK` is set (`.zshenv` on macOS, the PowerShell profile on Windows)
  and, on Windows, in the environment of the Rex server's sign-in entry, so that
  commands Rex starts got it too. The reasons were the viewport breakage above and that Rex's scrollback
  and `rex capture` read ordinary CLI output more easily.
- **2026-12-21, [#80](https://github.com/axross/dotfiles/issues/80):** the
  maintainer moved to fullscreen everywhere, because the classic renderer leaves
  scrollback at the width it was printed at, which is wrong after a Rex terminal
  moves between clients of different widths. #80 removed the `.zshenv` and PowerShell
  profile settings and the Rex exception, and added the
  [one-time step](#one-time-step-remove-the-classic-renderer-variable-from-the-rex-sign-in-entry)
  for the Rex sign-in entry on `axpc`.

## Windows

`CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT=1` is set by the profile in every PowerShell
that loads it, inside Rex and outside it.

### Cost of the repaint variable

`CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT=1` is the Claude Code docs' fix (read
2026-12-14) for stale text fragments on Windows Terminal and other ConPTY hosts. It
repaints every cell on every frame, which costs more output per frame. It may also
suppress inline terminal images in fullscreen. That last effect is inferred from
Claude Code 2.1.340's message that every frame "repaints the screen and would send
the picture again each time", and was not exercised.

### Recorded risk: a Claude Code child there lacks the repaint variable

A command started by `rex run`, `rex split` or `rex window new` does not load the
PowerShell profile: on `axpc`, from a Rex pane, `rex run --keep-open -- cmd /c "set
REX_BLOCK & set MISE_SHELL"` showed `REX_BLOCK` set and `MISE_SHELL` undefined,
although the managed profile exports `MISE_SHELL` (maintainer's report,
2026-12-14; the same on 2026-12-15 with Rex 1.0.1). A Claude Code child that a
parent starts that way therefore does not get the profile's repaint variable. The
maintainer decided on 2026-12-21 not to pass it, so stale text fragments in that
child's fullscreen view are possible. That consequence is expected from the
variable's documented purpose and is unverified: no Windows child has been run.

### One-time step: remove the classic-renderer variable from the Rex sign-in entry

#39 asked for a manual step outside chezmoi on a Windows machine that runs Rex:
installing the Rex server's sign-in entry with `--env CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1`,
so that commands Rex starts carried the variable. A configuration apply never
changes that entry, so on a machine where the step was done (`axpc`, reported
2026-12-15) it keeps the variable until this step removes it, and every command
Rex starts there, including a Claude Code child, is still classic. The step
applies once per such machine. It is documentation, not exercised, until `axpc`
runs it.

1. Read the flags already installed in the sign-in entry:

   ```powershell
   Get-ItemPropertyValue HKCU:\Software\Microsoft\Windows\CurrentVersion\Run -Name 'Rex Server'
   ```

   When the value is absent or does not contain `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN`,
   there is nothing to remove; stop here.

2. Reinstall the sign-in entry with every other flag from step 1 and without that
   one, because `-- <flags>` replaces the installed flags silently:

   ```powershell
   rex server install --user -- <other flags>
   ```

   When that variable was the only flag, write `rex server install --user --` with
   nothing after it. A plain `rex server install --user` keeps the installed flags
   and changes nothing here.

3. Read the Run value again with the command from step 1 and require that
   `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN` is absent from it. If it is still there,
   stop and read the flags again.

4. Restart the server from a terminal outside Rex, for example with `rex server
   stop` and then `rex server install --user`, or by signing out and in. Do not do
   this in a Rex terminal: restarting the server ends every program running in
   Rex's sessions, including the terminal that typed the command and any agent
   session there. The route that added the variable was `rex server stop`
   followed by `rex server install --user` from outside Rex (maintainer's report on
   `axpc`, 2026-12-15; the date it ran, and its order, are not recorded). Rex's Windows
   documentation says a server's environment is applied only when a new server
   starts (windows/running.md, read 2026-12-15, documentation version not
   recorded).

5. In a new Rex terminal, check that the server no longer carries the variable:

   ```powershell
   rex run --keep-open -- cmd /c set CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN
   ```

   It prints "Environment variable CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN not defined".
   Then close that window. If it prints `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1`,
   the server is still the old one: sign out and in, then check again.

## Not covered

| Start | Result |
| --- | --- |
| Windows: Claude Code started from `cmd.exe`, Git Bash or a PowerShell host that does not load the managed profiles, such as VS Code | No `CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT=1`, so stale text fragments are possible (unverified). Set the variable for that launch, or in that host's own startup. |
| Claude Code's attached background sessions (agent view, `claude attach`) | None needed: they always render fullscreen, per the Claude Code docs (read 2026-12-15). |

## `/tui` and drift

`/tui` with no argument prints the active renderer. `/tui <classic|fullscreen>`
saves the `tui` key of `~/.claude/settings.json`; Claude Code 2.1.340 advertises
these names, so this page does not use `/tui default` or `/tui classic`.

- **`/tui fullscreen` leaves no drift.** `chezmoi diff ~/.claude/settings.json` was
  empty after `/tui fullscreen` (maintainer's report on `pbmb` and `axpc`,
  2026-12-15, and on `axmb`, 2026-12-21).
- **A `/tui` that changes the saved value** (switching to the classic renderer)
  writes `~/.claude/settings.json`, which then shows as drift before the next apply
  and keeps the classic renderer until it is discarded. Observed on `pbmb` on
  2026-12-14 (Claude Code 2.1.340): the file held `"tui": "default"` between
  `awaySummaryEnabled` and `theme`. Discard drift with `chezmoi diff
  ~/.claude/settings.json` then `chezmoi apply ~/.claude/settings.json`, or adopt it
  as [Bring machine changes back into dotfiles](../README.md#bring-machine-changes-back-into-dotfiles)
  describes.

## No recorded observation

- Claude Code started in a Rex terminal opened after the apply, with no override, on
  `axmb`, `pbmb` and `axpc` (the post-apply `/tui` check of the tracking issue).
- Moving a Claude Code conversation between a Mac and an iPhone on `pbmb` and
  `axpc`. The maintainer checked it on `axmb` on 2026-12-21; the other machines
  receive the same configuration.
- Session Restore resuming Claude Code in fullscreen.
- A Claude Code child on Windows, and the stale text fragments that its missing
  repaint variable may cause.
- The one-time step above on `axpc`.
- Any terminal outside Rex: the configuration is the same there, but no check ran.

When one of these is checked, record the result here, naming the machine, the date,
the command and the Claude Code and Rex versions.
