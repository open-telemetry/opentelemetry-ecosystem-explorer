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
"""Tests for collector sync."""

import logging
import shutil
import tempfile
from pathlib import Path
from subprocess import CalledProcessError
from unittest.mock import Mock, patch

import pytest
import yaml
from collector_watcher.collector_sync import CollectorSync
from collector_watcher.inventory_manager import InventoryManager
from semantic_version import Version
from watcher_common.testing import init_repo, run_git


def set_core_schema(repo_path, content, tag=None):
    """Commit ``content`` as core's metadata-schema.yaml and optionally (re)tag.

    The schema is now read from a pinned git ref (``git show {ref}:...``), not
    the working tree, so tests must commit it. When ``tag`` is given it is
    force-created at the new commit so ``git show {tag}:...`` returns ``content``;
    when omitted, only ``main`` advances (used to simulate a schema that changed
    on main after a release was tagged).
    """
    schema_path = Path(repo_path) / "cmd" / "mdatagen" / "metadata-schema.yaml"
    schema_path.parent.mkdir(parents=True, exist_ok=True)
    schema_path.write_text(content)
    run_git(repo_path, "add", "-A")
    run_git(repo_path, "commit", "-m", f"schema {tag or 'main'}")
    if tag is not None:
        run_git(repo_path, "tag", "-f", tag)


@pytest.fixture
def temp_inventory_dir():
    """Create a temporary inventory directory."""
    temp_dir = tempfile.mkdtemp()
    yield Path(temp_dir)
    shutil.rmtree(temp_dir)


@pytest.fixture
def temp_git_repos(tmp_path):
    repos = {}

    for dist in ["core", "contrib"]:
        repo_path = tmp_path / dist
        repo_path.mkdir()
        init_repo(repo_path)

        test_file = repo_path / "test.txt"
        test_file.write_text("initial content")
        run_git(repo_path, "add", "test.txt")
        run_git(repo_path, "commit", "-m", "Initial commit")

        try:
            run_git(repo_path, "checkout", "-b", "main")
        except CalledProcessError:
            run_git(repo_path, "checkout", "main")

        run_git(repo_path, "tag", "v0.110.0")

        test_file.write_text("update 1")
        run_git(repo_path, "add", "test.txt")
        run_git(repo_path, "commit", "-m", "Update 1")
        run_git(repo_path, "tag", "v0.111.0")

        test_file.write_text("update 2")
        run_git(repo_path, "add", "test.txt")
        run_git(repo_path, "commit", "-m", "Update 2")
        run_git(repo_path, "tag", "v0.112.0")

        repos[dist] = str(repo_path)

    return repos


@pytest.fixture
def sample_components():
    return {
        "connector": [],
        "exporter": [
            {"name": "loggingexporter", "has_metadata": True},
        ],
        "extension": [],
        "processor": [
            {"name": "batchprocessor", "has_metadata": True},
        ],
        "receiver": [
            {"name": "otlpreceiver", "has_metadata": True},
        ],
    }


@pytest.fixture
def collector_sync(temp_git_repos, temp_inventory_dir):
    inventory_manager = InventoryManager(str(temp_inventory_dir))
    return CollectorSync(
        repos=temp_git_repos,
        inventory_manager=inventory_manager,
    )


def test_get_repository_name(collector_sync):
    assert collector_sync.get_repository_name("core") == "opentelemetry-collector"
    assert collector_sync.get_repository_name("contrib") == "opentelemetry-collector-contrib"


def test_scan_version_without_checkout(collector_sync, sample_components):
    with patch("collector_watcher.collector_sync.ComponentScanner") as mock_scanner:
        mock_instance = Mock()
        mock_instance.scan_all_components.return_value = sample_components
        mock_scanner.return_value = mock_instance

        version = Version("0.112.0")
        result = collector_sync.scan_version("core", version, checkout=False)

        assert result == sample_components
        mock_scanner.assert_called_once()


def test_save_version(collector_sync, sample_components, temp_inventory_dir):
    version = Version("0.112.0")
    collector_sync.save_version("core", version, sample_components)

    version_dir = temp_inventory_dir / "core" / "v0.112.0"
    assert version_dir.exists()
    assert (version_dir / "receiver.yaml").exists()
    assert (version_dir / "processor.yaml").exists()
    assert (version_dir / "exporter.yaml").exists()


def test_save_version_writes_schema_hash_unknown_when_schema_absent(
    collector_sync, sample_components, temp_inventory_dir
):
    """When the upstream repo has no metadata-schema.yaml, schema_hash is 'unknown'."""
    version = Version("0.112.0")
    collector_sync.save_version("core", version, sample_components)

    version_dir = temp_inventory_dir / "core" / "v0.112.0"
    with open(version_dir / "receiver.yaml") as f:
        data = yaml.safe_load(f)
    assert data["schema_hash"] == "unknown"


