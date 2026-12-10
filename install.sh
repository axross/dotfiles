#!/usr/bin/env bash

set -e

CONFIG="install.conf.yaml"
DOTBOT_DIR="dotbot"

DOTBOT_BIN="bin/dotbot"
BASEDIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

cd "${BASEDIR}"

PROFILE_FILE="${HOME}/.dotfiles-profile"
PROFILE="$(cat "${PROFILE_FILE}" 2>/dev/null || true)"

case "${PROFILE}" in
  "" | *[!A-Za-z0-9_-]*)
    echo "error: ${PROFILE_FILE} is missing or invalid (got '${PROFILE}')" >&2
    echo "       create it with: printf '<profile>\\n' > ${PROFILE_FILE}" >&2
    exit 1 ;;
  universal | macos)
    echo "error: '${PROFILE}' names a shared directory under config/, not a profile" >&2
    echo "       write a profile name, such as one of the other directories under config/, to ${PROFILE_FILE}" >&2
    exit 1 ;;
  axpc)
    echo "error: profile 'axpc' requires install.ps1 on Windows" >&2
    exit 1 ;;
esac

# Check the profile declarations before the submodule and its YAML parser are available.
if ! awk -v profile="${PROFILE}" '
  { sub(/\r$/, "") }
  /^- / { link = ($2 == "link:"); list = flow = 0 }
  { sub(/#.*/, "") }
  link && $1 == "if_profile:" { list = 1; $1 = "" }
  list && /^[[:space:]]*\[/ { flow = 1 }
  list && !flow && $0 !~ /^[[:space:]]*$/ && $1 != "-" { list = 0 }
  list {
    if (flow && index($0, "]")) list = flow = 0
    sub(/^[[:space:]]*-[[:space:]]+/, "")
    gsub(/[][,"\047]/, " ")
    for (i = 1; i <= NF; i++) if ("name:" $i == "name:" profile) found = 1
  }
  END { exit !found }
' "${CONFIG}"; then
  echo "error: ${CONFIG} has no link block for profile '${PROFILE}'" >&2
  exit 1
fi

missing="$(grep -o "path: config/${PROFILE}/[^[:space:]]*" "${CONFIG}" | cut -d' ' -f2 | while read -r p; do [ -e "${p}" ] || echo "${p}"; done)"
if [ -n "${missing}" ]; then
  echo "error: profile '${PROFILE}' links to files that do not exist:" >&2
  echo "${missing}" | sed 's/^/       /' >&2
  exit 1
fi

git -C "${DOTBOT_DIR}" submodule sync --quiet --recursive
git submodule update --init --recursive "${DOTBOT_DIR}"

DOTFILES_PROFILE="${PROFILE}" "${BASEDIR}/${DOTBOT_DIR}/${DOTBOT_BIN}" \
  --disable-built-in-plugins \
  --plugin dotbot-plugins/conditions \
  --plugin dotbot-plugins/if_platform \
  --plugin dotbot-plugins/if_profile \
  -d "${BASEDIR}" -c "${CONFIG}" "${@}"
