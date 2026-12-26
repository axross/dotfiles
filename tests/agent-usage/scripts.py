"""the PowerShell versions run only when a PowerShell 7 path is given."""

import datetime
import json
import os
import plistlib
import shutil
import socket
import subprocess
import tempfile
import time

import schema
from receiver import Receiver
from run import FORBIDDEN, REPO, TEMPLATE, Alloy, free_port, plain, render

HOOKS = os.path.join(REPO, "config/dot_codex/hooks")
OWNER = os.path.join(REPO, "config/dot_config/alloy")
ALLOY_JOB, TASKS_JOB = "local.agent-usage-alloy", "local.agent-usage-tasks"

REPOSITORY = ("report-repository", {"type": "command", "timeout": 5})
BACKGROUND = ("report-usage", {"type": "command", "async": True})
WAITED = ("report-usage", {"type": "command", "timeout": 3})
HANDLERS = {
    "SessionStart": [REPOSITORY, BACKGROUND],
    "SubagentStart": [REPOSITORY],
    "Stop": [BACKGROUND],
    "SubagentStop": [BACKGROUND],
    "Interrupt": [WAITED],
    "SessionEnd": [WAITED],
}

# the entry that another tool owns in the same file, plus content that a
# rewrite could damage.
EXISTING = {
    "description": "existing <hooks> & 'quotes' é",
    "hooks": {
        "SessionStart": [
            {
                "matcher": "",
                "hooks": [
                    {
                        "type": "command",
                        "command": "/bin/sh -c 'rex __internal session-start --agent codex || true'",
                        "timeout": 10,
                    }
                ],
            }
        ],
        "Stop": [{"hooks": [{"type": "command", "command": "true", "async": True}]}],
    },
}

# (name, origin or None for no origin, expected repository or None)
ORIGINS = [
    ("https", "https://example.invalid/never-owner/DotFiles.git", "dotfiles"),
    ("scp", "git@example.invalid:never-owner/Tools.git/", "tools"),
    ("ssh", "ssh://git@example.invalid:22/never-owner/app.js", "app.js"),
    ("none", None, None),
    ("path", "/Users/never-user/never-repo.git", None),
    ("relative", "../never-repo", None),
    ("file", "file:///never-user/never-repo.git", None),
    ("drive", "C:/never-user/never-repo", None),
    ("host", "https://never.example.invalid", None),
    ("host-slash", "https://never.example.invalid/", None),
    ("port-slash", "https://never.example.invalid:8443//", None),
    ("upper-suffix", "https://example.invalid/never-owner/Notes.GIT", "notes"),
]


def environment(home, port):
    return {
        "PATH": "/usr/bin:/bin",
        "HOME": home,
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_CONFIG_NOSYSTEM": "1",
        "AGENT_USAGE_PORT": str(port),
    }


def make_repository(root, name, origin):
    path = os.path.join(root, name)
    env = environment(root, 0)
    subprocess.run(["git", "init", "--quiet", path], check=True, env=env)
    if origin:
        subprocess.run(["git", "-C", path, "remote", "add", "origin", origin], check=True, env=env)
    return path


def hook_input(event, session, cwd, **extra):
    return json.dumps(
        {
            "hook_event_name": event,
            "session_id": session,
            "cwd": cwd,
            "model": "never-model",
            "transcript_path": "/Users/never-user/never-transcript.jsonl",
            "permission_mode": "never-mode",
            "source": "startup",
            **extra,
        },
        # Codex sends UTF-8, not escapes.
        ensure_ascii=False,
    )


def run_hook(command, stdin, env):
    started = time.monotonic()
    result = subprocess.run(command, input=stdin, env=env, capture_output=True, encoding="utf-8", timeout=30)
    problems = []
    if result.returncode != 0:
        problems.append("exit %d" % result.returncode)
    if result.stdout or result.stderr:
        problems.append("output %r" % (result.stdout + result.stderr)[:200])
    return problems, time.monotonic() - started


