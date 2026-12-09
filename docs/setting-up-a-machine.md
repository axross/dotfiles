---
type: Procedure
title: Setting up a machine
description: Prepare a Mac, name its profile and run ./install for the first time, including the one-time migration of an old skills directory.
---

# Setting up a machine

The machine's owner runs this procedure in a terminal on the Mac being set
up. It needs an administrator account, because Homebrew and some casks ask
for the account password through `sudo`.

## Prerequisites

`./install` runs dotbot with the first `python3` on `PATH`, clones its submodule with
`git`, and expects Homebrew to exist before it installs packages. Install the
Xcode Command Line Tools and Homebrew first:

```sh
xcode-select --install
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

The Homebrew command is the one published on [brew.sh](https://brew.sh/).
The [homebrew plugin](./installation/homebrew.md#when-homebrew-is-missing) can
run it instead, but this repository leaves that option off.

The [skills directive](./installation/skills.md) installs from private
repositories: [`axross/secret-skills`](https://github.com/axross/secret-skills)
on every profile, and on the work profile one more, listed under
[upstreams](./agent-skills/skill-sets.md#upstreams). Authenticate Git to
GitHub before the first run, or expect that directive to fail.

## Install

1. Clone the repository and enter it.
2. Name the machine's [profile](./profiles.md), `axmb` or `pbmb`:

   ```sh
   printf 'axmb\n' > ~/.dotfiles-profile
   ```

3. Run the installer:

   ```sh
   ./install
   ```

`./install` links the configuration files, then installs the Homebrew
packages, mise tools and agent skills. [The install command](./installation/install-command.md)
describes each stage and the options that skip some of them.

## Check the result

The run succeeded when its last line reads `All tasks executed successfully`
and the exit status is 0. Open a new shell so that `~/.zshrc` and
`~/.zshenv` take effect.

## Recover from a failure

- **`error: …/.dotfiles-profile is missing or invalid (got '…')`, `names a shared directory under config/`, or `has no link block for profile`.** Nothing was linked. Write a profile name that has a `- link:` block in `install.conf.yaml`, or [add a profile](./profiles.md#adding-a-profile), then run `./install` again.
- **`error: profile '…' links to files that do not exist`.** Nothing was linked. Restore the listed files under `config/<profile>/`, or correct their `path:` in `install.conf.yaml`, then run `./install` again.
- **A package directive failed.** The links are already in place, because the package directives run after them. Read the failed command in the output, fix its cause (for example, GitHub access for a private skill upstream) and run `./install` again. Every stage is idempotent.
- **`~/.agents/skills` cannot be linked because it is a real directory.** This happens on a machine set up before skill bodies moved into this repository. Move its contents in once, then run `./install` again:

  ```sh
  mkdir -p config/universal/agents/skills
  mv ~/.agents/skills/* config/universal/agents/skills/
  rm -f ~/.agents/skills/.DS_Store && rmdir ~/.agents/skills
  ./install
  ```

- **`~/.claude/skills/*` dangle after updating a checkout from before the `config/` layout.** The skill bodies are still in the old, now unignored `agents/skills/`, and `~/.agents/skills` points at the new, empty directory. Move them once and relink:

  ```sh
  mkdir -p config/universal/agents/skills
  mv agents/skills/* config/universal/agents/skills/ && rmdir agents/skills agents
  ./install --only create link
  ```