def test_save_version_writes_schema_hash_when_schema_present(
    collector_sync, sample_components, temp_inventory_dir, temp_git_repos
):
    """When the upstream repo has metadata-schema.yaml, schema_hash is a 12-char hex."""
    # Commit a schema into core at the version's tag (read via git ref, not the tree).
    set_core_schema(temp_git_repos["core"], "type: object\n", tag="v0.112.0")

    version = Version("0.112.0")
    collector_sync.save_version("core", version, sample_components)

    version_dir = temp_inventory_dir / "core" / "v0.112.0"
    with open(version_dir / "receiver.yaml") as f:
        data = yaml.safe_load(f)

    schema_hash = data["schema_hash"]
    assert schema_hash != "unknown"
    assert len(schema_hash) == 12
    assert all(c in "0123456789abcdef" for c in schema_hash)


def test_save_version_contrib_reads_schema_hash_from_core(
    collector_sync, sample_components, temp_inventory_dir, temp_git_repos
):
    """Contrib has no mdatagen — its schema_hash must come from the core repo."""
    # Commit a schema in core only. Contrib intentionally has none.
    set_core_schema(temp_git_repos["core"], "type: object\n", tag="v0.112.0")

    version = Version("0.112.0")
    collector_sync.save_version("core", version, sample_components)
    collector_sync.save_version("contrib", version, sample_components)

    with open(temp_inventory_dir / "core" / "v0.112.0" / "receiver.yaml") as f:
        core_hash = yaml.safe_load(f)["schema_hash"]
    with open(temp_inventory_dir / "contrib" / "v0.112.0" / "receiver.yaml") as f:
        contrib_hash = yaml.safe_load(f)["schema_hash"]

    assert contrib_hash != "unknown"
    assert contrib_hash == core_hash


def test_save_version_stores_schema_in_cas_when_present(
    collector_sync, sample_components, temp_inventory_dir, temp_git_repos
):
    """The schema is stored at meta/schemas/{hash}.yaml, not under a distribution directory."""
    set_core_schema(temp_git_repos["core"], "type: object\n", tag="v0.112.0")

    version = Version("0.112.0")
    collector_sync.save_version("core", version, sample_components)

    with open(temp_inventory_dir / "core" / "v0.112.0" / "receiver.yaml") as f:
        schema_hash = yaml.safe_load(f)["schema_hash"]

    schemas_dir = temp_inventory_dir / "meta" / "schemas"
    stored = schemas_dir / f"{schema_hash}.yaml"
    assert stored.exists()
    assert stored.read_text() == "type: object\n"

    # Schema is NOT duplicated inside the distribution directory
    assert not (temp_inventory_dir / "core" / "v0.112.0" / "metadata-schema.yaml").exists()


def test_save_version_cas_dedupes_across_distributions(
    collector_sync, sample_components, temp_inventory_dir, temp_git_repos
):
    """Saving core and contrib at the same schema content yields a single CAS file."""
    set_core_schema(temp_git_repos["core"], "type: object\n", tag="v0.112.0")

    version = Version("0.112.0")
    collector_sync.save_version("contrib", version, sample_components)
    collector_sync.save_version("core", version, sample_components)

    schemas_dir = temp_inventory_dir / "meta" / "schemas"
    stored_files = list(schemas_dir.glob("*.yaml"))
    assert len(stored_files) == 1


def test_save_version_does_not_create_schema_file_when_absent(collector_sync, sample_components, temp_inventory_dir):
    """When core has no schema, nothing is written to meta/schemas/ and schema_hash is 'unknown'."""
    version = Version("0.112.0")
    collector_sync.save_version("core", version, sample_components)

    schemas_dir = temp_inventory_dir / "meta" / "schemas"
    assert not schemas_dir.exists() or not any(schemas_dir.iterdir())
    assert not (temp_inventory_dir / "core" / "v0.112.0" / "metadata-schema.yaml").exists()


def _hash_for(collector_sync, content):
    return collector_sync.schema_copier.compute_schema_hash(content)


def test_save_version_resolves_schema_per_version(
    collector_sync, sample_components, temp_inventory_dir, temp_git_repos
):
    """Each version records the schema committed at its own tag, not a shared one."""
    set_core_schema(temp_git_repos["core"], "type: object\nv: a\n", tag="v0.111.0")
    set_core_schema(temp_git_repos["core"], "type: object\nv: b\n", tag="v0.112.0")

    collector_sync.save_version("core", Version("0.111.0"), sample_components)
    collector_sync.save_version("core", Version("0.112.0"), sample_components)

    with open(temp_inventory_dir / "core" / "v0.111.0" / "receiver.yaml") as f:
        hash_111 = yaml.safe_load(f)["schema_hash"]
    with open(temp_inventory_dir / "core" / "v0.112.0" / "receiver.yaml") as f:
        hash_112 = yaml.safe_load(f)["schema_hash"]

    assert hash_111 == _hash_for(collector_sync, "type: object\nv: a\n")
    assert hash_112 == _hash_for(collector_sync, "type: object\nv: b\n")
    assert hash_111 != hash_112