def check_delivery(binary, work, label, command):
    """run the hook against a real Alloy and compare what reaches the receiver."""
    failures = []
    alloy = Alloy(binary, work, "axmb", "darwin")
    try:
        alloy.wait_ready()
        root = tempfile.mkdtemp(dir=work)
        env = environment(root, alloy.port)
        if label == "pwsh":
            env["PATH"] += ":" + os.path.dirname(command[0])
        calls, expected = [], []

        def base(thread, session=None, source="SessionStart"):
            return {
                "schema_version": 1,
                "event": "session.context" if source == "SessionStart" else "subagent.run",
                "agent": "codex",
                "machine": "axmb",
                "source_event": source,
                "thread_id": thread,
                "session_id": session or thread,
            }

        for name, origin, repository in ORIGINS:
            session = "%s-%s" % (label, name)
            path = make_repository(root, name, origin)
            calls.append(hook_input("SessionStart", session, path))
            record = base(session)
            if repository:
                record["repository"] = repository
            expected.append(record)
        for name, repository in (("https", "dotfiles"), ("none", None)):
            thread = "%s-agent-%s" % (label, name)
            calls.append(
                hook_input(
                    "SubagentStart",
                    "parent",
                    os.path.join(root, name),
                    agent_id=thread,
                    agent_type="reviewer",
                    turn_id="never-turn",
                )
            )
            record = {**base(thread, "parent", "SubagentStart"), "subagent_type": "reviewer"}
            if repository:
                record["repository"] = repository
            expected.append(record)
        path = make_repository(root, "never \u65e5\u672c r\u00e9po", ORIGINS[0][1])
        calls.append(hook_input("SessionStart", "%s-non-ascii" % label, path))
        expected.append({**base("%s-non-ascii" % label), "repository": ORIGINS[0][2]})
        calls.append(hook_input("SessionStart", "%s-nodir" % label, "/never/missing"))
        expected.append(base("%s-nodir" % label))
        # a missing thread ID cannot identify a record.
        calls.append(hook_input("SessionStart", "", os.path.join(root, "https")))
        calls.append(hook_input("SubagentStart", "parent", os.path.join(root, "https"), agent_id=""))
        # another hook event sends nothing.
        calls.append(hook_input("Stop", "%s-stop" % label, os.path.join(root, "https")))
        calls.append("never, not JSON")

        for stdin in calls:
            problems, _ = run_hook(command, stdin, env)
            failures += ["%s hook: %s" % (label, problem) for problem in problems]

        actual = [plain(record.get("attributes")) for _, _, record in alloy.wait_records(len(expected))]
        key = lambda item: json.dumps(item, sort_keys=True)
        if sorted(map(key, actual)) != sorted(map(key, expected)):
            failures.append(
                "%s hook records: got %r, expected %r" % (label, sorted(map(key, actual)), sorted(map(key, expected)))
            )
        impacts = schema.shell_impacts(TEMPLATE)
        for record in actual:
            failures += ["%s hook, schema: %s" % (label, problem) for problem in schema.check(record, impacts)]
        for _, _, body in alloy.receiver.snapshot():
            if FORBIDDEN in body.lower():
                failures.append("%s hook: forbidden value in output" % label)
    finally:
        alloy.stop()
    return failures


def check_without_alloy(work, label, command):
    """the hook must succeed in time when nothing listens or nothing answers."""
    failures = []
    root = tempfile.mkdtemp(dir=work)
    path = make_repository(root, "repo", ORIGINS[0][1])
    stdin = hook_input("SessionStart", "stopped", path)
    with socket.socket() as silent:
        silent.bind(("127.0.0.1", 0))
        silent.listen()
        for state, port in (("stopped", free_port()), ("silent", silent.getsockname()[1])):
            env = environment(root, port)
            if label == "pwsh":
                env["PATH"] += ":" + os.path.dirname(command[0])
            problems, seconds = run_hook(command, stdin, env)
            failures += ["%s hook, Alloy %s: %s" % (label, state, problem) for problem in problems]
            # hooks.json gives the handler 5 seconds.
            if seconds >= 5:
                failures.append("%s hook, Alloy %s: took %.1f s" % (label, state, seconds))
    return failures


def read(path):
    with open(path, "rb") as handle:
        return handle.read()


