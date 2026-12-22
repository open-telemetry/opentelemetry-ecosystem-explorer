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
"""Entry point for the Ruby watcher."""

import logging
import os
import sys

from .inventory_manager import InventoryManager
from .repository_manager import REPOSITORIES, GemRepository, RubyRepositoryManager
from .ruby_sync import RubySync

logger = logging.getLogger(__name__)

REGISTRY_DIR = "ecosystem-registry/ruby"


def main() -> None:
    """Record new gem releases. Exits non-zero if any gem failed, so the nightly run reports it."""
    logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")

    repo_manager = RubyRepositoryManager(base_dir=os.environ.get("RUBY_REPOS_DIR", "tmp_repos"))
    repositories = {repo.slug: GemRepository(repo_manager.setup(repo)) for repo in REPOSITORIES}

    summary = RubySync(repositories, InventoryManager(registry_dir=REGISTRY_DIR)).sync()

    if summary["failed"]:
        logger.error("%d gem(s) failed to process: %s", len(summary["failed"]), ", ".join(summary["failed"]))
        sys.exit(1)
