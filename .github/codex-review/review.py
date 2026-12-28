import base64
import datetime as dt
import hashlib
import json
import os
import posixpath
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys
import tempfile
import unicodedata
import urllib.parse
import urllib.request

SHA = r"[0-9a-f]{40}"
TRUSTED = {"OWNER", "MEMBER", "COLLABORATOR"}
MAX_PACKET = 750_000
MAX_RESULT = 100_000
ENV = os.environ


def require(condition):
    if not condition:
        raise ValueError("Codex review guard rejected input")


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def unique_object(pairs):
    require(len(dict(pairs)) == len(pairs))
    return dict(pairs)


def text(value, limit):
    require(isinstance(value, str) and len(value.encode()) <= limit)
    return value


def utc(value):
    require(isinstance(value, str) and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z", value))
    return dt.datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ValueError("Unexpected API redirect")


class API:
    def __init__(self, repo):
        require(re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repo))
        self.prefix = f"/repos/{repo}"
        self.opener = urllib.request.build_opener(NoRedirect)

    def request(self, path, data=None, accept="application/vnd.github+json", limit=4_000_000, with_headers=False):
        require(path.startswith(self.prefix + "/") or path == self.prefix)
        request = urllib.request.Request("https://api.github.com" + path,
            data=None if data is None else json.dumps(data).encode(),
            headers={"Authorization": "Bearer " + ENV["GH_TOKEN"],
                     "Accept": accept, "X-GitHub-Api-Version": "2022-11-28",
                     "Content-Type": "application/json"})
        with self.opener.open(request, timeout=30) as response:
            raw = response.read(limit + 1)
            require(len(raw) <= limit)
            return (raw, response.headers) if with_headers else raw

    def call(self, path, data=None):
        return json.loads(self.request(path, data))

    def diff(self, number):
        return self.request(f"{self.prefix}/pulls/{number}", accept="application/vnd.github.diff", limit=MAX_PACKET).decode()

    def page(self, path):
        raw, headers = self.request(self.prefix + path, with_headers=True)
        return json.loads(raw), headers.get("Link", "")

    def next_page(self, link, path, page):
        require(isinstance(link, str))
        relations = {}
        for part in link.split(",") if link else []:
            match = re.fullmatch(r'\s*<([^>]+)>;\s*rel="(next|last|first|prev)"\s*', part)
            require(match and match[2] not in relations)
            url = urllib.parse.urlsplit(match[1])
            paths = {self.prefix + path}
            repo_id = ENV.get("GITHUB_REPOSITORY_ID", "")
            if re.fullmatch(r"[1-9][0-9]*", repo_id):
                paths.add(f"/repositories/{repo_id}{path}")
            query = urllib.parse.parse_qs(url.query, keep_blank_values=True)
            require(url.scheme == "https" and url.netloc == "api.github.com" and url.path in paths and not url.fragment
                    and set(query) == {"page", "per_page"} and query["per_page"] == ["100"]
                    and len(query["page"]) == 1 and re.fullmatch(r"[1-9][0-9]*", query["page"][0]))
            relations[match[2]] = int(query["page"][0])
        following = relations.get("next")
        require(following is None or following == page + 1)
        last = relations.get("last")
        require(last is None or last >= page and (following is not None or last == page)
                and (following is None or following <= last))
        require("prev" not in relations or relations["prev"] == page - 1)
        require("first" not in relations or relations["first"] == 1)
        return following, last

    def pages(self, path):
        result, ids, promised = [], set(), 0
        for page in range(1, 101):
            batch, link = self.page(f"{path}?per_page=100&page={page}")
            require(isinstance(batch, list) and len(batch) <= 100)
            following, last = self.next_page(link, path, page)
            require(batch or page > promised and following is None)
            require(last is None or last >= promised)
            promised = max(promised, following or 0, last or 0)
            for item in batch:
                require(type(item.get("id")) is int and item["id"] not in ids)
                ids.add(item["id"])
            result.extend(batch)
            if len(batch) < 100 and following is None:
                require(page >= promised)
                return result
        raise ValueError("History exceeds safe bound")


