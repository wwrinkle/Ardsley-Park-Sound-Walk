#!/usr/bin/env bash
set -euo pipefail

# Downloads the unsigned .ipa artifact from the latest successful
# ios-sideload-build.yml run on this repo's main branch, for local signing +
# install via sideload:install. Lands at build/ipa/, gitignored.

DEST_DIR="build/ipa"
ARTIFACT="ArdsleyParkSoundWalk-unsigned-ipa"

RUN_ID=$(gh run list --workflow ios-sideload-build.yml --branch main --status success --limit 1 --json databaseId --jq '.[0].databaseId')

if [ -z "$RUN_ID" ]; then
  echo "No successful ios-sideload-build.yml run found on main." >&2
  exit 1
fi

rm -rf "$DEST_DIR"
gh run download "$RUN_ID" --name "$ARTIFACT" --dir "$DEST_DIR"

echo "Downloaded .ipa from run $RUN_ID to $DEST_DIR/ArdsleyParkSoundWalk-unsigned.ipa"