def test_save_version_contrib_uses_core_schema_at_version_not_head(
    collector_sync, sample_components, temp_inventory_dir, temp_git_repos
):
    """Regression: contrib must record core's schema *at its version*, not whatever
    core is currently checked out to. A backfill processes core then contrib,
    leaving the core clone on main — a checkout-dependent read would stamp every
    contrib version with main's schema."""
    at_version = "type: object\nv: release\n"
    at_head = "type: object\nv: main-moved-ahead\n"
    set_core_schema(temp_git_repos["core"], at_version, tag="v0.112.0")
    set_core_schema(temp_git_repos["core"], at_head, tag=None)  # main now differs from v0.112.0

    # Leave the core clone checked out on main, mimicking the backfill end state.
    collector_sync.version_detectors["core"].checkout_main()

    collector_sync.save_version("contrib", Version("0.112.0"), sample_components)

    with open(temp_inventory_dir / "contrib" / "v0.112.0" / "receiver.yaml") as f:
        contrib_hash = yaml.safe_load(f)["schema_hash"]

    assert contrib_hash == _hash_for(collector_sync, at_version)
    assert contrib_hash != _hash_for(collector_sync, at_head)


def test_save_version_falls_back_to_earlier_core_release(
    collector_sync, sample_components, temp_inventory_dir, temp_git_repos, caplog
):
    """When core has no schema at the exact tag, fall back to the nearest earlier
    core release (not main), and warn about it."""
    earlier = "type: object\nv: earlier-release\n"
    set_core_schema(temp_git_repos["core"], earlier, tag="v0.111.0")
    set_core_schema(temp_git_repos["core"], "type: object\nv: main\n", tag=None)  # main differs
    # v0.112.0 tag (from the fixture) has no schema, so resolution must fall back.

    with caplog.at_level(logging.WARNING):
        collector_sync.save_version("contrib", Version("0.112.0"), sample_components)

    with open(temp_inventory_dir / "contrib" / "v0.112.0" / "receiver.yaml") as f:
        contrib_hash = yaml.safe_load(f)["schema_hash"]

    assert contrib_hash == _hash_for(collector_sync, earlier)
    assert contrib_hash != _hash_for(collector_sync, "type: object\nv: main\n")
    assert any("falling back" in r.message.lower() or "using" in r.message.lower() for r in caplog.records)


def test_core_schema_refs_release_orders_exact_then_earlier_then_main(collector_sync):
    refs = collector_sync._core_schema_refs(Version("0.112.0"))

    assert refs[0] == "v0.112.0"  # exact tag first
    assert "v0.111.0" in refs  # nearest earlier core release
    assert refs[-1] == "main"  # main as last resort


def test_core_schema_refs_prerelease_uses_main_only(collector_sync):
    snapshot = Version(major=0, minor=113, patch=0, prerelease=("SNAPSHOT",))

    assert collector_sync._core_schema_refs(snapshot) == ["main"]


def test_process_latest_release_already_exists(collector_sync, sample_components, temp_inventory_dir):
    version = Version("0.112.0")
    collector_sync.save_version("core", version, sample_components)

    result = collector_sync.process_latest_release("core")

    # Should return None since it already exists
    assert result is None


def test_process_latest_release_new_version(collector_sync, sample_components):
    with patch("collector_watcher.collector_sync.ComponentScanner") as mock_scanner:
        mock_instance = Mock()
        mock_instance.scan_all_components.return_value = sample_components
        mock_scanner.return_value = mock_instance

        result = collector_sync.process_latest_release("core")

        # Should return the version that was processed
        assert result is not None
        assert str(result) == "0.112.0"


def test_complete_sync_workflow(collector_sync, sample_components):
    with patch("collector_watcher.collector_sync.ComponentScanner") as mock_scanner:
        mock_instance = Mock()
        mock_instance.scan_all_components.return_value = sample_components
        mock_scanner.return_value = mock_instance

        result = collector_sync.sync()

        assert len(result["new_releases"]) == 2
        assert "snapshots_updated" not in result

        release_dists = [item["distribution"] for item in result["new_releases"]]
        assert "core" in release_dists
        assert "contrib" in release_dists


def test_sync_no_new_releases(collector_sync, sample_components):
    with patch("collector_watcher.collector_sync.ComponentScanner") as mock_scanner:
        mock_instance = Mock()
        mock_instance.scan_all_components.return_value = sample_components
        mock_scanner.return_value = mock_instance

        collector_sync.sync()

        # Run again - should not process releases again
        result = collector_sync.sync()

        # No new releases
        assert len(result["new_releases"]) == 0
        assert "snapshots_updated" not in result


