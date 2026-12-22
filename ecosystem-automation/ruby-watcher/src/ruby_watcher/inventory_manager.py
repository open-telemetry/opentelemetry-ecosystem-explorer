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
"""Inventory manager for Ruby gem registry storage."""

import yaml
from watcher_common.fileio import atomic_write
from watcher_common.inventory_manager import PackageInventoryManager


class InventoryManager(PackageInventoryManager):
    """Stores one file per gem version: ecosystem-registry/ruby/{gem}/v{version}.yaml"""

    def save(self, package_name: str, version: str, data: dict) -> None:
        """Write a gem version. Atomic, so version_exists() never sees a partial file."""
        path = self._version_path(package_name, version)
        path.parent.mkdir(parents=True, exist_ok=True)
        content = yaml.safe_dump(data, default_flow_style=False, sort_keys=True, allow_unicode=True)
        atomic_write(path, content.encode("utf-8"))
