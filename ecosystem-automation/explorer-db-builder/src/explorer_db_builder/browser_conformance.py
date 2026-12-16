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
"""Loads pinned Browser conformance results for the JavaScript database build."""

import hashlib
import json
import logging
from pathlib import Path
from typing import Any, Optional

import yaml

logger = logging.getLogger(__name__)

CONFORMANCE_DIR = "ecosystem-registry/conformance"
REPORT_FILENAME = "report.json"
SOURCE_FILENAME = "source.yaml"
_REQUIRED_SOURCE_FIELDS = ("repository", "revision", "report_path", "digest", "schema_version")


def load_conformance_snapshot(conformance_dir: str | Path = CONFORMANCE_DIR) -> Optional[dict[str, Any]]:
    """Read and verify the pinned conformance report and provenance metadata.

    Returns ``None`` when either ``report.json`` or ``source.yaml`` is absent so
    builds without an imported conformance snapshot stay clean.

    Raises:
        ValueError: If the snapshot files are malformed, miss required provenance
            fields, or disagree on the report digest.
    """
    base = Path(conformance_dir)
    report_path = base / REPORT_FILENAME
    source_path = base / SOURCE_FILENAME
    if not report_path.is_file() or not source_path.is_file():
        logger.debug("Conformance snapshot not present in %s; skipping", base)
        return None

    try:
        source = yaml.safe_load(source_path.read_text(encoding="utf-8"))
    except yaml.YAMLError as exc:
        raise ValueError(f"Invalid conformance source YAML in {source_path}: {exc}") from exc
    if not isinstance(source, dict):
        raise ValueError(f"Conformance source file {source_path} must be a YAML mapping")

    missing = [field for field in _REQUIRED_SOURCE_FIELDS if source.get(field) in (None, "")]
    if missing:
        raise ValueError(f"Conformance source file {source_path} is missing required fields: {', '.join(missing)}")
    if isinstance(source["schema_version"], bool) or not isinstance(source["schema_version"], int):
        raise ValueError(f"Conformance source file {source_path} must declare an integer schema_version")

    raw_report = report_path.read_bytes()
    actual_digest = f"sha256:{hashlib.sha256(raw_report).hexdigest()}"
    expected_digest = str(source["digest"])
    if actual_digest != expected_digest:
        raise ValueError(
            f"Conformance report digest mismatch for {report_path}: "
            f"source.yaml declares {expected_digest}, got {actual_digest}"
        )

    try:
        report = json.loads(raw_report.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ValueError(f"Invalid conformance report JSON in {report_path}: {exc}") from exc

    if (
        not isinstance(report, dict)
        or not isinstance(report.get("targets"), list)
        or not isinstance(report.get("domains"), dict)
    ):
        raise ValueError(f"Conformance report {report_path} must include 'domains' object and 'targets' list")

    return {"source": source, "report": report}


def _normalize_bucket(bucket: dict[str, Any]) -> dict[str, int]:
    return {
        "declared": int(bucket["declared"]),
        "emitted": int(bucket["emitted"]),
    }


def _normalize_summary(summary: dict[str, Any]) -> dict[str, Any]:
    normalized: dict[str, Any] = {"findings": int(summary.get("findings", 0))}
    for key in sorted(summary):
        if key == "findings":
            continue
        value = summary[key]
        if isinstance(value, dict) and "declared" in value and "emitted" in value:
            normalized[key] = _normalize_bucket(value)
    return normalized


def _require_non_empty_str(mapping: dict[str, Any], field: str, context: str) -> str:
    value = mapping.get(field)
    if not isinstance(value, str) or not value:
        raise ValueError(f"Conformance {context} is missing non-empty string field {field!r}")
    return value


def _normalize_signal(signal: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(signal, dict):
        raise ValueError("Conformance signal entry must be a JSON object")
    coverage = {
        level: _normalize_bucket(bucket)
        for level, bucket in sorted((signal.get("coverage") or {}).items())
        if isinstance(bucket, dict) and "declared" in bucket and "emitted" in bucket
    }
    return {
        "name": _require_non_empty_str(signal, "name", "signal"),
        "type": _require_non_empty_str(signal, "type", "signal"),
        "coverage": coverage,
        "emitted": sorted(str(item) for item in (signal.get("emitted") or [])),
        "missing": sorted(str(item) for item in (signal.get("missing") or [])),
    }


def _normalize_finding(finding: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(finding, dict):
        raise ValueError("Conformance finding entry must be a JSON object")
    normalized: dict[str, Any] = {
        "id": _require_non_empty_str(finding, "id", "finding"),
        "message": _require_non_empty_str(finding, "message", "finding"),
    }
    # Log and resource findings can describe an attribute without naming a signal.
    for field in ("signal_type", "signal_name"):
        value = finding.get(field)
        if isinstance(value, str) and value:
            normalized[field] = value
    if "context" in finding and finding["context"] is not None:
        normalized["context"] = finding["context"]
    return normalized


def build_browser_conformance(package: dict[str, Any], snapshot: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    """Build the unversioned scenario-level conformance record for a JS browser package.

    Matches only ``domain == "browser"`` and ``language == "js"`` targets whose
    ``instrumentation_library`` matches the package's ``npm_package``. Leaves
    ``package_version`` explicitly ``None`` because the pinned conformance report
    does not yet record tested package versions per target.
    """
    if snapshot is None:
        return None

    npm_package = package.get("npm_package")
    if not npm_package:
        return None

    report = snapshot["report"]
    source = snapshot["source"]
    matches = [
        target
        for target in report["targets"]
        if isinstance(target, dict)
        and target.get("domain") == "browser"
        and target.get("language") == "js"
        and target.get("instrumentation_library") == npm_package
    ]
    if not matches:
        return None
    if len(matches) > 1:
        ids = ", ".join(sorted(str(t.get("id")) for t in matches))
        raise ValueError(f"Multiple browser conformance targets matched {npm_package}: {ids}")

    target = matches[0]
    runner = target.get("runner")
    domain_meta = report["domains"].get(runner) if runner else None
    if not isinstance(domain_meta, dict) or not domain_meta.get("registry_repo") or not domain_meta.get("registry_ref"):
        raise ValueError(f"Conformance report is missing registry metadata for runner {runner!r}")

    registry: dict[str, Any] = {
        "repository": str(domain_meta["registry_repo"]),
        "ref": str(domain_meta["registry_ref"]),
    }
    if domain_meta.get("registry_dir"):
        registry["dir"] = str(domain_meta["registry_dir"])

    signals = sorted(
        (_normalize_signal(s) for s in (target.get("signals") or [])),
        key=lambda s: (s["type"], s["name"]),
    )
    findings = sorted(
        (_normalize_finding(f) for f in (target.get("findings") or [])),
        key=lambda f: (
            f["id"],
            f.get("signal_type", ""),
            f.get("signal_name", ""),
            f["message"],
            json.dumps(f.get("context"), sort_keys=True),
        ),
    )

    return {
        "name": str(package["name"]),
        "npm_package": str(npm_package),
        # Explicitly unset until semantic-conventions-conformance#208 publishes tested versions per target.
        "package_version": None,
        "source": {
            "repository": str(source["repository"]),
            "revision": str(source["revision"]),
            "report_path": str(source["report_path"]),
            "digest": str(source["digest"]),
            "schema_version": source["schema_version"],
        },
        "registry": registry,
        "target": {
            "id": _require_non_empty_str(target, "id", "target"),
            "path": _require_non_empty_str(target, "path", "target"),
            "domain": _require_non_empty_str(target, "domain", "target"),
            "language": _require_non_empty_str(target, "language", "target"),
            "instrumented_library": target.get("instrumented_library"),
            "runner": runner,
            "scenario_classes": sorted(str(c) for c in (target.get("scenario_classes") or [])),
            "summary": _normalize_summary(target.get("summary") or {}),
            "signals": signals,
            "findings": findings,
        },
    }


def make_conformance_index_ref(conformance: dict[str, Any], conformance_hash: str) -> dict[str, Any]:
    """Build the compact index.json reference pointing to a package conformance file."""
    return {
        "hash": conformance_hash,
        "registry_ref": conformance["registry"]["ref"],
        "scenario_classes": conformance["target"]["scenario_classes"],
        "summary": conformance["target"]["summary"],
    }
