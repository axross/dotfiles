---
type: Procedure
title: mise tools
description: Install and verify the machine's tools from mise's global configuration, retire the old `~/mise.toml`, why agents never grant mise trust themselves, and the query-tool exception to the agent's trust and install rules.
---

# mise tools

The machine owner runs mise after applying configuration. The macOS Brewfile
installs mise. On Windows, the [WinGet Configuration file](./winget.md)
installs mise and Starship before these commands.

`config/dot_config/mise/config.toml.tmpl` generates `~/.config/mise/config.toml`
with the common tools and, on `axpc`, PowerShell and Python. That is mise's
global configuration, which applies in every directory. It needs no trust step
and has no home-only scope. With mise 2026.12.6 and only this file present,
mise used it from inside and outside home without a warning, and
`mise trust --show` reported `No trusted config files found.` The source keeps
its `.tmpl` suffix because a copy named `config.toml` under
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

The machine agreement's Installing Tools section tells an agent where to record
a tool it lacks, how to install it, what to ask first and what never to do
without permission. Its source is
[`config/dot_agents/AGENTS.md.tmpl`](../../config/dot_agents/AGENTS.md.tmpl),
which owns the rules. This page records why they are what they are.

**Why an agent never grants trust.** Trust persists for a directory and its git
worktrees. With mise 2026.12.6, trust recorded for a repository's main checkout
also covered the same path in a linked worktree, including a worktree created
later and a config changed or added in that directory afterwards, while a config
in another directory of the worktree needed its own trust: on 2026-12-14 a
scratch worktree of a trusted scratch repository was listed trusted after its
`mise.toml` gained a `[hooks]` entry, and loaded a new `mise.local.toml` with an
`[env]` table, but not a `mise.toml` in a subdirectory. A directory trusted once
can therefore run a changed config unprompted wherever the path is shared, so
the agent asks the human to trust a directory or to run the install. The one
exception is the query-tool exception below, which never asks and never grants
trust.

**The query-tool exception (2026-12-14).** The maintainer decided on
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
- The rules sit in two places in
  [the template](../../config/dot_agents/AGENTS.md.tmpl): the Effective Data
  Querying bullets in Response Approach, and a sentence at the end of the
  Installing Tools introduction that names those bullets as the only exception
  to its rules, so a reader of either section meets the other.
- A query tool whose command is not found (`command -v` prints nothing) is
  reported in the completion summary. A tool that is found but fails its version
  check, and a fallback in an untrusted directory, are not reported.
  axross/skills#1048 may revisit this by suggesting the install of a missing
  query tool.

**Rejected alternatives.**

- An exception that lets the agent trust a directory whose only config is its
  own `mise.local.toml`, rejected on 2026-12-13 for the persistence above.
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

**Left unrestricted.** The maintainer chose to leave the destructive commands
`mise uninstall`, `mise prune`, `mise implode` and `mise cache clear` outside
the rules.

**Accepted residual risks.**

- In a linked git worktree the trust check passes on the main checkout's trust,
  so a changed config there can run through `mise install`, `exec` or `run`.
  The maintainer accepted this on 2026-12-13.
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
