---
type: "Procedure"
title: "Record and release mise resources"
description: "Record disposable-directory mise trust and newly installed versions during development, then release eligible resources at Release entry regardless of affected machines."
---

# Record and release mise resources

Use this guide during development when a run grants mise trust or runs a bare
`mise install` in a disposable directory of a trusted checkout. Preserve the
resource identities in [checkpoints](./ai-agents/run-state-checkpoints.md#write-a-checkpoint).
At Release entry, reconcile and release the recorded resources using the
procedure below, even when no machine is affected. Pre-PR work skips home
application, not resource recording; checkout-only integration skips home
application, not eligible resource release.

Machine application is a separate task under [Post-merge
application](./post-merge-application.md). Its apply-before-release ordering
still applies when the run's working branch is checked out in the configured
source checkout.

## Release the mise trust and versions a run recorded

A run that works in a disposable directory of a trusted checkout, as the
[procedure](../../config/dot_agents/docs/mise-disposable-directories.md.tmpl)
defines it, can leave mise trust and installed tool versions behind. The run
records them as created resources, and Release frees them in the order below.
The departure from Loop Engineering's Release a Finished Change is in
[the register entry](../governance/skill-exceptions/mise-trust-and-install-release.md).
The checkout has no root mise config yet, so until the maintainer adds and
trusts one no worktree of this repository passes the procedure's trusted-source
test, and the worktree record below stays empty. The worktree of a child or
independent session under
[Rex child sessions](./ai-agents/child-sessions.md) is outside the procedure and
outside this record.

**When to record resources.**

After granting mise trust or running a bare `mise install` in a disposable
directory of a trusted checkout, add the
[resource fields](./ai-agents/run-state-checkpoints.md#write-a-checkpoint)
at the next checkpoint and every subsequent one, and before stopping or
handing off. Record each worktree under the source checkout root where either action occurred, with its trusted
directories, and the versions the run's installs newly added. The run-wide
version list includes installs from outside-root worktrees, so Release's
`mise ls --prunable` check keeps a version whose worktree still exists. The ready
report names the mise trust and version records as created resources a later
Release will free or keep.

**Validate entries and handle outside-root worktrees.**

Use the checkpoint owner's field definitions and apply these rules:

- Release rejects a recorded entry that fails the procedure's strict entry form
  (including an absolute path, a `..` component, a leading `-` and shell
  metacharacters), or whose resolved path, symlinks followed, leaves its
  worktree.
- A worktree outside the source root is not written to run state, and is
  reported as kept in the completion report. Its versions still enter the
  run-wide list. If every recorded worktree is outside the root, Release drops the version at the first
  Release as kept in use, and nothing uninstalls it after that worktree is
  removed.

Before step 1, apply Loop Engineering's
[Release a Finished Change eligibility and resource conditions](../../.agents/skills/loop-engineering/references/phase-progression.md#release-a-finished-change),
subject to the [registered mise exception](../governance/skill-exceptions/mise-trust-and-install-release.md).
Establish eligibility from current state, including recorded identities,
remaining series dependencies and host limits; keep resources that do not
qualify.

Handle recorded processes and port forwards independently of worktree, trust
and version cleanup under those Loop Release conditions. Verify each recorded
identity and current eligibility, stop eligible run processes and remove
eligible port forwards even when a worktree is retained or untrust fails.
Keep and report anything that does not qualify. This cleanup does not authorize
removing a retained working copy or bypassing untrust.

For each eligible recorded worktree, proceed as follows:

1. Decide whether you will remove the worktree or it is already gone. If
   neither holds, keep the entry and skip steps 2–4 for that retained worktree.
2. Untrust the recorded directories as the procedure's Untrust step sets out.
   If untrust fails, keep the directory and its record, report the failure and
   skip steps 3–4 for that worktree.
3. Remove the eligible working copy only after untrust and the required process
   stops succeed; skip removal if the worktree is retained or already gone.
4. Run the procedure's Uninstall step over the whole version list after removal.
   Drop a version only when no recorded worktree remains, and never drop one
   kept for the maintainer.

A host-owned worktree is left to the host, as Release says. Its recorded trust
is cleaned up at a later Release entry, once the worktree is gone. The
procedure is a `.tmpl` file, so its steps have no rendered anchors; this
paragraph names them by their headings, Decide, Untrust, Remove, Uninstall and
Keep and report.
