#!/usr/bin/env python3
"""check the agent usage telemetry path with synthetic data only.

renders the real Alloy configuration with a test port and a loopback
destination, replays the fixtures through a real Alloy, and asserts the exact
records that come out, each against log schema version 1.
independent parts run at the same time.

    python3 tests/agent-usage/run.py /path/to/alloy [--pwsh /path/to/pwsh]
"""

import argparse
import base64
import concurrent.futures
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

# leave no compiled files in the checkout.
sys.dont_write_bytecode = True

import schema
from receiver import Receiver

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
TEMPLATE = os.path.join(REPO, "config/dot_config/alloy/config.alloy.tmpl")
LISTEN = "127.0.0.1:43180"

# every other file that names the port, and how often.
PORT_USES = {
    "config/dot_claude/settings.json.tmpl": 2,
    "config/dot_claude/mods/agent-usage/tests/skills.test.ts": 1,
    "config/.chezmoitemplates/agent-usage-core.mjs": 1,
    "config/.chezmoitemplates/codex-config": 1,
    "config/dot_codex/hooks/executable_report-repository.sh": 1,
    "config/dot_codex/hooks/report-repository.ps1": 1,
}

# every value that must not leave the machine contains this word.
FORBIDDEN = b"never"

INSTANCE_ID, TOKEN = "000000", "synthetic-token"
VERSIONS = {"claude-code": "2.1.0", "codex": "0.179.0"}
SERVICES = {"claude-code": "agent-usage-claude-code", "codex": "agent-usage-codex"}
TASKS_SERVICE = "agent-usage-tasks"


def load(name):
    with open(os.path.join(HERE, "fixtures", name), encoding="utf-8") as handle:
        return json.load(handle)


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def any_value(value):
    if isinstance(value, bool):
        return {"boolValue": value}
    if isinstance(value, int):
        return {"intValue": str(value)}
    if isinstance(value, float):
        return {"doubleValue": value}
    return {"stringValue": value}


def plain_value(value):
    if "intValue" in value:
        return int(value["intValue"])
    for key in ("stringValue", "doubleValue", "boolValue"):
        if key in value:
            return value[key]
    return value or None


def attributes(mapping):
    return [{"key": key, "value": any_value(value)} for key, value in mapping.items()]


def plain(pairs):
    return {pair["key"]: plain_value(pair["value"]) for pair in pairs or []}


def header(code):
    """the start of a Codex shell result, as far as the output."""
    return (
        "Chunk ID: 1a2b\nWall time: 0.0100 seconds\n"
        "Process exited with code %d\nOriginal token count: 3\nOutput:\n" % code
    )


def expand(value):
    for code in (0, 1):
        if isinstance(value, str):
            value = value.replace("$header(%d)" % code, header(code))
    return value


