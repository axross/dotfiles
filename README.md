# dotfiles

My macOS and Windows configuration, managed by [chezmoi](https://www.chezmoi.io/).
Choose the machine once during initialization. Configuration lives in `config/`.
Packages and global agent skills are installed with explicit commands.

## Setup

1. **Save existing settings.** If this machine already has Git, SSH or Claude
   settings, [back them up before the first apply](./docs/setting-up-a-machine.md#preserve-existing-configuration).

2. **Install chezmoi.** On macOS, install Git and Homebrew, then run
   `brew install chezmoi`. On Windows, install Git for Windows, then run
   `winget install --id twpayne.chezmoi -e`. With Git installed,
   [prepare the Windows Git and SSH includes](./docs/setting-up-a-machine.md#windows)
   for your identity, signing and host settings.

3. **Initialize the checkout.** Run `chezmoi cd` to open a shell in the
   standard chezmoi checkout. Run the following command at the new prompt.

   ```sh
   chezmoi init https://github.com/axross/dotfiles.git
   ```

   Choose `axmb` for the private Mac, `pbmb` for the work Mac or `axpc` for
   Windows. Chezmoi saves this choice for future runs. If you picked the wrong
   machine, run `chezmoi init --prompt` to choose again. Use `exit` to leave the
   checkout shell.

4. **Check the file list before the first apply.** Run `chezmoi managed --include files`
   and compare the paths with the [deployment inventory](./docs/profiles.md#deployed-files).
   Expect 16 files on macOS and 12 on Windows. macOS also creates
   `~/Repositories`. Its source `.keep` stays in Git.

5. **[Preview and apply the configuration](#apply-dotfiles-to-a-machine).**
   Once it matches, set up a new machine’s tools with [Install tools and global skills](./docs/setting-up-a-machine.md#install-tools-and-global-skills).

## Apply dotfiles to a machine

Chezmoi reads the files and templates in the local checkout's `config/` directory
and writes the selected machine's settings to your home directory.

1. **Check for edits on this machine** before pulling changes from GitHub.
   Run `chezmoi diff`. If you want to keep edits made at home,
   [bring them into the checkout](#bring-machine-changes-back-into-dotfiles)
   and commit them before pulling. If `XDG_STATE_HOME` is set and you changed
   global skills, also [compare and record the CLI's active lockfile](./docs/agent-skills/managing-skills.md#record-a-global-lockfile).
   Changes to that file do not appear in `chezmoi diff`.

2. **Get changes from GitHub** with `chezmoi git -- pull --ff-only`. Skip this
   step on first setup or if you only want to apply a local source edit.
   If both checkouts have new commits, the pull stops. Run `chezmoi cd` and
   reconcile the commits with Git, keeping the intended changes from both
   machines before continuing.

3. **Preview the changes** with `chezmoi diff`. It shows what an apply would
   change in your home directory. Check any unexpected removals before applying.

4. **Apply and verify** once the preview matches what you want.

   ```sh
   chezmoi apply -v
   chezmoi verify
   chezmoi diff
   ```

   A successful `verify` and an empty final `diff` mean the managed files match.

## Bring machine changes back into dotfiles

When you or an application edits a file in your home directory, the change
stays on that machine until you bring it into the checkout. Run `chezmoi diff`
before applying again. In this diff, removed lines are in your home file and
added lines are what chezmoi would write. If both versions contain edits you
want, use `chezmoi edit` to combine them in the source, then preview again.

| What changed at home | How to keep the change |
| --- | --- |
| A managed file copied as-is, such as the global Git ignore file | If you want the entire home version, run `chezmoi re-add "$HOME/.gitignore_global"`. This replaces the source file with the home copy. |
| A file generated from a template, such as `~/mise.toml` | Run `chezmoi edit "$HOME/mise.toml"` and make the intended edit in the shared or machine-specific part of the template. Check the result with `chezmoi diff "$HOME/mise.toml"`. |
| A new file you want to manage | Run `chezmoi add` with the file's path after checking that its contents belong in this public repository. For a machine-specific file, limit its targets in `config/.chezmoiignore`. Update the [deployment inventory](./docs/profiles.md#deployed-files) and the file counts in this README and `AGENTS.md`. |
| The global skill lockfile | Follow [Record a global lockfile](./docs/agent-skills/managing-skills.md#record-a-global-lockfile) to copy the CLI-generated JSON into the current machine's source file. |

Both `~/.agents/AGENTS.md` and `~/.codex/AGENTS.md` use the same agreement.
To keep an edit from either copy, put it in the shared template with
`chezmoi edit "$HOME/.agents/AGENTS.md"`.

On Windows, keep private Git and SSH settings in `~/.gitconfig.local` and
`~/.ssh/config.local`.

Run `chezmoi diff` on this machine after editing the source. Once the preview
matches what you want, run `chezmoi apply -v` and `chezmoi verify`. This updates
both copies of the shared agreement even if you edited only one at home.

To share the change, run `chezmoi cd`, check `git status` and stage the intended
source files. Review `git diff --cached` before you commit and push. On each
other machine, follow [Apply dotfiles to a machine](#apply-dotfiles-to-a-machine).

## Documentation

- [Machines and source layout](./docs/profiles.md) — machine selection, templates and deployed paths.
- [Installation](./docs/installation/index.md) — applying configuration and running package commands.
- [Agent skills](./docs/agent-skills/index.md) — global and project sets and their lockfiles.
- [Agent agreement](./AGENTS.md) — contributor workflow and verification.
- [Documentation index](./docs/index.md) — every procedure and design reference.