def test_scan_version_snapshot_checkout(collector_sync, sample_components):
    with patch("collector_watcher.collector_sync.ComponentScanner") as mock_scanner:
        mock_instance = Mock()
        mock_instance.scan_all_components.return_value = sample_components
        mock_scanner.return_value = mock_instance

        snapshot_version = Version(major=0, minor=113, patch=0, prerelease=("SNAPSHOT",))

        with patch.object(collector_sync.version_detectors["core"], "checkout_main") as mock_checkout:
            collector_sync.scan_version("core", snapshot_version, checkout=True)

            mock_checkout.assert_called_once()


def test_scan_version_release_checkout(collector_sync, sample_components):
    with patch("collector_watcher.collector_sync.ComponentScanner") as mock_scanner:
        mock_instance = Mock()
        mock_instance.scan_all_components.return_value = sample_components
        mock_scanner.return_value = mock_instance

        release_version = Version("0.112.0")

        with patch.object(collector_sync.version_detectors["core"], "checkout_version") as mock_checkout:
            collector_sync.scan_version("core", release_version, checkout=True)

            mock_checkout.assert_called_once_with(release_version)


def test_deprecations_not_tracked_for_snapshots(collector_sync):
    previous_components = {
        "receiver": [
            {"name": "receiver1", "source_repo": "core", "distributions": ["core"], "subtype": None},
            {"name": "receiver2", "source_repo": "core", "distributions": ["core"], "subtype": None},
        ],
        "processor": [],
        "exporter": [],
        "connector": [],
        "extension": [],
    }

    current_components = {
        "receiver": [
            {"name": "receiver1", "source_repo": "core", "distributions": ["core"], "subtype": None},
        ],
        "processor": [],
        "exporter": [],
        "connector": [],
        "extension": [],
    }

    release_version = Version("0.112.0")
    snapshot_version = Version(major=0, minor=113, patch=0, prerelease=("SNAPSHOT",))

    collector_sync.previous_versions["core"] = release_version
    collector_sync.previous_components["core"] = previous_components

    collector_sync.detect_and_track_deprecations("core", snapshot_version, current_components)

    assert len(collector_sync.deprecations["core"]["receiver"]) == 0

    collector_sync.previous_versions["core"] = release_version
    collector_sync.previous_components["core"] = previous_components

    next_release_version = Version("0.113.0")
    collector_sync.detect_and_track_deprecations("core", next_release_version, current_components)

    assert len(collector_sync.deprecations["core"]["receiver"]) == 1
    assert collector_sync.deprecations["core"]["receiver"][0]["name"] == "receiver2"


def test_initialize_previous_version_filters_snapshots(collector_sync, sample_components):
    release_version = Version("0.112.0")
    collector_sync.save_version("core", release_version, sample_components)

    # Save a snapshot version (newer than the release)
    snapshot_version = Version(major=0, minor=113, patch=0, prerelease=("SNAPSHOT",))
    collector_sync.save_version("core", snapshot_version, sample_components)

    # Initialize previous version should use the release, not the snapshot
    collector_sync.initialize_previous_version("core")

    assert collector_sync.previous_versions["core"] == release_version
    assert collector_sync.previous_versions["core"] != snapshot_version
    assert not collector_sync.previous_versions["core"].prerelease


def test_baseline_not_updated_for_prereleases(collector_sync):
    v1_components = {
        "receiver": [
            {"name": "receiver1", "source_repo": "core", "distributions": ["core"], "subtype": None},
            {"name": "receiver2", "source_repo": "core", "distributions": ["core"], "subtype": None},
        ],
        "processor": [],
        "exporter": [],
        "connector": [],
        "extension": [],
    }

    v2_components = {
        "receiver": [
            {"name": "receiver1", "source_repo": "core", "distributions": ["core"], "subtype": None},
        ],
        "processor": [],
        "exporter": [],
        "connector": [],
        "extension": [],
    }

    v1 = Version("0.112.0")
    snapshot = Version(major=0, minor=113, patch=0, prerelease=("SNAPSHOT",))
    v2 = Version("0.113.0")

    # Process first release
    collector_sync.detect_and_track_deprecations("core", v1, v1_components)
    assert collector_sync.previous_versions["core"] == v1
    baseline_after_v1 = collector_sync.previous_versions["core"]

    # Process snapshot - baseline should NOT update
    collector_sync.detect_and_track_deprecations("core", snapshot, v2_components)
    assert collector_sync.previous_versions["core"] == baseline_after_v1
    assert collector_sync.previous_versions["core"] == v1
    assert collector_sync.previous_versions["core"] != snapshot

    # Process next release - should compare against v1, not snapshot
    collector_sync.detect_and_track_deprecations("core", v2, v2_components)
    assert collector_sync.previous_versions["core"] == v2

    # Verify deprecation was detected between v1 and v2 (not snapshot)
    assert len(collector_sync.deprecations["core"]["receiver"]) == 1
    assert collector_sync.deprecations["core"]["receiver"][0]["name"] == "receiver2"
    assert collector_sync.deprecations["core"]["receiver"][0]["last_version"] == f"v{v1}"
    assert collector_sync.deprecations["core"]["receiver"][0]["deprecated_in_version"] == f"v{v2}"


