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
"""Tests for pinned Browser conformance loading and JavaScript DB integration."""

import hashlib
import json
from pathlib import Path

import pytest
import yaml
from explorer_db_builder.javascript_builder import run_javascript_builder
from explorer_db_builder.javascript_database_writer import JavascriptDatabaseWriter
from js_instrumentation_watcher.inventory_manager import InventoryManager

REPO_ROOT = Path(__file__).resolve().parents[3]


def _browser_release(version: str, **extra) -> dict:
    return {
        "name": "browser-instrumentation",
        "npm_package": "@opentelemetry/browser-instrumentation",
        "version": version,
        "description": "OpenTelemetry browser instrumentations.",
        "repository": "open-telemetry/opentelemetry-browser",
        "source_path": "packages/instrumentation",
        "platform": "browser",
        "in_auto_instrumentations_node": False,
        "modules": [
            {
                "name": "console",
                "import_path": "@opentelemetry/browser-instrumentation/experimental/console",
                "source_path": "packages/instrumentation/src/console",
            }
        ],
        **extra,
    }


def _write_conformance_fixture(conformance_dir: Path, report: dict, source_overrides: dict | None = None) -> None:
    conformance_dir.mkdir(parents=True, exist_ok=True)
    raw = json.dumps(report, indent=2).encode("utf-8")
    (conformance_dir / "report.json").write_bytes(raw)
    source = {
        "repository": "open-telemetry/semantic-conventions-conformance",
        "revision": "8ab2635b4dfbf3470016f2a4fcb85c35f7630565",
        "report_path": "docs/data/conformance.json",
        "schema_version": 1,
        "digest": f"sha256:{hashlib.sha256(raw).hexdigest()}",
    }
    if source_overrides:
        source.update(source_overrides)
    (conformance_dir / "source.yaml").write_text(yaml.safe_dump(source, sort_keys=False), encoding="utf-8")


def _sample_report(*, shuffled: bool = False) -> dict:
    signals = [
        {
            "name": "browser.web_vital",
            "type": "event",
            "coverage": {
                "recommended": {"declared": 2, "emitted": 2},
                "required": {"declared": 4, "emitted": 4},
            },
            "emitted": ["browser.web_vital.value", "browser.web_vital.name"]
            if shuffled
            else ["browser.web_vital.name", "browser.web_vital.value"],
            "missing": [],
        },
        {
            "name": "exception",
            "type": "event",
            "coverage": {
                "recommended": {"declared": 2, "emitted": 1},
                "conditionally_required_conditional": {"declared": 2, "emitted": 2},
            },
            "emitted": ["exception.type", "exception.message"] if shuffled else ["exception.message", "exception.type"],
            "missing": ["exception.escaped"],
        },
    ]
    if shuffled:
        signals = list(reversed(signals))
    findings = [
        {
            "id": "missing_event",
            "signal_type": "log",
            "signal_name": "browser.console",
            "message": "Event 'browser.console' does not exist in the registry.",
        },
        {
            "id": "instrumentation_scope_schema_url_missing",
            "signal_type": "instrumentation_scope",
            "signal_name": "@opentelemetry/browser-instrumentation/console",
            "message": "Scope missing schema_url.",
            "context": {"actual": None, "expected": {"present": True}},
        },
    ]
    if not shuffled:
        findings = list(reversed(findings))
    return {
        "schema_version": 1,
        "domains": {
            "http-conformance": {
                "registry_repo": "open-telemetry/semantic-conventions",
                "registry_ref": "v1.45.0",
                "registry_dir": "model",
            }
        },
        "targets": [
            {
                "id": "browser/js/chrome/opentelemetry-browser-instrumentation",
                "path": "scenarios/browser/js/chrome/opentelemetry-browser-instrumentation",
                "domain": "browser",
                "language": "js",
                "instrumentation_library": "@opentelemetry/browser-instrumentation",
                "instrumented_library": "chrome",
                "runner": "http-conformance",
                "scenario_classes": ["web_vitals", "console", "errors"]
                if shuffled
                else ["console", "errors", "web_vitals"],
                "summary": {
                    "findings": 2,
                    "required": {"declared": 4, "emitted": 4},
                    "recommended": {"declared": 4, "emitted": 3},
                },
                "signals": signals,
                "findings": findings,
            }
        ],
    }


