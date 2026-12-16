---
type: "Specification"
title: "Claude Code's TUI inside and outside Rex"
description: "Which Claude Code renderer each machine starts, why Rex gets the classic one, which launch paths are covered, the Windows Rex server step, what was observed on which machine, and what has no recorded observation."
---

# Claude Code's TUI inside and outside Rex

Claude Code starts in the fullscreen TUI everywhere except inside Rex, where it
starts in the classic (default) TUI. This is the configured behavior on `axmb`,
`pbmb` and `axpc`, for the launch paths [listed below](#covered-starts). The
evidence differs by machine:

- Classic at startup inside Rex is the maintainer's report on all three
  machines (`/tui` printed classic, 2026-12-15). The launch path that produced
  it is not recorded.
- Fullscreen outside Rex is observed on `pbmb` and `axpc` (the maintainer's
  report, 2026-12-15) and not observed on `axmb`.

Rex is a terminal with a built-in multiplexer. It is installed outside this
repository, its Windows app is in alpha, and it sets `REX_BLOCK` and other
`REX_` variables in each terminal it opens. Rex is 1.0.1 on all three machines.
Its commit `fd6318a` (built 2026-12-03) is recorded for `axpc` and `pbmb` only:
on `axpc` by the maintainer's report (`rex version`, 2026-12-15), and on `pbmb`
from `rex version` read after the observations (about 00:05Z on 2026-12-16).

The observations on this page used these Claude Code versions:

- 2.1.340 for the 2026-12-14 observations on `pbmb`.
- 2.1.347 for fullscreen outside Rex, `/tui fullscreen` inside Rex and Session
  Restore (2026-12-15). On `pbmb`, 2.1.347 was read after the observations,
  about 00:05Z on 2026-12-16.
- The versions installed on 2026-12-15, read separately from the
  classic-at-startup report, were 2.1.346 on `axmb` and 2.1.347 on `axpc` (at
  22:00Z). The version of each session behind that report is not recorded.

## What each machine does

| Part | Where | Effect |
| --- | --- | --- |
| `"tui": "fullscreen"` in `~/.claude/settings.json` | All three machines, from `config/dot_claude/settings.json.tmpl`, immediately before `"theme"`, where Claude Code writes it | Fullscreen renderer for every launch unless a variable below or Claude Code's own automatic choice overrides it. |
| `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1` when `REX_BLOCK` is set | macOS: `~/.zshenv` (`config/dot_zshenv`), right after `EDITOR`. Windows: the shared PowerShell profile body (`config/.powershell/profile.ps1`), above the Starship and mise blocks | Classic renderer at startup inside Rex. |
| `CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT=1`, always | Windows only, the same profile body | Repaints every cell on every frame in fullscreen. |
| `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1` in the Rex server's environment | Windows only, a one-time manual step outside chezmoi: [pass the variable to the Rex server](./setting-up-a-machine.md#pass-the-classic-renderer-variable-to-the-rex-server) | Gives it to commands Rex starts, which do not load the profile. |

## Why

- **Classic inside Rex.** The fullscreen TUI's drawing and resizing break with the viewport of the client device that opens the Rex terminal, and Rex's scrollback and output reading work better with ordinary CLI output (the maintainer's reason, 2026-12-15). Switching a running session with `/tui fullscreen` is allowed ([below](#using-fullscreen-inside-rex-and-tui)).
- **An environment variable, not a `claude` wrapper, alias or function.** Every launch path that carries the variable is covered without changing how `claude` is invoked.
- **The variable beats the setting at startup.** `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN` takes precedence over the `tui` setting for the renderer a session starts with (Claude Code docs, read 2026-12-14), so the saved `fullscreen` stays the default outside Rex. It does not stop `/tui fullscreen` from switching a running session inside Rex ([below](#using-fullscreen-inside-rex-and-tui)).
- **A saved setting, not `CLAUDE_CODE_NO_FLICKER=1`.** The setting keeps Claude Code's automatic classic-renderer choices in force (tmux `-CC`, Windows over SSH, a recorded failed fullscreen start), so "fullscreen outside Rex" holds unless one of those applies. `CLAUDE_CODE_NO_FLICKER=1` also overrides that automatic disabling (read from Claude Code 2.1.340's binary). Screen-reader mode is classic either way, because it ignores the `tui` setting.
- **`REX_BLOCK`, not `TERM_PROGRAM`.** tmux overrides `TERM_PROGRAM`. `rex block types --json` says Rex sets `TERM`, `PWD`, `SHELL` and the `REX_` variables in a terminal; on `pbmb` each terminal's shell has `REX_BLOCK`, `REX_SERVER` and `TERM_PROGRAM=rex`, and processes started inside inherit `REX_BLOCK` (Rex 1.0.1, 2026-12-14).
- **`.zshenv`, not `.zshrc`, on macOS.** `rex run -- claude` starts a login shell that reads `.zshenv` but not `.zshrc`. On `pbmb`, `rex run --wait --focus=false -- /bin/sh -c 'env > <file>'` produced `ANDROID_HOME`, `EDITOR` and `MISE_SHELL=zsh`, which only `~/.zshenv` sets, plus `REX_BLOCK`; the same command with `--shell=none` produced none of the three and still had `REX_BLOCK` (2026-12-14). `rex split`, `rex new` and `rex window new`, each with `/bin/sh -c "env > <file>"` as the COMMAND and no `--shell`, `--interactive` or `--env`, produced all three and `REX_BLOCK` as well (2026-12-15).
- **The profile and the server on Windows.** A command started by `rex run` does not load the PowerShell profile. On `axpc`, from a Rex pane, `rex run --keep-open -- cmd /c "set REX_BLOCK & set MISE_SHELL"` showed `REX_BLOCK` set and `MISE_SHELL` undefined, although the managed profile exports `MISE_SHELL` (maintainer's report, 2026-12-14). `rex run`, `rex split` and `rex window new` behave the same way. After the Rex server step on `axpc` (2026-12-15, Rex 1.0.1, run from `pbmb`), each of these printed `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1` and no `MISE_SHELL`:
  - `rex -S axpc run -s <session> --keep-open --focus=false -- cmd /c "set CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN & set MISE_SHELL"`
  - `rex -S axpc split -b <block> --keep-open --focus=false -- cmd /c "set CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN & set MISE_SHELL"`
  - `rex -S axpc window new -s <session> --keep-open --focus=false -- cmd /c "set CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN & set MISE_SHELL"`

  So the Rex server's environment covers those starts, and the profile covers terminals where Claude Code is typed at the prompt: a new Rex pane there opens PowerShell 7 with `REX_BLOCK` set and `$env:MISE_SHELL` equal to `pwsh`, so it loads the managed profile (maintainer's report, 2026-12-15). The `rex new` start was checked with `pwsh -NoProfile` ([the Windows server flag](#the-windows-server-flag) gives the command), which skips the profile by itself, so that check does not show whether a `rex new` COMMAND loads the profile.

## Covered starts

Claude Code starts in the classic TUI in these starts, and in the fullscreen TUI outside Rex:

- Typed at the prompt of a Rex terminal that runs zsh on macOS, or of any Rex terminal on Windows, including a terminal opened with `rex split`, `rex new` (long form `rex session new`) or `rex window new`. The maintainer reported that `/tui` printed classic in Claude Code started inside Rex on `axmb`, `pbmb` and `axpc` (2026-12-15). That supports "started inside Rex", and the launch path is not recorded. On `axpc`, an interactive pane from `rex split` (its command not recorded) had `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1` and `MISE_SHELL` equal to `pwsh` (2026-12-15). Those are environment values, not a `/tui` result.
- Started as the COMMAND of those commands or of `rex run`. Observed on `pbmb` for `.zshenv` with `REX_BLOCK` set, as described under [Why](#why). On Windows this needs the [server flag](#the-windows-server-flag).
  - macOS, `axmb` (2026-12-15, Rex 1.0.1, from `pbmb`): in the login zsh of a check session opened with `rex -S axmb new --keep-open`, `REX_BLOCK` was set and `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN` was `1`. Under `env -u REX_BLOCK zsh -l -c` the variable was unset. The payload that ran inside the session is not recorded.
  - Windows, `axpc` (2026-12-15, Rex 1.0.1, from `pbmb`): the variable reached the environment of the commands Rex started, as [the Windows server flag](#the-windows-server-flag) records, with the commands quoted under [Why](#why) and there.
  - These are environment checks on both OSes. There is no recorded observation of `claude` itself started as a COMMAND.
- Resumed by Rex Session Restore, observed on `axpc` only and partly inferred (2026-12-15, Claude Code 2.1.347, Rex 1.0.1).
  - Before the restart, `/tui` in the pane printed `classic`, and `rex -S axpc block call -s <session> -b <block> program_resume_records` showed a trusted `claude --resume <id>` record.
  - The maintainer restarted the Rex server, and `rex server status` reported `started: 23:40:42Z`. The record in the resumed pane had `reported_at: 23:40:44Z` and the same session ID, and `/tui` there printed `Current renderer: classic`.
  - Inferred, not observed directly: that Session Restore resumed the pane. The basis is the timestamps and the same session ID. Not recorded: how the pre-restart pane started `claude`, how the maintainer restarted the server at 23:40Z, and whether the server flag was still installed then. The page claims no mechanism for the classic result.
  - Afterwards the record showed `untrusted_reason: "wrapped"`. That a later restart may not resume that pane is inferred from that field, and the cause is not established.
  - macOS resume is expected from the Rex documentation, not yet observed. The documentation (Rex documentation, read 2026-12-15, documentation version not recorded) says a resumed Claude Code starts with the environment of a new terminal, and that Rex resumes only a command its trust rules accept.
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

The flag lives outside chezmoi, in the sign-in entry that `rex server install --user` writes, so a configuration apply never changes it. It does not apply to these, by the Rex documentation (documentation, not exercised):

- a server started any other way, for example autostarted by a `rex` command after `rex server stop`, or by `rex server start` without `--env`;
- the Windows Service, which refuses `--env`;
- a server after `rex server uninstall` or after the startup entry is disabled.

A server started by a `rex` command, `rex server start` or the sign-in entry passes terminals only an allowlist of variables, which includes `REX_*` and which `--env` extends. The extension is applied only when a new server starts. These rules come from the Rex Windows documentation (windows/running.md, read 2026-12-15, documentation version not recorded). The allowlist itself and "applied only when a new server starts" were not exercised: documentation, not exercised.

What was observed on `axpc` (2026-12-15, Rex 1.0.1, run from `pbmb` with `rex -S axpc ...`):

- **Before the server step**, one start: `rex -S axpc new chk29 --keep-open -- pwsh -NoProfile -EncodedCommand <script>` printed `REX_BLOCK` set and no `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN`. The script printed `REX_BLOCK`, `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN` and `MISE_SHELL`; its text was not kept. This is the only baseline.
- **After the server step**, the `Rex Server` Run value was `"C:\Program Files\Rex Server\rex.exe" server start --env CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1`, and no `RexServer-*` service existed. The commands that read them are not recorded.
- **After the server step**, every command below printed `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1` and no `MISE_SHELL`:
  - `rex -S axpc run -s <session> --keep-open --focus=false -- cmd /c "set CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN & set MISE_SHELL"`
  - `rex -S axpc split -b <block> --keep-open --focus=false -- cmd /c "set CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN & set MISE_SHELL"`
  - `rex -S axpc window new -s <session> --keep-open --focus=false -- cmd /c "set CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN & set MISE_SHELL"`
  - the `rex new` start above, repeated as `chk29b`, which printed `1` for the variable and no `MISE_SHELL`.
- **An interactive pane** from `rex split` (its command not recorded) also had the variable `1` and `CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT` `1`. The profile sets both there, so this pane does not isolate the server flag, and the flag's effect on interactive terminals has no recorded observation.

That exercises the `--env` extension for commands Rex starts. The route the maintainer reported for the step (maintainer's report, 2026-12-15; the date the route ran is not recorded) was `rex server install --user -- --env CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1`, then, from outside Rex, `rex server stop` followed by `rex server install --user`. The order of that route relative to the reads above is not recorded.

Not exercised, so each stays "documentation, not exercised": signing out and in; carrying over earlier flags; `install --user --` removing flags; autostart after `rex server stop`; `rex server start`; the Windows Service; `rex server uninstall`; a disabled startup entry. This page does not claim that a later plain `rex server install --user` keeps the flag, because the route's order relative to the reads is not recorded. [Setting up a machine](./setting-up-a-machine.md#pass-the-classic-renderer-variable-to-the-rex-server) gives the step and its upkeep.

If the flag fails to reach terminals, the profile's `REX_BLOCK` check still covers typed starts.

## Cost of the repaint variable

`CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT=1` is the Claude Code docs' fix (read 2026-12-14) for stale text fragments on Windows Terminal and other ConPTY hosts. It repaints every cell on every frame, which costs more output per frame. It may also suppress inline terminal images in fullscreen. That last effect is inferred from Claude Code 2.1.340's message that every frame "repaints the screen and would send the picture again each time", and was not exercised.

## Using fullscreen inside Rex, and `/tui`

`/tui` with no argument prints the active renderer. `/tui <classic|fullscreen>` saves the `tui` key of `~/.claude/settings.json`; Claude Code 2.1.340 advertises these names, so this page does not use `/tui default` or `/tui classic`.

- **The contract.** Inside Rex, `/tui fullscreen` switches the running session to fullscreen, although `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN` is set. This is accepted as the intended behavior on all three machines (maintainer's decision, 2026-12-15). The maintainer reported it on `pbmb` and `axpc` (2026-12-15, Claude Code 2.1.347; on `pbmb` the version was read after the observations, about 00:05Z on 2026-12-16): `/tui` printed `classic` in a session started inside Rex, and after `/tui fullscreen` the session ran fullscreen. It is not observed on `axmb`.
- **No drift.** Afterwards `chezmoi diff ~/.claude/settings.json` was empty on `pbmb` and `axpc` (maintainer's report, 2026-12-15), so the switch left the managed file unchanged.
- **The next start (inferred, not observed).** The next Claude Code started inside Rex is classic again. The basis is that sessions started inside Rex printed classic (the starting state, maintainer's report) and that the saved setting was unchanged afterwards (the empty diff), so the variable still sets the startup renderer.
- **Drift from other `/tui` changes.** A `/tui` that changes the saved value, such as switching to the classic renderer, writes `~/.claude/settings.json`, which then shows as drift before the next apply. Observed on `pbmb` on 2026-12-14 (Claude Code 2.1.340): the file held `"tui": "default"` between `awaySummaryEnabled` and `theme`, which the managed template lacked before this change. Discard drift with `chezmoi diff ~/.claude/settings.json` then `chezmoi apply ~/.claude/settings.json`, or adopt it as [Bring machine changes back into dotfiles](../README.md#bring-machine-changes-back-into-dotfiles) describes.

## No recorded observation

These are the checks this page previously called expected, plus each check this page leaves without a recorded observation. Other passages, such as the tmux bullet under [Covered starts](#covered-starts) and [Not covered](#not-covered), carry their own wording. An item marked "expected from documentation" rests on the documentation named where the page describes it, which keeps it distinct from a plain unknown.

- Which launch path produced the classic renderer the maintainer reported inside Rex on `axmb`, `pbmb` and `axpc`.
- Session Restore resuming Claude Code in the classic renderer on `axmb` and `pbmb` (expected from documentation).
- Fullscreen outside Rex on `axmb`.
- `/tui fullscreen` inside Rex on `axmb`.
- `claude` started as the COMMAND of a Rex command, on macOS and on Windows.
- Whether a `rex new` COMMAND on Windows loads the PowerShell profile.
- The server flag's effect on interactive Windows terminals.
- The server-flag rules listed under [the Windows server flag](#the-windows-server-flag) as not exercised (expected from documentation).

When one of these is checked, record the result here, naming the machine, the date, the command and the Claude Code and Rex versions.