class Batch:
    """OTLP records to send, and the exact output expected for them."""

    # the hook's own records carry no resource or fields that Codex adds.
    HOOK_EVENTS = ("SessionStart", "SubagentStart")

    def __init__(self, machine):
        self.machine = machine
        self.groups = {}
        self.expected = []
        self.sessions = set()
        self.sequence = 0

    def add(self, agent, event, extra, expect, session, resource=None):
        self.sequence += 1
        now = str(1700000000000000000 + self.sequence * 1000000)
        record = {
            "observedTimeUnixNano": now,
            "severityNumber": 9,
            "severityText": "never-severity",
            "traceId": "5b8efff798038103d269b633813fc60c",
            "spanId": "eee19b7ec3c1b174",
            "eventName": "never-event-name",
        }
        is_hook = event in self.HOOK_EVENTS
        if agent == "claude-code":
            name = "claude_code." + event
            record["timeUnixNano"] = now
            record["body"] = {"stringValue": name}
            values = {
                "event.name": event,
                "event.sequence": self.sequence,
                "event.timestamp": "never-timestamp",
                "session.id": session,
                "prompt.id": "never-prompt-id",
                "user.id": "never-user-id",
                "user.email": "never@example.invalid",
                "user.account_uuid": "never-account-uuid",
                "organization.id": "never-organization",
                "terminal.type": "never-terminal",
                "cwd": "/Users/never-user",
            }
            base = {
                "service.name": "claude-code",
                "service.version": VERSIONS[agent],
                "host.name": "never-host",
                "user.email": "never@example.invalid",
                "repository": "never-project",
            }
        else:
            name = event
            values = {"event.name": event, "conversation.id": session}
            base = {"service.name": "codex_cli_rs", "host.name": "never-host", "env": "never-env"}
            if not is_hook:
                values.update(
                    {
                        "app.version": VERSIONS[agent],
                        "event.timestamp": "never-timestamp",
                        "user.email": "never@example.invalid",
                        "user.account_id": "never-account-id",
                        "auth_mode": "never-auth-mode",
                        "originator": "never-originator",
                        "terminal.type": "never-terminal",
                        "slug": "never-slug",
                        "model": "gpt-5.5",
                    }
                )
            if event in ("codex.tool_result", "codex.tool_decision"):
                values["tool_namespace"] = "functions"

        def filled(value):
            if value == "$thread":
                return session
            return str(self.sequence) if value == "$sequence" else expand(value)

        values.update({key: filled(value) for key, value in extra.items()})
        record["attributes"] = attributes(values)
        base.update(resource or {})
        key = json.dumps(base, sort_keys=True)
        self.groups.setdefault(key, []).append(record)
        self.sessions.add(session)

        if expect is None:
            return
        output = {
            "schema_version": 1,
            "agent": agent,
            "machine": self.machine,
            "source_event": name,
            "thread_id": session,
        }
        if agent == "claude-code":
            output["session_id"] = session
        if not is_hook:
            output["agent_version"] = VERSIONS[agent]
        output.update({key: filled(value) for key, value in expect.items()})
        self.expected.append(output)

    def add_sender(self, case):
        self.sequence += 1
        record = {
            "timeUnixNano": str(1700000000000000000 + self.sequence * 1000000),
            "attributes": attributes(case["attributes"]),
        }
        if "body" in case:
            record["body"] = {"stringValue": case["body"]}
        # each sender posts on its own.
        resource = {"service.name": "agent-usage-sender", "host.name": "never-host-" + case["sender"]}
        self.groups.setdefault(json.dumps(resource, sort_keys=True), []).append(record)
        if case["expect"] is not None:
            self.expected.append(
                {
                    "schema_version": 1,
                    "machine": self.machine,
                    "source_event": case["attributes"]["event.name"],
                    **case["expect"],
                }
            )

    def add_events(self, agent, name):
        for index, case in enumerate(load(name)["cases"]):
            session = "%s-%s-%s" % (agent, self.machine, case.get("session", "%03d" % index))
            self.add(
                agent,
                case["event"],
                case["attributes"],
                case["expect"],
                session,
                case.get("resource"),
            )

    def add_commands(self, name, claude_tool, impacts):
        fixture = load(name)
        for index, case in enumerate(fixture["commands"]):
            command, action = case[0], case[1]
            expect = shell_call(action, impacts, "success", case[2:])
            extra = {
                "tool_name": claude_tool,
                "tool_use_id": "toolu_cmd%03d" % index,
                "success": "true",
                "duration_ms": "10",
                "tool_input": json.dumps({"command": command, "description": "never-description"}),
            }
            if claude_tool == "Bash":
                extra["tool_parameters"] = json.dumps({"bash_command": "never-word", "full_command": command})
            self.add(
                "claude-code",
                "tool_result",
                extra,
                {**expect, "event_id": extra["tool_use_id"], "tool_name": claude_tool},
                "claude-%s-cmd%03d" % (self.machine, index),
            )
            self.add_codex_command("cmd%03d" % index, command, 0, expect)
        for index, case in enumerate(fixture["exit1"]):
            command, outcome, action = case[0], case[1], case[2]
            expect = shell_call(action, impacts, outcome, case[3:])
            self.add_codex_command("exit%03d" % index, command, 1, expect)

    def add_codex_command(self, name, command, code, expect):
        extra = {
            "tool_name": "exec_command",
            "call_id": "call_" + name,
            "success": "true",
            "duration_ms": "9000",
            "arguments": json.dumps({"cmd": command, "workdir": "/Users/never-user"}),
            "output": header(code) + "never-output",
        }
        self.add(
            "codex",
            "codex.tool_result",
            extra,
            {**expect, "event_id": extra["call_id"], "tool_name": "exec_command"},
            "codex-%s-%s" % (self.machine, name),
        )

    def payload(self):
        scope = {
            "name": "never-scope",
            "version": "never-version",
            "attributes": attributes({"never": "never"}),
        }
        url = "https://never.example.invalid/schema"
        entity = {"schemaUrl": url, "type": "never-type", "idKeys": ["never-id"], "descriptionKeys": ["never-key"]}
        return {
            "resourceLogs": [
                {
                    "resource": {
                        "attributes": attributes(json.loads(key)),
                        "entityRefs": [entity],
                        "droppedAttributesCount": 1,
                    },
                    "schemaUrl": url,
                    "scopeLogs": [{"scope": scope, "schemaUrl": url, "logRecords": records}],
                }
                for key, records in self.groups.items()
            ]
        }


