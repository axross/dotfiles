---
type: Procedure
title: mise tools
description: Inspect and trust the generated home configuration, install tools and verify their source.
---

# mise tools

The machine owner runs mise after applying configuration. The macOS Brewfile
installs mise. On Windows, install mise before these commands.

`config/mise.toml.tmpl` generates `~/mise.toml` with the common tools and,
on `axpc`, PowerShell, Python and Starship. Inspect the generated file, then
trust it and install its tools:

```sh
mise trust "$HOME/mise.toml"
mise -C "$HOME" install
mise -C "$HOME" config ls
mise -C "$HOME" ls --current
```

Check the reported sources and versions. On a former Dotbot Windows machine,
review the old `~/mise.local.toml` during [cutover](../setting-up-a-machine.md#windows-cutover),
because a retained local file can override the generated definitions. Preserve
intentional machine-local settings; the migration does not manage that local
file. Existing global or project configurations continue to participate.

Installation makes tools available to mise. Until shell activation, use
`mise -C "$HOME" exec -- <command>` for home tools. Initial Windows global
skill commands use `npx.cmd` through that route. Project skill commands run
from their checkout without changing mise's working directory to home. See
[restoring skills](../agent-skills/managing-skills.md#restore-global-skills).
The home file applies under home. Tools needed outside that tree require
appropriate global or project configuration.

Edit the template using `chezmoi edit "$HOME/mise.toml"`, then inspect and
apply its diff. Its `.tmpl` suffix prevents mise from reading the source as
checkout configuration. See [mise trust](https://mise.jdx.dev/cli/trust.html)
and [mise exec](https://mise.jdx.dev/cli/exec.html).
