# Installation

Chezmoi applies configuration. The owner installs packages and global skills
with explicit commands after inspecting the applied files.

- [Applying configuration](./install-command.md) — source roots, machine selection, diffs and local changes.
- [Retire the former pm command on axmb](./install-command.md#retire-pm-on-axmb) — confirm both clients load the replacement, move continuing conversations and check the old files before removal.
- [Homebrew packages](./homebrew.md) — install or update the macOS Brewfile.
- [WinGet packages](./winget.md) — check, install or update the Windows WinGet Configuration file.
- [mise tools](./mise.md) — install the selected tools from mise's global configuration, retire the old `~/mise.toml`, where an agent may grant mise trust itself and why, and the query-tool exception to the agent's trust and install rules.
- [Android SDK](./android-sdk.md) — install, update or restore the command-line tools, platform tools and emulator that the Macs share with Android Studio, and give a background service its values.
- [Simlock on the Macs](./simlock.md) — check a Mac before the first apply, then set up, start, pause, switch, prepare, update and remove the device queue that agent sessions share.
- [Updating packages](./updating.md) — update packages or tools after setup.
- [Restoring global skills](../contributing/ai-agents/install-skills.md#restore-global-skills) — install the skills that the machine's lockfile records, at their recorded commits.
