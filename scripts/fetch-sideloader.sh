#!/usr/bin/env bash
set -euo pipefail

# Downloads a Linux build of Dadoum/Sideloader's CLI (github.com/Dadoum/Sideloader)
# — used to sign and install unsigned .ipa builds from ios-sideload-build.yml onto a
# device over USB, from this Linux dev machine, without Xcode.
#
# Pulls the latest green "CLI builds" run on upstream main rather than a tagged
# release — see Sound_Walk_capacitor/scripts/fetch-sideloader.sh for why (a
# crash-on-launch bug in the last tagged release that a later commit fixed).
#
# Requires `gh` authenticated (gh auth status).

REPO="Dadoum/Sideloader"
ARTIFACT="sideloader-cli-x86_64-linux-gnu"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="$REPO_ROOT/$ARTIFACT"

RUN_ID=$(gh run list --repo "$REPO" --workflow "CLI builds" --branch main --status success --limit 1 --json databaseId --jq '.[0].databaseId')

if [ -z "$RUN_ID" ]; then
  echo "No successful 'CLI builds' run found on $REPO main." >&2
  exit 1
fi

rm -rf "$DEST"
gh run download "$RUN_ID" --repo "$REPO" --name "$ARTIFACT" --dir "$DEST"
chmod +x "$DEST/$ARTIFACT"

echo "Installed $ARTIFACT (run $RUN_ID) to $DEST"
"$DEST/$ARTIFACT" version
