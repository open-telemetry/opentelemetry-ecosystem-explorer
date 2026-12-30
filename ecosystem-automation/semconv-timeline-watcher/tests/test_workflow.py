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

"""Static checks of the nightly workflow: triggers, concurrency, permissions, pinning and the trust boundary.

GitHub Actions itself is not run here; these tests pin the properties that can be verified from the file.
"""

import re
import shutil
import subprocess
from pathlib import Path

import pytest
import yaml

WORKFLOW = Path(__file__).resolve().parents[3] / ".github/workflows/semconv-timeline-discovery.yml"
SOURCES = (
    ("semantic-conventions", "core"),
    ("semantic-conventions-genai", "genai"),
    ("semantic-conventions-client-side", "client-side"),
)
SHORTS = tuple(short for _, short in SOURCES)
NO_ARGS = {f"{short}-args": "" for short in SHORTS}


@pytest.fixture(scope="module")
def workflow():
    return yaml.safe_load(WORKFLOW.read_text())


def steps_of(job):
    return job.get("steps", [])


def test_runs_nightly_and_on_demand_with_replay_inputs(workflow):
    triggers = workflow[True]  # PyYAML reads the bare key `on` as a boolean
    assert triggers["schedule"] and set(triggers["workflow_dispatch"]["inputs"]) == {
        "source",
        "tag",
        "from",
        "to",
        "force",
    }
    assert triggers["workflow_dispatch"]["inputs"]["source"]["options"] == [
        "all",
        "semantic-conventions",
        "semantic-conventions-genai",
        "semantic-conventions-client-side",
    ]


def test_overlapping_runs_queue_instead_of_racing(workflow):
    assert workflow["concurrency"] == {"group": "${{ github.workflow }}", "cancel-in-progress": False}
    assert workflow["permissions"] == {"contents": "read"}


def test_each_source_has_an_isolated_discover_review_chain_and_failures_notify(workflow):
    jobs = workflow["jobs"]
    assert set(jobs) == {"validate-inputs", "notify"} | {f"{s}-{job}" for s in SHORTS for job in ("discover", "review")}
    assert all(jobs[f"{short}-review"]["needs"] == [f"{short}-discover"] for short in SHORTS)
    assert set(jobs["notify"]["needs"]) == set(jobs) - {"notify", "validate-inputs"}
    assert "failure" in jobs["notify"]["with"]["success"]
    assert all(f"needs.{short}-discover.result" in jobs["notify"]["if"] for short in SHORTS)
    for source, short in SOURCES:
        discover = jobs[f"{short}-discover"]
        assert discover["needs"] == ["validate-inputs"]
        forwarded = f"${{{{ needs.validate-inputs.outputs.{short}-args }}}}"
        carried = f"--carry-branch otelbot/automated-semconv-timeline-{short}"  # pending candidates must survive
        assert discover["with"]["watcher-command"] == (
            f"uv run semconv-timeline-watcher run --source {source} {carried}{forwarded}"
        )
        assert discover["with"]["registry-path"] == f"ecosystem-registry/semantic-conventions/{source}/"
        assert discover["with"]["branch-name"] == f"otelbot/automated-semconv-timeline-{short}"
        assert discover["permissions"] == {"contents": "write", "pull-requests": "write"}


def test_the_privileged_review_job_never_executes_code_from_the_automation_branch(workflow):
    for short in SHORTS:
        job = workflow["jobs"][f"{short}-review"]
        assert job["permissions"] == {"contents": "read", "issues": "write", "pull-requests": "read"}
        checkouts = [s for s in steps_of(job) if str(s.get("uses", "")).startswith("actions/checkout")]
        branch = [s for s in checkouts if "ref" in s.get("with", {})]
        assert len(checkouts) == 2 and len(branch) == 1
        assert branch[0]["with"]["path"] == "automation-data"  # data only, in its own directory
        assert all(s["with"]["persist-credentials"] is False for s in checkouts)
        trusted = [s for s in checkouts if s not in branch][0]
        assert "path" not in trusted["with"] and "ref" not in trusted["with"]  # the default branch, at the root
        runs = "\n".join(s["run"] for s in steps_of(job) if "run" in s)
        assert "uv sync --locked" in runs and "automation-data" not in runs  # nothing runs from the branch directory
        env_registry = [s["env"]["REGISTRY_DIR"] for s in steps_of(job) if "REGISTRY_DIR" in s.get("env", {})]
        assert env_registry and all("automation-data/ecosystem-registry" in e for e in env_registry)


