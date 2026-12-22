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
"""Orchestrates the collector database build pipeline."""

import logging
from pathlib import Path
from typing import Optional

from collector_watcher.inventory_manager import InventoryManager
from collector_watcher.type_defs import LAMBDA_DISTRIBUTION, MANIFEST_DISTRIBUTIONS
from semantic_version import Version

from explorer_db_builder.collector_database_writer import CollectorDatabaseWriter
from explorer_db_builder.collector_display_name_audit import (
    find_missing_display_names,
    write_missing_display_name_report,
)
from explorer_db_builder.collector_transformer import (
    COMPONENT_TYPES,
    apply_manifest_distributions,
    make_index_component,
    transform_collector_components,
)
from explorer_db_builder.ecosystem_stats import count_unique_collector_component_ids

logger = logging.getLogger(__name__)

DISTRIBUTIONS = ["core", "contrib"]

# Only build the database for versions >= this. Keeps the output bounded and
# avoids including older registry data collected before the metadata pipeline
# matured (raised from 0.150.0 to 0.154.0 to start the catalog from where
# metadata quality has been consistently reliable).
MINIMUM_VERSION = Version("0.154.0")


def _registry_version(value: str, field: str, component_id: str) -> Version:
    """Parse a registry version, whose canonical form includes a leading ``v``."""
    try:
        return Version(value.removeprefix("v"))
    except (AttributeError, ValueError) as e:
        raise ValueError(f"Invalid {field} for deprecated component {component_id}: {value!r}") from e


def _build_deprecations_index(
    deprecations: dict[str, dict[str, list[dict]]],
    component_maps_by_version: dict[Version, dict[str, str]],
    components_by_version: dict[Version, dict[str, dict]],
) -> list[dict]:
    """Build slim deprecated entries pointing at existing component records.

    Deprecations can only resolve to releases included in the bounded Collector
    database. Older records are skipped; a record that claims to reference an
    included release but cannot be resolved indicates inconsistent registry data
    and fails the build.
    """
    entries: list[dict] = []

    for distribution in DISTRIBUTIONS:
        by_type = deprecations.get(distribution, {})
        for component_type in COMPONENT_TYPES:
            for deprecated in by_type.get(component_type, []):
                name = deprecated.get("name")
                if not name:
                    raise ValueError(f"Deprecated {distribution}/{component_type} component is missing a name")
                component_id = f"{distribution}-{name}"

                last_version = _registry_version(deprecated.get("last_version"), "last_version", component_id)
                removed_version = _registry_version(
                    deprecated.get("deprecated_in_version"), "deprecated_in_version", component_id
                )

                if last_version < MINIMUM_VERSION:
                    logger.info(
                        "Skipping deprecated component %s: last version %s is below database minimum %s",
                        component_id,
                        last_version,
                        MINIMUM_VERSION,
                    )
                    continue

                component_hash = component_maps_by_version.get(last_version, {}).get(component_id)
                component = components_by_version.get(last_version, {}).get(component_id)
                if not component_hash or not component:
                    raise ValueError(
                        f"Deprecated component {component_id} not found in its last version {last_version}"
                    )
                if component.get("type") != component_type:
                    raise ValueError(
                        f"Deprecated component {component_id} is listed as {component_type}, "
                        f"but version {last_version} records it as {component.get('type')}"
                    )

                entry = make_index_component(component)
                entry.update(
                    {
                        "component_hash": component_hash,
                        "last_version": str(last_version),
                        "deprecated_in_version": str(removed_version),
                    }
                )
                entries.append(entry)

    return sorted(entries, key=lambda entry: entry["id"])


def _get_merged_release_versions(inventory_manager: InventoryManager) -> list[Version]:
    """Collect the union of release versions from all distributions, sorted latest-first.

    Only versions >= MINIMUM_VERSION are included.

    Args:
        inventory_manager: Collector inventory manager.

    Returns:
        Deduplicated, sorted (newest-first) list of release versions >= MINIMUM_VERSION.

    Raises:
        ValueError: If no qualifying release versions exist across any distribution.
    """
    version_set: set[Version] = set()
    for distribution in DISTRIBUTIONS:
        versions = inventory_manager.list_release_versions(distribution)
        version_set.update(v for v in versions if v >= MINIMUM_VERSION)

    if not version_set:
        raise ValueError(f"No release versions >= {MINIMUM_VERSION} found in collector inventory")

    return sorted(version_set, reverse=True)


