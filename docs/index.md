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
- [Claude Code uses its fullscreen renderer on every machine](./claude-code-tui.md) — which renderer Claude Code starts, why, the Windows repaint variable and the risk for child sessions there.
- [Claude Code's terminal UI comes from the tui-panes mod](./claude-code-mod.md) — the status bar, tool cards, side panel, drawer and pill, their keys, what the mod reads and runs, and what a failure looks like.
- [Codex uses its fullscreen TUI on every machine](./codex-tui.md) — which TUI Codex starts, why the configuration manages neither TUI key, how `/tui` and an apply interact, and the managed terminal title.
- [Installation](./installation/index.md) — apply configuration, manage Homebrew, [WinGet](./installation/winget.md), mise and the [Android SDK](./installation/android-sdk.md), run [Simlock on the Macs](./installation/simlock.md), or update packages.
- [Agent usage telemetry](./agent-usage-telemetry.md) — what the private machines and the Claude CI review send to Grafana Cloud about Claude Code and Codex, and how to set it up, check it and remove it.

## Changing the repository

- [Contributing](./contributing/index.md) — make, verify and deliver a change, configure a coding agent and place a documentation change.
- [Governance](./governance/index.md) — determine who may authorize an action, when to stop and what requires fresh approval.
- [Operations](./operations/index.md) — run, verify or recover the pull request review workflow, its secrets and its variables.

## Common questions

- [Set up a new machine](./setting-up-a-machine.md#initialize-and-apply)
- [Find which files a machine receives](./profiles.md#deployed-files)
- [Find out why Claude Code uses its fullscreen renderer on every machine](./claude-code-tui.md)
- [Find out why Codex uses its fullscreen TUI on every machine](./codex-tui.md)
- [Open the Claude Code side panel and switch its tabs](./claude-code-mod.md#keys-and-panel)
- [Add a machine](./profiles.md#add-a-machine)
- [Find what agent usage data leaves a machine](./agent-usage-telemetry.md#what-leaves-the-machine)
- [Preview and apply a change from GitHub](../README.md#apply-dotfiles-to-a-machine)
- [Verify a configuration change in a scratch home](./contributing/testing/verification-commands.md#render-a-machine-in-a-scratch-home)
- [Select verification checks for the task](./contributing/testing/verification-commands.md#choose-checks-for-the-changed-surface)
- [Debug a template or a wrong file on one machine](./contributing/testing/debugging-configuration.md)
- [Deliver a change and select affected machines](./contributing/change-delivery.md)
- [Apply an integrated change to affected machines](./contributing/post-merge-application.md)
- [Record and release disposable-directory mise resources](./contributing/mise-resource-release.md)
- [Write a checkpoint](./contributing/ai-agents/run-state-checkpoints.md#write-a-checkpoint)
- [Resume an interrupted run](./contributing/ai-agents/resume-run.md#retrieve-state-on-resume)
- [Find who may merge, push or change settings](./governance/change-authority.md#authorizing-delivery-operations)
- [Switch, restore or record global agent skills](./contributing/ai-agents/install-skills.md)
- [Choose a home and OKF type for new documentation](./contributing/documentation.md#choose-the-owner)
- [Look up a project term](./glossary.md)

[Repository introduction](../README.md) · [Agent agreement](../AGENTS.md)