def check_hook_commands(work, label, command):
    failures = []
    root = tempfile.mkdtemp(dir=work)
    # PowerShell writes its own files under HOME, so keep that apart.
    env = environment(tempfile.mkdtemp(dir=work), 0)

    def edit(action, path):
        return subprocess.run(command + [action, path], env=env, capture_output=True, text=True, timeout=60)

    def expect(condition, message):
        if not condition:
            failures.append("%s hooks.json: %s" % (label, message))

    path = os.path.join(root, "hooks.json")
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(EXISTING, handle, indent=2)
    os.chmod(path, 0o600)
    original = read(path)

    def is_appended(groups, name):
        if len(groups) != len(HANDLERS[name]):
            return False
        for group, (script, rest) in zip(groups, HANDLERS[name]):
            if list(group) != ["hooks"] or len(group["hooks"]) != 1:
                return False
            handler = dict(group["hooks"][0])
            if script not in handler.pop("command", "") or handler != rest:
                return False
        return True

    result = edit("hook-add", path)
    expect(result.returncode == 0, "add failed: " + result.stderr[:300])
    added = json.loads(read(path))
    # Windows keeps access rules instead of a mode.
    if label == "bash":
        expect(os.stat(path).st_mode & 0o077 == 0, "add widened the file mode")
    expect(read(path + ".agent-usage.bak") == original, "no backup of the previous file")
    expect(added["description"] == EXISTING["description"], "description changed")
    expect(sorted(added["hooks"]) == sorted(HANDLERS), "events after add")
    for name in HANDLERS:
        before = EXISTING["hooks"].get(name, [])
        groups = added["hooks"].get(name, [])
        expect(groups[: len(before)] == before, "%s entries changed" % name)
        expect(is_appended(groups[len(before) :], name), "%s appended entries: %r" % (name, groups[len(before) :]))

    once = read(path)
    result = edit("hook-add", path)
    expect(result.returncode == 0 and read(path) == once, "a second add changed the file")

    result = edit("hook-remove", path)
    expect(result.returncode == 0, "remove failed: " + result.stderr[:300])
    expect(json.loads(read(path)) == EXISTING, "remove did not leave the original entries")
    removed = read(path)
    edit("hook-remove", path)
    expect(read(path) == removed, "a second remove changed the file")

    # a file that the repository hook is already in, with another entry after it:
    # the usage hook goes after both, so neither moves.
    other = {"hooks": [{"type": "command", "command": "true"}]}
    earlier = json.loads(once)
    for name, handlers in HANDLERS.items():
        ours = [group for group in earlier["hooks"][name] if "report-usage" in json.dumps(group)]
        earlier["hooks"][name] = [group for group in earlier["hooks"][name] if group not in ours]
    for name in ("SessionStart", "SubagentStart"):
        earlier["hooks"][name].append(other)
    for name in ("SubagentStop", "Interrupt", "SessionEnd"):
        earlier["hooks"][name] = [other]
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(earlier, handle)
    edit("hook-add", path)
    later = json.loads(read(path))
    for name, groups in earlier["hooks"].items():
        expect(later["hooks"].get(name, [])[: len(groups)] == groups, "%s: earlier entries moved" % name)
    edit("hook-remove", path)
    left = json.loads(read(path))["hooks"]
    expect(left["SubagentStop"] == [other] and left["Stop"] == EXISTING["hooks"]["Stop"], "remove took another entry")

    # a group that holds our handlers next to another one keeps the other.
    shared = json.loads(once)
    ours = [group["hooks"][0] for group in shared["hooks"]["SessionStart"][1:]]
    del shared["hooks"]["SessionStart"][1:]
    shared["hooks"]["SessionStart"][0]["hooks"] += ours
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(shared, handle)
    edit("hook-remove", path)
    expect(json.loads(read(path))["hooks"]["SessionStart"] == EXISTING["hooks"]["SessionStart"], "shared group")

    fresh = os.path.join(root, "new", "hooks.json")
    result = edit("hook-add", fresh)
    expect(result.returncode == 0 and os.path.exists(fresh), "add did not create a missing file")
    if os.path.exists(fresh):
        new = json.loads(read(fresh))["hooks"]
        expect(list(new) == list(HANDLERS), "new file's events")
        expect(all(is_appended(new.get(name, []), name) for name in HANDLERS), "new file's entries")
        usage = new["Stop"][0]["hooks"][0]["command"]
        if label == "bash":
            failures.extend("bash usage hook: " + item for item in check_usage_command(usage, env["HOME"]))
        else:
            expect(usage == os.path.join(env["HOME"], ".config", "alloy", "report-usage.cmd"), "usage command " + usage)
            expect(not check_wrapper(), "wrapper: %r" % check_wrapper())
            # an unquoted command cannot hold a space, so nothing is added.
            spaced_env = dict(env, HOME=tempfile.mkdtemp(prefix="with space ", dir=work))
            target = os.path.join(root, "spaced.json")
            result = subprocess.run(command + ["hook-add", target], env=spaced_env, capture_output=True, text=True, timeout=60)
            expect(result.returncode != 0 and not os.path.exists(target), "added a command that needs quoting")

    missing = os.path.join(root, "absent", "hooks.json")
    edit("hook-remove", missing)
    expect(not os.path.exists(missing), "remove created a file")

    for content in (b"{never json", b"", b"[]", b"{} {}", b'{"hooks": []}', b'{"hooks": {"SessionStart": {}}}'):
        with open(path, "wb") as handle:
            handle.write(content)
        result = edit("hook-add", path)
        expect(result.returncode != 0 and read(path) == content, "did not refuse %r" % content)

    link = os.path.join(root, "link.json")
    os.symlink(path, link)
    with open(path, "wb") as handle:
        handle.write(b"{}")
    result = edit("hook-add", link)
    expect(result.returncode != 0 and os.path.islink(link) and read(path) == b"{}", "edited through a link")

    leftovers = [name for name in os.listdir(root) if name not in ("hooks.json", "hooks.json.agent-usage.bak", "new", "link.json")]
    expect(not leftovers, "temporary files left: %r" % leftovers)
    return failures


