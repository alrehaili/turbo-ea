"""Catalog egress, client hardening, signed cursors and scoped service reads."""

from __future__ import annotations

import httpx
import pytest

from app.config import settings
from app.services.catalog import cursor as cursors
from app.services.catalog import egress
from app.services.catalog import service as catalog
from app.services.catalog.errors import CatalogError
from app.services.catalog.openmetadata import client as om_client
from app.services.catalog.openmetadata.client import Budget, OpenMetadataClient
from tests.services import catalog_fixtures as fx

ORIGIN = "https://catalog.example:8585"


@pytest.fixture
def allow(monkeypatch):
    monkeypatch.setattr(settings, "CATALOG_ALLOWED_ORIGINS", ORIGIN)
    monkeypatch.setattr(settings, "CATALOG_DEV_HTTP_ORIGINS", "")
    monkeypatch.setattr(settings, "CATALOG_PRIVATE_ORIGINS", "")

    async def public(host, port):
        return ["93.184.216.34"]

    monkeypatch.setattr(egress, "resolver", public)


@pytest.fixture
def fake(monkeypatch, allow):
    om = fx.FakeOpenMetadata()
    monkeypatch.setattr(om_client, "default_transport", om.transport)
    return om


def _conn(**kw) -> catalog.ConnectionSnapshot:
    base = {
        "id": "99999999-9999-4999-8999-999999999999",
        "name": "Demo",
        "provider": "openmetadata",
        "base_url": ORIGIN,
        "token": "t0ken-value",
        "timeout_seconds": 5,
        "max_tables": 50,
        "scope": fx.scope(),
    }
    base.update(kw)
    return catalog.ConnectionSnapshot(**base)


# ---------------------------------------------------------------- egress


@pytest.mark.parametrize(
    "url",
    [
        "ftp://catalog.example",
        "https://user:pw@catalog.example",
        "https://catalog.example/api/v1",
        "https://catalog.example?x=1",
        "https://catalog.example#f",
        "https://catalog.example:99999",
        "",
    ],
)
def test_origin_must_be_a_bare_origin(url):
    with pytest.raises(CatalogError):
        egress.parse_origin(url)


def test_only_the_operator_list_allows_an_origin(allow):
    assert str(egress.check_origin(ORIGIN)) == ORIGIN
    assert str(egress.check_origin(ORIGIN + "/")) == ORIGIN
    for other in (
        "https://catalog.example",
        "https://evil.example:8585",
        "http://catalog.example:8585",
    ):
        with pytest.raises(CatalogError) as exc:
            egress.check_origin(other)
        assert exc.value.code == "CATALOG_EGRESS_DENIED"


def test_http_needs_the_dev_exception(monkeypatch):
    monkeypatch.setattr(settings, "CATALOG_ALLOWED_ORIGINS", "http://om.local:8585")
    monkeypatch.setattr(settings, "CATALOG_DEV_HTTP_ORIGINS", "")
    with pytest.raises(CatalogError):
        egress.check_origin("http://om.local:8585")
    monkeypatch.setattr(settings, "CATALOG_DEV_HTTP_ORIGINS", "http://om.local:8585")
    assert egress.check_origin("http://om.local:8585").scheme == "http"


PRIVATE = ["127.0.0.1", "10.1.2.3", "192.168.65.254", "100.64.0.1", "::1", "::ffff:10.0.0.1"]
NEVER = [
    "169.254.169.254",
    "fe80::1",
    "0.0.0.0",
    "224.0.0.1",
    "240.0.0.1",
    "::ffff:169.254.169.254",
]


def _resolving(monkeypatch, addr):
    async def resolve(host, port):
        return ["93.184.216.34", addr]  # one bad answer among good ones is enough

    monkeypatch.setattr(egress, "resolver", resolve)


@pytest.mark.parametrize("addr", PRIVATE)
async def test_private_addresses_are_refused_without_the_exact_exception(monkeypatch, allow, addr):
    _resolving(monkeypatch, addr)
    with pytest.raises(CatalogError) as exc:
        await egress.resolve_checked(egress.parse_origin(ORIGIN))
    assert exc.value.code == "CATALOG_EGRESS_DENIED"
    monkeypatch.setattr(settings, "CATALOG_PRIVATE_ORIGINS", ORIGIN)
    assert await egress.resolve_checked(egress.parse_origin(ORIGIN)) == "93.184.216.34"


@pytest.mark.parametrize("addr", NEVER)
async def test_link_local_multicast_reserved_and_unspecified_are_never_reached(
    monkeypatch, allow, addr
):
    _resolving(monkeypatch, addr)
    monkeypatch.setattr(settings, "CATALOG_PRIVATE_ORIGINS", ORIGIN)
    with pytest.raises(CatalogError) as exc:
        await egress.resolve_checked(egress.parse_origin(ORIGIN))
    assert exc.value.code == "CATALOG_EGRESS_DENIED"
    assert "never allowed" in exc.value.message
    monkeypatch.setattr(settings, "CATALOG_ALLOWED_ORIGINS", "")  # open mode too
    with pytest.raises(CatalogError):
        await egress.resolve_checked(egress.parse_origin(ORIGIN))


