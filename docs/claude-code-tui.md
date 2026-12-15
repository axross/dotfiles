---
type: "Specification"
title: "Claude Code's TUI inside and outside Rex"
description: "Which Claude Code renderer each machine starts, why Rex gets the classic one, which launch paths are covered, the Windows Rex server step, and what was observed or is still expected."
---

# Claude Code's TUI inside and outside Rex

Claude Code starts in the fullscreen TUI everywhere except inside Rex, where it
starts in the classic (default) TUI. This holds on `axmb`, `pbmb` and `axpc`,
for the launch paths [listed below](#covered-starts).

Rex is a terminal with a built-in multiplexer. It is installed outside this
repository, its Windows app is in alpha, and it sets `REX_BLOCK` and other
`REX_` variables in each terminal it opens. The observations on this page used
Rex 1.0.1 (commit `fd6318a`, built 2026-12-03; `rex version` on `axpc` on 2026-12-15, the same build as `pbmb`) and
Claude Code 2.1.340.

## What each machine does

| Part | Where | Effect |
| --- | --- | --- |
| `"tui": "fullscreen"` in `~/.claude/settings.json` | All three machines, from `config/dot_claude/settings.json.tmpl`, immediately before `"theme"`, where Claude Code writes it | Fullscreen renderer for every launch unless a variable below or Claude Code's own automatic choice overrides it. |
| `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1` when `REX_BLOCK` is set | macOS: `~/.zshenv` (`config/dot_zshenv`), right after `EDITOR`. Windows: the shared PowerShell profile body (`config/.powershell/profile.ps1`), above the Starship and mise blocks | Classic renderer inside Rex. |
| `CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT=1`, always | Windows only, the same profile body | Repaints every cell on every frame in fullscreen. |
| `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1` in the Rex server's environment | Windows only, a one-time manual step outside chezmoi: [pass the variable to the Rex server](./setting-up-a-machine.md#pass-the-classic-renderer-variable-to-the-rex-server) | Gives it to commands Rex starts, which do not load the profile. |

## Why

- **Classic inside Rex.** The fullscreen TUI's drawing and resizing break with the viewport of the client device that opens the Rex terminal, and Rex's scrollback and output reading work better with ordinary CLI output (the maintainer's reason, 2026-12-15).
- **An environment variable, not a `claude` wrapper, alias or function.** Every launch path that carries the variable is covered without changing how `claude` is invoked.
- **The variable beats the setting.** `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN` takes precedence over the `tui` setting (Claude Code docs, read 2026-12-14), so the saved `fullscreen` stays the default outside Rex.
- **A saved setting, not `CLAUDE_CODE_NO_FLICKER=1`.** The setting keeps Claude Code's automatic classic-renderer choices in force (tmux `-CC`, Windows over SSH, a recorded failed fullscreen start), so "fullscreen outside Rex" holds unless one of those applies. `CLAUDE_CODE_NO_FLICKER=1` also overrides that automatic disabling (read from Claude Code 2.1.340's binary). Screen-reader mode is classic either way, because it ignores the `tui` setting.
- **`REX_BLOCK`, not `TERM_PROGRAM`.** tmux overrides `TERM_PROGRAM`. `rex block types --json` says Rex sets `TERM`, `PWD`, `SHELL` and the `REX_` variables in a terminal; on `pbmb` each terminal's shell has `REX_BLOCK`, `REX_SERVER` and `TERM_PROGRAM=rex`, and processes started inside inherit `REX_BLOCK` (Rex 1.0.1, 2026-12-14).
- **`.zshenv`, not `.zshrc`, on macOS.** `rex run -- claude` starts a login shell that reads `.zshenv` but not `.zshrc`. On `pbmb`, `rex run --wait --focus=false -- /bin/sh -c 'env > <file>'` produced `ANDROID_HOME`, `EDITOR` and `MISE_SHELL=zsh`, which only `~/.zshenv` sets, plus `REX_BLOCK`; the same command with `--shell=none` produced none of the three and still had `REX_BLOCK` (2026-12-14). `rex split`, `rex new` and `rex window new`, each with `/bin/sh -c "env > <file>"` as the COMMAND and no `--shell`, `--interactive` or `--env`, produced all three and `REX_BLOCK` as well (2026-12-15).
- **The profile and the server on Windows.** A command started by `rex run` does not load the PowerShell profile. On `axpc`, from a Rex pane, `rex run --keep-open -- cmd /c "set REX_BLOCK & set MISE_SHELL"` showed `REX_BLOCK` set and `MISE_SHELL` undefined, although the managed profile exports `MISE_SHELL` (2026-12-14). `rex split`, `rex new` and `rex window new` start their COMMAND the same way, per Rex 1.0.1's help. So the Rex server's environment covers those starts, and the profile covers terminals where Claude Code is typed at the prompt: a new Rex pane there opens PowerShell 7 with `REX_BLOCK` set and `$env:MISE_SHELL` equal to `pwsh`, so it loads the managed profile (maintainer's report, 2026-12-15).

## Covered starts

Claude Code uses the classic TUI in these starts, and the fullscreen TUI outside Rex:

- Typed at the prompt of a Rex terminal that runs zsh on macOS, or of any Rex terminal on Windows, including a terminal opened with `rex split`, `rex new` (long form `rex session new`) or `rex window new`.
- Started as the COMMAND of those commands or of `rex run`. Observed on `pbmb` for `.zshenv` with `REX_BLOCK` set, as described under [Why](#why). On Windows this needs the [server flag](#the-windows-server-flag).
- Resumed by Rex Session Restore. Expected from Rex 1.0.1's Session Restore documentation (read 2026-12-15), which says a resumed Claude Code starts with the environment of a new terminal and that Rex resumes only a command its trust rules accept. Not yet observed.
- A process that inherits `REX_BLOCK` from a Rex terminal, such as a tmux server started there, counts as inside Rex. A tmux server started outside Rex and attached from a Rex terminal does not.

## Not covered

The maintainer accepted these on 2026-12-15. They keep the fullscreen setting, and each has a workaround.

| Start | Workaround |
| --- | --- |
| macOS: `rex run`, `rex split`, `rex new` or `rex window new` with `--shell=none` or with a shell other than zsh | Add `--env CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1` to the command. Observed 2026-12-14 on `pbmb`: `--shell=none` skips `.zshenv`. |
| macOS: a Rex terminal whose shell is not zsh, including a startup command or layout `shell` that names one | Set the variable when `REX_BLOCK` is set in that shell's own startup file, which this repository does not manage. |
| Windows: a command started by `rex run`, `rex split`, `rex new` or `rex window new` while the Rex server lacks the flag | Add `--env CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1` to the command, or do the [server step](#the-windows-server-flag). |
| A shell reached from a Rex terminal that does not carry `REX_BLOCK`, such as one over `ssh`, inside a container, or under `sudo` or `env -i` | Set the variable for that launch. |
| Windows: Claude Code started from `cmd.exe`, Git Bash or a PowerShell host that does not load these profiles, such as VS Code | These starts do not load the profile, so they get neither variable from it, and no full-repaint variable. Set the variable you need for that launch, or in that host's own startup. |
| Claude Code's attached background sessions (agent view, `claude attach`) | None: they always render fullscreen, per the Claude Code docs (read 2026-12-15). |

## The Windows server flag

The flag lives outside chezmoi, in the sign-in entry that `rex server install --user` writes, so a configuration apply never changes it. It does not apply to:

- a server started any other way, for example autostarted by a `rex` command after `rex server stop`, or by `rex server start` without `--env`;
- the Windows Service, which refuses `--env`;
- a server after `rex server uninstall` or after the startup entry is disabled.

A server started by a `rex` command, `rex server start` or the sign-in entry passes terminals only an allowlist of variables, which includes `REX_*` and which `--env` extends. The extension is applied only when a new server starts. These rules come from the Rex 1.0.1 Windows documentation (windows/running.md, read 2026-12-15) and were not exercised. The effect of the flag is expected from that documentation, not yet observed. [Setting up a machine](./setting-up-a-machine.md#pass-the-classic-renderer-variable-to-the-rex-server) gives the step and its upkeep.

If the flag fails to reach terminals, the profile's `REX_BLOCK` check still covers typed starts.

## Cost of the repaint variable

`CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT=1` is the Claude Code docs' fix (read 2026-12-14) for stale text fragments on Windows Terminal and other ConPTY hosts. It repaints every cell on every frame, which costs more output per frame. It may also suppress inline terminal images in fullscreen. That last effect is inferred from Claude Code 2.1.340's message that every frame "repaints the screen and would send the picture again each time", and was not exercised.

## Using fullscreen inside Rex, and `/tui`

`/tui` with no argument prints the active renderer. `/tui <classic|fullscreen>` saves the `tui` key of `~/.claude/settings.json`; Claude Code 2.1.340 advertises these names, so this page does not use `/tui default` or `/tui classic`.

- Inside Rex, `/tui fullscreen` is expected to save the setting while the renderer stays classic, because the variable takes precedence. Expected from Claude Code's docs, not yet observed.
- To use fullscreen for one launch inside Rex, start Claude Code without the variable: `env -u CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN claude` on macOS, or `Remove-Item Env:CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN` in that terminal before `claude` on Windows.
- A `/tui` that changes the saved value, such as switching to the classic renderer, writes `~/.claude/settings.json`, which then shows as drift before the next apply. Observed on `pbmb` on 2026-12-14: the file held `"tui": "default"` between `awaySummaryEnabled` and `theme`, which the managed template lacked before this change. `/tui fullscreen` is expected to write the managed value and leave no drift, because the key order and format already match; expected, not yet observed. Discard drift with `chezmoi diff ~/.claude/settings.json` then `chezmoi apply ~/.claude/settings.json`, or adopt it as [Bring machine changes back into dotfiles](../README.md#bring-machine-changes-back-into-dotfiles) describes.

## Expected, not yet observed

These results need the change applied and Rex restarted, so they are checked after the apply on each machine. Until then the page states them as expectations:

- Session Restore resumes Claude Code in the classic renderer on all three machines.
- `/tui fullscreen` inside Rex leaves the renderer classic and leaves no drift in `~/.claude/settings.json`.
- On Windows, `rex split`, `rex new` and `rex window new` start their COMMAND without loading the PowerShell profile, as `rex run` does (observed for `rex run`). Inferred from Rex 1.0.1's help, not yet observed on Windows.
- On Windows, `rex server install --user -- --env CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1` passes the variable to terminals and to `rex run`, `rex split`, `rex new` and `rex window new` commands.

A follow-up change replaces each expectation with the observed result, naming the machine, date, command and the Claude Code and Rex versions.
