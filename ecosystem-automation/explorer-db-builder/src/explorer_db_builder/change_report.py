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
"""Compare two generated database trees and write the change report for the nightly pull request."""

import argparse
import hashlib
import json
import logging
import re
import sys
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from functools import partial
from pathlib import Path
from typing import Any

from packaging.version import Version as Pep440Version
from ruby_watcher.gem_version import gem_version_key
from semantic_version import Version as SemVer

from explorer_db_builder.archive_writer import relative_files
from explorer_db_builder.ecosystems import ECOSYSTEMS

logger = logging.getLogger(__name__)

CONTENT_ADDRESSED = re.compile(r"-[0-9a-f]{12}\.[a-z]+$")


@dataclass(frozen=True)
class Snapshot:
    """What one ecosystem tree says about its versions and their contents.

    Attributes:
        versions: Every version the tree lists. Packaged ecosystems use "<package> <version>".
        latest: Component names in the latest version; empty when nothing is flagged latest.
        contents: Per version, component or file name mapped to its content hash.
        packages: Packaged ecosystems only; package name to its index entry without "releases"
            and "version", serialized canonically.
    """

    versions: frozenset[str]
    latest: frozenset[str]
    contents: dict[str, dict[str, str]]
    packages: dict[str, str]


@dataclass(frozen=True)
class EcosystemChanges:
    """Differences between the base and head tree of one ecosystem. All lists are sorted, versions newest first."""

    ecosystem: str
    new: bool
    versions_added: list[str]
    versions_removed: list[str]
    latest_added: list[str]
    latest_removed: list[str]
    rewritten_versions: list[str]
    rewritten_names: list[str]
    packages_changed: list[str]
    files_added: list[str]
    files_removed: list[str]
    files_changed: list[str]

    @property
    def unchanged(self) -> bool:
        """True when no file differs."""
        return not (self.files_added or self.files_removed or self.files_changed)


def _load_json(path: Path) -> dict:
    try:
        return json.loads(path.read_text())
    except FileNotFoundError as error:
        raise ValueError(f"{path} is missing") from error


def _read_versioned(directory: Path, component_keys: tuple[str, ...]) -> Snapshot:
    index = _load_json(directory / "versions-index.json")
    entries = index["versions"]
    versions = frozenset(entry["version"] for entry in entries)
    contents: dict[str, dict[str, str]] = {}
    for version in versions:
        document = _load_json(directory / "versions" / f"{version}-index.json")
        contents[version] = {name: hash_ for key in component_keys for name, hash_ in document.get(key, {}).items()}
    if distributions := index.get("distributions"):
        latest = frozenset(
            name
            for distribution, entry in distributions.items()
            for name in contents[entry["latest"]]
            if name.startswith(f"{distribution}-")
        )
    else:
        latest_version = next((entry["version"] for entry in entries if entry.get("is_latest")), None)
        latest = frozenset(contents[latest_version]) if latest_version else frozenset()
    return Snapshot(versions, latest, contents, {})


# Derived from the releases, so a new release is not also a package change.
_RELEASE_DERIVED = ("releases", "version")


def _read_packages(directory: Path) -> Snapshot:
    contents: dict[str, dict[str, str]] = {}
    packages: dict[str, str] = {}
    for entry in _load_json(directory / "index.json")["packages"]:
        name = entry["name"]
        for release in entry["releases"]:
            contents[f"{name} {release['version']}"] = {name: release["hash"]}
        packages[name] = json.dumps({k: v for k, v in entry.items() if k not in _RELEASE_DERIVED}, sort_keys=True)
    return Snapshot(frozenset(contents), frozenset(packages), contents, packages)


def _read_configuration(directory: Path) -> Snapshot:
    versions = frozenset(entry["version"] for entry in _load_json(directory / "versions-index.json")["versions"])
    contents: dict[str, dict[str, str]] = {}
    for version in versions:
        required = directory / "versions" / f"{version}.json"
        if not required.is_file():
            raise ValueError(f"{required} is missing")
        paths = [required, directory / "starters" / f"{version}.json"]
        contents[version] = {
            path.relative_to(directory).as_posix(): hashlib.sha256(path.read_bytes()).hexdigest()
            for path in paths
            if path.is_file()
        }
    return Snapshot(versions, frozenset(), contents, {})