def test_save_version_discovers_and_saves_component_readmes(
    collector_sync, sample_components, temp_inventory_dir, temp_git_repos
):
    version = Version("0.112.0")
    receiver_dir = Path(temp_git_repos["core"]) / "receiver" / "otlpreceiver"
    receiver_dir.mkdir(parents=True)
    (receiver_dir / "README.md").write_text("# OTLP Receiver")

    collector_sync.save_version("core", version, sample_components)

    readme_map = collector_sync.inventory_manager.load_component_readme_map("core", version)
    assert "otlpreceiver" in readme_map
    content = collector_sync.inventory_manager.load_component_readme_content(
        "core", "otlpreceiver", readme_map["otlpreceiver"]
    )
    assert content == "# OTLP Receiver"


def test_save_version_with_no_readmes_persists_no_readme_content(collector_sync, sample_components, temp_inventory_dir):
    """Most components won't have a README - no readme content should be persisted."""
    version = Version("0.112.0")

    collector_sync.save_version("core", version, sample_components)

    assert (collector_sync.inventory_manager.get_version_dir("core", version) / "component-readmes.yaml").is_file()
    assert collector_sync.inventory_manager.load_component_readme_map("core", version) == {}


def test_save_version_crash_before_inventory_write_leaves_no_trace(
    collector_sync, sample_components, temp_inventory_dir
):
    """
    Regression test for an ordering bug: readme saving used to run before the
    real inventory write and mkdir'd the version directory as a side effect.
    A crash between the two steps left version_exists() incorrectly True with
    zero real component data, causing process_latest_release() to treat the
    version as already tracked forever. The real write must happen first.
    """
    version = Version("0.112.0")

    with patch.object(
        collector_sync.inventory_manager, "save_versioned_inventory", side_effect=RuntimeError("simulated crash")
    ):
        with pytest.raises(RuntimeError):
            collector_sync.save_version("core", version, sample_components)

    assert not collector_sync.inventory_manager.version_exists("core", version)


def test_save_version_crash_during_readme_save_is_benign(collector_sync, sample_components, temp_inventory_dir):
    """The flip side: once the real inventory write has succeeded, a later readme-save crash is harmless."""
    version = Version("0.112.0")

    with patch.object(
        collector_sync.inventory_manager, "save_component_readmes", side_effect=RuntimeError("simulated crash")
    ):
        with pytest.raises(RuntimeError):
            collector_sync.save_version("core", version, sample_components)

    assert collector_sync.inventory_manager.version_exists("core", version)
    version_dir = temp_inventory_dir / "core" / "v0.112.0"
    assert (version_dir / "receiver.yaml").exists()


def test_save_version_readme_failure_does_not_block_inventory_save(
    collector_sync, sample_components, temp_inventory_dir
):
    """A readme-saving failure must never prevent the core component inventory from being written."""
    version = Version("0.112.0")

    with patch.object(collector_sync.inventory_manager, "save_component_readmes", side_effect=OSError("disk full")):
        collector_sync.save_version("core", version, sample_components)

    version_dir = temp_inventory_dir / "core" / "v0.112.0"
    assert (version_dir / "receiver.yaml").exists()


# --- backfill / backfill_versions ---


def test_backfill_versions_reprocesses_specified_versions(collector_sync, sample_components, temp_inventory_dir):
    version = Version("0.111.0")
    collector_sync.save_version("core", version, sample_components)

    with patch("collector_watcher.collector_sync.ComponentScanner") as mock_scanner:
        mock_instance = Mock()
        mock_instance.scan_all_components.return_value = sample_components
        mock_scanner.return_value = mock_instance

        result = collector_sync.backfill_versions("core", versions=[version])

    assert result == {"distribution": "core", "versions_processed": ["0.111.0"]}
    assert collector_sync.inventory_manager.version_exists("core", version)


def test_backfill_versions_auto_detects_all_existing_versions_when_none_given(
    collector_sync, sample_components, temp_inventory_dir
):
    collector_sync.save_version("core", Version("0.110.0"), sample_components)
    collector_sync.save_version("core", Version("0.111.0"), sample_components)

    with patch("collector_watcher.collector_sync.ComponentScanner") as mock_scanner:
        mock_instance = Mock()
        mock_instance.scan_all_components.return_value = sample_components
        mock_scanner.return_value = mock_instance

        result = collector_sync.backfill_versions("core", versions=None)

    assert sorted(result["versions_processed"]) == ["0.110.0", "0.111.0"]


def test_backfill_versions_with_nothing_tracked_returns_early(collector_sync, temp_inventory_dir):
    result = collector_sync.backfill_versions("core", versions=None)

    assert result == {"distribution": "core", "versions_processed": []}


