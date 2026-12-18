"""Security response headers (CSP without unsafe-inline scripts) and body size limit middleware."""

from __future__ import annotations

from collections.abc import Awaitable, Callable

from fastapi import Request, Response
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.types import ASGIApp

CONTENT_SECURITY_POLICY = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self'; "
    "img-src 'self' data:; "
    "connect-src 'self'; "
    "font-src 'self'; "
    "object-src 'none'; "
    "base-uri 'self'; "
    "frame-ancestors 'none'; "
    "form-action 'self'"
)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Attach mandatory HTTP security headers and HSTS when served over HTTPS."""

    def __init__(self, app: ASGIApp, *, force_hsts: bool = False) -> None:
        super().__init__(app)
        self._force_hsts = bool(force_hsts)

    async def dispatch(
        self,
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        response = await call_next(request)
        response.headers.setdefault("Content-Security-Policy", CONTENT_SECURITY_POLICY)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault(
            "Permissions-Policy",
            "camera=(), microphone=(), geolocation=()",
        )
        response.headers.setdefault("X-Frame-Options", "DENY")
        is_https = (
            self._force_hsts
            or request.url.scheme == "https"
            or request.headers.get("x-forwarded-proto", "").strip().lower() == "https"
        )
        if is_https:
            response.headers.setdefault(
                "Strict-Transport-Security",
                "max-age=31536000; includeSubDomains",
            )
        return response


class RequestSizeLimitMiddleware(BaseHTTPMiddleware):
    """Reject requests exceeding the configured maximum payload size (413)."""

    def __init__(self, app: ASGIApp, *, max_body_bytes: int) -> None:
        super().__init__(app)
        self._max_bytes = max(1024, int(max_body_bytes))

    async def dispatch(
        self,
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        for hdr_name, hdr_value in request.headers.raw:
            if len(hdr_name) > 256 or len(hdr_value) > 8192:
                return JSONResponse(
                    status_code=431,
                    content={
                        "detail": "Request header fields too large.",
                        "code": "http_431",
                        "errors": None,
                    },
                )
        raw_len = request.headers.get("content-length")
        if raw_len is not None:
            try:
                content_len = int(raw_len)
            except ValueError:
                return JSONResponse(
                    status_code=400,
                    content={
                        "detail": "Invalid Content-Length.",
                        "code": "http_400",
                        "errors": None,
                    },
                )
            if content_len > self._max_bytes:
                return JSONResponse(
                    status_code=413,
                    content={
                        "detail": "Request body too large.",
                        "code": "payload_too_large",
                        "errors": None,
                    },
                )

        body = await request.body()
        if len(body) > self._max_bytes:
            return JSONResponse(
                status_code=413,
                content={
                    "detail": "Request body too large.",
                    "code": "payload_too_large",
                    "errors": None,
                },
            )
        return await call_next(request)
