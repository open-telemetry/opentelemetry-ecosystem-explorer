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

"""Parser for Python instrumentation package metadata.

Reads pyproject.toml (authoritative) and package.py (cross-check only), per
projects/135-python-instrumentation/02-schema-design.md §5. package.py is
parsed with `ast.literal_eval` rather than executed, since it is untrusted
upstream code. The package README is read only for its title, which becomes
`display_name`.
"""

import ast
import logging
import re
import tomllib
from pathlib import Path

logger = logging.getLogger(__name__)

REPOSITORY = "open-telemetry/opentelemetry-python-contrib"

# instrumentation-genai packages are explicitly out of scope; see package_scanner.py.
INSTRUMENTS_SOURCE_KEYS = ("instruments", "instruments-any")

# Matches a PEP 508-ish requirement string's leading distribution name (and an
# optional extras marker), capturing the remainder verbatim so version_range is
# stored as the raw specifier text rather than a renormalized round-trip
# (projects/135-python-instrumentation/02-schema-design.md §4: "not renormalized").
_REQUIREMENT_RE = re.compile(r"^\s*([A-Za-z0-9][A-Za-z0-9._-]*)\s*(?:\[[^\]]*\])?\s*(.*)$")

# Maps package.py's instrument-list attribute names to the pyproject.toml
# optional-dependencies key each one is expected to mirror. package.py may define
# either, both, or neither — `_instruments` alone is not a complete mirror of
# pyproject.toml when a package also declares `instruments-any` (see
# has_metadata_disagreement).
_PACKAGE_PY_INSTRUMENT_FIELDS = {
    "_instruments": "instruments",
    "_instruments_any": "instruments-any",
}

_PACKAGE_PY_SCALAR_FIELDS = {
    "_supports_metrics": "supports_metrics",
    "_semconv_status": "semantic_convention_status",
}

# Expected Python type for each scalar registry field, so a literal_eval() result of
# an unexpected shape (e.g. a stray int or nested structure) is never assigned
# as-is — see _parse_package_py.
_PACKAGE_PY_SCALAR_TYPES: dict[str, type] = {
    "supports_metrics": bool,
    "semantic_convention_status": str,
}

# Upstream package.py sometimes spells an empty instruments list as a zero-arg
# constructor call (e.g. `_instruments: tuple[str, ...] = tuple()`) rather than a
# literal `()`. `ast.literal_eval` can't evaluate a Call node, so this is handled
# as a narrow, explicit allowlist — never general call execution.
_EMPTY_CONTAINER_CALLS: dict[str, type] = {
    "tuple": tuple,
    "list": list,
    "dict": dict,
    "set": set,
    "frozenset": frozenset,
}

# Every package README starts with an RST title such as "OpenTelemetry Flask Tracing" followed by
# an underline of repeated punctuation. The title is the only part of the README the watcher reads.
_README_FILENAME = "README.rst"
_RST_UNDERLINE_RE = re.compile(r"^([!-/:-@\[-`{-~])\1*\s*$")
_TITLE_PREFIX = "opentelemetry"
# Generic closing words the READMEs end their titles with. Stripped so the display name is the
# name of the instrumented library or framework, e.g. "Flask" rather than "Flask Tracing".
_TITLE_SUFFIXES = frozenset({"instrumentation", "integration", "tracing", "middleware"})


class _Unresolved:
    """Sentinel: a package.py instrument field *is* assigned a value, but that value
    could not be determined via safe static analysis (e.g. a starred expression, a
    name/attribute reference, a comprehension — anything `_safe_eval_container` can't
    resolve without executing code). Distinct from `None`, which means the field was
    never assigned at all. Never guessed at and never executed — see
    PackageParser.has_metadata_disagreement() and has_unresolved_metadata() for how
    the two states are kept apart.
    """

    def __repr__(self) -> str:
        return "UNRESOLVED"


_UNRESOLVED = _Unresolved()

# A package.py instrument field is one of: not assigned at all (None), assigned but
# not statically resolvable (_UNRESOLVED), or assigned and resolved (list[str]).
_InstrumentValue = list[str] | None | _Unresolved


