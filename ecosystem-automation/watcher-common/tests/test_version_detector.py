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

"""Test default and component-specific release tag detection."""

import subprocess
from pathlib import Path
from subprocess import CalledProcessError

import pytest
from semantic_version import Version
from watcher_common.testing import git_commit, init_repo, run_git
from watcher_common.version_detector import VersionDetector


def test_prefix_is_exact_and_checkout_uses_it(tmp_path):
    init_repo(tmp_path)
    (tmp_path / "file").write_text("release")
    run_git(tmp_path, "add", ".")
    git_commit(tmp_path, "test: release")
    for tag in ["1.0.0", "v1.2.3", "vv2.0.0", "browser-v0.8.1", "browser-v0.9.0-rc.1", "sdk-v9.0.0"]:
        run_git(tmp_path, "tag", tag)
    assert VersionDetector(tmp_path).get_all_release_tags() == [Version("1.2.3"), Version("1.0.0")]
    detector = VersionDetector(tmp_path, tag_prefix="browser-v")
    assert detector.get_latest_release_tag() == Version("0.8.1")
    (tmp_path / "file").write_text("unreleased")
    run_git(tmp_path, "add", ".")
    git_commit(tmp_path, "test: unreleased changes")
    detector.checkout_version(Version("0.8.1"))
    assert (tmp_path / "file").read_text() == "release"


def test_checkout_unprefixed_tag_with_default_prefix(tmp_path):
    init_repo(tmp_path)
    (tmp_path / "file").write_text("v1")
    run_git(tmp_path, "add", ".")
    git_commit(tmp_path, "test: release 1.0.0")
    run_git(tmp_path, "tag", "1.0.0")

    (tmp_path / "file").write_text("unreleased")
    run_git(tmp_path, "add", ".")
    git_commit(tmp_path, "test: unreleased")

    detector = VersionDetector(tmp_path)
    versions = detector.get_all_release_tags()
    assert versions == [Version("1.0.0")]

    detector.checkout_version(versions[0])
    assert (tmp_path / "file").read_text() == "v1"


def test_duplicate_prefixed_and_unprefixed_tags_deduplicated_and_prefer_prefixed(tmp_path):
    init_repo(tmp_path)
    (tmp_path / "file").write_text("unprefixed")
    run_git(tmp_path, "add", ".")
    git_commit(tmp_path, "test: unprefixed 1.0.0")
    run_git(tmp_path, "tag", "1.0.0")

    (tmp_path / "file").write_text("prefixed")
    run_git(tmp_path, "add", ".")
    git_commit(tmp_path, "test: prefixed v1.0.0")
    run_git(tmp_path, "tag", "v1.0.0")

    detector = VersionDetector(tmp_path)
    assert detector.get_all_release_tags() == [Version("1.0.0")]

    detector.checkout_version(Version("1.0.0"))
    assert (tmp_path / "file").read_text() == "prefixed"


def test_checkout_version_resolves_tag_when_branch_has_same_name(tmp_path):
    init_repo(tmp_path)
    (tmp_path / "file").write_text("tagged release")
    run_git(tmp_path, "add", ".")
    git_commit(tmp_path, "test: release 1.0.0")
    run_git(tmp_path, "tag", "-a", "1.0.0", "-m", "Release 1.0.0")
    tag_sha = run_git(tmp_path, "rev-list", "-n", "1", "refs/tags/1.0.0")

    default_branch = run_git(tmp_path, "branch", "--show-current")
    run_git(tmp_path, "checkout", "-b", "1.0.0")
    (tmp_path / "file").write_text("unreleased branch commit")
    run_git(tmp_path, "add", ".")
    git_commit(tmp_path, "test: unreleased commit on branch 1.0.0")
    run_git(tmp_path, "checkout", default_branch)

    detector = VersionDetector(tmp_path)
    detector.checkout_version(Version("1.0.0"))

    assert (tmp_path / "file").read_text() == "tagged release"
    assert run_git(tmp_path, "rev-parse", "HEAD") == tag_sha


def test_fetch_tags_keeps_git_stderr(tmp_path):
    init_repo(tmp_path)
    with pytest.raises(ValueError, match="Failed to fetch tags:") as raised:
        VersionDetector(tmp_path).fetch_tags()
    assert "origin" in str(raised.value)
    assert isinstance(raised.value.__cause__, subprocess.CalledProcessError)


@pytest.fixture
def temp_git_repo(tmp_path):
    """Create a temporary git repository with some version tags."""
    repo_path = tmp_path / "test_repo"
    repo_path.mkdir()
    init_repo(repo_path)

    test_file = repo_path / "test.txt"

    test_file.write_text("initial content")
    run_git(repo_path, "add", "test.txt")
    git_commit(repo_path, "Initial commit")

    # Ensure the branch is named "main" regardless of git's default.
    try:
        run_git(repo_path, "checkout", "-b", "main")
    except CalledProcessError:
        run_git(repo_path, "checkout", "main")

    run_git(repo_path, "tag", "v0.110.0")

    test_file.write_text("update 1")
    run_git(repo_path, "add", "test.txt")
    git_commit(repo_path, "Update 1")
    run_git(repo_path, "tag", "v0.111.0")

    test_file.write_text("update 2")
    run_git(repo_path, "add", "test.txt")
    git_commit(repo_path, "Update 2")
    run_git(repo_path, "tag", "v0.112.0")

    # Add a snapshot tag (should be ignored in release detection)
    test_file.write_text("update 3")
    run_git(repo_path, "add", "test.txt")
    git_commit(repo_path, "Update 3")
    run_git(repo_path, "tag", "v0.113.0-SNAPSHOT")

    # Add an invalid tag (should be ignored)
    run_git(repo_path, "tag", "not-a-version")

    return repo_path


