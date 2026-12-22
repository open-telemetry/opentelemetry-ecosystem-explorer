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
"""Tests for lambda_layer module."""

from unittest.mock import MagicMock

import pytest
from collector_watcher.inventory_manager import InventoryManager
from collector_watcher.lambda_layer import LambdaLayerSync, parse_default_components, parse_upstream_versions
from semantic_version import Version
from watcher_common.repository_manager import run_git

DEFAULT_GO = """package lambdacomponents

import (
	"github.com/open-telemetry/opentelemetry-collector-contrib/processor/filterprocessor"
	"go.opentelemetry.io/collector/otelcol"
	otlp "go.opentelemetry.io/collector/receiver/otlpreceiver"
	"go.opentelemetry.io/collector/service/telemetry/otelconftelemetry"

	"github.com/open-telemetry/opentelemetry-lambda/collector/receiver/telemetryapireceiver"
)

func Components(extensionID string) (otelcol.Factories, error) {
	receivers, err := otelcol.MakeFactoryMap(
		otlp.NewFactory(),
		telemetryapireceiver.NewFactoryWithExtensionID(extensionID),
	)
	processors, err := otelcol.MakeFactoryMap(filterprocessor.NewFactory())
	return otelcol.Factories{Telemetry: otelconftelemetry.NewFactory()}, err
}
"""

GO_MOD = """module github.com/open-telemetry/opentelemetry-lambda/collector/lambdacomponents

require (
	github.com/open-telemetry/opentelemetry-collector-contrib/connector/spanmetricsconnector v0.167.0
	github.com/open-telemetry/opentelemetry-collector-contrib/processor/filterprocessor v0.167.0
	github.com/open-telemetry/opentelemetry-collector-contrib/processor/transformprocessor v1.6.0
	go.opentelemetry.io/collector/otelcol v0.167.1
	go.opentelemetry.io/collector/receiver/otlpreceiver v1.73.0
)

require github.com/open-telemetry/opentelemetry-collector-contrib/pkg/pdatautil v0.161.0 // indirect
"""


def test_parse_default_components():
    assert parse_default_components(DEFAULT_GO) == [
        {"type": "processor", "source": "contrib", "name": "filterprocessor"},
        {"type": "receiver", "source": "core", "name": "otlpreceiver"},
        {"type": "receiver", "source": "lambda", "name": "telemetryapireceiver"},
    ]


def test_parse_default_components_rejects_unknown_factories():
    with pytest.raises(ValueError, match="Unrecognized component factory"):
        parse_default_components('import (\n\t"example.com/receiver/foo"\n)\nfoo.NewFactory()\n')


def test_parse_upstream_versions_ignores_indirect_and_stable_modules():
    assert parse_upstream_versions(GO_MOD) == {"core": "0.167.1", "contrib": "0.167.0"}


def _git(repo, *args):
    run_git("-c", "user.name=t", "-c", "user.email=t@t", *args, cwd=repo)


@pytest.fixture
def layer(tmp_path, monkeypatch):
    """A Lambda repo whose 0.25.0 layer predates metadata.yaml, which exists only on main."""
    # A developer's global config may enable commit signing, which fails or prompts here.
    monkeypatch.setenv("GIT_CONFIG_GLOBAL", "/dev/null")
    monkeypatch.setenv("GIT_CONFIG_SYSTEM", "/dev/null")
    repo = tmp_path / "repo"
    receiver = repo / "collector/receiver/telemetryapireceiver"
    receiver.mkdir(parents=True)
    (receiver / "README.md").write_text("# Telemetry API")
    (repo / "collector/lambdacomponents").mkdir()
    (repo / "collector/lambdacomponents/default.go").write_text(DEFAULT_GO)
    (repo / "collector/lambdacomponents/go.mod").write_text(GO_MOD)
    _git(repo, "init", "-b", "main")
    _git(repo, "add", ".")
    _git(repo, "commit", "-m", "old")
    _git(repo, "tag", "layer-collector/0.25.0")
    (receiver / "metadata.yaml").write_text("type: telemetryapi\nstatus:\n  class: receiver\n")
    _git(repo, "add", ".")
    _git(repo, "commit", "-m", "metadata")

    inventory = InventoryManager(str(tmp_path / "inventory"))
    collector_sync = MagicMock()
    collector_sync.resolve_schema_hash.return_value = "abc123"
    return repo, inventory, LambdaLayerSync(str(repo), inventory, collector_sync), collector_sync


def test_sync_skips_layers_released_before_metadata(layer):
    _, inventory, sync, _ = layer
    assert sync.sync() == []
    assert inventory.list_versions("lambda") == []


def test_snapshot_is_replaced_by_the_release(layer):
    repo, inventory, sync, collector_sync = layer
    snapshot = Version("0.26.0-SNAPSHOT")
    assert sync.snapshot("main") == snapshot
    assert inventory.list_versions("lambda") == [snapshot]

    _git(repo, "tag", "layer-collector/0.26.0", "main")
    release = Version("0.26.0")
    assert sync.sync() == [release]
    assert inventory.list_versions("lambda") == [release]
    assert sync.sync() == []

    manifest = inventory.load_layer_manifest(release)
    assert manifest["source_ref"] == "layer-collector/0.26.0"
    assert manifest["upstream"] == {"core": "0.167.1", "contrib": "0.167.0"}
    receivers = inventory.load_versioned_inventory("lambda", release)["components"]["receiver"]
    assert [r["name"] for r in receivers] == ["telemetryapireceiver"]
    assert "telemetryapireceiver" in inventory.load_component_readme_map("lambda", release)
    # The schema belongs to the pinned Collector release, not the layer's own version.
    collector_sync.resolve_schema_hash.assert_called_with(Version("0.167.1"))
