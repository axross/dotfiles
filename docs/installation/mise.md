---
type: Procedure
title: mise tools
description: Inspect and trust the generated home configuration, install tools and verify their source.
---

# mise tools

The machine owner runs mise after applying configuration. The macOS Brewfile
installs mise. On Windows, the [WinGet Configuration file](./winget.md)
installs mise and Starship before these commands.

`config/mise.toml.tmpl` generates `~/mise.toml` with the common tools and,
on `axpc`, PowerShell and Python. Inspect the generated file, then
trust it and install its tools:

```sh
mise trust "$HOME/mise.toml"
mise -C "$HOME" install
mise -C "$HOME" config ls
mise -C "$HOME" ls --current
```

Check the reported sources and versions. An owner-managed `~/mise.local.toml`
can override the generated definitions. Global and project configurations
also participate in tool selection.

Installation makes tools available to mise. Until shell activation, use
`mise -C "$HOME" exec -- <command>` for home tools. Initial Windows global
skill commands use `npx.cmd` through that route. Project skill commands run
from their checkout without changing mise's working directory to home. See
[restoring skills](../contributing/ai-agents/install-skills.md#restore-global-skills).
The home file applies under home. Tools needed outside that tree require
appropriate global or project configuration.

Edit the template using `chezmoi edit "$HOME/mise.toml"`, then inspect and
apply its diff. Its `.tmpl` suffix prevents mise from reading the source as
checkout configuration. See [mise trust](https://mise.jdx.dev/cli/trust.html)
and [mise exec](https://mise.jdx.dev/cli/exec.html).
