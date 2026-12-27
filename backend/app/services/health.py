"""Can the application reach its database? Asked by ``GET /api/health``.

The address is public and probes call it every few seconds, so a verdict is kept
for a moment and one check runs at a time: however many callers there are, they
cost one pooled connection. The reason of a failure goes to the log, never to
the caller.
"""

from __future__ import annotations

import asyncio
import logging
import time

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.database import async_session

logger = logging.getLogger(__name__)

# Below the 4 seconds the container health checks wait for an answer.
CHECK_TIMEOUT_SECONDS = 3.0
VERDICT_SECONDS = 2.0


class DatabaseProbe:
    def __init__(
        self,
        sessions: async_sessionmaker[AsyncSession],
        timeout: float = CHECK_TIMEOUT_SECONDS,
        keep: float = VERDICT_SECONDS,
    ) -> None:
        self._sessions = sessions
        self._timeout = timeout
        self._keep = keep
        self._lock = asyncio.Lock()
        self._reachable = True
        self._valid_until = 0.0

    async def reachable(self) -> bool:
        async with self._lock:
            if time.monotonic() < self._valid_until:
                return self._reachable
            before = self._reachable
            self._reachable = await self._check(log=before)
            if self._reachable and not before:
                logger.info("The database answers again")
            self._valid_until = time.monotonic() + self._keep
            return self._reachable

    async def _check(self, log: bool) -> bool:
        try:
            async with asyncio.timeout(self._timeout), self._sessions() as session:
                await session.execute(select(1))
        except Exception as exc:  # whatever the driver raises, the answer is "no"
            if log:  # once per outage, not once per probe
                logger.error("The database does not answer: %s", type(exc).__name__)
            return False
        return True


database_probe = DatabaseProbe(async_session)
