---
type: "Convention"
title: "Placing a documentation change"
description: "Which document owns a new or changed claim about this repository, how to choose a subject and concept type, and how the docs are checked."
---

# Placing a documentation change

The repository has two documentation collections. Contributors read `docs/`
in the checkout. Agents receive a separate collection at `~/.agents/docs/`
through the [scratch-home render and apply procedure](./testing/verification-commands.md#render-a-machine-in-a-scratch-home)
while developing, and through chezmoi apply after integration. `docs/` is an [OKF v0.3](https://github.com/open-knowledge-format/open-knowledge-format/blob/527e81aff55992be21507e97004286789126f88c/SPEC.md)
bundle maintained with the project's `living-project-documentation` skill. Every
page except an index starts with frontmatter giving its `type`, `title` and
`description`; the description states the page's scope. The [root index](../index.md)
declares the bundle version, title and description, and nested subject indexes
have no frontmatter.

## Choose the owner

Put a claim where the person who needs it would look:

- **`README.md`** introduces the repository and links into `docs/`. It walks readers through first setup, applying dotfiles and bringing machine changes into the checkout. Link to the owning page for platform-specific steps and exceptions.
- **`AGENTS.md`** holds obligations for agents on any host: what an agent must or must not do in this repository, and how a change is routed. When a rule needs an explanation or a procedure, `AGENTS.md` links to the page in `docs/` that owns it.
- **`CLAUDE.md`** imports `AGENTS.md`, retains early host triggers and links to [Claude Code change gates](./ai-agents/claude-code.md) for its task-specific mechanics.
- **`REVIEW.md`** holds the rules a posted review applies.
- **`docs/`** owns how the repository and its tools behave, the procedures for operating them, and the reasons for its design.
- **`config/dot_agents/docs/`** holds deployed machine documents that the machine agreement links, such as `~/.agents/docs/rex.md`. Unlike the checkout-only `docs/`, they are deployed to the selected machines' homes, so they name no project, issue or machine, and link no page under `docs/`. `github-issues.md` is the one exception, for two values: the account `axross`, whose repositories its rules cover, and the receiving machine's own name, which is part of the session identifier it writes. It names no other machine, project or issue, as [Agreement checks](./testing/agreement-checks.md#check-shared-agreement-text) test. Its `index.md.tmpl` renders an OKF 0.3 root index with entries for exactly the managed guides. Each guide is a Procedure that owns actions, prerequisites and recovery. The agreement owns mandatory reading. Keep their existing paths and headings usable. Use relative links within this collection. For separately installed agreements or skill references, state the exact literal home path and section to open as a runtime prerequisite. These resources are outside the bundle. A selectively deployed guide has an ignore rule, and the same condition on its index entry and on its agreement link where it has one. `maestro.md` has no agreement link: the agreement requires `mobile-devices.md` before device work, and that guide requires `maestro.md` before a Maestro command or an Android assessment. An assessment that touches no device reaches it only through the index. `mobile-devices.md` and `maestro.md` are deployed to both Macs (`axmb` and `pbmb`), and `rex-coordination.md` to `axmb` alone. So `axmb` receives fifteen procedures, `pbmb` fourteen and Windows twelve.
  Host-specific deployed guidance lives in a per-host route guide that the other host never has to read, while shared guides and the agreement keep only pointers to it. A host that had to read the other host's tools, plugins and failure modes would spend context on text it cannot act on and could follow it by mistake. The visual-deliverables guide is the example: a host-neutral core plus a Claude Code route guide and a Codex route guide, whose separation [Agreement checks](./testing/agreement-checks.md#check-shared-agreement-text) tests.

Keep a decision's reason beside the decision. A claim that was observed
with a specific tool version names that version.

## Choose a subject

Choose a subject by the question a reader needs to answer.

| Location | Reader question | Ownership and boundary |
| --- | --- | --- |
| Root pages: [setting up a machine](../setting-up-a-machine.md), [machines and source layout](../profiles.md), [Claude Code's TUI](../claude-code-tui.md), [Claude Code's mod](../claude-code-mod.md), [Codex's TUI](../codex-tui.md), [agent usage telemetry](../agent-usage-telemetry.md) | How do I get this configuration onto a machine, what does each machine receive, and how does the deployed configuration behave at run time? | Machine selection, the deployed-file inventory and first setup. A claim about which files a machine receives belongs here, with [profiles](../profiles.md) owning the inventory. A claim about what a deployed setting does when a tool runs, such as which renderer Claude Code starts on each machine, belongs on its own page, as [Claude Code's TUI](../claude-code-tui.md) does. |
| [installation/](../installation/index.md) | How is configuration applied, and how do I run package commands? | Applying configuration, Homebrew, WinGet, mise and package updates. Chezmoi applies files; packages and global skills are explicit commands. |
| [contributing/](./index.md) | How do I make, verify and deliver a change? | The change loop, [change delivery](./change-delivery.md), [post-merge application](./post-merge-application.md), [mise resource recording and release](./mise-resource-release.md), [checkpoint storage](./ai-agents/run-state-checkpoints.md), [run recovery](./ai-agents/resume-run.md), [testing](./testing/index.md), [agent setup](./ai-agents/index.md) and this page. A failing render starts in [debugging a configuration change](./testing/debugging-configuration.md). |
| [governance/](../governance/index.md) | Who can authorize the action, what does permission cover, and when must I stop? | The [change authority](../governance/change-authority.md), the [post-push review](../governance/post-push-review.md) policy and the [skill exceptions](../governance/skill-exceptions/index.md). Link the applicable policy before the runbook step it governs; a successful operation is evidence about that run, and authorization comes from the decision owner. |
| [operations/](../operations/index.md) | How do I run, verify or recover shared infrastructure? | The [CI review workflow](../operations/ci/index.md), its secrets and failure recovery. Keep costs, safety checks and failure recovery beside the operator's action. |
| [glossary](../glossary.md) | What does this project term mean? | Short cross-subject distinctions; the owning page defines the term in full. |

Skill sets, restoration, CLI changes and generated-lockfile adoption belong to
[agent setup](./ai-agents/index.md) under contributing. Nest a subject when
readers need to distinguish independently useful tasks. Give a compact answer a
heading and link to it directly. Split claims that change independently and
serve different decisions, carrying their prerequisites, limits, rationale and
exceptions with them. Create directories when they earn a reader task; type
names and page counts do not determine the tree.

## Choose a concept type

A subject can contain several types. The type describes what decision a reader
can make from this page.

| Type | Question the document governs |
| --- | --- |
| Definition | What does this term, quantity or state mean, including its boundaries? |
| Specification | What observable behavior or contract must an implementation satisfy? |
| Convention | Which implementation or authoring practice has this project adopted, and why? |
| Architecture | Which components own the work and how do data or control cross their boundaries? Distinguish implemented design from adopted targets. |
| Procedure | Who starts this task, under what conditions, and how is completion checked? |
| Policy | What is permitted or prohibited across workflows, who owns exceptions, and what reopens review? |

Describe observable behavior in descriptive prose. Use MUST, MUST NOT, SHOULD,
SHOULD NOT and MAY in prescriptive guidance as defined by [RFC 2119](https://www.rfc-editor.org/rfc/rfc2119.html).
These words alone do not determine a document's type. The first five types are
the default vocabulary. Add Policy when independently governed permissions or
exceptions apply across workflows. Implementation preferences belong in
Convention; observable behavior belongs in Specification.

Preserve the governing rationale, rejected alternatives and necessary examples
beside each claim. Use the index for navigation. Use an OKF log only for
changes to its documentation scope. Link dated observations and acceptance
records by revision where they underpin a current decision. Across every type,
distinguish implemented behavior, an adopted design awaiting implementation, a
dated observation, an unverified expectation and authority granted for a named
action. Keep the evidence with the claim it supports.

## A Document Is Corrected by the Change That Made It Wrong

A change that alters a behavior, a convention or a procedure MUST correct the
document describing it in the same change, never as follow-up work.
Documentation that is only ever written accumulates claims nobody re-checks,
and a reader cannot tell which of them still hold; the correction is what makes
the rest of the tree worth trusting. The plan for such a change SHOULD name
which document it will invalidate, so the correction is scoped work rather than
something remembered at review time. A change to the deployed files updates the
[deployment inventory](../profiles.md#deployed-files) and every place that
quotes the managed-file counts: [`docs/profiles.md`](../profiles.md),
[`docs/glossary.md`](../glossary.md),
[Debugging a configuration change](./testing/debugging-configuration.md),
[Deployment checks](./testing/deployment-checks.md#deployed-file-list) and
[Codex checks](./testing/codex-checks.md#codex-preferences-and-local-state).
Search the repository for the old counts, spelled as numerals and as words, to
find any that were added later.

## Indexes and term lookup

List each current concept in its subject's local `index.md`. The root MUST reach
every concept through these indexes. Give each link a task label and a short
description that tells readers whether the destination completes their task.
Another index can link to the same page or heading when readers arrive through
a different task. `AGENTS.md` routes agents through the same root index.

Use the [glossary](../glossary.md) for short cross-subject distinctions and as a
finder for unfamiliar names. A common term usually takes one to three sentences.
Keep meaningful aliases and the condition that distinguishes similar terms.
Place a specialist term at the heading that owns its meaning. A detailed rule
has one owning page.

## Move or retire a document

Update current indexes and all maintained Markdown, scripts, workflow files and
agent instructions in the same change. Remove former-path sections, obsolete
anchors and empty directories. Check the role of an anchor before removing it:
`AGENTS.md`, `CLAUDE.md`, the pull request template and other pages link to
headings by fragment, and a renamed heading breaks those links silently. Retarget
every current consumer when the destination changes.

## Every Document Stands on Its Own

A living concept MUST answer its own question in full. Include the conditions,
exceptions, costs and rejected alternatives that a reader needs for that
decision. Link to another owner when a separate decision begins. For example,
state the stop condition before a command that changes the real home and link the
governing authority for how to establish eligibility. Keep the working rule in
the bundle so readers can act without reconstructing it from a tracking issue or
a commit. The [upkeep guidance](../../.agents/skills/living-project-documentation/references/consulting-and-upkeep.md#record-what-became-true)
describes which decisions belong in living documentation.

## Check the docs

Before the first `mktemp`, MUST complete [Shared verification prerequisites](./testing/verification-commands.md#shared-verification-prerequisites),
including reading [cleanup](./testing/verification-commands.md#remove-a-scratch-directory),
if not already completed for this run. Then proceed with validator setup below;
these prerequisites do not require a scratch render for checkout-only docs checks.

From the repository root, prepare the skill's checks in a new scratch directory,
then run the whole-root check:

```sh
skill_dir="$PWD/.agents/skills/living-project-documentation"
check_rc=2
tmp_parent=$(cd "${TMPDIR:-/tmp}" && pwd -P) &&
  validator_tmp=$(mktemp -d "$tmp_parent/living-project-documentation.XXXXXXXX") &&
  printf 'Scratch directory: %s\n' "$validator_tmp" &&
  cp -R "$skill_dir/scripts" "$validator_tmp/" &&
  npm ci --prefix "$validator_tmp/scripts" --ignore-scripts &&
  python3 -m venv "$validator_tmp/venv" &&
  venv_bin="$validator_tmp/venv/bin" &&
  { [ -d "$venv_bin" ] || { venv_bin="$validator_tmp/venv/Scripts" && cp "$venv_bin/python.exe" "$venv_bin/python3.exe"; }; } &&
  "$venv_bin/python3" -m pip install PyYAML==6.0.3 &&
  curl -fsSL https://raw.githubusercontent.com/open-knowledge-format/open-knowledge-format/527e81aff55992be21507e97004286789126f88c/skills/okf-generate/scripts/validate.py -o "$validator_tmp/venv/validate-okf-v0.3.py" &&
  { PATH="$venv_bin:$PATH" node "$validator_tmp/scripts/check-docs.mjs" --validator "$validator_tmp/venv/validate-okf-v0.3.py" --source-root . docs; check_rc=$?; }
(exit "$check_rc")
```

The block works in bash and zsh, and in Git Bash on Windows, also when run
again in the same shell, and ends with the check's own exit status: 0 when it
passes, 1 for findings to fix, and 2 when the check could not run. A failed
setup step also ends with 2.

A Windows virtual environment keeps its executables in `Scripts/`, not `bin/`,
and holds `python.exe` but no `python3.exe`. `check-docs.mjs` starts `python3`,
so without that name the check runs a Python outside the environment, which
lacks the PyYAML installed above. The block therefore takes `bin/` when it
exists, and otherwise takes `Scripts/` and copies `python.exe` to `python3.exe`
there. A shell script named `python3` does not serve, because Node.js cannot
start it on Windows without a shell. Observed on `axpc` on 2026-12-23 with
Python 3.13.18 and Node.js 26.15.1.

Before cleanup, retain the validator scratch directory printed above and
`venv_bin` for all dependent checks. For delivery or verification-procedure
moves, complete
[Documentation migration checks](./testing/verification-commands.md#documentation),
including all relocated examples and the shared [PowerShell parser availability](./testing/verification-commands.md#powershell-parser-availability) rule.
When changing deployed guides, retain the same validator directory and
`venv_bin` through [Deployed guide collection](./testing/deployed-guide-checks.md#deployed-guide-collection)
for each clean rendered collection. Check the delivered files without a checkout
source root; checking source templates does not verify their selected links.

After its last check, if the block printed a scratch directory, whatever the
exit status, [remove it](./testing/verification-commands.md#remove-a-scratch-directory) by the path
the block printed. The skill's [validators
reference](../../.agents/skills/living-project-documentation/references/validators.md),
at the revision `skills-lock.json` records, still removes through
`$validator_tmp`, which Claude Code's permission check can deny to a background
subagent; run this page's block and remove by its printed path instead.
Reassess this note when the skill is refreshed.

Checkout-only documentation edits skip agreement, mobile-device and deployed-guide
checks unless those surfaces also change. An edit to the review-blocker
rules in [change delivery](./change-delivery.md#after-approval-delivery-without-another-prompt)
also runs [Check blocked-step questions](./testing/agreement-checks.md#check-blocked-step-questions).

The scratch directory's parent is resolved with `pwd -P` before `mktemp`
creates the directory, so the printed path is the resolved one that `npm ci`
sees. On macOS both `$TMPDIR` and `/tmp` sit behind a symlink (`/var` and `/tmp`
point into `/private`), and npm 11 rejects a `--prefix` that passes through one
with `Missing: scripts@ from lock file`. `npm ci` is run with `--prefix` from
the repository, not from inside the scratch directory.
