"""Streaming multipart/form-data parser with running SHA-256 and early size-cap abort."""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from pathlib import Path
from typing import BinaryIO

from fastapi import Request

ALLOWED_FILE_FIELDS: frozenset[str] = frozenset(
    {
        "observations",
        "file",
        "store_master",
        "sku_master",
        "promotion_calendar",
        "holiday_calendar",
        "labels",
    }
)
ALLOWED_TEXT_FIELDS: frozenset[str] = frozenset({"name"})

_BOUNDARY_RE = re.compile(r'boundary=(?:"([^"]+)"|([^;\s]+))', re.IGNORECASE)
_NAME_RE = re.compile(r'name="([^"]+)"')
_FILENAME_RE = re.compile(r'filename="([^"]*)"')


class MultipartStreamError(ValueError):
    """Raised when multipart framing or field headers are invalid."""


class PayloadTooLargeStreamError(OverflowError):
    """Raised immediately while streaming when total upload bytes exceed `max_upload_bytes`."""


@dataclass(frozen=True)
class StreamedFilePart:
    """Single uploaded multipart file written safely to a temporary staging file."""

    field_name: str
    staged_path: Path
    sha256: str
    byte_size: int
    original_filename: str


@dataclass(frozen=True)
class ParsedMultipartUpload:
    """Result of streaming a multipart upload before storing into permanent directories."""

    files: dict[str, StreamedFilePart]
    fields: dict[str, str]
    total_bytes: int


def _extract_boundary(content_type: str) -> bytes:
    if "multipart/form-data" not in content_type.lower():
        raise MultipartStreamError("Content-Type must be multipart/form-data.")
    match = _BOUNDARY_RE.search(content_type)
    if match is None:
        raise MultipartStreamError("Missing multipart boundary in Content-Type header.")
    raw = match.group(1) or match.group(2)
    if not raw or len(raw) > 200:
        raise MultipartStreamError("Invalid multipart boundary.")
    return raw.encode("latin-1")


