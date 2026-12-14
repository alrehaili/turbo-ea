"""The OpenMetadata REST client: GET only, bounded, no redirects.

Every request re-checks the origin against the operator's allowlist, resolves
the host once and checks every address (``egress``), then connects to that
address with the original Host header and TLS SNI. A 3xx is refused, never
followed. Bodies are streamed and cut off at ``Budget.max_response_bytes``.
Retries (at most two) only on 429 / 502 / 503 / 504 and never past the
deadline. At most ``MAX_CONCURRENCY`` requests run at once in this process.

Nothing here ever asks for sample data, profiles, queries, usage, test suites
or a service's connection configuration: callers pass explicit ``fields``.
"""

from __future__ import annotations

import asyncio
import ipaddress
import json
import time
from dataclasses import dataclass, field
from typing import Any

import httpx

from app.services.catalog import egress, errors
from app.services.catalog.errors import CatalogError

API_PREFIX = "/api/v1"
MAX_CONCURRENCY = 4
MAX_RETRIES = 2
_RETRY_STATUSES = frozenset({429, 502, 503, 504})

_semaphore: asyncio.Semaphore | None = None

# Tests swap in an ``httpx.MockTransport``; production leaves it ``None``.
default_transport: httpx.AsyncBaseTransport | None = None


def _sem() -> asyncio.Semaphore:
    global _semaphore
    if _semaphore is None:
        _semaphore = asyncio.Semaphore(MAX_CONCURRENCY)
    return _semaphore


@dataclass
class Budget:
    """What one Turbo EA request may spend upstream."""

    wall_seconds: float = 45.0
    max_calls: int = 40
    max_response_bytes: int = 16 * 1024 * 1024
    started: float = field(default_factory=time.monotonic)
    calls: int = 0

    def remaining(self) -> float:
        return self.wall_seconds - (time.monotonic() - self.started)

    def spend_call(self) -> None:
        if self.calls >= self.max_calls:
            raise CatalogError(
                errors.LIMIT_EXCEEDED,
                413,
                "The request needs more catalog calls than allowed; select fewer tables.",
            )
        if self.remaining() <= 0:
            raise CatalogError(errors.UNAVAILABLE, 504, "The catalog did not answer in time.")
        self.calls += 1


def _status_error(status: int) -> CatalogError:
    if status == 401:
        return CatalogError(errors.UNAUTHORIZED, 502, "The catalog rejected the credential.")
    if status == 403:
        return CatalogError(errors.FORBIDDEN, 502, "The catalog refused this read.")
    if status == 404:
        return CatalogError(errors.NOT_FOUND, 404, "The catalog has no such object.")
    if status == 429:
        return CatalogError(errors.RATE_LIMITED, 503, "The catalog is rate-limiting requests.")
    if 300 <= status < 400:
        return CatalogError(
            errors.REDIRECT_REFUSED, 502, "The catalog answered with a redirect; not followed."
        )
    return CatalogError(errors.UNAVAILABLE, 502, f"The catalog answered with status {status}.")


def unreachable_message(host: str) -> str:
    """Why a server could not be reached, with the one cause worth naming.

    Turbo EA usually runs in a container, where ``localhost`` is the container
    itself, so a catalog on the same computer is never at ``localhost``.
    """
    message = "The catalog could not be reached."
    try:
        loopback = ipaddress.ip_address(host).is_loopback
    except ValueError:
        loopback = host == "localhost" or host.endswith(".localhost")
    if loopback:
        message += " In Docker, use host.docker.internal instead of localhost."
    return message


class OpenMetadataClient:
    def __init__(
        self,
        base_url: str,
        token: str,
        timeout_seconds: float,
        budget: Budget | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._base_url = base_url
        self._token = token
        self._timeout = float(timeout_seconds)
        self.budget = budget or Budget()
        self._transport = transport

    async def get(self, path: str, params: dict[str, Any] | None = None) -> Any:
        """GET ``/api/v1{path}`` and return its JSON. The only verb there is."""
        if not path.startswith("/") or ".." in path or "?" in path or "#" in path:
            raise CatalogError(errors.BAD_REQUEST, 400, "Invalid catalog path.")
        attempt = 0
        while True:
            self.budget.spend_call()
            try:
                return await self._once(path, params)
            except _RetryError as retry:
                attempt += 1
                delay = 0.5 * (2 ** (attempt - 1))
                if attempt > MAX_RETRIES or self.budget.remaining() <= delay:
                    raise _status_error(retry.status) from None
                await asyncio.sleep(delay)

    async def _once(self, path: str, params: dict[str, Any] | None) -> Any:
        # Re-checked on every call: an origin the operator removed stops here.
        origin = egress.check_origin(self._base_url)
        address = await egress.resolve_checked(origin)
        url = egress.pinned_url(origin, address, API_PREFIX + path)
        timeout = max(0.5, min(self._timeout, self.budget.remaining()))
        headers = {
            "Host": egress.host_header(origin),
            "Accept": "application/json",
            "Authorization": f"Bearer {self._token}",
        }
        extensions = {"sni_hostname": origin.host} if origin.scheme == "https" else {}
        async with _sem():
            try:
                async with httpx.AsyncClient(
                    transport=self._transport or default_transport,
                    follow_redirects=False,
                    timeout=httpx.Timeout(timeout),
                    verify=True,
                    trust_env=False,
                ) as client:
                    request = client.build_request(
                        "GET", url, params=params, headers=headers, extensions=extensions
                    )
                    response = await client.send(request, stream=True)
                    try:
                        if response.status_code in _RETRY_STATUSES:
                            raise _RetryError(response.status_code)
                        if response.status_code != 200:
                            raise _status_error(response.status_code)
                        body = await self._read_capped(response)
                    finally:
                        await response.aclose()
            except (CatalogError, _RetryError):
                raise
            except httpx.TimeoutException as exc:
                raise CatalogError(
                    errors.UNAVAILABLE, 504, "The catalog did not answer in time."
                ) from exc
            except httpx.HTTPError as exc:
                raise CatalogError(
                    errors.UNAVAILABLE, 502, unreachable_message(origin.host)
                ) from exc
        try:
            return json.loads(body)
        except ValueError as exc:
            raise CatalogError(errors.MALFORMED, 502, "The catalog answer was not JSON.") from exc

    async def _read_capped(self, response: httpx.Response) -> bytes:
        cap = self.budget.max_response_bytes
        chunks: list[bytes] = []
        size = 0
        async for chunk in response.aiter_bytes():
            size += len(chunk)
            if size > cap:
                raise CatalogError(
                    errors.LIMIT_EXCEEDED, 413, "A catalog answer was larger than allowed."
                )
            chunks.append(chunk)
        return b"".join(chunks)


class _RetryError(Exception):
    def __init__(self, status: int) -> None:
        super().__init__(status)
        self.status = status
