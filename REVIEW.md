# Code review policy

Apply this file when reviewing changes, not when implementing them. It is
this repository's highest-priority review-only policy and complements the
[Code Review](./.agents/skills/code-review/SKILL.md) methodology. The Claude CI
adapter in [claude-review.yaml](./.github/workflows/claude-review.yaml) names
this file in its system prompt, the assignment of the Claude Code review
subagent names it, and [AGENTS.md](./AGENTS.md) instructs reviewers to read
and apply it. Availability does not prove consumption or compliance: check the
reviewer-origin result against this policy.

This is a **strict** review: run every mandatory check and report every
finding within the scope below. Review the acceptance criteria carried in the
pull request body's **Acceptance criteria** section. Do not open the tracking
issue to find them; an absent criteria section is itself a finding (Important
in Claude CI and Claude Code review subagent reviews).

## Claude Code review subagent arrangement

The Claude Code review subagent is the `reviewer` instance that a Claude Code
run spawns for one post-push review round when the maintainer explicitly
selects that route. [Post-push review](./docs/governance/post-push-review.md#alternative-claude-code-review-subagent)
owns its route, qualification, assignment and counting. Its review follows this
file's rules for posted reviews, with the requirements below. The review is
posted under the same GitHub account as the change it reviews, so the marker,
the round token, and the reviewed commit tie it to its round. A review session
the maintainer instructs under the [Not counted rule](./docs/governance/post-push-review.md#not-counted) follows
the same requirements and the same rules as the Claude Code review subagent.

**Guidelines:**

- MUST post the diff-anchored inline findings and one summary with the
  Important/Nit tally together as a single submitted COMMENT-type review, never
  APPROVE or REQUEST_CHANGES.
- MUST begin the summary with the `<!-- ai-agent -->` marker and carry in it the
  round token from the assignment and the reviewed commit.
- MUST publish the review directly to the pull request, as the Reporting
  section below requires.

## Severity labels for posted reviews

Claude CI and Claude Code review subagent reviews use Code Review's two
posted labels, **Important** and **Nit**,
instead of its internal Critical/Major/Minor/Nit triage or an
Approve/Request-Changes verdict. In this repository, a hard project rule
includes every MUST rule of a skill whose `description` matches the changed
files and every applicable MUST rule in project conventions, except a
deviation a human adopted that remains valid and the review exclusions below.

**Guidelines:**

- MUST flag an applicable hard-rule violation, cite its owning skill or
  project convention and rule, and label it Important.

## Mandatory checks

Run the following checks on every review and raise findings within their scope:

- **Skills and project conventions conformance** — verify the change against
  every skill whose `description` matches the changed files and every applicable
  project convention, including [AGENTS.md](./AGENTS.md) and the owning page
  under [`docs/`](./docs/index.md). Check the
  [active exceptions by task](./docs/governance/skill-exceptions/index.md)
  for a decision that covers the change. Flag uncovered departures.
- **Machine and OS validation** — a change to the init template, the ignore
  template, the machine registry or a shared template keeps the
  machine-to-OS validation intact and still works for each supported machine
  (`axmb`, `pbmb`, `axpc`) and its operating system. Flag a change that is
  correct for one machine and breaks or silently alters another, and one
  that lets an invalid machine and OS pair reach a destination write. Check
  that the pull request's **Machines affected** field follows from
  `config/.chezmoiignore` and the registry.
- **Source naming and attributes** — a file under `config/` uses chezmoi source
  names and attributes. Check `dot_`, `private_` and `executable_` prefixes and
  `.tmpl` suffixes on every added, renamed or moved source, so a move keeps
  its executable and private modes. Repository-only files stay outside
  `config/`.
- **Secrets and work-only content** — no credential, token or private key is
  committed. Generated personal-machine output, such as the agreement text and
  its skill references, carries none of the work-only names
  `parsable|pbmb|caisoftware|PBRNR|PBESC`. Individual-machine Git identity and
  signing choices stay tied to the selected machine.
- **Generated formats** — a rendered or edited JSON, TOML, template or script
  stays syntactically valid. A reviewer that cannot run the author's checks
  reads the diff for what would break them and reports what it could not
  check.
- **Scripts** — a shell or PowerShell change conforms to the
  [Shell Script Authoring](./.agents/skills/shell-script-authoring/SKILL.md)
  skill, including quoting, failure propagation and cleanup.
- **Documentation with behavior** — a change to behavior or procedure updates
  the owning page in `docs/`, and `README.md` or `AGENTS.md` where they route
  to it. Flag documentation that the change makes inaccurate.
- **Subagent definitions** — each file under `.claude/agents/` and
  `.codex/agents/` stays byte-identical to the revision adopted from the
  maintainer's other project, unless the diff records a maintainer decision to
  change it. A change that has such a decision edits both definitions of that
  agent together and keeps the
  [list of differences between them](./AGENTS.md#differences-between-the-two-definitions)
  current. The two are not identical, so flag an unrecorded edit to either file,
  an edit to one that leaves the other or the list stale.
- **Global skill bodies** — the diff commits no body of a global skill. Only
  the CLI-generated `config/.skill-locks/<machine>.json` files are tracked for
  the global set, as the [register entry](./docs/governance/skill-exceptions/global-skill-bodies.md#global-skill-bodies-stay-out-of-the-repository)
  records. The project set's bodies, links and `skills-lock.json` change
  together.
- **Acceptance criteria** — check criteria that can be confirmed or refuted
  from code changes. Report code-demonstrable violations, anchored inline when
  they attach to a changed line, labeled Important, and report no-line findings
  in the summary. MUST NOT raise a finding solely because a criterion needs
  native Windows, a real home directory or another machine, or other
  verification outside code inspection. Do not re-run or judge evidence
  gathered there. The contributor's obligation to report such checks stays in
  force outside this review check, under
  [Report what ran](./docs/contributing/testing/verification-commands.md#report-what-ran).
- **Refactoring opportunities** — examine changed code for concrete ways to
  simplify responsibilities, remove duplication, or reduce unnecessary
  complexity. Report opportunities supported by the changed code using Code
  Review's existing evidence and severity rules, not a new severity floor.
  MUST NOT expand this check into unrelated pre-existing code or speculative
  abstractions and cleanup.

**Guidelines:**

- MUST run every check above on every review.
- MUST give each finding a severity label, `file:line` evidence, and a concrete
  fix according to [Code Review](./.agents/skills/code-review/SKILL.md).

The code-inspection exclusion does not waive implementation verification or
self-review's reporting of required checks. Known unmet requirements remain
unmet; silence in a review cannot replace the contributor's verification.

## Reading beyond the diff

[Code Review's review scoping](./.agents/skills/code-review/SKILL.md#review-scoping)
owns boundary checks: open each owner a change names and every scope-overlapping
neighbor, even outside the diff. For project skill changes, follow
[Skill conventions](./docs/contributing/ai-agents/skill-conventions.md);
installed directories are generated and must match the inventory in
`skills-lock.json`.

The Claude CI review runs from pull-request activity on the event's
default-branch checkout, as the
[Claude review adapter](./docs/operations/ci/claude-review-adapter.md)
describes. It reads the reviewed revision by retrieval that places no copy of
the reviewed files in the working tree or in any other path the host may read
instructions from; fetching objects and reading to standard output are allowed.
It never checks out or executes the head, as
[Running a Reviewer Safely in CI](./.agents/skills/code-review/references/posted-review-policy.md#running-a-reviewer-safely-in-ci)
and
[Reading Surrounding Context](./.agents/skills/code-review/references/scoping.md#reading-surrounding-context)
require. A reviewer that the author's run spawns reads from its own checkout of
the reviewed commit, which Reading Surrounding Context permits.

**Guidelines:**

- MUST verify every deferral against the named owner and open undeclared
  overlapping owners that could expose duplication or a conflicting rule.
- MUST NOT infer whole-change compliance from one compliant instance.

## Reporting exclusions

This repository runs no merge checks, formatter, linter or test suite in CI, so
no mechanical failure is excluded from a posted review: report one with its
evidence like any other finding. The author's local checks are
[its own verification](./docs/contributing/testing/verification-commands.md),
and a green result nowhere establishes the criteria above.

**Guidelines:**

- MUST report design failures, inaccurate documentation, wrong owners and
  missing coverage, as well as mechanical failures.

## Reporting

Reviewers need not enumerate passed criteria, applied skills, changed
components, or successful refactoring checks. Report findings and explicit
limitations in the provider's existing presentation. When required material
remains unavailable or required review scope remains unchecked, MUST name that
material or scope and why. A reviewer that receives an assignment, the Claude
Code review subagent, MUST also say whether it could reach each item it did not
check. MUST reference findings instead of repeating them.

An identifiable completed post-push review treats unflagged items as
satisfied for the review gate, without positive per-check assertions. This
review outcome is not proof that each rule was consumed or each check ran; the
[review coverage policy](./docs/governance/post-push-review.md#review-coverage-evidence)
owns the remaining readiness blockers.

Claude CI and Claude Code review subagent reviews MUST publish
diff-anchored inline findings and exactly one top-level summary with the
required tally, including `0 important, 0 nits` when clean. For the Claude CI
route, which posts inline comments and a separate summary comment, this is this
repository's exception to Code Review's single-submission rule, recorded in the
[skill exception register](./docs/governance/skill-exceptions/claude-ci-review-arrangements.md#posting-as-separate-comments);
the Claude Code review subagent submits one COMMENT review and needs none. The
review carries no APPROVE or REQUEST_CHANGES verdict. A selected Claude Code review
subagent MUST publish directly to the PR; its private reply or the author's
reposted summary is insufficient. [Post-push review](./docs/governance/post-push-review.md#the-post-push-review)
states which instances count as that review.