def visible_body(body):
    visible, comment, fence = [], False, None
    for raw in body.replace("\r\n", "\n").split("\n"):
        require("\r" not in raw)
        line = raw + "\n"
        opening = re.fullmatch(r" {0,3}(`{3,}|~{3,})(.*)", raw)
        if fence:
            if re.fullmatch(r" {0,3}" + re.escape(fence[0]) + "{" + str(len(fence)) + r",}[ \t]*", raw):
                fence = None
            visible.append("\n")
            continue
        if not comment and opening:
            require(opening[1][0] != "`" or "`" not in opening[2])
            fence = opening[1]
            visible.append("\n")
            continue
        index, cleaned = 0, []
        while index < len(line):
            if comment:
                if line.startswith("-->", index):
                    cleaned.append("   ")
                    comment = False
                    index += 3
                else:
                    require(not line.startswith("<!--", index))
                    cleaned.append("\n" if line[index] == "\n" else " ")
                    index += 1
            elif line.startswith("<!--", index):
                comment = True
                cleaned.append("    ")
                index += 4
            elif line[index] == "`":
                run = re.match(r"`+", line[index:])[0]
                closing = re.search(r"(?<!`)" + re.escape(run) + r"(?!`)", line[index + len(run):].rstrip("\r\n"))
                require(closing is not None and (index == 0 or line[index - 1] != "\\"))
                end = index + len(run) + closing.end()
                cleaned.append(line[index:end])
                index = end
            else:
                require(not line.startswith(("-->", "~~~"), index) and (line[index] != "<" or not re.match(r"<[/!?A-Za-z]", line[index:])))
                cleaned.append(line[index])
                index += 1
        visible.append("".join(cleaned))
    require(not comment and fence is None)
    return "".join(visible)


def admission(api, event):
    require(ENV["GITHUB_RUN_ATTEMPT"] == "1" and event["action"] == "created")
    repo = ENV["GITHUB_REPOSITORY"]
    require(event["repository"]["full_name"] == repo and "pull_request" in event["issue"])
    request = event["comment"]
    match = re.fullmatch(r"(?:<!-- ai-agent -->\n)?/codex-ci-review ([1-9][0-9]*) (" + SHA + r") ([1-9][0-9]*)", request["body"])
    require(match is not None)
    number, head, round_number = match.groups()
    require(len(number) <= 9 and len(round_number) <= 6 and int(number) == event["issue"]["number"])
    live = api.call(f"{api.prefix}/issues/comments/{int(request['id'])}")
    require(live["id"] == request["id"] and live["body"] == request["body"]
            and live["user"]["login"] == request["user"]["login"]
            and live["author_association"] in TRUSTED and request["author_association"] in TRUSTED
            and live["created_at"] == live["updated_at"]
            and live["issue_url"] == f"https://api.github.com{api.prefix}/issues/{number}")
    metadata = api.call(api.prefix)
    branch = metadata["default_branch"]
    require(branch == event["repository"]["default_branch"])
    policy = api.call(f"{api.prefix}/commits/{urllib.parse.quote(branch, safe='')}")["sha"]
    require(re.fullmatch(SHA, policy) and policy == ENV["GITHUB_SHA"])
    pr = api.call(f"{api.prefix}/pulls/{number}")
    require(pr["number"] == int(number) and pr["state"] == "open"
            and pr["author_association"] in TRUSTED and pr["user"]["type"] == "User"
            and pr["head"]["repo"]["full_name"] == repo and pr["base"]["repo"]["full_name"] == repo
            and pr["base"]["repo"]["default_branch"] == branch
            and pr["base"]["ref"] == branch and pr["head"]["sha"] == head
            and re.fullmatch(SHA, pr["base"]["sha"]))
    if pr["base"]["sha"] != policy:
        comparison = api.call(f"{api.prefix}/compare/{pr['base']['sha']}...{policy}")
        require(comparison["status"] == "ahead" and comparison["merge_base_commit"]["sha"] == pr["base"]["sha"])
    cutover = ENV["CODEX_REVIEW_ENABLED_FROM"]
    require(utc(pr["created_at"]) > utc(cutover))
    body = text(pr["body"], 100_000)
    require(event["issue"]["state"] == "open" and event["issue"]["body"] == body)
    visible = visible_body(body)
    declarations = [line for line in visible.split("\n") if line.startswith("Review route:")]
    require(declarations == ["Review route: codex / codex-ci"])
    criteria = re.findall(r"(?im)^## Acceptance criteria[^\S\n]*\n(.*?)(?=^## |\Z)", visible, re.S)
    require(len(criteria) == 1 and criteria[0].strip())
    snapshot = dict(repo=repo, pr=int(number), head=head, round=int(round_number), target=branch,
                    policy=policy, base=pr["base"]["sha"], body_sha256=digest(body),
                    request=int(request["id"]), request_sha256=digest(live["body"]),
                    requester=live["user"]["login"], author=pr["user"]["login"],
                    cutover=cutover, run=ENV["GITHUB_RUN_ID"], attempt=1)
    require(re.fullmatch(r"[1-9][0-9]*", snapshot["run"]))
    return snapshot, body


