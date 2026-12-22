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
import json
from pathlib import Path

import pytest
from explorer_db_builder.archive_writer import relative_files
from explorer_db_builder.change_report import (
    _CAP_LADDER,
    READERS,
    EcosystemChanges,
    _render,
    compare_ecosystem,
    main,
    render_report,
)
from explorer_db_builder.ecosystems import ECOSYSTEMS


def write_json(path: Path, document: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(document))


def write_versioned(
    root: Path,
    contents: dict[str, dict[str, str]],
    latest: str | None,
    key: str = "instrumentations",
    custom: dict[str, dict[str, str]] | None = None,
) -> Path:
    write_json(
        root / "versions-index.json",
        {"versions": [{"version": v, "is_latest": v == latest} for v in contents]},
    )
    for version, components in contents.items():
        document = {"version": version, key: components}
        if custom and version in custom:
            document["custom_instrumentations"] = custom[version]
        write_json(root / "versions" / f"{version}-index.json", document)
    return root


def write_packages(root: Path, packages: dict[str, list[tuple[str, str]]], **extra: str) -> Path:
    entries = [
        {
            "name": name,
            "version": releases[-1][0],
            "releases": [{"version": v, "hash": h} for v, h in releases],
            **extra,
        }
        for name, releases in packages.items()
    ]
    write_json(root / "index.json", {"ecosystem": "x", "packages": entries})
    return root


def write_configuration(root: Path, versions: dict[str, str], starters: tuple[str, ...] = ()) -> Path:
    write_json(
        root / "versions-index.json",
        {"versions": [{"version": v, "is_latest": False} for v in versions]},
    )
    for version, body in versions.items():
        (root / "versions").mkdir(parents=True, exist_ok=True)
        (root / "versions" / f"{version}.json").write_text(body)
    for version in starters:
        (root / "starters").mkdir(parents=True, exist_ok=True)
        (root / "starters" / f"{version}.json").write_text("{}")
    return root


def test_readers_cover_every_ecosystem():
    assert set(READERS) == set(ECOSYSTEMS)


def test_version_added_and_removed(tmp_path):
    base = write_versioned(tmp_path / "base", {"2.33.0": {"a": "1"}, "2.34.0": {"a": "1"}}, "2.34.0")
    head = write_versioned(tmp_path / "head", {"2.34.0": {"a": "1"}, "2.35.0": {"a": "1"}}, "2.35.0")

    changes = compare_ecosystem(base, head, "javaagent")

    assert changes.versions_added == ["2.35.0"]
    assert changes.versions_removed == ["2.33.0"]


def test_component_removed_from_latest(tmp_path):
    base = write_versioned(tmp_path / "base", {"0.1.0": {"core-a": "1", "contrib-foo": "2"}}, "0.1.0", "components")
    head = write_versioned(tmp_path / "head", {"0.1.0": {"core-a": "1"}}, "0.1.0", "components")

    changes = compare_ecosystem(base, head, "collector")

    assert changes.latest_removed == ["contrib-foo"]
    assert changes.latest_added == []


def test_collector_latest_takes_each_distribution_from_its_own_latest(tmp_path):
    full = {"core-a": "1", "contrib-b": "2"}
    base = write_versioned(tmp_path / "base", {"0.1.0": full}, "0.1.0", "components")
    head = write_versioned(tmp_path / "head", {"0.1.0": full, "0.1.1": {"contrib-b": "3"}}, "0.1.1", "components")
    index = json.loads((head / "versions-index.json").read_text())
    index["distributions"] = {"core": {"latest": "0.1.0"}, "contrib": {"latest": "0.1.1"}}
    write_json(head / "versions-index.json", index)

    changes = compare_ecosystem(base, head, "collector")

    assert changes.versions_added == ["0.1.1"]
    assert changes.latest_added == []
    assert changes.latest_removed == []


def test_new_latest_drops_a_component(tmp_path):
    base = write_versioned(tmp_path / "base", {"2.34.0": {"a": "1", "b": "2"}}, "2.34.0")
    head = write_versioned(tmp_path / "head", {"2.34.0": {"a": "1", "b": "2"}, "2.35.0": {"a": "1"}}, "2.35.0")

    changes = compare_ecosystem(base, head, "javaagent")

    assert changes.latest_removed == ["b"]
    assert changes.versions_added == ["2.35.0"]


