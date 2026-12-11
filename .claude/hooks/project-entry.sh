#!/bin/bash

set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

echo "REMINDER: read AGENTS.md in the selected checkout and follow its Response Approach; for configuration, documentation or agent-setup changes, load both routed Loop Engineering and Multiagent Orchestration skill bodies from .agents/skills/ before planning, assignment or edits, within the actual host instruction hierarchy and tool usage conditions."
