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
"""Main entry point for collector watcher."""

import argparse
import logging
import sys

from semantic_version import Version

from collector_watcher.collector_sync import CollectorSync
from collector_watcher.distribution_manifest import DistributionManifestSync
from collector_watcher.inventory_manager import InventoryManager
from collector_watcher.lambda_layer import LambdaLayerSync
from collector_watcher.repository_manager import RepositoryManager
from collector_watcher.type_defs import MANIFEST_DISTRIBUTIONS

logger = logging.getLogger(__name__)


def configure_logging():
    logging.basicConfig(
        level=logging.INFO,
        format="%(message)s",
        handlers=[logging.StreamHandler(sys.stdout)],
    )


def main():
    """Synchronize collector component metadata to the registry."""
    configure_logging()

    parser = argparse.ArgumentParser(
        description="Synchronize collector component metadata to the registry",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    parser.add_argument(
        "--inventory-dir",
        default="ecosystem-registry/collector",
        help="Directory path for the inventory",
    )
    parser.add_argument(
        "--backfill",
        action="store_true",
        help="Backfill mode: regenerate existing versions instead of normal sync",
    )
    parser.add_argument(
        "--versions",
        type=str,
        help="Comma-separated list of versions to backfill (e.g., '0.144.0,0.145.0'). "
        "If not specified, all existing versions will be backfilled.",
    )
    parser.add_argument(
        "--distribution",
        type=str,
        choices=["core", "contrib", *MANIFEST_DISTRIBUTIONS],
        help="Specific distribution to backfill (core, contrib, or a releases-repo distribution). "
        "If not specified, all distributions will be processed.",
    )
    parser.add_argument(
        "--prune-unlisted",
        action="store_true",
        help="Delete existing release versions NOT listed in --versions before backfilling. "
        "Requires --backfill and --versions.",
    )
    parser.add_argument(
        "--lambda-snapshot",
        metavar="REF",
        help="Only record an unreleased Lambda layer from this opentelemetry-lambda ref (e.g. main), "
        "as the next version's SNAPSHOT. A later layer release replaces it.",
    )
    args = parser.parse_args()

    if args.prune_unlisted and not (args.backfill and args.versions):
        logger.error("--prune-unlisted requires both --backfill and --versions")
        sys.exit(1)

    logger.info("Collector Watcher")
    logger.info("Inventory directory: %s", args.inventory_dir)

    if args.backfill:
        logger.info("Mode: BACKFILL")
        if args.distribution:
            logger.info("Distribution: %s", args.distribution)
        if args.versions:
            logger.info("Versions: %s", args.versions)
        else:
            logger.info("Versions: auto-detect all existing versions")
        if args.prune_unlisted:
            logger.info("Prune unlisted: delete release versions not in --versions")
    else:
        logger.info("Mode: SYNC")

    logger.info("")

    try:
        # Setup repositories
        logger.info("Setting up repositories...")
        manager = RepositoryManager()
        paths = manager.setup_all_repositories()
        releases_path = manager.setup_repository("releases")
        lambda_path = manager.setup_repository("lambda")
        logger.info("Repositories ready.")
        logger.info("")

        # Build distribution config
        dist_config = {
            "core": str(paths["core"]),
            "contrib": str(paths["contrib"]),
        }

        # Create inventory manager and collector sync
        inventory_manager = InventoryManager(args.inventory_dir)
        collector_sync = CollectorSync(
            repos=dist_config,
            inventory_manager=inventory_manager,
        )

        lambda_sync = LambdaLayerSync(str(lambda_path), inventory_manager, collector_sync)
        if args.lambda_snapshot:
            lambda_sync.snapshot(args.lambda_snapshot)
            return

        manifest_sync = DistributionManifestSync(str(releases_path), inventory_manager)
        # core and contrib are both scanned and manifest-backed; the rest are manifest-only.
        manifest_dists = [args.distribution] if args.distribution else None
        scan_requested = not args.distribution or args.distribution in dist_config

        if args.backfill:
            versions_by_dist = None

            if args.versions:
                version_list = []
                for v_str in args.versions.split(","):
                    v_str = v_str.strip()
                    try:
                        version = Version(v_str)
                        version_list.append(version)
                    except ValueError:
                        logger.error("Invalid version format: %s", v_str)
                        sys.exit(1)

                if args.distribution:
                    versions_by_dist = {args.distribution: version_list}
                else:
                    versions_by_dist = {dist: version_list for dist in dist_config.keys()}
            elif args.distribution:
                versions_by_dist = {args.distribution: None}

            if scan_requested:
                collector_sync.backfill(versions_by_dist, prune_unlisted=args.prune_unlisted)
            manifest_versions = version_list if args.versions else None
            if args.prune_unlisted:
                # core and contrib were pruned by collector_sync.backfill above; the rest have
                # no source scan, so prune them here, before their manifests are re-synced.
                for dist in manifest_dists or MANIFEST_DISTRIBUTIONS:
                    if dist in dist_config:
                        continue
                    removed = inventory_manager.prune_release_versions_not_in(dist, version_list)
                    if removed:
                        logger.info("Pruned %d unlisted release version(s) from %s", removed, dist)
            manifest_sync.sync(manifest_dists, manifest_versions, overwrite=True)
        else:
            collector_sync.sync()
            # After the scan, so releases just recorded for core/contrib are picked up too.
            manifest_sync.sync()
            lambda_sync.sync()

    except Exception as e:
        logger.error("Error: %s", e, exc_info=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