def test_backfill_versions_deletes_stale_readmes_before_rescanning(
    collector_sync, sample_components, temp_inventory_dir, temp_git_repos
):
    """
    Deleting the old version before backfill prunes content that lost its last
    reference. The replacement index then points only to the updated content.
    """
    version = Version("0.111.0")
    repo_path = Path(temp_git_repos["core"])
    run_git(repo_path, "checkout", "v0.111.0")
    readme_dir = repo_path / "receiver" / "otlpreceiver"
    readme_dir.mkdir(parents=True, exist_ok=True)
    (readme_dir / "README.md").write_text("# Original content")
    run_git(repo_path, "add", "-A")
    run_git(repo_path, "commit", "-m", "add readme")
    run_git(repo_path, "tag", "-f", "v0.111.0")
    run_git(repo_path, "checkout", "main")

    with patch("collector_watcher.collector_sync.ComponentScanner") as mock_scanner:
        mock_instance = Mock()
        mock_instance.scan_all_components.return_value = sample_components
        mock_scanner.return_value = mock_instance
        # First pass establishes the baseline (backfill_versions checks out
        # the tag itself; save_version() alone would not).
        collector_sync.backfill_versions("core", versions=[version])

    original_map = collector_sync.inventory_manager.load_component_readme_map("core", version)
    original_hash = original_map["otlpreceiver"]

    # Content changes upstream before the real backfill run under test.
    run_git(repo_path, "checkout", "v0.111.0")
    (readme_dir / "README.md").write_text("# Updated content")
    run_git(repo_path, "add", "-A")
    run_git(repo_path, "commit", "-m", "update readme")
    run_git(repo_path, "tag", "-f", "v0.111.0")
    run_git(repo_path, "checkout", "main")

    with patch("collector_watcher.collector_sync.ComponentScanner") as mock_scanner:
        mock_instance = Mock()
        mock_instance.scan_all_components.return_value = sample_components
        mock_scanner.return_value = mock_instance

        collector_sync.backfill_versions("core", versions=[version])

    readme_dir_on_disk = temp_inventory_dir / "core" / "readmes"
    files = [p.name for p in readme_dir_on_disk.glob("otlpreceiver-*.md")]
    assert len(files) == 1, f"expected exactly one otlpreceiver readme file after backfill, found: {files}"
    assert original_hash not in files[0]

    new_map = collector_sync.inventory_manager.load_component_readme_map("core", version)
    content = collector_sync.inventory_manager.load_component_readme_content(
        "core", "otlpreceiver", new_map["otlpreceiver"]
    )
    assert content == "# Updated content"


def test_backfill_versions_picks_up_readmes_for_a_previously_tracked_version(
    collector_sync, sample_components, temp_inventory_dir, temp_git_repos
):
    """
    Regression guard for the actual production scenario this feature exists
    for: a version was tracked before readme discovery existed in
    save_version(), so it has real component data but no indexed READMEs.
    Running --backfill on it must pick up the readme now, with no watcher
    code changes beyond what's already in backfill_versions().
    """
    version = Version("0.111.0")
    collector_sync.save_version("core", version, sample_components)
    assert collector_sync.inventory_manager.version_exists("core", version)
    # A successful empty discovery publishes an empty index.
    assert collector_sync.inventory_manager.load_component_readme_map("core", version) == {}

    # A README.md genuinely exists in the repo at this tag, it just was never
    # discovered because readme_scanner didn't exist when this version was
    # first tracked (simulated here by adding it retroactively at the tag).
    repo_path = Path(temp_git_repos["core"])
    run_git(repo_path, "checkout", "v0.111.0")
    readme_dir = repo_path / "receiver" / "otlpreceiver"
    readme_dir.mkdir(parents=True, exist_ok=True)
    (readme_dir / "README.md").write_text("# OTLP Receiver\n\nBackfilled readme content.")
    run_git(repo_path, "add", "-A")
    run_git(repo_path, "commit", "-m", "add readme")
    run_git(repo_path, "tag", "-f", "v0.111.0")
    run_git(repo_path, "checkout", "main")

    with patch("collector_watcher.collector_sync.ComponentScanner") as mock_scanner:
        mock_instance = Mock()
        mock_instance.scan_all_components.return_value = sample_components
        mock_scanner.return_value = mock_instance

        collector_sync.backfill_versions("core", versions=[version])

    readme_map = collector_sync.inventory_manager.load_component_readme_map("core", version)
    assert "otlpreceiver" in readme_map
    content = collector_sync.inventory_manager.load_component_readme_content(
        "core", "otlpreceiver", readme_map["otlpreceiver"]
    )
    assert content == "# OTLP Receiver\n\nBackfilled readme content."