# ------------------------------------------------- open mode (no operator list)


@pytest.fixture
def open_mode(monkeypatch):
    monkeypatch.setattr(settings, "CATALOG_ALLOWED_ORIGINS", "")
    monkeypatch.setattr(settings, "CATALOG_DEV_HTTP_ORIGINS", "")
    monkeypatch.setattr(settings, "CATALOG_PRIVATE_ORIGINS", "")


def test_without_an_operator_list_any_http_or_https_origin_is_taken(open_mode):
    assert egress.locked() is False
    assert str(egress.check_origin("https://om.example")) == "https://om.example:443"
    assert str(egress.check_origin("https://other.example:8585/")) == "https://other.example:8585"
    assert egress.check_origin("http://host.docker.internal:8585").scheme == "http"
    with pytest.raises(CatalogError):
        egress.check_origin("https://om.example/api")  # still a bare origin only


def test_a_locked_list_still_refuses_http_without_the_dev_exception(monkeypatch):
    monkeypatch.setattr(settings, "CATALOG_ALLOWED_ORIGINS", "http://om.local:8585")
    monkeypatch.setattr(settings, "CATALOG_DEV_HTTP_ORIGINS", "")
    assert egress.locked() is True
    with pytest.raises(CatalogError):
        egress.check_origin("http://om.local:8585")
    with pytest.raises(CatalogError):
        egress.check_origin("https://elsewhere.example")


@pytest.mark.parametrize("addr", PRIVATE)
async def test_without_an_operator_list_private_addresses_are_reached(monkeypatch, open_mode, addr):
    _resolving(monkeypatch, addr)
    origin = egress.parse_origin("http://om.internal")
    assert await egress.resolve_checked(origin) == "93.184.216.34"


async def test_the_client_reaches_a_local_http_server_without_a_list(monkeypatch, open_mode):
    async def local(host, port):
        return ["192.168.65.254"]

    monkeypatch.setattr(egress, "resolver", local)
    om = fx.FakeOpenMetadata()
    monkeypatch.setattr(om_client, "default_transport", om.transport)
    client = OpenMetadataClient("http://host.docker.internal:8585", "tok", 5)
    assert await client.get("/system/version") == {"version": "2.1.1"}
    (req,) = om.requests
    assert (req.url.scheme, req.url.host) == ("http", "192.168.65.254")
    assert req.headers["host"] == "host.docker.internal:8585"


# ---------------------------------------------------------------- client


async def test_redirects_are_refused_not_followed(fake):
    fake.status_override["/api/v1/system/version"] = 302
    with pytest.raises(CatalogError) as exc:
        await OpenMetadataClient(ORIGIN, "tok", 5).get("/system/version")
    assert exc.value.code == "CATALOG_REDIRECT_REFUSED"
    assert len(fake.requests) == 1


@pytest.mark.parametrize(
    "status,code",
    [
        (401, "CATALOG_UNAUTHORIZED"),
        (403, "CATALOG_FORBIDDEN"),
        (404, "CATALOG_NOT_FOUND"),
        (500, "CATALOG_UNAVAILABLE"),
    ],
)
async def test_status_mapping(fake, status, code):
    fake.status_override["/api/v1/system/version"] = status
    with pytest.raises(CatalogError) as exc:
        await OpenMetadataClient(ORIGIN, "tok", 5).get("/system/version")
    assert exc.value.code == code
    # The credential is never in the message.
    assert "tok" not in exc.value.message


async def test_retries_only_transient_statuses_and_at_most_twice(fake, monkeypatch):
    async def no_sleep(_):
        return None

    monkeypatch.setattr(om_client.asyncio, "sleep", no_sleep)
    fake.status_override["/api/v1/system/version"] = 503
    with pytest.raises(CatalogError) as exc:
        await OpenMetadataClient(ORIGIN, "tok", 5).get("/system/version")
    assert exc.value.code == "CATALOG_UNAVAILABLE"
    assert len(fake.requests) == 3


async def test_call_budget_and_body_cap(fake):
    budget = Budget(max_calls=1)
    client = OpenMetadataClient(ORIGIN, "tok", 5, budget)
    await client.get("/system/version")
    with pytest.raises(CatalogError) as exc:
        await client.get("/system/version")
    assert exc.value.code == "CATALOG_LIMIT_EXCEEDED"
    tiny = OpenMetadataClient(ORIGIN, "tok", 5, Budget(max_response_bytes=5))
    with pytest.raises(CatalogError) as exc:
        await tiny.get("/system/version")
    assert exc.value.code == "CATALOG_LIMIT_EXCEEDED"


