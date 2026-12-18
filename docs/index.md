---
okf_version: "0.3"
title: "Dotfiles documentation"
description: "Apply macOS and Windows configuration with chezmoi, install packages explicitly, and make, verify and deliver a change to the repository."
---

# Dotfiles documentation

Choose the question you need to answer. Each subject index links to its current sources.

## Using the configuration

- [Setting up a machine](./setting-up-a-machine.md) — install chezmoi, select the machine, apply settings and install tools and skills.
- [Machines and source layout](./profiles.md) — find a deployed file, understand templates and add a machine.
- [Claude Code's TUI inside and outside Rex](./claude-code-tui.md) — which renderer Claude Code starts on each machine, why Rex gets the classic one, and the launch paths and Windows Rex server step that decide it.
- [Codex starts inline on every machine](./codex-tui.md) — which TUI Codex starts, why it is inline everywhere, and what that does not cover.
- [Installation](./installation/index.md) — apply configuration, manage Homebrew, [WinGet](./installation/winget.md) and mise, or update packages.

## Changing the repository

- [Contributing](./contributing/index.md) — make, verify and deliver a change, configure a coding agent and place a documentation change.
- [Governance](./governance/index.md) — determine who may authorize an action, when to stop and what requires fresh approval.
- [Operations](./operations/index.md) — run, verify or recover the pull request review workflow and its secrets.

## Common questions

- [Set up a new machine](./setting-up-a-machine.md#initialize-and-apply)
- [Find which files a machine receives](./profiles.md#deployed-files)
- [Find out why Claude Code is classic inside Rex and fullscreen elsewhere](./claude-code-tui.md)
- [Find out why Codex starts inline on every machine](./codex-tui.md)
- [Add a machine](./profiles.md#add-a-machine)
- [Preview and apply a change from GitHub](../README.md#apply-dotfiles-to-a-machine)
- [Verify a configuration change in a scratch home](./contributing/testing/verification-commands.md#render-a-machine-in-a-scratch-home)
- [Verify agreement text and rendered guide scripts](./contributing/testing/agreement-checks.md)
- [Verify mobile-device procedures and restoration](./contributing/testing/mobile-device-checks.md)
- [Validate a clean deployed guide collection](./contributing/testing/deployed-guide-checks.md)
- [Debug a template or a wrong file on one machine](./contributing/testing/debugging-configuration.md)
- [Deliver a change and select affected machines](./contributing/change-delivery.md)
- [Apply an integrated change to affected machines](./contributing/post-merge-application.md)
- [Record and release disposable-directory mise resources](./contributing/mise-resource-release.md)
- [Write a checkpoint](./contributing/ai-agents/run-state-checkpoints.md#write-a-checkpoint)
- [Resume an interrupted run](./contributing/ai-agents/resume-run.md#retrieve-state-on-resume)
- [Find who may merge, push or change settings](./governance/change-authority.md#authorizing-delivery-operations)
- [Restore or record global agent skills](./contributing/ai-agents/install-skills.md)
- [Choose a home and OKF type for new documentation](./contributing/documentation.md#choose-the-owner)
- [Look up a project term](./glossary.md)

[Repository introduction](../README.md) · [Agent agreement](../AGENTS.md)