def test_backfill_processes_all_distributions_when_none_specified(
    collector_sync, sample_components, temp_inventory_dir
):
    collector_sync.save_version("core", Version("0.111.0"), sample_components)
    collector_sync.save_version("contrib", Version("0.111.0"), sample_components)

    with patch("collector_watcher.collector_sync.ComponentScanner") as mock_scanner:
        mock_instance = Mock()
        mock_instance.scan_all_components.return_value = sample_components
        mock_scanner.return_value = mock_instance

        summary = collector_sync.backfill(versions_by_dist=None)

    distributions_processed = {item["distribution"] for item in summary["backfilled"]}
    assert distributions_processed == {"core", "contrib"}


def _seed(inventory_manager, distribution, version, sample_components):
    inventory_manager.save_versioned_inventory(
        distribution=distribution,
        version=version,
        components=sample_components,
        repository=CollectorSync.get_repository_name(distribution),
    )


def test_backfill_prune_unlisted_removes_unlisted_release_versions(
    collector_sync, sample_components, temp_inventory_dir
):
    im = collector_sync.inventory_manager
    keep = Version("0.112.0")
    snapshot = Version(major=0, minor=113, patch=0, prerelease=("SNAPSHOT",))
    for version in [Version("0.110.0"), Version("0.111.0"), keep, snapshot]:
        _seed(im, "core", version, sample_components)

    with patch("collector_watcher.collector_sync.ComponentScanner") as mock_scanner:
        mock_instance = Mock()
        mock_instance.scan_all_components.return_value = sample_components
        mock_scanner.return_value = mock_instance

        summary = collector_sync.backfill(versions_by_dist={"core": [keep]}, prune_unlisted=True)

    # Only the listed version is regenerated.
    assert summary["backfilled"][0]["versions_processed"] == ["0.112.0"]
    # Unlisted release versions are deleted.
    assert not im.version_exists("core", Version("0.110.0"))
    assert not im.version_exists("core", Version("0.111.0"))
    # Listed version survives (regenerated).
    assert im.version_exists("core", keep)
    # The SNAPSHOT is preserved even though it is not in the keep list.
    assert im.version_exists("core", snapshot)


def test_backfill_without_prune_keeps_unlisted_versions(collector_sync, sample_components, temp_inventory_dir):
    im = collector_sync.inventory_manager
    keep = Version("0.112.0")
    other = Version("0.110.0")
    _seed(im, "core", keep, sample_components)
    _seed(im, "core", other, sample_components)

    with patch("collector_watcher.collector_sync.ComponentScanner") as mock_scanner:
        mock_instance = Mock()
        mock_instance.scan_all_components.return_value = sample_components
        mock_scanner.return_value = mock_instance

        collector_sync.backfill(versions_by_dist={"core": [keep]})

    # Default behaviour leaves the unlisted version untouched.
    assert im.version_exists("core", keep)
    assert im.version_exists("core", other)


def test_backfill_prune_unlisted_resets_deprecations_for_distribution(
    collector_sync, sample_components, temp_inventory_dir
):
    im = collector_sync.inventory_manager
    keep = Version("0.112.0")
    _seed(im, "core", Version("0.110.0"), sample_components)
    _seed(im, "core", keep, sample_components)

    # Pre-existing deprecation entry that references a now-pruned version.
    collector_sync.deprecations["core"]["receiver"] = [{"name": "gonereceiver", "deprecated_in_version": "0.111.0"}]

    with patch("collector_watcher.collector_sync.ComponentScanner") as mock_scanner:
        mock_instance = Mock()
        mock_instance.scan_all_components.return_value = sample_components
        mock_scanner.return_value = mock_instance

        collector_sync.backfill(versions_by_dist={"core": [keep]}, prune_unlisted=True)

    # The stale entry is cleared so deprecations.yaml reflects only surviving versions.
    assert collector_sync.deprecations["core"]["receiver"] == []


def test_backfill_all_versions_resets_deprecations_for_distribution(
    collector_sync, sample_components, temp_inventory_dir
):
    im = collector_sync.inventory_manager
    _seed(im, "core", Version("0.110.0"), sample_components)
    _seed(im, "core", Version("0.111.0"), sample_components)

    # Entry from an earlier scan for a component the current scanner no longer reports.
    collector_sync.deprecations["core"]["receiver"] = [
        {"name": "xreceiver", "last_version": "v0.110.0", "deprecated_in_version": "v0.111.0"}
    ]
    collector_sync.deprecations["contrib"]["receiver"] = [
        {"name": "untouchedreceiver", "last_version": "v0.110.0", "deprecated_in_version": "v0.111.0"}
    ]

    with patch("collector_watcher.collector_sync.ComponentScanner") as mock_scanner:
        mock_instance = Mock()
        mock_instance.scan_all_components.return_value = sample_components
        mock_scanner.return_value = mock_instance

        collector_sync.backfill(versions_by_dist={"core": None})

    assert collector_sync.deprecations["core"]["receiver"] == []
    # Distributions not being backfilled keep their entries.
    assert collector_sync.deprecations["contrib"]["receiver"][0]["name"] == "untouchedreceiver"


