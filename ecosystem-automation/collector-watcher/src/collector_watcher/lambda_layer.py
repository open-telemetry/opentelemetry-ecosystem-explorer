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
"""Collector Lambda layer releases from opentelemetry-lambda.

The layer is a Collector distribution with its own version (``layer-collector/X.Y.Z``) that pins
an upstream Collector release. Each record names the core/contrib components the layer ships and
the upstream versions it pins, plus full metadata for the components that live only in
opentelemetry-lambda.

What a layer ships is read from ``collector/lambdacomponents/default.go``, which is what the layer
is built from. go.mod alone over-reports: it also lists components available only to custom builds.
"""

import logging
import re
from pathlib import Path
from typing import Any

from semantic_version import Version
from watcher_common.repository_manager import run_git
from watcher_common.version_detector import VersionDetector

from .collector_sync import CollectorSync
from .distribution_manifest import CORE_CONTRIB_MODULE_PREFIXES
from .inventory_manager import InventoryManager
from .metadata_parser import MetadataParser
from .readme_scanner import discover_component_readmes
from .type_defs import COMPONENT_TYPES, LAMBDA_DISTRIBUTION

logger = logging.getLogger(__name__)

LAMBDA_REPOSITORY = "opentelemetry-lambda"
LAYER_TAG_PREFIX = "layer-collector/"
# The Go module root of the layer; component directories sit below it as {type}/{name}.
COLLECTOR_DIR = "collector"
DEFAULT_COMPONENTS_PATH = f"{COLLECTOR_DIR}/lambdacomponents/default.go"
GO_MOD_PATH = f"{COLLECTOR_DIR}/lambdacomponents/go.mod"

_MODULE_PREFIXES = {
    **CORE_CONTRIB_MODULE_PREFIXES,
    "github.com/open-telemetry/opentelemetry-lambda/collector/": LAMBDA_DISTRIBUTION,
}
# Released in lockstep with the Collector's 0.x version, unlike the 1.x stable modules.
_CORE_VERSION_MODULE = "go.opentelemetry.io/collector/otelcol"
_CONTRIB_PREFIX = "github.com/open-telemetry/opentelemetry-collector-contrib/"

_IMPORT = re.compile(r'^\s*(?:import\s+)?(?:(\w+)\s+)?"([^"]+)"\s*$', re.MULTILINE)
_FACTORY = re.compile(r"\b(\w+)\.NewFactory\w*\(")
_REQUIRE = re.compile(r"^\s*(?:require\s+)?(\S+)\s+v(\S+)[ \t]*(//[ \t]*indirect)?", re.MULTILINE)


def parse_default_components(source: str) -> list[dict[str, str]]:
    """Return the ``{type, source, name}`` components registered by ``default.go``.

    Raises:
        ValueError: If a registered factory cannot be attributed to a known repository, which
            would otherwise silently drop a component from the layer.
    """
    imports = {alias or path.rsplit("/", 1)[-1]: path for alias, path in _IMPORT.findall(source)}
    components: set[tuple[str, str, str]] = set()
    for package in _FACTORY.findall(source):
        path = imports.get(package, "")
        for prefix, repository in _MODULE_PREFIXES.items():
            if path.startswith(prefix):
                parts = path[len(prefix) :].split("/")
                break
        else:
            raise ValueError(f"Unrecognized component factory in {DEFAULT_COMPONENTS_PATH}: {package} ({path!r})")
        # e.g. service/telemetry/otelconftelemetry, which is not a pipeline component
        if parts[0] in COMPONENT_TYPES:
            components.add((parts[0], repository, parts[-1]))
    if not components:
        raise ValueError(f"No component factories found in {DEFAULT_COMPONENTS_PATH}")
    return [{"type": t, "source": s, "name": n} for t, s, n in sorted(components)]


def parse_upstream_versions(go_mod: str) -> dict[str, str]:
    """Return the core and contrib releases pinned by the layer's go.mod.

    Raises:
        ValueError: If either release cannot be determined unambiguously.
    """
    direct = {module: version for module, version, indirect in _REQUIRE.findall(go_mod) if not indirect}
    core = direct.get(_CORE_VERSION_MODULE)
    contrib = {v for m, v in direct.items() if m.startswith(_CONTRIB_PREFIX) and v.startswith("0.")}
    if not core or len(contrib) != 1:
        raise ValueError(f"Cannot resolve upstream versions from {GO_MOD_PATH}: core={core}, contrib={sorted(contrib)}")
    return {"core": core, "contrib": contrib.pop()}


