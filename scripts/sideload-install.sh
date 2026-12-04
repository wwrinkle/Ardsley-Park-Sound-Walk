#!/usr/bin/env bash
set -euo pipefail

# Opens Impactor (github.com/khcrysalis/Impactor) to sign and install the
# locally downloaded .ipa onto a connected iPhone over USB. Impactor is a GUI:
# drag the .ipa this script prints onto its window and install. You sign in to
# Apple inside Impactor, so credentials go straight from you to Apple, never
# through any other tool.
#
# Impactor replaced Dadoum/Sideloader, which stopped working against Apple's
# servers in November 2026 (503 on sign-in, missing X-Apple-I-MD-RINFO).
#
# Set IMPACTOR to the AppImage's path if it isn't ~/Impactor-linux-x86_64.appimage.

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
IMPACTOR="${IMPACTOR:-$HOME/Impactor-linux-x86_64.appimage}"
IPA="$REPO_ROOT/build/ipa/ArdsleyParkSoundWalk-unsigned.ipa"

if [ ! -x "$IMPACTOR" ]; then
  echo "Impactor not found at $IMPACTOR. Download the Linux AppImage from" >&2
  echo "https://github.com/khcrysalis/Impactor/releases, chmod +x it, and set IMPACTOR if it lives elsewhere." >&2
  exit 1
fi

if [ ! -f "$IPA" ]; then
  echo "No .ipa found at $IPA. Run 'npm run ios:fetch-ipa' first." >&2
  exit 1
fi

cat <<EOF
Plug in and unlock the iPhone before Impactor starts (on Linux it may not see a
phone connected later; if no device shows, quit and reopen it). Then drag

  $IPA

onto the Impactor window and install. A free Apple ID allows 3 sideloaded apps.
EOF

if pgrep -f "[I]mpactor" >/dev/null; then
  echo "Impactor is already running; use that window."
else
  nohup "$IMPACTOR" >/dev/null 2>&1 &
fi
