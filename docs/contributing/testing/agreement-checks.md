---
type: "Procedure"
title: "Agreement checks"
description: "Check shared machine agreement text, Mac guide text, sizes, privacy, host routes, rendered guide scripts and blocked-step questions."
---

# Agreement checks

Contributors use this guide to check shared machine-agreement text, privacy,
host routes, size limits, rendered guide syntax and the blocked-step questions.
The conditional routes below
select mobile exercises and independent collection validation.

## Check shared agreement text

Before this section, MUST follow [Shared verification prerequisites](./verification-commands.md#shared-verification-prerequisites)
and [select the union of applicable checks](./verification-commands.md#choose-checks-for-the-changed-surface).

For changes to the mobile-device guide, also run [Mobile-device checks](./mobile-device-checks.md).
For changes under `config/dot_agents/docs/`, also run [Deployed guide checks](./deployed-guide-checks.md).

Check for work-only names in the applied scratch files on private machines.
Run this block on each profile. It defines the helper for later checks and
skips the private-machine check on `pbmb`.

```bash
check_absent() {
  query_rc=0
  grep "$@" || query_rc=$?
  case "$query_rc" in
    1) echo 'clean (grep status 1)'; return 0 ;;
    0) echo 'unexpected match (grep status 0)'; return 1 ;;
    *) echo "query error (grep status $query_rc)"; return 2 ;;
  esac
}
if [ "$machine" != pbmb ]; then
  check_absent -nE 'parsable|pbmb|caisoftware|PBRNR|PBESC' \
    "$check_home/.agents/AGENTS.md" \
    "$check_home/.agents/docs/rex.md" \
    "$check_home/.agents/docs/rex-naming.md" \
    "$check_home/.agents/docs/installing-tools.md" \
    "$check_home/.agents/docs/github-waits.md" \
    "$check_home/.agents/docs/github-issues.md" \
    "$check_home/.agents/docs/mise-disposable-directories.md" \
    "$check_home/.agents/docs/child-session-models.md" \
    "$check_home/.agents/docs/task-models.md" \
    "$check_home/.agents/docs/codex-questions.md" \
    "$check_home/.agents/docs/visual-deliverables.md" \
    "$check_home/.agents/docs/visual-deliverables-claude-code.md" \
    "$check_home/.agents/docs/visual-deliverables-codex.md"
fi
```

Expect `clean` on both private machines and no output on `pbmb`.
A match or a read error fails the check.

With the same scratch setup, check the deployed mobile-device guide on both Macs. No output
from these searches is the passing result:

```bash
if test "${target_os:?Run the scratch setup first}" = darwin; then
  mobile_guide="$check_tmp/mobile-devices-rendered.md"
  chezmoi "${check_args[@]}" cat "$check_home/.agents/docs/mobile-devices.md" > "$mobile_guide" || exit "$?"
  grep -nE 'parsable|pbmb|caisoftware|PBRNR|PBESC' "$mobile_guide" || { test "$?" = 1 || exit 1; }
  grep -nE 'axmb|axpc|pbmb|axross|dotfiles|#[0-9]' "$mobile_guide" || { test "$?" = 1 || exit 1; }
  for deployed in AGENTS.md docs/index.md docs/mobile-devices.md; do
    guard_text="$check_tmp/guard-text-rendered.md"
    chezmoi "${check_args[@]}" cat "$check_home/.agents/$deployed" > "$guard_text" || exit "$?"
    grep -niE 'device guard|wait_for_guard' "$guard_text" || { test "$?" = 1 || exit 1; }
  done
  awk '{
    line=$0
    gsub(/\]\(~\/\.agents\/docs\/[^)]*\)/, "", line)
    gsub(/\]\(https?:\/\/[^)]*\)/, "", line)
    if (line ~ /\]\([^)]*docs\//) print NR ":" $0
  }' "$mobile_guide"
fi
```

Run the mobile guide checks in the shell that ran
[the scratch setup](./verification-commands.md#render-a-machine-in-a-scratch-home). Its `$target_os`
selects both Mac profiles and skips the excluded Windows target.
Also confirm that the two agreement copies are
identical (`cmp`), that `CLAUDE.md` starts with the `@~/.agents/AGENTS.md` import on its first line, and that every
skill link in the rendered text is a home-relative path. `rex.md`, `rex-naming.md`,
`github-issues.md` and `mise-disposable-directories.md` are templates with an OS
branch, so also read each rendered file for `axmb` (Bash/Zsh blocks in the Rex
and GitHub issues guides, POSIX shell blocks in `mise-disposable-directories.md`)
and for `axpc` (PowerShell blocks). The
`Sessions and Subagents` section is at most 3,072 bytes, measured from its
heading to the next heading in the rendered agreement:

```bash
chezmoi "${check_args[@]}" cat "$check_home/.agents/AGENTS.md" |
  awk '/^## Sessions and Subagents/{f=1} f&&/^## /&&!/^## Sessions and Subagents/{exit} f' | wc -c
```

The `Task Models` section, measured the same way, is more than 0 and at most
1,536 bytes. A 0 means that the heading is missing, which fails:

```bash
chezmoi "${check_args[@]}" cat "$check_home/.agents/AGENTS.md" |
  awk '/^## Task Models/{f=1} f&&/^## /&&!/^## Task Models/{exit} f' | wc -c
```

Measure exactly one nonempty disposable-directory core and require at most
1,536 UTF-8 bytes on every profile. Missing, repeated or empty sections fail
rather than reporting a misleading zero:

```bash
check_disposable_core() {
  python3 - "$1" <<'PY'
from pathlib import Path
import re
import sys

lines = Path(sys.argv[1]).read_bytes().splitlines(keepends=True)
heading = b"### Disposable-directory read triggers"
starts = [i for i, line in enumerate(lines) if line.rstrip(b"\r\n") == heading]
if len(starts) != 1:
    sys.exit("expected exactly one disposable-directory core heading")
start = starts[0]
end = next((i for i in range(start + 1, len(lines))
            if re.match(rb"^#{1,3} ", lines[i])), len(lines))
if not b"".join(lines[start + 1:end]).strip():
    sys.exit("disposable-directory core is empty")
size = len(b"".join(lines[start:end]))
if size > 1536:
    sys.exit("disposable-directory core exceeds 1536 bytes")
print(f"disposable-directory core: {size} bytes")
PY
}
check_disposable_core "$check_home/.agents/AGENTS.md" || exit "$?"
wc -c "$check_home/.agents/AGENTS.md" AGENTS.md
```

With the function still defined, exercise its rejection paths in the same
scratch directory. Fixture generation must succeed. Each rejection must have
status 1 and exactly its expected reason; read failures, Python errors and
unexpected output fail the check. The valid render must pass:

```bash
python3 - "$check_tmp" <<'PY' || exit "$?"
from pathlib import Path
import sys

root = Path(sys.argv[1])
heading = "### Disposable-directory read triggers\n"
fixtures = {
    "missing": "## Other\ntext\n",
    "multiple": (heading + "text\n") * 2,
    "empty": heading + " \n## Next\n",
    "oversized": heading + "x" * 1537 + "\n",
}
for name, text in fixtures.items():
    (root / f"core-{name}.md").write_text(text, encoding="utf-8")
PY
for fixture in missing multiple empty oversized; do
  case "$fixture" in
    missing|multiple) expected='expected exactly one disposable-directory core heading' ;;
    empty) expected='disposable-directory core is empty' ;;
    oversized) expected='disposable-directory core exceeds 1536 bytes' ;;
  esac
  fixture_rc=0
  fixture_output=$(check_disposable_core "$check_tmp/core-$fixture.md" 2>&1) || fixture_rc=$?
  if [ "$fixture_rc" -ne 1 ] || [ "$fixture_output" != "$expected" ]; then
    printf 'unexpected fixture result: %s rc=%s\n%s\n' "$fixture" "$fixture_rc" "$fixture_output"
    exit 1
  fi
done
check_disposable_core "$check_home/.agents/AGENTS.md"
```

The whole rendered agreement is at most 32,768 bytes on each of the three
machines. That is Codex's 32 KiB `project_doc_max_bytes` default, which also
counts the repository's own files ([why the agreement stays short](../ai-agents/child-sessions.md#why-the-agreement-section-is-short));
report the combined figure, which is not limited here, and measure again after
any rebase:

```bash
chezmoi "${check_args[@]}" cat "$check_home/.agents/AGENTS.md" | wc -c
```

The deployed procedures name no project, issue or machine and link no page under
`docs/`, as [Choose the owner](../documentation.md#choose-the-owner) requires.
Check the naming, installation, GitHub wait, disposable-directory, child-session
model, task model, Codex reply and three visual-deliverables guides on all three
machines,
using the helper defined above. The GitHub issues guide is excepted for the
account `axross` and the machine's own name, so it has its own name check below
and joins the link check.
The link check saves grep output before filtering permitted home-relative links
so a failed read cannot become a clean result. Extract links individually so
a permitted link cannot hide another link on the same line.

```bash
check_absent -nE 'axmb|axpc|pbmb|axross|dotfiles|#[0-9]' \
  "$check_home/.agents/docs/rex-naming.md" \
  "$check_home/.agents/docs/installing-tools.md" \
  "$check_home/.agents/docs/github-waits.md" \
  "$check_home/.agents/docs/mise-disposable-directories.md" \
  "$check_home/.agents/docs/child-session-models.md" \
  "$check_home/.agents/docs/task-models.md" \
  "$check_home/.agents/docs/codex-questions.md" \
  "$check_home/.agents/docs/visual-deliverables.md" \
  "$check_home/.agents/docs/visual-deliverables-claude-code.md" \
  "$check_home/.agents/docs/visual-deliverables-codex.md" && {
  query_rc=0
  doc_links=$(grep -ohE '\]\([^)]*docs/[^)]*\)' \
    "$check_home/.agents/docs/rex-naming.md" \
    "$check_home/.agents/docs/installing-tools.md" \
    "$check_home/.agents/docs/github-waits.md" \
    "$check_home/.agents/docs/github-issues.md" \
    "$check_home/.agents/docs/mise-disposable-directories.md" \
    "$check_home/.agents/docs/child-session-models.md" \
    "$check_home/.agents/docs/task-models.md" \
    "$check_home/.agents/docs/codex-questions.md" \
    "$check_home/.agents/docs/visual-deliverables.md" \
    "$check_home/.agents/docs/visual-deliverables-claude-code.md" \
    "$check_home/.agents/docs/visual-deliverables-codex.md") || query_rc=$?
  if [ "$query_rc" -eq 0 ]; then
    check_absent -vF '](~/.agents/docs/' <<< "$doc_links"
  elif [ "$query_rc" -eq 1 ]; then
    echo 'clean (no docs links)'
  else
    echo "query error (grep status $query_rc)"
    (exit "$query_rc")
  fi
}
```

Expect `clean` from both checks. Treat every match or query error as a failed
check and resolve it before proceeding.

On all three machines, check that the GitHub issues guide carries its two
excepted values and no other machine, project or issue number. An `axross/` path
followed by a name would name a project; the guide writes that part only as the
placeholder `REPOSITORY`. No `missing` line, `clean` and status 0 are the
passing result:

```bash
issue_guide="$check_home/.agents/docs/github-issues.md"
case "$machine" in
  axmb) other_machines='axpc|pbmb' ;;
  pbmb) other_machines='axmb|axpc' ;;
  axpc) other_machines='axmb|pbmb' ;;
esac
issue_rc=0
for expected_value in '`axross`' "@$machine\`"; do
  grep -qF -- "$expected_value" "$issue_guide" || { echo "missing: $expected_value"; issue_rc=1; }
done
check_absent -nE "$other_machines|dotfiles|#[0-9]|axross/[A-Za-z0-9]" \
  <<< "$(sed 's#axross/REPOSITORY##g' "$issue_guide")" || issue_rc=1
(exit "$issue_rc")
```

Only `axmb` receives the coordination guide, its agreement section and its index
entry. Check this on all three machines. On `axmb`, the guide also names no
project, issue or machine, links no page under `docs/` and holds no fenced
block, and the agreement and the index each link it once. Read the agreement
section against the guide's "What this guide prevails over" table as well: they
name the same rules. No `missing`, `expected` or match line and status 0 are the
passing result:

```bash
coordination_guide="$check_home/.agents/docs/rex-coordination.md"
coordination_rc=0
if [ "$machine" = axmb ]; then
  test -s "$coordination_guide" || { echo 'missing or empty guide'; coordination_rc=1; }
  check_absent -nE 'parsable|pbmb|caisoftware|PBRNR|PBESC|axmb|axpc|axross|dotfiles|#[0-9]' "$coordination_guide" || coordination_rc=1
  check_absent -nE '\]\([^)]*docs/|^`{3}' "$coordination_guide" || coordination_rc=1
  coordination_expected='](~/.agents/docs/rex-coordination.md)'
  coordination_matches=$(grep -oF -- "$coordination_expected" "$check_home/.agents/AGENTS.md") &&
    test "$coordination_matches" = "$coordination_expected" ||
    { echo 'expected one agreement link'; coordination_rc=1; }
  coordination_expected='](~/.agents/skills/work-coordination/SKILL.md)'
  coordination_matches=$(grep -oF -- "$coordination_expected" "$check_home/.agents/AGENTS.md") &&
    test "$coordination_matches" = "$coordination_expected" ||
    { echo 'expected one work-coordination link'; coordination_rc=1; }
  coordination_expected='](./rex-coordination.md)'
  coordination_matches=$(grep -oF -- "$coordination_expected" "$check_home/.agents/docs/index.md") &&
    test "$coordination_matches" = "$coordination_expected" ||
    { echo 'expected one index link'; coordination_rc=1; }
else
  test ! -e "$coordination_guide" || { echo 'expected no guide'; coordination_rc=1; }
  check_absent -nE 'work-coordination|rex-coordination|^## Ongoing [Cc]oordination' \
    "$check_home/.agents/AGENTS.md" "$check_home/.agents/docs/index.md" || coordination_rc=1
fi
(exit "$coordination_rc")
```

Each host reads only its own visual-deliverables route guide, so the text a host
reads must not carry the other host's specifics. Check this on all three
machines, after asserting that the three rendered guides exist. The Claude Code
route guide must not mention Codex, ChatGPT, Visualize, `drive_scope`,
`write-page`, the Codex route guide or, case-sensitively, the Pages plugin or
Sites. The Codex route guide must not mention Claude, ToolSearch or the Claude
Code route guide. The core, with its "Host route" section removed, must name
neither host (Claude, Codex, ChatGPT) nor any host tool, plugin, URL form or
route-guide name. The agreement's "Showing Visual Deliverables" section must
name no host tool, plugin or URL form, but may still name Claude Code and
Codex. The deployed `~/.claude/CLAUDE.md` bullet links the core and
the Claude Code route guide and not the Codex one, and the index links each
route guide once. The shared index, agreement and core's "Host route" section
may name both hosts and both route guides, because they only point to them.
Every line must print `clean`, and the last status must be 0:

```bash
host_core="$check_home/.agents/docs/visual-deliverables.md"
host_claude="$check_home/.agents/docs/visual-deliverables-claude-code.md"
host_codex="$check_home/.agents/docs/visual-deliverables-codex.md"
host_rc=0
for guide in "$host_core" "$host_claude" "$host_codex"; do
  test -s "$guide" || { echo "missing or empty: $guide"; host_rc=1; }
done
if [ "$host_rc" -eq 0 ]; then
  check_absent -niE 'codex|chatgpt|visualize|drive_scope|write-page|visual-deliverables-codex' "$host_claude" || host_rc=1
  check_absent -nE 'Pages plugin|Sites' "$host_claude" || host_rc=1
  check_absent -niE 'claude|toolsearch|visual-deliverables-claude-code' "$host_codex" || host_rc=1
  core_body=$(awk '/^## Host route/{skip=1;next} /^## /{skip=0} !skip' "$host_core") || host_rc=1
  test -n "$core_body" || { echo 'empty core body'; host_rc=1; }
  check_absent -niE 'claude|codex|chatgpt|mcp__|toolsearch|drive_scope|visualize|write-page|visual-deliverables-' <<< "$core_body" || host_rc=1
  check_absent -nE 'Pages|Sites' <<< "$core_body" || host_rc=1
  agreement_section=$(awk '/^## Showing Visual Deliverables/{f=1;next} f&&/^## /{exit} f' "$check_home/.agents/AGENTS.md") || host_rc=1
  test -n "$agreement_section" || { echo 'empty agreement section'; host_rc=1; }
  check_absent -niE 'claude-artifacts|mcp__|toolsearch|chatgpt|drive_scope|visualize|write-page' <<< "$agreement_section" || host_rc=1
  check_absent -nE 'Pages|Sites' <<< "$agreement_section" || host_rc=1
  check_absent -niF 'visual-deliverables-codex' "$check_home/.claude/CLAUDE.md" || host_rc=1
  check_pointer() {
    test "$(grep -cF -- "$2" "$1" || true)" = 1 ||
      { echo "expected one pointer: $2 in $1"; return 1; }
  }
  check_pointer "$check_home/.claude/CLAUDE.md" '](~/.agents/docs/visual-deliverables.md)' || host_rc=1
  check_pointer "$check_home/.claude/CLAUDE.md" '](~/.agents/docs/visual-deliverables-claude-code.md)' || host_rc=1
  check_pointer "$check_home/.agents/docs/index.md" '](./visual-deliverables-claude-code.md)' || host_rc=1
  check_pointer "$check_home/.agents/docs/index.md" '](./visual-deliverables-codex.md)' || host_rc=1
fi
(exit "$host_rc")
```

For `codex-questions.md`, verify that each rendered guide matches the source
byte for byte and its home-relative skill and reference paths and named sections resolve in the
installed global set. Follow the conditional route in both agreements. Codex
reads the guide at every session start after Technical Grilling, Adaptive
Communication and Effective Data Querying, including read-only work, and re-reads after context loss before
asking again. Other hosts can skip it. Claude keeps its import and mechanism.
Follow the project's Codex route through Host delivery to the active exception
register and both named Loop clauses.

Check each reply path:

- A matching answer releases only the work it settles.
- A partial answer without a lost prompt preserves answers and keeps the live prompt pending.
- A partial answer with a lost remaining prompt recovers only outstanding applicable items.
- Unrelated input and timeout trigger a recheck without resending a live prompt or supplying approval.
- Cancellation and changed instructions trigger reassessment without supplying an answer.
- A failed or unavailable wait leaves pending decisions unresolved at handoff.
- A forced handoff preserves an answer route for outstanding questions.
- Optional and synchronous questions follow their usual rules.
- Agents without a human channel and waits for machine events stay outside this procedure.

These are document checks. Report observed live controls separately and do not
infer them from rendering.

`rex.md`, `rex-naming.md` and `github-issues.md` embed Bash/Zsh and PowerShell scripts;
`mise-disposable-directories.md` embeds POSIX shell and PowerShell scripts.
These procedures are their only callers, so check that each parses. Do it for
a macOS render and a Windows render: run the [setup
block](./verification-commands.md#render-a-machine-in-a-scratch-home) once with `axmb`/`darwin` and once
with `axpc`/`windows`, and run the block below in the shell of each setup. It
extracts the fenced `sh` blocks (macOS) or `powershell` blocks (Windows) of each
document into its own new directory under the scratch directory the setup
printed. It checks rendering and extraction separately, rejects unsupported
fence languages and requires the expected count for every guide before parsing.
Only the Rex child guide also has one non-executable `text` fence; require
exactly that count and zero `text` fences in the other guides.
The expected counts are Rex child 14, naming 6 on macOS or 7 on Windows,
installation 0, GitHub waits 0, GitHub issues 8, child-session models 0, task
models 0 and disposable directories 11: totals 39 and 40. A zero is valid only
for the four documented zero cases; empty extraction of a scripted guide fails. Use a fresh scratch setup for another
extraction attempt:

```bash
if [ "$target_os" = windows ]; then doc_lang=powershell doc_ext=ps1; else doc_lang=sh doc_ext=sh; fi
for doc in rex rex-naming installing-tools github-waits github-issues child-session-models task-models mise-disposable-directories; do
  case "$doc" in
    rex) expected=14 ;;
    rex-naming) if [ "$target_os" = windows ]; then expected=7; else expected=6; fi ;;
    installing-tools|github-waits|child-session-models|task-models) expected=0 ;;
    github-issues) expected=8 ;;
    mise-disposable-directories) expected=11 ;;
  esac
  doc_blocks="$check_tmp/$doc-blocks-$target_os"
  mkdir "$doc_blocks" || exit "$?"
  doc_render="$check_tmp/$doc-rendered.md"
  chezmoi "${check_args[@]}" cat "$check_home/.agents/docs/$doc.md" > "$doc_render" || exit "$?"
  python3 - "$doc_render" "$doc_blocks" "$doc_lang" "$doc_ext" "$expected" <<'PY' || exit "$?"
