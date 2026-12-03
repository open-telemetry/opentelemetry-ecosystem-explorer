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
"""Transforms raw collector registry data into the canonical output component shape."""

import logging
import re
from typing import Any
from urllib.parse import quote

from collector_watcher.type_defs import MANIFEST_DISTRIBUTIONS

logger = logging.getLogger(__name__)

COMPONENT_TYPES = ["connector", "exporter", "extension", "processor", "receiver"]

_STABILITY_RANK = {"stable": 3, "beta": 2, "alpha": 1, "development": 0}

_SIGNAL_ORDER = ["traces", "metrics", "logs", "profiles"]


def _derive_stability(stability: dict[str, list[str]] | None) -> str | None:
    """Return the highest-ranked stability level present across all signals.

    Args:
        stability: Dict mapping stability level to list of signals, e.g.
                   {"beta": ["metrics", "traces"], "alpha": ["profiles"]}

    Returns:
        Highest stability level string, or None if empty.
    """
    if not stability:
        return None
    best = max(stability.keys(), key=lambda lvl: _STABILITY_RANK.get(lvl, -1))
    return best


def _derive_signals(stability: dict[str, list[str]] | None) -> list[str]:
    """Return the deduplicated set of signals supported across all stability levels.

    Args:
        stability: Dict mapping stability level to list of signals, e.g.
                   {"beta": ["metrics", "traces"], "alpha": ["profiles"]}

    Returns:
        Signal names in a stable order: known signals first (traces, metrics, logs,
        profiles), then any unrecognized signal names sorted alphabetically. Empty
        list if no signals are present.
    """
    if not stability:
        return []
    signals = {signal for signal_list in stability.values() for signal in signal_list}
    known = [s for s in _SIGNAL_ORDER if s in signals]
    unknown = sorted(signals - set(_SIGNAL_ORDER))
    return known + unknown


def _make_component_id(distribution: str, name: str) -> str:
    return f"{distribution}-{name}"


def transform_collector_components(
    inventory: dict[str, Any],
    distribution: str,
    readme_map: dict[str, str] | None = None,
) -> list[dict[str, Any]]:
    """Transform a loaded inventory dict into a flat list of canonical component dicts.

    Args:
        inventory: Result of InventoryManager.load_versioned_inventory(distribution, version).
                   Shape: {distribution, version, repository, components: {type: [raw_component]}}
        distribution: Distribution name ("core" or "contrib").
        readme_map: Optional {component_name: markdown_hash} for this distribution/version,
                    from InventoryManager.load_component_readme_map(). Components whose name
                    is present get a "markdown_hash" field; others are left without one.

    Returns:
        List of canonical component dicts, one per component across all types.
    """
    components_by_type: dict[str, list[dict[str, Any]]] = inventory.get("components", {})
    repository: str = inventory.get("repository", "")
    readme_map = readme_map or {}
    results: list[dict[str, Any]] = []

    for component_type in COMPONENT_TYPES:
        raw_components = components_by_type.get(component_type, [])
        for raw in raw_components:
            if not isinstance(raw, dict):
                logger.warning("Skipping non-dict component in %s/%s", distribution, component_type)
                continue

            name = raw.get("name")
            if not name:
                logger.warning("Skipping component without name in %s/%s", distribution, component_type)
                continue

            metadata: dict[str, Any] = raw.get("metadata") or {}
            status: dict[str, Any] = metadata.get("status") or {}

            component: dict[str, Any] = {
                "id": _make_component_id(distribution, name),
                "ecosystem": "collector",
                "distribution": distribution,
                "type": component_type,
                "name": name,
                "display_name": metadata.get("display_name"),
                "description": metadata.get("description"),
                "repository": repository,
                "status": status,
            }

            if raw.get("subtype"):
                component["source_path"] = f"{component_type}/{raw['subtype']}/{name}"

            attributes = metadata.get("attributes")
            if attributes:
                component["attributes"] = attributes

            metrics = metadata.get("metrics")
            if metrics:
                component["metrics"] = metrics

            feature_gates = metadata.get("feature_gates")
            if feature_gates:
                component["feature_gates"] = feature_gates
            telemetry = metadata.get("telemetry")
            telemetry_metrics = telemetry.get("metrics") if isinstance(telemetry, dict) else None
            if telemetry_metrics:
                component["telemetry"] = telemetry

            if name in readme_map:
                component["markdown_hash"] = readme_map[name]

            results.append(component)

    return results


