#!/usr/bin/env python3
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
"""Analyze the diff produced by a Build Explorer Database run.

Companion to the ``database-build-review`` skill. Diffs two copies of the content-addressed
database, each a directory that holds the ecosystem directories. It reads the
``versions/<v>-index.json`` manifests, or ``index.json`` for javascript (the source of truth for
which blob each version uses), and reports:

* versions added / removed
* per-component hash churn, split into NEW-VERSION blobs vs HISTORICAL REWRITES (a version that
  already existed on base now points at a different blob) -- the number to scrutinize
* field-level diffs of the historical rewrites, GROUPED by identical change, so a normalization
  cascade shows up as one group covering N (component, version) pairs
* orphaned blobs: content files present on the head side but no longer referenced by any manifest
  (expected leftovers of incremental add-only writes, but a *referenced* blob going missing is a bug)

Only the content-addressed ecosystems (``javaagent``, ``collector``, ``javascript``) are supported;
``configuration`` is a schema tree, not per-component content-addressed -- review its diff directly.
javascript has no per-version manifests: ``index.json`` lists every release with its hash, so its
"versions" are read from there as ``<package>-<version>``.

SKILL.md shows how to download the two copies.

Example:
    python diff_build_pr.py --ecosystem javaagent --base-dir base/public/data --head-dir head/public/data
"""

import argparse
import difflib
import json
import re
import sys
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path

# Per-ecosystem layout: which manifest keys hold the {component: hash} maps, and where blobs live.
ECOSYSTEMS = {
    "javaagent": {"map_keys": ["instrumentations", "custom_instrumentations"], "content_subdir": "instrumentations"},
    "collector": {"map_keys": ["components"], "content_subdir": "components"},
    # Packages version independently and there are no versions/ manifests: index.json lists each
    # package's releases as {version, hash}. Each release is keyed as <package>-<version>, or
    # same-version packages would overwrite each other.
    "javascript": {"map_keys": ["packages"], "content_subdir": "packages", "releases_in_index": True},
}


def read_text(path: Path) -> str | None:
    """Return the contents of ``path``, or None if there is no such file."""
    return path.read_text(encoding="utf-8") if path.is_file() else None


def sanitize(name: str) -> str:
    """Mirror DatabaseWriter._sanitize_name so referenced-blob paths match on-disk filenames."""
    return re.sub(r"[^a-zA-Z0-9._\-]", "_", name)


# A manifest can spread component names across several sections (javaagent uses both
# ``instrumentations`` and ``custom_instrumentations``). Those sections share one on-disk namespace,
# so a name could in principle appear in more than one — a plain merge would let one section
# silently overwrite the other and hide its churn. We namespace the in-memory keys by section to
# keep every (section, name) pair distinct, and strip the namespace back off when resolving the
# on-disk blob path or presenting a component to the reader.
_NS_SEP = "\x1f"  # ASCII unit separator: never appears in a component name.


def _bare_component(component: str) -> str:
    """Strip the manifest-section namespace that load_manifests() prepends to each key."""
    return component.rsplit(_NS_SEP, 1)[-1]


def load_index_releases(data_dir: Path, ecosystem: str) -> dict[str, dict[str, str]]:
    """Return {<package>-<version>: {namespaced package: hash}} from ``index.json``."""
    raw = read_text(data_dir / ecosystem / "index.json")
    if raw is None:
        return {}
    section = ECOSYSTEMS[ecosystem]["map_keys"][0]
    manifests: dict[str, dict[str, str]] = {}
    for package in json.loads(raw).get("packages") or []:
        name = package["name"]
        for release in package.get("releases") or []:
            manifests[f"{name}-{release['version']}"] = {f"{section}{_NS_SEP}{name}": release["hash"]}
    return manifests


