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
"""Command-line entry point for the Java Contrib watcher."""

import argparse
import logging
import os
import sys

from .inventory_manager import InventoryManager
from .java_contrib_client import JavaContribClient
from .sync import ComponentSync

logger = logging.getLogger(__name__)


def main() -> None:
    """Synchronize the latest Java Contrib release into the registry."""
    parser = argparse.ArgumentParser(
        description="Synchronize Java Contrib component metadata to the registry",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    parser.add_argument(
        "--inventory-dir",
        default="ecosystem-registry/java/contrib",
        help="Directory path for the versioned component inventory",
    )
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(message)s", handlers=[logging.StreamHandler(sys.stdout)])
    logger.info("Java Contrib Watcher")
    logger.info("Inventory directory: %s", args.inventory_dir)

    try:
        client = JavaContribClient(github_token=os.environ.get("GITHUB_TOKEN"))
        inventory_manager = InventoryManager(inventory_dir=args.inventory_dir)
        summary = ComponentSync(client, inventory_manager).sync()
        if summary["new_release"]:
            logger.info("Processed new release: v%s", summary["new_release"])
        elif summary["skipped_no_metadata"]:
            logger.info("No metadata was available for v%s", summary["skipped_no_metadata"])
        else:
            logger.info("No new release to process")
    except Exception as e:
        logger.exception("Failed to sync Java Contrib metadata: %s", e)
        sys.exit(1)


if __name__ == "__main__":
    main()
