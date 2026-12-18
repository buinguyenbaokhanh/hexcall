#!/usr/bin/env bash
# Copy the current published build into data/ so it can be committed and
# deployed by .github/workflows/deploy.yml.
#
# Only the plain .json files are staged. Each one has a .json.gz sibling that
# publish.py writes for a CDN that serves pre-compressed assets; GitHub Pages
# compresses on the fly, so committing both would double the repo size for no
# benefit.
set -euo pipefail

cd "$(dirname "$0")/.."
SRC="pipeline/public/current"
DEST="data"

[ -e "$SRC" ] || { echo "no published build at $SRC -- run the publish step first"; exit 1; }

# Manual runs may arrive here even when the publisher chose the same patch
# and the current board sample is better. Respect the same decision as cron.
if [ "${GITHUB_EVENT_NAME:-}" = "workflow_dispatch" ]; then
  status=$(python3 pipeline/daily.py --candidate "$SRC/manifest.json")
  if [ "$status" = "hold" ]; then
    echo "Keeping the last good ranked sample. No newer eligible games yet."
    exit 0
  fi
fi

# Copy the entire candidate before moving the previous snapshot. A failed
# copy must not leave an incomplete data directory for the next deployment.
work=$(mktemp -d ./.stage-data.XXXXXXXX)
trap 'if [ -d "$work/previous" ] && [ ! -e "$DEST" ]; then mv "$work/previous" "$DEST"; fi; rm -rf "$work"' EXIT
mkdir "$work/new"
# -L follows the `current` symlink into the timestamped build directory.
(cd "$SRC" && find -L . -name "*.json" -print0) \
  | while IFS= read -r -d '' f; do
      mkdir -p "$work/new/$(dirname "$f")"
      cp "$SRC/$f" "$work/new/$f"
    done

test -s "$work/new/manifest.json"
python3 pipeline/guide_archive.py "$DEST" "$work/new"
if [ -d "$DEST" ]; then mv "$DEST" "$work/previous"; fi
mv "$work/new" "$DEST"

patch=$(python3 -c "import json;print(json.load(open('$DEST/manifest.json'))['patch'])" 2>/dev/null || echo "?")
slices=$(python3 -c "import json;print(len(json.load(open('$DEST/manifest.json'))['slices']))" 2>/dev/null || echo "?")
echo "staged patch $patch, $slices slices, $(find "$DEST" -name '*.json' | wc -l | tr -d ' ') files, $(du -sh "$DEST" | cut -f1)"
echo "now: git add data && git commit && git push"
