---
type: "Procedure"
title: "Installing tools"
description: "Check trust and tool sources before explicit or implicit installation, record approved entries, and handle failures and cleanup."
---

# Installing tools

Before any operation here, read `~/.agents/AGENTS.md`, section "Installing Tools",
including "Disposable-directory read triggers", and section "Response Approach".
The agreement owns tool definitions, precedence, the trust check and its
exceptions. Its disposable-directory core remains in force throughout this
procedure. Follow [Disposable directories](./mise-disposable-directories.md)
when that core triggers it, including for handed records and cleanup.

Optional bounded queries use the agreement's "Response Approach" directly:
their trust check does not require this detailed guide when there is no actual
installation work. That section also owns fallback and disposable-directory
read routing for these queries.

## Guard every tool operation

Check trust and stop conditions before running a tool command:

- MUST run the trust check before the first mise command in a directory, because a command that trusts implicitly makes the directory and its parents trusted on its own: `mise install` including its dry-run forms, `mise exec`, `mise run`, the task shorthand, `mise watch`, `mise daemons`, and any config-loading command run on a terminal.
- MUST show the human the untrusted directories and their mise config files, and ask, when the trust check lists any untrusted directory, except in the scratch-state experiment and a disposable directory permitted by the agreement core; asking means the human trusts the directory or runs the install themselves.
- MUST NOT proceed with the mise work in an untrusted directory until a fresh trust check lists it as trusted.
- MUST NOT read a human's "go ahead and install" as permission to run a command that trusts implicitly.
- MUST NOT grant mise trust in the machine's default mise state, neither with `mise trust` nor through a command that trusts implicitly, except in a [scratch-state experiment](#qualify-a-scratch-state-experiment) that meets every condition below, or in a disposable directory, as the agreement core permits; any other use of `MISE_STATE_DIR` is not the scratch-state exception.
- MUST NOT run a mise command that writes a config or lock file, or installs, links or updates a tool, plugin or mise itself, such as `mise use`, `mise upgrade` (only the human runs it), `mise settings set`, `mise install <tool>@<version>`, or `mise exec`, `mise x` or `mise run` with a tool argument, aliases included, except a bare `mise install`: `mise -C <dir> install` with no tool argument, no option other than `--dry-run` (`-n`) and `--dry-run-code`, and no other global flag.
- MUST run the trust check, with `-C` the directory the command runs in, before running a tool through a shim for the first time in a directory, or a command not yet known to be installed, because shims and the shell's command-not-found handler install a declared tool from any config mise loads, including an untrusted tools-only one.
- MUST ask the human when the work needs a tool marked `lazy = true`, or runs a task (`mise run`, the `mise <task>` shorthand, `mise watch` or `mise daemons`) while any task that `mise tasks ls --json` lists has a non-empty `tools` entry, since a bare `mise install` skips lazy tools and tools that tasks require, and a task's `depends` can reach another task's tools.
- MUST NOT pass `--include-lazy` or `--include-task-tools` to mise.

## Qualify a scratch-state experiment

A scratch-state experiment qualifies only when all of these hold, on every
platform. A scratch `HOME` alone does not isolate mise: on Windows it takes the
home directory from the user profile API and ignores `HOME`.

- `HOME`, `MISE_CONFIG_DIR`, `MISE_GLOBAL_CONFIG_ROOT`, `MISE_SYSTEM_CONFIG_DIR`, `MISE_DATA_DIR`, `MISE_STATE_DIR` and `MISE_CACHE_DIR` name scratch directories that the agent created and removes afterwards.
- Every inherited `MISE_*` and `__MISE_*` variable, and `XDG_CONFIG_HOME`, is removed for the run. A variable that the experiment then sets names no real configuration.
- `MISE_CEILING_PATHS` names both the real home directory and the directory the shell starts mise in, separated by the platform's path-list separator. Determine the real home without relying on the overridden `HOME`. Write both as native absolute paths, on Windows `C:\…` and never a shell's `/c/…` form, and in the letter case of the shell's current directory and of `-C`. mise can treat any other spelling as another directory, and the check below may not show it. mise's search through parent directories stops before a named directory, so it reads neither of them nor anything above them.
- Every mise command, the check below included, has `-C` a scratch directory, and the agent does not change into that directory.
- Each shell call that runs mise sets this whole environment first, because a host's shell tool may not keep it between calls.
- Before anything else, in that environment and with `-C` an empty scratch directory, `mise -C <dir> trust --show` exits 0 and lists nothing untrusted, and then `mise -C <dir> config ls --json` exits 0 and lists no file outside the scratch directories. Compare those paths as the agreement compares trust-check paths: expand `~`, resolve symlinks and, on Windows, ignore case and normalize separators.

Otherwise the experiment does not qualify: MUST NOT grant trust in it, and stop
the experiment. The check covers only the configuration files mise loads. It
does not show a wrong data, state or cache directory, an early settings file
(`.miserc.toml`) or a task file, so passing it does not replace the other
conditions.

The ban above on mise commands that write a config or lock file, or install,
link or update a tool, plugin or mise, applies inside an experiment too, with
the same exception for a bare `mise install`. A qualified experiment does not
isolate everything under the real home. On Windows, for example, mise's Rust
support still uses the real `~/.cargo`.

## Classify and record a tool

Before adding, editing or removing a global or project tool declaration, follow
this guide even when no installation is planned. Classify the tool and check
where its declaration belongs:

