"""The API pages load nothing from another host (INF-01).

One copy of Swagger UI in ``app/static/swagger-ui`` serves both the backend's
own development page and the user manual, where ``swagger_ui_hook`` adds it to
every build.
"""

from __future__ import annotations

import importlib.util
import re
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.api_docs import ASSETS_URL, DOCS_URL, SWAGGER_UI_DIR, register_api_docs

_ROOT = Path(__file__).resolve().parents[3]
_spec = importlib.util.spec_from_file_location(
    "swagger_ui_hook", _ROOT / "scripts" / "docs" / "swagger_ui_hook.py"
)
hook = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(hook)


def _client() -> TestClient:
    app = FastAPI(title="Turbo EA", docs_url=None, openapi_url="/api/openapi.json")
    register_api_docs(app)
    return TestClient(app)


class TestDevelopmentPage:
    def test_every_file_of_the_page_comes_from_the_backend(self):
        client = _client()
        page = client.get(DOCS_URL)
        assert page.status_code == 200
        files = re.findall(r'(?:src|href)="([^"]+)"', page.text)
        assert len(files) == 3
        for url in files:
            assert url.startswith(f"{ASSETS_URL}/"), url
            assert client.get(url).status_code == 200, url
        assert "/api/openapi.json" in page.text

    def test_the_page_is_not_part_of_the_api(self):
        assert DOCS_URL not in _client().get("/api/openapi.json").json()["paths"]


class TestManual:
    def test_a_build_carries_swagger_ui_with_its_licence(self, tmp_path):
        hook.on_post_build({"site_dir": str(tmp_path)})
        built = tmp_path / "assets" / "swagger-ui"
        assert {f.name for f in built.iterdir()} == {f.name for f in SWAGGER_UI_DIR.iterdir()}
        assert (built / "LICENSE").is_file()
        bundle = "swagger-ui-bundle.js"
        assert (built / bundle).read_bytes() == (SWAGGER_UI_DIR / bundle).read_bytes()

    def test_every_language_loads_the_copy_in_the_manual(self):
        pages = sorted((_ROOT / "docs" / "admin").glob("api*.md"))
        assert len(pages) == 10
        for page in pages:
            text = page.read_text(encoding="utf-8")
            # A translated page is one folder deeper in the built site.
            up = "../../" if page.name == "api.md" else "../../../"
            loaded = re.findall(r'(?:src|href)="([^"]*swagger-ui[^"]*)"', text)
            assert loaded, page.name
            assert all(u.startswith(f"{up}assets/swagger-ui/") for u in loaded), page.name