def test_versions_are_listed_newest_first(tmp_path):
    versions = ["2.8.0", "2.9.0", "2.10.0", "2.11.0-rc.1", "2.11.0"]
    base = write_versioned(tmp_path / "base", {"2.8.0": {"a": "1"}}, "2.8.0")
    head = write_versioned(tmp_path / "head", {v: {"a": "1"} for v in versions}, "2.11.0")

    assert compare_ecosystem(base, head, "javaagent").versions_added == ["2.11.0", "2.11.0-rc.1", "2.10.0", "2.9.0"]


def test_package_releases_are_listed_by_package_then_newest_first(tmp_path):
    base = write_packages(tmp_path / "base", {"a": [("0.8.0", "1")], "b": [("1.0.0", "2")]})
    head = write_packages(
        tmp_path / "head",
        {
            "a": [("0.8.0", "1"), ("0.9.0", "3"), ("0.10.0", "4"), ("0.11.0rc1", "7"), ("0.11.0", "6")],
            "b": [("1.0.0", "2"), ("1.1.0", "5")],
        },
    )

    assert compare_ecosystem(base, head, "python").versions_added == [
        "a 0.11.0",
        "a 0.11.0rc1",
        "a 0.10.0",
        "a 0.9.0",
        "b 1.1.0",
    ]


def test_ruby_releases_are_ordered_as_gem_versions(tmp_path):
    base = write_packages(tmp_path / "base", {"a": [("0.9.0", "1")]})
    head = write_packages(tmp_path / "head", {"a": [("0.9.0", "1"), ("1.0.0.rc1", "2"), ("1.0.0", "3")]})

    assert compare_ecosystem(base, head, "ruby").versions_added == ["a 1.0.0", "a 1.0.0.rc1"]


def test_older_version_rewritten(tmp_path):
    base = write_versioned(tmp_path / "base", {"2.33.0": {"a": "1", "b": "2"}, "2.34.0": {"a": "1"}}, "2.34.0")
    head = write_versioned(tmp_path / "head", {"2.33.0": {"a": "9", "b": "2"}, "2.34.0": {"a": "1"}}, "2.34.0")

    changes = compare_ecosystem(base, head, "javaagent")

    assert changes.rewritten_versions == ["2.33.0"]
    assert changes.rewritten_names == ["a"]


def test_custom_instrumentations_count_as_components(tmp_path):
    base = write_versioned(tmp_path / "base", {"2.34.0": {"a": "1"}}, "2.34.0")
    head = write_versioned(
        tmp_path / "head", {"2.34.0": {"a": "1"}}, "2.34.0", custom={"2.34.0": {"external-annotations": "5"}}
    )

    changes = compare_ecosystem(base, head, "javaagent")

    assert changes.latest_added == ["external-annotations"]


def test_release_rewritten(tmp_path):
    base = write_packages(tmp_path / "base", {"pkg": [("1.0", "aaa"), ("1.1", "bbb")]})
    head = write_packages(tmp_path / "head", {"pkg": [("1.0", "zzz"), ("1.1", "bbb")]})

    changes = compare_ecosystem(base, head, "python")

    assert changes.rewritten_versions == ["pkg 1.0"]
    assert changes.rewritten_names == ["pkg"]


def test_package_entry_changed_outside_releases(tmp_path):
    base = write_packages(tmp_path / "base", {"pkg": [("1.0", "aaa")]}, description="old")
    head = write_packages(tmp_path / "head", {"pkg": [("1.0", "aaa")]}, description="new")

    changes = compare_ecosystem(base, head, "javascript")

    assert changes.packages_changed == ["pkg"]
    assert changes.rewritten_versions == []


def test_new_release_is_not_a_package_change(tmp_path):
    base = write_packages(tmp_path / "base", {"pkg": [("1.0", "aaa")]})
    head = write_packages(tmp_path / "head", {"pkg": [("1.0", "aaa"), ("1.1", "bbb")]})

    changes = compare_ecosystem(base, head, "python")

    assert changes.versions_added == ["pkg 1.1"]
    assert changes.packages_changed == []