def receipt_key(state):
    return f"<!-- codex-ci-receipt {state['repo']}#{state['pr']} round {state['round']} -->"


def receipt_body(state):
    identity = {key: value for key, value in state.items() if key != "receipt"}
    return receipt_key(state) + "\nCodex CI round reserved before inference. Failure or cancellation consumes this round.\n" + json.dumps(identity, sort_keys=True)


def bot(item):
    return item["user"]["login"] == "github-actions[bot]" and item["user"]["type"] == "Bot"


def receipts(api, state):
    history = api.pages(f"/issues/{state['pr']}/comments")
    require(any(item["id"] == state["request"] and digest(text(item.get("body"), 200_000)) == state["request_sha256"] for item in history))
    return [item for item in history
            if bot(item) and receipt_key(state) in text(item.get("body"), 200_000)]


def check_receipt(api, state):
    matches = receipts(api, state)
    require(len(matches) == 1 and matches[0]["id"] == state["receipt"]
            and matches[0]["body"] == receipt_body(state))


def current(api, event, state):
    fresh, body = admission(api, event)
    require(fresh == {key: value for key, value in state.items() if key != "receipt"})
    check_receipt(api, state)
    return body


def git(args, cwd, env):
    result = subprocess.run(["git", "--no-pager", *args], cwd=cwd, env=env,
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True)
    require(len(result.stdout) <= MAX_PACKET)
    return result.stdout


def matching_diff(platform, local):
    # only the platform's abbreviated index hashes may differ
    left, right = platform.split("\n"), local.split("\n")
    require(len(left) == len(right))
    for actual, expected in zip(left, right):
        if actual == expected:
            continue
        pattern = r"index ([0-9a-f]{7,40})\.\.([0-9a-f]{7,40})( [0-7]{6})?"
        a, b = re.fullmatch(pattern, actual), re.fullmatch(pattern, expected)
        require(a and b and b[1].startswith(a[1]) and b[2].startswith(a[2]) and a[3] == b[3])


