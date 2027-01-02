---
type: "Procedure"
title: "Codex checks"
description: "Check Codex preferences and local state using private synthetic scratch inputs."
---

# Codex checks

Contributors use this guide to check Codex preferences and local state using private
synthetic scratch inputs.
Select only the applicable operations below; other platform and configuration checks
are selected separately through [verification selection](./verification-commands.md#choose-checks-for-the-changed-surface).

## Codex preferences and local state

Use synthetic values only: never copy real Codex files, previews, logs or errors
into scratch evidence. Real-home operations follow their own rules instead: the
[private preflight](../../installation/install-command.md#privately-preview-codex-configuration)
for a person, and the
[two Codex cases](../post-merge-application.md#apply-when-the-merge-leaves-the-codex-config-unchanged)
for an agent applying a merged change.

Before action, MUST follow the [verification entry](./verification-commands.md#choose-checks-for-the-changed-surface).

Use the [scratch setup](./verification-commands.md#render-a-machine-in-a-scratch-home) for each machine.
An empty input and a populated input must both resolve the named machine
blocks through `includeTemplate` and produce valid TOML. Parse with an available
TOML parser, such as Python 3.11+ `tomllib`; a missing parser is an environment
limit to report. Run these checks:

1. Render a fresh home with the [scratch sequence](./verification-commands.md#render-a-machine-in-a-scratch-home).
   Confirm these results:

   - The managed list has 165 files on `axmb`, 152
     on `axpc` and 145 on `pbmb`.
   - `.codex/config.toml`, which carries the Codex preferences, and
     `.codex/AGENTS.md`, the copy of the machine agreement, are the only Codex
     files in the list, apart from the three hook files on `axmb` and `axpc`:
     `.codex/hooks/report-repository.sh` (`.ps1` on `axpc`),
     `.codex/hooks/report-usage.mjs` and `.codex/hooks/agent-usage-core.mjs`.
     On `axmb` the agreement routes ongoing requests to `work-coordination`.
     Check the [global skill directories](./deployment-checks.md#global-skill-directories) separately.
   - On `axmb` and `axpc`, `[otel]` matches
     [the configuration contract](../../profiles.md#codex-preferences-and-local-state);
     on `pbmb` there is no `[otel]` table.
   - The top-level integers are `model_context_window = 272000` and
     `model_auto_compact_token_limit = 244800`.
   - No project or hook trust was seeded.
   - No connector approval was seeded.
   - `mcp_servers.rex-sessions` is the only MCP server entry. Its `command`
     matches the [Claude server command](./claude-checks.md#claude-settings-hooks-and-budget-script)
     for this destination. Its sole argument is the full path to
     `~/.agents/bin/rex-sessions.mjs` under the same home,
     `env_vars` is `REX_SERVER`, `CODEX_HOME` and `SSH_AUTH_SOCK`,
     `tool_timeout_sec` is `5400`, and `tools` gives `approval_mode = "approve"`
     to exactly `accept_assignment`, `list_sessions`, `send_message`,
     `read_message` and `release_session`. Check that `start_session` has no
     saved approval.
   - `[tui]` has neither `fullscreen_transcript` nor `alternate_screen`, and its
     `terminal_title` is `activity`, `thread-name`, `project-name` and
     `thread-id`, in that order.
   - `background_terminal_max_timeout` is `2100000` on each Mac and absent on
     `axpc`.
   - `shell_environment_policy.set.AGENT_DEVICE_DAEMON_BASE_URL` is
     `http://127.0.0.1:4701/v1/agent-device` on each Mac, and `axpc` has no
     `shell_environment_policy` table.
   - Unrelated Codex files remain untouched.
   - The macOS file mode is `0600`.
   - Verification succeeds and the final diff is empty.

2. Seed populated synthetic TOML with these per-machine records:

   - Notifications and plugin options.
   - Marketplaces and nested MCP environment values.
   - Connector approvals and hooks.
   - Local skills and unrelated application state, including onboarding markers.
   - `[otel]` with a key the template does not set, such as `environment`, and
     another value for one it sets. `axmb` and `axpc` keep the first and replace
     the second; `pbmb` keeps both.
   - Another MCP server over stdio and one over HTTP, which every machine keeps
     as they were. Seed `rex-sessions` with a different command, an extra key
     and a `tools.start_session` approval. Compare the entire resulting entry
     with step 1 to verify that each machine replaced it.
   - `[tui]` with `fullscreen_transcript = true`, `alternate_screen = "always"`, `sidebar_width_percent = 50` and another
     `terminal_title`, which every machine replaces with the list of step 1.

   Seed a second input per machine with only the `[tui]` state an earlier
   version wrote: `fullscreen_transcript = false`, `alternate_screen = "never"`
   and `sidebar_width_percent = 36`, and a third with only
   `alternate_screen = "auto"`. Keep each input in its own scratch destination.

   In each populated input, place these keys before the first table header:

   - `model_context_window = 500000`
   - `model_auto_compact_token_limit = 450000`
   - `model_auto_compact_token_limit_scope = "body_after_prefix"`

   Check the two top-level integers from step 1 and confirm that the
   top-level scope remains `body_after_prefix`. Render the same synthetic
   input for the same profile using the revision before the change under test.
   Apart from the keys that the change intends to set, change or remove,
   confirm that all other parsed settings match.

   Give each populated input a different top-level
   `background_terminal_max_timeout`. Expect each Mac to replace it with
   `2100000` and `axpc` to keep it.

   Give each populated input a `[shell_environment_policy]` table with another
   key, such as `inherit`, and a `set` table with another variable and another
   `AGENT_DEVICE_DAEMON_BASE_URL`. Expect each Mac to replace the address and
   keep the other key and variable, and `axpc` to keep all three.

   Preview and apply the results. Compare common preferences with
   [the configuration contract](../../profiles.md#codex-preferences-and-local-state)
   and confirm each machine retains only its own local values. Expect
   a seeded `fullscreen_transcript`, `alternate_screen` or
   `sidebar_width_percent` kept as it was, and an absent key to stay absent,
   including in the empty input of step 1. Check
   these formatting properties, then reapply and expect no change:

   - Ordinary tables in the specified section order.
   - Exactly one blank line between sections.
   - No empty sections or inline tables.

3. Seed these project records:

   - Every eligible trusted project.
   - An unlisted trusted sibling.
   - An explicit untrusted child under a trusted parent.

   Expect nine trusted entries for `axmb`, one for `pbmb` and two for `axpc`.
   Retain the parent and denial; remove the sibling's trust. Exercise these
   path cases:

   - Omitted entries and literal tilde keys.
   - Eligible native Windows backslash paths with ASCII case variations.
     Test both drive and UNC destinations with forward slashes in
     `.chezmoi.destDir`. Expect both native trust keys to survive.
   - Trusted Unicode near-matches such as `reposİtory`, which must be rejected.
   - Trusted forward-slash drive aliases, which must be rejected.
   - Explicit untrusted records with any spelling above, which must survive.

   A Unix scratch home with a Windows OS override uses the Unix destination
   root; that render does not establish native Windows path behavior. Missing
   or deleted entries remain absent.

4. Remove a connector approval and a hook trust record. Apply again and confirm
   both remain absent. Seed `features.memory_tool = false`; expect only canonical
   `features.memories = true` for that feature. Confirm these obsolete or default
   preferences are omitted:

   - Both `personality` and `features.personality`, plus JS REPL preferences.
   - Default service tier.
   - Both memory flags under `[memories]`. Test each combination of
     `generate_memories` and `use_memories` with each flag absent, `true`
     or `false`. Every apply restores both enabled defaults.
   - The status color flag.
   - Empty font overrides.

5. Supply each invalid or conflicting input separately:

   - Malformed TOML, including NBSP-only input.
   - `default_permissions = ":danger-full-access"`.
   - `default_permissions = ":read-only"`.

   Complete before-apply inspections: expect `managed --include files` to
   succeed and list the intended paths, since listing does not evaluate the
   modifier. Expect the `diff` preview and independent apply to reject the input
   during modifier evaluation. Exercise preview and apply separately for each
   input in isolated synthetic destinations. Assert a byte-identical destination
   after each attempted apply, even if preview already failed as expected; do
   not gate the rejection apply on preview success. Stop if the path listing,
   rejection or byte-preservation assertions fail. Do not capture real errors.

6. Exercise the [common live-settings procedure](../../installation/install-command.md#apply-settings-while-clients-are-running)
   and [private Codex preview](../../installation/install-command.md#privately-preview-codex-configuration)
   in scratch with a synthetic MCP environment marker. Repeat the applicable
   comparisons for synthetic Claude settings JSON with its expected mode.
   Complete each phase in the documented order:

   - Save private input bytes, native access and expected output. Confirm that
     the backup and comparison copies have no unexpected readers.
   - Capture raw output only inside the private scratch directory.
   - Remove an approval after preview; confirm the immediate byte comparison
     fails and apply is withheld.
   - Take a new snapshot and repeat preview.
   - Compare immediately before applying once; confirm the approval stays absent.
   - Compare the result with the saved expected output immediately, then
     verify native access and the final rendered state.
   - Simulate a save after the write. Require the saved-output comparison to
     reject it even if a new Codex render and `verify` accept the altered state.
   - Simulate an access-only change and require the input or output access
     check to reject it. Leave failed or unknown writes pending, preserving
     the input, expected output and current data without an automatic restore.
   - On macOS, repeat a targeted write under `umask 077`. Expect both files
     to have mode `600`. Restore the scratch procedure's `umask 022` afterwards.
   - Confirm the final file retains the marker and sanitized evidence excludes it.

   Check both presence transitions and the inspection stop:

   - Present-to-absent input requires a new preview.
   - Absent-to-present input requires a new preview.
   - Unavailable private inspection, unreadable data, an unsafe backup or an
     unexpected file type stops without apply.
   - After preview, broaden access to the backup, remove the expected output
     or change its bytes. Each case blocks the write even with unchanged input.
     A failed Windows ACL lookup or an unexpected reader must reveal no identity.
   - A targeted apply of an unrelated file leaves both settings files alone.
   - Change the value of a differing Codex preference during a simulated
     confirmation. Even if the public key names and counts match, the private
     digest must invalidate the decision.
   - Interrupt a write before verification. On resume, require the original
     expected output and access checks even if a fresh render matches.
     Missing evidence leaves the machine pending.
   - A full apply or an additional skill-switch apply prepares and checks both
     files. A resumed write takes a fresh snapshot. Running simulated clients
     alone never block the procedure.

   The tests detect controlled edits before and after a write. They do not prove
   atomicity or rule out an undetected save in the final comparison/write gap.

When the template sets or removes another key, check that both copies of the
[public list](../../installation/install-command.md#compare-codex-configuration-without-showing-values)
name it.

Inspect the public source diff for private values, and [remove scratch
inputs and outputs](./verification-commands.md#remove-a-scratch-directory). These checks establish
procedure and rendered settings only. Live power management and installed
plugin availability are outside scope. Native Windows paths and ACLs are checked
only on `axpc`, at
[post-merge application](../post-merge-application.md#apply-a-merged-change-to-each-machine).

Back to [Testing](./index.md).