def module_source_url(module: str, version: str) -> str:
    """Link to the pinned source using Go's nested-module tag conventions.

    Vanity paths and major-version suffixes cannot be mapped to a repository directory
    without resolving upstream metadata. pkg.go.dev provides a versioned source-file index
    for those instead of inventing a GitHub owner, path or tag.
    """
    parts = module.split("/")
    if len(parts) >= 3 and parts[0] == "github.com" and not re.fullmatch(r"v[2-9]\d*", parts[-1]):
        repo = "/".join(parts[:3])
        subdir = "/".join(parts[3:])
        pseudo = re.search(r"-\d{14}-([0-9a-f]{12,})(?:\+incompatible)?$", version)
        tag_version = version.removesuffix("+incompatible")
        ref = pseudo.group(1) if pseudo else "/".join(part for part in (subdir, tag_version) if part)
        return f"https://{repo}/tree/{quote(ref, safe='/')}{'/' + subdir if subdir else ''}"
    return f"https://pkg.go.dev/{module}@{quote(version, safe='')}#section-sourcefiles"


def external_manifest_components(manifests: dict[str, list[dict[str, str]]]) -> list[dict[str, Any]]:
    """Publish every external manifest member without requiring metadata discovery.

    A module has one stable identity across distributions and releases. Distributions may
    pin different versions in the same Collector release; preserve each pin rather than
    silently choosing one. No stability or signal support is inferred from membership.
    """
    records: dict[str, dict[str, Any]] = {}
    for distribution, entries in sorted(manifests.items()):
        for entry in entries:
            if entry["source"] != "external":
                continue
            module, version = entry["module"], entry["module_version"]
            component_id = _make_component_id("external", entry["name"])
            component = records.setdefault(
                component_id,
                {
                    "id": component_id,
                    "ecosystem": "collector",
                    "distribution": "external",
                    "type": entry["type"],
                    "name": entry["name"],
                    "display_name": module.rsplit("/", 1)[-1],
                    "module": module,
                    "module_versions": {},
                    "source_urls": {},
                    "metadata_available": False,
                    "status": {"class": entry["type"], "stability": {}, "distributions": []},
                },
            )
            pins = component["module_versions"]
            if distribution in pins and pins[distribution] != version:
                raise ValueError(f"Conflicting module versions for {module} in {distribution}")
            pins[distribution] = version
            component["source_urls"][version] = module_source_url(module, version)
            component["status"]["distributions"].append(distribution)
    return [records[key] for key in sorted(records)]


def apply_manifest_distributions(
    components: list[dict[str, Any]],
    manifests: dict[str, list[dict[str, str]]],
) -> None:
    """Set manifest-backed distribution membership on ``components``, in place.

    Upstream ``status.distributions`` only reflects what component authors remembered to tag,
    so the builder ``manifest.yaml`` in opentelemetry-collector-releases is authoritative for
    every distribution it defines (core and contrib included, which ship components from both
    repositories): any upstream tag for one of them is replaced by what the manifest lists.
    An empty manifest is authoritative too: it means the distribution ships none of these
    components. Whether a distribution has a manifest at all is the caller's concern; a
    distribution absent from ``manifests`` contributes nothing.

    Args:
        components: Canonical component dicts for one version, from
            ``transform_collector_components``.
        manifests: ``{distribution: [{type, source, name}, ...]}`` for the distributions that
            have a manifest to apply; ``source`` is the core/contrib repository.
    """
    shipped = {
        distribution: {(entry["source"], entry["type"], entry["name"]) for entry in entries}
        for distribution, entries in manifests.items()
    }
    for component in components:
        key = (component["distribution"], component["type"], component["name"])
        status = dict(component.get("status") or {})
        tags = {d for d in status.get("distributions") or [] if d not in MANIFEST_DISTRIBUTIONS}
        tags.update(distribution for distribution, members in shipped.items() if key in members)
        status["distributions"] = sorted(tags)
        component["status"] = status


def make_index_component(component: dict[str, Any]) -> dict[str, Any]:
    """Extract lightweight metadata for use in the ecosystem index.json.

    Args:
        component: Full canonical component dict.

    Returns:
        Minimal dict suitable for the index components list.
    """
    stability_raw = component.get("status", {}).get("stability")
    entry = {
        "id": component["id"],
        "name": component["name"],
        "distribution": component["distribution"],
        "type": component["type"],
        "display_name": component.get("display_name"),
        "description": component.get("description"),
        "stability": _derive_stability(stability_raw),
        "signals": _derive_signals(stability_raw),
        "has_readme": bool(component.get("markdown_hash")),
    }
    # Every distribution that ships this component. The list views filter on it, so it belongs in
    # the slim shape. An empty list is authoritative (ships nowhere); omitted only when unknown.
    distributions = component.get("status", {}).get("distributions")
    if distributions is not None:
        entry["distributions"] = sorted(distributions)
    if component.get("metadata_available") is False:
        entry["metadata_available"] = False
    return entry
