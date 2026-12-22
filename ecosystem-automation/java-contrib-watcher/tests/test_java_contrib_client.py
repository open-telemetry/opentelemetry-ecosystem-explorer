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
"""Tests for the Java Contrib GitHub client."""

from unittest.mock import Mock

import pytest
from java_contrib_watcher.java_contrib_client import GithubAPIError, JavaContribClient


def response(status_code=200, json_data=None, text=""):
    result = Mock()
    result.status_code = status_code
    result.json.return_value = json_data
    result.text = text
    return result


def test_get_latest_release_tag():
    session = Mock()
    session.get.return_value = response(json_data={"tag_name": "v1.64.0"})

    client = JavaContribClient(session=session)

    assert client.get_latest_release_tag() == "v1.64.0"
    session.get.assert_called_once_with(
        "https://api.github.com/repos/open-telemetry/opentelemetry-java-contrib/releases/latest",
        timeout=client.TIMEOUT,
    )


def test_get_latest_release_tag_returns_none_when_repository_has_no_release():
    session = Mock()
    session.get.return_value = response(status_code=404)

    assert JavaContribClient(session=session).get_latest_release_tag() is None


def test_fetch_components_reads_every_metadata_file_in_name_order():
    session = Mock()
    session.get.side_effect = [
        response(json_data={"sha": "release-sha"}),
        response(
            json_data={
                "truncated": False,
                "tree": [
                    {"path": "zeta/metadata.yaml", "type": "blob"},
                    {"path": "README.md", "type": "blob"},
                    {"path": "alpha/metadata.yaml", "type": "blob"},
                ],
            }
        ),
        response(text="name: alpha\nsource_path: alpha\n"),
        response(text="name: zeta\nsource_path: zeta\n"),
    ]

    components = JavaContribClient(session=session).fetch_components("v1.64.0")

    assert [component["name"] for component in components] == ["alpha", "zeta"]
    assert session.get.call_count == 4
    assert session.get.call_args_list[2].args[0] == (
        "https://raw.githubusercontent.com/open-telemetry/opentelemetry-java-contrib/release-sha/alpha/metadata.yaml"
    )
    assert session.get.call_args_list[3].args[0] == (
        "https://raw.githubusercontent.com/open-telemetry/opentelemetry-java-contrib/release-sha/zeta/metadata.yaml"
    )


def test_fetch_components_rejects_truncated_tree():
    session = Mock()
    session.get.side_effect = [
        response(json_data={"sha": "release-sha"}),
        response(json_data={"truncated": True, "tree": []}),
    ]

    with pytest.raises(GithubAPIError, match="truncated tree"):
        JavaContribClient(session=session).fetch_components("v1.64.0")


def test_fetch_components_rejects_metadata_without_name():
    session = Mock()
    session.get.side_effect = [
        response(json_data={"sha": "release-sha"}),
        response(json_data={"truncated": False, "tree": [{"path": "component/metadata.yaml", "type": "blob"}]}),
        response(text="source_path: component\n"),
    ]

    with pytest.raises(ValueError, match="non-empty name"):
        JavaContribClient(session=session).fetch_components("v1.64.0")
