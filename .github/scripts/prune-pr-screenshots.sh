#!/bin/bash
# Delete folders for PRs closed more than RETENTION_DAYS ago.
# Run via publish-screenshots.sh. Requires GH_TOKEN, REPO and RETENTION_DAYS.

set -euo pipefail

cutoff=$(date -u -d "${RETENTION_DAYS} days ago" +%Y-%m-%dT%H:%M:%SZ)

for dir in */; do
  pr_number=${dir%/}
  [[ "$pr_number" =~ ^[0-9]+$ ]] || continue

  # Keep the folder if the lookup fails; the next run will try again.
  if ! closed_at=$(gh api "/repos/${REPO}/pulls/${pr_number}" --jq '.closed_at // ""'); then
    echo "::warning::Could not look up PR #${pr_number}"
    continue
  fi

  if [ -n "$closed_at" ] && [[ "$closed_at" < "$cutoff" ]]; then
    echo "Removing PR #${pr_number} (closed ${closed_at})"
    rm -rf -- "$pr_number"
  fi
done
