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
"""Tests for gem version ordering."""

import pytest
from ruby_watcher.gem_version import gem_version_key, is_prerelease


def test_orders_like_rubygems():
    ordered = ["0.9.0", "0.10.0", "1.0.0.rc1", "1.0.0.rc2", "1.0.0.rc10", "1.0.0", "1.0.0.1", "1.0.1", "1.12.0"]

    assert sorted(reversed(ordered), key=gem_version_key) == ordered


def test_trailing_zeros_are_equal():
    assert gem_version_key("1.0") == gem_version_key("1.0.0")


@pytest.mark.parametrize("version", ["", "rc1", "v1.0.0"])
def test_rejects_non_versions(version):
    with pytest.raises(ValueError, match="Not a gem version"):
        gem_version_key(version)


def test_is_prerelease():
    assert is_prerelease("1.0.0.rc1")
    assert not is_prerelease("1.0.0")
