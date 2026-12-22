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
"""Tests for the sync, run against real local git repositories."""

import pytest
from ruby_watcher.inventory_manager import InventoryManager
from ruby_watcher.repository_manager import GemRepository
from ruby_watcher.ruby_sync import RubySync
from watcher_common.testing import git_commit, init_repo, run_git

SLUG = "open-telemetry/opentelemetry-ruby-contrib"
RACK = "opentelemetry-instrumentation-rack"


def write_gem(repo, name, directory, summary="A summary"):
    path = repo / directory / f"{name}.gemspec"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(f"Gem::Specification.new do |spec|\n  spec.name = '{name}'\n  spec.summary = '{summary}'\nend\n")
    run_git(repo, "add", "-A")
    git_commit(repo, f"{name}: {summary}")


@pytest.fixture
def repo(tmp_path):
    path = tmp_path / "repo"
    path.mkdir()
    init_repo(path)
    run_git(path, "config", "tag.gpgsign", "false")
    write_gem(path, RACK, "instrumentation/rack", "Released")
    run_git(path, "tag", f"{RACK}/v0.9.0")
    return path


@pytest.fixture
def inventory(tmp_path):
    return InventoryManager(str(tmp_path / "registry"))


@pytest.fixture
def sync(repo, inventory):
    # A new GemRepository each time, because it caches tags for the length of a run.
    return lambda: RubySync({SLUG: GemRepository(repo)}, inventory).sync()


def test_records_a_release(sync, inventory):
    assert sync()["new"] == [f"{RACK}@0.9.0"]
    assert inventory.load(RACK, "0.9.0") == {
        "name": RACK,
        "version": "0.9.0",
        "component_type": "instrumentation",
        "description": "Released",
        "repository": SLUG,
        "source_path": "instrumentation/rack",
    }


def test_second_run_changes_nothing(sync):
    sync()

    summary = sync()

    assert summary["new"] == []
    assert summary["skipped"] == [f"{RACK}@0.9.0"]


def test_reads_the_release_tag_not_main(repo, sync, inventory):
    write_gem(repo, RACK, "instrumentation/rack", "Unreleased edit")

    sync()

    assert inventory.load(RACK, "0.9.0")["description"] == "Released"


def test_picks_the_highest_version(repo, sync):
    run_git(repo, "tag", f"{RACK}/v0.10.0")

    assert sync()["new"] == [f"{RACK}@0.10.0"]


def test_prefers_stable_over_newer_prerelease(repo, sync):
    run_git(repo, "tag", f"{RACK}/v1.0.0.rc1")

    assert sync()["new"] == [f"{RACK}@0.9.0"]


def test_uses_prerelease_when_nothing_else_exists(repo, sync):
    write_gem(repo, "opentelemetry-sdk", "sdk")
    run_git(repo, "tag", "opentelemetry-sdk/v1.0.0.rc1")

    assert "opentelemetry-sdk@1.0.0.rc1" in sync()["new"]


def test_untagged_gem_is_unreleased(repo, sync, inventory):
    write_gem(repo, "opentelemetry-exporter-otlp-grpc", "exporter/otlp-grpc")

    summary = sync()

    assert summary["unreleased"] == ["opentelemetry-exporter-otlp-grpc"]
    assert summary["failed"] == []
    assert inventory.list_packages() == [RACK]


def test_similar_gem_names_do_not_share_tags(repo, sync):
    write_gem(repo, "opentelemetry-exporter-otlp", "exporter/otlp")
    write_gem(repo, "opentelemetry-exporter-otlp-logs", "exporter/otlp-logs")
    run_git(repo, "tag", "opentelemetry-exporter-otlp/v0.1.0")
    run_git(repo, "tag", "opentelemetry-exporter-otlp-logs/v0.2.0")

    assert {"opentelemetry-exporter-otlp@0.1.0", "opentelemetry-exporter-otlp-logs@0.2.0"} <= set(sync()["new"])


def test_tags_without_a_gemspec_are_ignored(repo, sync):
    """opentelemetry-ruby still has tags for gems that moved to contrib."""
    run_git(repo, "tag", "opentelemetry-instrumentation-moved/v0.1.0")

    assert sync()["new"] == [f"{RACK}@0.9.0"]


def test_source_path_comes_from_the_tag(repo, sync, inventory):
    run_git(repo, "mv", "instrumentation/rack", "moved")
    git_commit(repo, "Move rack")

    sync()

    assert inventory.load(RACK, "0.9.0")["source_path"] == "instrumentation/rack"


def test_one_bad_gemspec_does_not_stop_the_rest(repo, sync):
    write_gem(repo, "opentelemetry-api", "api", summary="' + name + '")
    run_git(repo, "tag", "opentelemetry-api/v1.0.0")

    summary = sync()

    assert summary["failed"] == ["opentelemetry-api"]
    assert summary["new"] == [f"{RACK}@0.9.0"]


def test_empty_repository_fails(tmp_path, inventory):
    init_repo(tmp_path)

    with pytest.raises(RuntimeError, match="No gemspecs found"):
        RubySync({SLUG: GemRepository(tmp_path)}, inventory).sync()
