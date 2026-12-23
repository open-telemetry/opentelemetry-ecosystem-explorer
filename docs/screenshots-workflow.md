# PR Screenshots Workflow

Automated visual review screenshots for pull requests, captured at three viewport sizes and posted
as an inline PR comment.

## How it works

The workflow spans four files. The capture/commit split supports fork PRs safely (see below); the
baseline workflow maintains the main-branch reference images that each PR is diffed against:

| File                       | Trigger                                                 | Token                                     | Responsibility                                                                                                                      |
| -------------------------- | ------------------------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `screenshots-baseline.yml` | `push` to `main` (explorer paths) + `workflow_dispatch` | `contents: write` (per-job)               | Builds `main`, captures baseline screenshots, commits them to `otelbot/screenshots/main/` — the reference each PR is diffed against |
| `screenshots-capture.yml`  | `pull_request`                                          | `contents: read`                          | Builds the app, captures screenshots, uploads artifacts                                                                             |
| `screenshots-commit.yml`   | `workflow_run` (after capture)                          | `contents: write`, `pull-requests: write` | Downloads artifacts, commits to `otelbot/screenshots` branch, posts PR comment                                                      |
| `screenshots-cleanup.yml`  | daily `schedule` + `workflow_dispatch`                  | `contents: write`, `pull-requests: read`  | Deletes folders for PRs closed more than 30 days ago                                                                                |

**Why two workflows for capture + commit?** GitHub restricts fork PRs from running workflows with
write access. Splitting into a read-only capture phase and a write-capable commit phase (triggered
via `workflow_run`, not `pull_request`) means fork code never runs with elevated permissions — the
classic defense against the "Pwn Requests" attack.

## The `otelbot/screenshots` branch

Screenshots live on a dedicated orphan branch named `otelbot/screenshots`, separate from the main
history. The layout is flat:

```text
otelbot/screenshots (branch)
├── main/                            # Baseline images from main (screenshots-baseline.yml)
│   ├── desktop-light-home.png
│   └── ...
├── 377/
│   ├── desktop-light-home.png
│   ├── desktop-dark-home.png
│   ├── tablet-light-home.png
│   ├── tablet-dark-home.png
│   ├── mobile-light-home.png
│   ├── mobile-dark-home.png
│   ├── desktop-light-instrumentation-list.png
│   └── ...
├── 381/
│   └── ...
└── ...
```

The branch is created on first publish. Every publish goes through
`.github/scripts/publish-screenshots.sh`, which force-pushes the branch as a single commit so that
replaced and deleted images don't accumulate in history. Don't push to it any other way.

PR folders are deleted 30 days after the PR closes, after which the images in its comment no longer
load.

To leave the images out of a clone, use `git clone --single-branch`, or exclude the branch in an
existing clone:

```bash
git config --add remote.origin.fetch '^refs/heads/otelbot/screenshots'
git update-ref -d refs/remotes/origin/otelbot/screenshots
git gc --prune=now
```

Raw content URLs follow the pattern:

```text
https://raw.githubusercontent.com/open-telemetry/opentelemetry-ecosystem-explorer/otelbot/screenshots/<pr>/<viewport>-<theme>-<page>.png
```

where `<theme>` is `light` or `dark`.

These URLs are embedded directly in the PR comment as inline images.

## Triggering screenshots

Add the `add-screenshots` label to a PR. The capture job runs on label or new commit while the label
is present. The comment is created on first run and updated in place on subsequent runs.

## Viewport configuration

Viewports are defined at the top of `ecosystem-explorer/scripts/take-screenshots.mjs`:

```js
const VIEWPORTS = [
  { name: "desktop", width: 1800, height: 1200 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "mobile", width: 390, height: 844 },
];
```

Add, remove, or resize entries there. The `name` field becomes the filename prefix and the column
header in the PR comment table. Each viewport is captured twice (light + dark), yielding filenames
like `desktop-light-home.png` and `desktop-dark-home.png`.

The list pages are cropped to `LIST_MAX_HEIGHT` pixels; other pages are captured in full.

## Adding or removing pages

Pages are captured sequentially inside the viewport loop in `take-screenshots.mjs`. To add a page,
navigate to the URL and call `page.screenshot()` with an appropriate name. To remove a page, delete
its navigation block.

The PR comment renders one collapsible `<details>` block per page (closed by default), each
containing a Light and a Dark viewport table. Both the page list and the per-page section are built
from a hardcoded `pages` list in the `Build comment body` step of `screenshots-commit.yml`. Update
it to match any changes to the page set in the script.

## Fork PR limitations

For PRs from forks, the workflow still writes screenshots to the upstream `otelbot/screenshots`
branch and updates the PR comment there. In practice, that means the `add-screenshots` label is
generally applied by a maintainer or other trusted collaborator, since the screenshots are stored in
the upstream repo rather than in the contributor's fork.