def write(path, content, mode=0o644):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as handle:
        handle.write(content)
    os.chmod(path, mode)


def check_usage_command(command, home):
    failures = []
    env = environment(home, 0)
    stdin = hook_input("Stop", "usage", "/never")
    problems, _ = run_hook(["/bin/sh", "-c", command], stdin, env)
    failures += ["without Node: " + problem for problem in problems]
    record = os.path.join(home, "node.args")
    # it fails and speaks, as a broken script would.
    write(
        os.path.join(home, ".local/share/mise/installs/node/latest/bin/node"),
        '#!/bin/sh\nprintf "%s\\n" "$@" >"$HOME/node.args"\ncat >>"$HOME/node.args"\necho never\necho never >&2\nexit 1\n',
        0o755,
    )
    problems, _ = run_hook(["/bin/sh", "-c", command], stdin, env)
    failures += ["with a failing script: " + problem for problem in problems]
    given = read(record).decode("utf-8") if os.path.exists(record) else ""
    if given != "%s/.codex/hooks/report-usage.mjs\n%s" % (home, stdin):
        failures.append("Node got %r" % given[:200])
    return failures


def check_wrapper():
    """the Windows wrapper runs only on Windows; read what it says."""
    lines = read(os.path.join(OWNER, "report-usage.cmd")).decode("ascii").splitlines()
    found = [line for line in lines if not line.startswith("rem ")]
    wanted = [
        "@echo off",
        'set "NoDefaultCurrentDirectoryInExePath=1"',
        '"%LOCALAPPDATA%\\mise\\installs\\node\\latest\\node.exe" "%USERPROFILE%\\.codex\\hooks\\report-usage.mjs" >nul 2>&1',
        "exit /b 0",
    ]
    return [] if found == wanted else found


LAUNCHCTL = """#!/bin/bash
echo "$*" >>"$HOME/launchctl.calls"
case "$1" in
  print) [[ -e "$HOME/loaded/${2##*/}" ]] ;;
  bootstrap) name="${3##*/}"; touch "$HOME/loaded/${name%.plist}" ;;
  bootout) rm "$HOME/loaded/${2##*/}" ;;
  kickstart) [[ -e "$HOME/loaded/${2##*/}" ]] ;;
  *) exit 1 ;;
esac
"""