def material(api, state, body):
    # never check out a proposed path or follow a proposed symlink
    with tempfile.TemporaryDirectory(prefix="codex-material-") as folder:
        env = {"PATH": ENV["PATH"], "HOME": folder, "GIT_CONFIG_NOSYSTEM": "1",
               "GIT_CONFIG_GLOBAL": os.devnull, "GIT_TERMINAL_PROMPT": "0",
               "GIT_CONFIG_COUNT": "1", "GIT_CONFIG_KEY_0": "http.extraHeader",
               "GIT_CONFIG_VALUE_0": "AUTHORIZATION: basic " + base64.b64encode(("x-access-token:" + ENV["GH_TOKEN"]).encode()).decode()}
        git(["init", "--bare", "repo"], folder, env)
        bare = str(Path(folder) / "repo")
        git(["fetch", "--quiet", "--no-tags", "--no-recurse-submodules", "--no-write-fetch-head",
             f"https://github.com/{state['repo']}.git", state["policy"], state["head"], state["base"]], bare, env)
        git(["merge-base", "--is-ancestor", state["base"], state["policy"]], bare, env)
        merge = git(["merge-base", state["policy"], state["head"]], bare, env).decode().strip()
        require(re.fullmatch(SHA, merge))
        local_diff = git(["diff", "--no-ext-diff", "--no-textconv", "--find-renames", "--full-index", "--unified=3",
                    merge, state["head"], "--"], bare, env).decode()
        diff = api.diff(state["pr"])
        require(diff and not re.search(r"(?m)^(?:GIT binary patch|Binary files )", diff))
        matching_diff(diff, local_diff)

        def files(revision):
            records = git(["ls-tree", "-rz", "--full-tree", revision], bare, env).decode().split("\0")
            return {record.split("\t", 1)[1]: record.split(" ", 1)[0] for record in records if record}

        def read(revision, path):
            return git(["show", f"{revision}:{path}"], bare, env).decode()

        trusted, proposed = files(state["policy"]), files(state["head"])
        changed = git(["diff", "--name-only", "-z", "--no-renames", merge, state["head"], "--"], bare, env).decode().split("\0")[:-1]
        owners = {"AGENTS.md", "CLAUDE.md", "REVIEW.md", "README.md", "skills-lock.json", "docs/index.md",
                  "docs/contributing/configuration-safety.md", "docs/contributing/ai-agents/claude-code.md",
                  "docs/contributing/ai-agents/subagents.md", "docs/governance/post-push-review.md",
                  ".agents/skills/software-development/SKILL.md", ".agents/skills/professional-behavior/SKILL.md"}
        owners.update(f".agents/skills/software-development/references/{name}.md" for name in
                      ["verification", "code-quality", "topic-specific-skills", "current-docs", "change-management"])
        owners.update(f".agents/skills/professional-behavior/references/{name}.md" for name in
                      ["accuracy-discipline", "uncertainty-triage", "external-research", "reporting"])
        head_required = {"AGENTS.md", "CLAUDE.md", "REVIEW.md"}
        head_dependencies = set()
        skills = {"code-review", "quality-assurance"}
        if any(path.endswith((".md", ".md.tmpl")) for path in changed):
            skills.add("technical-document-authoring")
        if any(path.startswith("docs/") for path in changed):
            owners.add("docs/contributing/documentation.md")
            skills.add("living-project-documentation")
        if any(path.startswith((".github/", "config/")) or path.endswith((".py", ".js", ".mjs", ".sh", ".ps1")) for path in changed):
            skills.update({"application-security", "code-maintainability", "shell-script-authoring"})
            owners.add(".agents/skills/software-development/references/comments.md")
        if any("skills/" in path or path == "skills-lock.json" for path in changed):
            skills.update({"agent-skill-authoring", "agent-skill-management"})
        if any(path.startswith("config/") for path in changed):
            head_required.update({"docs/profiles.md", "config/.chezmoidata/machines.json", "config/.chezmoiignore"})
        machine_dependencies = {"config/.chezmoi.toml.tmpl", "config/.chezmoiignore", "config/.chezmoidata/machines.json",
                                "config/.chezmoitemplates/check-machine"}
        if any(path in machine_dependencies for path in changed):
            head_dependencies.update(machine_dependencies)
            owners.update({"docs/contributing/testing/verification-commands.md", "docs/contributing/testing/deployment-checks.md"})
        if any(path in {"config/dot_codex/modify_private_config.toml", "config/.chezmoitemplates/codex-config"} for path in changed):
            head_required.update({"config/dot_codex/modify_private_config.toml", "config/.chezmoitemplates/codex-config",
                                  "docs/contributing/testing/codex-checks.md"})
        if any(path.startswith(".github/") for path in changed):
            owners.update({"docs/governance/change-authority.md", "docs/contributing/change-delivery.md"})
            head_required.add("docs/contributing/testing/verification-commands.md")
        if any(path.startswith(".github/codex-review/") or path in {".github/workflows/codex-review.yaml", ".github/workflows/actions.lock"} for path in changed):
            head_required.add("docs/operations/ci/codex-review-adapter.md")
            head_dependencies.update({".github/workflows/codex-review.yaml", ".github/codex-review/assess.py",
                                      ".github/codex-review/review.py"})
        if any(path.startswith(".github/actions/reviewer-gh/") or path in {".github/workflows/claude-review.yaml", ".github/workflows/actions.lock"} for path in changed):
            head_required.add("docs/operations/ci/claude-review-adapter.md")
            head_dependencies.update({".github/workflows/claude-review.yaml", ".github/actions/reviewer-gh/action.yaml",
                                      ".github/actions/reviewer-gh/client.mjs", ".github/actions/reviewer-gh/setup.mjs",
                                      ".github/actions/reviewer-gh/finish.mjs", ".github/actions/reviewer-gh/helper.mjs"})
        exceptions = {"index.md", "global-skill-bodies.md"}
        if ".github/workflows/actions.lock" in changed:
            exceptions.update({"claude-ci-credentials.md", "claude-ci-review-arrangements.md"})
        exception_routes = {
            "claude-review": ["claude-ci-credentials.md", "claude-ci-review-arrangements.md"],
            "reviewer-gh": ["claude-ci-credentials.md", "claude-ci-review-arrangements.md"],
            "mise": ["mise-trust-and-install-release.md"],
            "mobile": ["device-queue-waits.md"],
            "codex-questions": ["codex-human-waits.md"],
            "issue-metadata": ["github-issue-metadata-writes.md"],
            "github-issues": ["github-issue-metadata-writes.md"],
            "skill-exceptions": ["register-policy.md"],
        }
        for token, entries in exception_routes.items():
            if any(token in path for path in changed):
                exceptions.update(entries)
        if any(path.startswith("config/") for path in changed):
            exceptions.add("machine-change-issue-links.md")
        owners.update("docs/governance/skill-exceptions/" + name for name in exceptions)
        owners.update(head_required)
        owners.update(f".agents/skills/{skill}/SKILL.md" for skill in skills)
        require(all(path in trusted and trusted[path] == "100644" for path in owners))
        require(all(path in proposed and proposed[path] in {"100644", "100755"} for path in head_required | head_dependencies))
        omitted = {".agents/skills/living-project-documentation/references/bootstrapping.md"}
        if not any(path.startswith("docs/") and path.endswith(("index.md", "glossary.md")) for path in changed):
            omitted.add(".agents/skills/living-project-documentation/references/documentation-structure.md")
        for skill in skills:
            body_path = f".agents/skills/{skill}/SKILL.md"
            for reference in re.findall(r"\]\(\./(references/[^)#]+\.md)(?:#[^)]*)?\)", read(state["policy"], body_path)):
                path = f".agents/skills/{skill}/{reference}"
                if path not in omitted:
                    owners.add(path)
        require(all(path in trusted and trusted[path] == "100644" for path in owners))
        policy_paths = owners | {path for path in changed if path.startswith("docs/") and path in trusted}
        policies = {}
        for path in sorted(policy_paths):
            require(trusted[path] == "100644")
            value = read(state["policy"], path)
            require(value.strip() and "\0" not in value)
            policies[path] = value
        hashes = re.findall(r"^([0-9a-f]{64}) \*(\.(?:claude|codex)/agents/[^\s]+)$",
                            policies["docs/contributing/ai-agents/subagents.md"], re.M)
        require(len(hashes) == 6)
        hash_evidence = []
        for expected, path in hashes:
            require(path in proposed and proposed[path] == "100644")
            actual = digest(read(state["head"], path))
            hash_evidence.append(dict(path=path, expected=expected, actual=actual, matches=actual == expected))
        neighbors = set()
        current_path, in_hunk = None, False
        for line in diff.split("\n"):
            if line.startswith("diff --git "):
                current_path, in_hunk = None, False
            elif not in_hunk and (line.startswith("+++ b/") or line.startswith("--- a/")):
                current_path = line[6:]
            elif line.startswith("@@ "):
                in_hunk = True
            elif current_path and in_hunk and line[:1] in {"+", "-"}:
                for linked in re.findall(r"\]\(([^)#]+)(?:#[^)]*)?\)|[\"'](\.{1,2}/[^\"']+)[\"']", line[1:]):
                    target = posixpath.normpath(posixpath.join(posixpath.dirname(current_path), next(item for item in linked if item)))
                    if target in proposed:
                        neighbors.add(target)
        for path in changed:
            if not path.endswith((".md", ".md.tmpl")):
                neighbors.update(candidate for candidate in proposed
                                 if str(PurePosixPath(candidate).parent) == str(PurePosixPath(path).parent))
        content = {}
        for path in sorted(set(changed + list(neighbors) + list(head_required | head_dependencies) + [path for _, path in hashes])):
            if path in proposed:
                require(proposed[path] in {"100644", "100755", "120000"})
                value = read(state["head"], path)
                require("\0" not in value)
                require(path not in head_required | head_dependencies or value.strip())
                if path not in changed and policies.get(path) == value:
                    content[path] = dict(mode=proposed[path], same_bytes_as_trusted_policy=path, sha256=digest(value))
                else:
                    content[path] = dict(mode=proposed[path], text=value)
        packet = dict(identity=state, merge_base=merge, trusted_policy=policies,
                      untrusted_pr_body=body, untrusted_diff=diff, untrusted_head_files=content,
                      changed_paths=changed, subagent_hashes=hash_evidence,
                      required_head_paths=sorted(head_required), required_head_dependencies=sorted(head_dependencies),
                      skill_catalog={path: re.search(r"(?m)^description: (.+)$", read(state["policy"], path))[1]
                                     for path in trusted if path.endswith("/SKILL.md")},
                      context="Full changed head files, known CI caller groups, local links/imports on changed lines and non-document directory neighbors supplied; symlinks are literal data. A head entry with same_bytes_as_trusted_policy names identical full bytes in trusted_policy, independently read at head and SHA-256 checked. Report any additional required context or applicable policy not supplied as missing with reachability.")
        packet["identity"] = {key: value for key, value in state.items() if key != "receipt"}
        encoded = json.dumps(packet, ensure_ascii=True)
        require(len(encoded.encode()) <= MAX_PACKET)
        return encoded, anchors(diff, changed)


