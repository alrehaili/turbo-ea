"""``--shard K/N``: run one deterministic slice of the suite.

CI runs the backend suite as several shards on parallel runners and combines
their coverage data afterwards (``Backend Integration Tests`` in
``.github/workflows/ci.yml``). Every test FILE is assigned to exactly one shard,
longest file first (by the durations in ``shard_durations.json``) into the
lightest shard, so the N shards partition the suite and take about the same
time; a file never measured counts as its tests at the mean time per test.

The assignment is a pure function of the collected items: every shard job
collects the whole suite, so each one computes the same partition and takes its
own slice without the jobs talking to each other — and every pytest-xdist worker
inside a shard derives the same list, which xdist requires. File-level rather
than test-level so a module's fixtures stay together. Pass the same paths and
``-k`` to every shard: "shard K of this subset" is fine, a different subset per
shard is not. The hooks are imported into ``tests/conftest.py``; a ``pytester``
run can load them the same way.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

#: Seconds each test file took in CI (setup + call + teardown of its tests),
#: written by ``--shard-durations-out`` and merged by the aggregate job. Only
#: the dealing reads it: which tests run is decided by collection alone, so a
#: stale or missing entry can unbalance the shards but never drop a test.
DURATIONS_FILE = Path(__file__).with_name("shard_durations.json")


def pytest_addoption(parser: pytest.Parser) -> None:
    parser.addoption(
        "--shard",
        default=None,
        metavar="K/N",
        help=(
            "Run only shard K of N (1-based). Test files are dealt to the N shards "
            "largest-first, so the shards partition the suite and are balanced."
        ),
    )
    parser.addoption(
        "--shard-durations-out",
        default=None,
        metavar="PATH",
        help="Write the seconds each test file took to PATH (JSON), for shard_durations.json.",
    )


def parse_shard(value: str) -> tuple[int, int]:
    """``"2/4"`` → ``(2, 4)``; anything else is a usage error."""
    try:
        index_text, count_text = value.split("/", 1)
        index, count = int(index_text), int(count_text)
    except ValueError:
        raise pytest.UsageError(f"--shard expects K/N with two integers, got {value!r}") from None
    if count < 1 or not 1 <= index <= count:
        raise pytest.UsageError(f"--shard={value}: K must lie in 1..N and N must be >= 1")
    return index, count


def assign_shards(weights: dict[str, int], count: int) -> dict[str, int]:
    """File → 1-based shard: heaviest file first into the lightest shard.

    Deterministic (ties break on the path) and never leaves a shard empty while
    there are at least ``count`` files. The weights are measured durations
    (``file_weights``); every process derives the same ones from the same file.
    """
    load = [0] * count
    assignment: dict[str, int] = {}
    for path, weight in sorted(weights.items(), key=lambda kv: (-kv[1], kv[0])):
        lightest = min(range(count), key=lambda i: (load[i], i))
        load[lightest] += weight
        assignment[path] = lightest + 1
    return assignment


def load_durations(path: Path = DURATIONS_FILE) -> dict[str, float]:
    """``{file: seconds}``; anything unreadable counts as no measurement."""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    if not isinstance(data, dict):
        return {}
    return {
        k: float(v)
        for k, v in data.items()
        if isinstance(k, str) and isinstance(v, (int, float)) and not isinstance(v, bool) and v >= 0
    }


def file_weights(counts: dict[str, int], durations: dict[str, float]) -> dict[str, int]:
    """Milliseconds per file to deal by: the measured time where there is one,
    else the file's test count at the measured files' mean time per test (one
    second a test when nothing is measured, which is dealing by count)."""
    known = [f for f in counts if f in durations]
    measured_tests = sum(counts[f] for f in known)
    per_test = sum(durations[f] for f in known) / measured_tests if measured_tests else 1.0
    return {
        f: max(1, round(1000 * (durations[f] if f in durations else n * per_test)))
        for f, n in counts.items()
    }


class DurationRecorder:
    """Sums each file's setup, call and teardown time and writes it at the end."""

    def __init__(self, path: str) -> None:
        self.path = Path(path)
        self.seconds: dict[str, float] = {}

    def pytest_runtest_logreport(self, report: pytest.TestReport) -> None:
        key = report.nodeid.split("::", 1)[0]
        self.seconds[key] = self.seconds.get(key, 0.0) + report.duration

    def pytest_sessionfinish(self, session: pytest.Session) -> None:
        if hasattr(session.config, "workerinput"):
            return  # an xdist worker; the controller receives every report too
        data = {k: round(v, 2) for k, v in sorted(self.seconds.items())}
        self.path.write_text(json.dumps(data, indent=1) + "\n", encoding="utf-8")


def _file_key(item: pytest.Item) -> str:
    # rootdir-relative, posix, and never raises — unlike item.path.relative_to.
    return item.nodeid.split("::", 1)[0]


def pytest_configure(config: pytest.Config) -> None:
    value = config.getoption("--shard")
    if value:
        parse_shard(value)  # fail at startup, not after collection
    out = config.getoption("--shard-durations-out")
    if out:
        config.pluginmanager.register(DurationRecorder(out), "turbo-ea-shard-durations")


@pytest.hookimpl(trylast=True)  # after -k / -m deselection, so weights are what will run
def pytest_collection_modifyitems(config: pytest.Config, items: list[pytest.Item]) -> None:
    value = config.getoption("--shard")
    if not value:
        return
    index, count = parse_shard(value)
    counts: dict[str, int] = {}
    for item in items:
        counts[_file_key(item)] = counts.get(_file_key(item), 0) + 1
    assignment = assign_shards(file_weights(counts, load_durations(DURATIONS_FILE)), count)
    kept = [item for item in items if assignment[_file_key(item)] == index]
    dropped = [item for item in items if assignment[_file_key(item)] != index]
    if dropped:
        config.hook.pytest_deselected(items=dropped)
    items[:] = kept