@pytest.mark.parametrize("path", ["system/version", "/a/../b", "/x?y=1", "/x#y"])
async def test_paths_are_plain(fake, path):
    with pytest.raises(CatalogError):
        await OpenMetadataClient(ORIGIN, "tok", 5).get(path)
    assert fake.requests == []


@pytest.mark.source_scan
def test_the_client_has_no_write_verb():
    # mutmut injects public trampoline names into the instrumented class.
    public = {n for n in dir(OpenMetadataClient) if not n.startswith("_")}
    assert public == {"get"}


async def test_a_non_json_answer_is_malformed(allow, monkeypatch):
    monkeypatch.setattr(
        om_client, "default_transport", httpx.MockTransport(lambda r: httpx.Response(200, text="<"))
    )
    with pytest.raises(CatalogError) as exc:
        await OpenMetadataClient(ORIGIN, "tok", 5).get("/system/version")
    assert exc.value.code == "CATALOG_MALFORMED"


# ---------------------------------------------------------------- cursor


def test_cursor_round_trip_and_tampering():
    tok = cursors.sign("c1", "s1", 50, "rev")
    assert cursors.verify(tok, "c1", "s1", "rev") == 50
    body, mac = tok.split(".")
    for bad in (
        tok + "x",
        body + "." + mac[::-1],
        cursors.sign("c1", "s1", 50, "rev").replace(body[:4], "AAAA", 1),
        "nonsense",
    ):
        with pytest.raises(CatalogError):
            cursors.verify(bad, "c1", "s1", "rev")
    with pytest.raises(CatalogError):
        cursors.verify(tok, "c2", "s1", "rev")  # another connection
    with pytest.raises(CatalogError):
        cursors.verify(tok, "c1", "s2", "rev")  # another schema
    with pytest.raises(CatalogError):
        cursors.verify(tok, "c1", "s1", "other")  # another search


# ---------------------------------------------------------------- scoped service


async def test_list_tables_pages_with_signed_cursors(fake):
    conn = _conn()
    first = await catalog.list_tables(conn, fx.SCHEMA["id"], "", None, 4)
    assert first["total"] == 6
    assert [r["name"] for r in first["items"]] == ["order_lines", "orders", "people", "projects"]
    second = await catalog.list_tables(conn, fx.SCHEMA["id"], "", first["next_cursor"], 4)
    assert [r["name"] for r in second["items"]] == ["reviews", "teams"]
    assert second["next_cursor"] is None
    assert first["schema_total"] == second["schema_total"] == 6


async def test_a_search_reports_matches_and_the_schema_total_apart(fake):
    page = await catalog.list_tables(_conn(), fx.SCHEMA["id"], "order", None, 50)
    assert [r["name"] for r in page["items"]] == ["order_lines", "orders"]
    assert page["total"] == 2
    assert page["schema_total"] == 6
    # Only the scoped schema was asked for, with explicit fields.
    for r in fake.requests:
        assert r.url.params["databaseSchema"] == fx.SCHEMA["fqn"]
        assert r.url.params["fields"] == "columns,tableConstraints"


async def test_a_schema_outside_the_scope_is_refused_before_any_call(fake):
    with pytest.raises(CatalogError) as exc:
        await catalog.list_tables(_conn(), fx.OTHER_SCHEMA["id"], "", None, 10)
    assert exc.value.code == "CATALOG_SCOPE_DENIED"
    assert fake.requests == []


async def test_rows_the_source_files_under_another_schema_are_dropped(fake):
    rogue = fx.table("intruder", [fx.col("id", "INT", "integer", "PRIMARY_KEY", 1)], [])
    rogue["fullyQualifiedName"] = (
        f"{fx.OTHER_SCHEMA['fqn']}.intruder"  # id says app, FQN says vault
    )
    fake.tables.append(rogue)
    page = await catalog.list_tables(_conn(), fx.SCHEMA["id"], "", None, 50)
    assert "intruder" not in [r["name"] for r in page["items"]]


async def test_graph_refuses_a_table_outside_the_listing_without_asking_upstream(fake):
    foreign = "00000000-0000-4000-8000-000000000000"
    with pytest.raises(CatalogError) as exc:
        await catalog.build_graph(_conn(), fx.SCHEMA["id"], [foreign], "none", 50)
    assert exc.value.code == "CATALOG_SCOPE_DENIED"
    assert all(foreign not in str(r.url) for r in fake.requests)
    assert all(r.url.path == "/api/v1/tables" for r in fake.requests)