def _load_manifests(inventory_manager: InventoryManager, versions: list[Version]) -> dict[Version, dict[str, list]]:
    """Load every distribution manifest recorded for ``versions``.

    A distribution missing from a version's entry has no manifest record there; a present
    but empty list is an authoritative manifest that ships none of the core/contrib components.
    """
    manifests: dict[Version, dict[str, list]] = {}
    for version in versions:
        found: dict[str, list] = {}
        for distribution in MANIFEST_DISTRIBUTIONS:
            entries = inventory_manager.load_distribution_manifest(distribution, version)
            if entries is not None:
                found[distribution] = entries
        manifests[version] = found
    return manifests


def _validate_manifest_coverage(
    manifests: dict[Version, dict[str, list]], source_versions: dict[str, set[Version]]
) -> None:
    """Fail when manifest coverage has gaps that would silently erase distribution membership.

    Two kinds of version legitimately have no manifests; the build carries the latest earlier
    manifests forward onto them (see ``_carry_forward_manifests``) rather than erasing membership:

    - Versions newer than every recorded manifest: source releases run ahead of the releases
      repository. The active catalog uses each distribution's latest manifest meanwhile.
    - Versions present in only some of the scanned repositories: the releases repository tags
      paired releases only, so a patch release of one repository never gets manifests.

    Anywhere else a gap is an error: a lockstep version with no manifests, or a distribution
    that published a manifest in an earlier version but lacks one here.

    Raises:
        ValueError: If no manifests are recorded, or coverage has an unexpected gap.
    """
    covered = [v for v, found in manifests.items() if found]
    if not covered:
        raise ValueError("No distribution manifests recorded for any collector release version")
    latest_covered = max(covered)

    introduced: set[str] = set()
    for version in sorted(manifests):
        found = manifests[version]
        if not found:
            is_lockstep = all(version in source_versions[d] for d in DISTRIBUTIONS)
            if version < latest_covered and is_lockstep:
                raise ValueError(f"No distribution manifests recorded for collector version {version}")
            logger.warning("No distribution manifests for version %s; carrying forward earlier manifests", version)
            continue
        missing = introduced - found.keys()
        if missing:
            raise ValueError(f"Collector version {version} is missing manifests for: {', '.join(sorted(missing))}")
        introduced.update(found)


def _resolve_source_versions(
    version: Version, source_versions: dict[str, set[Version]], published: bool
) -> dict[str, Version]:
    """Pick the source inventory each scanned repository contributes to ``version``.

    A repository may not have tagged a release the releases repository published (contrib
    shipped 0.164.1 for the 0.164.0 release), so a published release falls back to that
    repository's earliest patch of the same minor. Otherwise the exact version is used.
    """
    resolved: dict[str, Version] = {}
    for distribution in DISTRIBUTIONS:
        available = source_versions[distribution]
        resolved[distribution] = version
        if published and version not in available:
            patches = [v for v in available if (v.major, v.minor) == (version.major, version.minor) and v > version]
            if patches:
                resolved[distribution] = min(patches)
    return resolved


def _carry_forward_manifests(
    manifests: dict[Version, dict[str, list]],
) -> dict[Version, dict[str, list]]:
    """Give versions without manifests the latest manifests published before them.

    Details load the latest source record, so a source release ahead of (or without) its own
    manifests must still carry the membership the active catalog shows. Versions that have
    manifests keep exactly their own, preserving history.
    """
    effective: dict[Version, dict[str, list]] = {}
    latest: dict[str, list] = {}
    for version in sorted(manifests):
        if manifests[version]:
            latest.update(manifests[version])
            effective[version] = manifests[version]
        else:
            effective[version] = dict(latest)
    return effective


def _load_lambda_layers(inventory_manager: InventoryManager) -> dict[Version, list[dict]]:
    """Group Lambda layer records by the Collector release they pin, newest layer first.

    Layers have their own version, while the database is keyed by Collector release, so a layer is
    published under the release it was built from. Most Collector releases have no layer, and one
    can have several.
    """
    layers: dict[Version, list[dict]] = {}
    for layer_version in inventory_manager.list_inventory_versions(LAMBDA_DISTRIBUTION):
        layer = inventory_manager.load_layer_manifest(layer_version)
        layers.setdefault(Version(layer["upstream"]["core"]), []).append(layer)
    return layers


