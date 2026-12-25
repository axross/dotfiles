---
type: Specification
title: Applying configuration
description: How chezmoi chooses this repository's source root and machine data, previews changes and applies configuration.
---

# Applying configuration

Chezmoi stores its checkout in `~/.local/share/chezmoi` by default on both
macOS and Windows. The root [`.chezmoiroot`](../../.chezmoiroot) contains
`config`, so only that subdirectory forms the deployed source state.
README, documentation and repository-local agent skills stay in the checkout.

## Initialize and select the machine

`chezmoi init https://github.com/axross/dotfiles.git` clones into the source
directory when it has no Git repository, then evaluates
[`config/.chezmoi.toml.tmpl`](../../config/.chezmoi.toml.tmpl).
The init template explicitly loads the registry from
`config/.chezmoidata/machines.json` with `include` and `fromJson`, because init
runs before ordinary source-state data is available. It asks for a machine
from the current OS's choices and writes `[data].machine` to local configuration.
During normal evaluation, that registry is available as `.machines`.
Reinitialization reuses the selected machine value. `chezmoi init --prompt` asks again.

The selected machine and OS must agree. An unknown machine or unsupported OS
stops template evaluation before deployment. [Machines and source layout](../profiles.md)
lists the supported combinations.

`chezmoi cd` opens a child shell in the source checkout. `exit` returns to the
calling shell. If a Git checkout already exists there, inspect its origin and
revision before initialization, because passing a URL does not replace it.

## Inspect and apply

