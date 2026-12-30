"""MkDocs hook: serve the API page's Swagger UI from the manual itself.

The files live once in the repository, where the backend serves them for its own
development page (``backend/app/static/swagger-ui``). This hook adds them to
every build of the manual under ``assets/swagger-ui/``, so the API reference
works without an internet connection.
"""

from __future__ import annotations

from pathlib import Path

SOURCE = Path(__file__).resolve().parents[2] / "backend" / "app" / "static" / "swagger-ui"
TARGET = "assets/swagger-ui"


def swagger_files() -> dict[str, Path]:
    """Each path in the built manual with the file it is copied from."""
    return {f"{TARGET}/{f.name}": f for f in sorted(SOURCE.iterdir()) if f.is_file()}


def on_post_build(config, **_kwargs) -> None:
    site = Path(config["site_dir"])
    for target, source in swagger_files().items():
        out = site / target
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(source.read_bytes())