def _split_requirement(spec: str) -> tuple[str, str] | None:
    """Split a requirement string into (library, raw version range).

    Returns None if `spec` isn't a parseable requirement string.
    """
    if not isinstance(spec, str):
        return None
    match = _REQUIREMENT_RE.match(spec)
    if not match:
        return None
    name = match.group(1)
    # Drop an environment marker (e.g. `; python_version >= "3.9"`) rather than
    # folding it into version_range — instrumentation optional-deps don't use
    # markers in practice, but this keeps the field's meaning unambiguous if one
    # ever appears.
    version_range = match.group(2).split(";", 1)[0].strip()
    return name, version_range


def _normalize_for_comparison(library: str, version_range: str) -> tuple[str, str]:
    """Normalize a (library, version_range) pair for disagreement comparison only.

    Whitespace differences between pyproject.toml and package.py (e.g.
    "flask >= 1.0" vs "flask>=1.0") describe the same requirement and must not
    be reported as a disagreement; the raw text is still preserved verbatim in
    the parsed output.
    """
    return library.strip().lower(), re.sub(r"\s+", "", version_range)


def _safe_eval_container(node: ast.AST) -> object:
    """Evaluate a literal, or a recognized zero-arg empty-container call, from an ast node.

    Supports everything `ast.literal_eval` does, plus the narrow additional case of a
    bare `tuple()` / `list()` / `dict()` / `set()` / `frozenset()` call with no
    arguments — a valid, observed upstream spelling of an empty instruments list that
    `ast.literal_eval` alone rejects (it only accepts literal nodes, not calls). The
    call is recognized structurally by name and never invoked or otherwise executed.

    Raises ValueError or SyntaxError if `node` is neither form.
    """
    try:
        return ast.literal_eval(node)
    except (ValueError, SyntaxError):
        if (
            isinstance(node, ast.Call)
            and isinstance(node.func, ast.Name)
            and node.func.id in _EMPTY_CONTAINER_CALLS
            and not node.args
            and not node.keywords
        ):
            return _EMPTY_CONTAINER_CALLS[node.func.id]()
        raise


def _resolve_static_value(node: ast.AST, constants: dict[str, object]) -> object:
    """Resolve an ast node to a Python value using only safe, static techniques.

    Tried in order:
      1. `_safe_eval_container` — a literal, or the recognized empty-container call
         (`tuple()` etc.). Covers the common case with no reference resolution.
      2. A bare reference to a same-file module-level constant that was itself
         already resolved earlier in the file, e.g. `_instruments_any =
         _psycopg2_instruments` — the real upstream psycopg2/cassandra shape.
      3. A tuple/list/set literal whose elements may themselves be constant
         references or starred constant-unpacks, e.g. `_instruments_any =
         (*_instruments_botocore, *_instruments_aio)` — the real upstream
         botocore/httpx shape.

    `constants` holds every same-file top-level assignment resolved so far, built
    incrementally in file order by the caller — matching real Python semantics,
    where a module-level name must be assigned before a later statement can
    reference it. A name is only ever accepted if it's already in `constants`;
    this never imports, executes, or looks up anything from module/builtin state,
    so an out-of-file reference (an import, an attribute access, a name that
    isn't itself statically resolvable) is left unresolved rather than guessed at.

    Raises ValueError or SyntaxError if none of the above apply.
    """
    try:
        return _safe_eval_container(node)
    except (ValueError, SyntaxError):
        pass

    if isinstance(node, ast.Name):
        if node.id in constants:
            return constants[node.id]
        raise ValueError(f"unresolved name reference: {node.id}")

    if isinstance(node, (ast.Tuple, ast.List, ast.Set)):
        resolved: list[object] = []
        for elt in node.elts:
            if isinstance(elt, ast.Starred):
                expanded = _resolve_static_value(elt.value, constants)
                if not isinstance(expanded, (list, tuple, set)):
                    raise ValueError(f"starred expression did not resolve to a sequence: {ast.dump(elt.value)}")
                resolved.extend(expanded)
            else:
                resolved.append(_resolve_static_value(elt, constants))
        if isinstance(node, ast.Set):
            return set(resolved)
        return tuple(resolved) if isinstance(node, ast.Tuple) else resolved

    raise ValueError(f"unresolved expression: {ast.dump(node)}")