def anchors(diff, changed):
    result, path, old, new, old_left, new_left = set(), None, 0, 0, 0, 0
    for line in diff.split("\n"):
        if line.startswith("diff --git "):
            require(old_left == new_left == 0)
            path = None
        elif line.startswith("@@ "):
            require(old_left == new_left == 0)
            match = re.match(r"@@ -([0-9]+)(?:,([0-9]+))? \+([0-9]+)(?:,([0-9]+))? @@", line)
            require(match is not None and path is not None)
            old, old_left, new, new_left = int(match[1]), int(match[2] or 1), int(match[3]), int(match[4] or 1)
        elif old_left or new_left:
            if line.startswith("\\ No newline at end of file"):
                continue
            require(path and line[:1] in {" ", "+", "-"})
            if line[0] == "-":
                require(old_left > 0)
                result.add((path, "LEFT", old))
            if line[0] != "+":
                old_left -= 1
                old += 1
            if line[0] != "-":
                require(new_left > 0)
                result.add((path, "RIGHT", new))
                new_left -= 1
                new += 1
            require(old_left >= 0 and new_left >= 0)
        elif line.startswith("+++ b/") or line.startswith("--- a/"):
            candidate = line[6:]
            require(candidate in changed)
            path = candidate
    require(old_left == new_left == 0)
    return result


