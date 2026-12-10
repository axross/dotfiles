"""Apply loaded entry conditions before Dotbot creates links or directories."""

from typing import Any, Dict

import dotbot.plugins as builtin
from dotbot.plugins import Clean, Shell  # noqa: F401  # re-exported so Dotbot registers them
from dotbot.util import shell_command

# The launchers disable the built-in registry, and Dotbot registers every Plugin
# subclass bound in this module's namespace. Keep the stock Link and Create reachable
# only as builtin.Link and builtin.Create: binding them here would register them
# beside the conditional handlers and bypass the conditions.


def matches(context, options: Dict[str, Any]) -> bool:
    owners = {}
    for plugin in context.plugins():
        key = getattr(plugin, "condition_key", None)
        if key is not None:
            owners[key] = plugin
    unknown = sorted(key for key in options if key.startswith("if_") and key not in owners)
    if unknown:
        # Ignoring an unknown condition would install the entry everywhere.
        raise ValueError(f"no loaded plugin handles {', '.join(unknown)}")
    matched = True
    for key, plugin in owners.items():
        if key not in options:
            continue
        names = options[key]
        if not isinstance(names, list) or not names or not all(isinstance(name, str) and name.strip() for name in names):
            raise ValueError(f"{key} must be a non-empty list of names, got {names!r}")
        matched &= plugin.matches(names)
    return matched


class ConditionalLink(builtin.Link):
    def handle(self, directive: str, data: Any) -> bool:
        defaults = self._context.defaults().get(directive, {})
        selected = {}
        for path, target in data.items():
            options = {**defaults, **target} if isinstance(target, dict) else defaults
            try:
                if matches(self._context, options):
                    selected[path] = target
                else:
                    self._log.info(f"Skipping {path}")
            except ValueError as err:
                self._log.error(f"Invalid {directive} condition for {path}: {err}")
                return False
        return super().handle(directive, selected)


class ConditionalCreate(builtin.Create):
    def handle(self, directive: str, data: Any) -> bool:
        defaults = self._context.defaults().get(directive, {})
        if isinstance(data, dict):
            entries = list(data.items())
        else:
            entries = [(path, None) for path in data]
        selected = []
        for path, entry in entries:
            options = {**defaults, **(entry or {})}
            try:
                if matches(self._context, options):
                    command = options.get("if")
                    if command is not None and not isinstance(command, str):
                        raise ValueError("if must be a shell command string")
                    selected.append((path, entry, command))
                else:
                    self._log.info(f"Skipping {path}")
            except ValueError as err:
                self._log.error(f"Invalid {directive} condition for {path}: {err}")
                return False
        success = True
        for path, entry, command in selected:
            # A later condition may test a directory created by an earlier entry.
            if command is not None and shell_command(command, cwd=self._context.base_directory()) != 0:
                self._log.info(f"Skipping {path}")
                continue
            success &= super().handle(directive, {path: entry})
        return success
