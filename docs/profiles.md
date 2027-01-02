---
type: "Architecture"
title: "Machines and source layout"
description: "The supported machines, their operating systems, template data and deployed files under config."
---

# Machines and source layout

A machine identifies one managed computer and its operating system. The init
template asks once and saves `machine` in the local chezmoi configuration.

| Machine | Operating system | Use |
|---|---|---|
| `axmb` | macOS (`darwin`) | Private Mac |
| `pbmb` | macOS (`darwin`) | Parsable work Mac |
| `axpc` | Windows (`windows`) | Private Windows machine |

The init template and ignore template both read the machine-to-OS map in
[`config/.chezmoidata/machines.json`](../config/.chezmoidata/machines.json)
and validate that combination. The JSON holds the map under its top-level
`machines` key. Init executes before source-state data is loaded, so it reads
the JSON explicitly with `include` and `fromJson`; ordinary templates use
`.machines`. Init filters the map by the current OS and
sorts the matching machine names alphabetically before asking. Linux
and WSL require a future machine definition for their OS. A Mac name cannot
be reused there. See
[config-template initialization](https://www.chezmoi.io/reference/special-files/chezmoi-format-tmpl/)
and [static template data](https://www.chezmoi.io/reference/special-directories/chezmoidata/).

## Source root

The repository's [`.chezmoiroot`](../.chezmoiroot) selects `config/`.
Chezmoi source-name attributes map that tree onto home. For example,
`config/dot_claude/hooks/executable_session-start.sh` becomes
`~/.claude/hooks/session-start.sh` with executable permissions on macOS.
The root's README, docs, agent definitions and project skill set stay inside
the checkout.

Shared files occupy one home-relative tree. Templates select machine values,
and `.chezmoiignore` selects platform-specific target paths. Machine
identities and agreements are template data or branches. Generated global
lockfiles remain separate, byte-preserved JSON files under
`config/.skill-locks/<machine>.json` and are included as literal bytes by the
lockfile template. The Windows PowerShell profile body is the second source
that templates include: `config/.powershell/profile.ps1` is included by the two
profile templates under `config/Documents/`. Its leading `.` keeps chezmoi from
deploying it, as with `.skill-locks/`. Reusable machine validation and the Codex modifier templates belong in
`.chezmoitemplates/`. Global skill bodies live in `~/.agents/skills` and are
installed by the CLI. [Skill sets](./contributing/ai-agents/skill-sets.md)
describes the two sets and their ownership.

Keep `~/Library/Developer/XCTestDevices` outside symlink management. agent-device
startup on macOS removes even an owner-created link; Xcode first-launch cleanup
can delete the linked device set. With the main path absent, startup can restore
`XCTestDevices.agent-device-backup`. The deployed mobile-device guide requires a
pre-start check on both paths, including dangling links and legacy backups,
for Android work too, before an agent starts agent-device outside Simlock. Stop
for owner reconciliation and leave both untouched when hazardous or uncertain.
Do not add either path to chezmoi as a symlink. Simlock starts agent-device's
daemon without that check, so the owner checks the folder once on each
Mac, [before the first apply](./installation/simlock.md#before-the-first-apply-on-a-mac).

## Deployed files

All three machines receive 135 files:

- `~/.config/mise/config.toml`, `~/.config/starship.toml` and `~/.codex/config.toml`.
- The selected `~/.agents/.skill-lock.json`.
- `~/.agents/bin/agent-quota.mjs`, the Node command that [selects a provider for a new session](../config/dot_agents/docs/child-session-models.md#select-a-provider).
- `~/.agents/bin/rex-sessions.mjs` and the thirty-two modules under `~/.agents/bin/rex-sessions/`, a local MCP server with six tools. Five tools cover session management and messaging. The sixth, `release_session`, uses `release.mjs` to release a finished session or let a child become independent with the human's approval. `release-plan.mjs` and `release-guard.mjs` prepare and check release decisions. Closing a child's pane discards any unsent draft. The server asks before closing a Claude Code pane with a running background command. The server's git calls run no repository hook and switch every filter off, so a repository whose files need a required filter, such as Git LFS, is refused. Claude Code loads it through the `rex-sessions` mod and Codex through `mcp_servers.rex-sessions`.
- `~/.ssh/config`, `~/.gitignore_global` and `~/.gitconfig`.
- `~/.agents/AGENTS.md`, `~/.codex/AGENTS.md` and `~/.claude/CLAUDE.md`.
- `~/.agents/docs/index.md`, the optional task index for the procedures installed on the selected machine. Its mobile entries appear on both Macs, and its coordination entry on `axmb` alone.
- `~/.agents/docs/installing-tools.md`, the conditional tool rules, including implicit installs and failures.
- `~/.agents/docs/github-waits.md`, the event listener selection, state reconciliation and polling exceptions.
- `~/.agents/docs/github-issues.md`, the procedure for an issue's type, fields and Project status. It is a template that renders each machine's name into the session identifier, with PowerShell 7 commands on Windows.
- `~/.agents/docs/rex-naming.md`, ordinary Rex naming, platform prerequisites and partial-creation recovery.
- `~/.agents/docs/rex.md`, the guide to child and independent sessions in Rex that the machine agreement links: when to start one, what each `rex-sessions` answer asks of the agent and the rules that the tools cannot enforce. It renders the same on every machine.
- `~/.agents/docs/mise-disposable-directories.md`, the procedure for the agreement's disposable-directory exception to the mise trust rules: when an agent may grant trust itself, what it records and how it cleans up. It is a template with an OS branch, Bash or Zsh commands on macOS and PowerShell 7 commands on Windows, and it renders the OS temporary directory's name for that machine.
- `~/.agents/docs/task-models.md`, the complexity tiers with each tier's host, model, effort and fallback, and the procedure for comparing them with the running session's model, choosing where a task runs and splitting a request. It is not a template and renders the same on every machine. The agreement's "Task Models" section makes reading it mandatory.
- `~/.agents/docs/child-session-models.md`, the quota rules behind provider selection for a new session: sign-in, paid use, fallback and lock recovery.
- `~/.agents/docs/visual-deliverables.md`, the host-neutral core of the procedure for publishing a visual deliverable (a design option, an interactive report, a diagram or a chart) as a private artifact page: when it applies, what may go on a page, which route guide each host reads, how to give the URL in a plain message and the local-file fallback. The agreement's "Showing Visual Deliverables" section makes reading it mandatory. It is not a template and renders the same on every machine.
- `~/.agents/docs/visual-deliverables-claude-code.md`, the Claude Code route guide: publishing through the `claude-artifacts` MCP tools. It is read only by Claude Code, is not a template and renders the same on every machine.
- `~/.agents/docs/visual-deliverables-codex.md`, the Codex route guide: publishing a ChatGPT Space Page in the personal scope. It is read only by Codex, is not a template and renders the same on every machine.
- `~/.agents/docs/codex-questions.md`, the Codex-only procedure for keeping required asynchronous questions answerable while waiting where the host and project permit it. The common agreement routes only Codex to read it.
- `~/.claude/settings.json` and `~/.claude/hooks/session-start.sh`. The settings allowlist includes the eighteen `mcp__claude-artifacts__` tools that the Claude Code route guide uses and five of the six `rex-sessions` tools, all but `start_session`, and the settings load the two mods below.
- `~/.claude/mods/tui-panes/`, the sixty-nine files of [the tui-panes mod](./claude-code-mod.md), tests included. Its source manifest folder, `dot_claude-plugin`, deploys as `.claude-plugin`. Claude Code writes type files into the deployed folder, and they stay unmanaged.
- `~/.claude/mods/rex-sessions/`, the seven files of the mod that carries the `rex-sessions` server to Claude Code, hands a session its message notices and prints the server's questions to the human, tests included. Its `dot_claude-plugin` and `dot_mcp.json.tmpl` sources deploy as `.claude-plugin` and `.mcp.json`, and `hooks/contract.mjs` renders from the server's module of that name. `.mcp.json` names the `node` of mise's own install by full path, from the template `.chezmoitemplates/mise-node` that the Codex entry uses.

The two copies of `AGENTS.md` are regular files and must match byte for byte.
`config/dot_agents/AGENTS.md.tmpl` owns the agreement; Codex renders that source
with `includeTemplate`. Machine and OS branches describe that machine's tools, identity and installed skill set.
The first line of `CLAUDE.md` imports `@~/.agents/AGENTS.md`.

macOS adds `~/.local/bin/agent-quota` (a shortcut to the Node command),
`~/Brewfile`, `~/.zshrc`, `~/.zshenv`,
`~/.config/karabiner/karabiner.json` and `~/.claude/monthly-budget.sh`, which the
mod runs to read [a monthly budget](./claude-code-mod.md#the-monthly-budget).
With `umask 022`, chezmoi manages both `~/.local` and `~/.local/bin` at POSIX
mode `0700`, including tightening existing `0755` directories. The shortcut
stays `0755`.
The source uses `private_` independently on both directories; making only the
parent private would leave `bin` subject to widening. Other entries in both
directories remain unmanaged and keep their bytes and modes. Windows ignores
the entire `.local` tree.
Both Macs also receive `~/.agents/docs/mobile-devices.md`,
`~/.agents/docs/maestro.md` and two files of
[Simlock](./installation/simlock.md), the queue that shares simulators and
emulators between agent sessions:

- `~/.simlock/config.json`, its settings, in a private folder.
- `~/.config/simlock/start.sh`, its start script, which is executable. An apply only places it, and no login service runs it.

With these four files, each Mac has 145 common and macOS files
and fourteen shared procedures. The extra coordination guide on `axmb` brings
its total to fifteen procedures. The mobile-device guide owns simulator, emulator, phone and
agent-device use on a Mac: the five devices reached through Simlock, waiting for
one and the rules for a target outside Simlock. The Maestro guide owns Maestro
flows on a leased iPhone and the Android assessment without a device. Both Macs’
indexes link both guides, and their agreements link the mobile-device guide. Each
Mac keeps its own Simlock state and devices. Windows ignores the two guides and
the two Simlock files, preserving any unrelated file already at those paths.
Before first deployment on a Mac, follow the
[conflict check for an unmanaged guide](./contributing/post-merge-application.md#update-the-managed-checkout).
Both Macs also create
`~/Repositories` through a `.keep` entry. The zsh environment currently uses
the Apple silicon Homebrew path `/opt/homebrew`. It sets `ANDROID_HOME` to
`~/Library/Android/sdk` and appends the SDK's `emulator`, `platform-tools` and
`cmdline-tools/latest/bin` directories to `PATH`, after mise's directories
([Android SDK](./installation/android-sdk.md)). It sets no Claude Code
variable: Claude Code starts in its fullscreen TUI inside Rex too
([why](./claude-code-tui.md)).

Windows adds `~/configuration.winget`, the WinGet Configuration counterpart of
the Brewfile, and the two PowerShell profiles,
`~/Documents/PowerShell/Microsoft.PowerShell_profile.ps1` (PowerShell 7) and
`~/Documents/WindowsPowerShell/Microsoft.PowerShell_profile.ps1` (Windows
PowerShell 5.1), to the 135 common payloads, making 138 common
and Windows files and twelve procedures. Its
`~/.config/mise/config.toml` includes the two Windows tools, PowerShell and
Python, as well as the shared tools. Starship and mise itself come from the
WinGet file, not from the mise configuration,
and [WinGet packages](./installation/winget.md) covers applying it. Its managed
Git and SSH entry files include `~/.gitconfig.local` and `~/.ssh/config.local`
for owner-managed identity, signing and host settings. Git for Windows supplies
Bash for the managed `.sh` files. It does not receive the monthly budget script.
[Windows setup](./setting-up-a-machine.md#windows) covers machine-local
configuration adoption.

The two private machines, `axmb` and `axpc`, also receive the files of
[agent usage telemetry](./agent-usage-telemetry.md):

- `~/.config/alloy/config.alloy`, the Grafana Alloy configuration.
- The owner script, `~/.config/alloy/agent-usage.sh` or `agent-usage.ps1`.
- The Codex hook that reports the repository, `~/.codex/hooks/report-repository.sh` or `.ps1`.
- On `axmb`, the LaunchAgent definition `~/.config/alloy/local.agent-usage-alloy.plist`.
- On `axmb`, the issue job, `~/.config/alloy/agent-usage-tasks.mjs`, the module
  of its six-hour pass, `~/.config/alloy/agent-usage-work.mjs`, the shared rules
  that it imports, `~/.config/alloy/agent-usage-core.mjs`, and its LaunchAgent
  definition, `~/.config/alloy/local.agent-usage-tasks.plist`.
- On `axpc`, `~/.config/alloy/report-usage.cmd`, which Codex's hooks run to start
  the usage hook.
- The usage hook, `~/.codex/hooks/report-usage.mjs`, and the shared rules that it
  imports, `~/.codex/hooks/agent-usage-core.mjs`.
- The eight files of a second Claude Code mod, `~/.claude/mods/agent-usage/`,
  tests included, which `~/.claude/settings.json` on these two machines also
  loads.

Only `axmb` records `work-coordination` in its global skill set. The skills CLI
installs its body and Claude Code link. Chezmoi ignores both skill directories
on every machine. An existing installation needs a separate
[transition from pm](./installation/install-command.md#retire-pm-on-axmb).

`axmb` alone also receives `~/.agents/docs/rex-coordination.md`, the guide for
a session that coordinates [Rex child sessions](./contributing/ai-agents/child-sessions.md#coordination-guide-decisions-of-2026-12-27)
over time: what it reads at each stage, and its rules for launches, child panes,
reports, release, tasks without Git and private records. It is not a template.
The agreement's "Ongoing Coordination" section, on `axmb` alone, routes to it.

Only `axmb` receives `~/.claude/commands/coord.md`, the [manual Claude Code
shortcut](./contributing/ai-agents/skill-sets.md#ongoing-coordination-on-axmb).
Chezmoi ignores `.claude/commands` on `pbmb` and `axpc`.

`axmb` has 165 managed files.
`axpc` has 152 and `pbmb` has 145. None has a managed link.
The credential file beside the configuration,
`~/.codex/hooks.json` and the issue job's state files are not managed. On `axmb`
the Brewfile also declares `grafana-alloy`, and `~/.claude/settings.json` and
`~/.codex/config.toml` on both private machines send telemetry to the local
Alloy.

Chezmoi deploys both profiles from one shared body,
`config/.powershell/profile.ps1`; each profile source is a one-line template
that includes it, so `chezmoi edit` of a profile opens that include template,
not the body. One body keeps the two profiles from drifting apart, which two
copies would allow unless a manual `cmp` caught it, and it follows the
lockfile include above rather than a template under `.chezmoitemplates/`,
which holds reusable template helpers. The body first sets one
Claude Code variable, ahead of the tool blocks so that an error in one cannot
skip it: `CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT` to `1` always
([why](./claude-code-tui.md#cost-of-the-repaint-variable)). It then starts Starship and activates mise, each only when the
command exists, so a shell opened before `winget configure` has installed them
starts without errors. In Windows PowerShell 5.1 it also sets
`MISE_PWSH_CHPWD_WARNING` to `0`, because mise has no `cd` hook there and
otherwise prints a warning at every start (mise 2026.12.6, read on
2026-12-13). The profiles are the current-user, current-host files rather than
the all-hosts `profile.ps1`, so other hosts such as VS Code do not load them
and the existing 5.1 file is adopted instead of sitting beside a second one. `.chezmoiignore` ignores `Documents` on every
other OS, so macOS receives neither profile.

The profiles have no machine-local include. Content a tool appends to a profile
shows as drift: `chezmoi apply` asks before replacing it (on Windows it waits
on that prompt even without a terminal, as chezmoi v2.74.2 did on `axpc` on
2026-12-13), and the [post-merge apply
procedure](./contributing/post-merge-application.md#apply-a-merged-change-to-each-machine)
stops when it finds that edit until the maintainer adopts or discards
the edit. [Windows setup](./setting-up-a-machine.md#windows) covers shell
activation.

`config/dot_config/mise/config.toml.tmpl` generates `~/.config/mise/config.toml`,
mise's global configuration. Both `axmb` and `pbmb` add `npm:agent-device` and
`npm:simlock`, each with `version = "latest"` and `node = "latest"`; the latter
binds the CLI launcher to mise's Node separately from an application's Node. The
tool workflow is in the deployed mobile-device guide;
[mise tools](./installation/mise.md#agent-device-and-simlock-on-the-macs) owns
installation and launcher verification. Both Macs also add `android-cli` at
`latest`, which the [Android SDK guide](./installation/android-sdk.md) uses to
manage the SDK. The `.tmpl` suffix is what keeps mise from loading
the deployment source while the owner edits inside `config/`: a copy named
`config.toml` there was discovered through mise's `mise/config.toml` pattern
(mise 2026.12.6). [mise tools](./installation/mise.md) covers installing from it.
Permissions are encoded using chezmoi's attributes and the destination machine's umask. See
[applying configuration](./installation/install-command.md).

### GitHub credential helper on Windows

On `axpc`, the managed `~/.gitconfig` sets Git's credential helper for
`https://github.com` and `https://gist.github.com` to the mise-managed `gh`.
Identity, signing and the helpers for other hosts stay in
`~/.gitconfig.local`. macOS renders set no credential helper. The helper is
managed because a local entry naming one `gh` version broke Git against GitHub
on `axpc` on 2026-12-23, after mise had removed that version, and
`chezmoi diff` cannot show a stale entry in an owner-managed file. The entries
are built this way:

- The path goes through `AppData/Local/mise/installs/gh/latest`, which mise
  keeps pointing at an installed `gh`, so it survives an upgrade. On `axpc` it
  was a directory junction on 2026-12-23 (mise 2026.12.6). `!gh auth git-credential` was
  rejected: it depends on `PATH` and on the mise shim, which resolves
  per-directory configuration.
- The path starts at chezmoi's `homeDir`, not `destDir`, because a scratch
  destination holds no `gh`.
- They come after the include of `~/.gitconfig.local`, so a stale local entry,
  existing or written later, does not win.
- An empty `helper` comes first and resets the helper list, so neither the
  system's Git Credential Manager nor an earlier local entry answers for these
  two hosts.

The owner therefore cannot override the helper for these two hosts in
`~/.gitconfig.local`. [Windows setup](./setting-up-a-machine.md#windows) covers
signing in and why not to run `gh auth setup-git`.

## Codex preferences and local state

`config/dot_codex/modify_private_config.toml` modifies `~/.codex/config.toml`.
The modifier uses `includeTemplate` to pass the existing TOML and machine data to shared
helper `.chezmoitemplates/codex-config`, where named machine blocks are defined and
called in the same parse context. Only repository templates supply executable
template text. `private_` makes the file `0600` on macOS; Windows requires a
[native ACL check](./installation/install-command.md#verify-immediately-after-apply).
The machine agreement `~/.codex/AGENTS.md` is also managed, as the deployment
inventory records. Other Codex files remain unmanaged, including logs and
session state.

The modifier manages these common preferences:

| Group | Managed values |
| --- | --- |
| Model and memory | `gpt-6.3-astra`, medium reasoning and memories enabled. |
| Context | `model_context_window = 272000` and `model_auto_compact_token_limit = 244800` on all three machines. |
| Permissions | `on-request`, `auto_review` and `workspace-write`; only `axpc` selects the elevated Windows sandbox. |
| Long terminal waits | `background_terminal_max_timeout = 2100000` (35 minutes), only on Macs, so that one terminal poll can collect an `agent-device open` that [waits for a mobile device](../config/dot_agents/docs/mobile-devices.md#waiting-for-a-device). It raises the longest wait that any single empty terminal poll can request from 5 to 35 minutes. |
| agent-device address | `shell_environment_policy.set.AGENT_DEVICE_DAEMON_BASE_URL = "http://127.0.0.1:4701/v1/agent-device"`, only on Macs, which sends agent-device to [Simlock](./installation/simlock.md). Other keys of the table and of `set` stay local. Claude Code gets the same value from `env` in `~/.claude/settings.json`. It is not set in the zsh files, so the owner's terminal keeps driving local devices. |
| Status line | `model-with-reasoning`, `current-dir`, `thread-name`, `weekly-limit`, in that order. |
| Terminal title | `activity`, `thread-name`, `project-name`, `thread-id`, in that order ([why](./codex-tui.md#terminal-title)). |
| Terminal UI | Codex uses its own default TUI, fullscreen ([why](./codex-tui.md)). |
| Desktop | GitHub light and dark themes, `STEPS_COMMANDS`, `cmdAlways`, code font size 14, context usage and suggestions. |
| Desktop worktrees | `worktree-auto-cleanup-enabled` is false, so Codex Desktop's automatic worktree cleanup is off; its archive clean-up is separate ([why](./contributing/ai-agents/child-sessions.md#worktree-location-decision-of-2026-12-22)). |
| Power management | `preventSleepWhileRunning` and `keepRemoteControlAwakeWhilePluggedIn` are true. |
| Mac appearance | `codex-system` dock icon and menu bar item disabled, only on Macs. |
| Session tools | `mcp_servers.rex-sessions`, replaced as a whole table: `node` from mise's install running `~/.agents/bin/rex-sessions.mjs`, the forwarded variables `REX_SERVER`, `CODEX_HOME` and `SSH_AUTH_SOCK`, a 90-minute tool limit and no approval for the five tools other than `start_session` ([why](./contributing/ai-agents/child-sessions.md#session-tool-decisions-of-2026-12-28)). |
| Telemetry | Only on `axmb` and `axpc`: the `[otel]` log exporter to the local Alloy, four log options off and a 256-byte tool result limit, as [agent usage telemetry](./agent-usage-telemetry.md) uses them. Other `[otel]` keys stay local, and `pbmb`'s table is untouched. |

The owner chose 272,000 tokens to keep long Codex sessions within a shorter
context. The compaction threshold leaves 10% of that window for growth.
The modifier sets both preferences at the top level, so they apply across
model switches. It preserves the local `model_auto_compact_token_limit_scope`
setting, which controls what counts toward the threshold.

Prior work-Mac font overrides and Windows theme and link overrides are removed.
The enabled plugins come from these sources:

| Source | Enabled plugins |
| --- | --- |
| `openai-curated` | GitHub. |
| `openai-bundled` | Browser, Computer Use, Unified Computer Use, Codex App Tools, Sites, Plan and Visualize. |
| `openai-primary-runtime` | Documents, PDF, Presentations, Spreadsheets and Template Creator. |

Other plugin options stay local; applying preferences installs no plugin.
Ordinary TOML tables appear in this section order:

1. Global settings.
2. Core settings.
3. Plugins and integrations.
4. Desktop settings.
5. Hooks.
6. Projects.

Exactly one blank line separates sections, and empty sections are omitted.
The modifier preserves these local records:

- Unrelated settings and application state, including onboarding markers.
- Notifications and marketplaces.
- MCP servers other than `rex-sessions`, and their environment.
- Connector approvals and hook state.
- Local skill choices.

The modifier neither copies local records between machines nor restores records
deleted locally. An empty destination receives the managed preferences and
five `rex-sessions` tool approvals, with no local trust or local approvals.
Malformed TOML or a `default_permissions` selection stops replacement.
The named permission selection takes precedence over the sandbox preference and
must be resolved explicitly before retrying.

Project filtering retains existing trusted entries only at these locations,
relative to the destination home:

| Machine | Eligible existing trust |
| --- | --- |
| `axmb` | `.local/share/chezmoi` and `Repositories/{polyproxy,btnopen.com,juicio,crewshed,claude-loop-template,secret-skills,skills,dotfiles}` |
| `pbmb` | `.local/share/chezmoi` |
| `axpc` | `.local/share/chezmoi` and `repository/crewshed` |

Missing entries stay absent. Every explicit untrusted entry survives, including
unlisted children of a trusted repository. Output keys use native absolute
paths, with ASCII case variations matched on Windows; literal `~` keys do not
match Codex CLI 0.177.4's absolute project lookup. A later preview shows which newly trusted locations an apply would remove
outside the eligible list. A person applying by hand inspects that preview before each apply. An agent applying a
merged change sees only the
[masked comparison](./installation/install-command.md#compare-codex-configuration-without-showing-values), which counts
project entries without naming them. A preview alone removes nothing.
A static copy would overwrite integration updates and restore revoked approvals;
a separate private source would require manual synchronization after client edits.
See [editing Codex configuration](./installation/install-command.md#edit-codex-configuration).

## Add a machine

Add its name and OS to `config/.chezmoidata/machines.json`. Both init
selection and apply validation use this registry. Define its identity and
agreement data, and use the skills CLI on that machine to generate its global
lockfile. Record the CLI output without editing its JSON. Define any changed
platform targets in `.chezmoiignore` and document the deployed paths here.
Decide whether it sends [agent usage telemetry](./agent-usage-telemetry.md):
`.chezmoiignore`, the Claude settings template, the Codex helper and the
Brewfile name the machines that do, and the issue job and the Alloy rules name
the machines whose sessions count toward a task.

Several pages and templates spell the machine names out instead of reading the
registry, so a new machine is not complete until each one lists it. Update the
following, then run `grep -rIn axmb . --exclude-dir=.git --exclude-dir=.agents --exclude-dir=skills --exclude-dir=config`
from the checkout and read every hit, since the list can drift:

- the [affected-machines table](./contributing/change-delivery.md#decide-the-affected-machines) and [apply and handoff steps](./contributing/post-merge-application.md);
- the "Machines affected" and "Post-merge apply" sections of
  [the pull request template](../.github/pull_request_template.md);
- the machine names in [REVIEW.md](../REVIEW.md) and [Configuration safeguards](./contributing/configuration-safety.md#machines-and-deployed-configuration);
- the machine and OS pairs in the
  [debugging procedure](./contributing/testing/debugging-configuration.md), which include its pair loop and its table of accepted and rejected pairs;
- the machine rows in [Verification commands](./contributing/testing/verification-commands.md#choose-checks-for-the-changed-surface) and the counts and machine-specific expectations in [Deployment checks](./contributing/testing/deployment-checks.md#deployed-file-list) and [Codex checks](./contributing/testing/codex-checks.md#codex-preferences-and-local-state);
- the [glossary](./glossary.md) entry for a machine.

Render and apply the proposed machine into an isolated home, check that its
paths and identity match the intended machine, and test it on its OS before
claiming native support. Reject unknown names and unsupported combinations
before writing home files. See [verification](./contributing/testing/verification-commands.md).
