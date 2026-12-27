"""Check a running Turbo EA installation over HTTP. Standard library only.

    python scripts/ci/install_check.py fresh  --url http://127.0.0.1:18920 --state state.json
    python scripts/ci/install_check.py same   --url http://127.0.0.1:18920 --state state.json

``fresh`` is for a NEW, EMPTY installation of the GovOrg metamodel: it asserts that
only the metamodel and the first administrator exist, that the installation is closed
to strangers, then creates a few neutral records through the main functions and writes
a fingerprint of everything to the state file. It refuses an installation with cards.

``same`` changes nothing: it compares the installation with that fingerprint, after a
restart, a container replacement or a restored backup.

The administrator comes from TURBO_EA_BOOTSTRAP_ADMIN_EMAIL / _PASSWORD.
``scripts/ci/docker-install-check.sh`` runs both against real containers.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RELEASE = json.loads(
    (ROOT / "backend/app/metamodel/govorg/release.json").read_text(encoding="utf-8")
)
VERSION = (ROOT / "VERSION").read_text(encoding="utf-8").strip()
FILE = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n" + b"install check\n" * 64

# Every list that sample data would fill. A new installation has none of it.
EMPTY_LISTS = (
    "/relations",
    "/diagrams",
    "/soaw",
    "/adr",
    "/risks",
    "/todos",
    "/surveys",
    "/web-portals",
    "/saved-reports",
    "/bookmarks",
    "/data-models",
    "/reference-models",
)

failures: list[str] = []
passed = 0


def check(name: str, ok: bool, detail: object = "") -> bool:
    global passed
    if ok:
        passed += 1
        print(f"  ok    {name}")
    else:
        failures.append(name)
        print(f"  FAIL  {name}  {str(detail)[:400]}")
    return ok


class Api:
    def __init__(self, url: str) -> None:
        self.url = url.rstrip("/")
        self.token = ""

    def raw(self, method: str, path: str, body: bytes | None = None, kind: str = ""):
        request = urllib.request.Request(self.url + path, data=body, method=method)
        if kind:
            request.add_header("Content-Type", kind)
        if self.token:
            request.add_header("Authorization", f"Bearer {self.token}")
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                return response.status, response.read(), response.headers
        except urllib.error.HTTPError as error:
            return error.code, error.read(), error.headers

    def call(self, method: str, path: str, data: object = None):
        body = None if data is None else json.dumps(data).encode()
        status, content, _ = self.raw(
            method, "/api/v1" + path, body, "application/json" if body else ""
        )
        try:
            return status, json.loads(content) if content else None
        except ValueError:
            return status, content[:300]

    def get(self, path: str):
        status, data = self.call("GET", path)
        if status != 200:
            raise SystemExit(f"GET {path} answered {status}: {data}")
        return data

    def login(self, email: str, password: str):
        body = json.dumps({"email": email, "password": password}).encode()
        status, content, headers = self.raw("POST", "/api/v1/auth/login", body, "application/json")
        if status == 200:
            self.token = json.loads(content)["access_token"]
        return status, headers

    def upload(self, path: str, name: str, content: bytes):
        mark = uuid.uuid4().hex
        body = (
            (
                f'--{mark}\r\nContent-Disposition: form-data; name="file"; filename="{name}"\r\n'
                f"Content-Type: application/pdf\r\n\r\n"
            ).encode()
            + content
            + f"\r\n--{mark}--\r\n".encode()
        )
        return self.raw("POST", "/api/v1" + path, body, f"multipart/form-data; boundary={mark}")


def rows(data: object) -> list:
    """The rows of a list endpoint, whichever of the usual shapes it has."""
    if isinstance(data, list):
        return data
    for key in ("items", "rows", "results", "entries", "models"):
        if isinstance(data, dict) and isinstance(data.get(key), list):
            return data[key]
    return [data]


def digest(data: object) -> str:
    return hashlib.sha256(json.dumps(data, sort_keys=True, default=str).encode()).hexdigest()


def fingerprint(api: Api) -> dict:
    """Counts and hashes of the content; equal before and after a restart or restore."""
    types = api.get("/metamodel/types?include_hidden=true")
    links = api.get("/metamodel/relation-types?include_hidden=true")
    cards = sorted(rows(api.get("/cards?page_size=500")), key=lambda c: c["id"])
    files = {}
    for card in cards:
        for item in api.get(f"/cards/{card['id']}/file-attachments"):
            status, content, _ = api.raw("GET", f"/api/v1/file-attachments/{item['id']}/download")
            files[item["id"]] = [status, hashlib.sha256(content).hexdigest()]
    keep = ("id", "type", "name", "description", "attributes", "lifecycle", "status", "updated_at")
    relations = rows(api.get("/relations"))
    return {
        "types": len(types),
        "types_hash": digest(sorted(types, key=lambda t: t["key"])),
        "relation_types": len(links),
        "relation_types_hash": digest(sorted(links, key=lambda t: t["key"])),
        "release": digest(api.get("/metamodel/release")),
        "roles": digest(sorted(rows(api.get("/roles")), key=lambda r: r["key"])),
        "principles": len(api.get("/metamodel/principles")),
        "standards": len(api.get("/metamodel/standards")),
        "users": sorted(u["email"] for u in rows(api.get("/users"))),
        "cards": len(cards),
        "cards_hash": digest([{k: c.get(k) for k in keep} for c in cards]),
        "relations": sorted([r["type"], r["source_id"], r["target_id"]] for r in relations),
        "diagrams": sorted(d["name"] for d in rows(api.get("/diagrams"))),
        "files": files,
    }


def check_closed(api: Api, email: str) -> None:
    print("Closed to strangers")
    for path in ("/cards", "/users", "/metamodel/types", "/settings/email", "/admin/audit-log"):
        status, _ = api.call("GET", path)
        check(f"GET {path} without signing in is refused", status in (401, 403), status)
    status, data = api.call(
        "POST",
        "/auth/register",
        {"email": "stranger@example.com", "password": "Stranger-123456", "display_name": "S"},
    )
    check("self-registration is refused", status in (401, 403, 404), (status, data))
    status, _ = api.login(email, "Wrong-Password-1")
    check("a wrong password is refused", status == 401, status)
    status, _, _ = api.raw("GET", "/api/docs")
    check("the interactive API page is not public", status in (401, 403, 404), status)


def check_fresh(api: Api, email: str) -> None:
    print("Only the metamodel and the administrator exist")
    release = api.get("/metamodel/release")
    text = json.dumps(release)
    check(f"GovOrg {RELEASE['version']} is installed", RELEASE["version"] in text, text[:300])
    types = [t for t in api.get("/metamodel/types?include_hidden=true") if not t.get("is_hidden")]
    check(
        f"{RELEASE['counts']['blocks']} building blocks",
        len(types) == RELEASE["counts"]["blocks"],
        len(types),
    )
    check("relationship types are installed", len(api.get("/metamodel/relation-types")) > 400)
    users = rows(api.get("/users"))
    check("one user, the administrator", [u["email"] for u in users] == [email], users)
    cards = api.get("/cards?page_size=5")
    check("no cards", cards["total"] == 0, cards["total"])
    if cards["total"]:
        raise SystemExit("Stopped: this installation holds cards, so it is not a new one.")
    for path in EMPTY_LISTS:
        status, data = api.call("GET", path)
        found = rows(data) if status == 200 else data
        check(f"nothing in {path}", status == 200 and found == [], (status, found))


def check_functions(api: Api) -> None:
    print("Essential functions")
    suffix = "Install check"
    made: dict[str, dict] = {}
    for kind in ("OrganizationalUnit", "BusinessCapability", "Application"):
        status, card = api.call("POST", "/cards", {"type": kind, "name": f"{suffix} {kind}"})
        if check(f"create a card: {kind}", status == 201, (status, card)):
            made[kind] = card
    app = made["Application"]
    status, card = api.call(
        "PATCH", f"/cards/{app['id']}", {"description": "Edited by the check. نص عربي."}
    )
    check("edit a card, Arabic text kept", status == 200 and "نص عربي" in card["description"])
    types = {t["key"]: t for t in api.get("/metamodel/relation-types")}
    link = next(
        t
        for t in types.values()
        if t["source_type_key"] == "Application" and t["target_type_key"] == "BusinessCapability"
    )
    ends = {"source_id": app["id"], "target_id": made["BusinessCapability"]["id"]}
    status, data = api.call("POST", "/relations", {"type": link["key"], **ends})
    check(f"relate two cards ({link['label']})", status == 201, (status, data))
    status, data = api.call("POST", "/relations", {"type": "noSuchType", **ends})
    check("an unknown relationship type is refused", status in (400, 404, 422), (status, data))
    found = api.get("/cards?search=" + urllib.parse.quote(f"{suffix} Application"))
    check("search finds the card", found["total"] == 1, found["total"])
    check("the card has a history", bool(rows(api.get(f"/cards/{app['id']}/history"))))
    status, content, _ = api.upload(f"/cards/{app['id']}/file-attachments", "check.pdf", FILE)
    if check("upload a file", status == 201, (status, content[:200])):
        item = json.loads(content)
        status, content, _ = api.raw("GET", f"/api/v1/file-attachments/{item['id']}/download")
        check("download the same file", status == 200 and content == FILE, status)
    status, data = api.call("PATCH", "/metamodel/types/Application", {"color": "#336699"})
    check("the administrator changes a card type's colour", status == 200, (status, data))
    status, data = api.call("POST", "/diagrams", {"name": f"{suffix} diagram", "type": "free_draw"})
    check("create a diagram", status == 201, (status, data))
    for path in ("/reports/dashboard", "/settings/bootstrap", "/reports/data-quality"):
        status, data = api.call("GET", path)
        check(f"GET {path}", status == 200, (status, data))
    status, content, _ = api.raw("GET", "/api/v1/cards/export/csv")
    check("export the inventory", status == 200 and suffix.encode() in content, status)

    password = "Viewer-" + uuid.uuid4().hex[:16]
    person = {"email": "viewer@example.com", "display_name": "Viewer", "role": "viewer"}
    status, data = api.call("POST", "/users", {**person, "password": password})
    if check("the administrator creates a user", status == 201, (status, data)):
        viewer = Api(api.url)
        check("the user signs in", viewer.login(person["email"], password)[0] == 200)
        status, _ = viewer.call("GET", "/cards")
        check("a viewer reads cards", status == 200, status)
        attempts = (
            ("POST", "/cards", {"type": "Application", "name": "Refused"}),
            ("DELETE", f"/cards/{app['id']}", None),
            ("POST", "/users", {**person, "email": "x@example.com", "password": password}),
            ("GET", "/admin/audit-log", None),
            ("GET", "/settings/email", None),
        )
        for method, path, body in attempts:
            status, _ = viewer.call(method, path, body)
            check(f"a viewer may not {method} {path.split('/')[1]}", status == 403, status)


def check_gateway(api: Api) -> None:
    print("Web server")
    status, content, headers = api.raw("GET", "/")
    check("the application page is served", status == 200 and b'id="root"' in content, status)
    for name in ("Content-Security-Policy", "X-Content-Type-Options", "Referrer-Policy"):
        check(f"header {name}", bool(headers.get(name)))
    status, content, _ = api.raw("GET", "/inventory")
    check("a deep link opens the application", status == 200 and b'id="root"' in content, status)
    status, content, _ = api.raw("GET", "/drawio/index.html")
    check("the diagram editor is served", status == 200 and b"email_off" in content, status)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("phase", choices=("fresh", "same"))
    parser.add_argument("--url", required=True)
    parser.add_argument("--state", required=True, type=Path)
    parser.add_argument("--gateway", action="store_true", help="also check the web server")
    args = parser.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="replace")

    email = os.environ["TURBO_EA_BOOTSTRAP_ADMIN_EMAIL"]
    password = os.environ["TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD"]
    api = Api(args.url)

    status, content, _ = api.raw("GET", "/api/health")
    health = json.loads(content) if status == 200 else {}
    check(f"healthy, version {VERSION}", health.get("version") == VERSION, (status, health))
    if args.phase == "fresh":
        check_closed(api, email)
    status, headers = api.login(email, password)
    if not check("the first administrator signs in", status == 200, status):
        return 1
    cookie = headers.get("Set-Cookie") or ""
    check("the session cookie is HttpOnly", "httponly" in cookie.lower(), cookie[:20])
    check("the account is an administrator", api.get("/auth/me")["role"] == "admin")
    if args.gateway:
        check_gateway(api)

    if args.phase == "fresh":
        check_fresh(api, email)
        check_functions(api)
        args.state.write_text(json.dumps(fingerprint(api), indent=1), encoding="utf-8")
    else:
        print("Same content as before")
        before = json.loads(args.state.read_text(encoding="utf-8"))
        now = fingerprint(api)
        for key, value in before.items():
            check(f"{key} unchanged", now.get(key) == value, (value, now.get(key)))

    print(f"\n{passed} passed, {len(failures)} failed")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
