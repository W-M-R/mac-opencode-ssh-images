#!/bin/bash
set -euo pipefail
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  printf '%s\n' 'Usage: bash setup.sh [SSH_ALIAS]' '       bash setup.sh --start|--stop|--status' 'Run on your Mac. Installs the plugin and SSH-triggered bridge (no login startup).' 'Omit the alias to reuse the saved host or enter one interactively.' 'Accessibility authorization and the VS Code terminal name remain manual.'
  exit 0
fi
if [[ "$(uname -s)" != "Darwin" || -n "${SSH_CONNECTION:-}" ]]; then
  printf '%s\n' 'Run setup.sh in a local Mac terminal, not inside SSH.' >&2
  exit 1
fi
for command in node ssh swiftc codesign launchctl; do
  if ! command -v "$command" >/dev/null 2>&1; then
    printf 'Missing dependency: %s\n' "$command" >&2
    printf '%s\n' 'Install Node.js 22+ and Xcode Command Line Tools (xcode-select --install), then retry.' >&2
    exit 1
  fi
done
if [[ $# -eq 1 ]]; then
  case "$1" in
    --start|--stop|--status) exec node "$ROOT/bin/bridge-service.mjs" "${1#--}" ;;
  esac
fi
exec node "$ROOT/bin/setup.mjs" "$@"
