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
"""Copies schema and example YAML files from a repository checkout."""

import logging
import shutil
from pathlib import Path

logger = logging.getLogger(__name__)

SCHEMA_DIR = "schema"
EXAMPLES_DIR = "examples"


class SchemaCopier:
    """Copies schema and example YAML files from a repository checkout."""

    def copy_schemas(self, repo_path: Path, target_dir: Path) -> list[str]:
        """
        Copy all .yaml files from repo_path/schema/ to target_dir.

        Args:
            repo_path: Path to the checked-out repository
            target_dir: Directory to copy schema files into

        Returns:
            Sorted list of copied filenames

        Raises:
            FileNotFoundError: If schema/ directory doesn't exist in the repo
        """
        schema_dir = repo_path / SCHEMA_DIR

        if not schema_dir.exists():
            raise FileNotFoundError(f"Schema directory not found: {schema_dir}")

        yaml_files = sorted(schema_dir.glob("*.yaml"))

        if not yaml_files:
            return []

        target_dir.mkdir(parents=True, exist_ok=True)

        copied = []
        for src_file in yaml_files:
            shutil.copy2(src_file, target_dir / src_file.name)
            copied.append(src_file.name)

        logger.info("Copied %d schema files to %s", len(copied), target_dir)
        return copied

    def copy_examples(self, repo_path: Path, target_dir: Path) -> list[str]:
        """
        Copy all .yaml files from repo_path/examples/ to target_dir/examples/.

        Examples are optional: a checkout without an examples/ directory copies nothing.
        explorer-db-builder derives the configuration builder's starter template from them.

        Args:
            repo_path: Path to the checked-out repository
            target_dir: Version directory; files are written to its examples/ subdirectory

        Returns:
            Sorted list of copied filenames
        """
        examples_dir = repo_path / EXAMPLES_DIR
        yaml_files = sorted(examples_dir.glob("*.yaml")) if examples_dir.exists() else []

        if not yaml_files:
            logger.warning("No example files found in %s", examples_dir)
            return []

        examples_target = target_dir / EXAMPLES_DIR
        examples_target.mkdir(parents=True, exist_ok=True)

        copied = []
        for src_file in yaml_files:
            shutil.copy2(src_file, examples_target / src_file.name)
            copied.append(src_file.name)

        logger.info("Copied %d example files to %s", len(copied), examples_target)
        return copied
