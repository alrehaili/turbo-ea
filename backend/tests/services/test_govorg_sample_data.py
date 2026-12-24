"""The fictional GovOrg dataset must keep matching the approved definition."""

import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
DEFINITION = ROOT / "backend" / "app" / "metamodel" / "govorg"


def _sample():
    path = ROOT / "scripts" / "govorg" / "sample_data.py"
    spec = importlib.util.spec_from_file_location("govorg_sample_data", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _types():
    found = {}
    for path in (DEFINITION / "blocks").glob("*.json"):
        data = json.loads(path.read_text(encoding="utf-8"))
        for block in data if isinstance(data, list) else data.get("types") or data["blocks"]:
            found[block["key"]] = block
    return found


def _links(sample):
    for chunk in sample.LINKS.replace("\n", ";").split(";"):
        if parts := chunk.split():
            yield from ((parts[0], f"REL-{int(parts[1]):03d}", target) for target in parts[2:])


def test_sample_covers_every_type_with_known_fields_and_options():
    sample, types = _sample(), _types()
    assert {row[1] for row in sample.CARDS} == set(types)
    for row in [*sample.CARDS, *sample.GAPS]:
        fields = {f["key"]: f for s in types[row[1]]["fields_schema"] for f in s["fields"]}
        for key, value in row[4].items():
            assert key in fields, f"{row[0]}.{key}"
            options = {o["key"] for o in fields[key].get("options") or []}
            if options:
                values = value if isinstance(value, list) else [value]
                assert set(values) <= options, f"{row[0]}.{key}"


def test_sample_links_follow_the_approved_ends():
    sample = _sample()
    data = json.loads((DEFINITION / "relations.json").read_text(encoding="utf-8"))
    rows = data if isinstance(data, list) else next(v for v in data.values() if isinstance(v, list))
    ends = {r["source_ref"] if "source_ref" in r else r["ref"]: r for r in rows}
    kinds = {row[0]: row[1] for row in sample.CARDS}
    links = list(_links(sample))
    assert links
    for source, ref, target in links:
        relation = ends[ref]
        assert kinds[source] == relation["source_type_key"], (source, ref, target)
        assert kinds[target] == relation["target_type_key"], (source, ref, target)


def test_sample_refuses_a_remote_workspace(monkeypatch):
    monkeypatch.setenv("GOVORG_TEST_URL", "https://ea.example.com")
    assert _sample().main() == 2
