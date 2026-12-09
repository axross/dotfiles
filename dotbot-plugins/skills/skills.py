"""Dotbot plugin that installs the agent skills recorded in a skills CLI lockfile."""

import copy
import json
import os
import shutil
import subprocess
from typing import Any, Dict, List, Optional

from dotbot.plugin import Plugin

DIRECTIVE = "skills"

# Each leaf holds (accepted types, default value).
SCHEMA: Dict[str, Any] = {
    "fail_on_error": ((bool,), True),
    "executable": {
        "via": ((str,), "npx"),
        "version": ((str,), "latest"),
    },
    "lockfile": ((str,), "~/.agents/.skill-lock.json"),
    "agents": ((list,), ["universal"]),
    "upgrade": ((bool,), True),
}

KNOWN_LOCATIONS = ["~/.local/share/mise/shims"]

# Commands run from $HOME: a mise shim picks its tool version from the config files above the
# working directory, and the dotbot base directory may sit outside $HOME.
_WORKDIR = os.path.expanduser("~")


class ConfigError(Exception):
    pass


def _resolve_config(schema: Dict[str, Any], data: Any, where: str) -> Dict[str, Any]:
    if data is None:
        data = {}
    if not isinstance(data, dict):
        msg = f"{where} must be a mapping"
        raise ConfigError(msg)
    unknown = sorted(set(data) - set(schema))
    if unknown:
        msg = f"unknown key(s) in {where}: {', '.join(unknown)}"
        raise ConfigError(msg)
    resolved: Dict[str, Any] = {}
    for key, spec in schema.items():
        path = f"{where}.{key}"
        if isinstance(spec, dict):
            resolved[key] = _resolve_config(spec, data.get(key), path)
            continue
        types, default = spec
        value = data.get(key, default)
        # bool is a subclass of int, so compare exact types
        if type(value) not in types:
            msg = f"{path} has an invalid value: {value!r}"
            raise ConfigError(msg)
        resolved[key] = value
    return resolved


def _merge(base: Any, override: Any) -> Any:
    if isinstance(base, dict) and isinstance(override, dict):
        merged = copy.deepcopy(base)
        for key, value in override.items():
            merged[key] = _merge(merged.get(key), value)
        return merged
    return copy.deepcopy(override) if override is not None else copy.deepcopy(base)


def _absolute_path(value: str, key: str) -> str:
    path = os.path.expandvars(os.path.expanduser(value))
    if not os.path.isabs(path):
        msg = f"{key} must be an absolute path: {value!r}"
        raise ConfigError(msg)
    return path


class Skills(Plugin):
    """
    Install the agent skills a skills CLI lockfile records, and optionally update them.
    """

    supports_dry_run = True

    def can_handle(self, directive: str) -> bool:
        return directive == DIRECTIVE

    def handle(self, directive: str, data: Any) -> bool:
        if directive != DIRECTIVE:
            msg = f"Skills cannot handle directive {directive}"
            raise ValueError(msg)
        try:
            config = _resolve_config(SCHEMA, _merge(self._context.defaults().get(DIRECTIVE), data), DIRECTIVE)
            lockfile = _absolute_path(config["lockfile"], f"{DIRECTIVE}.lockfile")
            agents = config["agents"]
            if not agents or not all(isinstance(agent, str) and agent for agent in agents):
                msg = f"{DIRECTIVE}.agents must be a non-empty list of agent names"
                raise ConfigError(msg)
        except ConfigError as err:
            self._log.error(f"Invalid {DIRECTIVE} configuration: {err}")
            return False

        if self._run(config, lockfile):
            self._log.info("Agent skills are installed")
            return True
        if config["fail_on_error"]:
            self._log.error("Agent skills were not completely installed")
            return False
        self._log.warning("Agent skills were not completely installed; continuing because fail_on_error is false")
        return True

    def _run(self, config: Dict[str, Any], lockfile: str) -> bool:
        via = self._find_via(config["executable"]["via"])
        if via is None:
            self._log.error(f"{config['executable']['via']} cannot be found on PATH or in {', '.join(KNOWN_LOCATIONS)}")
            return False
        cli = [via, "--yes", f"skills@{config['executable']['version']}"]

        wanted = self._read_lockfile(lockfile)
        if wanted is None:
            return False
        installed = self._list_installed(cli)
        if installed is None:
            return False

        missing: Dict[str, List[str]] = {}
        for name, source in wanted.items():
            if name not in installed:
                missing.setdefault(source, []).append(name)

        commands: List[List[str]] = []
        for source, names in sorted(missing.items()):
            command = [*cli, "add", source, "--global", "--agent", *config["agents"], "--yes"]
            for name in sorted(names):
                command += ["--skill", name]
            commands.append(command)
        if not commands:
            self._log.lowinfo(f"All skills in {lockfile} are installed")
        if config["upgrade"]:
            commands.append([*cli, "update", "--global", "--yes"])

        success = True
        for command in commands:
            if self._context.dry_run():
                self._log.action(f"Would run {' '.join(command)}")
                continue
            self._log.action(" ".join(command))
            if self._call(command) != 0:
                self._log.warning(f"Command [{' '.join(command)}] failed")
                success = False
        return success

    def _find_via(self, via: str) -> Optional[str]:
        if os.path.isabs(os.path.expanduser(via)):
            candidates = [os.path.expanduser(via)]
        else:
            candidates = [shutil.which(via), *(os.path.join(os.path.expanduser(d), via) for d in KNOWN_LOCATIONS)]
        for candidate in candidates:
            if candidate and os.path.isfile(candidate) and os.access(candidate, os.X_OK):
                return candidate
        return None

    def _read_lockfile(self, lockfile: str) -> Optional[Dict[str, str]]:
        try:
            with open(lockfile) as f:
                entries = json.load(f).get("skills", {})
            return {name: entry["source"] for name, entry in entries.items()}
        except FileNotFoundError:
            self._log.error(f"Skills lockfile does not exist: {lockfile}")
        except (OSError, ValueError, KeyError, TypeError, AttributeError) as err:
            self._log.error(f"Skills lockfile cannot be read: {lockfile} ({err})")
        return None

    def _list_installed(self, cli: List[str]) -> Optional[set]:
        command = [*cli, "list", "--global", "--json"]
        try:
            output = subprocess.run(  # noqa: S603
                command,
                cwd=_WORKDIR,
                env=self._env(cli[0]),
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                check=True,
                text=True,
            ).stdout
            # the list also reports lockfile entries whose files are gone, with status "missing" and no path
            return {
                entry["name"]
                for entry in json.loads(output)
                if entry.get("path") and entry.get("status") != "missing"
            }
        except subprocess.CalledProcessError as err:
            self._log.error(f"Command [{' '.join(command)}] failed: {err.stderr.strip()}")
        except (OSError, ValueError, KeyError, TypeError) as err:
            self._log.error(f"Installed skills cannot be listed with [{' '.join(command)}] ({err})")
        return None

    def _env(self, via: str) -> Dict[str, str]:
        env = os.environ.copy()
        # npx needs node on PATH, which a mise shim directory found outside PATH provides
        env["PATH"] = os.pathsep.join([os.path.dirname(via), env.get("PATH", "")])
        return env

    def _call(self, command: List[str]) -> int:
        try:
            # the skills CLI prompts when stdin is a terminal; --yes covers the prompts it documents
            return subprocess.call(
                command, cwd=_WORKDIR, env=self._env(command[0]), stdin=subprocess.DEVNULL
            )
        except OSError as err:
            self._log.debug(str(err))
            return 1
