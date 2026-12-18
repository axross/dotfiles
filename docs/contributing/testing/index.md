# Testing and verification

Render configuration in a scratch home for each affected machine. For review automation, use the [local workflow checks](../../operations/ci/claude-review-adapter.md#checking-the-workflow).

- [Verification commands](./verification-commands.md) — choose checks for the changed surface, run the scratch-home render, [remove scratch directories](./verification-commands.md#remove-a-scratch-directory) and report what ran.
- [Agreement checks](./agreement-checks.md) — shared agreement text, privacy, sizes, shared Mac text checks and rendered guide script syntax.
- [Mobile-device checks](./mobile-device-checks.md) — mobile-specific exercises and ordered device restoration; also requires shared agreement checks.
- [Deployed guide checks](./deployed-guide-checks.md) — validate each clean applied guide collection independently and trace its callers.
- [Debugging a configuration change](./debugging-configuration.md) — reproduce a failure in a scratch home, inspect template data and rendered output, and tell substituted-OS renders from native Windows evidence.
- [Compare two revisions](./debugging-configuration.md#compare-two-revisions) — render both sides of a change for each machine to see which machines it affects.
