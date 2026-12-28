---
type: Procedure
title: mise tools
description: Install and verify the machine's tools from mise's global configuration, retire the old `~/mise.toml`, where an agent may grant mise trust itself and why, and the query-tool exception to the agent's trust and install rules.
---

# mise tools

The machine owner runs mise after applying configuration. The macOS Brewfile
installs mise. On Windows, the [WinGet Configuration file](./winget.md)
installs mise and Starship before these commands.

`config/dot_config/mise/config.toml.tmpl` generates `~/.config/mise/config.toml`
with the common tools, agent-device, Simlock and `android-cli` on both Macs, and
PowerShell and Python only on `axpc`. [Android SDK](./android-sdk.md) covers
`android-cli`, the `android` command that manages the SDK.

The generated file is mise's global configuration, which applies in every
directory. It needs no trust step and has no home-only scope. With mise 2026.12.6
and only this file present, mise used it from inside and outside home without a
warning, and `mise trust --show` reported `No trusted config files found.` The
source keeps its `.tmpl` suffix because a copy named `config.toml` under
`config/dot_config/mise/` was discovered through mise's `mise/config.toml`
pattern (mise 2026.12.6), and mise would then read the source as checkout
configuration.

Inspect the generated file, then install its tools and check what mise
resolved:

```sh
mise -C "$HOME" install
mise -C "$HOME" config ls
mise -C "$HOME" ls --current
```

Check the reported sources and versions. An owner-managed `~/mise.local.toml`
can override the generated definitions, and so can a project's configuration.