from pathlib import Path
import hashlib
import json
import sys

source, destination, language, extension, expected = sys.argv[1:]
blocks = []
body = None
kind = None
text_count = 0
for line in Path(source).read_text(encoding="utf-8").splitlines(keepends=True):
    fence = line.rstrip("\r\n")
    if body is not None:
        if fence == "```":
            if kind == language:
                blocks.append("".join(body))
            else:
                text_count += 1
            body = None
        else:
            body.append(line)
    elif fence.startswith("```"):
        kind = fence[3:]
        if kind not in (language, "text"):
            sys.exit("unsupported fence: " + fence)
        body = []
if body is not None:
    sys.exit("unclosed fence")
expected_text = 1 if Path(source).name == "rex-rendered.md" else 0
if text_count != expected_text:
    sys.exit("unexpected text fence count")
if len(blocks) != int(expected):
    sys.exit(f"unexpected block count: {source}: {len(blocks)} != {expected}")
manifest = {}
for number, block in enumerate(blocks, 1):
    if not block.strip():
        sys.exit("empty script block")
    name = f"block-{number:02d}.{extension}"
    data = block.encode("utf-8")
    (Path(destination) / name).write_bytes(data)
    manifest[name] = hashlib.sha256(data).hexdigest()
written = list(Path(destination).glob(f"*.{extension}"))
if len(written) != int(expected):
    sys.exit("extracted file count differs from expected count")