@pytest.fixture
def empty_git_repo(tmp_path):
    """Create an empty git repository with no tags."""
    repo_path = tmp_path / "empty_repo"
    repo_path.mkdir()
    init_repo(repo_path)

    test_file = repo_path / "test.txt"
    test_file.write_text("initial")
    run_git(repo_path, "add", "test.txt")
    git_commit(repo_path, "Initial commit")

    try:
        run_git(repo_path, "checkout", "-b", "main")
    except CalledProcessError:
        run_git(repo_path, "checkout", "main")

    return repo_path


class TestVersionDetector:
    def test_init_valid_path(self, temp_git_repo):
        detector = VersionDetector(temp_git_repo)
        assert detector.repo_path == Path(temp_git_repo)

    def test_init_invalid_path(self, tmp_path):
        invalid_path = tmp_path / "nonexistent"
        with pytest.raises(ValueError, match="Repository path does not exist"):
            VersionDetector(invalid_path)

    def test_get_latest_release_tag(self, temp_git_repo):
        detector = VersionDetector(temp_git_repo)
        latest = detector.get_latest_release_tag()

        assert latest is not None
        assert latest == Version("0.112.0")

    def test_get_latest_release_tag_empty_repo(self, empty_git_repo):
        """Test getting latest tag from a repo with no tags."""
        detector = VersionDetector(empty_git_repo)
        latest = detector.get_latest_release_tag()

        assert latest is None

    def test_get_latest_release_tag_ignores_snapshots(self, temp_git_repo):
        detector = VersionDetector(temp_git_repo)
        latest = detector.get_latest_release_tag()

        # Should be v0.112.0, not v0.113.0-SNAPSHOT
        assert latest == Version("0.112.0")
        assert not latest.prerelease

    def test_get_all_release_tags(self, temp_git_repo):
        """Test getting all release tags sorted newest to oldest."""
        detector = VersionDetector(temp_git_repo)
        tags = detector.get_all_release_tags()

        assert len(tags) == 3
        assert tags[0] == Version("0.112.0")
        assert tags[1] == Version("0.111.0")
        assert tags[2] == Version("0.110.0")

    def test_get_all_release_tags_ignores_snapshots_and_invalid(self, temp_git_repo):
        """Test that snapshot and invalid tags are excluded."""
        detector = VersionDetector(temp_git_repo)
        tags = detector.get_all_release_tags()

        # Should have 3 tags (v0.110.0, v0.111.0, v0.112.0)
        # Should not include v0.113.0-SNAPSHOT or "not-a-version"
        assert len(tags) == 3
        assert all(not tag.prerelease for tag in tags)

    def test_checkout_version(self, temp_git_repo):
        detector = VersionDetector(temp_git_repo)
        version = Version("0.111.0")

        detector.checkout_version(version)

        # Verify HEAD points to the same commit as the tag
        head_sha = run_git(temp_git_repo, "rev-parse", "HEAD")
        tag_sha = run_git(temp_git_repo, "rev-list", "-n", "1", "v0.111.0")
        assert head_sha == tag_sha

    def test_checkout_version_invalid(self, temp_git_repo):
        detector = VersionDetector(temp_git_repo)
        version = Version("1.0.0")  # This tag doesn't exist

        with pytest.raises(ValueError, match="Failed to checkout"):
            detector.checkout_version(version)

    def test_checkout_main(self, temp_git_repo):
        detector = VersionDetector(temp_git_repo)

        # First checkout a tag
        detector.checkout_version(Version("0.111.0"))

        # Then checkout main
        detector.checkout_main()

        current_branch = run_git(temp_git_repo, "branch", "--show-current")
        assert current_branch == "main"

    def test_read_file_at_ref_returns_content_at_tag(self, temp_git_repo):
        detector = VersionDetector(temp_git_repo)

        # Each tag pins a different revision of test.txt.
        assert detector.read_file_at_ref("v0.110.0", "test.txt") == "initial content"
        assert detector.read_file_at_ref("v0.111.0", "test.txt") == "update 1"
        assert detector.read_file_at_ref("v0.112.0", "test.txt") == "update 2"

    def test_read_file_at_ref_does_not_change_checkout(self, temp_git_repo):
        """Reading an old ref must not disturb the working-tree checkout."""
        detector = VersionDetector(temp_git_repo)
        detector.checkout_main()

        content = detector.read_file_at_ref("v0.110.0", "test.txt")

        assert content == "initial content"
        # Still on main, working tree unchanged.
        assert run_git(temp_git_repo, "branch", "--show-current") == "main"
        assert (temp_git_repo / "test.txt").read_text() == "update 3"

    def test_read_file_at_ref_missing_path_returns_none(self, temp_git_repo):
        detector = VersionDetector(temp_git_repo)
        assert detector.read_file_at_ref("v0.110.0", "does/not/exist.yaml") is None

    def test_read_file_at_ref_missing_ref_returns_none(self, temp_git_repo):
        detector = VersionDetector(temp_git_repo)
        assert detector.read_file_at_ref("v9.9.9", "test.txt") is None
