#!/bin/bash
# Replace one PR's folder on the screenshots branch. Run via publish-screenshots.sh.
# Usage: update-pr-screenshots.sh <pr number> <screenshots dir> <diffs dir>
# The inputs come from fork code, so validate them before copying.

set -euo pipefail

pr_number=$1
screenshots=$2
diffs=$3

if ! [[ "$pr_number" =~ ^[0-9]+$ ]]; then
  echo "::error::Invalid PR number: ${pr_number}"
  exit 1
fi

unexpected=$(find "$screenshots" -mindepth 1 -maxdepth 1 -type f ! -name "*.png")
if [ -n "$unexpected" ]; then
  echo "::error::Unexpected file types in screenshots artifact:"
  echo "$unexpected"
  exit 1
fi

check_sizes() {
  local f size
  while IFS= read -r -d '' f; do
    size=$(stat -c%s "$f")
    if [ "$size" -gt $((5 * 1024 * 1024)) ]; then
      echo "::error::File exceeds 5 MB limit: $f ($size bytes)"
      exit 1
    fi
  done < <(find "$@" -type f -name "*.png" -print0)
}

check_sizes "$screenshots" -maxdepth 1
rm -rf -- "$pr_number"
mkdir -p -- "$pr_number"
find "$screenshots" -mindepth 1 -maxdepth 1 -type f -name "*.png" -exec cp -- {} "${pr_number}/" \;

# No diffs directory means there was no baseline to compare against.
if [ -d "$diffs" ] && [ -n "$(find "$diffs" -name '*.png' -print -quit)" ]; then
  check_sizes "$diffs"
  mkdir -p "${pr_number}/diffs/main"
  # Preserve relative subdirs: the PR comment links use the same relative path.
  rsync -a --prune-empty-dirs --include='*/' --include='*.png' --exclude='*' \
    "${diffs}/" "${pr_number}/diffs/main/"
fi