def _registry_with_browser(tmp_path: Path) -> InventoryManager:
    manager = InventoryManager(registry_dir=str(tmp_path / "registry"))
    manager.save("browser-instrumentation", "0.12.1", _browser_release("0.12.1"))
    manager.save("browser-instrumentation", "0.13.0", _browser_release("0.13.0"))
    manager.save(
        "instrumentation-express",
        "0.52.0",
        {
            "name": "instrumentation-express",
            "npm_package": "@opentelemetry/instrumentation-express",
            "version": "0.52.0",
            "description": "Express instrumentation",
            "repository": "open-telemetry/opentelemetry-js-contrib",
            "in_auto_instrumentations_node": True,
        },
    )
    return manager


def test_writes_unversioned_browser_conformance_without_changing_release_hashes(tmp_path):
    registry = _registry_with_browser(tmp_path)
    without_writer = JavascriptDatabaseWriter(str(tmp_path / "db-without"))
    assert (
        run_javascript_builder(
            inventory_manager=registry,
            db_writer=without_writer,
            conformance_dir=tmp_path / "missing-conformance",
        )
        == 0
    )
    without_index = json.loads((without_writer.database_dir / "index.json").read_text())
    without_browser = next(p for p in without_index["packages"] if p["name"] == "browser-instrumentation")
    assert "conformance" not in without_browser
    assert sorted(p.name for p in without_writer.database_dir.iterdir()) == ["index.json", "packages"]

    conformance_dir = tmp_path / "conformance"
    _write_conformance_fixture(conformance_dir, _sample_report())
    with_writer = JavascriptDatabaseWriter(str(tmp_path / "db-with"))
    assert (
        run_javascript_builder(
            inventory_manager=registry,
            db_writer=with_writer,
            conformance_dir=conformance_dir,
        )
        == 0
    )

    with_index = json.loads((with_writer.database_dir / "index.json").read_text())
    with_browser = next(p for p in with_index["packages"] if p["name"] == "browser-instrumentation")
    express = next(p for p in with_index["packages"] if p["name"] == "instrumentation-express")

    # Historical release hashes and files must stay completely unchanged.
    assert with_browser["releases"] == without_browser["releases"]
    assert "conformance" not in express

    ref = with_browser["conformance"]
    assert ref["registry_ref"] == "v1.45.0"
    assert ref["scenario_classes"] == ["console", "errors", "web_vitals"]
    assert ref["summary"]["findings"] == 2

    conf_file = (
        with_writer.database_dir
        / "conformance"
        / "browser-instrumentation"
        / f"browser-instrumentation-{ref['hash']}.json"
    )
    assert conf_file.is_file()
    payload = json.loads(conf_file.read_text())
    assert payload["name"] == "browser-instrumentation"
    assert payload["npm_package"] == "@opentelemetry/browser-instrumentation"
    assert payload["package_version"] is None
    assert payload["source"]["repository"] == "open-telemetry/semantic-conventions-conformance"
    assert payload["registry"] == {
        "repository": "open-telemetry/semantic-conventions",
        "ref": "v1.45.0",
        "dir": "model",
    }
    assert payload["target"]["id"] == "browser/js/chrome/opentelemetry-browser-instrumentation"
    assert payload["target"]["scenario_classes"] == ["console", "errors", "web_vitals"]
    assert [s["name"] for s in payload["target"]["signals"]] == ["browser.web_vital", "exception"]
    assert len(payload["target"]["findings"]) == 2