def test_backfill_listed_versions_without_prune_keeps_deprecations(
    collector_sync, sample_components, temp_inventory_dir
):
    im = collector_sync.inventory_manager
    keep = Version("0.112.0")
    _seed(im, "core", Version("0.110.0"), sample_components)
    _seed(im, "core", keep, sample_components)

    existing = {"name": "gonereceiver", "last_version": "v0.110.0", "deprecated_in_version": "v0.111.0"}
    collector_sync.deprecations["core"]["receiver"] = [existing]

    with patch("collector_watcher.collector_sync.ComponentScanner") as mock_scanner:
        mock_instance = Mock()
        mock_instance.scan_all_components.return_value = sample_components
        mock_scanner.return_value = mock_instance

        collector_sync.backfill(versions_by_dist={"core": [keep]})

    # A partial backfill cannot recompute transitions it does not replay, so entries are kept.
    assert collector_sync.deprecations["core"]["receiver"] == [existing]


@pytest.mark.parametrize("distribution", ["core", "contrib"])
@pytest.mark.parametrize("failure_stage", ["store", "index"])
def test_tracked_release_retries_readme_write_failure(
    collector_sync, sample_components, temp_git_repos, distribution, failure_stage
):
    version = Version("0.112.0")
    repo = Path(temp_git_repos[distribution])
    readme = repo / "receiver" / "otlpreceiver" / "README.md"
    readme.parent.mkdir(parents=True)
    readme.write_text("# Tagged README")
    run_git(repo, "add", "-A")
    run_git(repo, "commit", "-m", "add release README")
    run_git(repo, "tag", "-f", f"v{version}")
    target = (
        "watcher_common.readme_store.atomic_write"
        if failure_stage == "store"
        else "collector_watcher.inventory_manager.write_readme_index"
    )
    with (
        patch("collector_watcher.collector_sync.ComponentScanner") as scanner,
        patch(target, side_effect=OSError("disk full")),
    ):
        scanner.return_value.scan_all_components.return_value = sample_components
        assert collector_sync.process_latest_release(distribution) == version
    manager = collector_sync.inventory_manager
    assert manager.version_exists(distribution, version)
    assert not manager.readme_index_exists(distribution, version)
    version_dir = manager.get_version_dir(distribution, version)
    original = {path: path.read_bytes() for path in version_dir.glob("*.yaml")}
    with patch(target, side_effect=OSError("still unavailable")):
        assert collector_sync.process_latest_release(distribution) is None
    assert not manager.readme_index_exists(distribution, version)

    # Leave the clone on newer content: retry must explicitly check out the release tag.
    run_git(repo, "checkout", "main")
    readme.write_text("# Main README")
    run_git(repo, "add", "-A")
    run_git(repo, "commit", "-m", "change README on main")
    with (
        patch.object(collector_sync, "save_version") as save,
        patch.object(collector_sync, "detect_and_track_deprecations") as deprecations,
    ):
        assert collector_sync.process_latest_release(distribution) is None
        save.assert_not_called()
        deprecations.assert_not_called()
    assert manager.readme_index_exists(distribution, version)
    digest = manager.load_component_readme_map(distribution, version)["otlpreceiver"]
    assert manager.load_component_readme_content(distribution, "otlpreceiver", digest) == "# Tagged README"
    assert all(path.read_bytes() == data for path, data in original.items())
    with patch.object(collector_sync.version_detectors[distribution], "checkout_version") as checkout:
        assert collector_sync.process_latest_release(distribution) is None
        checkout.assert_not_called()


def test_readme_retry_includes_older_releases_and_accepts_empty_indexes(collector_sync, sample_components):
    manager = collector_sync.inventory_manager
    old, latest = Version("0.111.0"), Version("0.112.0")
    for version in [old, latest]:
        manager.save_versioned_inventory("core", version, sample_components, "opentelemetry-collector")
    manager.save_component_readmes("core", latest, [])
    with patch.object(collector_sync.version_detectors["core"], "checkout_version") as checkout:
        assert collector_sync.process_latest_release("core") is None
        checkout.assert_called_once_with(old)
        assert manager.readme_index_exists("core", old)
        assert manager.load_component_readme_map("core", old) == {}
        checkout.reset_mock()
        collector_sync.process_latest_release("core")
        checkout.assert_not_called()


def test_malformed_readme_index_is_not_overwritten_by_retry(collector_sync, sample_components):
    manager = collector_sync.inventory_manager
    version = Version("0.112.0")
    manager.save_versioned_inventory("core", version, sample_components, "opentelemetry-collector")
    path = manager.get_version_dir("core", version) / manager.README_INDEX_FILE
    path.write_text("invalid: [")
    with patch.object(collector_sync.version_detectors["core"], "checkout_version") as checkout:
        with pytest.raises(ValueError, match="Invalid README index"):
            collector_sync.process_latest_release("core")
        checkout.assert_not_called()
    assert path.read_text() == "invalid: ["
