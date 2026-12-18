"""Structured JSON logging with request IDs, secret/PII redaction, and health counters."""

from __future__ import annotations

import json
import logging
import re
import threading
import time
import uuid
from collections.abc import Awaitable, Callable, Mapping, Sequence
from contextvars import ContextVar
from datetime import UTC, datetime
from typing import Any, TypedDict, cast

from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.types import ASGIApp

APP_LOGGER_NAME = "phantom_radar"
REQUEST_ID_HEADER = "X-Request-ID"
_SAFE_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9_-]{8,64}$")

request_id_var: ContextVar[str] = ContextVar("request_id", default="-")

_SENSITIVE_KEY_NAMES: frozenset[str] = frozenset(
    {
        "password",
        "password_hash",
        "new_password",
        "current_password",
        "passwd",
        "session_secret",
        "session_id",
        "session_token",
        "cookie",
        "set_cookie",
        "authorization",
        "invite_code",
        "code_hash",
        "reset_token",
        "token",
        "secret",
        "database_url",
        "connection_string",
        "client_ip",
        "email",
    }
)

_SECRET_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "session_cookie",
        re.compile(
            r"(?i)\b(?:phantom_radar_session|session_id|session_token|csrftoken)\s*[=:]\s*([^\s;,\"'}\]]+)"
        ),
    ),
    (
        "bearer_token",
        re.compile(r"(?i)\bBearer\s+([A-Za-z0-9._~+/=-]{8,})"),
    ),
    (
        "argon2_hash",
        re.compile(r"(\$argon2(?:id|i|d)\$[^\s\"'}\]]+)"),
    ),
    (
        "connection_string",
        re.compile(
            r"(?i)\b((?:postgres(?:ql)?|mysql|mariadb|mssql|oracle|redis|amqp|sqlite(?:\+\w+)?)://[^\s\"'}\]]+)"
        ),
    ),
    (
        "secret_assignment",
        re.compile(
            r"(?i)\b(session_secret|password_hash|new_password|current_password|password|passwd|invite_code|reset_token|api_key|secret_key|database_url)\s*[=:]\s*[\"']?(?!\[REDACTED\])([^\s\"',;}\]]{4,})"
        ),
    ),
    (
        "known_token_prefix",
        re.compile(
            r"\b((?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{12,}|github_pat_[A-Za-z0-9_]{16,}|AKIA[0-9A-Z]{16}|sk_live_[A-Za-z0-9]{12,})\b"
        ),
    ),
    (
        "pii_email",
        re.compile(r"\b([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})\b"),
    ),
    (
        "pii_ipv4",
        re.compile(
            r"\b((?:25[0-5]|2[0-4]\d|[01]?\d\d?)(?:\.(?:25[0-5]|2[0-4]\d|[01]?\d\d?)){3})\b"
        ),
    ),
)

_SAFE_SENTINELS: frozenset[str] = frozenset(
    {"[REDACTED]", "REDACTED", "None", "null", "true", "false"}
)


def get_request_id() -> str:
    """Return the active request correlation ID for the current execution context."""
    return request_id_var.get()


def find_sensitive_leaks(text: str) -> list[str]:
    """Scan log text for secret-like patterns, credentials, URIs, and PII; return finding tags."""
    if not text:
        return []
    findings: list[str] = []
    for kind, pattern in _SECRET_PATTERNS:
        for match in pattern.finditer(text):
            captured = match.group(match.lastindex or 0)
            if captured in _SAFE_SENTINELS or "[REDACTED]" in match.group(0):
                continue
            findings.append(f"{kind}@pos={match.start()}")
    return findings


def redact_sensitive(text: str) -> str:
    """Replace accidental secret, credential, connection URI, or PII matches with `[REDACTED]`."""
    cleaned = text
    for kind, pattern in _SECRET_PATTERNS:
        if kind == "secret_assignment":
            cleaned = pattern.sub(lambda m: f"{m.group(1)}=[REDACTED]", cleaned)
        else:
            cleaned = pattern.sub("[REDACTED]", cleaned)
    return cleaned