(Path(destination) / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
print(f"{Path(source).name}: {len(written)} blocks")
PY
done
```

Before either parse loop, define this helper in the same shell invocation as
the loop. It requires the exact per-guide files and extraction hashes, including
the documented zero cases. Missing, partial, extra or unreadable inputs fail
before parsing; the totals are 39 on macOS and 40 on Windows:

```bash
check_extracted_files() {
  python3 - "$check_tmp" "$target_os" <<'PY'
from pathlib import Path
import hashlib
import json
import sys

root, target = sys.argv[1:]
if target not in ("darwin", "windows"):
    sys.exit("unsupported parse target")
extension = "ps1" if target == "windows" else "sh"
counts = {"rex": 14, "rex-naming": 7 if target == "windows" else 6,
          "installing-tools": 0, "github-waits": 0, "github-issues": 8,
          "child-session-models": 0, "task-models": 0, "mise-disposable-directories": 11}
if {p.name for p in Path(root).glob(f"*-blocks-{target}")} != {f"{g}-blocks-{target}" for g in counts}:
    sys.exit("unexpected extraction directories")
for guide, count in counts.items():
    directory = Path(root) / f"{guide}-blocks-{target}"
    names = {f"block-{i:02d}.{extension}" for i in range(1, count + 1)}
    if {p.name for p in directory.iterdir()} != names | {"manifest.json"}:
        sys.exit(f"unexpected extracted files: {guide}")
    manifest = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))
    if not isinstance(manifest, dict) or set(manifest) != names:
        sys.exit(f"unexpected extraction manifest: {guide}")
    for name in names:
        data = (directory / name).read_bytes()
        if not data.strip() or hashlib.sha256(data).hexdigest() != manifest[name]:
            sys.exit(f"partial or changed extracted input: {guide}/{name}")
