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
- Check the Rex child guide from the agreement's "Sessions and Subagents" section and the index. Trace all six tools from start through release. When the tools are unavailable, the agent tells the human. No step runs a shell command to start, report, find a parent or clean up.
- Check the task model comparison from the agreement's "Task Models" section and the index: what counts as Moderate or higher, the comparison at a fresh session's start and midway, what is proposed and when nothing is, how each host finds its model and the session-only switch.
- Check where a task runs from the agreement's "Task Models" and "Sessions and Subagents" sections and the index: what a separate task is, the kind of session, splitting a request and starting over. Then, in the Rex guide, trace an independent session's start and the release of its own resources, the children of a child and making a child independent.
- Follow the agreement to the three task tiers and the [quota checks](./verification-commands.md#agent-quota). Check provider selection, automatic fallback and lock recovery. Old Ultra links must explain retirement without prompting for a launch.
- On `axmb`, trace both [coordination entry routes](../ai-agents/skill-sets.md#ongoing-coordination-on-axmb) to the installed skill and the guide. A single translation or summary gives no role. Check both sides of a legacy conversation's transition, including finishing earlier launches before switching and retaining the replacement after compaction and resumption. Confirm that `pbmb` and `axpc` have no coordination guide, index entry, agreement section or `/coord` command.
- Check installation triggers before mise, shims, unknown commands and declaration edits, on discovering a missing required command or a needed lazy tool, and before temporary tool use outside mise without installation. Trace project/global additions, lazy/task tools, failure and cleanup without changing their obligations. An optional query in an untrusted linked worktree still reads the disposable procedure and takes a bounded fallback without asking for or granting trust.
- Check GitHub listener eligibility, attachment/reconnect gaps, timeout 8, other failures, subscription reuse and unsupported-event polling.
- Check the GitHub issues guide from the agreement's "GitHub Issue Metadata" section and the index. Trace ownership, definition lookup, creation, takeover, progress, forward-only Project status, unpermitted writes and failed writes. Compare a whole issue with a smaller assignment. Check the old and new field descriptions, a missing option and a historical Ultra value.
- Check mise eligibility, the child worktree exclusion with its on-disk test of a started session's worktree, handback and cleanup. The server writes the file that this test reads.
- Check Codex live prompts, partial replies, lost controls and handoff.
- Check the mobile-device guide on both Macs: targets, session names, waiting, recovery, the start of a stopped Simlock, the clipboard check, the allowed `simlock` commands and the route outside Simlock.
- Check the Maestro guide on both Macs, from the device guide and the index: the flow steps, the Android assessment and its links back to the device guide. Confirm that `axpc` has neither guide nor an index entry for one.
- Check the visual-deliverables guides from the agreement's "Showing Visual Deliverables" section: the core's host route, the plain-message URL rule, the content exclusions and the local-file fallback, then each host's route guide from the core and from the index. The Claude Code host reaches its own route guide and never needs the Codex one, and the reverse. The guides have no machine-specific text; the host-separation checks in [Agreement checks](./agreement-checks.md#check-shared-agreement-text) cover the cross-host text.

Trace these cases through each rendered Rex guide:

- Follow both kinds of session through **Start a session** and **What each
  start answer asks**. Check the new request and continuation by key or launch
  id, including a pending call, a failed start, an unconfirmed pane and a
  question for the human. A started session calls `accept_assignment` again
  after context loss. Trace how each kind recovers the id.
- Trace settled decisions and permission evidence into each split brief.
  Check that one session asks shared questions and each child verifies the
  answer and its own approvals. Missing prerequisites or exhausted review
  rounds block that step while independent checks continue.
- In **Messages** and **Children**, check unread notices, a pending send,
  a resend after an unknown result and a parent stopped with running children.
  Each child asks for decisions in its own pane. Check the Codex recovery
  paths for ambiguous panes and a conversation open in another app.
- Follow a child through **End a child's task**, including the human's merge
  notice, unfinished follow-up and a report that did not arrive. Trace
  **Make a child independent** and **Clean up** for a child, an independent
  session and an unaccepted launch. Check what each release answer asks.
  An unmatched old report leaves its resources in place.

On `axmb`, compare the rendered agreement and coordination guide with the
installed `work-coordination` skill. Trace each stage in the guide's read
table. Check the explicit exceptions for tool-managed launches:

- Follow a launch through automatic cleanup and one eligible fallback within
  the request. After an interruption, reconcile private records with
  `list_sessions` before acting. A fresh start needs the human's approval.
- Match a report to its launch, task and route. Relay its limits and review
  history before release. Check a missing or inconsistent report and a
  refusal. Trace both a Git worktree and a private directory from the warning
  before launch to the release decision. Ignored worktree files can go without
  a question. Deleting private directory contents needs an explicit choice.
- Check a request to forward approval to an owner. The coordinator sends
  that owner nothing beyond the brief. For a handoff outside scope, check a confirmed
  assignment in the same Rex session and one elsewhere. Only a requested
  handoff to a non-owner with confirmed recipient and full text may use
  `send_message` on a route that preserves drafts. Check the text returned
  to the human when the route is unavailable.

Open each external citation from the delivered guide and verify its pinned
revision and cited file. Open literal installed prerequisite paths and their
named sections. Their runtime availability is separate from offline bundle
links. Keep all mandatory reads, authority and stop conditions intact. Report
live controls, native Windows and device evidence separately.
Remove every scratch directory after its last check, including the validator
setup directory, as [Remove a scratch directory](./verification-commands.md#remove-a-scratch-directory)
describes.

Back to [Testing](./index.md).