def _load_lambda_components(
    layer: dict, inventory_manager: InventoryManager, db_writer: CollectorDatabaseWriter
) -> list[dict]:
    """Transform a layer's Lambda-only components, publishing their READMEs."""
    layer_version = Version(layer["version"])
    readmes: dict[str, str] = {}
    for name, markdown_hash in inventory_manager.load_component_readme_map(LAMBDA_DISTRIBUTION, layer_version).items():
        content = inventory_manager.load_component_readme_content(LAMBDA_DISTRIBUTION, name, markdown_hash)
        if content is not None and db_writer.write_markdown(name, markdown_hash, content):
            readmes[name] = markdown_hash

    inventory = inventory_manager.load_versioned_inventory(LAMBDA_DISTRIBUTION, layer_version)
    components = transform_collector_components(inventory, LAMBDA_DISTRIBUTION, readmes)
    for component in components:
        # Layer tags and paths do not follow the v{version}/{type}/{name} layout of core/contrib.
        component["source_url"] = (
            f"https://github.com/open-telemetry/{layer['repository']}/tree/{layer['source_ref']}"
            f"/collector/{component['type']}/{component['name']}"
        )
    return components


def _verify_manifest_members(version: Version, components: list[dict], manifests: dict[str, list]) -> None:
    """Reject manifests naming core/contrib components that have no source record.

    Raises:
        ValueError: If any manifest member does not resolve, which would silently shrink a
            distribution before publishing.
    """
    known = {(c["distribution"], c["type"], c["name"]) for c in components}
    unresolved = sorted(
        f"{distribution}: {entry['source']}/{entry['type']}/{entry['name']}"
        for distribution, entries in manifests.items()
        for entry in entries
        if (entry["source"], entry["type"], entry["name"]) not in known
    )
    if unresolved:
        shown = ", ".join(unresolved[:10]) + (f" (+{len(unresolved) - 10} more)" if len(unresolved) > 10 else "")
        raise ValueError(f"Collector version {version} has manifest members with no source component: {shown}")


def _process_version(
    version: Version,
    inventory_manager: InventoryManager,
    db_writer: CollectorDatabaseWriter,
    manifests: dict[str, list] | None = None,
    source_versions: dict[str, Version] | None = None,
    published_manifests: dict[str, list] | None = None,
    lambda_layer: dict | None = None,
) -> tuple[dict[str, str], list[dict], str, list[str]]:
    """Load, transform, and write all components for a single version.

    Loads data from every distribution and merges into one flat component list.

    Also loads each distribution's component README map (if any), publishes
    the underlying markdown content, and stamps a markdown_hash onto matching
    components. Only components whose README was actually loaded and
    published successfully get a markdown_hash - a failure loading or
    publishing one component's README is logged and only excludes that
    component, not the rest of the distribution.

    Args:
        version: The version to process.
        inventory_manager: Source of raw registry data.
        db_writer: Destination writer.
        manifests: ``{distribution: entries}`` applied as the components' distribution
            membership. None or empty leaves upstream tags untouched.
        source_versions: Source inventory version to read per scanned repository; defaults to
            ``version`` for each.
        published_manifests: The manifests the releases repository recorded for this very
            version, if any. Every core/contrib member they name must resolve to a component.
        lambda_layer: The newest Lambda layer built from this version, if any.

    Returns:
        Tuple of (component_map, components, bundle_hash, distributions_present) where
        component_map is {component_id: hash}, components is the flat list of full canonical dicts
        used to assemble the active catalog index across distribution latest releases, bundle_hash identifies the
        consolidated per-version bundle, and distributions_present lists distributions
        that have a source inventory with components in this version (manifest-only distributions
        are not listed; they reuse these components).
        component_map/components are empty and bundle_hash is "" if no components were found.
    """
    logger.info("Processing collector version: %s", version)
    all_components = []
    distributions_present: list[str] = []

    for distribution in DISTRIBUTIONS:
        source_version = (source_versions or {}).get(distribution, version)
        if source_version != version:
            logger.info("  %s: using source release %s", distribution, source_version)
        inventory = inventory_manager.load_versioned_inventory(distribution, source_version)

        published_readmes: dict[str, str] = {}
        try:
            readme_map = inventory_manager.load_component_readme_map(distribution, source_version)
            for component_name, markdown_hash in readme_map.items():
                try:
                    content = inventory_manager.load_component_readme_content(
                        distribution, component_name, markdown_hash
                    )
                    if content is not None and db_writer.write_markdown(component_name, markdown_hash, content):
                        published_readmes[component_name] = markdown_hash
                except OSError as e:
                    # A single unreadable blob must not suppress other components' READMEs.
                    logger.warning(
                        "  Failed to load/publish README for component '%s' in %s %s: %s",
                        component_name,
                        distribution,
                        version,
                        e,
                    )
        except OSError as e:
            # Covers a failure in load_component_readme_map itself (e.g. the
            # README index becoming unreadable).
            logger.warning("  Failed to load component READMEs for %s %s: %s", distribution, version, e)

        components = transform_collector_components(inventory, distribution, published_readmes)
        if components:
            distributions_present.append(distribution)
        logger.info("  %s: %d components", distribution, len(components))
        all_components.extend(components)

    if lambda_layer:
        all_components.extend(_load_lambda_components(lambda_layer, inventory_manager, db_writer))
        layer_manifest = {LAMBDA_DISTRIBUTION: lambda_layer["components"]}
        _verify_manifest_members(version, all_components, layer_manifest)
        manifests = {**(manifests or {}), **layer_manifest}
        distributions_present.append(LAMBDA_DISTRIBUTION)
        logger.info("  lambda: layer %s", lambda_layer["version"])

    if published_manifests:
        _verify_manifest_members(version, all_components, published_manifests)
    if manifests:
        apply_manifest_distributions(all_components, manifests)
        logger.info("  Manifest distributions: %s", ", ".join(sorted(manifests)))

    logger.info("  Total: %d components", len(all_components))

    if not all_components:
        logger.warning("No components found for version %s, skipping", version)
        return {}, [], "", []

    component_map = db_writer.write_components(all_components)
    db_writer.write_version_index(version, component_map)

    # Consolidated per-version bundle the list view loads in a single request.
    # Slim (make_index_component) shape; full detail stays in components/.
    bundle_items = [make_index_component(c) for c in all_components]
    bundle_hash = db_writer.write_version_bundle(version, bundle_items)
    return component_map, all_components, bundle_hash, distributions_present


