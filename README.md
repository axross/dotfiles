# dotfiles

My macOS and Windows configuration, managed by [chezmoi](https://www.chezmoi.io/).
Choose the machine once during initialization. Configuration lives in `config/`.
Packages and global agent skills are installed with explicit commands.

## Setup

1. **Save existing settings.** If this machine already has Git, SSH or Claude
   settings, or a PowerShell profile, [back them up before the first apply](./docs/setting-up-a-machine.md#preserve-existing-configuration).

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
   Expect 16 files on macOS and 15 on Windows. macOS also creates
   `~/Repositories`. Its source `.keep` stays in Git.

5. **[Preview and apply the configuration](#apply-dotfiles-to-a-machine).**
   Once it matches, set up a new machine’s tools with [Install tools and global skills](./docs/setting-up-a-machine.md#install-tools-and-global-skills).

## Apply dotfiles to a machine

Chezmoi reads the files and templates in the local checkout's `config/` directory
and writes the selected machine's settings to your home directory.

1. **Check for edits on this machine** before pulling changes from GitHub.
   Run `chezmoi diff` with the checkout on `main` (step 2 says how to get
   there); on a working branch the diff mixes that branch's unmerged edits with
   edits made at home, and you cannot tell them apart. If you want to keep edits made at home,
   [bring them into the checkout](#bring-machine-changes-back-into-dotfiles)
   and commit them before pulling. If `XDG_STATE_HOME` is set and you changed
   global skills, also [compare and record the CLI's active lockfile](./docs/contributing/ai-agents/install-skills.md#record-a-global-lockfile).
   Changes to that file do not appear in `chezmoi diff`. When you are about to
   pull, `chezmoi diff` on `main` should print nothing, so that the diff in step 3 comes
   from the pull alone. The one exception is the lockfile the global skills CLI
   already wrote: [Apply on the run's own machine](./docs/contributing/change-delivery.md#apply-on-the-runs-own-machine)
   says when `.agents/.skill-lock.json` may differ before the pull.

2. **Get changes from GitHub.** This step is only for pulling changes from
   GitHub; skip all of it on first setup or if you only want to apply a local
   source edit, which may leave the checkout on a working branch with
   uncommitted edits. To pull, run `chezmoi git -- status -sb`; the checkout
   must be clean and on `main` tracking `origin/main`. If a working branch is
   checked out, run `chezmoi git -- switch main` once its tree is clean, and stop
   if it is not. Then run `chezmoi git -- pull --ff-only`. If both checkouts
   have new commits, the pull stops. Run `chezmoi cd` and reconcile the commits
   with Git, keeping the intended changes from both machines before continuing.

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
| A file generated from a template, such as `~/.config/mise/config.toml` | Run `chezmoi edit "$HOME/.config/mise/config.toml"` and make the intended edit in the shared or machine-specific part of the template. Check the result with `chezmoi diff "$HOME/.config/mise/config.toml"`. |
| A new file you want to manage | Run `chezmoi add` with the file's path after checking that its contents belong in this public repository. For a machine-specific file, limit its targets in `config/.chezmoiignore`. Update the [deployment inventory](./docs/profiles.md#deployed-files), the file counts in [Verification commands](./docs/contributing/testing/verification-commands.md) and step 4 of [Setup](#setup). |
| A PowerShell profile on Windows | Make the change in `config/.powershell/profile.ps1`, which both profiles include. `chezmoi edit` of a profile opens only its one-line include template, and `re-add` skips templates. Check the result with `chezmoi diff`. |
| The global skill lockfile | Follow [Record a global lockfile](./docs/contributing/ai-agents/install-skills.md#record-a-global-lockfile) to copy the CLI-generated JSON into the current machine's source file. |

Both `~/.agents/AGENTS.md` and `~/.codex/AGENTS.md` use the same agreement.
To keep an edit from either copy, put it in the shared template with
`chezmoi edit "$HOME/.agents/AGENTS.md"`.

On Windows, keep private Git and SSH settings in `~/.gitconfig.local` and
`~/.ssh/config.local`.

Run `chezmoi diff` on this machine after editing the source. Once the preview
matches what you want, run `chezmoi apply -v` and `chezmoi verify`. This updates
both copies of the shared agreement even if you edited only one at home.

To share the change, run `chezmoi cd`, check `git status` and stage the intended
source files on a working branch named as
[Branches and Merging](./docs/governance/change-authority.md#branches-and-merging)
requires. Review `git diff --cached` before you commit, push the branch and
open a pull request; `main` takes changes only through a merged pull request.
After the merge, on each affected machine, follow
[Apply dotfiles to a machine](#apply-dotfiles-to-a-machine).

## Development

Agent sessions and people change this repository the same way: a tracking
issue with an approved plan, a working branch, verification in a scratch home,
a draft pull request, a post-push review, and the maintainer's merge, followed
by applying the change on each affected machine. Read these guides before
making a change:

- [Contributor agreement](./AGENTS.md) — working rules for agent sessions.
- [Change delivery](./docs/contributing/change-delivery.md) — plan, verify,
  review and deliver a change, then apply it after the merge.
- [Verification commands](./docs/contributing/testing/verification-commands.md)
  — the checks for each changed surface, run against a scratch home.
- [Debugging configuration](./docs/contributing/testing/debugging-configuration.md)
  — reproduce and inspect a rendered file without touching a real home.
- [Agent sessions](./docs/contributing/ai-agents/sessions.md) — settings, hooks
  and the `investigator`, `implementer` and `reviewer` subagents.
- [Review policy](./REVIEW.md) — what every review of this repository checks.

## Documentation

- [Machines and source layout](./docs/profiles.md) — machine selection, templates and deployed paths.
- [Installation](./docs/installation/index.md) — applying configuration and running package commands.
- [Agent skills](./docs/contributing/ai-agents/skill-sets.md) — global and project sets and their lockfiles.
- [Agent agreement](./AGENTS.md) — contributor workflow and agent rules.
- [Documentation index](./docs/index.md) — every procedure and design reference.
