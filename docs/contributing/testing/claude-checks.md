---
type: "Procedure"
title: "Claude checks"
description: "Check rendered Claude settings, hooks and status-line behavior in isolated state."
---

# Claude checks

Contributors use this guide to check rendered Claude settings, hooks and status-line
behavior in isolated state.
Select only the applicable operations below; other platform and configuration checks
are selected separately through [verification selection](./verification-commands.md#choose-checks-for-the-changed-surface).

## Claude settings, hooks and status line

Before any action in this section, MUST follow [Shared verification prerequisites](./verification-commands.md#shared-verification-prerequisites)
and [select the union of applicable checks](./verification-commands.md#choose-checks-for-the-changed-surface).
For rendered checks, MUST use [scratch setup and apply checks](./verification-commands.md#render-a-machine-in-a-scratch-home)
for each selected profile, keeping dependent blocks in that setup shell. Complete
setup before the checks below; seed preservation cases before their apply and
follow the shared inspection and apply sequence when the operation calls for it.

Validate rendered JSON with `jq empty` and each script with `bash -n`. Verify a
shell or hook change in a new shell or harness session with isolated state: a
syntax check does not show that a hook finds mise or `jq` on the `PATH` Claude
exports. Check the real status-line command with supplied fixture JSON,
including missing values:

```bash
echo '{}' | bash "$check_home/.claude/statusline.sh"
```

The command exits 0 and prints a line even for an empty object. For a render
substituted to `axpc` (`target_os=windows`), the script calls `cygpath`, which
macOS does not have, so it also prints `cygpath: command not found` on standard
error and still exits 0; that is expected, and the run is rendered output on a
substituted OS, not native evidence of Git Bash path conversion. Repeat with a
fixture holding the fields the change touches. For the session-start hook, run
it with `CLAUDE_ENV_FILE` pointing at a temporary file: it must exit 0, and a
second run must not add a second line. A scratch `HOME` works; print its path
when you create it, as [Remove a scratch
directory](./verification-commands.md#remove-a-scratch-directory) says. With mise
2026.12.6 on `axmb` on 2026-12-14, the hook exited 0 twice and wrote the shims
activation line once under `env -i` with a scratch `HOME`, scratch `MISE_*_DIR`
values, `MISE_OFFLINE=1`, stdin from `/dev/null` and a working directory outside
the scratch home, with the old `~/mise.toml` layout and with the new
`~/.config/mise/config.toml` one. Run it that way, with a timeout, so the real
mise state stays untouched, and stop any process still running from the scratch
directory (`pgrep -f` with its path) before
[removing it](./verification-commands.md#remove-a-scratch-directory), because `timeout` does not reach
orphaned children.

Back to [Testing](./index.md).