async def stream_multipart_to_dir(
    request: Request,
    *,
    staging_dir: Path,
    max_upload_bytes: int,
) -> ParsedMultipartUpload:
    """Stream `request.stream()` into `staging_dir` enforcing `max_upload_bytes` before finish."""
    content_type = request.headers.get("content-type", "")
    boundary = _extract_boundary(content_type)
    delim = b"--" + boundary

    raw_len = request.headers.get("content-length")
    if raw_len is not None:
        try:
            declared = int(raw_len)
        except ValueError as exc:
            raise MultipartStreamError("Invalid Content-Length header.") from exc
        if declared > max_upload_bytes:
            raise PayloadTooLargeStreamError(
                f"Upload size ({declared} bytes) exceeds limit ({max_upload_bytes} bytes)."
            )

    staging_dir.mkdir(parents=True, exist_ok=True)
    files: dict[str, StreamedFilePart] = {}
    fields: dict[str, str] = {}

    total_bytes = 0
    buf = b""
    state = "PREAMBLE"
    cur_field: str | None = None
    cur_filename: str = ""
    cur_is_file = False
    cur_path: Path | None = None
    cur_handle: BinaryIO | None = None
    cur_hash = hashlib.sha256()
    cur_size = 0
    cur_text_chunks: list[bytes] = []
    file_counter = 0

    def _close_active_part() -> None:
        nonlocal cur_field, cur_is_file, cur_path, cur_handle, cur_size, cur_text_chunks
        if cur_field is None:
            return
        if cur_is_file and cur_handle is not None and cur_path is not None:
            cur_handle.close()
            cur_handle = None
            target_key = "observations" if cur_field == "file" else cur_field
            files[target_key] = StreamedFilePart(
                field_name=target_key,
                staged_path=cur_path,
                sha256=cur_hash.hexdigest(),
                byte_size=cur_size,
                original_filename=Path(cur_filename).name[:120] if cur_filename else target_key,
            )
        elif not cur_is_file and cur_field in ALLOWED_TEXT_FIELDS:
            fields[cur_field] = b"".join(cur_text_chunks).decode("utf-8", errors="replace").strip()
        cur_field = None
        cur_is_file = False
        cur_path = None
        cur_size = 0
        cur_text_chunks = []

    try:
        async for chunk in request.stream():
            if not chunk:
                continue
            total_bytes += len(chunk)
            if total_bytes > max_upload_bytes:
                raise PayloadTooLargeStreamError(
                    f"Upload exceeded limit ({max_upload_bytes} bytes) while streaming."
                )
            buf += chunk

            while True:
                if state == "PREAMBLE":
                    idx = buf.find(delim)
                    if idx == -1:
                        # Keep small tail in case boundary spans chunks
                        if len(buf) > len(delim) + 4:
                            buf = buf[-(len(delim) + 4) :]
                        break
                    after = idx + len(delim)
                    if buf[after : after + 2] == b"--":
                        buf = b""
                        state = "DONE"
                        break
                    if buf[after : after + 2] == b"\r\n":
                        buf = buf[after + 2 :]
                        state = "HEADERS"
                        continue
                    if buf[after : after + 1] == b"\n":
                        buf = buf[after + 1 :]
                        state = "HEADERS"
                        continue
                    break

                if state == "HEADERS":
                    sep = buf.find(b"\r\n\r\n")
                    sep_len = 4
                    if sep == -1:
                        sep = buf.find(b"\n\n")
                        sep_len = 2
                    if sep == -1:
                        if len(buf) > 16_384:
                            raise MultipartStreamError(
                                "Multipart part header exceeds 16 KiB limit."
                            )
                        break
                    hdr_bytes = buf[:sep]
                    buf = buf[sep + sep_len :]
                    hdr_text = hdr_bytes.decode("utf-8", errors="replace")
                    name_m = _NAME_RE.search(hdr_text)
                    if name_m is None:
                        raise MultipartStreamError(
                            "Multipart part missing Content-Disposition name."
                        )
                    cur_field = name_m.group(1)
                    fn_m = _FILENAME_RE.search(hdr_text)
                    cur_filename = fn_m.group(1) if fn_m is not None else ""
                    cur_is_file = cur_field in ALLOWED_FILE_FIELDS and fn_m is not None
                    if (
                        cur_field not in ALLOWED_FILE_FIELDS
                        and cur_field not in ALLOWED_TEXT_FIELDS
                    ):
                        raise MultipartStreamError(f"Unsupported multipart field '{cur_field}'.")
                    if cur_is_file:
                        file_counter += 1
                        cur_path = staging_dir / f"part_{file_counter:02d}.bin"
                        cur_handle = cur_path.open("wb")
                        cur_hash = hashlib.sha256()
                        cur_size = 0
                    else:
                        cur_text_chunks = []
                    state = "BODY"
                    continue

                if state == "BODY":
                    search_token = b"\r\n" + delim
                    idx = buf.find(search_token)
                    nl_offset = 2
                    if idx == -1:
                        search_token_lf = b"\n" + delim
                        idx = buf.find(search_token_lf)
                        nl_offset = 1
                    if idx == -1:
                        keep = len(delim) + 6
                        if len(buf) > keep:
                            emit = buf[:-keep]
                            buf = buf[-keep:]
                            if cur_is_file and cur_handle is not None:
                                cur_handle.write(emit)
                                cur_hash.update(emit)
                                cur_size += len(emit)
                            else:
                                if sum(len(c) for c in cur_text_chunks) + len(emit) > 4096:
                                    raise MultipartStreamError("Text field exceeds 4 KiB limit.")
                                cur_text_chunks.append(emit)
                        break

                    tail = buf[:idx]
                    if cur_is_file and cur_handle is not None:
                        cur_handle.write(tail)
                        cur_hash.update(tail)
                        cur_size += len(tail)
                    else:
                        if sum(len(c) for c in cur_text_chunks) + len(tail) > 4096:
                            raise MultipartStreamError("Text field exceeds 4 KiB limit.")
                        cur_text_chunks.append(tail)
                    _close_active_part()

                    rest = buf[idx + nl_offset + len(delim) :]
                    if rest.startswith(b"--"):
                        buf = b""
                        state = "DONE"
                        break
                    if rest.startswith(b"\r\n"):
                        buf = rest[2:]
                        state = "HEADERS"
                        continue
                    if rest.startswith(b"\n"):
                        buf = rest[1:]
                        state = "HEADERS"
                        continue
                    buf = delim + rest
                    state = "PREAMBLE"
                    continue

                if state == "DONE":
                    break
            if state == "DONE":
                break
    finally:
        if cur_handle is not None:
            cur_handle.close()

    if state != "DONE":
        raise MultipartStreamError("Incomplete multipart/form-data stream.")
    if "observations" not in files:
        raise MultipartStreamError("Multipart upload requires an 'observations' file.")
    return ParsedMultipartUpload(files=files, fields=fields, total_bytes=total_bytes)
