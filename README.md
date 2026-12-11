# dotfiles

My macOS and Windows configuration, managed by [chezmoi](https://www.chezmoi.io/).
Choose the machine once during initialization. Configuration lives in `config/`.
Packages and global agent skills are installed with explicit commands.

## Setup

On macOS, install Homebrew and Git, then install chezmoi with `brew install chezmoi`.
On Windows, install Git for Windows, then run `winget install --id twpayne.chezmoi -e`.
Before applying over an existing Dotbot setup, follow
[migration from Dotbot](./docs/setting-up-a-machine.md#migrate-from-dotbot).
For existing Git, SSH or Claude configuration, complete the
[configuration preflight](./docs/setting-up-a-machine.md#preserve-existing-configuration)
first. On Windows, prepare the
[local Git and SSH includes](./docs/setting-up-a-machine.md#windows-cutover) before
applying. Use these commands after that preparation, or on a fresh home:

```sh
chezmoi cd
chezmoi init https://github.com/axross/dotfiles.git
chezmoi managed --include files
chezmoi diff
chezmoi apply -v
```

Check `managed` against the [deployment inventory](./docs/profiles.md#deployed-files)
before applying. Expect sixteen files on macOS or twelve on Windows. macOS
also creates `~/Repositories`. Its source `.keep` is used by Git and is excluded
from deployment and the managed file list.

[Setting up a machine](./docs/setting-up-a-machine.md) covers prerequisites,
manual package and skill installation, and migration from an existing checkout.

## Documentation

- [Machines and source layout](./docs/profiles.md) — machine selection, templates and deployed paths.
- [Installation](./docs/installation/index.md) — applying configuration and running package commands.
- [Agent skills](./docs/agent-skills/index.md) — global and project sets and their lockfiles.
- [Agent agreement](./AGENTS.md) — contributor workflow and verification.
- [Documentation index](./docs/index.md) — every procedure and design reference.