READERS: dict[str, Callable[[Path], Snapshot]] = {
    "javaagent": partial(_read_versioned, component_keys=("instrumentations", "custom_instrumentations")),
    "collector": partial(_read_versioned, component_keys=("components",)),
    "javascript": _read_packages,
    "python": _read_packages,
    "ruby": _read_packages,
    "configuration": _read_configuration,
}


# Ecosystems whose versions are not SemVer.
VERSION_KEYS: dict[str, Callable[[str], Any]] = {"python": Pep440Version, "ruby": gem_version_key}


def read_snapshot(directory: Path, ecosystem: str) -> Snapshot:
    """Read one ecosystem tree into a Snapshot.

    Raises:
        ValueError: If the ecosystem is unknown, or an index lists a version whose file is absent.
    """
    if ecosystem not in READERS:
        raise ValueError(f"Unknown ecosystem {ecosystem!r}; expected one of {', '.join(ECOSYSTEMS)}")
    return READERS[ecosystem](directory)


def _newest_first(versions: Iterable[str], ecosystem: str) -> list[str]:
    parse = VERSION_KEYS.get(ecosystem, SemVer)
    by_version = sorted(versions, key=lambda version: parse(version.rpartition(" ")[2]), reverse=True)
    return sorted(by_version, key=lambda version: version.rpartition(" ")[0])


def _changed_names(base: dict[str, str], head: dict[str, str]) -> set[str]:
    return {name for name in base.keys() | head.keys() if base.get(name) != head.get(name)}


def _changed_files(base: Path, head: Path, common: set[str]) -> list[str]:
    return sorted(name for name in common if (base / name).read_bytes() != (head / name).read_bytes())


def compare_ecosystem(base: Path | None, head: Path, ecosystem: str) -> EcosystemChanges:
    """Compare an ecosystem's tree on main (base) with the freshly built one (head).

    Args:
        base: Tree main pins, or None when main does not pin this ecosystem yet.
        head: Freshly built tree.
        ecosystem: One of ECOSYSTEMS.

    Returns:
        The changes. When base is None or absent every head version and file counts as added.

    Raises:
        ValueError: If head is not a directory, or a tree is internally inconsistent.
    """
    if not head.is_dir():
        raise ValueError(f"head {head} is not a directory")
    head_snapshot = read_snapshot(head, ecosystem)
    head_files = relative_files(head)
    if base is None or not base.is_dir():
        return EcosystemChanges(
            ecosystem=ecosystem,
            new=True,
            versions_added=_newest_first(head_snapshot.versions, ecosystem),
            versions_removed=[],
            latest_added=[],
            latest_removed=[],
            rewritten_versions=[],
            rewritten_names=[],
            packages_changed=[],
            files_added=head_files,
            files_removed=[],
            files_changed=[],
        )

    base_snapshot = read_snapshot(base, ecosystem)
    base_files = relative_files(base)
    rewritten = _newest_first(
        (
            version
            for version in base_snapshot.versions & head_snapshot.versions
            if base_snapshot.contents[version] != head_snapshot.contents[version]
        ),
        ecosystem,
    )
    rewritten_names: set[str] = set()
    for version in rewritten:
        rewritten_names |= _changed_names(base_snapshot.contents[version], head_snapshot.contents[version])

    return EcosystemChanges(
        ecosystem=ecosystem,
        new=False,
        versions_added=_newest_first(head_snapshot.versions - base_snapshot.versions, ecosystem),
        versions_removed=_newest_first(base_snapshot.versions - head_snapshot.versions, ecosystem),
        latest_added=sorted(head_snapshot.latest - base_snapshot.latest),
        latest_removed=sorted(base_snapshot.latest - head_snapshot.latest),
        rewritten_versions=rewritten,
        rewritten_names=sorted(rewritten_names),
        packages_changed=sorted(
            name
            for name in base_snapshot.packages.keys() & head_snapshot.packages.keys()
            if base_snapshot.packages[name] != head_snapshot.packages[name]
        ),
        files_added=sorted(set(head_files) - set(base_files)),
        files_removed=sorted(set(base_files) - set(head_files)),
        files_changed=_changed_files(base, head, set(base_files) & set(head_files)),
    )


# Each rung is (cap, removal cap); None keeps a list whole. Removals shrink last.
_CAP_LADDER: tuple[tuple[int | None, int | None], ...] = (
    (10, None),
    (3, None),
    (3, 50),
    (3, 10),
    (3, 3),
)


