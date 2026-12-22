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
"""Tests for the entry point and repository setup."""

from unittest.mock import patch

import pytest
from ruby_watcher.main import REGISTRY_DIR, main
from ruby_watcher.repository_manager import REPOSITORIES, RubyRepositoryManager
from watcher_common.testing import git_commit, init_repo, run_git


@pytest.fixture
def summary():
    result = {"new": [], "skipped": [], "unreleased": ["a"], "failed": []}
    with (
        patch("ruby_watcher.main.RubyRepositoryManager"),
        patch("ruby_watcher.main.RubySync") as sync,
    ):
        sync.return_value.sync.return_value = result
        yield result


def test_succeeds_when_nothing_failed(summary):
    main()


def test_exits_nonzero_when_a_gem_failed(summary):
    summary["failed"].append("opentelemetry-api")

    with pytest.raises(SystemExit) as exc_info:
        main()

    assert exc_info.value.code == 1


def test_registry_dir():
    assert REGISTRY_DIR == "ecosystem-registry/ruby"


def test_env_var_path_is_used_as_is(tmp_path, monkeypatch):
    monkeypatch.setenv(REPOSITORIES[0].env_var, str(tmp_path))

    with patch("ruby_watcher.repository_manager.run_git") as git:
        assert RubyRepositoryManager(base_dir="unused").setup(REPOSITORIES[0]) == tmp_path

    git.assert_not_called()


def test_existing_clone_picks_up_new_tags(tmp_path, monkeypatch):
    monkeypatch.delenv(REPOSITORIES[0].env_var, raising=False)
    upstream = tmp_path / "upstream"
    upstream.mkdir()
    init_repo(upstream)
    run_git(upstream, "config", "tag.gpgsign", "false")
    run_git(upstream, "checkout", "-b", "main")
    (upstream / "file").write_text("x")
    run_git(upstream, "add", "-A")
    git_commit(upstream, "first")
    clones = tmp_path / "clones"
    clones.mkdir()
    run_git(clones, "clone", str(upstream), REPOSITORIES[0].directory)
    # The tagged commit is already in the clone, so a plain pull would not bring the tag.
    run_git(upstream, "tag", "opentelemetry-api/v1.0.0")

    path = RubyRepositoryManager(base_dir=str(clones)).setup(REPOSITORIES[0])

    assert run_git(path, "tag", "--list") == "opentelemetry-api/v1.0.0"