def check_registration(work):
    failures = []
    if not os.access("/opt/homebrew/opt/grafana-alloy/bin/alloy", os.X_OK):
        return ["registration: needs Homebrew's grafana-alloy, which the owner script names"]
    root = tempfile.mkdtemp(dir=work)
    home = os.path.join(root, "home")
    agents = os.path.join(home, "Library/LaunchAgents")
    os.makedirs(os.path.join(home, "loaded"))
    write(os.path.join(root, "bin/launchctl"), LAUNCHCTL, 0o755)
    env = environment(home, 0)
    env["PATH"] = os.path.join(root, "bin") + ":" + env["PATH"]

    def expect(condition, message):
        if not condition:
            failures.append("registration: " + message)

    def run(action):
        script = os.path.join(OWNER, "executable_agent-usage.sh")
        return subprocess.run(["/bin/bash", script, action], env=env, capture_output=True, text=True, timeout=60)

    def loaded_jobs():
        return sorted(os.listdir(os.path.join(home, "loaded")))

    def installed_jobs():
        return sorted(os.listdir(agents)) if os.path.isdir(agents) else []

    credential = {"endpoint": "https://example.invalid/otlp", "instance_id": "000000", "token": "synthetic"}
    write(os.path.join(home, ".config/alloy/grafana-cloud.json"), json.dumps(credential), 0o600)
    write(os.path.join(home, ".config/alloy/config.alloy"), "")
    write(os.path.join(home, ".config/alloy/agent-usage-tasks.mjs"), "")
    definitions = {}
    for name in (ALLOY_JOB, TASKS_JOB):
        definitions[name] = render(root, home, "axmb", "darwin", os.path.join(OWNER, name + ".plist.tmpl")).encode()
        write(os.path.join(home, ".config/alloy", name + ".plist"), definitions[name].decode())
    job = plistlib.loads(definitions[TASKS_JOB])
    node = os.path.join(home, ".local/share/mise/installs/node/latest/bin/node")
    expect(job["Label"] == TASKS_JOB, "the issue job's label")
    expect(job["ProgramArguments"] == [node, os.path.join(home, ".config/alloy/agent-usage-tasks.mjs")], "the issue job's command")
    expect(job["StartInterval"] == 900 and job["RunAtLoad"] is True, "the issue job's schedule")

    result = run("register")
    expect(result.returncode == 0 and node in result.stderr, "register without Node: %s" % result.stderr[:300])
    expect(loaded_jobs() == [ALLOY_JOB] and installed_jobs() == [ALLOY_JOB + ".plist"], "without Node, loaded %r" % loaded_jobs())
    write(node, "#!/bin/sh\n", 0o755)

    for round_ in ("register", "a second register"):
        result = run("register")
        expect(result.returncode == 0, "%s failed: %s" % (round_, result.stderr[:300]))
        expect(loaded_jobs() == sorted([ALLOY_JOB, TASKS_JOB]), "%s loaded %r" % (round_, loaded_jobs()))
    expect(installed_jobs() == sorted([ALLOY_JOB + ".plist", TASKS_JOB + ".plist"]), "installed %r" % installed_jobs())
    for name, content in definitions.items():
        if os.path.exists(os.path.join(agents, name + ".plist")):
            expect(read(os.path.join(agents, name + ".plist")) == content, name + " differs from its definition")
    expect(run("stop").returncode == 0 and not loaded_jobs() and len(installed_jobs()) == 2, "stop")
    expect(run("start").returncode == 0 and loaded_jobs() == sorted([ALLOY_JOB, TASKS_JOB]), "start")
    expect(run("unregister").returncode == 0 and not loaded_jobs() and not installed_jobs(), "unregister")
    expect(run("start").returncode != 0 and not loaded_jobs(), "start without a registration")
    os.remove(os.path.join(home, ".config/alloy", TASKS_JOB + ".plist"))
    expect(run("register").returncode != 0 and not loaded_jobs() and not installed_jobs(), "registered without the job's definition")
    return failures


GH = """#!/usr/bin/python3
import json, os, sys
home = os.environ["HOME"]
args = sys.argv[1:]
given = dict(item.split("=", 1) for item in args[3::2])
# the work pass checks rule changes before listing the account's repositories.
if given.get("query", "").startswith("query Merged("):
    print(json.dumps({"data": {"repository": {"pullRequest": {"mergedAt": None}}}}))
    sys.exit()
if "search" not in given:
    repositories = {"pageInfo": {"hasNextPage": False, "endCursor": None}, "nodes": []}
    print(json.dumps({"data": {"repositoryOwner": {"repositories": repositories}}}))
    sys.exit()
with open(os.path.join(home, "gh.calls"), "a") as handle:
    handle.write(json.dumps({"args": args[:2], "search": given.get("search"), "after": given.get("after")}) + "\\n")
with open(os.path.join(home, "gh.json")) as handle:
    answers = json.load(handle)
if answers is None:
    sys.exit("gh: synthetic failure")
pages = answers["open" if "is:open" in given["search"] else "closed"]
page = int(given.get("after") or 0)
info = {"hasNextPage": page + 1 < len(pages), "endCursor": str(page + 1)}
print(json.dumps({"data": {"search": {"pageInfo": info, "nodes": pages[page]}}}))
"""

TASK_KEYS = ("event.name", "agent", "task_repository", "task_number", "complexity", "session_id", "task_machine", "session_tasks")