def _names(names: list[str], cap: int | None) -> str:
    shown = names if cap is None else names[:cap]
    text = ", ".join(f"`{name}`" for name in shown)
    if len(shown) < len(names):
        text += f" and {len(names) - len(shown)} more"
    return text


def _file_counts(changes: EcosystemChanges) -> str:
    parts = [
        f"{len(files)} {label}"
        for files, label in (
            (changes.files_added, "added"),
            (changes.files_removed, "removed"),
            (changes.files_changed, "changed"),
        )
        if files
    ]
    return ", ".join(parts)


def _count(number: int, noun: str) -> str:
    return f"{number} {noun}" if number == 1 else f"{number} {noun}s"


def _section(changes: EcosystemChanges, cap: int | None, removal_cap: int | None) -> str:
    lines = [f"### {changes.ecosystem}", ""]
    if changes.new:
        versions = _count(len(changes.versions_added), "version")
        lines.append(f"- New ecosystem: {versions}, {_count(len(changes.files_added), 'file')}")
        return "\n".join(lines)

    def hand_edited(files: list[str]) -> list[str]:
        return [name for name in files if not CONTENT_ADDRESSED.search(name)]

    packaged = READERS[changes.ecosystem] is _read_packages
    for label, names, limit in (
        ("Versions added", changes.versions_added, cap),
        ("Versions removed", changes.versions_removed, removal_cap),
        ("Packages added" if packaged else "Added to the latest version", changes.latest_added, cap),
        ("Packages removed" if packaged else "Removed from the latest version", changes.latest_removed, removal_cap),
    ):
        if names:
            lines.append(f"- {label}: {_names(names, limit)}")
    if changes.rewritten_versions:
        lines.append(
            f"- Existing versions rewritten: {_names(changes.rewritten_versions, cap)} "
            f"({_names(changes.rewritten_names, cap)})"
        )
    if changes.packages_changed:
        lines.append(f"- Packages changed: {_names(changes.packages_changed, cap)}")
    if counts := _file_counts(changes):
        lines.append(f"- Files: {counts}")
    for label, files, limit in (
        ("Files added", hand_edited(changes.files_added), cap),
        ("Files removed", hand_edited(changes.files_removed), removal_cap),
        ("Files changed", changes.files_changed, cap),
    ):
        if files:
            lines.append(f"- {label}: {_names(files, limit)}")
    return "\n".join(lines)


def _render(changes: list[EcosystemChanges], cap: int | None, removal_cap: int | None) -> str:
    blocks = [_section(entry, cap, removal_cap) for entry in changes if not entry.unchanged]
    unchanged = [entry.ecosystem for entry in changes if entry.unchanged]
    if unchanged:
        blocks.append(f"Unchanged: {_names(unchanged, None)}.")
    return "\n\n".join(blocks)


def render_report(changes: list[EcosystemChanges], limit: int) -> str:
    """Render the changes as Markdown, shrinking the lists until the text fits in limit.

    Args:
        changes: One entry per ecosystem, in the order to show them.
        limit: Maximum length of the returned text.

    Returns:
        One section per changed ecosystem and a closing line naming the unchanged ones.
    """
    for cap, removal_cap in _CAP_LADDER:
        report = _render(changes, cap, removal_cap)
        if len(report) <= limit:
            return report
    return report[:limit]


def main(argv: list[str] | None = None) -> int:
    """Write the change report for the nightly pull request body."""
    parser = argparse.ArgumentParser(description="Report what changed between two generated database trees")
    parser.add_argument("--base", required=True, help="Directory holding the ecosystem trees main pins")
    parser.add_argument("--head", required=True, help="Directory holding the freshly built ecosystem trees")
    parser.add_argument("--ecosystems", required=True, nargs="+")
    parser.add_argument("--output", required=True)
    parser.add_argument("--limit", type=int, default=60000)
    args = parser.parse_args(argv)

    unknown = [name for name in args.ecosystems if name not in ECOSYSTEMS]
    if unknown:
        logger.error(f"❌ Unknown ecosystem {unknown[0]!r}; expected one of {', '.join(ECOSYSTEMS)}")
        return 1

    try:
        changes = [compare_ecosystem(Path(args.base) / name, Path(args.head) / name, name) for name in args.ecosystems]
        report = render_report(changes, args.limit)
        Path(args.output).write_text(report + "\n")
    except (ValueError, OSError) as error:
        logger.error(f"❌ {error}")
        return 1
    return 0


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    sys.exit(main())