async def test_graph_smoke_and_stale_scope(fake):
    g = await catalog.build_graph(_conn(), fx.SCHEMA["id"], [fx.tid("reviews")], "none", 50)
    assert g["counts"]["relationships"] == 9 and len(g["tables"]) == 4
    assert g["upstream"]["calls"] == 3  # three pages of two, nothing else
    assert all(r.method == "GET" for r in fake.requests)
    # The table disappears from the source after browsing: refused, not invented.
    fake.tables = [t for t in fake.tables if t["name"] != "reviews"]
    with pytest.raises(CatalogError) as exc:
        await catalog.build_graph(_conn(), fx.SCHEMA["id"], [fx.tid("reviews")], "none", 50)
    assert exc.value.code == "CATALOG_SCOPE_DENIED"


async def test_graph_selection_cap(fake):
    with pytest.raises(CatalogError) as exc:
        await catalog.build_graph(
            _conn(), fx.SCHEMA["id"], [fx.tid("reviews"), fx.tid("teams")], "none", 1
        )
    assert exc.value.code == "CATALOG_LIMIT_EXCEEDED"
    assert fake.requests == []


async def test_lineage_states_never_a_false_zero(fake):
    s = await catalog.lineage_status(_conn(), fx.SCHEMA["id"], fx.tid("reviews"))
    assert s["state"] == "no_recorded_edges" and s["filtered"] is False
    fake.lineage = {
        "entity": {},
        "nodes": [
            {"id": fx.tid("teams"), "type": "table", "fullyQualifiedName": f"{fx.APP}.teams"},
            {
                "id": "x-1",
                "type": "table",
                "fullyQualifiedName": f"{fx.OTHER_SCHEMA['fqn']}.hidden",
            },
            {"id": "p-1", "type": "pipeline", "fullyQualifiedName": "etl.secret_job"},
        ],
        "upstreamEdges": [
            {"fromEntity": fx.tid("teams"), "toEntity": fx.tid("reviews")},
            {"fromEntity": "x-1", "toEntity": fx.tid("reviews")},
        ],
        "downstreamEdges": [{"fromEntity": fx.tid("reviews"), "toEntity": "p-1"}],
    }
    s = await catalog.lineage_status(_conn(), fx.SCHEMA["id"], fx.tid("reviews"))
    assert s["state"] == "edges"
    assert s["upstream"] == [{"name": "teams", "fqn": f"{fx.APP}.teams"}]
    assert s["filtered"] is True and s["filtered_out"] == 2
    assert "hidden" not in repr(s) and "secret_job" not in repr(s)
    fake.status_override[f"/api/v1/lineage/table/{fx.tid('reviews')}"] = 403
    s = await catalog.lineage_status(_conn(), fx.SCHEMA["id"], fx.tid("reviews"))
    assert s["state"] == "unavailable" and s["reason"] == "CATALOG_FORBIDDEN"


async def test_test_and_discover_read_only_references(fake):
    probe = await catalog.test_connection(_conn())
    assert probe == {"api_version": "2.1.1", "scope_ok": True}
    found = await catalog.discover(_conn())
    assert [s["name"] for s in found[0]["schemas"]] == ["app", "vault"]
    paths = fake.paths()
    assert not any("databaseService" in p or "/services" in p for p in paths)


async def test_resolve_scope_reads_each_schema_back(fake):
    (s,) = await catalog.resolve_scope(_conn(), [fx.SCHEMA["id"]])
    assert (s.fqn, s.database_id, s.service_id) == (
        fx.SCHEMA["fqn"],
        fx.DATABASE["id"],
        fx.SERVICE["id"],
    )
    with pytest.raises(CatalogError):
        await catalog.resolve_scope(_conn(), ["55555555-5555-4555-8555-555555555555"])


@pytest.mark.parametrize(
    "host, names_docker",
    [
        ("localhost", True),
        ("om.localhost", True),
        ("127.0.0.1", True),
        ("::1", True),
        ("host.docker.internal", False),
        ("10.0.0.5", False),
        ("catalog.example", False),
    ],
)
def test_the_unreachable_message_names_localhost_in_docker(host, names_docker):
    message = om_client.unreachable_message(host)
    assert message.startswith("The catalog could not be reached.")
    assert ("host.docker.internal" in message) is names_docker


async def test_a_refused_localhost_connection_says_why(monkeypatch, open_mode):
    async def loop(host, port):
        return ["127.0.0.1"]

    def refuse(request):
        raise httpx.ConnectError("refused", request=request)

    monkeypatch.setattr(egress, "resolver", loop)
    monkeypatch.setattr(om_client, "default_transport", httpx.MockTransport(refuse))
    with pytest.raises(CatalogError) as exc:
        await OpenMetadataClient("http://localhost:8585", "tok", 5).get("/system/version")
    assert exc.value.code == "CATALOG_UNAVAILABLE"
    assert "host.docker.internal" in exc.value.message
