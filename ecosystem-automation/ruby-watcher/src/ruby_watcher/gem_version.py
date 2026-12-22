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
"""Ordering for RubyGems version strings."""

import re

_SEGMENT_RE = re.compile(r"\d+|[a-zA-Z]+")


def is_prerelease(version: str) -> bool:
    """RubyGems treats any version containing a letter as a prerelease, e.g. 1.0.0.rc1."""
    return any(char.isalpha() for char in version)


def _strip_zeros(segments: list[tuple[int, int, str]]) -> None:
    while segments and segments[-1] == (1, 0, ""):
        segments.pop()


def gem_version_key(version: str) -> tuple[tuple[int, int, str], ...]:
    """
    Sort key that orders versions the way Gem::Version does.

    Letters sort below numbers, and a missing segment counts as zero, so
    1.0.0.rc1 < 1.0.0 < 1.0.1. semantic_version can't be used: it rejects 1.0.0.rc1.

    Raises:
        ValueError: If the string doesn't start with a number
    """
    if not version[:1].isdigit():
        raise ValueError(f"Not a gem version: {version!r}")

    segments: list[tuple[int, int, str]] = []
    for segment in _SEGMENT_RE.findall(version):
        if segment.isdigit():
            segments.append((1, int(segment), ""))
        else:
            _strip_zeros(segments)
            segments.append((0, 0, segment))
    _strip_zeros(segments)
    # Stands in for the endless zeros of a shorter version, which outrank a letter but not a number.
    return (*segments, (1, 0, ""))