def run_collector_builder(
    inventory_manager: Optional[InventoryManager] = None,
    db_writer: Optional[CollectorDatabaseWriter] = None,
    clean: bool = False,
    audit_report_path: Optional[str] = None,
) -> int:
    """Run the collector database builder pipeline.

    Args:
        inventory_manager: Optional override for testing.
        db_writer: Optional override for testing.
        clean: If True, wipe the output directory before building.
        audit_report_path: If set, write a JSON report of active catalog components
            missing a display_name to this path (a build artifact, not part of the
            database, so it must live outside the database directory).

    Returns:
        Exit code: 0 for success, 1 for failure.
    """
    try:
        inventory_manager = inventory_manager or InventoryManager()
        db_writer = db_writer or CollectorDatabaseWriter()

        if clean:
            db_writer.clean()

        versions = _get_merged_release_versions(inventory_manager)

        manifests_by_version = _load_manifests(inventory_manager, versions)
        source_versions = {d: set(inventory_manager.list_release_versions(d)) for d in DISTRIBUTIONS}
        _validate_manifest_coverage(manifests_by_version, source_versions)
        effective_manifests = _carry_forward_manifests(manifests_by_version)
        lambda_layers = _load_lambda_layers(inventory_manager)
        logger.info("Processing %d collector release version(s)", len(versions))

        processed_versions: list[Version] = []
        components_by_version: list[list[dict]] = []
        components_by_version_id: dict[Version, dict[str, dict]] = {}
        component_maps_by_version: dict[Version, dict[str, str]] = {}
        bundle_hashes: dict[Version, str] = {}
        version_distributions: dict[Version, list[str]] = {}
        latest_components_by_dist: dict[str, list[dict]] = {}
        distribution_latest: dict[str, str] = {}
        latest_manifests: dict[str, list] = {}
        version_layers: dict[Version, dict[str, list[str]]] = {}

        for version in versions:
            manifests = manifests_by_version[version]
            layers = lambda_layers.get(version, [])
            component_map, components, bundle_hash, dists = _process_version(
                version,
                inventory_manager,
                db_writer,
                effective_manifests[version],
                _resolve_source_versions(version, source_versions, published=bool(manifests)),
                manifests,
                layers[0] if layers else None,
            )
            if not component_map:
                continue

            processed_versions.append(version)
            bundle_hashes[version] = bundle_hash
            version_distributions[version] = dists + [
                d for d in MANIFEST_DISTRIBUTIONS if d in manifests and d not in DISTRIBUTIONS
            ]
            # Source inventories and published distributions advance independently: a source
            # release can lack manifests, and a manifest-backed distribution reuses source records.
            for d in dists:
                if d not in distribution_latest:
                    distribution_latest[d] = str(version)
                    latest_components_by_dist[d] = [c for c in components if c.get("distribution") == d]
            if layers:
                version_layers[version] = {LAMBDA_DISTRIBUTION: [layer["version"] for layer in layers]}
                latest_manifests.setdefault(LAMBDA_DISTRIBUTION, layers[0]["components"])
            for d in manifests:
                if d not in latest_manifests:
                    latest_manifests[d] = manifests[d]
                    if d not in DISTRIBUTIONS:
                        distribution_latest[d] = str(version)

            components_by_version.append(components)
            components_by_version_id[version] = {component["id"]: component for component in components}
            component_maps_by_version[version] = component_map

        if not processed_versions:
            raise ValueError("No collector versions were successfully processed")

        # Combine each source repository's latest populated catalog into the active catalog, then
        # apply every distribution's latest manifest regardless of how far source releases are ahead.
        # Shallow copies keep the version records (and their content hashes) untouched.
        active_catalog_components: list[dict] = []
        for d in [*DISTRIBUTIONS, LAMBDA_DISTRIBUTION]:
            active_catalog_components.extend(dict(c) for c in latest_components_by_dist.get(d, []))
        apply_manifest_distributions(active_catalog_components, latest_manifests)
        active_catalog_components.sort(key=lambda c: c["id"])

        db_writer.write_version_list(
            processed_versions, bundle_hashes, version_distributions, distribution_latest, version_layers
        )
        db_writer.write_index(active_catalog_components)
        deprecated_components = _build_deprecations_index(
            inventory_manager.load_deprecations(), component_maps_by_version, components_by_version_id
        )
        db_writer.write_deprecations_index(deprecated_components)

        # Incremental runs never overwrite the store, so files whose hash changed are left
        # orphaned. Sweep them now that every version index (the reachability source) is on
        # disk. Skipped after --clean, which already wiped everything.
        if not clean:
            db_writer.remove_orphans()

        db_writer.write_ecosystem_stats(
            {
                "version_count": len(processed_versions),
                "component_count": count_unique_collector_component_ids(components_by_version),
            }
        )

        if audit_report_path:
            # Enforce the "outside the database directory" invariant: a report written
            # inside it would be committed and change the content id. Fail fast if so.
            report_path = Path(audit_report_path).resolve()
            db_dir = db_writer.database_dir.resolve()
            if report_path == db_dir or db_dir in report_path.parents:
                raise ValueError(f"audit report path {report_path} must be outside the database directory {db_dir}")

            # Active catalog: components across each distribution's latest release.
            missing = find_missing_display_names(active_catalog_components)
            # Only the scanned repositories: manifest distributions reuse their components.
            repo_latest = {d: v for d, v in distribution_latest.items() if d in DISTRIBUTIONS}
            audit_version = (
                f"v{processed_versions[0]}"
                if len(set(repo_latest.values())) <= 1
                else ", ".join(f"{d}: v{v}" for d, v in sorted(repo_latest.items()))
            )
            write_missing_display_name_report(audit_report_path, audit_version, missing)
            logger.info(
                "Collector components missing display_name (active catalog %s): %d",
                audit_version,
                len(missing),
            )

        stats = db_writer.get_stats()
        total_mb = stats["total_bytes"] / (1024 * 1024)

        logger.info("")
        logger.info("Collector Database Statistics:")
        logger.info("  Files written: %d", stats["files_written"])
        logger.info("  Total size: %d bytes (%.2f MB)", stats["total_bytes"], total_mb)
        logger.info("")
        logger.info("✓ Collector database build completed successfully")
        return 0

    except ValueError as e:
        logger.error("❌ Validation error: %s", e)
        return 1
    except KeyError as e:
        logger.error("❌ Data structure error: %s", e)
        return 1
    except OSError as e:
        logger.error("❌ File system error: %s", e)
        return 1
    except Exception as e:
        logger.error("❌ Unexpected error: %s", e, exc_info=True)
        return 1
