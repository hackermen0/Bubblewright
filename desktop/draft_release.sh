#!/bin/bash
# Put the finished apps in FOLDER into a draft release. .github/workflows/release.yml runs this.
#
#     VERSION=0.1.2 GITHUB_SHA=... bash desktop/draft_release.sh FOLDER
set -euo pipefail

files=("$1"/*)
if [ ${#files[@]} -ne 5 ]; then
  echo "Expected 5 files, for Windows, two kinds of Mac and two kinds of Linux: ${files[*]}"
  exit 1
fi

tag="v$VERSION"
text="docs/releases/$VERSION.md"
if gh release view "$tag" > /dev/null 2>&1; then
  # An earlier draft. Its text may have been edited on GitHub, so only the files change.
  gh release edit "$tag" --target "$GITHUB_SHA"
  gh release upload "$tag" --clobber "${files[@]}"
else
  title="Bubblewright $VERSION"
  notes=""
  if [ -f "$text" ]; then
    title=$(head -n 1 "$text" | sed 's/^# *//' | tr -d '\r')
    notes=$(tail -n +2 "$text")
  fi
  gh release create "$tag" --draft --target "$GITHUB_SHA" --title "$title" --notes "$notes" "${files[@]}"
fi

echo "The draft of $tag is ready on the [Releases page](https://github.com/$GITHUB_REPOSITORY/releases)." \
  >> "$GITHUB_STEP_SUMMARY"
