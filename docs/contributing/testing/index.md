# Testing and verification

Render configuration in a scratch home for each affected machine. For review automation, use the [local workflow checks](../../operations/ci/claude-review-adapter.md#checking-the-workflow).

- [Verification commands](./verification-commands.md) — choose checks for the changed surface, run the scratch-home render, [remove scratch directories](./verification-commands.md#remove-a-scratch-directory) and report what ran.
- [Agreement checks](./agreement-checks.md) — shared agreement text, privacy, sizes, the per-host visual-deliverables separation, shared Mac text checks, rendered guide script syntax and blocked-step question cases.
- [Mobile-device checks](./mobile-device-checks.md) — mobile-specific exercises and ordered device restoration; also requires shared agreement checks.
- [Deployed guide checks](./deployed-guide-checks.md) — validate each clean applied guide collection independently and trace its callers.
- [Deployment checks](./deployment-checks.md) — check deployed inventory and lockfile bytes. Verify machine selection and macOS exclusions. Inspect source attributes. Check the Claude Code `/coord` menu on `axmb`.
- [Windows checks](./windows-checks.md) — check Windows exclusions, PowerShell profiles and native Windows behavior.
- [Tool checks](./tool-checks.md) — check rendered TOML, mise definitions, agent-device launchers, the telemetry configuration, the Simlock configuration and Git and SSH identity.
- [Codex checks](./codex-checks.md) — check Codex preferences and local state using private synthetic scratch inputs.
- [Claude checks](./claude-checks.md) — check rendered Claude settings, the session-start hook, the monthly budget script and the tui-panes, agent-usage and rex-sessions mods in isolated state.
- [Skill checks](./skill-checks.md) — check global and project skill inventories, links and generated lockfiles.
- [Debugging a configuration change](./debugging-configuration.md) — reproduce a failure in a scratch home, inspect template data and rendered output, and tell substituted-OS renders from native Windows evidence.
- [Compare two revisions](./debugging-configuration.md#compare-two-revisions) — render both sides of a change for each machine to see which machines it affects.
