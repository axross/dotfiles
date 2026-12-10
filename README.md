# dotfiles

My macOS and Windows configuration, managed by [dotbot](https://github.com/anishathalye/dotbot).
`./install.sh` sets up macOS with links, Homebrew packages, mise tools and
agent skills. `./install.ps1` sets up the Windows `axpc` profile with mise,
Starship configuration and global agent skills. Both run Dotbot directly with the same
`install.conf.yaml`, using platform and profile conditions for links and
directories, plus package plugin platform settings.

## Setup

On macOS, prepare these before the first run:

- **Xcode Command Line Tools**, for `git` and `python3`.
- **[Homebrew](https://brew.sh/)**.
- **GitHub access** to the private skill upstreams.

Then name the machine's profile (`axmb` or `pbmb`) and run the installer:

```sh
printf 'axmb\n' > ~/.dotfiles-profile
./install.sh
```

Use `./install.sh --only create link` to apply only the links.

On Windows, prepare Git, mise, a working Python 3 on `PATH`, GitHub
access to the private skill upstreams and a PowerShell execution policy
that allows local scripts (a fresh Windows PowerShell 5.1 is `Restricted`;
see the setup page), then run these commands from PowerShell in the checkout:

```powershell
Set-Content -Encoding ascii "$HOME/.dotfiles-profile" axpc
.\install.ps1
```

[Setting up a machine](./docs/setting-up-a-machine.md#windows) covers the
first Python installation, existing mise settings, skill lockfile migration
and Starship startup.

On Linux, including WSL, `./install.sh` runs with a macOS profile name and
skips the macOS-only parts. In WSL, use a clone inside the Linux file system,
not the Windows checkout; see [Linux and WSL](./docs/setting-up-a-machine.md#linux-and-wsl).

## Documentation

- [Setting up a machine](./docs/setting-up-a-machine.md) — the full first-run procedure and its recovery steps.
- [Machine profiles](./docs/profiles.md) — how `config/` divides shared, macOS-only and per-machine files, and adding a profile.
- [Installation](./docs/installation/index.md) — what each installer runs and how the package plugins behave.
- [Updating packages](./docs/installation/updating.md) — upgrade everything or one tool alone.
- [Agent skills](./docs/agent-skills/index.md) — the global and project skill sets, and managing them.
- [Agent agreement](./AGENTS.md) — working rules for agents, including the verification commands and environment gotchas.
- [Documentation index](./docs/index.md) — browse every page.