def issue(repository, number, session=None, complexity=None):
    """one issue of a search result, with more than the job may pass on."""
    values = [{"field": {"name": "Plan"}, "option": "never-plan"}, {}]
    if session:
        values.append({"field": {"name": "Agent Session ID"}, "text": session})
    if complexity:
        values.append({"field": {"name": "Complexity"}, "option": complexity})
    return {
        "number": number,
        "title": "never title",
        "body": "never body",
        "repository": {"name": repository},
        "issueFieldValues": {"nodes": values},
    }


def task(repository, number, agent, session, machine, tasks, complexity=None):
    record = {
        "event.name": "agent_usage.task",
        "agent": agent,
        "task_repository": repository,
        "task_number": number,
        "session_id": session,
        "task_machine": machine,
        "session_tasks": tasks,
    }
    if complexity:
        record["complexity"] = complexity
    return record


def check_issue_job(binary, work):
    failures = []
    found = subprocess.run(["node", "-p", "process.execPath"], capture_output=True, text=True)
    if found.returncode != 0:
        return ["issue job: needs node"]
    node = found.stdout.strip()
    home = tempfile.mkdtemp(dir=work)
    gh = os.path.join(home, ".local/share/mise/installs/gh/latest/gh_0.0.0_test/bin/gh")
    write(gh, GH, 0o755)
    # the job beside the modules that it imports, as chezmoi puts them.
    job = tempfile.mkdtemp(dir=work)
    for name in ("agent-usage-tasks.mjs", "agent-usage-work.mjs"):
        shutil.copy(os.path.join(OWNER, name), job)
    template = os.path.join(OWNER, "agent-usage-core.mjs.tmpl")
    write(os.path.join(job, "agent-usage-core.mjs"), render(job, home, "axmb", "darwin", template))
    state = os.path.join(home, ".local/state/alloy/task-sessions.json")
    receiver = Receiver()
    # the records that say that a six-hour pass was whole.
    passes = []

    def expect(condition, message):
        if not condition:
            failures.append("issue job: " + message)

    def run(answers, port=None):
        write(os.path.join(home, "gh.json"), json.dumps(answers))
        before = len(receiver.snapshot())
        result = subprocess.run(
            [node, os.path.join(job, "agent-usage-tasks.mjs")],
            env=environment(home, port or receiver.port),
            capture_output=True,
            text=True,
            timeout=60,
        )
        expect(result.returncode == 0 and not result.stdout, "exit %d, %r" % (result.returncode, result.stderr[:300]))
        # a work pass that fails, or a module that does not load, only warns.
        expect("the work pass failed" not in result.stderr, "%r" % result.stderr[:300])
        posted = receiver.snapshot()[before:]
        passes.extend(post for post in posted if b"agent_usage.work_pass" in post[2])
        posted = [post for post in posted if post not in passes]
        expect(len(posted) <= 1, "%d posts in one run" % len(posted))
        return posted[0] if posted else None

    def records(post):
        if post is None:
            return []
        path, _, body = post
        expect(path == "/v1/logs" and b"never" not in body.lower(), "path or a forbidden value: %r" % body[:200])
        payload = json.loads(body)
        resources = payload["resourceLogs"]
        expect(
            [plain(item["resource"]["attributes"]) for item in resources] == [{"service.name": "agent-usage-sender"}],
            "resource",
        )
        found = [record for item in resources for scope in item["scopeLogs"] for record in scope["logRecords"]]
        expect(all(sorted(record) == ["attributes", "timeUnixNano"] for record in found), "record fields")
        expect(len({record["timeUnixNano"] for record in found}) == len(found), "records share a timestamp")
        for record in found:
            expect({item["key"] for item in record["attributes"]} <= set(TASK_KEYS), "an unlisted attribute")
        return [plain(record["attributes"]) for record in found]

    def expect_records(post, wanted, message):
        key = lambda item: json.dumps(item, sort_keys=True)
        got = records(post)
        expect(sorted(map(key, got)) == sorted(map(key, wanted)), "%s: sent %r" % (message, got))

    try:
        answers = {
            "open": [
                [
                    issue("DotFiles", 1, "claude-code:synthetic-a@axmb", "Moderate"),
                    issue("dotfiles", 2, "codex:synthetic-c@axpc", "High"),
                ],
                [
                    issue("dotfiles", 3, "codex:synthetic-c@axpc"),
                    issue("dotfiles", 4, "claude-code:never-work@pbmb", "Low"),
                    issue("tools", 5, None, "High"),
                    issue("tools", 6, "never free text", "Low"),
                ],
            ],
            "closed": [[issue("tools", 7, "claude-code:synthetic-d@axmb", "Low")]],
        }
        others = [
            task("dotfiles", 2, "codex", "synthetic-c", "axpc", 2, "High"),
            task("dotfiles", 3, "codex", "synthetic-c", "axpc", 2),
            task("tools", 7, "claude-code", "synthetic-d", "axmb", 1, "Low"),
        ]
        first = task("dotfiles", 1, "claude-code", "synthetic-a", "axmb", 1, "Moderate")
        closed_since_date = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=14)).strftime("%Y-%m-%d")
        expect_records(run(answers), [first] + others, "first run")
        expect(len(passes) == 1, "%d work passes sent by the first run" % len(passes))
        calls = [json.loads(line) for line in read(os.path.join(home, "gh.calls")).decode().splitlines()]
        wanted = [
            {"args": ["api", "graphql"], "search": "user:axross is:issue is:open", "after": after}
            for after in (None, "1")
        ] + [{"args": ["api", "graphql"], "search": "user:axross is:issue is:closed closed:>=" + closed_since_date, "after": None}]
        expect(calls == wanted, "gh calls %r" % calls)
        expect(os.stat(state).st_mode & 0o077 == 0, "the state file is readable by others")

        # another session takes the first issue over, which is rated anew.
        answers["open"][0][0] = issue("dotfiles", 1, "claude-code:synthetic-b@axmb", "High")
        both = [
            task("dotfiles", 1, "claude-code", "synthetic-a", "axmb", 1, "High"),
            task("dotfiles", 1, "claude-code", "synthetic-b", "axmb", 1, "High"),
        ]
        second_post = run(answers)
        expect_records(second_post, both + others, "a second session and a changed complexity")
        expect_records(run(None), both + others, "a failing gh")
        os.rename(gh, gh + ".away")
        expect_records(run(None), both + others, "a missing gh")
        os.rename(gh + ".away", gh)

        # an issue that the searches no longer give keeps its pair for 14 days.
        kept = json.loads(read(state))
        now = datetime.datetime.now(datetime.timezone.utc).timestamp() * 1000
        for pair in kept["pairs"].values():
            days_ago = {"synthetic-a": 13, "synthetic-d": 15}.get(pair["session"])
            if days_ago:
                pair["seenAt"] = now - days_ago * 86400000
        write(state, json.dumps(kept), 0o600)
        answers["closed"] = [[]]
        expect_records(run(answers), both + others[:2], "a pair older than 14 days")

        # a run that Alloy does not take still remembers, and a broken file of
        # its own does not stop the job.
        answers["closed"] = [[issue("tools", 8, "codex:synthetic-e@axmb")]]
        run(answers, port=free_port())
        expect("synthetic-e" in read(state).decode(), "nothing kept while Alloy is stopped")
        write(state, "{never", 0o600)
        expect(run({"open": [[]], "closed": [[]]}) is None, "posted with nothing to send")

        alloy = Alloy(binary, work, "axmb", "darwin")
        try:
            alloy.wait_ready()
            if second_post:
                alloy.send(json.loads(second_post[2]))
            got = alloy.wait_records(len(both + others))
            impacts = schema.shell_impacts(TEMPLATE)
            converted = []
            for resource, _, record in got:
                output = plain(record.get("attributes"))
                converted.append(output)
                expect(plain(resource["attributes"])["service.name"] == "agent-usage-tasks", "label")
                failures.extend("issue job, schema: " + problem for problem in schema.check(output, impacts))
            envelope = {"schema_version": 1, "event": "task.session", "machine": "axmb", "source_event": "agent_usage.task"}
            sent = [{**envelope, **{k: v for k, v in item.items() if k != "event.name"}} for item in both + others]
            key = lambda item: json.dumps(item, sort_keys=True)
            expect(sorted(map(key, converted)) == sorted(map(key, sent)), "after Alloy: %r" % converted)
        finally:
            alloy.stop()
    finally:
        receiver.close()
    return failures