def _iter_field_assignments(tree: ast.Module):
    """Yield (name, value_node) for each top-level `Assign`/`AnnAssign` in `tree`.

    Covers both `_instruments = (...)` and the annotated form
    `_instruments: tuple[str, ...] = (...)` observed in current upstream package.py
    files — visiting only `ast.Assign` misses the latter and silently leaves the
    field unset.
    """
    for node in ast.iter_child_nodes(tree):
        if isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name):
                    yield target.id, node.value
        elif isinstance(node, ast.AnnAssign) and node.value is not None and isinstance(node.target, ast.Name):
            yield node.target.id, node.value


def _is_under_excluded_test_dir(candidate: Path, package_path: Path) -> bool:
    """True if `candidate`'s path *relative to* `package_path` passes through a
    `test`/`tests` directory.

    Checks `candidate.relative_to(package_path).parts` rather than
    `candidate.parts` deliberately: `rglob` yields absolute paths, and an ancestor
    directory named `test`/`tests` *outside* the package checkout (e.g. a CI
    workspace path) would otherwise silently exclude every package.py found,
    since `.parts` on an absolute path includes every ancestor segment, not just
    the ones inside the package.
    """
    relative_parts = candidate.relative_to(package_path).parts
    return "tests" in relative_parts or "test" in relative_parts


