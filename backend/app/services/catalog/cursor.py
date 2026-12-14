"""Signed paging cursors: a client can carry one back but cannot steer it.

The payload is bound to the connection and schema; anything altered, or used
with another connection or schema, is refused with ``CATALOG_BAD_CURSOR``.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json

from app.config import settings
from app.services.catalog import errors
from app.services.catalog.errors import CatalogError


def _key() -> bytes:
    return hashlib.sha256(b"turbo-ea:catalog-cursor:" + settings.SECRET_KEY.encode()).digest()


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def sign(connection_id: str, schema_id: str, offset: int, q: str) -> str:
    body = json.dumps(
        {"c": connection_id, "s": schema_id, "o": offset, "q": q}, separators=(",", ":")
    ).encode()
    mac = hmac.new(_key(), body, hashlib.sha256).digest()[:16]
    return f"{_b64(body)}.{_b64(mac)}"


def verify(token: str, connection_id: str, schema_id: str, q: str) -> int:
    """The offset the cursor carries, if it is genuine and bound to these values."""
    bad = CatalogError(errors.BAD_CURSOR, 400, "The paging cursor is not valid here.")
    if not isinstance(token, str) or len(token) > 512 or token.count(".") != 1:
        raise bad
    body_txt, mac_txt = token.split(".")
    try:
        body, mac = _unb64(body_txt), _unb64(mac_txt)
    except (ValueError, TypeError):
        raise bad from None
    if not hmac.compare_digest(mac, hmac.new(_key(), body, hashlib.sha256).digest()[:16]):
        raise bad
    try:
        data = json.loads(body)
    except ValueError:
        raise bad from None
    if data.get("c") != connection_id or data.get("s") != schema_id or data.get("q") != q:
        raise bad
    offset = data.get("o")
    if not isinstance(offset, int) or offset < 0:
        raise bad
    return offset