def _sanitize_value(val: object, *, key_hint: str | None = None) -> Any:
    if key_hint is not None and key_hint.strip().lower() in _SENSITIVE_KEY_NAMES:
        return "[REDACTED]"
    if val is None or isinstance(val, (bool, int, float)):
        return val
    if isinstance(val, Mapping):
        sanitized_map: dict[str, Any] = {}
        for k, v in cast(Mapping[object, object], val).items():
            key_str = str(k)
            sanitized_map[key_str] = _sanitize_value(v, key_hint=key_str)
        return sanitized_map
    if isinstance(val, (list, tuple)):
        return [_sanitize_value(item) for item in cast(Sequence[object], val)]
    return redact_sensitive(str(val))


class StructuredJsonFormatter(logging.Formatter):
    """Render log records as single-line redacted JSON containing correlation `request_id`."""

    def format(self, record: logging.LogRecord) -> str:
        ts = datetime.fromtimestamp(record.created, tz=UTC).isoformat()
        req_id = getattr(record, "request_id", None) or get_request_id()
        event = getattr(record, "event", "app.log")
        raw_fields = getattr(record, "fields", None)
        safe_fields: dict[str, Any] = (
            _sanitize_value(raw_fields) if isinstance(raw_fields, Mapping) else {}
        )
        payload: dict[str, Any] = {
            "timestamp": ts,
            "level": record.levelname,
            "logger": record.name,
            "request_id": redact_sensitive(str(req_id)),
            "event": redact_sensitive(str(event)),
            "message": redact_sensitive(record.getMessage()),
        }
        if safe_fields:
            payload["fields"] = safe_fields
        return json.dumps(payload, sort_keys=True, separators=(",", ":"))


def configure_structured_logging(level: int = logging.INFO) -> logging.Logger:
    """Ensure the `phantom_radar` logger emits single-line redacted JSON cleanly."""
    logger = logging.getLogger(APP_LOGGER_NAME)
    logger.setLevel(level)
    logger.propagate = True
    has_json_handler = any(
        isinstance(h.formatter, StructuredJsonFormatter) for h in logger.handlers
    )
    if not has_json_handler:
        handler = logging.StreamHandler()
        handler.setFormatter(StructuredJsonFormatter())
        logger.addHandler(handler)
    return logger


def log_structured_event(
    event: str,
    *,
    message: str = "",
    level: int = logging.INFO,
    fields: Mapping[str, Any] | None = None,
    logger_name: str = APP_LOGGER_NAME,
) -> None:
    """Emit a structured redacted JSON log record using the active `request_id`."""
    logger = logging.getLogger(logger_name)
    safe_msg = redact_sensitive(message or event)
    safe_fields = _sanitize_value(fields) if fields is not None else {}
    logger.log(
        level,
        safe_msg,
        extra={
            "request_id": get_request_id(),
            "event": redact_sensitive(event),
            "fields": safe_fields,
        },
    )


class JobDurationSnapshot(TypedDict):
    """Typed point-in-time snapshot of recorded job durations."""

    count: int
    total_ms: float
    avg_ms: float
    max_ms: float
    last_ms: float | None


class HealthMetricsSnapshot(TypedDict):
    """Typed point-in-time snapshot of operational counters."""

    requests: int
    failures: int
    auth_failures: int
    job_durations: JobDurationSnapshot


