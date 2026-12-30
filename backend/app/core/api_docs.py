"""The development API page (``/api/docs``), served without another host.

FastAPI's own page loads Swagger UI from a CDN. This one loads the copy in
``app/static/swagger-ui``, which the user manual also ships
(``scripts/docs/swagger_ui_hook.py``).
"""

from pathlib import Path

from fastapi import FastAPI
from fastapi.openapi.docs import get_swagger_ui_html
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles

SWAGGER_UI_DIR = Path(__file__).resolve().parents[1] / "static" / "swagger-ui"
DOCS_URL = "/api/docs"
ASSETS_URL = "/api/docs-assets"


def register_api_docs(app: FastAPI) -> None:
    """Add the page and its files to ``app``. Called in development only."""
    app.mount(ASSETS_URL, StaticFiles(directory=SWAGGER_UI_DIR), name="api-docs-assets")

    @app.get(DOCS_URL, include_in_schema=False)
    async def api_docs() -> HTMLResponse:
        return get_swagger_ui_html(
            openapi_url=app.openapi_url or "",
            title=f"{app.title} - Swagger UI",
            swagger_js_url=f"{ASSETS_URL}/swagger-ui-bundle.js",
            swagger_css_url=f"{ASSETS_URL}/swagger-ui.css",
            swagger_favicon_url=f"{ASSETS_URL}/favicon-32x32.png",
        )