def test_configuration_version_rewritten(tmp_path):
    base = write_configuration(tmp_path / "base", {"1.0.0": "{}", "1.1.0": '{"a": 1}'}, ("1.1.0",))
    head = write_configuration(tmp_path / "head", {"1.0.0": "{}", "1.1.0": '{"a": 2}'}, ("1.1.0", "1.2.0"))

    changes = compare_ecosystem(base, head, "configuration")

    assert changes.rewritten_versions == ["1.1.0"]
    assert changes.rewritten_names == ["versions/1.1.0.json"]
    assert changes.files_added == ["starters/1.2.0.json"]


def test_file_added_removed_changed(tmp_path):
    base = write_versioned(tmp_path / "base", {"0.1.0": {"a": "1"}}, "0.1.0", "components")
    head = write_versioned(tmp_path / "head", {"0.1.0": {"a": "1"}}, "0.1.0", "components")
    (base / "deprecations-index.json").write_text("{}")
    (base / "index.json").write_text("old")
    (head / "index.json").write_text("new")
    (head / "components" / "x").mkdir(parents=True)
    (head / "components" / "x" / "x-0123456789ab.json").write_text("{}")

    changes = compare_ecosystem(base, head, "collector")

    assert changes.files_removed == ["deprecations-index.json"]
    assert changes.files_changed == ["index.json"]
    assert changes.files_added == ["components/x/x-0123456789ab.json"]


def test_new_ecosystem(tmp_path):
    head = write_versioned(tmp_path / "head", {"2.34.0": {"a": "1"}, "2.35.0": {"a": "1"}}, "2.35.0")

    for base in (None, tmp_path / "missing"):
        changes = compare_ecosystem(base, head, "javaagent")

        assert changes.new is True
        assert changes.versions_added == ["2.35.0", "2.34.0"]
        assert changes.files_added == relative_files(head)
        assert changes.latest_added == []
        assert changes.versions_removed == []
        assert changes.rewritten_versions == []
        assert changes.files_removed == []


def test_identical_trees_are_unchanged(tmp_path):
    base = write_versioned(tmp_path / "base", {"2.34.0": {"a": "1"}}, "2.34.0")
    head = write_versioned(tmp_path / "head", {"2.34.0": {"a": "1"}}, "2.34.0")

    changes = compare_ecosystem(base, head, "javaagent")

    assert changes.unchanged is True
    assert changes.new is False
    for field in (
        "versions_added",
        "versions_removed",
        "latest_added",
        "latest_removed",
        "rewritten_versions",
        "rewritten_names",
        "packages_changed",
        "files_added",
        "files_removed",
        "files_changed",
    ):
        assert getattr(changes, field) == []


def test_missing_version_file_raises(tmp_path):
    head = write_versioned(tmp_path / "head", {"2.34.0": {"a": "1"}, "2.35.0": {"a": "1"}}, "2.35.0")
    (head / "versions" / "2.35.0-index.json").unlink()

    with pytest.raises(ValueError, match="2.35.0"):
        compare_ecosystem(None, head, "javaagent")


def test_configuration_missing_version_file_raises(tmp_path):
    head = write_configuration(tmp_path / "head", {"1.0.0": "{}"})
    (head / "versions" / "1.0.0.json").unlink()

    with pytest.raises(ValueError, match="1.0.0.json is missing"):
        compare_ecosystem(None, head, "configuration")


def test_no_latest_flag(tmp_path):
    base = write_versioned(tmp_path / "base", {"2.34.0": {"a": "1"}}, None)
    head = write_versioned(tmp_path / "head", {"2.34.0": {"a": "1"}}, None)

    changes = compare_ecosystem(base, head, "javaagent")

    assert changes.latest_added == []
    assert changes.latest_removed == []


def test_missing_head_directory_raises(tmp_path):
    with pytest.raises(ValueError, match="head"):
        compare_ecosystem(None, tmp_path / "absent", "javaagent")


