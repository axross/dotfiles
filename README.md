# dotfiles

My macOS configuration, managed by [dotbot](https://github.com/anishathalye/dotbot).
`./install` links the tracked files into `$HOME`, then installs the Homebrew
packages, mise tools and agent skills they declare.

## Setup

Prepare these before the first run:

- **Xcode Command Line Tools**, for `git` and `python3`.
- **[Homebrew](https://brew.sh/)**.
- **GitHub access** to the private skill upstreams.

Then name the machine's profile (`axmb` or `pbmb`) and run the installer:

```sh
printf 'axmb\n' > ~/.dotfiles-profile
./install
```

Use `./install --only create link` to apply only the links.

## Documentation

- [Setting up a machine](./docs/setting-up-a-machine.md) — the full first-run procedure and its recovery steps.
- [Machine profiles](./docs/profiles.md) — how `config/` divides shared, macOS-only and per-machine files, and adding a profile.
- [Installation](./docs/installation/index.md) — what `./install` runs and how the package plugins behave.
- [Updating packages](./docs/installation/updating.md) — upgrade everything or one tool alone.
- [Agent skills](./docs/agent-skills/index.md) — the global and project skill sets, and managing them.
- [Agent agreement](./AGENTS.md) — working rules for agents, including the verification commands and environment gotchas.
- [Documentation index](./docs/index.md) — browse every page.