def model_text(value, limit):
    value = text(value, limit)
    require(value.strip() and all(char == "\n" or unicodedata.category(char) not in {"Cc", "Cf", "Cs"} for char in value))
    require(not re.search(r"@(?:claude|codex)\b|/codex-ci-review\b|<!--\s*(?:ai-agent|codex-ci-receipt)", value, re.I))
    require(not re.search(r"\b[0-9]+\s+(?:important|nits?)\b|\b(?:important|nits?)\s*[:=]\s*[0-9]+", value, re.I))
    return value


def literal(value):
    fence = "`" * max(3, max((len(run) + 1 for run in re.findall(r"`+", value)), default=0))
    return fence + "text\n" + value + "\n" + fence


def output(value, valid_anchors):
    require(isinstance(value, dict) and set(value) == {"findings", "limitations"})
    require(isinstance(value["findings"], list) and len(value["findings"]) <= 40)
    require(isinstance(value["limitations"], list) and len(value["limitations"]) <= 40)
    inline, unanchored, counts = [], [], {"Important": 0, "Nit": 0}
    for finding in value["findings"]:
        require(isinstance(finding, dict) and set(finding) == {"severity", "title", "body", "path", "side", "line", "anchor_reason"})
        severity = finding["severity"]
        require(severity in counts)
        counts[severity] += 1
        title, detail = model_text(finding["title"], 120), model_text(finding["body"], 3000)
        reason = text(finding["anchor_reason"], 1000)
        rendered = f"**{severity}**\n\n" + literal(title + "\n\n" + detail)
        if finding["path"] is None:
            require(finding["line"] is None and finding["side"] is None)
            unanchored.append(rendered + "\n\nNo diff anchor:\n" + literal(model_text(reason, 1000)))
        else:
            path, side, line = finding["path"], finding["side"], finding["line"]
            require(isinstance(path, str) and type(line) is int and side in {"LEFT", "RIGHT"}
                    and (path, side, line) in valid_anchors and not reason)
            inline.append(dict(path=path, side=side, line=line, body=rendered))
    limitations = []
    for item in value["limitations"]:
        require(isinstance(item, dict) and set(item) == {"material", "reason", "reachable"}
                and type(item["reachable"]) is bool)
        limitations.append("Reachable: " + str(item["reachable"]).lower() + "\n\n" +
                           literal(model_text(item["material"], 500) + "\n\n" + model_text(item["reason"], 1500)))
    require(len({json.dumps(item, sort_keys=True) for item in inline}) == len(inline))
    return inline, "\n\n".join([f"{counts['Important']} important, {counts['Nit']} nits",
                                "Unanchored findings:\n" + ("\n\n".join(unanchored) or "None."),
                                "Limitations and missing required material:\n" + ("\n".join(limitations) or "None reported.")])


