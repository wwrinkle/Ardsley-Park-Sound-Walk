#!/usr/bin/env bash
set -euo pipefail

# Signs and installs the locally downloaded .ipa onto a connected device
# over USB, via sideloader-cli. Prompts interactively for the Apple ID
# password/2FA — that's intentional, so credentials go straight from your
# terminal to Apple, never through any other tool.

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SIDELOADER="$REPO_ROOT/sideloader-cli-x86_64-linux-gnu/sideloader-cli-x86_64-linux-gnu"
IPA="$REPO_ROOT/build/ipa/SoundWalk-unsigned.ipa"

if [ ! -x "$SIDELOADER" ]; then
  echo "sideloader-cli not found at $SIDELOADER — run 'npm run sideload:fetch' first." >&2
  exit 1
fi

if [ ! -f "$IPA" ]; then
  echo "No .ipa found at $IPA — run 'npm run ios:fetch-ipa' first." >&2
  exit 1
fi

exec "$SIDELOADER" install --interactive "$IPA"