def test_findings_without_signal_metadata_survive_the_build(tmp_path):
    report = _sample_report()
    finding = {"id": "missing_attribute", "message": "Attribute missing."}
    expected = [
        finding,
        {**finding, "signal_name": "browser.console"},
        {**finding, "signal_type": "log", "context": {"attribute": "event.name"}},
        {**finding, "signal_type": "resource"},
    ]
    target = report["targets"][0]
    target["findings"] = list(reversed(expected))
    target["summary"]["findings"] = len(expected)
    conformance_dir = tmp_path / "conformance"
    _write_conformance_fixture(conformance_dir, report)
    writer = JavascriptDatabaseWriter(str(tmp_path / "db"))
    assert (
        run_javascript_builder(
            inventory_manager=_registry_with_browser(tmp_path), db_writer=writer, conformance_dir=conformance_dir
        )
        == 0
    )
    (output,) = (writer.database_dir / "conformance" / "browser-instrumentation").glob("*.json")
    assert json.loads(output.read_text())["target"]["findings"] == expected


@pytest.mark.parametrize("finding", [None, {"id": "", "message": "Missing."}, {"id": "missing_attribute"}])
def test_rejects_malformed_findings(tmp_path, finding):
    report = _sample_report()
    report["targets"][0]["findings"] = [finding]
    conformance_dir = tmp_path / "conformance"
    _write_conformance_fixture(conformance_dir, report)
    assert (
        run_javascript_builder(
            inventory_manager=_registry_with_browser(tmp_path),
            db_writer=JavascriptDatabaseWriter(str(tmp_path / "db")),
            conformance_dir=conformance_dir,
        )
        == 1
    )


def test_conformance_output_is_deterministic_across_input_order(tmp_path):
    registry = _registry_with_browser(tmp_path)
    dir_a = tmp_path / "conf-a"
    dir_b = tmp_path / "conf-b"
    _write_conformance_fixture(dir_a, _sample_report(shuffled=False))
    _write_conformance_fixture(dir_b, _sample_report(shuffled=True))

    writer_a = JavascriptDatabaseWriter(str(tmp_path / "db-a"))
    writer_b = JavascriptDatabaseWriter(str(tmp_path / "db-b"))
    assert run_javascript_builder(inventory_manager=registry, db_writer=writer_a, conformance_dir=dir_a) == 0
    assert run_javascript_builder(inventory_manager=registry, db_writer=writer_b, conformance_dir=dir_b) == 0

    files_a = list((writer_a.database_dir / "conformance" / "browser-instrumentation").glob("*.json"))
    files_b = list((writer_b.database_dir / "conformance" / "browser-instrumentation").glob("*.json"))
    assert len(files_a) == 1
    assert len(files_b) == 1
    # Note: source.yaml digest differs between the two raw files; compare target payloads directly.
    target_a = json.loads(files_a[0].read_text())["target"]
    target_b = json.loads(files_b[0].read_text())["target"]
    assert target_a == target_b


def test_orphan_gc_cleans_stale_and_removed_conformance_files(tmp_path):
    registry = _registry_with_browser(tmp_path)
    conformance_dir = tmp_path / "conformance"
    _write_conformance_fixture(conformance_dir, _sample_report())
    writer = JavascriptDatabaseWriter(str(tmp_path / "db"))

    assert run_javascript_builder(inventory_manager=registry, db_writer=writer, conformance_dir=conformance_dir) == 0
    first_files = list((writer.database_dir / "conformance" / "browser-instrumentation").glob("*.json"))
    assert len(first_files) == 1

    # Update conformance report -> old conformance hash must be garbage-collected.
    updated_report = _sample_report()
    updated_report["targets"][0]["summary"]["findings"] = 1
    updated_report["targets"][0]["findings"] = updated_report["targets"][0]["findings"][:1]
    _write_conformance_fixture(conformance_dir, updated_report)
    assert run_javascript_builder(inventory_manager=registry, db_writer=writer, conformance_dir=conformance_dir) == 0
    second_files = list((writer.database_dir / "conformance" / "browser-instrumentation").glob("*.json"))
    assert len(second_files) == 1
    assert second_files[0] != first_files[0]
    assert not first_files[0].exists()

    # Remove conformance snapshot -> conformance directory must be pruned cleanly.
    assert (
        run_javascript_builder(
            inventory_manager=registry,
            db_writer=writer,
            conformance_dir=tmp_path / "absent",
        )
        == 0
    )
    assert not (writer.database_dir / "conformance").exists()


