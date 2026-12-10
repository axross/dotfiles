"""Dotbot plugin that installs the tools configured for mise."""

import copy
import os
import shutil
import subprocess
import sys
from typing import Any, Dict, List, Optional

from dotbot.plugin import Plugin

DIRECTIVE = "mise"

# Each leaf holds (accepted types, default value).
SCHEMA: Dict[str, Any] = {
    # sys.platform values the directive runs on; elsewhere it is skipped as a success
    "platforms": ((list,), [sys.platform]),
    "trust": ((bool,), True),
    "upgrade": ((bool,), True),
    "executable": {
        "path": ((str, type(None)), None),
    },
    "fail_on_error": ((bool,), True),
}

KNOWN_LOCATIONS = ["/opt/homebrew/bin/mise", "~/.local/bin/mise"]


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


class Mise(Plugin):
    """
    Install, and optionally upgrade, the tools mise is configured with.
    """

    supports_dry_run = True

    def can_handle(self, directive: str) -> bool:
        return directive == DIRECTIVE

    def handle(self, directive: str, data: Any) -> bool:
        if directive != DIRECTIVE:
            msg = f"Mise cannot handle directive {directive}"
            raise ValueError(msg)
        try:
            config = _resolve_config(SCHEMA, _merge(self._context.defaults().get(DIRECTIVE), data), DIRECTIVE)
            explicit = config["executable"]["path"]
            if explicit is not None:
                explicit = _absolute_path(explicit, f"{DIRECTIVE}.executable.path")
            platforms = config["platforms"]
            if not platforms or not all(type(platform) is str and platform for platform in platforms):
                msg = f"{DIRECTIVE}.platforms must be a non-empty list of sys.platform names: {platforms!r}"
                raise ConfigError(msg)
        except ConfigError as err:
            self._log.error(f"Invalid {DIRECTIVE} configuration: {err}")
            return False

        if sys.platform not in platforms:
            self._log.info(f"Skipping {DIRECTIVE} on {sys.platform} [platforms: {', '.join(platforms)}]")
            return True

        if self._run(config, explicit):
            self._log.info("mise tools are installed")
            return True
        if config["fail_on_error"]:
            self._log.error("mise tools were not completely installed")
            return False
        self._log.warning("mise tools were not completely installed; continuing because fail_on_error is false")
        return True

    def _run(self, config: Dict[str, Any], explicit: Optional[str]) -> bool:
        mise = self._find_mise(explicit)
        if mise is None:
            if explicit is not None:
                where = explicit
            elif sys.platform == "win32":
                where = "PATH"
            else:
                where = "PATH or " + ", ".join(KNOWN_LOCATIONS)
            self._log.error(f"mise is not installed (looked in {where})")
            return False

        commands: List[List[str]] = []
        if config["trust"]:
            commands.append([mise, "trust"])
        commands.append([mise, "install"])
        if config["upgrade"]:
            commands.append([mise, "upgrade"])

        success = True
        for command in commands:
            if self._context.dry_run():
                self._log.action(f"Would run {' '.join(command)}")
                continue
            self._log.action(" ".join(command))
            if self._call(command) != 0:
                self._log.warning(f"Command [{' '.join(command)}] failed")
                success = False
                # installing or upgrading on top of a failed step would only repeat the failure
                break
        return success

    def _find_mise(self, explicit: Optional[str]) -> Optional[str]:
        if explicit is not None:
            candidates = [explicit]
        else:
            # KNOWN_LOCATIONS are macOS and Linux install paths.
            known = [] if sys.platform == "win32" else KNOWN_LOCATIONS
            candidates = [shutil.which("mise"), *(os.path.expanduser(p) for p in known)]
        for candidate in candidates:
            if candidate and os.path.isfile(candidate) and os.access(candidate, os.X_OK):
                return candidate
        return None

    def _call(self, command: List[str]) -> int:
        env = os.environ.copy()
        env["PATH"] = os.pathsep.join([os.path.dirname(command[0]), env.get("PATH", "")])
        try:
            # run from $HOME so mise picks the config files the way an interactive shell there would
            return subprocess.call(command, cwd=os.path.expanduser("~"), env=env)
        except OSError as err:
            self._log.debug(str(err))
            return 1
