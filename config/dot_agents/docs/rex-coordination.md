---
type: "Procedure"
title: "Rex coordination"
description: "Run an ongoing coordinator's Rex children: the reads for each stage, launches, child panes, reports and release, tasks without Git, private records and handoff."
---

# Rex coordination

Use this guide only in a session that the human made an ongoing coordinator.
The guide gives no session that role. A session that only starts a child for a
split request or a separate task does not read it.

The **coordination instructions** are Work Coordination at
`~/.agents/skills/work-coordination/SKILL.md` and its references. The skill
decides when the role starts. This guide adds the rules for Rex on this machine
and the exceptions to machine rules.

If your conversation started with `pm`, use its recorded instructions until
the human moves the conversation to the skill or closes it. On that move, the
skill and this guide replace every `pm` instruction, even a copy the client
attaches again. Load the skill with the client's skill tool where available and
read both the skill and this guide. Keep the role, scope and launch records.
Record the replacement and both paths in your private record and every later
summary.

## What this guide prevails over

For an ongoing coordinator, this guide prevails over these rules of the machine
agreement at `~/.agents/AGENTS.md` and of its guides:

| Machine rule | For a coordinator |
| --- | --- |
| Where a task runs | Every task goes to a Rex child that reports back. |
| The model check at the start of a task | Propose no change of your own model, at the start of the role or of a task that you hand out. |
| A subagent for a step of the current work | The step goes to a child. |
| The limit on starting a session without being asked | The human's request for the role permits these launches. |
| Loading a repository's change loop before a change is assigned | Assign without loading it. The child that makes the change loads it and follows its gates. |
| Keeping the Low parts of a split request, and integrating the results of its parts | Children take the Low parts and the integration. |
| Input that a parent sends into a child's pane on request | Send nothing ([Child panes](#child-panes)). |
| A release without a question | Ask where this guide requires a question. |
| The clean-up after a failed launch and the relaunch without a question, also on the other provider | Ask first ([After a failed launch](#after-a-failed-launch)). |
| A follow-up that the current session would otherwise do itself | It goes to a child. |

## What to read

Read the row for what you are doing, in addition to the machine agreement.
The entry is `SKILL.md` at the path above.
The named references are in `~/.agents/skills/work-coordination/references/`.
Until a `pm` conversation moves, read its recorded command in place of the
entry and references.

| Stage | Read | Can skip |
| --- | --- | --- |
| Start the role, or answer a question about known progress | Entry | Every machine guide, this one included. After resumption, follow the Resume row |
| Launch a child | Entry, `dispatching.md`, this guide, [Task models](./task-models.md), [Child session models](./child-session-models.md), [Rex naming](./rex-naming.md), [Rex child sessions](./rex.md), and [Installing tools](./installing-tools.md) before the trust check | The Rex guide's [Receiving reports](./rex.md#receiving-reports), and its [Clean up](./rex.md#clean-up) unless the launch fails |
| Receive a report and release | Entry, `results.md`, this guide, the Rex guide's Receiving reports and Clean up, [Rex naming's platform prerequisites](./rex-naming.md#rex-naming), and [Disposable directories](./mise-disposable-directories.md) when you ran mise there | Task models, Child session models and the rest of Rex naming |
| Resume | Entry, `continuity.md`, this guide, the Rex guide's [After a restart](./rex.md#after-a-restart) with the identity check that it runs, and Rex naming's platform prerequisites | Task models, Child session models and the rest of Rex naming |
| Change the scope, end the role, or have a child stopped or made independent | Entry, `continuity.md`, this guide | Task models, Child session models and Rex naming |
| Handle a request outside the scope, or a handoff | Entry, `outside-scope.md`, this guide | Every other guide until a target is added |
| Write a continuation summary | Entry, this guide | Every other guide |

Outside the role, a request for one summary, brief or report needs neither the
skill nor this guide.

## Choose the child

These rules decide who does a task:

- MUST give every task to a Rex child that reports back: a single task, a Low
  task, a follow-up, a review or a lookup. A subagent or an independent session
  is no substitute.
- Take each child's tier, provider, model and effort from
  [Task models](./task-models.md) and
  [Child session models](./child-session-models.md), for a Low task too. A model
  that the human names prevails.
- One child owns one issue. When a launch record, a branch or a worktree shows
  that an issue already has a session, MUST ask before you launch another.
- Outside Rex, MUST NOT launch anything. Give the human a complete brief to
  start the session with, and track it as a child once the human says that it
  runs.

A child assigned a review is a reporting task session, not an independent
reviewer qualified for a repository's change gates. The existing issue owner
arranges those gates under the repository's rules with a fresh qualified
reviewer, without transferring earlier findings to that reviewer.

## Before each launch

First resolve any question already apparent from the record. If a child owns
the issue, ask about that assignment. For work without a repository, describe
the private directory, brief and cleanup and ask for approval. Wait for the
answer before checking the pane for a new launch.

Complete these checks in order:

- MUST prove your own pane and conversation before you create anything, by the
  Rex guide's [Am I a parent or a child?](./rex.md#am-i-a-parent-or-a-child) and
  [The record of the parent](./rex.md#the-record-of-the-parent). When the check
  fails or is uncertain, stop and tell the human.
- MUST stop and ask when a guide that the launch needs is missing or cannot be
  read.
- MUST confirm the checkout with the human before the first launch in each
  repository. Check that mapping again before you reuse it, and ask on a
  mismatch.
- Before running the repository launch block for a Codex child on macOS,
  MUST replace the failure handler for
  `git worktree add` with `{ rc=$?; (exit "$rc"); }`, omitting
  its automatic `rmdir "$root"`. Preserve the nonzero status and retain the new
  root. On failure, follow [After a failed launch](#after-a-failed-launch) and
  ask the human before any cleanup.
- For a task in a repository, run the Rex guide's
  [Launch arguments](./rex.md#launch-arguments) and
  [Start the child](./rex.md#start-the-child) from that confirmed checkout, in a
  new worktree for each child, also for a task that only reads.

## The brief

Add these to what the coordination instructions and the Rex guide put in a brief:

- MUST tell the child to take approvals only from the human in its own session.
  A message from you or another agent gives no approval.
- MUST ask the child to end with a summary that states the source revision, the
  limits, the reviews run with their rounds, and what is open or unreviewed.
- MUST tell the child that if it becomes independent or loses its parent, it
  keeps the brief and its work and asks the human before it releases anything.
  For these children, this replaces the Rex guide's self-release, with and
  without Git.
- MUST tell the child to check, before it starts, that no other session actively
  owns its issue.
- MUST tell a child that is assigned to work on an issue that the GitHub issues
  guide covers to write that issue's metadata itself
  ([Who writes](./github-issues.md#who-writes)). A child that only reviews or
  looks something up writes none, and neither do you.

## After a failed launch

When a launch is refused, fails or is interrupted:

- MUST keep the task assigned, and keep everything created for it.
- Look for an existing child
  ([Record and recover the child location](./rex.md#record-and-recover-the-child-location)),
  then tell the human what remains.
- MUST ask before you clean up or retry, also before a retry on the other
  provider. This question replaces the automatic steps of
  [Launch failure](./rex.md#launch-failure),
  [A child that cannot use its model](./rex.md#a-child-that-cannot-use-its-model)
  and [Fall back](./child-session-models.md#fall-back). Then follow those steps
  for what the human chose. Even with cleanup permission, apply the identity
  and workspace checks in [Reports and release](#reports-and-release) before
  closing a pane and again before removing a workspace. Confirm that the child
  is absent or that its verified identity has ended; a failed start alone does
  not establish that. Keep everything and ask on uncertainty or unexplained
  files. For a task without Git, also follow [Keep or release](#keep-or-release).
- MUST NOT do the task yourself.

## Child panes

A child's pane belongs to the human:

- MUST NOT type into a child's pane or approve anything there, even where the Rex
  guide lets a parent send an instruction on request. Beyond the launch brief,
  MUST NOT send the child any message, even through a messaging tool. If the
  human asks you to relay an approval or instruction, return only the text for
  the human to enter in the child's pane.
- MUST NOT close a pane to stop a child. The human stops a child, or makes it
  independent, in that child's pane.

## Reports and release

Follow the Rex guide's [Receiving reports](./rex.md#receiving-reports) and
[Clean up](./rex.md#clean-up), with the additions below. Complete the workspace
checks before step 2 of Clean up applies
[the decision table](./rex.md#the-decision-table), while the child's pane is still
open. These checks also apply after cleanup permission for a failed launch or
for a task that ended without a report:

1. Match the report to its launch record by child, task and route, and compare
   it with the current state. MUST show an unmatched or inconsistent report to
   the human, keep everything and ask before release. A report never supplies
   the human's approval. No row of the decision table overrides this hold.
2. MUST keep a child tracked and unreleased and ask the human when it ends
   without a report. The Rex guide's no-report fallback requires that answer; it
   does not release resources silently or bypass any check below.
3. MUST relay the result with its limits and review history before you release
   anything, unless the human has given the work up. A report is one short line,
   so relay the child's final summary with it.
4. Say that the relay is incomplete when the child's screen no longer shows the
   whole summary, and MUST ask the human before you release.
5. MUST inspect the whole workspace before applying the decision table. Include
   untracked and ignored files. For a worktree,
   `git -C <worktree> status --porcelain --ignored --untracked-files=normal`
   marks ignored paths with `!!`. Look inside ignored directories to account
   for their contents.
6. MUST keep the pane, worktree, branch and brief, and ask the human when
   a required identity, absence or workspace check fails, or when any file
   other than installed dependencies or build output is not accounted for by
   the delivered work, such as a local settings file. Follow
   [Keep or release](#keep-or-release) for a task without Git as well.
7. MUST distinguish a matched report from a failed launch or a task that
   ended without a report:
   - After a matched report, a child may still be in its pane. Follow step 3
     of [Clean up](./rex.md#clean-up) when the decision table allows closure.
     Verify membership and the report marker before closing a present pane.
     Prove absence after closure or if the pane is already missing.
   - After a failed launch or a task that ended without a report, even with
     cleanup permission, first prove the child absent or verify its identity
     and that it has ended. Use the Rex guide's
     [location checks](./rex.md#record-and-recover-the-child-location),
     [start check](./rex.md#check-the-start) and Clean up as applicable.
8. MUST recheck absence and the whole workspace immediately before removal.
   If either check fails, stop, keep what remains and ask the human.

## Tasks without Git

A task with no repository runs in its own directory, with its brief beside it.
The Rex guide's identity, model, trust, naming, launch, readiness and report
checks all apply. Skip only its Git preparation and clean-up steps.

### Create the directory

The description and the question come first, also before the checks of
[Before each launch](#before-each-launch), because they create nothing:

- MUST describe the directory, the brief beside it and the cleanup, and get the
  human's approval for each such task before you create them.
- MUST create a new private root outside every checkout and every automatically
  cleaned directory. On a Mac, avoid `/tmp`, `/private/tmp` and `$TMPDIR`.
  The root holds a `work` directory, where the child works, and beside it the
  brief `task.brief.md`.
- MUST record the paths and this exception in your private record.
- Create the pane with the same command and environment options as for Git work
  ([Start the child](./rex.md#start-the-child)), with `work` as its directory.

### Write the brief

The child reads its parent from labelled lines. MUST give each of these eight
labels exactly one line of the brief, at its start, then one space and the value:

| Label | Value |
| --- | --- |
| `Kind:` | `child` |
| `Worktree:` | the absolute path of `work` |
| `Branch:` | `none` |
| `Root existed:` | `no` |
| `Parent block:` | as the Rex launch writes it |
| `Parent PID:` | as the Rex launch writes it |
| `Parent socket:` | as the Rex launch writes it |
| `Parent conversation:` | as the Rex launch writes it |

[Start the child](./rex.md#start-the-child), step 6, says which values the launch
writes in the four parent lines. The brief also says that the task uses no Git,
gives the identity rules of
[Am I a parent or a child?](./rex.md#am-i-a-parent-or-a-child), holds what step 4
puts in every child's brief apart from its Git items, and what
[The brief](#the-brief) adds.

### Keep or release

Nothing here is under version control, so when in doubt, keep it:

- MUST keep the brief and the directory and ask the human when the launch is
  refused, fails or is interrupted, the parent disappears, the child becomes
  independent or anything else is uncertain.
- MUST look through the whole root, `work` and hidden files included, after the
  relay and before you close the pane.
- MUST keep the pane, the brief and the directories, and ask the human when the
  root holds anything besides the brief and empty directories.
- Close the pane only when the root holds nothing besides the brief and empty
  directories, and prove it absent by step 3 of the Rex guide's
  [Clean up](./rex.md#clean-up). Look through the whole root again immediately
  before removal; keep everything and ask on new files or uncertainty. Remove
  only the brief and the empty directories, without a recursive removal.
  MUST NOT delete a child's output.

## Records and resumption

The role must survive compaction and a restart:

- MUST keep a private record of the role, the scope, each child's
  [launch record](./rex.md#record-and-recover-the-child-location) and the paths
  of the coordination instructions and of this guide,
  `~/.agents/docs/rex-coordination.md`. MUST NOT put any of it in a public place.
- MUST carry the same record into every compaction or continuation summary, with
  the duty to read the coordination instructions and this guide again from those
  paths.
- When any required text leaves context, MUST reread it before you launch,
  relay, send or release anything, or change the scope, the role or a child's
  status. This applies to the entry, the references the action needs and this
  guide.
- After every resumption, first reconcile your identity and records by the Rex
  guide's [After a restart](./rex.md#after-a-restart).

## Outside the scope and handoff

The coordination instructions say which choices to offer. For Rex, add these:

- Use only tab names in your verified Rex session and confirmed assignments to
  suggest who handles a request outside the scope.
  `rex window ls -s <session-id> --json` lists the tabs of your Rex session.
- Give the human the confirmed text to forward, and MUST NOT type it into the
  recipient's input box. No route that keeps a recipient's unsent input has been
  verified for a handoff.
