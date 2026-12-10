"""The if_platform entry option matches Python's native platform name."""

import sys
from typing import List

from dotbot.plugin import Plugin


class IfPlatform(Plugin):
    condition_key = "if_platform"

    def can_handle(self, directive: str) -> bool:
        # Entry options are evaluated by the link and create handlers.
        return False

    @staticmethod
    def matches(names: List[str]) -> bool:
        return sys.platform in names
