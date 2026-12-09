"""Dotbot plugin that installs the packages listed in a Brewfile with Homebrew."""

import copy
import os
import shutil
import subprocess
import sys
from typing import Any, Dict, List, Optional

from dotbot.plugin import Plugin

DIRECTIVE = "homebrew"

# Each leaf holds (accepted types, default value).
SCHEMA: Dict[str, Any] = {
    "bundle": {
        "file": ((str,), "~/Brewfile"),
        "upgrade": ((bool,), True),
    },
    "executable": {
        "path": ((str, type(None)), None),
        "auto_install": ((bool,), False),
    },
    # sys.platform values the directive runs on; elsewhere it is skipped as a success
    "platforms": ((list,), ["darwin", "linux"]),
    "fail_on_error": ((bool,), True),
}

KNOWN_LOCATIONS = ["/opt/homebrew/bin/brew", "/usr/local/bin/brew"]

INSTALL_COMMAND = '/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"'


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


class Homebrew(Plugin):
    """
    Install the packages listed in a Brewfile with `brew bundle`.
    """

    supports_dry_run = True

    def can_handle(self, directive: str) -> bool:
        return directive == DIRECTIVE

    def handle(self, directive: str, data: Any) -> bool:
        if directive != DIRECTIVE:
            msg = f"Homebrew cannot handle directive {directive}"
            raise ValueError(msg)
        try:
            config = _resolve_config(SCHEMA, _merge(self._context.defaults().get(DIRECTIVE), data), DIRECTIVE)
            brewfile = _absolute_path(config["bundle"]["file"], f"{DIRECTIVE}.bundle.file")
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

        if self._run(config, brewfile, explicit):
            self._log.info("Homebrew bundle is satisfied")
            return True
        if config["fail_on_error"]:
            self._log.error("Homebrew bundle was not completed")
            return False
        self._log.warning("Homebrew bundle was not completed; continuing because fail_on_error is false")
        return True

    def _run(self, config: Dict[str, Any], brewfile: str, explicit: Optional[str]) -> bool:
        if not os.path.isfile(brewfile):
            self._log.error(f"Brewfile does not exist: {brewfile}")
            return False

        dry_run = self._context.dry_run()
        brew = self._find_brew(explicit)
        if brew is None:
            if explicit is not None:
                self._log.error(f"Homebrew is not executable at {explicit}")
                return False
            if not config["executable"]["auto_install"]:
                self._log.error(f"Homebrew is not installed. Install it with:\n    {INSTALL_COMMAND}")
                return False
            if dry_run:
                self._log.action(f"Would install Homebrew [{INSTALL_COMMAND}]")
                upgrade_flag = "--upgrade" if config["bundle"]["upgrade"] else "--no-upgrade"
                self._log.action(f"Would run brew bundle install --file={brewfile} {upgrade_flag}")
                return True
            else:
                self._log.action("Installing Homebrew")
                if self._call(["/bin/bash", "-c", INSTALL_COMMAND]) != 0:
                    self._log.error("Homebrew installation failed")
                    return False
                brew = self._find_brew(None)
                if brew is None:
                    self._log.error("Homebrew was installed but brew cannot be found")
                    return False

        upgrade = config["bundle"]["upgrade"]
        if not upgrade:
            check = [brew, "bundle", "check", f"--file={brewfile}"]
            if self._call(check, quiet=True) == 0:
                self._log.lowinfo(f"All Brewfile dependencies are installed [{brewfile}]")
                return True

        command = [brew, "bundle", "install", f"--file={brewfile}", "--upgrade" if upgrade else "--no-upgrade"]
        if dry_run:
            self._log.action(f"Would run {' '.join(command)}")
            return True
        self._log.action(" ".join(command))
        if self._call(command) != 0:
            self._log.warning(f"Command [{' '.join(command)}] failed")
            return False
        return True

    def _find_brew(self, explicit: Optional[str]) -> Optional[str]:
        candidates = [explicit] if explicit is not None else [shutil.which("brew"), *KNOWN_LOCATIONS]
        for candidate in candidates:
            if candidate and os.path.isfile(candidate) and os.access(candidate, os.X_OK):
                return candidate
        return None

    def _call(self, command: List[str], *, quiet: bool = False) -> int:
        env = os.environ.copy()
        # make tools that brew spawns resolvable even when brew is not on PATH yet
        env["PATH"] = os.pathsep.join([os.path.dirname(command[0]), env.get("PATH", "")])
        output = subprocess.DEVNULL if quiet else None
        try:
            return subprocess.call(command, env=env, stdout=output, stderr=output)
        except OSError as err:
            self._log.debug(str(err))
            return 1