class LambdaLayerSync:
    """Records Collector Lambda layer releases that ship component metadata."""

    def __init__(self, lambda_repo: str, inventory_manager: InventoryManager, collector_sync: CollectorSync):
        self.repo_path = Path(lambda_repo)
        self.detector = VersionDetector(lambda_repo, tag_prefix=LAYER_TAG_PREFIX)
        self.inventory_manager = inventory_manager
        self.collector_sync = collector_sync

    def sync(self) -> list[Version]:
        """Record every untracked layer release that has metadata for its Lambda-only components.

        Releases from before opentelemetry-lambda adopted ``metadata.yaml`` are skipped.
        """
        written = []
        for version in reversed(self.detector.get_all_release_tags()):
            if self.inventory_manager.version_exists(LAMBDA_DISTRIBUTION, version):
                continue
            if self._record(version, f"refs/tags/{LAYER_TAG_PREFIX}{version}", f"{LAYER_TAG_PREFIX}{version}"):
                written.append(version)
        if written:
            for tracked in self.inventory_manager.list_versions(LAMBDA_DISTRIBUTION):
                if tracked.prerelease and tracked < max(written):
                    self.inventory_manager.delete_version(LAMBDA_DISTRIBUTION, tracked)
        return written

    def snapshot(self, ref: str) -> Version:
        """Record an unreleased layer from ``ref`` as the next minor version's SNAPSHOT.

        Raises:
            ValueError: If ``ref`` has no metadata for its Lambda-only components.
        """
        latest = self.detector.get_latest_release_tag()
        if latest is None:
            raise ValueError("No layer-collector releases found")
        version = Version(f"{latest.next_minor()}-SNAPSHOT")
        sha = run_git("rev-parse", f"{ref}^{{commit}}", cwd=self.repo_path, error=f"Unknown ref {ref}").strip()
        if not self._record(version, sha, sha):
            raise ValueError(f"{ref} has no metadata.yaml for its Lambda-only components")
        return version

    def _record(self, version: Version, ref: str, source_ref: str) -> bool:
        default_go = self.detector.read_file_at_ref(ref, DEFAULT_COMPONENTS_PATH)
        go_mod = self.detector.read_file_at_ref(ref, GO_MOD_PATH)
        if default_go is None or go_mod is None:
            logger.debug("Skipping Lambda layer %s: component list not found", version)
            return False

        members = parse_default_components(default_go)
        own = [m for m in members if m["source"] == LAMBDA_DISTRIBUTION]
        for member in own:
            path = f"{COLLECTOR_DIR}/{member['type']}/{member['name']}/metadata.yaml"
            if self.detector.read_file_at_ref(ref, path) is None:
                logger.debug("Skipping Lambda layer %s: no metadata for %s", version, member["name"])
                return False

        upstream = parse_upstream_versions(go_mod)
        run_git("checkout", "--detach", ref, cwd=self.repo_path, error=f"Failed to checkout {ref}")
        collector_dir = self.repo_path / COLLECTOR_DIR
        components: dict[str, list[dict[str, Any]]] = {t: [] for t in COMPONENT_TYPES}
        for member in own:
            metadata = MetadataParser(collector_dir / member["type"] / member["name"]).parse()
            if not metadata:
                raise ValueError(f"Invalid metadata.yaml for {member['name']} in Lambda layer {version}")
            components[member["type"]].append({"name": member["name"], "metadata": metadata})

        self.inventory_manager.save_component_readmes(
            LAMBDA_DISTRIBUTION, version, discover_component_readmes(str(collector_dir), components).items()
        )
        self.inventory_manager.save_layer_manifest(version, LAMBDA_REPOSITORY, source_ref, upstream, members)
        # Last: the component files are what version_exists() treats as a completed record.
        self.inventory_manager.save_versioned_inventory(
            LAMBDA_DISTRIBUTION,
            version,
            components,
            LAMBDA_REPOSITORY,
            self.collector_sync.resolve_schema_hash(Version(upstream["core"])),
        )
        logger.info("Saved Lambda layer %s (%d components, Collector %s)", version, len(members), upstream["core"])
        return True
