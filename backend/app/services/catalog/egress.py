"""Where a catalog connection may send a request — decided by the operator.

The rules (Gate 0 review §R.1):

- A connection's base URL is an **origin** (``scheme://host[:port]``, no
  credentials, path, query or fragment) that must be listed exactly in
  ``CATALOG_ALLOWED_ORIGINS``. It is checked on create, update and before
  every request, so removing an origin from the environment stops a stored
  connection at once. Nothing an administrator saves widens the list.
- ``https`` by default; ``http`` only for an origin also in
  ``CATALOG_DEV_HTTP_ORIGINS``.
- Every address the host resolves to is checked when the request is made;
  loopback, private, link-local, shared (CGNAT), multicast, reserved and
  unspecified addresses are refused unless the origin is also in
  ``CATALOG_PRIVATE_ORIGINS``. There is no global switch.
- The host is resolved once per request and the connection is made to the
  checked address (``pinned_url``), so a second DNS answer cannot redirect it.
"""

from __future__ import annotations

import asyncio
import ipaddress
import socket
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from urllib.parse import urlsplit

from app.config import settings
from app.services.catalog import errors
from app.services.catalog.errors import CatalogError

_DEFAULT_PORTS = {"http": 80, "https": 443}
_SHARED = ipaddress.ip_network("100.64.0.0/10")


@dataclass(frozen=True)
class Origin:
    scheme: str
    host: str  # lower-case; IPv6 without brackets
    port: int

    def __str__(self) -> str:
        host = f"[{self.host}]" if ":" in self.host else self.host
        return f"{self.scheme}://{host}:{self.port}"


def parse_origin(url: str) -> Origin:
    """An origin from a URL that must be nothing but an origin."""
    raw = (url or "").strip()
    try:
        parts = urlsplit(raw)
        port = parts.port
    except ValueError as exc:
        raise CatalogError(errors.BAD_REQUEST, 422, "The server address is not valid.") from exc
    scheme = parts.scheme.lower()
    if scheme not in _DEFAULT_PORTS or not parts.hostname:
        raise CatalogError(errors.BAD_REQUEST, 422, "The server address must be http(s)://host.")
    if parts.username or parts.password:
        raise CatalogError(errors.BAD_REQUEST, 422, "The server address must not hold credentials.")
    if parts.path not in ("", "/") or parts.query or parts.fragment:
        raise CatalogError(
            errors.BAD_REQUEST, 422, "The server address must be an origin, with no path."
        )
    return Origin(scheme, parts.hostname.lower(), port or _DEFAULT_PORTS[scheme])


def _origin_set(raw: str) -> set[Origin]:
    out: set[Origin] = set()
    for entry in (raw or "").split(","):
        entry = entry.strip()
        if not entry:
            continue
        try:
            out.add(parse_origin(entry))
        except CatalogError:
            continue  # a malformed operator entry allows nothing
    return out


def allowed_origins() -> list[Origin]:
    """The operator's allowed origins, read now (never cached)."""
    return sorted(_origin_set(settings.CATALOG_ALLOWED_ORIGINS), key=str)


def check_origin(url: str) -> Origin:
    """The origin of ``url`` if the operator allows it; else ``EGRESS_DENIED``."""
    origin = parse_origin(url)
    if origin not in _origin_set(settings.CATALOG_ALLOWED_ORIGINS):
        raise CatalogError(
            errors.EGRESS_DENIED,
            403,
            "This server is not on the operator's list of allowed catalog servers.",
        )
    if origin.scheme == "http" and origin not in _origin_set(settings.CATALOG_DEV_HTTP_ORIGINS):
        raise CatalogError(
            errors.EGRESS_DENIED, 403, "Plain http is not allowed for this server; use https."
        )
    return origin


def is_restricted_address(addr: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    """True for an address no catalog request may reach without an exception."""
    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped is not None:
        addr = addr.ipv4_mapped
    return (
        addr.is_private
        or addr.is_loopback
        or addr.is_link_local
        or addr.is_multicast
        or addr.is_reserved
        or addr.is_unspecified
        or (isinstance(addr, ipaddress.IPv4Address) and addr in _SHARED)
    )


Resolver = Callable[[str, int], Awaitable[list[str]]]


async def system_resolve(host: str, port: int) -> list[str]:
    loop = asyncio.get_running_loop()
    infos = await loop.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    return sorted({str(info[4][0]) for info in infos})


# Swapped by tests for a fake resolver.
resolver: Resolver = system_resolve


async def resolve_checked(origin: Origin) -> str:
    """One checked address for ``origin``; every resolved address must pass."""
    try:
        literal = ipaddress.ip_address(origin.host)
        addresses = [str(literal)]
    except ValueError:
        try:
            addresses = await resolver(origin.host, origin.port)
        except OSError as exc:
            raise CatalogError(
                errors.UNAVAILABLE, 502, "The catalog server name could not be resolved."
            ) from exc
    if not addresses:
        raise CatalogError(errors.UNAVAILABLE, 502, "The catalog server name did not resolve.")
    private_ok = origin in _origin_set(settings.CATALOG_PRIVATE_ORIGINS)
    for raw in addresses:
        addr = ipaddress.ip_address(raw)
        if is_restricted_address(addr) and not private_ok:
            raise CatalogError(
                errors.EGRESS_DENIED,
                403,
                "The catalog server resolves to a private address that is not allowed.",
            )
    return addresses[0]


def pinned_url(origin: Origin, address: str, path: str) -> str:
    """The request URL aimed at the checked address (Host / SNI keep the name)."""
    host = f"[{address}]" if ":" in address else address
    return f"{origin.scheme}://{host}:{origin.port}{path}"


def host_header(origin: Origin) -> str:
    host = f"[{origin.host}]" if ":" in origin.host else origin.host
    if origin.port == _DEFAULT_PORTS[origin.scheme]:
        return host
    return f"{host}:{origin.port}"
