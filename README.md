# dotfiles

My macOS and Windows configuration, managed by [chezmoi](https://www.chezmoi.io/). Configuration lives in `config/`. Packages and global agent skills are installed with explicit commands.

On `axmb`, ask Claude Code or Codex to “keep coordinating this repository from now on” to use `work-coordination`. A request for a single summary leaves the conversation in its usual role.

In Claude Code you can also type `/coord` followed by a scope and an optional first task. A scope covers a topic or one or more repositories. You can include both. [Check the command and see examples](./docs/contributing/ai-agents/skill-sets.md#ongoing-coordination-on-axmb).

If you used the old `pm` command, [move continuing conversations before retiring it](./docs/installation/install-command.md#retire-pm-on-axmb).

## Set up a new machine

Work through these steps in order:

1. **Save existing settings.**

   If this machine already has Git, SSH, Claude or Codex settings, or a PowerShell profile, [back them up before the first apply](./docs/setting-up-a-machine.md#preserve-existing-configuration).

2. **Install chezmoi.**

   On macOS, install Homebrew, then install chezmoi:

   ```sh
   brew install chezmoi
   ```

   On Windows, install Git for Windows and chezmoi:

   ```powershell
   winget install --id Git.Git -e
   winget install --id twpayne.chezmoi -e
   ```

3. **Initialize the checkout.**

   Run `chezmoi cd` to open a shell in the standard chezmoi checkout:

   ```sh
   chezmoi cd
   ```

   Run `chezmoi init` with this repository URL to set up:

   ```sh
   chezmoi init https://github.com/axross/dotfiles.git
   ```

   Choose the appropriate machine for the device. chezmoi saves this choice for future runs. If you picked the wrong machine, run `chezmoi init --prompt` to choose again.

4. **Check the file list before the first apply.**

   Run `chezmoi managed --include files` and compare the paths with the [deployment inventory](./docs/profiles.md#deployed-files).

5. **[Preview and apply the configuration](#apply-dotfiles-to-a-machine).**

   Once it matches, set up a new machine’s tools with [Install tools and global skills](./docs/setting-up-a-machine.md#install-tools-and-global-skills).

## Apply dotfiles to a machine

chezmoi reads the files and templates in the local checkout's `config/` directory and writes the selected machine's settings to your home directory.

These steps are for a person applying by hand. An agent applies only a merged change, under [Post-merge application](./docs/contributing/post-merge-application.md).

Claude Code and Codex may stay open. Use a private local terminal outside agent
logs for the full preview. Before an apply that can write either settings file,
follow [the common snapshot and comparison procedure](./docs/installation/install-command.md#apply-settings-while-clients-are-running).
Stop if private inspection is unavailable. Work through these steps; on first
setup, or to apply only a local source edit, skip to step 3:

1. **Check for edits on this machine.**

   Before pulling, [inspect the preview privately](./docs/installation/install-command.md#privately-preview-codex-configuration)
   with the checkout on `main` (step 2 says how to get there):

   ```sh
   chezmoi diff
   ```

   On a working branch, the diff mixes that branch's unmerged edits with edits made at home, and you cannot tell them apart. If you want to keep edits made at home, [bring them into the checkout](#bring-machine-changes-back-into-dotfiles) and commit them before pulling.

   The diff should print nothing before you pull, so that the diff in step 3 comes from the pull alone. The one exception is the lockfile the global skills CLI already wrote, including one that an interrupted [switch of the global skills](./docs/contributing/ai-agents/install-skills.md#switch-a-machines-global-skills) left; [Update the managed checkout](./docs/contributing/post-merge-application.md#update-the-managed-checkout) says when `.agents/.skill-lock.json` may differ. In its commands, use `origin/main` in place of the commit, after `chezmoi git -- fetch`.

   If `XDG_STATE_HOME` is set and you changed global skills, also [compare and record the CLI's active lockfile](./docs/contributing/ai-agents/install-skills.md#record-a-global-lockfile). Changes to that file do not appear in `chezmoi diff`.

2. **Get changes from GitHub.**

   Check that the checkout is clean and on `main` tracking `origin/main`:

   ```sh
   chezmoi git -- status -sb
   ```

   If the tree is not clean, stop. If a working branch is checked out, switch to `main`:

   ```sh
   chezmoi git -- switch main
   ```

   Note the commit that the first command prints, because [going back from a failed switch of the global skills](./docs/contributing/ai-agents/install-skills.md#go-back) needs it. Then pull the changes:

   ```sh
   chezmoi git -- rev-parse HEAD
   chezmoi git -- pull --ff-only
   ```

   If both checkouts have new commits, the pull stops. Run `chezmoi cd` and reconcile the commits with Git, keeping the intended changes from both machines before continuing.

3. **Preview the changes.**

   After the pull or on first setup, [prepare one settings file at a time](./docs/installation/install-command.md#back-up-settings-before-writing).
   Back up, render and save the first file's variables before starting the
   second. Once both are ready, review the [private preview](./docs/installation/install-command.md#snapshot-and-preview):

   ```sh
   chezmoi diff
   ```

   Check any unexpected removals before applying. When the preview adds Simlock's files on a Mac, first do
   [the checks before their first apply](./docs/installation/simlock.md#before-the-first-apply-on-a-mac).
   A Mac that still has Simlock's old login service follows
   [Switch a Mac](./docs/installation/simlock.md#switch-a-mac) instead, which has steps before the apply.

   On `axmb`, [check for a local command before adopting `/coord`](./docs/contributing/ai-agents/skill-sets.md#check-for-a-local-command-before-adopting-coord)
   only for first adoption, including retries.

4. **Apply and verify.**

   Except on first setup, first compare the installed skills with those recorded
   at the commit you are applying, also when there was nothing to pull. Follow
   [Switch a machine's global skills](./docs/contributing/ai-agents/install-skills.md#switch-a-machines-global-skills):
   define its commands and run the comparison. When it lists a skill to install
   or remove, use its steps 2 to 6 in place of the apply below, comparing the
   affected settings immediately before and after each write in the switch.
   When it reports only
   that the lockfile's bytes differ, run its step 5 before the apply below.
   Follow the host's [loading checks](./docs/contributing/ai-agents/install-skills.md#verify-the-skill-loaded-in-the-current-session)
   for updated skills and agreement text. File application itself needs no
   restart.

   Once the preview matches what you want,
   [compare the destination immediately before apply](./docs/installation/install-command.md#compare-immediately-before-apply).
   On changed input, stop and repeat the snapshot and preview. Run the one apply
   for this procedure.

   ```sh
   chezmoi apply
   ```

   Immediately [compare both settings files with their saved expected output and
   check access](./docs/installation/install-command.md#verify-immediately-after-apply).
   Stop on any failure before running the final checks.

   ```sh
   chezmoi verify
   chezmoi diff
   ```

   A successful `verify` and an empty final `diff` mean the managed files match.
   Keep the recovery copies until you accept the result. A disk update does not
   establish that either running client has loaded every change.

## Bring machine changes back into dotfiles

When you or an application edits a file in your home directory, the change stays on that machine until you bring it into the checkout.
Each apply replaces the entire Codex `mcp_servers.rex-sessions` table, including its tool approvals.
Other integrations and approval state stay local. Follow [editing Codex configuration](./docs/installation/install-command.md#edit-codex-configuration)
before changing public preferences. Before viewing a diff,
follow [the private preview requirements](./docs/installation/install-command.md#privately-preview-codex-configuration).
Inspecting alone needs no backup. Before a later apply, prepare the settings
snapshots and expected outputs with the common procedure. Work through these steps:

1. **Find what changed at home.**

   Run `chezmoi diff` before applying again:

   ```sh
   chezmoi diff
   ```

   In this diff, removed lines are in your home file and added lines are what chezmoi would write.

2. **Bring the change into the source.**

   Keep the change according to what changed at home:

   | What changed at home | How to keep the change |
   | --- | --- |
   | A managed file copied as-is, such as the global Git ignore file | To keep the entire home version, run `chezmoi re-add "$HOME/.gitignore_global"`; this replaces the source file. |
   | A file generated from a template, such as `~/.config/mise/config.toml` | Run `chezmoi edit "$HOME/.config/mise/config.toml"` to edit the shared or machine-specific part of the template. Check the result with `chezmoi diff "$HOME/.config/mise/config.toml"`. |
   | A new file you want to manage | After checking that its contents belong in this public repository, run `chezmoi add` with its path, and limit a machine-specific file's targets in `config/.chezmoiignore`. Update the deployment inventory and every place that quotes the managed-file counts, as [Placing a documentation change](./docs/contributing/documentation.md#a-document-is-corrected-by-the-change-that-made-it-wrong) lists them. |
   | A PowerShell profile on Windows | Make the change in `config/.powershell/profile.ps1`, which both profiles include. `chezmoi edit` of a profile opens only its one-line include template, and `re-add` skips templates. Check the result with `chezmoi diff`. |
   | Codex preferences or local state | Edit the shared modifier templates for public preferences and the managed `mcp_servers.rex-sessions` table. Keep other integrations and approvals local. Never add or re-add the live TOML. Follow [the Codex editing guide](./docs/installation/install-command.md#edit-codex-configuration). |
   | The global skill lockfile | Follow [Record a global lockfile](./docs/contributing/ai-agents/install-skills.md#record-a-global-lockfile) to copy the CLI-generated JSON into the current machine's source file, then commit it on a working branch before the next step, which compares the installed skills with the committed record. |

   If both versions contain edits you want, use `chezmoi edit` to combine them in the source, then preview again.

   `~/.agents/AGENTS.md` and `~/.codex/AGENTS.md` share one agreement. To keep an edit from either copy, put it in the shared template with `chezmoi edit "$HOME/.agents/AGENTS.md"`; the next apply updates both copies.

   On Windows, keep private Git and SSH settings in `~/.gitconfig.local` and `~/.ssh/config.local`, as [Windows setup](./docs/setting-up-a-machine.md#windows) describes.

3. **Preview and apply.**

   After editing the source, preview and apply from step 3 of [Apply dotfiles to a machine](#apply-dotfiles-to-a-machine).

4. **Share the change.**

   To share the change, open a pull request from a working branch and, after the merge, apply it on each affected machine, as [Change delivery](./docs/contributing/change-delivery.md) and
   [Post-merge application](./docs/contributing/post-merge-application.md) describe.

## Development

Choose the guides for the work at hand, combining the applicable routes when several surfaces change:

- For an agent session, start with the [contributor agreement](./AGENTS.md); in Claude Code, also follow [CLAUDE.md](./CLAUDE.md).
- After integration, use [Post-merge application](./docs/contributing/post-merge-application.md) only for affected machines; checkout-only changes skip application.
- For disposable-directory mise work, follow [resource recording and release](./docs/contributing/mise-resource-release.md), even when no machine is affected.
- To record run state, use [Write a checkpoint](./docs/contributing/ai-agents/run-state-checkpoints.md#write-a-checkpoint).
- Before assigning or implementing resumed or expanded work, use [Resume a development run](./docs/contributing/ai-agents/resume-run.md).
- For any change, follow [Change delivery](./docs/contributing/change-delivery.md) and select checks from [Verification commands](./docs/contributing/testing/verification-commands.md).
- For checkout-only documentation, read [Documentation maintenance](./docs/contributing/documentation.md). Configuration rendering and home application are skippable when no deployed surface changes.
- For deployed configuration, read [Configuration safeguards](./docs/contributing/configuration-safety.md) and [Machines and source layout](./docs/profiles.md). Use [Debugging configuration](./docs/contributing/testing/debugging-configuration.md) to investigate rendered files.
- For host startup, settings or hooks, read [Agent sessions](./docs/contributing/ai-agents/sessions.md).
- For role assignments or definitions, read [Project subagents](./docs/contributing/ai-agents/subagents.md).
- For review, read [Review policy](./REVIEW.md).
- For delivery or post-merge operations, follow the phase routes in [Contributor navigation](./docs/contributing/index.md).

## Documentation

Start from these references:

- [Machines and source layout](./docs/profiles.md) — machine selection, templates and deployed paths.
- [Installation](./docs/installation/index.md) — applying configuration and running package commands.
- [Agent skills](./docs/contributing/ai-agents/skill-sets.md) — global and project sets and their lockfiles.
- [Documentation index](./docs/index.md) — every procedure and design reference.