def load_manifests(data_dir: Path, ecosystem: str) -> dict[str, dict[str, str]]:
    """Return {version: {section-namespaced component: hash}} for every manifest in ``data_dir``."""
    if ECOSYSTEMS[ecosystem].get("releases_in_index"):
        return load_index_releases(data_dir, ecosystem)

    map_keys = ECOSYSTEMS[ecosystem]["map_keys"]
    manifests: dict[str, dict[str, str]] = {}
    for path in sorted((data_dir / ecosystem / "versions").glob("*-index.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        version = data.get("version") or path.name.removesuffix("-index.json")
        combined: dict[str, str] = {}
        for key in map_keys:
            for name, digest in (data.get(key) or {}).items():
                combined[f"{key}{_NS_SEP}{name}"] = digest
        manifests[version] = combined
    return manifests


@dataclass
class Report:
    new_versions: list[str] = field(default_factory=list)
    removed_versions: list[str] = field(default_factory=list)
    # (component, version) -> (old_hash, new_hash)
    historical_rewrites: dict[tuple[str, str], tuple[str, str]] = field(default_factory=dict)
    # (component, version) -> hash, for components newly added to a pre-existing version
    added_to_existing: dict[tuple[str, str], str] = field(default_factory=dict)
    new_version_blob_count: int = 0


def compare(base: dict[str, dict[str, str]], head: dict[str, dict[str, str]]) -> Report:
    """Diff two {version: {component: hash}} maps into a Report."""
    report = Report()
    report.new_versions = sorted(set(head) - set(base))
    report.removed_versions = sorted(set(base) - set(head))

    # New versions mostly point at blobs that already exist (unchanged components, or javascript
    # releases that only bumped the version), so count distinct blobs base doesn't reference.
    base_refs = {(component, digest) for manifest in base.values() for component, digest in manifest.items()}
    new_refs = {(component, digest) for version in report.new_versions for component, digest in head[version].items()}
    report.new_version_blob_count = len(new_refs - base_refs)

    for version in sorted(set(base) & set(head)):
        base_map, head_map = base[version], head[version]
        for component, new_hash in head_map.items():
            old_hash = base_map.get(component)
            if old_hash is None:
                report.added_to_existing[(component, version)] = new_hash
            elif old_hash != new_hash:
                report.historical_rewrites[(component, version)] = (old_hash, new_hash)
    return report


def blob_path(ecosystem: str, component: str, digest: str) -> str:
    """Path of a component's blob, relative to the data directory."""
    subdir = ECOSYSTEMS[ecosystem]["content_subdir"]
    safe = sanitize(_bare_component(component))
    return f"{ecosystem}/{subdir}/{safe}/{safe}-{digest}.json"


def field_diff(ecosystem: str, component: str, old_hash: str, new_hash: str, base_dir: Path, head_dir: Path) -> str:
    """Unified diff of a component's blob between the old and new hash. Empty string if unreadable."""
    old = read_text(base_dir / blob_path(ecosystem, component, old_hash))
    new = read_text(head_dir / blob_path(ecosystem, component, new_hash))
    if old is None or new is None:
        return ""
    diff_lines = [
        line
        for line in difflib.unified_diff(old.splitlines(), new.splitlines(), lineterm="", n=0)
        if line.startswith(("+", "-")) and not line.startswith(("+++", "---"))
    ]
    return "\n".join(diff_lines)


def referenced_blobs(manifests: dict[str, dict[str, str]], ecosystem: str) -> set[str]:
    """All blob paths referenced by any manifest."""
    refs: set[str] = set()
    for components in manifests.values():
        for component, digest in components.items():
            refs.add(blob_path(ecosystem, component, digest))
    return refs


def on_disk_blobs(data_dir: Path, ecosystem: str) -> set[str]:
    """All component blob files present in ``data_dir``."""
    content_dir = data_dir / ecosystem / ECOSYSTEMS[ecosystem]["content_subdir"]
    return {path.relative_to(data_dir).as_posix() for path in content_dir.rglob("*.json")}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--ecosystem", choices=sorted(ECOSYSTEMS), default="javaagent")
    parser.add_argument("--base-dir", required=True, type=Path, help="Data directory to compare against")
    parser.add_argument("--head-dir", required=True, type=Path, help="Data directory to review")
    parser.add_argument("--max-groups", type=int, default=20, help="Max change-groups to print (default: 20)")
    parser.add_argument(
        "--samples", type=int, default=3, help="Sample (component, version) pairs per group (default: 3)"
    )
    args = parser.parse_args()

    base, head = args.base_dir, args.head_dir
    for data_dir in (base, head):
        if not data_dir.is_dir():
            print(f"{data_dir} is not a directory.", file=sys.stderr)
            return 2
    # An ecosystem missing on one side was added or removed.
    if not any((data_dir / args.ecosystem).is_dir() for data_dir in (base, head)):
        print(f"No {args.ecosystem} data on either side.", file=sys.stderr)
        return 2

    print(f"Ecosystem : {args.ecosystem}")
    print(f"Base      : {base}")
    print(f"Head      : {head}")
    print("=" * 78)

    base_manifests = load_manifests(base, args.ecosystem)
    head_manifests = load_manifests(head, args.ecosystem)
    report = compare(base_manifests, head_manifests)

    print("\n## Versions")
    print(f"  new versions     : {report.new_versions or '(none)'}")
    print(f"  removed versions : {report.removed_versions or '(none)'}")
    print(f"  new-version blobs : {report.new_version_blob_count} (expected additions for a release bump)")

    print("\n## Churn on pre-existing versions (the number to scrutinize)")
    print(f"  historical rewrites   : {len(report.historical_rewrites)} (component, version) pairs")
    print(f"  components added to    : {len(report.added_to_existing)} pre-existing versions (backfill?)")
    rewrite_components = sorted({c for (c, _v) in report.historical_rewrites})
    print(f"  distinct components rewritten: {len(rewrite_components)}")

    # Group historical rewrites by identical field-level diff.
    groups: dict[str, list[tuple[str, str]]] = defaultdict(list)
    for (component, version), (old_hash, new_hash) in report.historical_rewrites.items():
        diff = field_diff(args.ecosystem, component, old_hash, new_hash, base, head)
        groups[diff].append((component, version))

    print(f"\n## Field-level change groups ({len(groups)} distinct changes)")
    for diff, pairs in sorted(groups.items(), key=lambda kv: len(kv[1]), reverse=True)[: args.max_groups]:
        print("\n" + "-" * 78)
        print(f"[{len(pairs)} (component, version) pairs]")
        samples = sorted(pairs)[: args.samples]
        print(
            "  e.g. "
            + ", ".join(f"{_bare_component(c)}@{v}" for c, v in samples)
            + (" ..." if len(pairs) > len(samples) else "")
        )
        if diff:
            for line in diff.splitlines():
                print("    " + line)
        else:
            print("    (blob missing on one side; inspect manually)")
    if len(groups) > args.max_groups:
        print(f"\n  ... {len(groups) - args.max_groups} more groups (raise --max-groups to see them)")

    # Orphans: blobs on disk (head) not referenced by any head manifest.
    disk = on_disk_blobs(head, args.ecosystem)
    referenced = referenced_blobs(head_manifests, args.ecosystem)
    orphans = sorted(disk - referenced)
    missing = sorted(referenced - disk)
    print("\n## Orphans and integrity")
    print(f"  orphaned blobs (on disk, unreferenced): {len(orphans)}")
    for path in orphans[:20]:
        print(f"    {path}")
    if len(orphans) > 20:
        print(f"    ... {len(orphans) - 20} more")
    print(f"  MISSING referenced blobs (bug if > 0)  : {len(missing)}")
    for path in missing[:20]:
        print(f"    !! {path}")

    print("\n" + "=" * 78)
    verdict = (
        "clean release bump"
        if not report.historical_rewrites
        else "historical rewrites present -- classify each group (see skill step 3)"
    )
    print(
        f"Summary: {len(report.new_versions)} new version(s), {len(report.historical_rewrites)} historical rewrite(s) "
        f"in {len(groups)} change group(s), {len(orphans)} orphan(s). -> {verdict}"
    )
    if missing:
        print("WARNING: referenced blobs are missing from the tree -- investigate before merging.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
