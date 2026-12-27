#!/usr/bin/env bash
# Opens the private device card. Never print passwords to the terminal.
set -eu
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
card="$root/.artifacts/device-trial/Access.html"
if [[ ! -f "$card" || -L "$card" || ! -f "$root/.artifacts/device-trial/.owned" ]]; then
  printf 'The private device trial has not been set up on this computer.\n'
  exit 1
fi
if [[ "${1:-}" == --check ]]; then
  [[ -s "$root/.artifacts/device-trial/website.png" ]]
  printf 'The local access card and website QR are ready.\n'
  exit
fi
exec /usr/bin/open "$card"