class PackageParser:
    """
    Parses metadata from a single Python instrumentation package directory.

    Reads pyproject.toml and package.py. The README is read only for its title, used as the
    package's `display_name`; the audit (projects/135-python-instrumentation/01-metadata-audit.md)
    found READMEs add no other metadata beyond the structured sources.
    """

    def __init__(self, package_path: Path, repo_path: Path):
        """
        Args:
            package_path: Path to the instrumentation package directory
            repo_path: Path to the cloned opentelemetry-python-contrib repository
        """
        self.package_path = package_path
        self.repo_path = repo_path
        # Both keyed by pyproject.toml's source_key ("instruments" / "instruments-any"),
        # populated by parse(). See has_metadata_disagreement() and
        # has_unresolved_metadata().
        self._package_py_instruments: dict[str, _InstrumentValue] = dict.fromkeys(INSTRUMENTS_SOURCE_KEYS)
        self._pyproject_instruments_by_key: dict[str, list[tuple[str, str]]] = {}
        # source_keys where pyproject.toml had a requirement string that couldn't
        # be parsed and was dropped. Populated by _parse_instruments(); consumed by
        # _evaluate_instruments_cross_check() so a dropped entry can't silently
        # make the two sources "agree by omission" — see has_unresolved_metadata().
        self._pyproject_unparseable_keys: set[str] = set()

    def parse(self) -> dict | None:
        """
        Parse all available metadata for this package.

        Returns:
            Dict of metadata fields matching the python registry schema
            (projects/135-python-instrumentation/02-schema-design.md §4), or
            None if pyproject.toml is missing/invalid or has no package name.
        """
        pyproject_data = self._parse_pyproject_toml()
        if pyproject_data is None:
            return None

        project = pyproject_data.get("project", {})
        if not isinstance(project, dict):
            logger.warning("pyproject.toml for %s has no [project] table", self.package_path.name)
            return None

        name = project.get("name", "")
        if not name:
            logger.warning("pyproject.toml for %s has no project name", self.package_path.name)
            return None

        version = self._resolve_version(pyproject_data)

        optional_deps = project.get("optional-dependencies", {})
        instruments = self._parse_instruments(optional_deps)
        self._pyproject_instruments_by_key = {}
        for entry in instruments:
            self._pyproject_instruments_by_key.setdefault(entry["source_key"], []).append(
                (entry["library"], entry["version_range"])
            )

        entry_points = self._parse_entry_points(project)

        urls = project.get("urls", {})
        homepage = self._extract_homepage(urls)

        package_py_info = self._find_and_parse_package_py()
        self._package_py_instruments = package_py_info["instruments"]

        source_path = str(self.package_path.relative_to(self.repo_path))

        return {
            "name": name,
            "display_name": self._extract_display_name(),
            "version": version,
            "description": project.get("description", ""),
            "requires_python": project.get("requires-python", ""),
            "repository": REPOSITORY,
            "source_path": source_path,
            "homepage": homepage,
            "instruments": instruments,
            "entry_points": entry_points,
            "semantic_convention_status": package_py_info["semantic_convention_status"],
            "supports_metrics": package_py_info["supports_metrics"],
        }

    def has_metadata_disagreement(self) -> bool:
        """
        Check whether package.py's `_instruments`/`_instruments_any` disagree with
        pyproject.toml's `instruments`/`instruments-any`. Must be called after parse().

        pyproject.toml is authoritative (schema design §5); this is a reporting-only
        cross-check, not a source of registry data. `_instruments` alone is not
        assumed to be a complete mirror of pyproject.toml: each package.py field is
        compared only against its own matching pyproject.toml key
        (`_instruments` <-> `instruments`, `_instruments_any` <-> `instruments-any`),
        never against the combined set. A package.py field that isn't defined at all
        contributes nothing to the comparison — that's a genuinely incomplete/
        unavailable source, not a value to compare against pyproject.toml as if it
        were an intentional empty list. Returns False if package.py defines neither
        field — there's nothing to disagree with.

        A field that *is* defined but couldn't be statically resolved, or a key
        where a requirement string on either side couldn't be parsed, is excluded
        from a confident True result the same way an absent field is (see
        _evaluate_instruments_cross_check) — it is never silently treated as
        agreeing or disagreeing. Callers that need to know whether that happened
        should also check has_unresolved_metadata().

        Returns:
            True if, for some key, the two sources' *reliably parsed* requirements
            provably describe different sets of instrumented libraries/ranges.
        """
        disagreement, _ = self._evaluate_instruments_cross_check()
        return disagreement

    def has_unresolved_metadata(self) -> bool:
        """
        Check whether the package.py/pyproject.toml cross-check has any gap that
        keeps has_metadata_disagreement() from being a confident True/False:

        - a package.py `_instruments`/`_instruments_any` field that *is* assigned
          but couldn't be statically resolved — e.g. a starred expression
          (`(*_SOME_TUPLE,)`), a name/attribute reference to something outside the
          file, a comprehension, or any other non-literal expression
          `_resolve_static_value` can't determine without executing code; or
        - a key where the two sides' *parseable* requirements appear to agree, but
          a requirement string on either side (pyproject.toml's list, or
          package.py's tuple) couldn't be parsed at all and was silently dropped
          from that comparison — an apparent agreement built by omitting the one
          entry that might have actually disagreed can't be trusted.

        Must be called after parse().

        This is the "we can't tell" signal has_metadata_disagreement() deliberately
        excludes from its True/False result (see its docstring): neither case is a
        confirmed match nor a confirmed disagreement, so neither may silently
        collapse into "field absent" or "sources agree" either. Callers that need
        to flag a package for manual review because its cross-check couldn't be
        fully trusted should check this separately from has_metadata_disagreement().

        Returns:
            True if any instrument field was unresolvable, or any key's apparent
            agreement was built on a dropped, unparseable requirement.
        """
        _, unresolved = self._evaluate_instruments_cross_check()
        return unresolved

    def _evaluate_instruments_cross_check(self) -> tuple[bool, bool]:
        """
        Compare package.py's `_instruments`/`_instruments_any` against
        pyproject.toml's matching keys, one key at a time. Shared by
        has_metadata_disagreement() and has_unresolved_metadata() so both read a
        single, consistent comparison pass rather than two separately-reasoned
        ones.

        Returns:
            (disagreement, unresolved) — disagreement is True if some key's
            reliably parsed requirements provably differ; unresolved is True if
            some key's package.py field wasn't statically resolvable, or if an
            apparent per-key agreement was reached only by dropping an
            unparseable requirement from one side (see has_unresolved_metadata()).
        """
        unresolved = any(specs is _UNRESOLVED for specs in self._package_py_instruments.values())

        if all(specs is None or specs is _UNRESOLVED for specs in self._package_py_instruments.values()):
            return False, unresolved

        disagreement = False

        for source_key, specs in self._package_py_instruments.items():
            if specs is None or specs is _UNRESOLVED:
                # Absent, or defined-but-unresolvable — either way there's nothing
                # reliable to compare, so it must not be silently folded into another
                # key's set nor treated as a confirmed empty list.
                continue

            package_py_set = set()
            package_py_had_unparseable = False
            for spec in specs:
                parsed = _split_requirement(spec)
                if parsed is None:
                    package_py_had_unparseable = True
                    continue
                package_py_set.add(_normalize_for_comparison(*parsed))

            pyproject_set = {
                _normalize_for_comparison(library, rng)
                for library, rng in self._pyproject_instruments_by_key.get(source_key, [])
            }

            if package_py_set != pyproject_set:
                disagreement = True
            elif package_py_had_unparseable or source_key in self._pyproject_unparseable_keys:
                # The reliably-parsed subsets match, but a malformed requirement
                # was dropped from one side for this key — that apparent
                # agreement can't be trusted; a genuine mismatch could be hiding
                # in the entry that couldn't be parsed. Must not report this key
                # as agreeing "by omission".
                unresolved = True

        return disagreement, unresolved

    def _parse_pyproject_toml(self) -> dict | None:
        """Read and parse pyproject.toml."""
        path = self.package_path / "pyproject.toml"
        try:
            with path.open("rb") as f:
                return tomllib.load(f)
        except (OSError, tomllib.TOMLDecodeError) as e:
            logger.warning("Failed to parse pyproject.toml for %s: %s", self.package_path.name, e)
            return None

    def _resolve_version(self, pyproject_data: dict) -> str:
        """
        Resolve the package's own version.

        A static `[project].version` is used directly. A `dynamic = ["version"]`
        declaration (the common case — see schema design §5) is resolved via
        `[tool.hatch.version].path`, reading `__version__` from that file rather
        than the string literally declared in pyproject.toml.
        """
        project = pyproject_data.get("project", {})
        static_version = project.get("version")
        if isinstance(static_version, str) and static_version:
            return static_version

        dynamic = project.get("dynamic", [])
        if not isinstance(dynamic, list) or "version" not in dynamic:
            return ""

        version_path = pyproject_data.get("tool", {}).get("hatch", {}).get("version", {}).get("path")
        if not isinstance(version_path, str) or not version_path:
            logger.warning("No [tool.hatch.version].path for dynamic version in %s", self.package_path.name)
            return ""

        version_file = self.package_path / version_path
        if not version_file.exists():
            logger.warning("Version file %s not found for %s", version_path, self.package_path.name)
            return ""

        return self._read_dunder_version(version_file)

    def _read_dunder_version(self, version_file: Path) -> str:
        """Safely extract `__version__ = "..."` from a version file via ast, without executing it."""
        try:
            tree = ast.parse(version_file.read_text(encoding="utf-8"))
        except (OSError, SyntaxError) as e:
            logger.warning("Failed to parse version file %s: %s", version_file, e)
            return ""

        for node in ast.iter_child_nodes(tree):
            if not isinstance(node, ast.Assign):
                continue
            for target in node.targets:
                if isinstance(target, ast.Name) and target.id == "__version__":
                    try:
                        value = ast.literal_eval(node.value)
                    except (ValueError, SyntaxError):
                        logger.warning("Could not evaluate __version__ in %s", version_file)
                        return ""
                    return value if isinstance(value, str) else ""
        return ""

    def _parse_instruments(self, optional_deps: object) -> list[dict]:
        """
        Parse `instruments` / `instruments-any` from [project.optional-dependencies].

        `source_key` is preserved per entry rather than collapsed — the audit
        didn't establish the precise semantic difference between the two keys
        (schema design §4).

        A requirement string that can't be parsed is dropped from the returned
        list (registry output can't carry a malformed entry — there's no
        library/version_range to write), but its source_key is recorded in
        `self._pyproject_unparseable_keys` as a side effect: dropping the entry
        here must not let a later disagreement comparison treat that key's
        remaining, parseable entries as if they were the *complete* set — see
        _evaluate_instruments_cross_check().

        Returns:
            List of {library, version_range, source_key} dicts, sorted by
            (source_key, library, version_range) for deterministic output.
        """
        self._pyproject_unparseable_keys = set()

        if not isinstance(optional_deps, dict):
            return []

        results = []
        for source_key in INSTRUMENTS_SOURCE_KEYS:
            specs = optional_deps.get(source_key, [])
            if not isinstance(specs, list):
                continue
            for spec in specs:
                parsed = _split_requirement(spec)
                if parsed is None:
                    logger.warning(
                        "Could not parse requirement %r (%s) for %s", spec, source_key, self.package_path.name
                    )
                    self._pyproject_unparseable_keys.add(source_key)
                    continue
                library, version_range = parsed
                results.append({"library": library, "version_range": version_range, "source_key": source_key})

        return sorted(results, key=lambda e: (e["source_key"], e["library"], e["version_range"]))

    def _parse_entry_points(self, project: dict) -> list[dict]:
        """
        Parse [project.entry-points.opentelemetry_instrumentor] entries.

        Returns:
            List of {name, value} dicts, sorted by name for deterministic output.
        """
        entry_points_table = project.get("entry-points", {})
        if not isinstance(entry_points_table, dict):
            return []

        instrumentor_entries = entry_points_table.get("opentelemetry_instrumentor", {})
        if not isinstance(instrumentor_entries, dict):
            return []

        return sorted(
            ({"name": name, "value": value} for name, value in instrumentor_entries.items() if isinstance(value, str)),
            key=lambda e: e["name"],
        )

    def _extract_display_name(self) -> str | None:
        """Display name from the README title, or None when there is no usable title.

        The title is the first non-blank line, when an RST underline follows it. A leading
        "OpenTelemetry" and one trailing generic word (see _TITLE_SUFFIXES) are dropped, and the
        rest keeps its authored casing: "OpenTelemetry aiohttp client Integration" becomes
        "aiohttp client". None means the consumer should fall back to the package name; it is
        never guessed from the package name here.
        """
        readme = self.package_path / _README_FILENAME
        try:
            text = readme.read_text(encoding="utf-8-sig")
        except FileNotFoundError:
            return None
        except (OSError, UnicodeDecodeError):
            logger.warning("Could not read %s for %s", _README_FILENAME, self.package_path.name, exc_info=True)
            return None

        lines = [line.rstrip() for line in text.splitlines()]
        start = next((i for i, line in enumerate(lines) if line.strip()), None)
        if start is None or start + 1 >= len(lines):
            return None

        title, underline = lines[start].strip(), lines[start + 1]
        # RST requires the underline to be at least as long as the title.
        if not _RST_UNDERLINE_RE.match(underline) or len(underline.strip()) < len(title):
            return None

        words = title.split()
        if words and words[0].lower() == _TITLE_PREFIX:
            words = words[1:]
        if words and words[-1].lower() in _TITLE_SUFFIXES:
            words = words[:-1]
        return " ".join(words) or None

    def _extract_homepage(self, urls: object) -> str | None:
        """Best-effort homepage URL from [project.urls], case-insensitive key match."""
        if not isinstance(urls, dict):
            return None
        for key, value in urls.items():
            if isinstance(key, str) and key.lower() == "homepage" and isinstance(value, str):
                return value
        return None

    def _find_and_parse_package_py(self) -> dict:
        """
        Locate and parse this package's package.py.

        package.py's location varies with the instrumented module's dotted path
        (e.g. src/opentelemetry/instrumentation/aws_lambda/package.py), so it is
        discovered by searching rather than assumed from the directory name.

        Returns:
            Dict with 'instruments' (dict mapping each of INSTRUMENTS_SOURCE_KEYS to
            a _InstrumentValue — list[str] if resolved, None if not assigned at all,
            or _UNRESOLVED if assigned but not statically resolvable),
            'semantic_convention_status' (str | None), and 'supports_metrics'
            (bool | None). All None if no package.py was found.
        """
        candidates = sorted(
            p for p in self.package_path.rglob("package.py") if not _is_under_excluded_test_dir(p, self.package_path)
        )
        if not candidates:
            return self._empty_package_py_result()

        if len(candidates) > 1:
            logger.warning(
                "Multiple package.py files found for %s; using %s",
                self.package_path.name,
                candidates[0],
            )

        return self._parse_package_py(candidates[0])

    def _empty_package_py_result(self) -> dict:
        return {
            "instruments": dict.fromkeys(INSTRUMENTS_SOURCE_KEYS),
            "semantic_convention_status": None,
            "supports_metrics": None,
        }

    def _parse_package_py(self, path: Path) -> dict:
        """
        Safely extract `_instruments`, `_instruments_any`, `_supports_metrics`, and
        `_semconv_status` from a package.py file via static AST resolution
        (`_resolve_static_value` for the instrument fields, plain `ast.literal_eval`
        for the scalar fields). The file is never executed. Handles both plain and
        annotated assignments.

        Real upstream `_instruments_any` definitions are frequently not bare
        literals — e.g. botocore/httpx's `(*_instruments_botocore,
        *_instruments_aio)` or psycopg2/cassandra's direct `_psycopg2_instruments`
        reference — so every top-level assignment in the file is tracked as a
        potential same-file constant (`constants`, built up in file order) that a
        later `_instruments`/`_instruments_any` reference or starred-unpack may
        depend on, not only assignments to those two field names themselves.
        """
        result = self._empty_package_py_result()

        try:
            tree = ast.parse(path.read_text(encoding="utf-8"))
        except (OSError, SyntaxError) as e:
            logger.warning("Failed to parse %s: %s", path, e)
            return result

        constants: dict[str, object] = {}

        for name, value_node in _iter_field_assignments(tree):
            if name in _PACKAGE_PY_SCALAR_FIELDS:
                try:
                    value = ast.literal_eval(value_node)
                except (ValueError, SyntaxError):
                    logger.warning("Could not evaluate %s in %s", name, path)
                    continue
                field = _PACKAGE_PY_SCALAR_FIELDS[name]
                expected_type = _PACKAGE_PY_SCALAR_TYPES[field]
                if value is not None and not isinstance(value, expected_type):
                    logger.warning(
                        "Unexpected type for %s in %s: %r (expected %s)",
                        name,
                        path,
                        value,
                        expected_type.__name__,
                    )
                    continue
                result[field] = value
                continue

            try:
                value = _resolve_static_value(value_node, constants)
            except (ValueError, SyntaxError):
                if name in _PACKAGE_PY_INSTRUMENT_FIELDS:
                    # The field *is* assigned, but the static evaluator can't
                    # determine its value (a comprehension, an out-of-file
                    # reference, an unrecognized call, etc.) without executing
                    # code, which this parser never does. That's a distinct state
                    # from "not assigned at all" — collapsing it into the default
                    # `None` would let has_metadata_disagreement() silently treat
                    # an unresolvable value as an intentional empty list. Mark it
                    # unresolved instead.
                    logger.warning(
                        "Could not statically resolve %s in %s; treating as unresolved rather than absent",
                        name,
                        path,
                    )
                    result["instruments"][_PACKAGE_PY_INSTRUMENT_FIELDS[name]] = _UNRESOLVED
                continue

            # Recorded regardless of `name` — an auxiliary variable like
            # `_instruments_botocore` needs to be available in `constants` for a
            # later `_instruments_any` reference/starred-unpack to resolve, even
            # though it isn't itself one of the tracked field names.
            constants[name] = value

            if name in _PACKAGE_PY_INSTRUMENT_FIELDS and isinstance(value, (list, tuple)):
                result["instruments"][_PACKAGE_PY_INSTRUMENT_FIELDS[name]] = list(value)

        return result
