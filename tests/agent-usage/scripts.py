"""check the Codex hook script and the commands that add it to hooks.json.

the PowerShell versions run only when a PowerShell 7 path is given.
"""

import json
import os
import socket
import subprocess
import tempfile
import time

import schema
from run import FORBIDDEN, REPO, TEMPLATE, Alloy, free_port, plain

HOOKS = os.path.join(REPO, "config/dot_codex/hooks")
OWNER = os.path.join(REPO, "config/dot_config/alloy")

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
            if repository:
                expected.append({**base(session), "repository": repository})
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

    result = edit("hook-add", path)
    expect(result.returncode == 0, "add failed: " + result.stderr[:300])
    added = json.loads(read(path))
    # Windows keeps access rules instead of a mode.
    if label == "bash":
        expect(os.stat(path).st_mode & 0o077 == 0, "add widened the file mode")
    expect(read(path + ".agent-usage.bak") == original, "no backup of the previous file")
    expect(added["description"] == EXISTING["description"], "description changed")
    expect(added["hooks"]["Stop"] == EXISTING["hooks"]["Stop"], "another event changed")
    for name, before in (("SessionStart", 1), ("SubagentStart", 0)):
        groups = added["hooks"].get(name, [])
        expect(len(groups) == before + 1, "%s has %d groups" % (name, len(groups)))
        expect(groups[:before] == EXISTING["hooks"].get(name, []), "%s entries changed" % name)
        handler = groups[-1]["hooks"][0]
        expect("report-repository" in handler["command"] and handler["timeout"] == 5, "%s handler" % name)

    once = read(path)
    result = edit("hook-add", path)
    expect(result.returncode == 0 and read(path) == once, "a second add changed the file")

    result = edit("hook-remove", path)
    expect(result.returncode == 0, "remove failed: " + result.stderr[:300])
    expect(json.loads(read(path)) == EXISTING, "remove did not leave the original entries")
    removed = read(path)
    edit("hook-remove", path)
    expect(read(path) == removed, "a second remove changed the file")

    # a group that holds our handler next to another one keeps the other.
    shared = json.loads(once)
    ours = shared["hooks"]["SessionStart"].pop()["hooks"][0]
    shared["hooks"]["SessionStart"][0]["hooks"].append(ours)
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(shared, handle)
    edit("hook-remove", path)
    expect(json.loads(read(path))["hooks"]["SessionStart"] == EXISTING["hooks"]["SessionStart"], "shared group")

    fresh = os.path.join(root, "new", "hooks.json")
    result = edit("hook-add", fresh)
    expect(result.returncode == 0 and os.path.exists(fresh), "add did not create a missing file")
    if os.path.exists(fresh):
        expect(sorted(json.loads(read(fresh))["hooks"]) == ["SessionStart", "SubagentStart"], "new file")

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


def check_refusals(work, label, command):
    """"run" must not start Alloy with a credential that it cannot trust."""
    failures = []
    good = {"endpoint": "https://example.invalid/otlp", "instance_id": "000000", "token": "never-token"}
    cases = [("missing", None, 0o600, "does not exist")]
    cases += [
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
    else:
        cases.append(("byte order mark", "\ufeff" + json.dumps(good), 0o600, "not "))
    for name, content, mode, reason in cases:
        home = tempfile.mkdtemp(dir=work)
        if content is not None:
            os.makedirs(os.path.join(home, ".config/alloy"))
            path = os.path.join(home, ".config/alloy/grafana-cloud.json")
            with open(path, "w", encoding="utf-8") as handle:
                handle.write(content)
            os.chmod(path, mode)
        env = environment(home, 0)
        env["LOCALAPPDATA"] = os.path.join(home, "local")
        log = os.path.join(env["LOCALAPPDATA"], "agent-usage-alloy", "alloy.log")
        result = subprocess.run(command + ["run"], env=env, capture_output=True, text=True, timeout=60)
        said = result.stdout + result.stderr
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

    def collect():
        failures = check_restart()
        for label, futures in running:
            found = [failure for future in futures for failure in future.result()]
            print("%s hook, hooks.json and run: %d failures" % (label, len(found)))
            failures += found
        if not pwsh:
            print("PowerShell scripts: not checked (no --pwsh)")
        return failures

    return collect
