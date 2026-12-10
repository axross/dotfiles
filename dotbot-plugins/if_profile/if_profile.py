"""The if_profile entry option matches the profile validated by the launcher."""

import os
from typing import List

from dotbot.plugin import Plugin


class IfProfile(Plugin):
    condition_key = "if_profile"

    def can_handle(self, directive: str) -> bool:
        return False

    @staticmethod
    def matches(names: List[str]) -> bool:
        return os.environ.get("DOTFILES_PROFILE") in names