def check_refusals(work, label, command):
    """"run" must not start Alloy with a credential that it cannot trust."""
    failures = []
    good = {"endpoint": "https://example.invalid/otlp", "instance_id": "000000", "token": "never-token"}
    cases = [("missing", None, 0o600, "does not exist")]
    cases += [
        ("byte order mark", "\ufeff" + json.dumps(good), 0o600, "byte order mark"),
        ("malformed", "{never json", 0o600, "not "),
        ("trailing comma", json.dumps(good)[:-1] + ",}", 0o600, "not "),
        ("comment", json.dumps(good) + " // never", 0o600, "not "),
        ("single quotes", json.dumps(good).replace('"', "'"), 0o600, "not "),
        ("incomplete", json.dumps({**good, "token": ""}), 0o600, "token"),
        ("plain http", json.dumps({**good, "endpoint": "http://never.example.invalid/otlp"}), 0o600, "https://"),
    ]
    # Windows keeps access rules instead of a mode, which no other system has.
    if label == "bash":
        cases.append(("group-readable", json.dumps(good), 0o640, "readable by others"))
        cases.append(("valid", json.dumps(good), 0o600, None))
        spy = os.path.join(work, "alloy-refusal-spy.sh")
        write(spy, 'exec() { touch "$HOME/alloy-invoked"; }\n')
    for name, content, mode, reason in cases:
        home = tempfile.mkdtemp(dir=work)
        if content is not None:
            os.makedirs(os.path.join(home, ".config/alloy"))
            path = os.path.join(home, ".config/alloy/grafana-cloud.json")
            with open(path, "w", encoding="utf-8") as handle:
                handle.write(content)
            os.chmod(path, mode)
        env = environment(home, 0)
        if label == "bash":
            env["BASH_ENV"] = "$ALLOY_REFUSAL_SPY"
            env["ALLOY_REFUSAL_SPY"] = spy
        env["LOCALAPPDATA"] = os.path.join(home, "local")
        log = os.path.join(env["LOCALAPPDATA"], "agent-usage-alloy", "alloy.log")
        result = subprocess.run(command + ["run"], env=env, capture_output=True, text=True, timeout=60)
        said = result.stdout + result.stderr
        invoked = os.path.exists(os.path.join(home, "alloy-invoked"))
        if reason is None:
            if not invoked or result.returncode != 0:
                failures.append("%s run, valid credential: launch was not intercepted" % label)
            continue
        if invoked:
            failures.append("%s run, %s credential: started Alloy" % (label, name))
        # the Windows task has no window, so the refusal must be in its log.
        if label == "pwsh":
            kept = read(log).decode("utf-8", "replace") if os.path.exists(log) else ""
            if reason not in kept or "never" in kept.lower().replace("never.example", ""):
                failures.append("%s run, %s credential: log %r" % (label, name, kept[:200]))
        # a refusal exits 0, so that neither system starts it again and again.
        if result.returncode != 0 or reason not in said or "never" in said.lower().replace("never.example", ""):
            failures.append("%s run, %s credential: exit %d, %r" % (label, name, result.returncode, said[:200]))
    return failures


