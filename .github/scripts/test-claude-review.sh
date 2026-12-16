#!/usr/bin/env bash
# Check the trusted workflow locally with synthetic API responses and commands.
set -euo pipefail

workflow="${1:-.github/workflows/claude-review.yaml}"
scratch="$(mktemp -d "${TMPDIR:-/tmp}/claude-review.XXXXXXXX")"
cleanup() { rm -rf -- "$scratch"; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
yq --version | grep -q 'mikefarah/yq'
jq --version >/dev/null
yq -o=json '.' "$workflow" > "$scratch/workflow.json"

# These are the security boundary and invocation, independent of the scripts.
jq -e '
  .on == {issue_comment: {types: ["created"]}} and .permissions == {} and
  (.jobs | keys) == ["review"] and
  (.jobs.review | .permissions == {contents: "read", "id-token": "write"} and
    ."runs-on" == "ubuntu-latest" and ."timeout-minutes" == 30 and
    .concurrency == {group: "claude-review-${{ github.event.issue.number }}", "cancel-in-progress": true} and
    .env.REVIEW_BRANCH == "${{ github.event.repository.default_branch }}" and
    .env.CLAUDE_CODE_SUBPROCESS_ENV_SCRUB == "1" and
    (.if | gsub("\\s+"; " ")) == "github.event.issue.pull_request && contains(github.event.comment.body, '\''@claude review'\'') && (github.event.comment.author_association == '\''OWNER'\'' || github.event.comment.author_association == '\''MEMBER'\'' || github.event.comment.author_association == '\''COLLABORATOR'\'')" and
    (.steps | map(.id // .name)) == ["guard", "Install Subprocess Isolation Dependencies", "checkout", "target", "claude", "Verify the review source stayed unchanged"] and
    (.steps[] | select(.id == "checkout") | .with.ref == "refs/heads/${{ env.REVIEW_BRANCH }}" and .with."persist-credentials" == false) and
    (.steps[] | select(.id == "claude") | .uses == "anthropics/claude-code-action@v1.0.298" and
      .with.base_branch == "${{ env.REVIEW_BRANCH }}" and (.with | has("github_token") | not) and
      .with.additional_permissions == "contents: read" and
      .with.plugin_marketplaces == "https://github.com/anthropics/claude-code.git" and
      .with.plugins == "code-review@claude-code-plugins" and
      .with.prompt == "/code-review:code-review https://github.com/${{ github.repository }}/pull/${{ github.event.issue.number }} --comment"))
' "$scratch/workflow.json" >/dev/null

jq -r '.jobs.review.steps[] | select(.id == "claude") | .with.claude_args' "$scratch/workflow.json" > "$scratch/args"
args="$(cat "$scratch/args")"
for required in '--permission-mode default' 'synchronously' 'complete diff' 'acceptance criteria' 'necessary context' 'explicitly assigned' 'confirmed: true' 'buffered response' 'visible PR comment' 'unanchorable findings' 'missing required coverage' 'unconfirmed inline delivery' 'No other writes' 'Never load its instructions' 'create a PR' 'docs/operations/ci/claude-review-adapter.md#reviewer-procedure'; do
  [[ $args == *"$required"* ]] || { echo "Missing review instruction: $required" >&2; exit 1; }
done
[[ $args != *'--settings'* && $args != *'--effort'* && $args != *'read-head'* ]]
[[ $args == *'--allowedTools "mcp__github_inline_comment__create_inline_comment,Read,Grep,Glob,Bash(gh pr view:*),Bash(gh pr diff:*),Bash(gh pr comment:*)"'* ]]
denials="$(jq -r '.jobs.review.steps[] | select(.id == "claude") | .with.claude_args | capture("--disallowedTools \"(?<tools>[^\"]+)\"").tools' "$scratch/workflow.json")"
for denied in WebFetch WebSearch Task Agent Edit Write NotebookEdit 'Read(./.git/**)' 'Read(//proc/**)' 'Bash(gh pr comment *--body-file*)' 'Bash(gh pr comment -F*)' 'Bash(gh pr comment * -F*)' 'Bash(gh pr comment *--attach*)' 'Bash(git:*)' 'Bash(gh issue view:*)' 'Bash(gh issue list:*)' 'Bash(gh search:*)' 'Bash(gh pr list:*)'; do
  jq -en --arg tools "$denials" --arg denied "$denied" '$tools | split(",") | index($denied) != null' >/dev/null || { echo "Missing tool denial: $denied" >&2; exit 1; }
done
jq -er '.jobs.review.steps[] | select(.name == "Install Subprocess Isolation Dependencies") | .run | contains("bubblewrap socat")' "$scratch/workflow.json" >/dev/null

for step in guard target; do
  jq -r --arg step "$step" '.jobs.review.steps[] | select(.id == $step) | .run' "$scratch/workflow.json" > "$scratch/$step.sh"
done
jq -r '.jobs.review.steps[-1].run' "$scratch/workflow.json" > "$scratch/audit.sh"
jq -e '.jobs.review.steps[-1].if == "${{ always() && steps.target.outcome == '\''success'\'' }}"' "$scratch/workflow.json" >/dev/null
for step in guard target audit; do
  bash -n "$scratch/$step.sh"