def test_fails_on_digest_mismatch_or_malformed_snapshot(tmp_path):
    registry = _registry_with_browser(tmp_path)
    writer = JavascriptDatabaseWriter(str(tmp_path / "db"))

    bad_digest_dir = tmp_path / "bad-digest"
    _write_conformance_fixture(bad_digest_dir, _sample_report(), source_overrides={"digest": "sha256:0000"})
    assert run_javascript_builder(inventory_manager=registry, db_writer=writer, conformance_dir=bad_digest_dir) == 1

    bad_yaml_dir = tmp_path / "bad-yaml"
    bad_yaml_dir.mkdir()
    (bad_yaml_dir / "report.json").write_text("{}", encoding="utf-8")
    (bad_yaml_dir / "source.yaml").write_text(": [broken", encoding="utf-8")
    assert run_javascript_builder(inventory_manager=registry, db_writer=writer, conformance_dir=bad_yaml_dir) == 1

    missing_domain_dir = tmp_path / "missing-domain"
    report_missing_domain = _sample_report()
    report_missing_domain["domains"] = {}
    _write_conformance_fixture(missing_domain_dir, report_missing_domain)
    assert run_javascript_builder(inventory_manager=registry, db_writer=writer, conformance_dir=missing_domain_dir) == 1

    duplicate_target_dir = tmp_path / "dup-target"
    report_dup = _sample_report()
    report_dup["targets"].append(dict(report_dup["targets"][0], id="browser/js/chrome/duplicate"))
    _write_conformance_fixture(duplicate_target_dir, report_dup)
    assert (
        run_javascript_builder(inventory_manager=registry, db_writer=writer, conformance_dir=duplicate_target_dir) == 1
    )


def test_real_pinned_conformance_snapshot_matches_browser_instrumentation(tmp_path):
    pinned_dir = REPO_ROOT / "ecosystem-registry" / "conformance"
    assert (pinned_dir / "report.json").is_file()
    assert (pinned_dir / "source.yaml").is_file()

    pinned_report = json.loads((pinned_dir / "report.json").read_text(encoding="utf-8"))
    pinned_source = yaml.safe_load((pinned_dir / "source.yaml").read_text(encoding="utf-8"))
    pinned_target = next(
        t
        for t in pinned_report["targets"]
        if t.get("domain") == "browser"
        and t.get("language") == "js"
        and t.get("instrumentation_library") == "@opentelemetry/browser-instrumentation"
    )
    expected_registry_ref = pinned_report["domains"][pinned_target["runner"]]["registry_ref"]
    expected_classes = sorted(pinned_target["scenario_classes"])
    expected_signal_names = [s["name"] for s in sorted(pinned_target["signals"], key=lambda s: (s["type"], s["name"]))]

    registry = _registry_with_browser(tmp_path)
    writer = JavascriptDatabaseWriter(str(tmp_path / "db-real"))
    assert run_javascript_builder(inventory_manager=registry, db_writer=writer, conformance_dir=pinned_dir) == 0

    index = json.loads((writer.database_dir / "index.json").read_text())
    browser = next(p for p in index["packages"] if p["name"] == "browser-instrumentation")
    ref = browser["conformance"]
    assert ref["registry_ref"] == expected_registry_ref
    assert ref["scenario_classes"] == expected_classes
    assert ref["summary"]["findings"] == len(pinned_target["findings"])

    payload = json.loads(
        (
            writer.database_dir
            / "conformance"
            / "browser-instrumentation"
            / f"browser-instrumentation-{ref['hash']}.json"
        ).read_text()
    )
    assert payload["package_version"] is None
    assert payload["source"]["digest"] == pinned_source["digest"]
    assert payload["target"]["id"] == pinned_target["id"]
    assert [s["name"] for s in payload["target"]["signals"]] == expected_signal_names
    assert len(payload["target"]["findings"]) == len(pinned_target["findings"])