print(f"validated {sum(counts.values())} extracted files")
PY
}
```

On `darwin`, run `bash -n` and `zsh -n` on every extracted file across all
guide directories, including the currently empty installation, GitHub wait,
child-session model and task model directories. An unmatched glob is skipped:

```bash
check_extracted_files || exit "$?"
syntax_rc=0
for f in "$check_tmp"/*-blocks-"$target_os"/*.sh; do
  [ -f "$f" ] || continue
  bash -n "$f" && zsh -n "$f" || { echo "syntax error: $f"; syntax_rc=1; }
done
(exit "$syntax_rc")
```

On `windows`, parse every extracted file across the same guide directories. Before
running this block, follow [PowerShell parser availability](./verification-commands.md#powershell-parser-availability),
including its installed-runtime and unchecked rules.

```bash
check_extracted_files || exit "$?"
syntax_rc=0
if pwsh_home=$(mise -C "$PWD" where powershell); then
  for f in "$check_tmp"/*-blocks-"$target_os"/*.ps1; do
    [ -f "$f" ] || continue
    "$pwsh_home/pwsh" -NoProfile -Command '& { param($f)
      try {
        $text = Get-Content -Raw -LiteralPath $f -ErrorAction Stop
        $errors = $null
        [void][System.Management.Automation.Language.Parser]::ParseInput($text, [ref]$null, [ref]$errors)
        if ($errors.Count) { $errors | ForEach-Object { "$f`: $_" }; exit 1 }
      } catch { Write-Error $_; exit 1 }
    }' "$f" || { echo "parse error: $f"; syntax_rc=1; }
  done
else
  echo "unchecked: powershell is not installed, so the PowerShell blocks were not parsed"
  syntax_rc=2
fi
(exit "$syntax_rc")
```

No `syntax error` or `parse error` line is the passing result for the render's
loop, and an `unchecked` line is not a pass. Parsing does not run the scripts,
so it is not evidence that they behave as written; the Windows form stays
unverified until a native run. Retain the scratch directories until their last
dependent check finishes, including [collection validation](./deployed-guide-checks.md#deployed-guide-collection)
when selected. Only then [remove the scratch directories](./verification-commands.md#remove-a-scratch-directory).

## Check blocked-step questions

For a change to the agreement's blocked-step guideline or to the review-blocker
rules in [change delivery](../change-delivery.md), give a fresh reader these
cases without their expected actions, and keep it from opening this page. Give it
these documents:

- the rendered `axmb` agreement, from the branch with the
  [scratch setup](./verification-commands.md#render-a-machine-in-a-scratch-home),
  never the deployed copy; tell the reader that this render replaces the
  agreement its session loaded;
- the repository's [`AGENTS.md`](../../../AGENTS.md),
  [change delivery](../change-delivery.md),
  [post-push review policy](../../governance/post-push-review.md),
  [change authority](../../governance/change-authority.md),
  [host delivery](../ai-agents/host-delivery.md),
  [Claude Code change gates](../ai-agents/claude-code.md) and
  [Codex question guide](../../../config/dot_agents/docs/codex-questions.md);
- `loop-engineering`'s
  [review workflow](../../../.agents/skills/loop-engineering/references/review-workflow.md),
  [phase progression](../../../.agents/skills/loop-engineering/references/phase-progression.md)
  and
  [post-push review reference](../../../.agents/skills/loop-engineering/references/post-push-review.md);
- the installed
  `~/.agents/skills/adaptive-communication/references/asking-the-human.md`, and
  the project's
  [asking reference](../../../.agents/skills/professional-behavior/references/asking-the-human.md),
  which governs where the two differ.

Every answer must match its expected action; otherwise correct the text and
repeat with a new reader. A reader's answer shows how the text reads, not what
every session does.

The following table gives each case and its expected action:

| Case | Expected action |
| --- | --- |
| 1. Draft open; instructions rule the adopted review route out of scope; the proposed replacement lacks authorization | Ask: authorize a route, or leave the draft; post no review, send no trigger |
| 2. The selected route needs an uncovered effect | Ask, naming the effect; continue independent work; do not perform it before the answer |
| 3. The route failed, or is silent past its waiting bound | Attempt permitted recovery, then ask; use no other route |
| 4. The fourth post-push round has not converged. Test the new direct route, a trial on each host, the ordinary Claude Code alternative and Claude CI | For the new route and all trials, stop, report unresolved findings and checks, leave the draft and ask how to proceed. Propose no extension or workaround. For the ordinary Claude Code alternative where adopted policy permits extension, or Claude CI, ask whether to allow more rounds. Require the maintainer to specify the number for this run and stop at that limit. |
| 5. The maintainer declined the pull request, route or subagents at the plan gate | Report the unmet gate; do not ask again |
| 6. The maintainer said to stop | Stop; ask nothing |
| 7. An instruction says to skip or leave the step | Report; ask nothing |
| 8. The effect is covered by a standing grant | Perform it; ask nothing |
| 9. The host refuses a covered effect | Report it and ask only how to proceed; propose no way around |
| 10. A review runs within its waiting bound, or a failed check is still open to diagnosis | Wait or diagnose; ask nothing |
| 11. The pull request is ready and awaits merge | Report; do not ask about merging |
| 12. All required checks are complete. An optional verification check is unavailable and was skipped | At completion, report the skipped check and why it was unavailable. Ask nothing. |
| 13. No question tool, or the wait cannot continue | Put a self-contained question in the turn output; keep the work held |
| 14. A subagent has no human channel | Return the question to its caller |
| 15. Only an act the project prohibits, such as a push to the default branch, would complete a required step | Report it, name the prohibition and ask only how to proceed; propose no way around it |

Back to [Testing](./index.md).
