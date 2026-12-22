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
"""Reads gem metadata out of a gemspec without running it.

A gemspec is Ruby code, but the upstream ones assign the fields we need as plain string literals. A
field written any other way is never guessed at.
"""

import logging
import re

logger = logging.getLogger(__name__)

TYPE_BY_PREFIX = {
    "exporter-": "exporter",
    "instrumentation-": "instrumentation",
    "processor-": "processor",
    "propagator-": "propagator",
    "resource-detector-": "resource-detector",
    "sampler-": "sampler",
}
TYPE_BY_NAME = {
    "api": "api",
    "logs-api": "api",
    "metrics-api": "api",
    "sdk": "sdk",
    "logs-sdk": "sdk",
    "metrics-sdk": "sdk",
    "sdk-experimental": "sdk",
}
DEFAULT_TYPE = "utility"

_LITERAL_RE = re.compile(r"""^(?:'(?P<single>[^'\\]*)'|"(?P<double>[^"\\#]*)")(?:\.freeze)?\s*(?:#.*)?$""")


class GemspecError(ValueError):
    """A gemspec is missing a field, or writes it in a form we don't read."""


def component_type(gem_name: str) -> str:
    """Classify a gem by its name, which is the only place upstream records what it is."""
    short_name = gem_name.removeprefix("opentelemetry-")
    for prefix, kind in TYPE_BY_PREFIX.items():
        if short_name.startswith(prefix):
            return kind
    return TYPE_BY_NAME.get(short_name, DEFAULT_TYPE)


def _read_string(text: str, field: str) -> str | None:
    match = re.search(rf"^[ \t]*\w+\.{field}[ \t]*=[ \t]*(.*?)[ \t]*$", text, re.MULTILINE)
    if match is None:
        return None
    literal = _LITERAL_RE.match(match[1])
    if literal is None:
        raise GemspecError(f"{field} is not a plain string: {match[1]}")
    return (literal["single"] if literal["single"] is not None else literal["double"]).strip()


def parse_gemspec(text: str, gem_name: str) -> dict[str, str]:
    """
    Extract metadata from gemspec source.

    The summary is used as the description: every gem has one, while some have no description or a
    less useful one.

    Args:
        text: Gemspec source
        gem_name: Name the gemspec is expected to declare

    Returns:
        name, description, component_type and, when readable, required_ruby_version

    Raises:
        GemspecError: If a required field is missing or unreadable, or the name doesn't match
    """
    name = _read_string(text, "name")
    if name != gem_name:
        raise GemspecError(f"expected name {gem_name!r}, found {name!r}")

    summary = _read_string(text, "summary")
    if not summary:
        raise GemspecError("summary is missing")

    data = {"name": gem_name, "description": summary, "component_type": component_type(gem_name)}
    try:
        required_ruby_version = _read_string(text, "required_ruby_version")
    except GemspecError as e:
        # Some releases read it from a shared file. Not worth losing the gem over.
        logger.warning("%s: %s", gem_name, e)
        required_ruby_version = None
    if required_ruby_version:
        data["required_ruby_version"] = required_ruby_version
    return data