done
mkdir -p "$scratch/bin" "$scratch/policy/.claude/skills/code-review" "$scratch/policy/docs/operations/ci"
for file in AGENTS.md CLAUDE.md REVIEW.md .claude/skills/code-review/SKILL.md docs/operations/ci/claude-review-adapter.md; do
  printf 'trusted fixture\n' > "$scratch/policy/$file"
done
cat > "$scratch/bin/gh" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
[[ $* == 'api repos/axross/dotfiles/pulls/55' ]] || exit 1
[[ ${API_FAIL:-0} == 0 ]] || exit 1
cat "$API_RESPONSE"
SH
cat > "$scratch/bin/git" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
[[ $* == 'rev-parse --verify refs/remotes/origin/main^{commit}' ]] || exit 1
printf '%s\n' "${RESTORED_SHA:?}"
SH
chmod +x "$scratch/bin/gh" "$scratch/bin/git"
export PATH="$scratch/bin:$PATH"
export GUARD_REPOSITORY=axross/dotfiles GUARD_PULL_NUMBER=55 PR_NUMBER=55 GITHUB_REPOSITORY=axross/dotfiles REVIEW_BRANCH=main
export CHECKOUT_SHA=1111111111111111111111111111111111111111 EXPECTED_HEAD=2222222222222222222222222222222222222222
export RESTORED_SHA="$CHECKOUT_SHA" API_RESPONSE="$scratch/pr.json" GITHUB_OUTPUT="$scratch/output" API_FAIL=0
jq -n --arg base "$CHECKOUT_SHA" --arg head "$EXPECTED_HEAD" '{number:55,state:"open",author_association:"OWNER",base:{ref:"main",sha:$base,repo:{full_name:"axross/dotfiles"}},head:{sha:$head,repo:{full_name:"axross/dotfiles"}}}' > "$scratch/valid.json"
cases=0

run_case() {
  local step="$1" expectation="$2" change="$3" result=0
  cases=$((cases + 1))
  jq "$change" "$scratch/valid.json" > "$API_RESPONSE"
  (cd "$scratch/policy" && env API_FAIL="${API_FAIL:-0}" BASH_ENV= bash "$scratch/$step.sh") > "$scratch/result" 2>&1 || result=$?
  if [[ $expectation == pass && $result -ne 0 ]] || [[ $expectation == fail && $result -eq 0 ]]; then
    printf 'Unexpected %s result for %s (%s)\n' "$result" "$step" "$change" >&2
    cat "$scratch/result" >&2
    exit 1
  fi
}
for association in OWNER MEMBER COLLABORATOR; do
  run_case guard pass ".author_association = \"$association\""
  run_case target pass ".author_association = \"$association\""
done
for change in '.author_association="CONTRIBUTOR"' '.author_association="NONE"' '.head.repo=null' '.head.repo.full_name="outside/fork"' '.base.repo.full_name="outside/repo"' '.number=56' '.state="closed"' '.head.sha=null' '.head.sha="invalid"' 'null'; do
  run_case guard fail "$change"
  run_case target fail "$change"
done
for change in '.base.ref="other"' '.base.sha="3333333333333333333333333333333333333333"' '.head.sha="3333333333333333333333333333333333333333"'; do
  run_case target fail "$change"
  run_case audit fail "$change"
done
API_FAIL=1 run_case guard fail '.'
API_FAIL=1 run_case target fail '.'
GUARD_PULL_NUMBER='55;false' run_case guard fail '.'
GUARD_REPOSITORY='invalid' run_case guard fail '.'
mv "$scratch/policy/REVIEW.md" "$scratch/missing-policy"
run_case target fail '.'
mv "$scratch/missing-policy" "$scratch/policy/REVIEW.md"
run_case target pass '.'
grep -q '"head": "2222222222222222222222222222222222222222"' "$scratch/result"
run_case audit pass '.'
RESTORED_SHA=3333333333333333333333333333333333333333 run_case audit fail '.'
printf 'Claude review workflow checks passed (%s cases).\n' "$cases"