def test_review_creates_issues_before_the_check_that_fails_the_job(workflow):
    for short in SHORTS:
        names = [s.get("name") for s in steps_of(workflow["jobs"][f"{short}-review"])]
        assert names.index("Create or update review issues") < names.index("Validate state and dispositions")
        check = [
            s
            for s in steps_of(workflow["jobs"][f"{short}-review"])
            if s.get("name") == "Validate state and dispositions"
        ][0]
        assert check["if"] == "${{ !cancelled() }}"


def test_third_party_actions_are_pinned_to_commit_shas(workflow):
    for job in workflow["jobs"].values():
        for step in steps_of(job):
            uses = step.get("uses")
            if uses and not uses.startswith("./"):
                assert re.search(r"@[0-9a-f]{40}\b", uses), uses


def run_validation(workflow, tmp_path, **inputs):
    """Run the validate-inputs script exactly as written in the workflow, with GitHub's env-var contract."""
    step = [s for s in steps_of(workflow["jobs"]["validate-inputs"]) if s.get("id") == "args"][0]
    output = tmp_path / "github_output"
    output.write_text("")
    env = {"PATH": "/usr/bin:/bin", "GITHUB_OUTPUT": str(output)}
    defaults = {"source": "all", "tag": "", "from": "", "to": "", "force": "false"}
    for name, key in (("SOURCE", "source"), ("TAG", "tag"), ("FROM_REF", "from"), ("TO_REF", "to"), ("FORCE", "force")):
        env[name] = str(inputs.get(key, defaults[key]))
    assert set(step["env"]) == set(env) - {"PATH", "GITHUB_OUTPUT"}
    # The script is the repository's own workflow step, run with a fixed environment; no untrusted input.
    done = subprocess.run(  # noqa: S603
        [shutil.which("bash") or "/bin/bash", "-c", step["run"]], env=env, capture_output=True, text=True, check=False
    )
    outputs = dict(line.split("=", 1) for line in output.read_text().splitlines())
    return done.returncode, done.stdout, outputs


def test_discover_jobs_run_only_after_the_inputs_are_validated(workflow):
    assert workflow["jobs"]["validate-inputs"]["permissions"] == {}
    for short in SHORTS:
        assert workflow["jobs"][f"{short}-discover"]["needs"] == ["validate-inputs"]
        assert "if" not in workflow["jobs"][f"{short}-discover"]["needs"]  # an implicit success() gate applies


@pytest.mark.parametrize("source", ["", "all"])
def test_a_default_run_forwards_nothing_and_covers_both_sources(workflow, tmp_path, source):
    code, _, outputs = run_validation(workflow, tmp_path, source=source)
    assert code == 0 and outputs == NO_ARGS


def test_a_scheduled_run_has_no_inputs_at_all(workflow, tmp_path):
    code, _, outputs = run_validation(workflow, tmp_path, source="", force="")
    assert code == 0 and outputs == NO_ARGS


def test_an_explicit_source_without_replay_inputs_forwards_nothing(workflow, tmp_path):
    for source, _ in SOURCES:
        code, _, outputs = run_validation(workflow, tmp_path, source=source)
        assert code == 0 and outputs == NO_ARGS


@pytest.mark.parametrize(
    ("source", "short", "tag"),
    [("semantic-conventions", "core", "v1.45.0"), ("semantic-conventions-genai", "genai", "v0.1.0")],
)
def test_a_tag_replay_of_a_release_mode_source_reaches_only_its_watcher(workflow, tmp_path, source, short, tag):
    code, _, outputs = run_validation(workflow, tmp_path, source=source, tag=tag)
    assert code == 0 and outputs == {**NO_ARGS, f"{short}-args": f" --tag {tag}"}


@pytest.mark.parametrize(("source", "short"), SOURCES[:2])
def test_a_release_mode_range_needs_both_ends_and_is_forwarded_in_order(workflow, tmp_path, source, short):
    code, _, outputs = run_validation(workflow, tmp_path, source=source, **{"from": "v1", "to": "v2"})
    assert code == 0 and outputs == {**NO_ARGS, f"{short}-args": " --from v1 --to v2"}
    code, out, _ = run_validation(workflow, tmp_path, source=source, **{"from": "v1"})
    assert code == 1 and "release-mode source needs both" in out


