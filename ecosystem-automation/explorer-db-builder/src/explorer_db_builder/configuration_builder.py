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
"""Builds resolved configuration schema JSON from registry YAML files."""

import json
import logging
import shutil
from pathlib import Path
from typing import Any

import yaml
from watcher_common.inventory_manager import BaseInventoryManager

from explorer_db_builder.schema_resolver import SchemaResolver
from explorer_db_builder.schema_ui_mapper import map_schema_to_ui_tree

logger = logging.getLogger(__name__)

ROOT_SCHEMA_FILE = "opentelemetry_configuration.yaml"
# Upstream example the configuration builder's starter template is derived from.
STARTER_EXAMPLE_FILE = "examples/otel-getting-started.yaml"

REGISTRY_DIR = "ecosystem-registry/configuration"
OUTPUT_DIR = "ecosystem-explorer/public/data/configuration"


def _load_yaml_registry(version_dir: Path) -> dict[str, Any]:
    """Load all YAML files from a version directory into a registry dict."""
    registry = {}
    for yaml_file in sorted(version_dir.glob("*.yaml")):
        with open(yaml_file, encoding="utf-8") as f:
            registry[yaml_file.name] = yaml.safe_load(f)
    return registry


OBJECT_CONTROL_TYPES = frozenset({"group", "plugin_select", "flag", "key_value_map", "circular_ref"})
# Stands in for an unlisted plugin under a plugin_select that allows custom plugins.
_CUSTOM_PLUGIN_NODE = {"controlType": "group", "children": []}


def _child_node(node: dict[str, Any] | None, key: str) -> dict[str, Any] | None:
    if node is None:
        return None
    # Like the frontend's findNodeByPath, stop at a circular_ref: its subtree isn't expanded
    # in the UI tree, so everything beneath it is treated as the ref itself.
    if node["controlType"] == "circular_ref":
        return node
    if node["controlType"] == "group":
        return next((c for c in node["children"] if c["key"] == key), None)
    if node["controlType"] == "plugin_select":
        option = next((o for o in node["options"] if o["key"] == key), None)
        if option is None and node.get("allowCustom"):
            return _CUSTOM_PLUGIN_NODE
        return option
    return None


def _empty_objects_to_dicts(value: Any, node: dict[str, Any] | None) -> Any:
    """Turn YAML empty values at object-typed schema nodes into {}.

    Upstream examples select a plugin with a bare key (`- tracecontext:`), which YAML parses
    as None. The builder state represents a selected plugin with no options as {}. A bare
    key at a scalar node (`attribute_value_length_limit:`) stays None.
    """
    if value is None:
        return {} if node is not None and node["controlType"] in OBJECT_CONTROL_TYPES else None
    if isinstance(value, dict):
        return {k: _empty_objects_to_dicts(v, _child_node(node, k)) for k, v in value.items()}
    if isinstance(value, list):
        item_node = node.get("itemSchema") if node is not None and node["controlType"] == "list" else None
        return [_empty_objects_to_dicts(v, item_node) for v in value]
    return value


def _build_starter(version_dir: Path, ui_tree: dict[str, Any]) -> dict[str, Any] | None:
    """Build the starter template ({enabledSections, values}) from a version's upstream example.

    Returns None when the version has no usable example; the frontend treats a missing
    starter as an empty builder.
    """
    example_file = version_dir / STARTER_EXAMPLE_FILE
    if not example_file.exists():
        return None
    with open(example_file, encoding="utf-8") as f:
        example = yaml.safe_load(f)
    if not isinstance(example, dict):
        logger.warning(f"{example_file} is not a YAML mapping")
        return None
    # The frontend writes file_format itself from the selected schema version.
    example.pop("file_format", None)
    values = _empty_objects_to_dicts(example, ui_tree)
    # enabledSections only toggles top-level groups; scalar keys like log_level are just values.
    group_keys = {c["key"] for c in ui_tree["children"] if c["controlType"] == "group"}
    enabled = {k: True for k in values if k in group_keys}
    return {"enabledSections": enabled, "values": values}


def _clean_output(output_path: Path) -> None:
    """Remove the output directory and recreate it empty.

    The directory is builder-owned: everything under it goes, including files this tool
    did not write. Curated content the frontend fetches must live outside it (see the
    "Methodology" section of the explorer-db-builder README).
    """
    if output_path.exists():
        logger.info(f"Cleaning output directory: {output_path}")
        shutil.rmtree(output_path)
        logger.info("Output directory cleaned")

    output_path.mkdir(parents=True, exist_ok=True)


def run_configuration_builder(
    registry_dir: str = REGISTRY_DIR,
    output_dir: str = OUTPUT_DIR,
    clean: bool = False,
) -> int:
    """Build resolved configuration JSON from registry YAML schemas. Returns 0 on success, 1 on failure."""
    try:
        output_path = Path(output_dir)

        if clean:
            _clean_output(output_path)

        inventory = BaseInventoryManager(registry_dir)
        versions = inventory.list_release_versions()

        if not versions:
            logger.error("No release versions found in configuration registry")
            return 1

        logger.info(f"Processing {len(versions)} configuration schema versions")

        versions_dir = output_path / "versions"
        versions_dir.mkdir(parents=True, exist_ok=True)
        starters_dir = output_path / "starters"

        for version in versions:
            logger.info(f"Processing configuration schema version: {version}")
            version_dir = inventory.get_version_dir(version)
            registry = _load_yaml_registry(version_dir)
            resolver = SchemaResolver(registry)
            resolved = resolver.resolve(ROOT_SCHEMA_FILE)
            ui_tree = map_schema_to_ui_tree(resolved)

            version_file = versions_dir / f"{version}.json"
            content = json.dumps(ui_tree, indent=2, sort_keys=True)
            version_file.write_text(content, encoding="utf-8")
            logger.info(f"Wrote {version_file}")

            starter = _build_starter(version_dir, ui_tree)
            if starter is None:
                logger.warning(f"No usable {STARTER_EXAMPLE_FILE} for {version}; skipping starter template")
            else:
                starters_dir.mkdir(parents=True, exist_ok=True)
                starter_file = starters_dir / f"{version}.json"
                starter_file.write_text(json.dumps(starter, indent=2, sort_keys=True), encoding="utf-8")
                logger.info(f"Wrote {starter_file}")

        version_list = [{"version": str(v), "is_latest": v == versions[0]} for v in versions]
        index_file = output_path / "versions-index.json"
        index_content = json.dumps({"versions": version_list}, indent=2, sort_keys=True)
        index_file.write_text(index_content, encoding="utf-8")
        logger.info(f"Wrote {index_file}")

        logger.info("Configuration schema build completed successfully")
        return 0

    except Exception as e:
        logger.error(f"Configuration build failed: {e}", exc_info=True)
        return 1
