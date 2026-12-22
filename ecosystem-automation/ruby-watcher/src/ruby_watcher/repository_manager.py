# Copyright The OpenTelemetry Authors
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#     https://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.
#
"""Access to the two OpenTelemetry Ruby repositories."""

import logging
from dataclasses import dataclass
from pathlib import Path, PurePosixPath

from watcher_common.repository_manager import BaseRepositoryManager, run_git

from .gem_version import gem_version_key, is_prerelease

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class RubyRepository:
    """An upstream repository and the env var that points at an existing clone of it."""

    slug: str
    env_var: str

    @property
    def directory(self) -> str:
        return self.slug.rpartition("/")[2]


REPOSITORIES = (
    RubyRepository("open-telemetry/opentelemetry-ruby", "RUBY_REPO_PATH"),
    RubyRepository("open-telemetry/opentelemetry-ruby-contrib", "RUBY_CONTRIB_REPO_PATH"),
)


class RubyRepositoryManager(BaseRepositoryManager):
    """Clones and updates the Ruby repositories."""

    def setup(self, repository: RubyRepository) -> Path:
        """
        Clone a repository, or update the clone from an earlier run.

        A path given through the repository's env var is used as is.
        """
        existing = self._get_repository_path(repository.env_var)
        if existing:
            return existing

        path = self.base_dir / repository.directory
        if path.exists():
            self._pull_latest(path)
            run_git("fetch", "--tags", cwd=path, error=f"Failed to fetch tags for {repository.slug}")
        else:
            self._clone_repository(f"https://github.com/{repository.slug}.git", path)
        return path


class GemRepository:
    """Reads gems and their releases from a clone.

    Released gemspecs are read from their tag, so unreleased edits on main never reach the registry.
    """

    def __init__(self, path: Path):
        self.path = path
        self._tags: list[str] | None = None

    def list_gems(self) -> list[str]:
        """Names of the gems that currently have a gemspec, sorted."""
        files = run_git("ls-files", "*.gemspec", cwd=self.path, error=f"Failed to list gemspecs in {self.path}")
        return sorted(PurePosixPath(file).stem for file in files.splitlines())

    def latest_version(self, gem_name: str) -> str | None:
        """
        Newest released version of a gem, or None if it has never been released.

        Releases are tagged {gem}/v{version}. A prerelease is returned only when there is no stable
        release, matching what RubyGems installs by default.
        """
        if self._tags is None:
            self._tags = run_git("tag", "--list", cwd=self.path, error="Failed to list tags").splitlines()

        prefix = f"{gem_name}/v"
        versions = [tag.removeprefix(prefix) for tag in self._tags if tag.startswith(prefix)]
        if not versions:
            return None
        return max(versions, key=lambda v: (not is_prerelease(v), gem_version_key(v)))

    def read_gemspec(self, gem_name: str, version: str) -> tuple[str, str]:
        """
        Read a gem's gemspec as it was released.

        Returns:
            The gem's directory in the repository, and the gemspec source

        Raises:
            FileNotFoundError: If the release tag has no gemspec for the gem
        """
        tag = f"{gem_name}/v{version}"
        files = run_git("ls-tree", "-r", "--name-only", tag, cwd=self.path, error=f"Failed to list {tag}")
        for file in map(PurePosixPath, files.splitlines()):
            if file.name == f"{gem_name}.gemspec":
                text = run_git("show", f"{tag}:{file}", cwd=self.path, error=f"Failed to read {file} at {tag}")
                return str(file.parent), text
        raise FileNotFoundError(f"No {gem_name}.gemspec at {tag}")