Installation makes tools available to mise. Until shell activation, use
`mise -C "$HOME" exec -- <command>` for the global tools. Initial Windows global
skill commands use `npx.cmd` through that route. Project skill commands run
from their checkout without changing mise's working directory to home. See
[restoring skills](../contributing/ai-agents/install-skills.md#restore-global-skills).

Setting `MISE_CONFIG_DIR`, `XDG_CONFIG_HOME` or `MISE_GLOBAL_CONFIG_FILE` to a
different location leaves the deployed file unused. Run
`mise -C <directory outside home> config ls` to see which file mise reads.

## mcat on every machine

Every machine receives this global tool entry:

```toml
[[tools."github:Skardyy/mcat"]]
version = "latest"
```

mise's registry had no `mcat` entry with mise 2026.12.6, so the entry names a
backend. The maintainer decided on 2026-12-22, in
[axross/dotfiles#96](https://github.com/axross/dotfiles/issues/96), to use
`github:`, the form `treemd` uses, rather than `aqua:Skardyy/mcat`, which also
covers all three machines.

On `axmb` on 2026-12-22, with mise 2026.12.6 and scratch `HOME` and mise data,
state and cache directories, a bare install fetched
`mcat-v0.7.0-aarch64-apple-darwin.tar.xz`, and the installed binary printed
`mcat 0.7.0`. Installs on `pbmb` and `axpc` were not checked then.

After the home install above, check that the mise copy runs. The first command
prints a path under mise's install directory, and the second prints a version:

```sh
mise -C "$HOME" which mcat
mise -C "$HOME" exec -- mcat --version
```

No file here declares a Homebrew copy of mcat. Where one is left over, remove it
with `brew uninstall mcat` once the mise copy runs.

## agent-device and Simlock on the Macs

Both `axmb` and `pbmb` receive these global tool entries:

```toml
[[tools."npm:agent-device"]]
version = "latest"
node = "latest"

[[tools."npm:simlock"]]
version = "latest"
node = "latest"
```

Simlock starts from a managed script, as [Simlock on the Macs](./simlock.md)
describes. After `mise upgrade` changes Node, Simlock or agent-device,
[restart and check Simlock](./simlock.md#after-an-update), because a new
agent-device can be incompatible with it. The last tested
pair is Simlock 0.12.0 and agent-device 0.22.11, tried on `axmb` with Maestro
2.14.0 and Xcode 27.3
([axross/dotfiles#165](https://github.com/axross/dotfiles/issues/165)).

The shared `node` declaration remains `latest`. mise's embedded npm installer
binds the CLI executable to an absolute mise-managed Node path at installation;
it leaves PATH and the project's selected Node unchanged. Other npm installers
cannot apply this binding. Do not change a project's Node to make this global
CLI run. See [mise's Node binding](https://mise.jdx.dev/dev-tools/backends/npm.html#node).

After the approved apply and the machine agreement's trust check, use the bare
home install above. Inspect `mise -C "$HOME" ls --current --json`, locate the
installed `npm:agent-device` executable and inspect its actual launcher. Record
the resolved CLI and bound Node versions locally. From a trusted app checkout
that selects a different installed Node, check both `node --version` and the
agent-device launcher's actual interpreter: the former stays project-selected,
the latter stays bound. `agent-device --version` alone does not prove Node
selection. Do not install tools through a shim while doing this check.

The binding is fixed when installed: resolving a newer Node that still matches
`latest` does not rewrite an existing launcher. Recheck after changing mise's
npm installer, reinstalling/updating agent-device, changing the Node request or
when the launcher no longer agrees with its recorded interpreter. An agent
stops for the owner rather than running `mise upgrade` or inventing a reinstall
command. Configuration application performs no package installation.

The operating guide is `~/.agents/docs/mobile-devices.md`, deployed and linked
on both Macs. It owns device selection, the queue for a device, recovery and
cleanup. App repositories still own builds, accounts, test policy and
dev-server ports.

## Check that every declared tool is installed

`mise config ls --json` lists the declared tools, and `mise where <tool>` prints
the install path of an installed tool and exits non-zero for one that is not.
The recipe below combines them for one directory. Use the directory the
following mise commands run in as `<dir>`, and run `mise -C "<dir>" trust --show`
first. The recipe's own exit status is always 0, so read what it prints: it
passes when it prints `rc=0` and no `missing:` or `error:` line. A failed or
empty listing fails it. A pass is not evidence that the directory is trusted,
because a plain tools-only configuration loads untrusted (mise 2026.12.6).

In bash or zsh on macOS, run it in a subshell as written. It was verified under
both on `axmb`. On `axpc` use the PowerShell form below. The shell form does not
work in Git Bash there. On 2026-12-15, with mise 2026.12.6 and GNU bash 5.3.20
from Git for Windows, the mise-installed Windows `python3` (Python 3.13.18)
printed the tool list with CRLF line endings, so every name but the last kept a
trailing carriage return, and the recipe printed `missing:` for 11 of the 13
declared tools, all installed (`github:Epistates/treemd` still resolved with its
carriage return), and `rc=1`. The date is local time.

```sh
( set -o pipefail; rc=0; list=$(mise -C "<dir>" config ls --json | python3 -c 'import json,sys; print("\n".join(sorted({t for c in json.load(sys.stdin) for t in c.get("tools", [])})))') || { echo "error: cannot list declared tools"; rc=1; }; [ -n "$list" ] || { echo "error: no declared tools"; rc=1; }; while IFS= read -r t; do [ -n "$t" ] || continue; mise -C "<dir>" where "$t" >/dev/null 2>&1 || { echo "missing: $t"; rc=1; }; done <<< "$list"; echo "rc=$rc" )
```

In PowerShell 7 and Windows PowerShell 5.1 on `axpc`. This form printed `rc=0`
on 2026-12-15 (local time), with mise 2026.12.6, in PowerShell 7.6.6 and in
Windows PowerShell 5.1.26100.10248:

```powershell
$rc = 0; $json = mise -C "<dir>" config ls --json; if ($LASTEXITCODE -ne 0) { 'error: cannot list declared tools'; $rc = 1 }; $tools = @(@($json | ConvertFrom-Json) | ForEach-Object { $_ } | ForEach-Object { $_.tools } | ForEach-Object { $_ } | Sort-Object -Unique); if ($tools.Count -eq 0) { 'error: no declared tools'; $rc = 1 }; foreach ($t in $tools) { mise -C "<dir>" where $t *> $null; if ($LASTEXITCODE -ne 0) { "missing: $t"; $rc = 1 } }; "rc=$rc"
```

Observed with mise 2026.12.6 on `axmb` on 2026-12-14, under `env -i` with scratch
`HOME` and `MISE_*_DIR` values and fake installs: both shells print `rc=0` when
every declared tool is installed, `missing: <tool>` and `rc=1` for each that is
not, `error:` and `rc=1` for a configuration that needs trust (mise could not
list it) and for a directory with no declared tools, and `rc=0` for an
untrusted plain tools-only configuration.

## Retire the old `~/mise.toml`

An earlier version of this repository generated `~/mise.toml`. With chezmoi
2.75.0, a home file stays in place once chezmoi stops managing it, so the old
file stays after the first apply. Until it is deleted both files declare the
same tools and resolution does not change. After the first apply, check the file
for edits to keep, copy them into the template, and delete it by hand:
`rm ~/mise.toml`, or `Remove-Item "$HOME\mise.toml"` in PowerShell on `axpc`.
Then run the check above and `mise -C "$HOME" ls --current`: every tool that
reported `~/mise.toml` as its source now reports `~/.config/mise/config.toml`.

The repository adds no `config/.chezmoiremove` entry. The maintainer rejected it:
with chezmoi 2.75.0 it would prompt, and abort without a terminal, when the
home file was edited after chezmoi wrote it.

An unmanaged `~/.config/mise/config.toml` that exists before the first apply,
for example one that `mise use -g` created, is overwritten by it. With chezmoi
2.75.0, `chezmoi diff` shows such a file as modified rather than added, so adopt
or discard its contents before applying.

## Edit the global configuration

Edit the template with `chezmoi edit "$HOME/.config/mise/config.toml"`, then
inspect and apply its diff. `mise use -g`, `mise settings set` and similar
commands write into the chezmoi-managed file. With chezmoi 2.75.0, the file then
shows as drift in `chezmoi diff`, `chezmoi apply` asks before replacing it, and
the change is lost if the owner accepts. Make the change in the template
instead. See
[mise config](https://mise.jdx.dev/configuration.html) and
[mise exec](https://mise.jdx.dev/cli/exec.html).

## An owner-managed `~/mise.local.toml`

mise treats `~/mise.local.toml` as a project configuration of the home
directory, not as global configuration. With mise 2026.12.6, a plain
`name = "version"` entry under `[tools]` and a `[tasks]` table load untrusted.
A file with a table-form tool entry (`[[tools.<name>]]` or an inline table),
`[env]`, `[hooks]` or `[settings]` needs trust. When such a file is untrusted:

- A mise command run without a terminal, such as an agent's, a hook's or a
  script's, refuses to load configuration under home.
- In an interactive terminal, the config-loading commands trust a file that
  needs trust on first use and say so (`mise trusted ~ because you ran a mise
  command there`); a plain tools-only file stays untrusted.
- `mise install` and its dry-run forms trust either kind, with or without a
  terminal, even when the install fails.

Read the file before running mise under home. With mise 2026.12.6,
`mise trust <dir>/<file>` trusts the whole directory, not that file alone.

## Agents and tool installation

The machine agreement's Installing Tools section routes agents before a tool
operation to `~/.agents/docs/installing-tools.md`
([`config/dot_agents/docs/installing-tools.md`](../../config/dot_agents/docs/installing-tools.md)). That guide tells an agent where to record
a tool it lacks, how to install it, what to ask first and what never to do
without permission. The agreement source is
[`config/dot_agents/AGENTS.md.tmpl`](../../config/dot_agents/AGENTS.md.tmpl),
which owns the early triggers and disposable-directory core. The deployed
installation guide owns the conditional rules. This page records their reasons.

### Where an agent may grant trust, and why

Trust persists for a directory and its git worktrees. With mise 2026.12.6, trust
recorded for a repository's main checkout also covered the same path in a linked
worktree, including a worktree created later and a config changed or added in
that directory afterwards, while a config in another directory of the worktree
needed its own trust: on 2026-12-14 a scratch worktree of a trusted scratch
repository was listed trusted after its `mise.toml` gained a `[hooks]` entry, and
loaded a new `mise.local.toml` with an `[env]` table, but not a `mise.toml` in a
subdirectory. A directory trusted once can therefore run a changed config
unprompted wherever the path is shared. So the agent asks the human to trust a
directory or to run the install, with three exceptions: the query-tool exception
below, which never asks and never grants trust; the scratch-state experiment,
under [its conditions](#conditions-of-the-scratch-state-experiment); and, since
2026-12-15, a disposable directory.

A **disposable directory** is a directory that exists only for the work at hand:
a linked git worktree of a trusted checkout, a clone of one that the agent made
in a temporary area, or a work directory that the agent created there. The
maintainer decided on 2026-12-15 that the agent may trust such a directory itself
and must undo it afterwards: it removes the trust it granted, removes any clone
or work directory it created, and uninstalls the tool versions that its installs
there newly added and that nothing else uses. The stop to ask had been firing in
exactly these directories, and each lives only as long as its branch or the
task, so a grant bounded by the directory's life, and undone at its end, gives up
less than a grant that persists. Cleanup also applies in a worktree that
inherits its source's trust, where the agent never runs `mise trust`, because the
install there still adds versions to the store that every project shares.

The exception stays narrow:

- A copy of a trusted checkout is trusted whatever its configs contain,
  including configs that the working branch changed or added, when its branch has
  known provenance from the source's own repository. A source is trusted only
  when the trust check with `-C` its root lists the root itself as trusted and
  nothing as untrusted. A trusted ancestor such as home does not count, and
  neither does a checkout in a temporary area.
- A clone qualifies only when its `origin` is the trusted checkout itself or
  has the trusted checkout's own `origin` URL, and not inside a submodule, so a
  clone of an unrelated repository goes to the human.
- In a work directory the agent trusts a directory only when it wrote every
  mise config there itself.
- It never covers third-party content, a read-only role (a reviewer or an
  investigator), a plain file copy of a checkout, the maintainer's own checkouts,
  home, or any directory outside a disposable directory.
- It does not cover the worktree of a started child or independent session.
  The `rex-sessions` server answers `needs_human` about an untrusted directory
  there and opens no session while mise lists it, and a session or a subagent that works in such a
  worktree never applies the exception to a linked worktree. Which worktree is a
  started session's is decided on disk, by a `<worktree>.brief.md` file whose
  `Worktree:` line names it, which the server writes; the `REX_SESSION_BRIEF` and
  `REX_PARENT_BLOCK` variables that the earlier procedure set still count too.
  Recording and cleaning up installs in such a worktree waits for the follow-up
  issue
  axross/dotfiles#52, which also carries the reconciliation of `rex.md` and
  [Child sessions in Rex](../contributing/ai-agents/child-sessions.md) that #35
  assigned to whichever of the two merged second. The maintainer confirmed on
  2026-12-16 that until then an install in a child's worktree stays unrecorded
  and uncleaned, as it was. The plan approved on 2026-12-23 treats an
  independent session's worktree the same way.

**Why the procedure is a separate deployed file.** Every session on every
machine loads the machine agreement, and the full rules for this exception are
long and used by few sessions. The maintainer decided to split them, in the
session of 2026-12-15 and 2026-12-16 that opened the tracking issue: the
agreement carries a core of at most 1,536 bytes that names the events at which
a session must read
[the deployed procedure](../../config/dot_agents/docs/mise-disposable-directories.md.tmpl),
`~/.agents/docs/mise-disposable-directories.md`, and the procedure has no size
budget (maintainer, 2026-12-16). This follows the pattern of
`~/.agents/docs/rex.md`. The read triggers key on what the agent can observe
without the procedure: a linked git worktree of any checkout, or a clone or
directory it made in a temporary area. The procedure then decides whether the
directory is disposable, so the triggers can fire more often than the exception
applies, and a session that never reads the procedure holds no permission and
falls back to the ask rule. Outside the core, the agreement retains path
normalization for every trust-check result, including optional queries, and
names the scratch-state experiment alongside the disposable-directory
exception. The deployed installation guide owns the detailed ask rule; it also
names the experiment so an untrusted scratch-state experiment remains covered.

**Where the exception is inert.** This checkout has no mise config at its root,
and the maintainer decided on 2026-12-15 not to add one in this change. Until one
exists and the maintainer trusts it, this repository's own worktrees fail the
trusted-source test, so the [mise resource](../contributing/mise-resource-release.md)
and [checkpoint](../contributing/ai-agents/run-state-checkpoints.md#write-a-checkpoint) records take effect
only then. On a machine where home's trust check still lists an untrusted
directory, a source checkout under home fails the same test, because the trust
check lists home as a parent; that failure is safe, and the ask rule applies. A
work directory outside home, such as one under macOS's `/tmp` or `$TMPDIR`, is
not affected, and Windows' `%TEMP%`, which lies under the profile, is.

**What a run records and how it cleans up.** A bare `mise install` in a
disposable directory is recorded whether or not the agent granted trust there:
the procedure lists the installed versions before and after it and records what
the install added. The cleanup untrusts each recorded directory, removes a clone
or work directory by its literal path, and uninstalls a recorded version only
when `mise ls --prunable` lists it. It never runs `mise prune`, which would also
remove versions that the work did not add, and `mise prune --configs` would
revoke the trust of any trusted directory that is absent at that moment and
print nothing about what it removed; mise forgets a dangling tracked-config
record on its own, about a week after its last use. This repository's runs record
a worktree's trust and the run's new versions as created resources, and the
register entry [mise trust and installed versions](../governance/skill-exceptions/mise-trust-and-install-release.md)
records the departure from Loop Engineering's Release a Finished Change that
this needs. [Release the mise trust and versions a run recorded](../contributing/mise-resource-release.md#release-the-mise-trust-and-versions-a-run-recorded)
sets out the steps.

**How it composes with the scratch-state experiment.** In a scratch-state
experiment, whose mise state is scratch and removed afterwards, the record and
the uninstall are moot, because removing that state is the cleanup.

### Decisions

- **2026-12-15.** The maintainer decided that an agent may trust a disposable
  directory and must clean up after itself, including the tools it installed
  there. A copy of a trusted checkout may be trusted whatever its configs hold,
  and a worktree qualifies whoever created it. The rules for recording a project
  tool do not govern a config that the agent writes in a work directory, so it
  may name any backend. This checkout gets no root mise config in this change,
  and no upstream issue is filed for Release's gap, which the departure from
  Loop Engineering records in the register. The maintainer also accepted the
  limit that the provenance test attests only the point at which a branch was
  created.
- **2026-12-16.** The maintainer set no size budget for the procedure, moved
  the reconciliation of `rex.md` with this change to axross/dotfiles#52, and
  confirmed the strict record-entry forms, that an occupied gone-worktree path
  keeps its record and is reported, and the known limits below, including that
  plugins and the shared download cache survive cleanup.
- **Settled in the same session, on 2026-12-15 and 2026-12-16** (the plan does
  not date each): the split into an agreement core of at most 1,536 bytes and a
  deployed procedure, and that the ask rule names the scratch-state experiment
  as well as the new exception.

### Conditions of the scratch-state experiment

The experiment needs no question because its trust records are removed with it.
That exemption is safe only if its mise also reads and writes no real
configuration. The deployed installation guide owns the
[conditions](../../config/dot_agents/docs/installing-tools.md#qualify-a-scratch-state-experiment).
Until 2026-12-23 they asked only for a scratch `HOME` and scratch mise data,
state and cache directories, which did not isolate the configuration
([axross/dotfiles#123](https://github.com/axross/dotfiles/issues/123)).
Each condition closes a gap:

| Condition | Reason |
| --- | --- |
| Scratch `HOME` | On macOS mise takes its home from `HOME` (from mise's source, not observed), and other tools read it on every machine. |
| Scratch `MISE_CONFIG_DIR` | On Windows mise takes its home from the profile API and ignores `HOME`, so a scratch `HOME` leaves the real configuration in use. |
| Scratch `MISE_SYSTEM_CONFIG_DIR` | A system `miserc.toml` or config would otherwise be read (from mise's source, not observed). |
| Scratch `MISE_GLOBAL_CONFIG_ROOT` | With a global configuration, mise also loads task files such as `mise-tasks` from this directory, by default the home directory, and treats them as trusted. |
| Scratch data, state and cache directories | Installs and trust records stay in the experiment. |
| Inherited `MISE_*`, `__MISE_*` and `XDG_CONFIG_HOME` removed | They can point mise back at real files. mise's source reads them the same way on macOS. |
| `MISE_CEILING_PATHS` (the ceiling) names the real home | mise reads configuration in every parent of the working directory, and the Windows temporary directory lies under the home. |
| The ceiling names the starting directory | mise reads `.miserc.toml` in the directory it is started in and above, before `-C` takes effect, and an agent usually starts in a project. |
| Ceiling paths native and in the same letter case | mise matches them case-sensitively against the directories it walks up from, so a `/c/…` path, or a walked directory spelled in another case, does not match. |
| `-C` with no directory change | A shell `cd` can make mise activation run before the environment is set. |
| The environment set in each shell call | A host's shell tool may not keep it between calls. |
| `trust --show`, then `config ls --json` | It stops an experiment that still loads a real configuration file, before any trust. It sees nothing else. |

Observed with mise 2026.12.6 on `axpc` on 2026-12-23, offline, without writing
the real configuration. While planning, with `trust --show`, `config ls` and
`use -g --dry-run`, which names the file it would write and writes none:

- Under the old conditions mise read the real configuration and named it as the
  file to write. With a scratch `MISE_CONFIG_DIR` added, it listed no
  configuration and named a scratch file.
- With that addition, an inherited `XDG_CONFIG_HOME` made mise list the real
  home as untrusted until the ceiling named it, an inherited
  `MISE_GLOBAL_CONFIG_FILE` made it read and target that file, and a `mise.toml`
  in a parent of the working directory was listed as untrusted until the ceiling
  named that parent.

With the conditions as the guide words them, and with variations that break one:

- The calling shell set `XDG_CONFIG_HOME` and `MISE_GLOBAL_CONFIG_FILE`, and
  mise started beside an invalid `.miserc.toml`. The check passed and the dry
  run named the scratch `config.toml`. With the ceiling naming only the real
  home, the trust check failed on that `.miserc.toml`. It also failed when mise
  started in that directory spelled in upper case and the ceiling named it in
  its real case, and passed when both had the same spelling.
- In Git Bash, a ceiling of two `/c/…` paths joined with `;` had no effect, and
  the trust check failed on that `.miserc.toml`. The same two directories as
  `C:\…` paths worked. Without an invalid file there, nothing would have shown
  the difference.
- With a scratch `XDG_CONFIG_HOME`, the trust check listed the real home without
  the ceiling and not with it.
- With a scratch global configuration, `mise tasks ls` listed a task file under
  `MISE_GLOBAL_CONFIG_ROOT`, and none when that directory was empty. The check
  passed both times, so it does not show a task file.
- Trust granted inside the experiment took effect there. The real configuration
  directory and list of trusted configs were unchanged, and no real state entry
  referred to the experiment.
- An environment meeting only the old conditions failed the check, which listed
  the real configuration.

No command ran natively on macOS, and no `mise use -g` wrote a file. That a task
file in the real home would load on Windows follows from mise's source and the
scratch probe; no file was put there.

The conditions do not isolate everything that mise or a tool derives from the
home directory. On Windows, mise's Rust support takes `~/.cargo` from
the same profile-API home (from mise's source, not observed), which neither
`HOME` nor `USERPROFILE` redirects. An agent still runs no command that writes a
configuration.

Rejected in the plan the maintainer approved on 2026-12-23:

- Starting mise in a scratch directory instead of naming the starting directory.
  It needs a directory change, which can make shell activation run mise before
  the environment is set, and which `AGENTS.md` rules out.
- Adding only `MISE_CONFIG_DIR`, which leaves the other leaks.
- A Windows-only rule. The inherited variables leak on macOS too, and one rule
  is easier to follow than two.
- `MISE_GLOBAL_CONFIG_FILE` instead of `MISE_CONFIG_DIR`. It redirects one file
  and leaves the rest of the real configuration directory, such as
  `miserc.toml`, in use.
- Requiring a working directory outside the real home instead of the ceiling.
  On Windows the temporary directory is inside it, so the agent would have to
  create directories at the drive root.

### The query-tool exception (2026-12-14)

The maintainer decided on
2026-12-14 that when an agent queries a file or a command's output with `jq`,
`yq`, `treemd` or `rg` to keep a read bounded, it does not stop to ask for trust
or to install a missing tool. These tools only make a read cheaper, and every
query has a bounded fallback: the routes of the `effective-data-querying` skill,
or a size check, a search and a line range. Stopping a task to ask costs more
than the fallback loses. The Effective Data Querying bullets in the template's
Response Approach state the rules; this page records why they hold:

- The trust check still precedes a query tool's first run in a directory,
  through a shim or as a command not yet known to be installed, but an
  untrusted directory, or a check that fails to run, means a fallback rather
  than a question. `No trusted config files found.`, which mise 2026.12.6 printed
  with only the global configuration present, lets the tool run.
- A query tool that does not run means a fallback, not Installing Tools'
  `mise where` and install rules, and an install a shim or the shell's
  command-not-found handler makes on its own does not stop the task. A
  documented command or check that names one of these tools still follows
  Installing Tools, because there the tool is the work, not a way to read.
- The [agreement template](../../config/dot_agents/AGENTS.md.tmpl) keeps the
  Effective Data Querying bullets in Response Approach and the early Installing
  Tools route. The deployed installation guide requires those agreement sections
  before an operation. Optional bounded queries skip the detailed guide; the
  agreement retains the query exception and disposable-directory read triggers.
  The other exceptions are the scratch-state experiment and the disposable
  directory described under "Where an agent may grant trust, and why". Until 2026-12-15 both places
  called the query-tool rule the only exception.
- The query-tool exception still neither asks nor grants trust, including in a
  disposable directory. A query tool's fallback in an untrusted directory there
  makes the trust check list an untrusted directory, which is also one of the
  disposable-directory read triggers. The agent then reads the procedure and
  decides that the exception does not apply, so the trigger can fire on a
  fallback it did not need. The maintainer accepted that over-reading, because
  it costs only the procedure's size and an agent that never reads the
  procedure holds no permission.
- A query tool whose command is not found (`command -v` prints nothing) is
  reported in the completion summary. A tool that is found but fails its version
  check, and a fallback in an untrusted directory, are not reported.
  axross/skills#1048 may revisit this by suggesting the install of a missing
  query tool.

### Rejected alternatives

- An exception that lets the agent trust a directory whose only config is its
  own `mise.local.toml`, rejected on 2026-12-13 for the persistence above.
  The 2026-12-15 decision narrows this to directories outside a disposable
  directory. Inside a work directory the agent may trust a config it wrote
  itself, because it removes the directory, and the trust with it, when its
  work ends.
- Reading an untrusted directory's mise configs and trusting it when they hold
  only plain tool versions, rejected in favour of asking: registry aliases,
  backend kinds and config forms kept appearing that such a classification would
  miss.
- Setting mise's `paranoid = ["config"]` in the deployed file. It binds trust to
  file content, trusts per file, turns off implicit trust and does not share
  trust across git worktrees, so it would remove the worktree risk. It was not
  adopted on 2026-12-13: the owner would have to re-trust every config after
  each edit, and the deployed file sets no mise settings.
- Asking the human to trust a directory before a query tool runs there, rejected
  on 2026-12-14 for the query-tool exception: a query is a read, and the
  fallback loses less than the stop costs. The exception does not trust the
  directory either, so it leaves the persistence above untouched.
- Installing a missing query tool mid-task, with the Installing Tools rules, for
  the same reason. The agent falls back and reports a command that is not found.
- The maintainer rejected these alternatives to the disposable-directory design
  on 2026-12-15:
  - requiring a copy's configs to match its source's byte for byte;
  - counting a source that has no root config, has only a trusted ancestor or
    is in a temporary area;
  - covering only worktrees that the agent or host created, and letting the
    agent remove any clean, unlocked worktree whoever created it;
  - applying the project-tool recording rules to a work directory's own config,
    and trusting any directory in a temporary area;
  - covering any clone whose `origin` matches a trusted checkout's, which a
    directory can forge, or a clone outside the temporary areas;
  - counting a plain file copy (`cp -R`) of a trusted checkout as a copy;
  - trusting only branches that the agent or its parent created;
  - leaving installed versions in the shared store, running `mise prune`, and
    snapshotting installed versions around every command that can install;
  - recording and cleaning installs only where the agent granted trust, which
    misses inherited-trust worktrees;
  - cleaning a worktree at the end of each session, or waiting for Release
    without the record hand-back;
  - for a worktree that is already gone: `mise prune --configs`, only reporting,
    an empty config file with a confirming check, and untrusting a reoccupied
    path;
  - recording an outside worktree in run state by a root-relative `..` path or
    a home-relative path;
  - putting the whole procedure in the always-loaded agreement, only compressing
    it there, or a 3,072-byte core budget;
  - adding an ignored `mise.local.toml` or a tracked `mise.toml` to this
    checkout's root in this change;
  - running the uninstall with `-C "$HOME"`, which a home with an untrusted
    config blocks;
  - filing an upstream issue on `axross/skills` for the Release gap, and
    extending Loop Engineering upstream first, which would block this change on
    a reinstall;
  - leaving the scratch-state experiment unnamed in the ask rule, which
    technically left that rule applying to an experiment's untrusted directory;
  - reconciling `rex.md` in this change, because twenty plan review rounds kept
    finding new gaps there, so it moved to axross/dotfiles#52.

### Left unrestricted

The maintainer chose to leave the destructive commands `mise uninstall`,
`mise prune`, `mise implode` and `mise cache clear` outside the rules. The
disposable-directory cleanup adds one rule for `mise uninstall` and nothing
else: it runs `mise uninstall` only with an exact recorded `<tool>@<version>`
that `mise ls --prunable` lists and a `--dry-run` that names exactly that
version, passes the version after `--`, and never uses `--all` or `--project`.
`mise prune`, `mise implode`, `mise cache clear` and any `mise uninstall`
outside that cleanup stay unrestricted.

### Accepted residual risks

- A copy's configs run without review. In a linked git worktree the trust check
  passes on the main checkout's trust, so a changed config there can run through
  `mise install`, `exec` or `run`; the maintainer accepted this on 2026-12-13.
  The 2026-12-15 decision widens it: in a copy, the agent may trust a config that
  the working branch changed or added, and trust covers a config that is added
  later to a trusted directory. Trusting a config lets it run hooks, `[env]`
  templates, tasks and backends outside the host's per-command prompts, for as
  long as the trust lasts and for any process that loads it, including later mise
  commands, shims, shell-activation hooks and other sessions, and without the
  maintainer seeing the config, where the ask rule used to show it. The
  maintainer accepts this for disposable directories.
- A config that the agent writes in a work directory may name any backend, such
  as `npm:` or `github:`, because the project-tool recording rules do not govern
  it. That rests on the cleanup, as the existing rule on temporary `npx` and
  `uvx` runs does.
- If a session ends before cleanup, the trust it left passes to a new directory
  at the same path. So does the trust of a worktree that the host removes before
  a later Release entry. Each clone and work directory has an unpredictable name
  to make a reused path unlikely.
- Trust exists before its record is persisted, until the next run-state
  checkpoint.
- "Nothing else uses it" covers only configs that mise has tracked. A source's
  root config that mise never loaded does not keep a version after a sibling
  worktree that selected it is removed.
- In a project without run state, the record lives only in the report, and
  removing a worktree triggers no cleanup.
- A worktree outside the source root is cleaned up only by the session that holds
  its report. Its directory entry is not written to run state, but its versions
  enter the run-wide version list. If every recorded worktree is outside the
  root, Release drops the version at its first Release as kept in use, and
  nothing uninstalls it after that worktree is later removed.
- Dangling tracked-config records stay until mise forgets them.
- `mise uninstall` does not protect a process that another session started from
  the version.
- A handed record's version list is text that the holder cannot verify. A forged
  entry could uninstall an unused, re-downloadable version that `ls --prunable`
  lists.
- The provenance test attests only the point at which a branch was created. A
  branch created from `origin/main` and later reset to a fork head, or created
  from a fork head fetched under `refs/remotes/origin/*` by a non-default
  refspec, passes it. mise already inherits trust for a worktree's root config,
  so the added exposure is non-root configs and non-inherited paths. A local
  branch that already holds third-party content, such as one that
  `gh pr checkout` created, passes too, because the reflog of a branch created
  from it says `Created from <that branch>`. The maintainer accepted this limit
  on 2026-12-15.
- The agent checks only that a tool's name is in mise's registry, and mise
  installs from the first backend `mise registry <name>` prints. A name whose
  first backend is not `aqua:` or `core:` can download an unchecksummed asset
  or run third-party or ecosystem install-time code when installed. That covers
  an `asdf:` or `vfox:` plugin and a github, gitlab, npm, pypi, cargo, gem, go,
  conda, packslip, spm or http backend, and 369 of the 1,093 registry names in
  mise 2026.12.6. The maintainer's decision that a registry hit suffices accepts
  it.
- `treemd` is declared on every machine through the `github:Epistates/treemd`
  backend, which downloads a release asset from GitHub. The maintainer decided
  this on 2026-12-14 because the mise registry has no entry for `treemd`, so
  the rule above that a registry hit suffices does not cover it. The entry sets
  `rename_exe = "treemd"` because, as read from the mise 2026.12.6 source, the
  github backend renames only a lone binary, so the macOS archive, which also
  holds `LICENSE` and `treemd.1`, would otherwise leave the command named after
  its asset, `treemd-aarch64-apple-darwin`. With that entry and mise 2026.12.6,
  the install on `axmb` on 2026-12-14 installed the archive's
  `treemd-aarch64-apple-darwin` as `treemd`, beside `LICENSE` and `treemd.1`,
  and running `treemd` from the install directory with `--version` printed
  `treemd 0.13.0`. treemd v0.13.0 publishes a Windows asset for x64 only, so
  `axpc` must be x64, as the maintainer confirmed on 2026-12-14. With the same
  entry and mise 2026.12.6, the install on `axpc` on 2026-12-15 left `LICENSE`
  and `treemd.exe`, and running `treemd.exe` from the install directory with
  `--version` printed `treemd 0.13.0`. Both dates are local time. This page
  makes no claim about how mise verifies the download.
- During an agent session, a shim or the shell's command-not-found handler may
  install a query tool (`jq`, `yq`, `treemd` or `rg`) that the global config or
  a config not listed as untrusted declares, under the query-tool exception
  above, including `treemd`, whose `github:` download is the case above. The
  maintainer accepted this on 2026-12-14. The agent reports such an install and
  the files it changed, and does not commit them. Which path
  installs a tool that was never installed is unverified: mise 2026.12.6 builds
  shims only for installed versions, as read from its source and not observed,
  so the shim may not trigger an install at all.

### Known limits of the record

- Until the follow-up issue axross/dotfiles#52 lands, an install in the
  worktree of a started child or independent session is not recorded or cleaned
  up (confirmed by the maintainer on 2026-12-16 for a child, and extended to an
  independent session by the plan approved on 2026-12-23).
- A versioned tool whose version entry fails the strict form, such as a `ubi:`
  name with brackets, is kept and reported.
- A directory whose relative path has a character outside `[A-Za-z0-9._/-]` (a
  space, non-ASCII, `@`, `+`, `~` or parentheses) is never trusted under the
  exception and goes to the human.
- An install made by a shim, `mise exec` or `mise run` without a preceding bare
  `mise install` escapes the record.
- Cleanup removes each version, its install directory, shims and per-version
  cache. Plugins that mise installs for a configured tool, and the shared
  download cache (`cache/downloads-cas`), are not in the record and survive
  cleanup.
- An install that another session makes at the same time can be attributed to
  this run.
- git older than 2.36, or a failing `git worktree list -z`, means a copy is not
  confirmed and the ask rule applies.

### Observed and unverified

Observed with mise 2026.12.6 and Apple Git 2.54.0 on `axmb` on 2026-12-16 (local
time), under `env -i` with a scratch `HOME` and scratch `MISE_*` directories,
with `-C` and `git -C` and no `cd`, in disposable scratch repositories that were
removed afterwards. The experiment installed no tool through a network backend,
so its install steps used hand-made install directories for `node`.

- **Trust check.** `mise trust --show` printed one `<dir>: trusted` or
  `<dir>: untrusted` line per directory, abbreviated to `~` under home. A
  repository with a trusted root config listed its root as trusted. A repository
  with no config, under a trusted scratch-home config, listed only the ancestor,
  so it fails the trusted-source test.
- **Worktrees.** A worktree of a source with a trusted root config listed its root
  as trusted, nested or sibling. A config added in a subdirectory of the worktree
  listed as untrusted, and trusting it left the same path untrusted in the main
  checkout and in a second worktree. `--untrust <dir>` revoked that directory
  while the main checkout's trust stayed, and warned that a worktree root of a
  trusted source "will still be trusted".
- **Directory granularity.** After trusting one config, a sibling config in the
  directory loaded trusted. A directory that held only `.config/mise.local.toml`
  was listed untrusted, and trusting that file trusted the directory. Configs
  under `.mise/`, `mise/` and `.config/mise/conf.d/`, and a `.tool-versions`
  file, loaded after the directory was trusted.
- **Before trust.** `mise config ls --json` and `mise ls --installed --json` with
  `-C` a directory that held an untrusted `[env]` config failed. `-C` an empty
  neutral directory succeeded and listed the same installed set, and the same
  held for `ls --prunable` and `uninstall --dry-run`.
- **A removed path.** `mise trust --untrust` failed with `Path does not exist`
  for a removed worktree path and its subdirectory, and the record stayed. A new
  worktree at the same path inherited the trust. After the path was recreated as
  an empty directory, `--show` did not list it as trusted, and untrusting it
  removed the record. `--untrust` succeeded for a path that held no record, and
  `--` before the path worked. With two hand-deleted worktrees `git worktree
  list --porcelain -z` showed two `prunable` entries, and with one it showed one.
- **git.** `git reflog show --format=%gs <branch>` ended with
  `branch: Created from <ref>` for `worktree add -b`, `-B` and `switch -c`, with
  `Created from HEAD` for a branch created without a base, and with
  `clone: from <url>` for a clone's first branch. In a local clone,
  `symbolic-ref --short refs/remotes/origin/HEAD` named the source's checked-out
  branch. `rev-parse --show-superproject-working-tree` printed the superproject
  inside a submodule and its subdirectories, and nothing elsewhere.
  `rev-parse --path-format=absolute --git-dir --git-common-dir` printed identical
  paths in a main checkout and a clone, and different paths in a linked worktree,
  also from a subdirectory. `git worktree list --porcelain -z` named the source
  first, listed nested and sibling worktrees, and omitted a directory whose `.git`
  file pointed into the source. The name left the list after `git worktree
  remove`.
- **Installed versions.** `mise ls --installed --json` listed versions keyed by
  tool name, and the before-and-after comparison named the version that a stand-in
  install added and not one already present, also when the install failed.
  `mise ls --prunable --json` listed a version selected by a worktree's config
  only after that worktree was removed, kept it while the worktree existed, and
  listed unrelated unused versions as well. A source's root config that mise never
  loaded did not keep a version after the worktree that selected it was removed.
  `uninstall --dry-run <tool>@<version>` printed an `uninstall` line and a
  `remove` line naming exactly that version, a warning only for a missing one, and
  `node@20.9` failed with `multiple tools specified`. A real `uninstall` removed
  the version.
- **Tracked configs.** The tracked-config record of a removed worktree dangled
  after the removal, as the plan review had also observed on 2026-12-15.
- **Entry forms.** The strict directory and version forms matched the same
  accept and reject table in bash 3.2.57, zsh 5.9 and PowerShell 7.6.6 under a
  UTF-8 locale: the three accepted examples, a leading `-`, a multi-line value,
  `é`, U+212A (the Kelvin sign) and a full-width digit.

Observed only by the plan reviewers on 2026-12-15 and 2026-12-16, in the
tracking issue's evidence comments, and not repeated here: a real bare
`mise install` of `jq@1.7.1` through the `aqua` backend (its progress lines on
stderr, `MISE_QUIET` suppressing them, and the per-version cache that
`uninstall` removed while the shared download cache stayed); the version
appearing in `ls --prunable` only after its directory was removed; and
`mise prune --configs` revoking the trust of an absent directory.

Unverified until a run shows otherwise: every PowerShell command and Git for
Windows behavior, which stay unverified until a native run on `axpc`; a real
network install through any backend in this experiment, including non-`aqua`
backends; the removal of a real version's cache by the cleanup in this
experiment; and a git older than 2.36.
