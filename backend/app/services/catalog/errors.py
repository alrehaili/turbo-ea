"""One error taxonomy for every catalog call.

``code`` is stable and shown to the UI (translated there); ``message`` is a
short English sentence with no credential, no response body and no name the
caller may not see.
"""

from __future__ import annotations


class CatalogError(Exception):
    def __init__(self, code: str, status: int, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.status = status
        self.message = message

    def detail(self) -> dict[str, str]:
        return {"code": self.code, "message": self.message}


# HTTP status Turbo EA answers with for each code.
UNAUTHORIZED = "CATALOG_UNAUTHORIZED"  # the source rejected the credential
FORBIDDEN = "CATALOG_FORBIDDEN"  # the source refused the call
NOT_FOUND = "CATALOG_NOT_FOUND"
RATE_LIMITED = "CATALOG_RATE_LIMITED"
UNAVAILABLE = "CATALOG_UNAVAILABLE"
MALFORMED = "CATALOG_MALFORMED"
REDIRECT_REFUSED = "CATALOG_REDIRECT_REFUSED"
EGRESS_DENIED = "CATALOG_EGRESS_DENIED"
SCOPE_DENIED = "CATALOG_SCOPE_DENIED"
LIMIT_EXCEEDED = "CATALOG_LIMIT_EXCEEDED"
NOT_CONFIGURED = "CATALOG_NOT_CONFIGURED"
BAD_CURSOR = "CATALOG_BAD_CURSOR"
BAD_REQUEST = "CATALOG_BAD_REQUEST"