def shell_call(action, impacts, outcome, program):
    """the fields of a shell call's record that its command decides."""
    record = {
        "event": "tool.call",
        "outcome": outcome,
        "duration_ms": 10,
        "tool_kind": "shell",
        "action": action,
        "action_impact": impacts[action],
    }
    if "." in action:
        record["action_area"] = action.split(".")[0]
    if program:
        record["program"] = program[0]
    return record


class Alloy:
    """the rendered configuration running under a real Alloy."""

    def __init__(self, binary, work, machine, system, mutate=None, credential=True):
        self.binary = binary
        self.machine = machine
        self.receiver = Receiver()
        root = tempfile.mkdtemp(prefix=machine + "-", dir=work)
        home = os.path.join(root, "home")
        os.makedirs(os.path.join(home, ".config/alloy"))
        if credential:
            path = os.path.join(home, ".config/alloy/grafana-cloud.json")
            with open(path, "w", encoding="utf-8") as handle:
                json.dump(
                    {
                        "endpoint": "http://127.0.0.1:%d/otlp" % self.receiver.port,
                        "instance_id": INSTANCE_ID,
                        "token": TOKEN,
                    },
                    handle,
                )
            os.chmod(path, 0o600)

        config = render(root, home, machine, system)
        assert config.count('endpoint = "%s"' % LISTEN) == 1, "listen address"
        assert config.count("endpoint = ") == 2, "unexpected listener or destination"
        self.port = free_port()
        config = config.replace(LISTEN, "127.0.0.1:%d" % self.port)
        if mutate:
            old, new = mutate
            assert config.count(old) == 1, "the mutation no longer applies"
            config = config.replace(old, new)
        path = os.path.join(root, "config.alloy")
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(config)
        subprocess.run([binary, "validate", path], check=True, capture_output=True)

        self.log = os.path.join(root, "alloy.log")
        self.admin = free_port()
        with open(self.log, "wb") as log:
            self.process = subprocess.Popen(
                [
                    binary,
                    "run",
                    path,
                    "--disable-reporting",
                    "--storage.path=" + os.path.join(root, "storage"),
                    "--server.http.listen-addr=127.0.0.1:%d" % self.admin,
                ],
                stdout=log,
                stderr=subprocess.STDOUT,
                stdin=subprocess.DEVNULL,
            )

    def wait_ready(self):
        deadline = time.monotonic() + 30
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        while time.monotonic() < deadline:
            if self.process.poll() is not None:
                break
            try:
                opener.open("http://127.0.0.1:%d/-/ready" % self.admin, timeout=1)
                with socket.create_connection(("127.0.0.1", self.port), timeout=1):
                    return
            except OSError:
                time.sleep(0.1)
        raise RuntimeError("Alloy did not become ready:\n" + self.read_log())

    def read_log(self):
        with open(self.log, "rb") as handle:
            return handle.read().decode("utf-8", "replace")

    def send(self, payload):
        request = urllib.request.Request(
            "http://127.0.0.1:%d/v1/logs" % self.port,
            data=json.dumps(payload).encode(),
            headers={"Content-Type": "application/json"},
        )
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(request, timeout=10) as response:
            response.read()

    def records(self):
        found = []
        for _, _, body in self.receiver.snapshot():
            for resource in json.loads(body).get("resourceLogs", []):
                for scope in resource.get("scopeLogs", []):
                    for record in scope.get("logRecords", []):
                        found.append(
                            (resource.get("resource", {}), scope.get("scope", {}), record)
                        )
        return found

    def wait_records(self, count):
        """wait for the expected records, then for any that should not follow."""
        deadline = time.monotonic() + 20
        while time.monotonic() < deadline and len(self.records()) < count:
            time.sleep(0.1)
        time.sleep(1.0)
        return self.records()

    def stop(self):
        if self.process.poll() is None:
            self.process.terminate()
            try:
                self.process.wait(timeout=15)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait()
        self.receiver.close()