def make_changes(ecosystem: str = "javaagent", **fields) -> EcosystemChanges:
    values = {
        "new": False,
        "versions_added": [],
        "versions_removed": [],
        "latest_added": [],
        "latest_removed": [],
        "rewritten_versions": [],
        "rewritten_names": [],
        "packages_changed": [],
        "files_added": [],
        "files_removed": [],
        "files_changed": [],
    }
    values.update(fields)
    return EcosystemChanges(ecosystem=ecosystem, **values)


def test_render_lists_changes_in_backticks():
    report = render_report(
        [make_changes(versions_added=["2.35.0"], latest_removed=["b"], files_changed=["index.json"])], limit=60000
    )

    assert "### javaagent" in report
    assert "- Versions added: `2.35.0`" in report
    assert "- Removed from the latest version: `b`" in report


def test_render_labels_packaged_ecosystems_by_package():
    report = render_report(
        [make_changes("javascript", latest_added=["a"], latest_removed=["b"], files_changed=["x"])], limit=60000
    )

    assert "- Packages added: `a`" in report
    assert "- Packages removed: `b`" in report
    assert "latest version" not in report


def test_render_caps_additions_and_changes_but_keeps_removals_whole():
    added = [f"1.{n}.0" for n in range(12)]
    removed = [f"0.{n}.0" for n in range(12)]
    rewritten = [f"2.{n}.0" for n in range(12)]
    report = render_report(
        [
            make_changes(
                versions_added=added,
                versions_removed=removed,
                rewritten_versions=rewritten,
                rewritten_names=["a"],
                files_changed=["x"],
            )
        ],
        60000,
    )

    lines = report.splitlines()
    assert f"- Versions added: {', '.join(f'`{v}`' for v in added[:10])} and 2 more" in lines
    assert f"- Versions removed: {', '.join(f'`{v}`' for v in removed)}" in lines
    assert f"- Existing versions rewritten: {', '.join(f'`{v}`' for v in rewritten[:10])} and 2 more (`a`)" in lines


def test_render_lists_existing_versions_rewritten():
    report = render_report(
        [make_changes(rewritten_versions=["2.1.0"], rewritten_names=["a"], files_changed=["x"])], limit=60000
    )

    assert "- Existing versions rewritten: `2.1.0` (`a`)" in report


def test_render_names_changed_files():
    report = render_report(
        [make_changes(files_changed=["versions-index.json", "global-configurations.json"])], limit=60000
    )

    assert "- Files changed: `versions-index.json`, `global-configurations.json`" in report.splitlines()


def test_render_lists_only_non_content_addressed_files():
    report = render_report(
        [make_changes(files_removed=["index.json", "instrumentations/a/a-0123456789ab.json"])], limit=60000
    )

    assert "- Files: 2 removed" in report
    assert "- Files removed: `index.json`" in report
    assert "a-0123456789ab.json" not in report


def test_render_new_ecosystem_counts_only():
    changes = make_changes(
        "python", new=True, versions_added=["a 1", "a 2"], files_added=["index.json", "x/x-0123456789ab.json", "y"]
    )

    report = render_report([changes], limit=60000)

    assert report == "### python\n\n- New ecosystem: 2 versions, 3 files"


def test_render_new_ecosystem_singular_counts():
    changes = make_changes("python", new=True, versions_added=["a 1"], files_added=["index.json"])

    assert render_report([changes], limit=60000).endswith("- New ecosystem: 1 version, 1 file")


def test_render_unchanged_line():
    report = render_report(
        [
            make_changes("collector"),
            make_changes(versions_added=["1"], files_added=["a"]),
            make_changes("configuration"),
        ],
        limit=60000,
    )

    assert report.endswith("\n\nUnchanged: `collector`, `configuration`.")


def test_render_all_unchanged():
    report = render_report([make_changes("collector"), make_changes("python")], limit=60000)

    assert report == "Unchanged: `collector`, `python`."


def test_render_markdown_characters_stay_in_backticks():
    report = render_report([make_changes(versions_added=["a_b*c|d"], files_added=["x"])], limit=60000)

    assert "`a_b*c|d`" in report


