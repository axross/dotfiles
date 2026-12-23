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

Before action, MUST follow the [verification entry](./verification-commands.md#choose-checks-for-the-changed-surface).

Validate rendered JSON with `jq empty` and each script with `bash -n`. For each
profile, list the rendered allowlist's artifact tools and compare the sorted
result with the eighteen names that [Agent Sessions](../ai-agents/sessions.md#visual-deliverables)
records; no other `mcp__claude-artifacts__` entry may appear. The comparison
prints no difference and `allowlist rc=0` when the list matches:

```bash
expected=$(printf 'mcp__claude-artifacts__%s\n' \
  copy_asset copy_file create_from_type describe_capabilities describe_type \
  edit_version get_artifact guide list_artifacts list_files list_types \
  publish_files publish_version read_artifact read_asset read_comments \
  read_file upload_asset | sort)
actual=$(jq -r '.permissions.allow[] | select(startswith("mcp__claude-artifacts__"))' \
  "$check_home/.claude/settings.json" | sort)
diff <(printf '%s\n' "$expected") <(printf '%s\n' "$actual"); echo "allowlist rc=$?"
```

On `axmb` and `axpc`, `jq .env` of the rendered settings lists the telemetry
variables, with the four content-logging ones at `0` and both endpoints on
`127.0.0.1`. On `pbmb`, the settings have no `env` key.

Verify a shell or hook change in a new shell or harness session with isolated
state: a syntax check does not show that a hook finds mise or `jq` on the `PATH`
Claude exports. Before executing the rendered status-line script, MUST prepare the
isolated fixture runtime with the following steps:

1. Clear inherited values with `env -i`, set `HOME` and `CLAUDE_CONFIG_DIR` to
   the scratch home and its `.claude` directory, and set `XDG_CONFIG_HOME`,
   `XDG_CACHE_HOME` and `TMPDIR` to scratch locations.
2. Use synthetic settings and fixture paths only; keep transcript and
   working-directory fixtures inside scratch. Remove credential environment
   values and isolate `CLAUDE_SECURESTORAGE_CONFIG_DIR` too.
3. Enforce runtime isolation. It MUST prevent host keychain access, real
   `security` execution, real credential reads and outbound network access,
   including background children. Use controlled, non-forwarding fixture
   implementations of `security` and `curl` that cannot obtain credentials or
   make requests, and enforce isolation against host credential stores and
   network access. A scratch `HOME` alone does not isolate the macOS keychain.
4. Stop before execution if these controls cannot be established. Report the
   fixture unchecked and retain syntax-only evidence.
5. Print any fixture scratch directory when creating it and retain it through
   the last dependent check. Use a timeout, stop verified remaining fixture
   children before cleanup, and follow [scratch cleanup](./verification-commands.md#remove-a-scratch-directory)
   even after failure.
6. Check the rendered command with supplied synthetic fixture JSON, including
   missing values, only inside that isolated runtime. Use the following example:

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
