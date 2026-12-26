---
type: "Procedure"
title: "Debugging a configuration change"
description: "Reproduce a chezmoi configuration problem in an isolated scratch home, inspect template data and rendered output for each machine, and tell rendered evidence from native runtime evidence."
---

# Debugging a configuration change

Use this procedure when a template fails to render, a machine receives the wrong
file, a mode or content differs from what the source implies, or a change must be
shown safe for a machine you are not sitting at. Every step below runs against a
scratch home, so nothing writes to the real home directory. The commands were
run with chezmoi v2.75.0 (`chezmoi --version`) from this checkout. Run them from
the repository root, because they pass `$PWD` as the chezmoi source. [Verification
commands](./verification-commands.md) says which checks a finished change owes;
this page is for finding out why one of them fails.

## Reproduce in a scratch home

A scratch home replaces every location chezmoi would otherwise read or write.
Five options do that, and a sixth fixes the operating system, so a Mac can
render the Windows machine:

| Option | What it isolates |
| --- | --- |
| `--source "$PWD"` | Reads the checkout, not the default source directory. The root `.chezmoiroot` still selects `config/`, so pass the repository root. |
| `--destination "$check_home"` | Writes under the scratch home instead of `~`. |
| `--config "$check_tmp/chezmoi.toml"` | Uses a config holding only `machine`, so the real saved choice cannot leak in. |
| `--persistent-state "$check_tmp/state.db"` | Keeps the record of what chezmoi last wrote out of the real state file. |
| `--cache "$check_tmp/cache"` | Keeps downloaded and cached data out of the real cache. |
| `--override-data '{"chezmoi":{"os":"darwin"}}'` | Fixes `.chezmoi.os`. Use `windows` to render `axpc` on a Mac. |