def test_render_lines_follow_the_documented_order():
    changes = make_changes(
        versions_added=["1"],
        versions_removed=["2"],
        latest_added=["3"],
        latest_removed=["4"],
        rewritten_versions=["5"],
        rewritten_names=["6"],
        packages_changed=["7"],
        files_added=["a.json"],
        files_removed=["b.json"],
        files_changed=["c.json"],
    )

    lines = render_report([changes], limit=60000).splitlines()[2:]

    assert [line.split(":")[0] for line in lines] == [
        "- Versions added",
        "- Versions removed",
        "- Added to the latest version",
        "- Removed from the latest version",
        "- Existing versions rewritten",
        "- Packages changed",
        "- Files",
        "- Files added",
        "- Files removed",
        "- Files changed",
    ]


@pytest.fixture
def oversized_changes() -> list[EcosystemChanges]:
    return [
        make_changes(
            versions_added=[f"v{n:04d}" for n in range(200)],
            versions_removed=[f"removed-{n:04d}" for n in range(200)],
            latest_added=[f"new-{n:04d}" for n in range(200)],
            latest_removed=[f"gone-{n:04d}" for n in range(200)],
            files_added=["x"],
        )
    ]


def test_every_rung_renders_shorter_than_the_one_before(oversized_changes):
    lengths = [len(_render(oversized_changes, *rung)) for rung in _CAP_LADDER]

    assert lengths == sorted(set(lengths), reverse=True)


@pytest.mark.parametrize("rung", _CAP_LADDER)
def test_render_stops_at_the_first_rung_that_fits(oversized_changes, rung):
    expected = _render(oversized_changes, *rung)

    assert render_report(oversized_changes, limit=len(expected)) == expected


def test_added_lines_cut_with_a_count_while_removals_stay_complete(oversized_changes):
    report = _render(oversized_changes, 3, None)

    assert "- Versions added: `v0000`, `v0001`, `v0002` and 197 more" in report.splitlines()
    assert all(f"`removed-{n:04d}`" in report for n in range(200))
    assert all(f"`gone-{n:04d}`" in report for n in range(200))


def test_removal_lines_cut_with_a_count_at_the_last_rung(oversized_changes):
    lines = _render(oversized_changes, 3, 3).splitlines()

    assert "- Versions removed: `removed-0000`, `removed-0001`, `removed-0002` and 197 more" in lines


def test_render_hard_cut_applies_after_the_last_rung(oversized_changes):
    limit = len(_render(oversized_changes, 3, 3)) - 5

    assert render_report(oversized_changes, limit=limit) == _render(oversized_changes, 3, 3)[:limit]


def test_main_writes_report(tmp_path):
    write_versioned(tmp_path / "base" / "javaagent", {"2.34.0": {"a": "1"}}, "2.34.0")
    write_versioned(tmp_path / "head" / "javaagent", {"2.34.0": {"a": "1"}, "2.35.0": {"a": "1"}}, "2.35.0")
    output = tmp_path / "report.md"

    code = main(
        [
            "--base", str(tmp_path / "base"),
            "--head", str(tmp_path / "head"),
            "--ecosystems", "javaagent",
            "--output", str(output),
        ]
    )  # fmt: skip

    assert code == 0
    assert "### javaagent" in output.read_text()


def test_main_rejects_unknown_ecosystem(tmp_path):
    output = tmp_path / "report.md"

    code = main(["--base", str(tmp_path), "--head", str(tmp_path), "--ecosystems", "ruby", "--output", str(output)])

    assert code == 1
    assert not output.exists()


def test_main_rejects_missing_head(tmp_path):
    output = tmp_path / "report.md"

    code = main(
        [
            "--base",
            str(tmp_path),
            "--head",
            str(tmp_path / "head"),
            "--ecosystems",
            "javaagent",
            "--output",
            str(output),
        ]
    )

    assert code == 1
    assert not output.exists()


def test_main_reports_missing_base_as_new(tmp_path):
    write_versioned(tmp_path / "head" / "javaagent", {"2.35.0": {"a": "1"}}, "2.35.0")
    output = tmp_path / "report.md"

    code = main(
        [
            "--base",
            str(tmp_path / "base"),
            "--head",
            str(tmp_path / "head"),
            "--ecosystems",
            "javaagent",
            "--output",
            str(output),
        ]
    )

    assert code == 0
    assert "- New ecosystem: 1 version, 2 files" in output.read_text()
