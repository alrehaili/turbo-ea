"""The error a data-model service raises for the route to turn into an answer."""

from __future__ import annotations

from typing import Any


class ServiceError(Exception):
    def __init__(self, status: int, code: str, message: str, **extra: Any):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.extra = extra

    def as_detail(self) -> dict:
        return {"code": self.code, "message": self.message, **self.extra}