def publish(api, event, state, value):
    body = current(api, event, state)
    _, valid_anchors = material(api, state, body)
    inline, assessment = output(value, valid_anchors)
    token = f"Codex CI round {state['round']} · request {state['request']} · run {state['run']}/1"
    reviews = api.pages(f"/pulls/{state['pr']}/reviews")
    require(not any(token in (item.get("body") or "") for item in reviews))
    summary = (f"<!-- ai-agent -->\n{assessment}\n\n{token}\n\nReviewed identities:\n" +
               json.dumps(state, sort_keys=True) + "\n\nMaterial supplied: trusted policy, PR criteria, complete merge-base diff, changed head files, local links/imports on changed lines, non-document directory neighbors and six subagent hash comparisons. Availability does not prove observed model consumption.")
    text(summary, 60_000)
    current(api, event, state)
    posted = api.call(f"{api.prefix}/pulls/{state['pr']}/reviews",
                      dict(commit_id=state["head"], event="COMMENT", body=summary, comments=inline))
    require(type(posted.get("id")) is int)
    review = api.call(f"{api.prefix}/pulls/{state['pr']}/reviews/{posted['id']}")
    require(bot(review) and review["state"] == "COMMENTED" and review["commit_id"] == state["head"]
            and review["body"] == summary and review.get("submitted_at"))
    comments = api.pages(f"/pulls/{state['pr']}/reviews/{posted['id']}/comments")
    require(len(comments) == len(inline))
    expected = sorted((item["path"], item["side"], item["line"], item["body"]) for item in inline)
    actual = []
    for item in comments:
        require(bot(item) and item["original_commit_id"] == state["head"]
                and item["pull_request_review_id"] == posted["id"])
        actual.append((item["path"], item["side"], item["original_line"], item["body"]))
    require(sorted(actual) == expected)
    current(api, event, state)
    print(f"Verified advisory review {posted['id']}; PR {state['pr']}; head {state['head']}; round {state['round']}")


def main():
    operation = sys.argv[1]
    event = json.loads(Path(ENV["GITHUB_EVENT_PATH"]).read_text())
    api = API(ENV["GITHUB_REPOSITORY"])
    if operation == "receipt":
        state, _ = admission(api, event)
        require(not receipts(api, state))
        created = api.call(f"{api.prefix}/issues/{state['pr']}/comments", {"body": receipt_body(state)})
        require(type(created.get("id")) is int)
        state["receipt"] = created["id"]
        current(api, event, state)
        with open(ENV["GITHUB_OUTPUT"], "a") as handle:
            handle.write("admission=" + base64.b64encode(json.dumps(state).encode()).decode() + "\n")
        print("Reserved Codex CI round and verified receipt")
    else:
        state = json.loads(base64.b64decode(ENV["ADMISSION"], validate=True))
        body = current(api, event, state)
        if operation == "check":
            print("Reconfirmed current admission and reserved round")
        elif operation == "packet":
            packet, _ = material(api, state, body)
            Path(sys.argv[2]).write_text(packet)
        elif operation == "publish":
            raw = Path(sys.argv[2]).read_bytes()
            require(len(raw) <= MAX_RESULT)
            publish(api, event, state, json.loads(raw, object_pairs_hook=unique_object))
        else:
            raise ValueError("Unknown operation")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        # api failures and model text can contain private inputs: never echo them.
        print("Codex CI stopped; admission, material or publication could not be confirmed.", file=sys.stderr)
        sys.exit(1)