def check_restart():
    """the Windows task itself is only registered on Windows; read its settings."""
    with open(os.path.join(OWNER, "agent-usage.ps1"), encoding="utf-8") as handle:
        script = handle.read()
    if "-RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)" not in script:
        return ["pwsh register: the task has no bounded restart"]
    return []


def check(pool, binary, work, pwsh):
    """start the checks in the pool, and return how to collect their failures."""
    variants = [
        (
            "bash",
            ["/bin/bash", os.path.join(HOOKS, "executable_report-repository.sh")],
            ["/bin/bash", os.path.join(OWNER, "executable_agent-usage.sh")],
        )
    ]
    if pwsh:
        start = [pwsh, "-NoLogo", "-NoProfile", "-NonInteractive", "-File"]
        variants.append(
            (
                "pwsh",
                start + [os.path.join(HOOKS, "report-repository.ps1")],
                start + [os.path.join(OWNER, "agent-usage.ps1")],
            )
        )
    running = [
        (
            label,
            [
                pool.submit(check_delivery, binary, work, label, hook),
                pool.submit(check_without_alloy, work, label, hook),
                pool.submit(check_hook_commands, work, label, owner),
                pool.submit(check_refusals, work, label, owner),
            ],
        )
        for label, hook, owner in variants
    ]

    job = pool.submit(check_issue_job, binary, work)
    registration = pool.submit(check_registration, work)

    def collect():
        failures = check_restart()
        for name, future in (("issue job", job), ("job registration", registration)):
            found = future.result()
            print("%s: %d failures" % (name, len(found)))
            failures += found
        for label, futures in running:
            found = [failure for future in futures for failure in future.result()]
            print("%s hook, hooks.json and run: %d failures" % (label, len(found)))
            failures += found
        if not pwsh:
            print("PowerShell scripts: not checked (no --pwsh)")
        return failures

    return collect
