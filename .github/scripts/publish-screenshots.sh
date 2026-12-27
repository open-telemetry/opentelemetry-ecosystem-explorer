#!/bin/bash
# Apply a change to the otelbot/screenshots branch and publish it as a single,
# parentless commit, so replaced and deleted images don't accumulate in history.
#
# Usage: publish-screenshots.sh <commit message> <command> [args...]
# The command runs inside a checkout of the branch. It may run more than once:
# if another workflow pushes first, the change is reapplied on top of theirs.

set -euo pipefail

BRANCH=otelbot/screenshots
message=$1
shift

worktree=$(mktemp -d)
trap 'git worktree remove --force "$worktree" 2>/dev/null || true' EXIT

for attempt in 1 2 3 4 5; do
  git worktree remove --force "$worktree" 2>/dev/null || true

  # An empty value tells --force-with-lease that the branch must not exist yet.
  old=$(git ls-remote origin "refs/heads/${BRANCH}" | cut -f1)
  if [ -n "$old" ]; then
    git fetch --depth=1 origin "$old"
    git worktree add --quiet --detach "$worktree" "$old"
  else
    git worktree add --quiet --detach "$worktree"
    git -C "$worktree" rm -rf --quiet .
  fi

  (cd "$worktree" && "$@")

  git -C "$worktree" add -A
  tree=$(git -C "$worktree" write-tree)
  # A branch that still has history is rewritten even if no file changed.
  if [ -n "$old" ] && [ "$tree" = "$(git rev-parse "${old}^{tree}")" ] &&
    ! grep -q '^parent ' <<<"$(git cat-file -p "$old")"; then
    echo "Nothing to publish."
    exit 0
  fi

  commit=$(git commit-tree "$tree" -m "$message")
  if git push --force-with-lease="refs/heads/${BRANCH}:${old}" origin "${commit}:refs/heads/${BRANCH}"; then
    exit 0
  fi
  echo "Push attempt ${attempt} failed, retrying."
  sleep $((attempt * 5))
done

echo "::error::Could not publish to ${BRANCH}"
exit 1
