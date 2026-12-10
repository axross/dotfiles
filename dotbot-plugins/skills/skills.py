"""Dotbot plugin that installs the agent skills recorded in a skills CLI lockfile."""

import copy
import json
import os
import shutil
import subprocess
import sys
import tempfile
from typing import Any, Dict, List, Optional

from dotbot.plugin import Plugin

DIRECTIVE = "skills"

# Each leaf holds (accepted types, default value).
SCHEMA: Dict[str, Any] = {
    # sys.platform values the directive runs on; elsewhere it is skipped as a success
    "platforms": ((list,), [sys.platform]),
    "fail_on_error": ((bool,), True),
    "executable": {
        "via": ((str,), "npx"),
        "version": ((str,), "latest"),
    },
    "lockfile": ((str,), "~/.agents/.skill-lock.json"),
    "windows_lockfile_source": ((str, type(None)), None),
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

        source = config["windows_lockfile_source"]
        if sys.platform == "win32" and source:
            success = self._run_with_hardlink(config, lockfile, os.path.join(self._context.base_directory(), source))
        else:
            success = self._run(config, lockfile)
        if success:
            self._log.info("Agent skills are installed")
            return True
        if config["fail_on_error"]:
            self._log.error("Agent skills were not completely installed")
            return False
        self._log.warning("Agent skills were not completely installed; continuing because fail_on_error is false")
        return True

    def _run_with_hardlink(self, config: Dict[str, Any], lockfile: str, source: str) -> bool:
        # The CLI writes the global lock in XDG_STATE_HOME when that override is present.
        if os.environ.get("XDG_STATE_HOME"):
            self._log.error("The Windows profile uses ~/.agents/.skill-lock.json; unset XDG_STATE_HOME for this install")
            return False
        if not os.path.exists(lockfile):
            if self._context.dry_run():
                return self._run(config, source)
            self._log.error(f"Skills lockfile does not exist: {lockfile}; run .\\install.ps1 --only create link first")
            return False
        try:
            original = os.stat(source)
            linked = os.path.samestat(original, os.stat(lockfile))
        except OSError as err:
            self._log.error(f"Cannot compare {source} and {lockfile}: {err}")
            return False
        if not linked:
            self._log.error(f"Compare {source} and {lockfile} and restore their hardlink before running skills")
            return False
        if self._context.dry_run():
            return self._run(config, lockfile)
        success = False
        try:
            success = self._run(config, lockfile)
        finally:
            # Also on an exception or Ctrl-C: the CLI may already have replaced the home lock.
            # _relink logs its own failure and never raises, so the original exception survives.
            relinked = self._relink(source, lockfile, original)
        return relinked and success

    def _relink(self, source: str, lockfile: str, original: os.stat_result) -> bool:
        # The CLI replaces the home lock atomically, even when a later add or update fails.
        try:
            if os.path.samefile(source, lockfile):
                return True
            current = os.stat(source)
            if (not os.path.samestat(original, current)
                    or (current.st_mtime_ns, current.st_size) != (original.st_mtime_ns, original.st_size)):
                raise OSError(f"Profile lockfile changed during installation; compare {source} and {lockfile}")
            with tempfile.TemporaryDirectory(dir=os.path.dirname(source)) as tmp:
                staged = os.path.join(tmp, ".skill-lock.json")
                os.link(lockfile, staged)
                os.replace(staged, source)
            if not os.path.samefile(source, lockfile):
                raise OSError(f"Skills lockfile changed while relinking; compare {source} and {lockfile}")
            return True
        except OSError as err:
            self._log.error(f"Cannot maintain the Windows skills lockfile hardlink: {err}")
            return False

    def _run(self, config: Dict[str, Any], lockfile: str) -> bool:
        via = self._find_via(config["executable"]["via"])
        if via is None:
            self._log.error(
                f"Cannot locate the skills CLI launcher {config['executable']['via']} "
                f"(looked in {self._via_locations(config['executable']['via'])})"
            )
            return False
        cli = [*via, "--yes", f"skills@{config['executable']['version']}"]

        wanted = self._read_lockfile(lockfile)
        if wanted is None:
            return False
        installed = self._list_installed(cli, config["agents"])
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
        # Windows only: macOS keeps trusting the CLI's exit status, as before.
        if sys.platform == "win32" and commands and success and not self._context.dry_run():
            installed = self._list_installed(cli, config["agents"])
            if installed is None:
                return False
            remaining = sorted(wanted.keys() - installed)
            if remaining:
                self._log.error(f"Skills still missing after installation: {', '.join(remaining)}")
                return False
        return success

    def _find_via(self, via: str) -> Optional[List[str]]:
        if sys.platform == "win32" and via == "npx":
            # Start npm's JS entry point directly so lockfile arguments never pass through npx.cmd.
            node = shutil.which("node.exe")
            launcher = self._bundled_npx(node)
            if launcher:
                return launcher
            # A mise shim, or an unactivated shell immediately after mise install.
            mise = shutil.which("mise.exe")
            if mise:
                command = [mise, "which", "node"]
                try:
                    node_path = subprocess.run(  # noqa: S603
                        command,
                        cwd=_WORKDIR,
                        stdin=subprocess.DEVNULL,
                        stdout=subprocess.PIPE,
                        stderr=subprocess.PIPE,
                        encoding="utf-8",
                    )
                except OSError as err:
                    self._log.debug(f"Command [{' '.join(command)}] cannot run ({err})")
                    return None
                if node_path.returncode == 0:
                    return self._bundled_npx(node_path.stdout.strip())
                self._log.debug(f"Command [{' '.join(command)}] failed: {node_path.stderr.strip()}")
            return None
        if os.path.isabs(os.path.expanduser(via)):
            candidates = [os.path.expanduser(via)]
        else:
            candidates = [shutil.which(via), *(os.path.join(os.path.expanduser(d), via) for d in KNOWN_LOCATIONS)]
        for candidate in candidates:
            if candidate and os.path.isfile(candidate) and os.access(candidate, os.X_OK):
                return [candidate]
        return None

    @staticmethod
    def _via_locations(via: str) -> str:
        if sys.platform == "win32" and via == "npx":
            return "npm's npx-cli.js beside node.exe on PATH or beside mise's node"
        if os.path.isabs(os.path.expanduser(via)):
            return os.path.expanduser(via)
        return "PATH or " + ", ".join(KNOWN_LOCATIONS)

    @staticmethod
    def _bundled_npx(node: Optional[str]) -> Optional[List[str]]:
        if node and os.path.isfile(node):
            script = os.path.join(os.path.dirname(node), "node_modules", "npm", "bin", "npx-cli.js")
            if os.path.isfile(script):
                return [node, script]
        return None

    def _read_lockfile(self, lockfile: str) -> Optional[Dict[str, str]]:
        try:
            with open(lockfile, encoding="utf-8") as f:
                entries = json.load(f).get("skills", {})
            return {name: entry["source"] for name, entry in entries.items()}
        except FileNotFoundError:
            self._log.error(f"Skills lockfile does not exist: {lockfile}")
        except (OSError, ValueError, KeyError, TypeError, AttributeError) as err:
            self._log.error(f"Skills lockfile cannot be read: {lockfile} ({err})")
        return None

    def _list_installed(self, cli: List[str], agents: List[str]) -> Optional[set]:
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
                encoding="utf-8",
            ).stdout
            # the list also reports lockfile entries whose files are gone, with status "missing" and no path
            return {
                entry["name"]
                for entry in json.loads(output)
                if entry.get("path") and entry.get("status") != "missing"
                and self._has_agent_install(entry["name"], agents)
            }
        except subprocess.CalledProcessError as err:
            self._log.error(f"Command [{' '.join(command)}] failed: {err.stderr.strip()}")
        except (OSError, ValueError, KeyError, TypeError) as err:
            self._log.error(f"Installed skills cannot be listed with [{' '.join(command)}] ({err})")
        return None

    @staticmethod
    def _has_agent_install(name: str, agents: List[str]) -> bool:
        # list --global also includes same-named skills installed only for other agents.
        # Probed on Windows only, where junctions are expected; macOS keeps the list's answer.
        if sys.platform != "win32" or "universal" not in agents:
            return True
        body = os.path.join(_WORKDIR, ".agents", "skills", name)
        if not os.path.isfile(os.path.join(body, "SKILL.md")):
            return False
        if "claude-code" in agents:
            claude = os.environ.get("CLAUDE_CONFIG_DIR") or os.path.join(_WORKDIR, ".claude")
            link = os.path.join(claude, "skills", name)
            return os.path.exists(link) and os.path.samefile(body, link)
        return True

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