class HealthMetrics:
    """Thread-safe in-memory counters for HTTP requests, failures, auth failures, and jobs."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._requests = 0
        self._failures = 0
        self._auth_failures = 0
        self._job_count = 0
        self._job_total_ms = 0.0
        self._job_max_ms = 0.0
        self._job_last_ms: float | None = None

    def record_request(self, *, status_code: int) -> None:
        """Increment request counter and failure counter when `status_code >= 400`."""
        with self._lock:
            self._requests += 1
            if status_code >= 400:
                self._failures += 1

    def record_auth_failure(self, *, reason: str) -> None:
        """Increment `auth_failures` and log sanitized security event without credentials."""
        with self._lock:
            self._auth_failures += 1
        log_structured_event(
            "auth.failure",
            message=f"Authentication or authorization denied ({reason}).",
            level=logging.WARNING,
            fields={"reason": reason},
        )

    def record_job_duration(self, duration_ms: float) -> None:
        """Record elapsed execution time (milliseconds) of a completed background or batch job."""
        safe_ms = max(0.0, float(duration_ms))
        with self._lock:
            self._job_count += 1
            self._job_total_ms += safe_ms
            if safe_ms > self._job_max_ms:
                self._job_max_ms = safe_ms
            self._job_last_ms = safe_ms

    def snapshot(self) -> HealthMetricsSnapshot:
        """Return a thread-safe point-in-time copy of operational counters."""
        with self._lock:
            avg_ms = (self._job_total_ms / self._job_count) if self._job_count > 0 else 0.0
            return HealthMetricsSnapshot(
                requests=self._requests,
                failures=self._failures,
                auth_failures=self._auth_failures,
                job_durations=JobDurationSnapshot(
                    count=self._job_count,
                    total_ms=round(self._job_total_ms, 2),
                    avg_ms=round(avg_ms, 2),
                    max_ms=round(self._job_max_ms, 2),
                    last_ms=round(self._job_last_ms, 2) if self._job_last_ms is not None else None,
                ),
            )


def get_health_metrics_from_request(request: Request) -> HealthMetrics | None:
    """Return app-scoped `HealthMetrics` collector if initialized on `app.state`."""
    metrics: HealthMetrics | None = getattr(request.app.state, "health_metrics", None)
    return metrics


def record_auth_failure_event(request: Request, *, reason: str) -> None:
    """Increment app `auth_failures` counter and emit redacted auth-failure log."""
    metrics = get_health_metrics_from_request(request)
    if metrics is not None:
        metrics.record_auth_failure(reason=reason)
    else:
        log_structured_event(
            "auth.failure",
            message=f"Authentication or authorization denied ({reason}).",
            level=logging.WARNING,
            fields={"reason": reason},
        )


def _resolve_request_id(request: Request) -> str:
    candidate = request.headers.get(REQUEST_ID_HEADER, "").strip()
    if _SAFE_REQUEST_ID_RE.match(candidate):
        return candidate
    return f"req_{uuid.uuid4().hex[:16]}"


class RequestLoggingMiddleware(BaseHTTPMiddleware):
    """Assign `X-Request-ID`, count requests/failures, and emit secret-free JSON access logs."""

    def __init__(self, app: ASGIApp, *, metrics: HealthMetrics) -> None:
        super().__init__(app)
        self._metrics = metrics
        configure_structured_logging()

    async def dispatch(
        self,
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        req_id = _resolve_request_id(request)
        token = request_id_var.set(req_id)
        start = time.perf_counter()
        # Log ONLY method & path (no query string, cookies, headers, body, IP, or username).
        safe_path = request.url.path
        safe_method = request.method.upper()
        try:
            response = await call_next(request)
        except Exception as exc:
            elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)
            self._metrics.record_request(status_code=500)
            log_structured_event(
                "http.request.error",
                message=f"{safe_method} {safe_path} raised {type(exc).__name__}",
                level=logging.ERROR,
                fields={
                    "method": safe_method,
                    "path": safe_path,
                    "status_code": 500,
                    "duration_ms": elapsed_ms,
                    "error_type": type(exc).__name__,
                },
            )
            request_id_var.reset(token)
            raise

        elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)
        self._metrics.record_request(status_code=response.status_code)
        response.headers.setdefault(REQUEST_ID_HEADER, req_id)
        log_level = logging.WARNING if response.status_code >= 400 else logging.INFO
        log_structured_event(
            "http.request",
            message=f"{safe_method} {safe_path} -> {response.status_code}",
            level=log_level,
            fields={
                "method": safe_method,
                "path": safe_path,
                "status_code": response.status_code,
                "duration_ms": elapsed_ms,
            },
        )
        request_id_var.reset(token)
        return response