def render(root, home, machine, system, template=TEMPLATE):
    config = os.path.join(root, "chezmoi.toml")
    open(config, "w", encoding="utf-8").close()
    data = {"machine": machine, "chezmoi": {"homeDir": home, "os": system}}
    result = subprocess.run(
        [
            "chezmoi",
            "--config",
            config,
            "--source",
            REPO,
            "--persistent-state",
            os.path.join(root, "state.boltdb"),
            "--override-data",
            json.dumps(data),
            "execute-template",
            "--file",
            template,
        ],
        check=True,
        capture_output=True,
        text=True,
    )
    return result.stdout


def is_from_issue_job(event):
    """whether the event's records are of the issue job, which posts both tools'."""
    return event == "task.session" or str(event).startswith("work.")


def compare(alloy, batch, impacts):
    """return the failures, each prefixed with its kind."""
    failures = []
    found = alloy.wait_records(len(batch.expected))

    for path, headers, body in alloy.receiver.snapshot():
        if FORBIDDEN in body.lower():
            at = body.lower().index(FORBIDDEN)
            failures.append("forbidden value in output: %r" % body[max(0, at - 80) : at + 40])
        if path != "/otlp/v1/logs":
            failures.append("path: " + path)
        basic = base64.b64encode(("%s:%s" % (INSTANCE_ID, TOKEN)).encode()).decode()
        if headers.get("Authorization") != "Basic " + basic:
            failures.append("authorization header is not from the credential file")
    if FORBIDDEN in alloy.read_log().lower().encode():
        failures.append("forbidden value in the Alloy log")

    actual = []
    for resource, scope, record in found:
        output = plain(record.get("attributes"))
        actual.append(output)
        agent = output.get("agent")
        service = TASKS_SERVICE if is_from_issue_job(output.get("event")) else SERVICES.get(agent)
        want = {"service.name": service, "service.instance.id": alloy.machine}
        if plain(resource.get("attributes")) != want:
            failures.append("resource: %r" % plain(resource.get("attributes")))
        if any(scope.values()):
            failures.append("scope: %r" % scope)
        extra = set(record) - {"timeUnixNano", "observedTimeUnixNano", "body", "attributes", "traceId", "spanId"}
        if extra or record.get("traceId") or record.get("spanId"):
            failures.append("record fields: %r" % {k: record[k] for k in record if k != "attributes"})
        # Loki keeps one of identical records, which is how a sender's repeated
        # batch counts once. Alloy must add nothing that differs between sends.
        if output.get("source_event", "").startswith("agent_usage.") and int(record.get("observedTimeUnixNano", 0)):
            failures.append("a sender's record got an observed time: %r" % output)
        if record.get("body") != {"stringValue": output.get("event")}:
            failures.append("body: %r" % record.get("body"))
        for problem in schema.check(output, impacts):
            failures.append("schema: %s: %r" % (problem, output))

    def key(mapping):
        return json.dumps(mapping, sort_keys=True)

    want = sorted(map(key, batch.expected))
    got = sorted(map(key, actual))
    for item in set(want) | set(got):
        if want.count(item) != got.count(item):
            kind = "missing" if want.count(item) > got.count(item) else "unexpected"
            failures.append("%s record: %s" % (kind, item))
    return sorted(failures)


def fixtures(machine, impacts):
    batch = Batch(machine)
    if machine == "axpc":
        batch.add_commands("commands-powershell.json", "PowerShell", impacts)
    else:
        batch.add_commands("commands-posix.json", "Bash", impacts)
    batch.add_events("claude-code", "events-claude-code.json")
    batch.add_events("codex", "events-codex.json")
    for case in load("events-sender.json")["cases"]:
        batch.add_sender(case)
    return batch


def replay(binary, work, machine, system, impacts, mutate=None):
    alloy = Alloy(binary, work, machine, system, mutate)
    try:
        alloy.wait_ready()
        batch = fixtures(machine, impacts)
        alloy.send(batch.payload())
        return batch, compare(alloy, batch, impacts)
    finally:
        alloy.stop()


def check_missing_credential(binary, work):
    alloy = Alloy(binary, work, "axmb", "darwin", credential=False)
    try:
        code = alloy.process.wait(timeout=30)
        return [] if code != 0 else ["Alloy exited 0 without a credential file"]
    except subprocess.TimeoutExpired:
        return ["Alloy keeps running without a credential file"]
    finally:
        alloy.stop()