def test_a_commit_mode_range_reaches_only_its_watcher_and_may_be_open_ended(workflow, tmp_path):
    source = "semantic-conventions-client-side"
    code, _, outputs = run_validation(workflow, tmp_path, source=source, **{"from": "83fe01b4dcf0", "to": "main"})
    assert code == 0 and outputs == {**NO_ARGS, "client-side-args": " --from 83fe01b4dcf0 --to main"}
    code, _, outputs = run_validation(workflow, tmp_path, source=source, **{"from": "83fe01b4dcf0"})
    assert code == 0 and outputs["client-side-args"] == " --from 83fe01b4dcf0"


@pytest.mark.parametrize(
    "inputs",
    [
        {"tag": "v1.45.0"},
        {"from": "v1.44.0", "to": "v1.45.0"},
        {"to": "v1.45.0"},
        {"force": "true"},
        {"source": "", "tag": "v1.45.0"},
    ],
)
def test_replay_inputs_without_a_single_source_fail_instead_of_being_dropped(workflow, tmp_path, inputs):
    code, out, outputs = run_validation(workflow, tmp_path, **inputs)
    assert code == 1 and "single source" in out and "semantic-conventions-client-side" in out
    assert outputs == {}  # nothing is forwarded


@pytest.mark.parametrize(
    ("inputs", "message"),
    [
        ({"source": "semantic-conventions", "to": "v1.45.0"}, "'to' needs 'from'"),
        ({"source": "semantic-conventions-client-side", "to": "main"}, "'to' needs 'from'"),
        ({"source": "semantic-conventions", "tag": "v1.45.0", "from": "v1.44.0"}, "cannot be combined"),
        ({"source": "semantic-conventions", "tag": "v1.45.0", "to": "v1.45.0"}, "'to' needs 'from'"),
        ({"source": "semantic-conventions-client-side", "tag": "v0.2.0-dev"}, "has none, use 'from'/'to'"),
        ({"source": "semantic-conventions", "tag": "--force"}, "not a plain tag"),
        ({"source": "semantic-conventions", "tag": "v1 --force"}, "not a plain tag"),
    ],
)
def test_incomplete_or_contradictory_replay_arguments_are_rejected_with_a_reason(workflow, tmp_path, inputs, message):
    code, out, outputs = run_validation(workflow, tmp_path, **inputs)
    assert code == 1 and message in out and outputs == {}


def test_force_is_off_by_default_and_forwarded_only_to_the_chosen_source(workflow, tmp_path):
    code, _, outputs = run_validation(workflow, tmp_path, source="semantic-conventions", tag="v1.45.0")
    assert code == 0 and "--force" not in outputs["core-args"]
    code, _, outputs = run_validation(workflow, tmp_path, source="semantic-conventions", tag="v1.45.0", force="true")
    assert outputs == {**NO_ARGS, "core-args": " --tag v1.45.0 --force"}
    for source, short in SOURCES[1:]:
        code, _, outputs = run_validation(workflow, tmp_path, source=source, force="true")
        assert code == 0 and outputs == {**NO_ARGS, f"{short}-args": " --force"}


def test_the_ci_pipeline_runs_this_packages_tests_on_pull_requests():
    ci = yaml.safe_load((WORKFLOW.parent / "build-and-test.yml").read_text())
    job = ci["jobs"]["test-automation-semconv-timeline-watcher"]
    runs = "\n".join(s["run"] for s in job["steps"] if "run" in s)
    assert "uv sync --locked" in runs and "cd ecosystem-automation/semconv-timeline-watcher" in runs
    assert "pytest tests/" in runs and "--cov=semconv_timeline_watcher" in runs
    assert ci[True]["pull_request"]["branches"] == ["main"]


def test_local_reusable_workflows_use_the_self_repository_reference_and_exist(workflow):
    used = {}
    for name, job in workflow["jobs"].items():
        if "uses" in job:
            used[name] = job["uses"]
            assert re.fullmatch(r"\$/\.github/workflows/[\w.-]+\.yml", job["uses"]), f"{name}: {job['uses']}"
            assert (WORKFLOW.parent / Path(job["uses"]).name).is_file(), f"{name}: workflow file does not exist"
    assert set(used.values()) == {
        "$/.github/workflows/reusable-registry-sync.yml",
        "$/.github/workflows/reusable-workflow-notification.yml",
    }
