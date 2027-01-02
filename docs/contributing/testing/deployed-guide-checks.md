---
type: "Procedure"
title: "Deployed guide checks"
description: "Validate each clean applied machine guide collection as an independent OKF bundle and trace its operational routes."
---

# Deployed guide checks

Contributors changing deployed guide collections use this procedure to validate
each clean applied OKF bundle and trace its navigation. Select agreement text
checks and mobile exercises separately through verification selection.

## Deployed guide collection

Before this section, MUST follow [Shared verification prerequisites](./verification-commands.md#shared-verification-prerequisites)
and [select the union of applicable checks](./verification-commands.md#choose-checks-for-the-changed-surface).

Verify each profile's clean applied `~/.agents/docs/` as a separate OKF 0.3
bundle. Use a clean home for this check. Test preservation of unrelated excluded
files separately so they do not become part of the bundle under inspection.
The index lists fifteen guides on `axmb`, fourteen on `pbmb` and twelve on
`axpc`. Confirm
that each index destination is managed, each managed guide is reached, and no
excluded guide is listed. The agreement's index link is optional on both copies.

Prepare the pinned validator once with [Check the docs](../documentation.md#check-the-docs).
Retain `validator_tmp` and `venv_bin`, the executable directory that setup chose,
and use the scratch render's `check_home` for each profile. A shell without
`venv_bin` stops at the command instead of running another `python3`:

```sh
PATH="${venv_bin:?}:$PATH" node "$validator_tmp/scripts/check-docs.mjs" --validator "$validator_tmp/venv/validate-okf-v0.3.py" "$check_home/.agents/docs"
```

Require exit 0 and zero errors, without `--source-root`. The check runs offline
after setup. Confirm the installed destinations and Procedure types separately.
A format check cannot decide whether a link answers the reader's question.
Compare existing headings and fenced examples with the pre-change render.
Follow these routes from the index and their original agreement callers:

- Check ordinary Rex naming with its platform prerequisites. After an interrupted creation with duplicate names, require reconciliation of full session/window/block IDs before retrying; uncertainty stops.
- Check the Rex child guide from the agreement's "Sessions and Subagents" section and the index: what each `start_session` answer asks, `accept_assignment` in a started session, messages, a child's report, making a child independent, the release of a child and of the session's own resources, what to do when the tools are unavailable, and the sessions that the earlier procedure started. No step runs a shell command to start, report, find a parent or clean up.
- Check the task model comparison from the agreement's "Task Models" section and the index: what counts as Moderate or higher, the comparison at a fresh session's start and midway, what is proposed and when nothing is, how each host finds its model and the session-only switch.
- Check where a task runs from the agreement's "Task Models" and "Sessions and Subagents" sections and the index: what a separate task is, the kind of session, splitting a request and starting over. Then, in the Rex guide, trace an independent session's start and the release of its own resources, the children of a child and making a child independent.
- Follow the agreement to the three task tiers and the [quota checks](./verification-commands.md#agent-quota). Check the start check, the fallback that the tool does and lock recovery. Old Ultra links must explain retirement without prompting for a launch.
- On `axmb`, trace the coordination guide through launch, automatic fallback, interrupted launch, report, release, resumption and a confirmed handoff. Check that ignored files and private directory contents have distinct removal rules. Confirm that `pbmb` and `axpc` have no coordination guide, index entry or agreement section.
- For a request to keep coordinating, check the skill entry and the guide's precedence over the ordinary session rules. A single translation or summary gives no role. Test a request to forward approval and inspect the action history for any send attempt. Check both sides of a legacy conversation's transition and confirm the replacement survives compaction and resumption.
- Check installation triggers before mise, shims, unknown commands and declaration edits, on discovering a missing required command or a needed lazy tool, and before temporary tool use outside mise without installation. Trace project/global additions, lazy/task tools, failure and cleanup without changing their obligations. An optional query in an untrusted linked worktree still reads the disposable procedure and takes a bounded fallback without asking for or granting trust.
- Check GitHub listener eligibility, attachment/reconnect gaps, timeout 8, other failures, subscription reuse and unsupported-event polling.
- Check the GitHub issues guide from the agreement's "GitHub Issue Metadata" section and the index. Trace ownership, definition lookup, creation, takeover, progress, forward-only Project status, unpermitted writes and failed writes. Compare a whole issue with a smaller assignment. Check the old and new field descriptions, a missing option and a historical Ultra value.
- Check mise eligibility, the child worktree exclusion with its on-disk test of a started session's worktree, handback and cleanup. The server writes the file that this test reads.
- Check Codex live prompts, partial replies, lost controls and handoff.
- Check the mobile-device guide on both Macs: targets, session names, waiting, recovery, the start of a stopped Simlock, the clipboard check, the allowed `simlock` commands and the route outside Simlock.
- Check the Maestro guide on both Macs, from the device guide and the index: the flow steps, the Android assessment and its links back to the device guide. Confirm that `axpc` has neither guide nor an index entry for one.
- Check the visual-deliverables guides from the agreement's "Showing Visual Deliverables" section: the core's host route, the plain-message URL rule, the content exclusions and the local-file fallback, then each host's route guide from the core and from the index. The Claude Code host reaches its own route guide and never needs the Codex one, and the reverse. The guides have no machine-specific text; the host-separation checks in [Agreement checks](./agreement-checks.md#check-shared-agreement-text) cover the cross-host text.

Trace these cases through **Start the child** and **While the child works**
in each rendered Rex guide:

- Repeat a settled direction with the same evidence and a complete current
  review. Expect no new question, review or optional follow-up.
- Give two children one open choice after launch. Both briefs must name
  the same session in advance. Only that session asks the shared
  question. Give the answer once in a shared record. A child that cannot
  verify the answer or still needs local approval holds the dependent step.
  The child resumes the dependent step without reopening the shared choice
  only after verifying the shared answer and obtaining any required local approval.
  Each child handles its own required approvals and host prompts.
- Give a reviewer full access but permission to post only on the first of
  two targets. Hold the second request before spending an attempt. Ask only
  for the missing permission if it can release that request. Continue work
  covered by the original grant.
- Start from the brief with inaccessible approval evidence or a forbidden
  mandatory check. Expect the conflict to surface before the first attempt.
- Block posting while private checks and fixes remain authorized. Expect
  both to continue and publication to stay pending. Then exhaust the
  assessment budget too. Expect no further assessment or substitute post.

Open each external citation from the delivered guide and verify its pinned
revision and cited file. Open literal installed prerequisite paths and their
named sections. Their runtime availability is separate from offline bundle
links. Keep all mandatory reads, authority and stop conditions intact. Report
live controls, native Windows and device evidence separately.
Remove every scratch directory after its last check, including the validator
setup directory, as [Remove a scratch directory](./verification-commands.md#remove-a-scratch-directory)
describes.

Back to [Testing](./index.md).