def check_senders(binary, work, impacts):
    import scripts

    root = tempfile.mkdtemp(prefix="senders-", dir=work)
    home = os.path.join(root, "home")
    hook, mod = os.path.join(root, "hook"), os.path.join(root, "mod")
    for folder in (home, hook, mod):
        os.makedirs(folder)
    sources = os.path.join(REPO, "config/dot_codex/hooks")
    hooks = os.path.join(REPO, "config/dot_claude/mods/agent-usage/hooks")
    shutil.copy(os.path.join(sources, "report-usage.mjs"), hook)
    shutil.copy(os.path.join(hooks, "register.ts"), mod)
    for folder, name, template in (
        (hook, "agent-usage-core.mjs", os.path.join(sources, "agent-usage-core.mjs.tmpl")),
        (mod, "core.mjs", os.path.join(hooks, "core.mjs.tmpl")),
    ):
        with open(os.path.join(folder, name), "w", encoding="utf-8") as handle:
            handle.write(render(root, home, "axmb", "darwin", template))

    capture = Receiver()
    try:
        scripts.make_repository(root, "sample-repo", "https://example.invalid/owner/sample-repo.git")
        node = subprocess.run(["node", "-p", "process.execPath"], capture_output=True, text=True, check=True)
        result = subprocess.run(
            [node.stdout.strip(), os.path.join(HERE, "senders.mjs"), hook, mod, root],
            env=scripts.environment(home, capture.port),
            capture_output=True,
            text=True,
            timeout=60,
        )
        posts = [json.loads(body) for _, _, body in capture.snapshot()]
    finally:
        capture.close()
    if result.returncode != 0:
        return ["senders: exit %d, %r" % (result.returncode, result.stderr[-500:])]

    expected = []
    for post in posts:
        for record in post["resourceLogs"][0]["scopeLogs"][0]["logRecords"]:
            fields = plain(record["attributes"])
            name = fields.pop("event.name")
            event = {
                "agent_usage.request": "usage.attributed",
                "agent_usage.compact": "context.compact",
                "agent_usage.skill_file": "skill.file",
                "agent_usage.work_issue": "work.issue",
                "agent_usage.work_excluded": "work.excluded",
                "agent_usage.work_pass": "work.pass",
            }[name]
            expected.append(dict(fields, event=event, schema_version=1, machine="axmb", source_event=name))

    alloy = Alloy(binary, work, "axmb", "darwin")
    try:
        alloy.wait_ready()
        for post in posts:
            alloy.send(post)
        actual = [plain(record.get("attributes")) for _, _, record in alloy.wait_records(len(expected))]
    finally:
        alloy.stop()

    failures = []
    key = lambda record: json.dumps(record, sort_keys=True)
    if sorted(map(key, actual)) != sorted(map(key, expected)):
        failures.append("senders: came out as %r, sent as %r" % (actual, expected))
    for record in actual:
        failures += ["senders: %s: %r" % (problem, record) for problem in schema.check(record, impacts)]
    kinds = {(record.get("event"), record.get("agent")) for record in actual}
    wanted = {("usage.attributed", "codex"), ("context.compact", "codex"), ("skill.file", "codex"), ("skill.file", "claude-code")}
    wanted |= {("work.issue", None), ("work.excluded", None), ("work.pass", None)}
    if kinds != wanted:
        failures.append("senders: records of %r" % sorted(kinds, key=repr))
    return failures


def check_port():
    """whether both tools and the hooks send to the port that Alloy listens on."""
    port = LISTEN.rsplit(":", 1)[1]
    found = []
    for path, count in PORT_USES.items():
        with open(os.path.join(REPO, path), encoding="utf-8") as handle:
            actual = len(re.findall(r"\b%s\b" % port, handle.read()))
        if actual != count:
            found.append("port: %s names %s %d times, expected %d" % (path, port, actual, count))
    return found


def starts(pwsh, home):
    """whether PowerShell runs under the environment that the check gives it."""
    import scripts

    env = scripts.environment(home, 0)
    env["PATH"] += ":" + os.path.dirname(pwsh)
    try:
        return subprocess.run(
            [pwsh, "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", "exit 0"],
            env=env,
            capture_output=True,
            timeout=60,
        ).returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