Set the scratch home up once per machine and operating system pair by running
the first block of [Render a machine in a scratch home](./verification-commands.md#render-a-machine-in-a-scratch-home)
in the shell you debug in, with `machine` and `target_os` set for the case you
are reproducing. Stop after that block; the block that follows it there is the
verification run, and this page replaces it with its own steps. The setup block
defines `machine`, `target_os`, `check_tmp`, `check_home` and the `check_args`
array that every command below uses, and it sets `umask 022`, which the mode
checks below depend on. Variables and arrays do not survive between separate
tool calls or shells, so run the setup block again at the top of each script or
session. Each run creates a new scratch directory; when you are done, [remove
every one it printed](./verification-commands.md#remove-a-scratch-directory), and
never point `--destination` at a directory you care about.

chezmoi prints `warning: config file template has changed, run chezmoi init to
regenerate config file` to standard error with this hand-written config. It is
expected and harmless here. Do not run `chezmoi init` or `apply --init` to
silence it; that would regenerate the scratch config from the init template and
prompt.

Then reproduce in the order that narrows the failure fastest:

1. `chezmoi "${check_args[@]}" managed --include files` lists the target paths for this machine. A template error stops it, and the error names the template, line and column.
2. `chezmoi "${check_args[@]}" apply --dry-run --verbose` prints every diff an apply would make, writes nothing and exercises every template.
3. `chezmoi "${check_args[@]}" apply`, then `verify`, then `diff` confirm that an apply converges: `verify` exits 0 and the second `diff` is empty.

With a fresh scratch home, the first `diff` and the dry run report every file as
new. That is correct and is the baseline, not a finding.

## Recover an interrupted quota check

If a provider stays unavailable after fresh observations, check for a lock
left by an interrupted `agent-quota` process. Local state lives in
`$XDG_STATE_HOME/agent-quota` when set, otherwise in
`~/.local/state/agent-quota` on macOS or `%LOCALAPPDATA%\agent-quota` on
Windows. Keep the JSON files, which can include an active spending block.

Stop new launches and Claude observations first. Confirm that no process
using this state is running and that no other session can start one during
recovery. If either check is uncertain, leave the lock alone. Remove only
the empty, abandoned `.lock` directory with a nonrecursive directory removal.
Resume observations and retry [provider selection](../../../config/dot_agents/docs/child-session-models.md#select-a-provider).
A missing observation still requires a fresh response.

## Debug the Codex modifier

Use synthetic TOML in `$check_home/.codex/config.toml`, never a real Codex
configuration. The `modify_private_config.toml` source reads existing destination
state and delegates with `includeTemplate` to helpers under `.chezmoitemplates/`.
Named machine blocks must be defined and called in the same parse context;
calling external names directly from the standalone modifier parser does not
register them (chezmoi v2.75.0). Check empty and populated destinations.

Follow [Codex preferences and local state](./codex-checks.md#codex-preferences-and-local-state)
for malformed TOML, named permission profiles, local-state preservation,
trust filtering and changed-after-preview cases. Both malformed TOML and
`default_permissions` selection must fail without replacing the destination.
Do not use `--force` to bypass a real conflict. Before inspecting any real
file or error, switch to the [private local procedure](../../installation/install-command.md#privately-preview-codex-configuration);
raw output must not enter agent logs.

## Inspect template data

Templates read `.machine` and `.machines` from data and `.chezmoi.os` and
`.chezmoi.sourceDir` from chezmoi's own values. Print what a template would see:

```bash
chezmoi "${check_args[@]}" data --format json |
  jq '{machine, machines, os: .chezmoi.os, sourceDir: .chezmoi.sourceDir}'
```

For `axmb` on macOS this reports `machine` as `axmb`, the three-entry
`machines` map from [`config/.chezmoidata/machines.json`](../../../config/.chezmoidata/machines.json), `os`
as `darwin` and `sourceDir` ending in `/config`. If `machine` is empty or wrong,
the scratch config is not the one in use. If `os` is not what you expected, the
`--override-data` value is malformed. `chezmoi data --format yaml` prints the
same data as YAML.

`.machines` comes from the static data directory. The init template runs before
that data is loaded, so it reads the same JSON with `include` and `fromJson`
instead. A change to the registry must work through both paths; see [Check
machine selection](#check-machine-selection).

## Render one template

Render a single source file to standard output without writing anything:

```bash
# The deployed result for one target, as chezmoi would write it:
chezmoi "${check_args[@]}" cat "$check_home/.claude/settings.json"

# A source file executed as a template, by path:
chezmoi "${check_args[@]}" execute-template --file config/dot_claude/settings.json.tmpl

# An inline fragment, or one piped on standard input:
chezmoi "${check_args[@]}" execute-template '{{ .machine }} {{ .chezmoi.os }} {{ get .machines .machine }}'
echo '{{ template "check-machine" (dict "machines" .machines "machine" .machine "os" .chezmoi.os) }}ok' |
  chezmoi "${check_args[@]}" execute-template
```

`cat` takes the target path inside the destination, not the source path. Pass
absolute paths under `$check_home`. A relative path is resolved against the
current directory and fails with `not in destination directory`. `cat` renders
the final target contents, including `include`d bytes. `execute-template --file`
runs one source file through the template engine and is the quickest loop while
editing a template, because it does not need the rest of the tree to be valid.
Pipe a JSON result through `jq` and a shell script through `bash -n` before
judging it; see [Check generated formats](#check-generated-formats).

To simulate the init template, which `execute-template` treats specially,
add `--init` and answer its prompt. The template calls `promptChoiceOnce` with
the prompt text `Machine`, and chezmoi keys a simulated answer by that prompt
text, so the flag is `--promptChoice Machine=<name>`:

```bash
: > "$check_tmp/empty.toml"
chezmoi --source "$PWD" --config "$check_tmp/empty.toml" --cache "$check_tmp/cache" \
  --override-data '{"chezmoi":{"os":"darwin"}}' \
  execute-template --init --promptChoice Machine=pbmb --file config/.chezmoi.toml.tmpl
```

This prints the `[data]` block the initialization would save:

```text
[data]
    machine = "pbmb"
```

Pass an empty config such as the one above. `promptChoiceOnce` reuses a machine
already saved in the config in use, so against the real config (or a scratch
config that already has `machine`) the simulated answer is ignored and the
saved value is returned. That is also how to test reuse: put `machine = "pbmb"`
in the config file and the same command returns `pbmb` whatever the flag says.
`--promptString` simulates `promptString` and `promptStringOnce` prompts and
does not satisfy this template, which uses a choice; with it the template sees
the literal prompt text as the machine and fails. Use `--promptBool`,
`--promptInt` or `--promptMultichoice` only if a future init template uses the
matching prompt function.

## Compare source, target and destination

Three names for one file cause most confusion: the *source* path under `config/`
with chezmoi attributes in its name, the *target* path in the destination, and
the file currently at that destination. Convert between them:

```bash
chezmoi "${check_args[@]}" source-path "$check_home/.claude/hooks/session-start.sh"
chezmoi "${check_args[@]}" target-path "$PWD/config/dot_claude/settings.json.tmpl"
```

The first prints `.../config/dot_claude/hooks/executable_session-start.sh`. The
second prints the path under `$check_home`. `source-path` also takes several
targets in one call.

List what chezmoi manages and what it ignores for this machine:

```bash
chezmoi "${check_args[@]}" managed --include files                           # 122 axmb, 105 pbmb, 112 axpc
chezmoi "${check_args[@]}" managed --include files --path-style source-relative
chezmoi "${check_args[@]}" managed --include dirs
chezmoi "${check_args[@]}" managed --tree
chezmoi "${check_args[@]}" ignored
```

`ignored` prints the targets [`config/.chezmoiignore`](../../../config/.chezmoiignore)
excludes. With chezmoi v2.75.0, scratch renders on this Mac (using an OS override
for `axpc`) printed them in this order:

- `axmb`: `.codex/hooks/report-repository.ps1`, `.config/alloy/agent-usage.ps1`, `.config/alloy/report-usage.cmd`, `Documents`, `configuration.winget`.
- `pbmb`: `.claude/mods/agent-usage`, `.codex/hooks`, `.config/alloy`, `Documents`, `configuration.winget`.
- `axpc`: `.agents/docs/mobile-devices.md`, `.claude/monthly-budget.sh`, `.codex/hooks/report-repository.sh`, `.config/alloy/agent-usage-core.mjs`, `.config/alloy/agent-usage-tasks.mjs`, `.config/alloy/agent-usage.sh`, `.config/alloy/local.agent-usage-alloy.plist`, `.config/alloy/local.agent-usage-tasks.plist`, `.config/karabiner`, `.config/simlock`, `.local/bin/agent-quota`, `.simlock`, `.zshenv`, `.zshrc`, `Brewfile`, `Library`, `Repositories`.

A file that is missing from `managed` and absent from `ignored` is either not a source file chezmoi recognizes, or its name has the wrong
attribute; check the name
against [chezmoi's source state attributes](https://www.chezmoi.io/reference/source-state-attributes/).
The `.skill-locks/`, `.powershell/` and `.chezmoitemplates/` directories are not
targets: templates include the first two as bytes (the lockfile and the
PowerShell profile body) and the last holds helpers.

Compare content and metadata between source state and destination:

```bash
chezmoi "${check_args[@]}" diff                              # everything
chezmoi "${check_args[@]}" diff "$check_home/.zshrc"         # one target
chezmoi "${check_args[@]}" diff --exclude dirs,scripts       # drop entry types
chezmoi "${check_args[@]}" diff --include files              # only files
chezmoi "${check_args[@]}" diff --reverse "$check_home/.zshrc"
chezmoi "${check_args[@]}" status
chezmoi "${check_args[@]}" apply --dry-run --verbose
chezmoi "${check_args[@]}" verify "$check_home/.zshrc"; echo $?
```

- In `diff`, lines removed are what is in the destination now and lines added are what an apply would write. `--reverse` flips that.
- `diff` includes file mode changes (`old mode 100644` / `new mode 100755`) and type changes, so a missing `executable_` attribute shows here.
- `status` prints two columns per path: the first letter is the difference between the last state chezmoi wrote and the destination, the second between the destination and the target state. `MM` means the destination was edited after chezmoi wrote it and an apply would overwrite that edit (observed for a local append and for a mode change). An empty `status` after apply means nothing differs.
- `verify` exits 0 when every named target matches, and 1 when any differs. Give it a path to test one file.
- `apply --dry-run --verbose` shows the diff and runs the apply logic, including every template, without writing.

To exercise drift deliberately in a scratch home, edit a destination file or
`chmod` it, then run `status`, `diff` and `verify`. Applying over a changed
target stops with `has changed since chezmoi last wrote it; action?` and, with
no terminal, leaves the file alone. On Windows the result differs: on `axpc`,
chezmoi v2.74.2 waited on the prompt instead on 2026-12-13. Pass `--no-tty` to
an unattended apply there; it made the same apply stop at once with an `EOF`
error (chezmoi v2.74.2, 2026-12-13). `apply --force "$check_home/<path>"`
overwrites it. Use `--force` only in a scratch home; on a real home it skips the
prompt that protects local edits, which is the check the
[apply procedure](../post-merge-application.md#apply-a-merged-change-to-each-machine) relies on.
The one exception is a maintainer's decision that names the file, as
[that procedure](../post-merge-application.md#apply-on-a-confirmed-machine) allows.

### Compare two revisions

Before creating scratch state, MUST complete [Shared verification prerequisites](./verification-commands.md#shared-verification-prerequisites),
including cleanup, failure handling and reporting. Use the comparison setup below;
do not re-enter verification selection or the mixed-template affected-machine
route from this procedure, since this comparison settles that decision.

To learn which machines a change affects, render both revisions for each
machine and compare only successful renders. Export the old revision with
`git archive` rather than switching branches. Run the following example from
the repository root in Bash or Zsh with a terminal available. It pauses after
each managed-list and diff inspection; type `apply` only after reviewing both
outputs against that scratch destination. Missing terminal input or any other
answer stops before apply. Without a terminal, use [Compare without a terminal](#compare-without-a-terminal)
instead; there is no automatic inspection bypass:

```bash
(
  set -o pipefail || exit 1
  umask 022 || exit 1
  base=origin/main    # the revision before the change
  scratch=$(mktemp -d "${TMPDIR:-/tmp}/dotfiles-affected.XXXXXXXX") || exit 1
  printf 'Scratch directory: %s\n' "$scratch" || exit 1
  mkdir "$scratch/old" || exit 1
  if ! git archive "$base" | tar -x -C "$scratch/old"; then
    echo "archive or extraction failed" >&2
    exit 1
  fi
  render() {  # source machine os output-directory
    local source_root="$1" machine="$2" target_os="$3" destination="$4"
    local answer
    local -a render_args
    mkdir -p "$destination" || return 1
    printf '[data]\nmachine = "%s"\n' "$machine" > "$destination.toml" || return 1
    render_args=(--source "$source_root" --destination "$destination"
      --config "$destination.toml" --persistent-state "$destination.db"
      --cache "$scratch/cache"
      --override-data "{\"chezmoi\":{\"os\":\"$target_os\"}}")
    chezmoi "${render_args[@]}" managed --include files || return 1
    chezmoi "${render_args[@]}" diff || return 1
    printf 'Review managed paths and diff for %s; type apply to proceed: ' "$destination" || return 1
    IFS= read -r answer < /dev/tty || return 1
    [ "$answer" = apply ] || return 1
    chezmoi "${render_args[@]}" apply || return 1
    chezmoi "${render_args[@]}" verify || return 1
    chezmoi "${render_args[@]}" diff > "$destination.final-diff" || return 1
    if [ -s "$destination.final-diff" ]; then
      cat "$destination.final-diff" >&2
      return 1
    fi
    printf '%s: render verified\n' "$destination" || return 1
  }
  for pair in axmb:darwin pbmb:darwin axpc:windows; do
    m=${pair%%:*}; o=${pair##*:}
    render "$scratch/old" "$m" "$o" "$scratch/old-$m" || exit 1
    render "$PWD" "$m" "$o" "$scratch/new-$m" || exit 1
    if diff -rq "$scratch/old-$m" "$scratch/new-$m" > "$scratch/$m.diff"; then
      echo "$m: unchanged" || exit 1
    else
      comparison_rc=$?
      if [ "$comparison_rc" -ne 1 ]; then
        echo "$m: comparison failed (rc=$comparison_rc)" >&2
        exit "$comparison_rc"
      fi
      echo "$m: changed" || exit 1
      cat "$scratch/$m.diff" || exit 1
    fi
  done
)
```

Require each inspection, apply, verify and final diff command to succeed; the
post-apply diff must also be empty. A failed render stops before comparison,
and a comparison error is not a changed result: `diff` exit 0 means unchanged,
1 means changed, and any other exit means failure. The subshell keeps `pipefail`
and the umask local to this example; a successful final command cannot mask an
earlier failure.

`diff -r` compares content only: a mode-only change (for example a new
`executable_` prefix) can show as unchanged. Also compare `stat` output or run
`chezmoi diff` against the old scratch home for attribute changes. Preserve
`umask 022` and the source attributes. The pair list must match
[`machines.json`](../../../config/.chezmoidata/machines.json); update it when a
machine is added. Retain scratch output through these dependent checks. After
success, failure or interruption, [remove the printed scratch directory](./verification-commands.md#remove-a-scratch-directory)
by its literal path; it is separate from the standard setup block's directory.

#### Compare without a terminal

Before action, MUST complete [Shared verification prerequisites](./verification-commands.md#shared-verification-prerequisites),
including cleanup, failure handling and reporting. This is a manual staged form
of the comparison above, not a second affected-machine selection. Use the
following steps when `/dev/tty` is unavailable:

1. Start a dedicated persistent Bash or Zsh process from the repository root.
   Keep its variables and arguments through all stages; `pipefail` and
   `umask 022` stay local to this process. Run the setup statements from the
   example individually, through archive extraction, without the enclosing
   parentheses, function definition or loop. Preserve every `|| exit 1` and
   the `pipefail`-guarded archive pipeline. Inspect each status and output;
   stop on any failure and retain the printed scratch path for cleanup.
2. Select one pair from the example and one source, then assign `source_root`,
   `machine`, `target_os` and `destination` explicitly. Use `$scratch/old` and
   `$scratch/old-$machine` for the old source, or `$PWD` and
   `$scratch/new-$machine` for the candidate. Run the function body's directory
   creation and config write separately, replacing function-local `|| return 1`
   with `|| exit 1` so setup failure terminates the dedicated process. Build
   `render_args` exactly as in the example for this source and destination;
   use ordinary assignments, not the function's `local` declarations.
3. Run `chezmoi "${render_args[@]}" managed --include files` and inspect its
   status and paths. Only after success, run `chezmoi "${render_args[@]}" diff`
   and inspect its status and complete output. Keep the same arguments for
   every command. Pause in the host between these calls and the next stage;
   resolve any unexpected paths or diff before continuing. If the host cannot
   expose both results for actual inspection, stop and report unchecked.
4. Issue `chezmoi "${render_args[@]}" apply` as a separate manual call only after
   both inspections succeed. Require exit 0. Run `verify` with the same
   arguments as another call and require exit 0. Capture the final `diff` in
   `$destination.final-diff` as shown, require exit 0, and inspect that the file
   is empty. Stop on any failed or unknown result; do not mark this render
   successful or compare it.
5. Repeat stages 2–4 for the other source of this pair. Only when both renders
   are successful, run the example's `diff -rq` comparison with its captured
   output and explicit 0/1/error handling. Record unchanged for 0, changed for
   1, and stop on any other status. Repeat for the remaining pairs; never run
   all stages as an unattended script or preauthorize apply with a flag.
6. Complete the same attribute and mode comparisons and retention obligations
   as the terminal route. After the last dependent check, or after failure or
   interruption, remove every printed scratch directory by its verified
   literal path under [scratch cleanup](./verification-commands.md#remove-a-scratch-directory).
   Close the dedicated shell after cleanup; its failed stage remains a failure
   even if a later cleanup succeeds.

## Check machine selection

Machine and operating system must agree, and the check must fire before any
destination write. Two code paths enforce it, and a change to either needs both
exercised:

- **Initialization** ([`config/.chezmoi.toml.tmpl`](../../../config/.chezmoi.toml.tmpl)) filters the registry to machines whose OS equals `.chezmoi.os`, fails when none match, prompts for one with `promptChoiceOnce`, then runs the shared `check-machine` template. Because the prompt only offers matching names, a mismatched answer is rejected as an invalid choice before `check-machine` runs.
- **Ordinary evaluation** ([`config/.chezmoiignore`](../../../config/.chezmoiignore)) calls `check-machine` with the saved machine and `.chezmoi.os`. This runs on `managed`, `diff`, `apply` and `verify`, so a wrong saved machine stops all of them.

Exercise the supported pairs and the rejected pairs. With the init simulation
from [Render one template](#render-one-template), and an empty config:

| OS | Machine answer | Result |
| --- | --- | --- |
| `darwin` | `axmb` or `pbmb` | Prints the `[data]` block. |
| `windows` | `axpc` | Prints the `[data]` block. |
| `windows` | `axmb` | Fails with `axmb: invalid choice`. |
| `darwin` | `axpc` | Fails with `axpc: invalid choice`. |
| `darwin` | `nosuch` | Fails with `nosuch: invalid choice`. |
| `linux` | any | Fails with `No machine is configured for operating system linux`. |

Before this ordinary-evaluation example, MUST follow the [verification entry](./verification-commands.md#choose-checks-for-the-changed-surface),
including failure handling and [scratch cleanup](./verification-commands.md#remove-a-scratch-directory).
Use a separate scratch directory for each rejection case; the shared scratch
home stays untouched. Do not paste the whole block. Run only through the config
write first. Before the shown apply, inspect `managed --include files` and
`diff`, replacing only the final `apply` subcommand and keeping exactly the
same source, destination, config, state, cache and OS-override arguments.
Each must reject the invalid pair with the destination still empty. Record
these expected rejections and run the independent apply and `ls` assertion
below; do not chain apply on preview success. Stop before apply on any unexpected
outcome. Exercise `apply --dry-run` independently in another isolated destination
with the same before-apply inspections and empty-destination assertion:

```bash
mm_tmp=$(mktemp -d "${TMPDIR:-/tmp}/dotfiles-mismatch.XXXXXXXX") &&
  printf 'Scratch directory: %s\n' "$mm_tmp"
mkdir -p "$mm_tmp/home"
printf '[data]\nmachine = "axpc"\n' > "$mm_tmp/chezmoi.toml"
chezmoi --source "$PWD" --destination "$mm_tmp/home" --config "$mm_tmp/chezmoi.toml" \
  --persistent-state "$mm_tmp/state.db" --cache "$mm_tmp/cache" \
  --override-data '{"chezmoi":{"os":"darwin"}}' apply
ls -A "$mm_tmp/home"
```

`apply` fails with `Machine "axpc" is not configured for operating system
darwin`, and `ls` prints nothing. An empty destination after the failed command
is the evidence that rejection came before any write. Check each combination of the three
registry entries and the two operating systems after changing the registry or
either template: three supported pairs render, and each of the other three
combinations fails. When you are done, [remove this scratch
directory](./verification-commands.md#remove-a-scratch-directory) too; it is
separate from the setup block's.

Explicit reselection is `chezmoi init --prompt` on a real machine. That
command changes the real config, so test the prompt logic with the simulation
above and do not run reselection to test.

## Check attributes and modes

chezmoi encodes permissions in source names. With `umask 022`, `executable_`
yields `0755`, `private_` makes a directory `0700` and an ordinary file is `0644`. After applying to a scratch home on macOS, read
the modes back:

```bash
stat -f '%Lp %N' "$check_home/.claude/hooks/session-start.sh" \
  "$check_home/.claude/monthly-budget.sh" "$check_home/.config/karabiner" \
  "$check_home/.config/karabiner/karabiner.json" "$check_home/.ssh" \
  "$check_home/.ssh/config" "$check_home/.codex/config.toml"
```

Expected: `755` for the two Claude scripts, `700` for `.config/karabiner` and
`.ssh`, `600` for `.codex/config.toml`, and `644` for the two JSON and config children (BSD `stat` on macOS; use
`stat -c '%a %n'` with GNU coreutils). To see the target state without applying, dump it:

```bash
chezmoi "${check_args[@]}" dump --format json "$check_home/.claude/hooks/session-start.sh" |
  jq -c 'to_entries[] | {key, type: .value.type, perm: .value.perm}'
```

`perm` is decimal: `493` is `0755`. To check that drift is detected and
repaired, `chmod 644` a script in the scratch home, confirm that `diff` shows
`old mode 100644` / `new mode 100755` and `verify` exits 1, then `apply --force`
that one path and confirm `755` again. When moving a source file, check that the
new name keeps its `executable_` and `private_` prefixes by running this
before and after.

## Check generated formats

A template can render without error and still produce a broken file. Run the
generated-file checks that [Verification commands](./verification-commands.md#checks-for-each-surface)
gives for the changed surface against the scratch home: `jq empty` on rendered
JSON, `cmp` of the lockfile ([Deployed lockfile bytes](./deployment-checks.md#deployed-lockfile-bytes))
and of the two agreements, `bash -n` and the monthly
budget fixture ([Claude settings, hooks and budget script](./claude-checks.md#claude-settings-hooks-and-budget-script)),
the mod's validate and tests ([Claude mod](./claude-checks.md#claude-mod)),
a TOML parser for `starship.toml` and `mise config ls --json` for the mise file ([TOML and tool definitions](./tool-checks.md#toml-and-tool-definitions))
and the private-machine text search ([Agreement text](./agreement-checks.md#check-shared-agreement-text)).
When one fails, read it this way:

- `jq empty` exits 0 on valid JSON and prints a parse error with a line and column otherwise.
- A `cmp` difference on the lockfile means the template did not include the machine's lockfile as literal bytes. A difference between the two agreements means the shared template rendered different text for the two hosts.
- `bash -n` parses a script without running it, so it cannot find a missing command. Run the monthly budget fixture to see that the script prints nothing without a credential or a usable answer.
- This repository names no TOML parser for `starship.toml`. macOS ships an older system Python without `tomllib`, so check that yours has it before relying on it. The mise file needs none: `mise config ls --json` parses it.

Do not run a shell script that touches the real home as part of this check. Hook,
budget script and mod behavior that depends on the real environment (a new shell, a
real `PATH`, a Claude session) needs its own isolated shell or harness session.

For navigation or metadata failures under `~/.agents/docs/`, use the
[delivered collection checks](./deployed-guide-checks.md#deployed-guide-collection).
Each clean scratch home is a separate bundle; the checkout `docs/` check cannot
validate a profile-selected index.

## Windows evidence

A macOS or Linux host can render the Windows machine by overriding the
operating system, and doing so shows real evidence about what the templates
produce. It does not show what Windows does with that output.

| Question | Evidence a substituted-OS render gives | What needs a native Windows run |
| --- | --- | --- |
| Which files `axpc` receives | `managed --include files` prints 112 entries, which include both PowerShell profiles and both mods, and `ignored` prints the seven macOS-only targets, the six macOS telemetry files, `.agents/docs/mobile-devices.md` and Simlock's `.config/simlock`, `.simlock` and `Library`. | Nothing further for the list. |
| What a template renders for `axpc` | `cat` of any target, parsed as above. | Whether the tool that reads the file accepts it. |
| Executable and private attributes | The `dump` entries show the intended permission bits. | ACLs. POSIX modes printed by Git Bash do not establish SSH file ownership and ACL requirements; check with `Get-Acl` and parse the config with the installed `ssh.exe -G <host>`. |
| Codex local state and paths | Synthetic trust filtering and native-path-shaped TOML can be inspected. | Codex consumption of native absolute project keys and before/after file ACLs with `Get-Acl`; stop if readers broaden or access is unverified. |
| Hook and mod behavior | `bash -n` on the hook, and the mod's validate and tests on the host. | Git Bash path conversion, `cygpath`, mise command access, and the hook and the mod in a Claude session started from the configured environment. |
| Shell startup | Not covered. | PowerShell 5.1 and 7 profile startup, mise activation and Starship; [Check the PowerShell profiles](./windows-checks.md#check-the-powershell-profiles) runs it. |
| Claude skill links | Not covered. | Junctions or symbolic links in a real Windows checkout; see [Windows setup](../../setting-up-a-machine.md#windows). |

When you report results, label each as rendered on a substituted OS or run
natively, and list the native checks you could not run as unverified. A
passing substituted-OS render is never reported as native Windows support.

Back to [Testing](./index.md).