These steps are for a person applying by hand. An agent applies only a merged
change, under [post-merge application](../contributing/post-merge-application.md#apply-a-merged-change-to-each-machine).

[Start the private Codex procedure through the backup step](#privately-preview-codex-configuration) before any real
preview. After initialization, run `chezmoi managed` and compare its paths with
the deployment inventory. Follow [Snapshot and preview](#snapshot-and-preview).
On a Mac, when the preview adds Simlock's files, do
[the checks before their first apply](./simlock.md#before-the-first-apply-on-a-mac).
On `axmb`, before the first apply that places the `pm` command, do
[its path checks](#check-the-pm-command-paths-on-axmb).

Except on first setup, next run the comparison in [Switch a machine's global
skills](../contributing/ai-agents/install-skills.md#switch-a-machines-global-skills),
even if there is nothing to pull. When it finds a skill to install or remove, a
single apply is not enough: the steps of the switch take the place of `chezmoi
apply` below.

Then follow [Compare immediately before apply](#compare-immediately-before-apply).
In a switch, do so immediately before the apply in its step 3.

Run `chezmoi apply` once in the private terminal, then follow
[Verify before resuming writers](#verify-before-resuming-writers).
For an update from GitHub, use the [README sequence](../../README.md#apply-dotfiles-to-a-machine)
instead; its pre-pull check never applies configuration.

`managed` lists target paths. Confirm that only the [machine's deployment
list](../profiles.md#deployed-files) appears, especially when adopting a source
directory that already exists. `diff` includes content, type and POSIX mode
changes. `apply` writes configuration and may ask about an existing target
that changed locally. Resolve that difference before overwriting it.
`verify` exits successfully when managed destinations match the target state.
A second `diff` is empty after successful application.

The deployed Claude `.sh` files run when Claude invokes them. Chezmoi's
`.chezmoiscripts/` directory holds entries with `run_` that are executed by chezmoi during apply. This repository uses explicit commands for
Homebrew, WinGet, mise tool installation and skill installation. See [setup](../setting-up-a-machine.md)
for their order and prerequisites.

## Check the pm command paths on axmb

Chezmoi owns one global command, `pm`, on `axmb`: two files under
`~/.agents/skills/pm` and the relative link `~/.claude/skills/pm`. The other
entries beside them belong to the skills CLI. Run this check before the first
apply that places `pm` there, because an apply would replace, or silently adopt,
a file or link that something else put at those paths. A file whose content
already matches shows in no diff.

The check also stops on anything that would compete with the command or change
a directory the CLI fills:

- another `pm` in the Claude Code personal commands, or in the personal skills
  or Codex prompts;
- a `pm` entry in a global CLI lockfile;
- a `CLAUDE_CONFIG_DIR` that points away from `~/.claude`;
- `~/.agents/skills` or `~/.claude/skills` as a link, a non-directory or a mode
  other than `755`, or a umask other than `022`. Chezmoi manages both
  directories from this command's first apply and would reset their mode.

Run it in the environment that launches Claude Code and Codex, in Bash or Zsh
with `jq`:

```sh
(
  found=0
  stop() { found=1; printf 'stop: %s\n' "$*"; }

  for target in "$HOME/.agents/skills/pm" "$HOME/.claude/skills/pm"; do
    if [ -e "$target" ] || [ -L "$target" ]; then stop "$target exists"; fi
  done

  for codex in "$HOME/.codex" ${CODEX_HOME:+"$CODEX_HOME"}; do
    for target in "$codex/skills/pm" "$codex/prompts/pm.md"; do
      if [ -e "$target" ] || [ -L "$target" ]; then stop "$target exists"; fi
    done
  done

  if [ -d "$HOME/.claude/commands" ]; then
    hits=$(find -L "$HOME/.claude/commands" -name pm.md) || stop "cannot search $HOME/.claude/commands"
    [ -z "$hits" ] || stop "a personal Claude Code command is named pm: $hits"
  fi

  for dir in "$HOME/.agents/skills" "$HOME/.claude/skills" "$HOME/.codex/skills" \
    ${CODEX_HOME:+"$CODEX_HOME/skills"}; do
    if [ -d "$dir" ]; then
      hits=$(find -L "$dir" -name SKILL.md \( -path '*/pm/SKILL.md' -print -o \
        -exec grep -qE "^name:[[:space:]]*[\"']?pm[\"']?[[:space:]]*(#.*)?\$" {} \; -print \)) &&
        find -L "$dir" -name SKILL.md -exec cat {} + >/dev/null ||
        stop "cannot search $dir"
      [ -z "$hits" ] || stop "a skill named pm: $hits"
    fi
  done

  for lock in "$HOME/.agents/.skill-lock.json" \
    ${XDG_STATE_HOME:+"$XDG_STATE_HOME/skills/.skill-lock.json"}; do
    if [ -e "$lock" ] || [ -L "$lock" ]; then
      jq -e '.skills | has("pm") | not' "$lock" >/dev/null ||
        stop "$lock records pm or cannot be read"
    fi
  done

  if [ -n "${CLAUDE_CONFIG_DIR:-}" ] && [ "$CLAUDE_CONFIG_DIR" != "$HOME/.claude" ]; then
    stop "CLAUDE_CONFIG_DIR is $CLAUDE_CONFIG_DIR"
  fi

  case $(umask) in 022 | 0022) ;; *) stop "umask is $(umask)" ;; esac
  for dir in "$HOME/.agents/skills" "$HOME/.claude/skills"; do
    if [ -L "$dir" ] || { [ -e "$dir" ] &&
      { [ ! -d "$dir" ] || [ "$(/usr/bin/stat -f '%Lp' "$dir")" != 755 ]; }; }; then
      stop "$dir is not a plain directory of mode 755"
    fi
  done

  if [ "$found" = 0 ]; then echo clear; fi
)
```

Go on only when it prints `clear` and nothing else. Any other line, including an
error, stops the rollout on this machine. Do not move, delete or re-mode anything
to make the check pass. The owner decides what the existing content is and
reconciles it, and then the check runs again. Once chezmoi has placed `pm`, the
files and link at its two paths are its own.

## Edit configuration

Use `chezmoi cd` to edit the source, then inspect and apply the diff. Files in
home are generated outputs, so an application or `git config --global` can
change a destination without updating the source. `chezmoi status` and `diff`
show those changes.

For a static file, `chezmoi re-add <target>` can adopt its current contents.
For a template, edit the corresponding common or machine-specific source
using `chezmoi edit <target>` or its file inside the checkout.
On Windows, edit `~/.gitconfig.local` and `~/.ssh/config.local` for private
machine settings. `git config --global` writes the managed main file, so use
`git config --file "$HOME/.gitconfig.local"` when setting those local values.
Use `chezmoi edit "$HOME/.config/mise/config.toml"` to edit the source template
for mise, including the `axpc` additions. Its `.tmpl` extension avoids source
discovery by mise. A PowerShell profile change belongs in `config/.powershell/profile.ps1`
in the checkout, because `chezmoi edit` of a profile opens only its one-line
include template. `re-add` preserves template sources rather than replacing
them with home-side output, so it skips both profiles. See [chezmoi edit](https://www.chezmoi.io/reference/commands/edit/)
and [re-add](https://www.chezmoi.io/reference/commands/re-add/).

[Install and manage skills](../contributing/ai-agents/install-skills.md#record-a-global-lockfile)
owns adoption of the generated global lockfile. Capture its CLI changes before
a later apply. Ordinary directories preserve unmanaged children.

## Edit Codex configuration

Edit common preferences or the selected machine block in
`config/.chezmoitemplates/codex-config`; the entry source
`config/dot_codex/modify_private_config.toml` delegates through `includeTemplate`.
Do not `chezmoi add` or `re-add` the live Codex TOML: it contains private state.
Local integrations and approvals remain in the destination and are preserved by
the modifier. Remove a local approval in Codex or the local file; a later apply
does not seed it again. Public preference edits belong in the shared source.
When the template sets or removes another key, add it to both copies of the
[public list](#compare-codex-configuration-without-showing-values).

Before a real preview, follow the procedure below. For development, use only
[synthetic scratch inputs](../contributing/testing/codex-checks.md#codex-preferences-and-local-state).

## Privately preview Codex configuration

Use these phases within the calling setup or update procedure. The preparation
and preview phases never apply configuration. The caller runs its one apply
only after the immediate comparison, then verifies before resuming writers.

The phases serve a person applying by hand, including when an agent's run hands
over the private preview. An agent applying a merged change doesn't run them: it
follows the
[two Codex cases](../contributing/post-merge-application.md#apply-when-the-merge-leaves-the-codex-config-unchanged),
which read only exit statuses and the
[masked comparison](#compare-codex-configuration-without-showing-values), and
need writers stopped only when the run writes this file.

**Every apply enables memory generation and use on all three machines.**
The modifier sets `features.memories = true` and removes both
`memories.generate_memories` and `memories.use_memories`, even when either
is explicitly `false`. Codex defaults both to `true`. If you need either
disabled, stop before applying and change the shared policy first.

The operator needs a private local terminal and editor. Keep these outside the
inspection environment:

- Agent tools and transcripts.
- Session recording and captured logs.
- Screen sharing and diagnostics sent to others.

An agent's tools would record raw output, so an agent hands this inspection to
the local operator. Keep the following material private, including errors:

- Raw TOML and full previews.
- Verbose command output.
- Credentials and connector IDs.
- Individual tool approvals and hook hashes.
- Local runtime paths.

Mask private values before capturing evidence; report only the result. A person
applying by hand needs exclusive access, because these phases provide no atomic
file lock. Stop without applying if private, complete inspection or exclusive
access is unavailable. Existing stops in
[post-merge application](../contributing/post-merge-application.md#hand-off-the-other-machines)
still apply. Do not force an overwrite in a real home.

### Pause writers and back up

Complete only this phase before the caller's first preview:

1. Pause every other writer to `~/.codex/config.toml`. Include Codex desktop,
   CLI and remote sessions, sync processes and editors. Keep writers paused
   through any pull and until verification finishes. If pausing interrupts the
   agent driving the run, hand the remaining steps to the operator and resume
   the agent after verification.
2. Save an independent backup before first migration in an owner-only local
   directory outside the checkout and captured logs. On macOS use a `0700`
   directory and `0600` backup. On Windows inspect the directory with `Get-Acl`
   and restrict unexpected readers before copying. Record destination presence;
   if present, copy its bytes and preserve its permissions or ACL privately.
   Do not overwrite the recovery backup on a retry.

Do not apply at this phase. For an update, proceed to the caller's pre-pull
drift check. Stop on unexplained drift; never apply to make that check pass.

### Snapshot and preview

Run this phase for each preview. For an update, run it before the pre-pull
drift check and repeat it after the pull, while writers remain paused:

1. Save a separate snapshot with the backup's private protection. Record
   whether the destination is present or absent. On Windows save its current
   ACL privately for the before/after comparison; for an absent file record the
   private user directory's expected readers. Read the existing file locally
   in full if it exists. If TOML is invalid, stop and repair it privately. If
   `default_permissions` is selected, stop and report the conflict privately;
   explicitly resolve the selection before retrying because it overrides the
   requested sandbox. Do not silently discard the selection.
2. Inspect the entire `chezmoi diff` locally. Include all Codex removals and
   retained integration values. Inspect a dry-run privately if needed. Keep
   stdout and stderr outside agent tools. Check trust filtering against the
   [eligible locations](../profiles.md#codex-preferences-and-local-state),
   including trust granted since the last apply. Stop if inspection is
   incomplete, unsafe or unexplained.

A successful preview writes nothing. Before a pull, return to the caller's
clean-home and checkout checks; keep writers paused over the pull. After a
pull or a source correction, take a new snapshot and repeat this phase. Proceed
to comparison only when the caller's checks permit apply.

### Compare immediately before apply

Compare destination presence and bytes with the latest reviewed snapshot:

- If the snapshot was absent, confirm the destination is still absent.
- If the snapshot was present, confirm the destination still exists and compare
  its bytes with `cmp -s` on macOS or compare `Get-FileHash -Algorithm SHA256`
  values locally in PowerShell.
- If comparison or reading fails, stop without applying.

On changed presence or content, investigate the writer and repeat
[Snapshot and preview](#snapshot-and-preview). With unchanged input, return
to the caller's apply command and execute it exactly once, with writers paused.
Do not restart the calling procedure or run another apply from this section.
In a [switch of the global
skills](../contributing/ai-agents/install-skills.md#switch-a-machines-global-skills),
that command is the apply of step 3, and step 5's apply of the lockfile alone
belongs to the switch.

### Verify before resuming writers

After the caller's single apply, or its switch, keep writers paused and run these checks in
the same private local terminal, one command at a time:

1. Run `chezmoi verify`, then `chezmoi diff`, keeping errors local. Expect
   verification to succeed and the final diff to be empty.
2. Check native access. On macOS `stat -f '%Lp' "$HOME/.codex/config.toml"`
   must print `600`. On Windows compare `Get-Acl "$HOME/.codex/config.toml"`
   before and after apply, inspecting owner, inheritance and effective readers.
   For a new file compare with the private user directory's expected readers.
   Keep the machine pending if readers broadened, access is unexpected or the
   ACL cannot be verified; Git Bash POSIX bits are insufficient.
3. Resume writers only after successful verification. Retain the recovery
   backup until migration is accepted. Remove preview snapshots and private
   output files locally. Record only sanitized results with the machine and
   final diff outcome.

If a check fails, leave writers paused while investigating. Do not repeatedly
overwrite local edits. For recovery, compare the original backup with the
current file privately and preserve newer local changes before restoring
intended values. Correct source or destination as appropriate, then repeat
[Snapshot and preview](#snapshot-and-preview). Restoring a backup can restore
revoked approvals: inspect them explicitly and never restore blindly or copy
the backup into public source.

## Compare Codex configuration without showing values

An agent applying a merged change compares the current
`~/.codex/config.toml` with what chezmoi would write, using the commands below,
under [post-merge application](../contributing/post-merge-application.md#apply-a-merged-change-to-each-machine).
The comparison first requires that both versions evaluate, with their output
discarded. It then prints two things:

- each differing setting whose exact key path is on the public list, one per
  line;
- `other changes: N`, the number of every other differing key path, including
  project entries. An array counts as one value.

It prints no value, and no key name, connector ID or path outside the list. A
result with no name and `other changes: 0` means that only the layout,
comments or the file's mode differ.

`cannot be evaluated: stop` means that one version failed: invalid TOML, a
`default_permissions` selection or another error. `comparison failed: stop`, or
a `comparison rc=` other than 0, is a stop too, never "unchanged".

The list holds the keys that the shared public template,
[`codex-config`](../../config/.chezmoitemplates/codex-config), sets or removes. A
change that makes the template set or remove another key adds it here. Use the
full list when the merge leaves the Codex config unchanged. When the merge
changes it, use the full list for the drift check before the update. After the
update, narrow the list to the keys that the confirmed commits change, so
that every other difference is counted.

Run the whole block in one shell call. In Bash or Zsh, with `jq`:

```sh
codex="$HOME/.codex/config.toml"
public='
model model_reasoning_effort approval_policy approvals_reviewer sandbox_mode
personality service_tier windows.sandbox background_terminal_max_timeout
shell_environment_policy.set.AGENT_DEVICE_DAEMON_BASE_URL
features.memories features.memory_tool features.js_repl features.js_repl_tools_only features.personality
memories.generate_memories memories.use_memories
tui.theme tui.status_line_use_colors tui.status_line
otel.exporter otel.exporter.otlp-http.endpoint otel.exporter.otlp-http.protocol
otel.log_user_prompt otel.log_agent_responses otel.log_guardian_assessments
otel.log_sse_deltas otel.tool_result.max_bytes
plugins.github@openai-curated.enabled
plugins.browser@openai-bundled.enabled plugins.computer-use@openai-bundled.enabled
plugins.unified-computer-use@openai-bundled.enabled plugins.codex-app-tools@openai-bundled.enabled
plugins.sites@openai-bundled.enabled plugins.plan@openai-bundled.enabled
plugins.visualize@openai-bundled.enabled
plugins.documents@openai-primary-runtime.enabled plugins.pdf@openai-primary-runtime.enabled
plugins.presentations@openai-primary-runtime.enabled plugins.spreadsheets@openai-primary-runtime.enabled
plugins.template-creator@openai-primary-runtime.enabled
desktop.code-review-github-link-target desktop.dock-icon-preference desktop.mac-menu-bar-enabled
desktop.conversationDetailMode desktop.ambient-suggestions-enabled
desktop.keepRemoteControlAwakeWhilePluggedIn desktop.preventSleepWhileRunning
desktop.composerEnterBehavior desktop.show-context-window-usage
desktop.worktree-auto-cleanup-enabled
desktop.appearanceLightCodeThemeId desktop.appearanceDarkCodeThemeId desktop.codeFontSize
desktop.appearanceLightChromeTheme.accent desktop.appearanceLightChromeTheme.contrast
desktop.appearanceLightChromeTheme.ink desktop.appearanceLightChromeTheme.opaqueWindows
desktop.appearanceLightChromeTheme.surface
desktop.appearanceLightChromeTheme.semanticColors.diffAdded
desktop.appearanceLightChromeTheme.semanticColors.diffRemoved
desktop.appearanceLightChromeTheme.semanticColors.skill
desktop.appearanceDarkChromeTheme.accent desktop.appearanceDarkChromeTheme.contrast
desktop.appearanceDarkChromeTheme.ink desktop.appearanceDarkChromeTheme.opaqueWindows
desktop.appearanceDarkChromeTheme.surface
desktop.appearanceDarkChromeTheme.semanticColors.diffAdded
desktop.appearanceDarkChromeTheme.semanticColors.diffRemoved
desktop.appearanceDarkChromeTheme.semanticColors.skill
'
current_json() {
  chezmoi execute-template '{{ $p := joinPath .chezmoi.destDir `.codex/config.toml` }}{{ if stat $p }}{{ include $p | fromToml | toJson }}{{ else }}{}{{ end }}' </dev/null 2>/dev/null
}
target_json() (
  set -o pipefail
  chezmoi cat "$codex" </dev/null 2>/dev/null |
    chezmoi execute-template --with-stdin '{{ .chezmoi.stdin | fromToml | toJson }}' 2>/dev/null
)
if current_json >/dev/null && target_json >/dev/null; then
  jq -rn --arg public "$public" --slurpfile old <(current_json) --slurpfile new <(target_json) '
    def leaves($path):
      if type == "object" and length > 0
      then to_entries[] | .key as $key | .value | leaves($path + [$key])
      else {($path | tojson): .} end;
    def flat: [to_entries[] | .key as $key | .value | leaves([$key])] | add // {};
    if ($old | length) != 1 or ($new | length) != 1 then error("input") else . end
    | ($old[0] | flat) as $a
    | ($new[0] | flat) as $b
    | [$public | splits("[[:space:]]+") | select(length > 0) | split(".") | tojson] as $names
    | [($a + $b) | keys[] | . as $k
        | select(($a | has($k)) != ($b | has($k)) or $a[$k] != $b[$k])] as $changed
    | ($changed[] | select(IN($names[])) | fromjson | join(".")),
      "other changes: \([$changed[] | select(IN($names[]) | not)] | length)"
  ' 2>/dev/null
  echo "comparison rc=$?"
else
  echo 'cannot be evaluated: stop'
fi
```

On `axpc`, in PowerShell 7.5 or later, with the same list:

```powershell
& {
    $ErrorActionPreference = 'Stop'
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
    $OutputEncoding = [Console]::OutputEncoding
    $codex = Join-Path $HOME '.codex/config.toml'
    $public = -split @'
model model_reasoning_effort approval_policy approvals_reviewer sandbox_mode
personality service_tier windows.sandbox background_terminal_max_timeout
shell_environment_policy.set.AGENT_DEVICE_DAEMON_BASE_URL
features.memories features.memory_tool features.js_repl features.js_repl_tools_only features.personality
memories.generate_memories memories.use_memories
tui.theme tui.status_line_use_colors tui.status_line
otel.exporter otel.exporter.otlp-http.endpoint otel.exporter.otlp-http.protocol
otel.log_user_prompt otel.log_agent_responses otel.log_guardian_assessments
otel.log_sse_deltas otel.tool_result.max_bytes
plugins.github@openai-curated.enabled
plugins.browser@openai-bundled.enabled plugins.computer-use@openai-bundled.enabled
plugins.unified-computer-use@openai-bundled.enabled plugins.codex-app-tools@openai-bundled.enabled
plugins.sites@openai-bundled.enabled plugins.plan@openai-bundled.enabled
plugins.visualize@openai-bundled.enabled
plugins.documents@openai-primary-runtime.enabled plugins.pdf@openai-primary-runtime.enabled
plugins.presentations@openai-primary-runtime.enabled plugins.spreadsheets@openai-primary-runtime.enabled
plugins.template-creator@openai-primary-runtime.enabled
desktop.code-review-github-link-target desktop.dock-icon-preference desktop.mac-menu-bar-enabled
desktop.conversationDetailMode desktop.ambient-suggestions-enabled
desktop.keepRemoteControlAwakeWhilePluggedIn desktop.preventSleepWhileRunning
desktop.composerEnterBehavior desktop.show-context-window-usage
desktop.worktree-auto-cleanup-enabled
desktop.appearanceLightCodeThemeId desktop.appearanceDarkCodeThemeId desktop.codeFontSize
desktop.appearanceLightChromeTheme.accent desktop.appearanceLightChromeTheme.contrast
desktop.appearanceLightChromeTheme.ink desktop.appearanceLightChromeTheme.opaqueWindows
desktop.appearanceLightChromeTheme.surface
desktop.appearanceLightChromeTheme.semanticColors.diffAdded
desktop.appearanceLightChromeTheme.semanticColors.diffRemoved
desktop.appearanceLightChromeTheme.semanticColors.skill
desktop.appearanceDarkChromeTheme.accent desktop.appearanceDarkChromeTheme.contrast
desktop.appearanceDarkChromeTheme.ink desktop.appearanceDarkChromeTheme.opaqueWindows
desktop.appearanceDarkChromeTheme.surface
desktop.appearanceDarkChromeTheme.semanticColors.diffAdded
desktop.appearanceDarkChromeTheme.semanticColors.diffRemoved
desktop.appearanceDarkChromeTheme.semanticColors.skill
'@
    function Add-Leaf($Value, [string[]]$Path, $Into) {
        if ($Value -is [Collections.IDictionary] -and $Value.PSBase.Count -gt 0) {
            foreach ($key in $Value.PSBase.Keys) { Add-Leaf $Value[$key] ($Path + $key) $Into }
        } else {
            $Into[(ConvertTo-Json -InputObject $Path -Compress)] = ConvertTo-Json -InputObject $Value -Compress -Depth 100
        }
    }
    function Get-Leaves([string]$Json) {
        $leaves = [Collections.Generic.Dictionary[string, string]]::new([StringComparer]::Ordinal)
        $document = ConvertFrom-Json -InputObject $Json -AsHashtable -DateKind String
        foreach ($key in $document.PSBase.Keys) { Add-Leaf $document[$key] @($key) $leaves }
        , $leaves
    }
    try {
        $current = chezmoi execute-template '{{ $p := joinPath .chezmoi.destDir `.codex/config.toml` }}{{ if stat $p }}{{ include $p | fromToml | toJson }}{{ else }}{}{{ end }}' 2>$null
        if ($LASTEXITCODE -ne 0) { throw 'current' }
        $rendered = chezmoi cat $codex 2>$null
        if ($LASTEXITCODE -ne 0) { throw 'target' }
        $target = ($rendered -join "`n") | chezmoi execute-template --with-stdin '{{ .chezmoi.stdin | fromToml | toJson }}' 2>$null
        if ($LASTEXITCODE -ne 0) { throw 'parse' }
    } catch { 'cannot be evaluated: stop'; return }
    try {
        $old = Get-Leaves ($current -join "`n")
        $new = Get-Leaves ($target -join "`n")
        $names = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
        foreach ($name in $public) { $null = $names.Add((ConvertTo-Json -InputObject ([string[]]$name.Split('.')) -Compress)) }
        $paths = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
        foreach ($path in $old.Keys) { $null = $paths.Add($path) }
        foreach ($path in $new.Keys) { $null = $paths.Add($path) }
        $other = 0
        foreach ($path in $paths) {
            if ($old.ContainsKey($path) -and $new.ContainsKey($path) -and
                [string]::Equals($old[$path], $new[$path], [StringComparison]::Ordinal)) { continue }
            if ($names.Contains($path)) { (ConvertFrom-Json -InputObject $path) -join '.' } else { $other++ }
        }
        "other changes: $other"
        'comparison done'
    } catch { 'comparison failed: stop' }
}
```

The Bash commands were run on synthetic data with chezmoi 2.75.0 on macOS. The
PowerShell commands were run there with PowerShell 7.6.6 and are unverified
natively on Windows.

## Permissions

Source-name attributes encode common POSIX modes. `executable_` marks the
Claude scripts and `private_` protects the Codex TOML and restricted directories such as
Karabiner's configuration. With umask `022`, a `private_` directory becomes
`0700`, its ordinary JSON child becomes `0644`, and an executable file becomes
`0755`. Chezmoi 2.75.0 was exercised through add, fresh apply, mode drift,
reapply and verify for these modes. Arbitrary numeric modes and Windows DACLs
need separate treatment if a deployed file actually requires them.

On Windows, check the applied SSH configuration's ownership and ACL with
`Get-Acl`, and parse it using the `ssh.exe` the machine uses. A POSIX mode
printed by Git Bash does not establish the native ACL. See the
[chezmoi permission attributes](https://www.chezmoi.io/reference/source-state-attributes/)
and [Windows OpenSSH permissions](https://github.com/PowerShell/Win32-OpenSSH/wiki/Security-protection-of-various-files-in-win32-openssh).