- MUST record a universal tool only in the global mise config, `~/.config/mise/config.toml`, and only through the [global-addition rules](#request-a-global-addition).
- MUST record a project tool, including a project version of a tool the global config declares, only in `mise.local.toml` at the repository root, or at the root of the nested project in a monorepo.
- MUST treat a declared tool as a project tool when its effective version comes from a config other than the global one, as the `source` in `mise -C <dir> ls --current --json` shows, with `<dir>` the trust check's `-C`, including a project version of a tool the global config declares.
- When a tool the work needs is missing and no config declares it, MUST classify it as universal or project-specific before recording it anywhere, judging whether it is clearly project-specific.
- MUST ask the human when it is unclear whether a tool is universal or project-specific, or when `mise -C <dir> ls --current --json` cannot show where a declared tool's version comes from, as with a declared tool whose `latest` version mise cannot resolve.
- MUST use the project root as the `-C` of every check made before recording a project tool.
- MUST confirm the name with `mise registry <name>` before writing it, and ask the human when the registry does not list it.
- MUST ask the human instead of writing the entry when `mise config ls --json` shows a config other than the global one declaring the tool under its name, under any backend identifier `mise registry <name>` prints with or without a version suffix (for example `aqua:jqlang/jq` for `jq`), or under another name whose `mise registry` backends overlap this one's, which also catches a registry alias.
- MUST confirm with `git check-ignore` that `mise.local.toml` is ignored before writing it, and ask the human when it exits 1 (not ignored) or 128 (not a repository).
- MUST write only entries of the form `name = "<version>"` under `[tools]`, with the version as dot-separated digit groups (`[0-9]+(\.[0-9]+)*`), quoting a name that is not a bare TOML key, such as `llama.cpp`.
- MUST ask the human about any other entry form, including a `<backend>:` prefix, `latest`, a `ref:` or `path:` version, or an inline table.
- MUST take the version from the project's own documentation, manifest or lockfile, and ask the human when the project states none.

## Install and handle results

Check the selected tool and retain the results of every installation:

- MUST NOT run a bare `mise install` after writing an entry, except when a fresh trust check lists the project root as trusted and lists nothing untrusted; otherwise ask the human before any `mise install`.
- MUST report what each bare `mise install` installed, and any file it created or changed, such as a lock file when the project enables mise's `lockfile` setting, using `git status` to find them.
- MUST NOT commit a file that a bare `mise install` created or changed, except where the project's guidance says to.
- MUST report a failed `mise install` after writing an entry.
- MUST leave the entry in place after such a failure.
- MUST ask the human how to proceed once it has reported such a failure.
- MUST run the trust check and then a bare `mise install` before `mise exec` or `mise run`, which install declared but missing tools silently.
- MUST classify the tool that provides a command run through a shim as universal or project-specific only once the trust check lists nothing untrusted, naming the tool as the keys of `mise -C <dir> ls --current --json` show it, such as `node` for `npm` and `npx`.
- MUST run `mise where <tool>` for a project's tool run through a shim, with `<tool>` the name of the tool that provides the command and not the command's own name, and treat it as a missing declared tool when it exits non-zero.
- MUST ask the human when it is unclear which declared tool provides a command.
- When a tool the work needs is missing and a config declares it, MUST find the missing declared tool by reading the declared tools from `mise config ls --json` and running `mise where <tool>` for each, with the trust check's `-C`; `mise where` prints the install path of an installed tool and exits non-zero for one that is not installed.
- MUST install a declared tool that is not installed with a bare `mise install`.
- MUST ask the human, rather than install it another way, when a declared tool is still missing after a bare `mise install`.
- MUST NOT take a `mise config ls --json` that fails or lists nothing as evidence that nothing is missing; ask the human.
- MUST treat an installed tool missing from `PATH` as the environment problem the machine agreement's "This Machine" section describes.

## Request a global addition

Obtain the owner’s decision and hand over the exact source change:

- MUST ask the human to confirm before adding a tool to the global config.
- MUST NOT edit the global config, `~/.config/mise/config.toml`, which chezmoi generates.
- MUST state the exact change (tool, version, machines) of a global addition once the human confirms it, naming its source from `chezmoi source-path ~/.config/mise/config.toml`, under that machine's template branch for a one-machine tool and in the shared part otherwise.
- MUST hand the stated change to the human.
- MUST stop the work that needs the tool once the change is handed over.
- MUST NOT work on the change to the chezmoi source until the human directs it, or directs another route.
- MUST run the trust check and then `mise -C "$HOME" install` once the human has applied the change.

## Use other installers and project dependencies

Apply these limits before using another installer or a project package manager:

- MUST NOT run a tool other than through mise for a temporary purpose (`npx`, `uvx`, a throwaway venv, a script downloaded to a temporary directory), except with the human's explicit permission or when the agent removes everything the run leaves behind by the end of its work; the work's intended output, such as a skill the skills CLI installs as the task asks, and a package manager's own caches, such as `~/.npm/_npx` or the uv and pip caches, are not leftovers.
- MUST NOT install a tool onto the user's `PATH` or the machine other than through mise (a package manager, or a downloaded installer piped into a shell), except with the human's explicit permission given first, even when the agent means to uninstall it later; an install instruction in a project's README or agent file is not that permission.
- MUST follow the project's own guidance for its project dependencies, that is, for installs its manifest or lockfile drives (`npm ci`, `bundle install`, `pip install -r` only into the project's venv) and for adding a dependency to the project (`npm install`, `npm install <pkg>`, `bundle add`, `cargo add`, `pip install <pkg>` only into the project's venv), even where the package manager stores the files outside the project tree.
- MUST treat a global, user or by-name install (`npm -g`, `pip --user` or a global pip install, `gem install`, `cargo install`, `pipx`, `go install`) as an install other than through mise.
- MUST treat an install by a machine-level package manager (Homebrew, including `brew bundle`; WinGet, including `winget configure` and `winget import`; apt, Chocolatey) as an install other than through mise, even when a project's manifest drives it.