# the check must be able to fail: each mutation must give a failure of its kind.
FORBIDDEN_FOUND, SCHEMA_BROKEN = "forbidden value in output", "schema: "
MUTATIONS = (
    ("broken transform", "axmb", "darwin", FORBIDDEN_FOUND, (
        'set(log.attributes["program"], log.cache["program"])',
        'set(log.attributes["program"], log.cache["cmd"])',
    )),
    ("no program gate, POSIX", "axmb", "darwin", FORBIDDEN_FOUND, ('log.cache["is_plain"] == true and ', "")),
    ("no program gate, PowerShell", "axpc", "windows", FORBIDDEN_FOUND, ('log.cache["is_plain"] == true and ', "")),
    ("no unchanged-command gate", "axmb", "darwin", FORBIDDEN_FOUND, ('log.cache["is_unchanged"] == true and ', "")),
    ("a sender's field without its pattern", "axmb", "darwin", FORBIDDEN_FOUND, (
        'IsMatch(log.cache["in"]["skill_name"], "',
        'IsMatch(log.cache["in"]["skill_name"], ".*|',
    )),
    ("a value outside its set", "axmb", "darwin", SCHEMA_BROKEN, (
        '"allowed") where log.cache["agent"] == "codex"',
        '"approved") where log.cache["agent"] == "codex"',
    )),
    ("a field on the wrong event", "axmb", "darwin", SCHEMA_BROKEN, (
        'where log.cache["is_model_event"] == true and IsString(log.cache["in"]["model"])',
        'where IsString(log.cache["in"]["model"])',
    )),
)


def main():
    parser = argparse.ArgumentParser(description="check the agent usage telemetry path with synthetic data.")
    parser.add_argument("alloy", help="path to the Alloy binary")
    parser.add_argument("--pwsh", help="path to PowerShell 7, to check the Windows scripts")
    options = parser.parse_args()
    binary = os.path.abspath(options.alloy)
    pwsh = os.path.abspath(options.pwsh) if options.pwsh else None

    import scripts

    started = time.monotonic()
    work = tempfile.mkdtemp(prefix="agent-usage-test-")
    failures = []
    try:
        if pwsh and not starts(pwsh, tempfile.mkdtemp(dir=work)):
            print(
                "FAIL %s does not start under the check's environment, whose HOME is a temporary directory. "
                "pass the PowerShell binary itself, not a version manager's shim." % options.pwsh
            )
            return 1
        found = check_port()
        print("port: %d failures" % len(found))
        failures += found
        impacts = schema.shell_impacts(TEMPLATE)
        with concurrent.futures.ThreadPoolExecutor(max_workers=max(2, min(8, os.cpu_count() or 2))) as pool:
            replays = [
                (machine, pool.submit(replay, binary, work, machine, system, impacts))
                for machine, system in (("axmb", "darwin"), ("axpc", "windows"))
            ]
            mutations = [
                (label, kind, pool.submit(replay, binary, work, machine, system, impacts, mutation))
                for label, machine, system, kind, mutation in MUTATIONS
            ]
            missing = pool.submit(check_missing_credential, binary, work)
            senders = pool.submit(check_senders, binary, work, impacts)
            checked = scripts.check(pool, binary, work, pwsh)

            expected = []
            for machine, future in replays:
                batch, found = future.result()
                expected += batch.expected
                print("%s: %d records sent, %d expected, %d failures" % (
                    machine,
                    sum(map(len, batch.groups.values())),
                    len(batch.expected),
                    len(found),
                ))
                failures += found
            found = schema.uncovered(expected)
            print("schema coverage: %d failures" % len(found))
            failures += found
            for label, kind, future in mutations:
                _, found = future.result()
                is_caught = any(item.startswith(kind) for item in found)
                print("%s: %s" % (label, "caught" if is_caught else "NOT caught"))
                if not is_caught:
                    failures.append(label + ": the broken configuration passes the check")
            found = missing.result()
            print("missing credential: %d failures" % len(found))
            failures += found
            found = senders.result()
            print("the hook's, the mod's and the job's own records: %d failures" % len(found))
            failures += found
            failures += checked()
    finally:
        shutil.rmtree(work, ignore_errors=True)

    for failure in failures:
        print("FAIL " + failure)
    print("%s in %.0f seconds" % ("FAILED" if failures else "PASSED", time.monotonic() - started))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
