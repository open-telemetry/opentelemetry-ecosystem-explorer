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
"""GitHub API client for OpenTelemetry Java Contrib releases."""

from pathlib import PurePosixPath

import requests
import yaml
from watcher_common.http import build_session


class GithubAPIError(Exception):
    """Raised when GitHub returns an invalid or unsuccessful API response."""


class JavaContribClient:
    """Fetch release component metadata from the Java Contrib repository."""

    REPO = "open-telemetry/opentelemetry-java-contrib"
    API_BASE = "https://api.github.com"
    RAW_BASE = "https://raw.githubusercontent.com"
    TIMEOUT = 30

    def __init__(self, github_token: str | None = None, session: requests.Session | None = None):
        """Create a client, optionally using a GitHub token and a test session."""
        self._session = session or build_session(github_token)

    def get_latest_release_tag(self) -> str | None:
        """Return the latest published release tag, or None if no release exists."""
        url = f"{self.API_BASE}/repos/{self.REPO}/releases/latest"
        try:
            response = self._session.get(url, timeout=self.TIMEOUT)
            if response.status_code == 404:
                return None
            response.raise_for_status()
            tag = response.json()["tag_name"]
            if not isinstance(tag, str) or not tag:
                raise ValueError("tag_name must be a non-empty string")
            return tag
        except requests.RequestException as e:
            raise GithubAPIError(f"Failed to fetch the latest Java Contrib release: {e}") from e
        except (KeyError, TypeError, ValueError) as e:
            raise GithubAPIError(f"Unexpected latest release response: {e}") from e

    def resolve_ref_to_sha(self, ref: str) -> str:
        """Resolve a release tag to the commit SHA it points to."""
        url = f"{self.API_BASE}/repos/{self.REPO}/commits/{ref}"
        try:
            response = self._session.get(url, timeout=self.TIMEOUT)
            response.raise_for_status()
            sha = response.json()["sha"]
            if not isinstance(sha, str) or not sha:
                raise ValueError("sha must be a non-empty string")
            return sha
        except requests.RequestException as e:
            raise GithubAPIError(f"Failed to resolve Java Contrib ref {ref!r}: {e}") from e
        except (KeyError, TypeError, ValueError) as e:
            raise GithubAPIError(f"Unexpected commit response for {ref!r}: {e}") from e

    def fetch_tree(self, sha: str) -> list[dict]:
        """Fetch the full repository tree for a release commit."""
        url = f"{self.API_BASE}/repos/{self.REPO}/git/trees/{sha}"
        try:
            response = self._session.get(url, params={"recursive": "1"}, timeout=self.TIMEOUT)
            response.raise_for_status()
            data = response.json()
            if data.get("truncated"):
                raise GithubAPIError(f"GitHub returned a truncated tree for {sha}")
            tree = data.get("tree")
            if not isinstance(tree, list):
                raise ValueError("tree must be a list")
            return tree
        except requests.RequestException as e:
            raise GithubAPIError(f"Failed to fetch Java Contrib tree for {sha}: {e}") from e
        except (AttributeError, TypeError, ValueError) as e:
            raise GithubAPIError(f"Unexpected tree response for {sha}: {e}") from e

    def fetch_raw_file(self, path: str, ref: str) -> str:
        """Fetch a text file from the Java Contrib repository at a release ref."""
        url = f"{self.RAW_BASE}/{self.REPO}/{ref}/{path}"
        try:
            response = self._session.get(url, timeout=self.TIMEOUT)
            response.raise_for_status()
            return response.text
        except requests.RequestException as e:
            raise GithubAPIError(f"Failed to fetch {path} at {ref}: {e}") from e

    def fetch_components(self, ref: str) -> list[dict]:
        """Fetch and parse each metadata.yaml file at a release ref."""
        sha = self.resolve_ref_to_sha(ref)
        tree = self.fetch_tree(sha)
        paths = sorted(
            entry["path"]
            for entry in tree
            if entry.get("type") == "blob"
            and isinstance(entry.get("path"), str)
            and PurePosixPath(entry["path"]).name == "metadata.yaml"
        )

        components = []
        for path in paths:
            metadata = yaml.safe_load(self.fetch_raw_file(path, sha))
            if not isinstance(metadata, dict):
                raise ValueError(f"Component metadata at {path} must be a YAML mapping")
            name = metadata.get("name")
            if not isinstance(name, str) or not name.strip():
                raise ValueError(f"Component metadata at {path} must include a non-empty name")
            components.append(metadata)

        return components
