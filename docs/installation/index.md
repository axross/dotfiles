# Installation

`./install.sh` links the macOS configuration and runs three package plugins.
`./install.ps1` applies the Windows `axpc` links, mise tools and global skills. Choose the
question you have:

- [The install command](./install-command.md) — what each installer runs, how platform and profile conditions select links and directories, and how `--only`, `--except` and `--dry-run` change that.
- [Package plugin design](./plugin-design.md) — why the plugins exist, how they stay independent, and the configuration and failure rules they share.
- [homebrew plugin](./homebrew.md) — what the `homebrew` directive installs or upgrades, and what happens without Homebrew.
- [mise plugin](./mise.md) — what the `mise` directive runs and which mise configuration it uses.
- [skills plugin](./skills.md) — how the `skills` directive decides which global skills are missing, and when it updates them.
- [Updating packages](./updating.md) — upgrade everything with `./install.sh`, or one tool alone.
