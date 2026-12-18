"""Export deterministic OpenAPI 3.1 schema to `docs/openapi.json` and check freshness."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

_SERVER_DIR = Path(__file__).resolve().parent.parent / "server"
if str(_SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(_SERVER_DIR))

from app.main import create_app  # noqa: E402


def render_openapi_json() -> str:
    """Build deterministic formatted JSON for the FastAPI application's OpenAPI schema."""
    application = create_app()
    schema = application.openapi()
    return json.dumps(schema, indent=2, sort_keys=True) + "\n"


def main(argv: list[str] | None = None) -> int:
    """Write `docs/openapi.json` or exit non-zero under `--check` if out of date."""
    repo_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(
        description="Export or verify committed OpenAPI schema (docs/openapi.json)."
    )
    parser.add_argument(
        "--out",
        type=Path,
        default=repo_root / "docs" / "openapi.json",
        help="Target OpenAPI JSON output path.",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Fail non-zero if committed OpenAPI JSON differs from current routes.",
    )
    args = parser.parse_args(argv)
    out_path = args.out.resolve()
    rendered = render_openapi_json()

    if args.check:
        if not out_path.is_file():
            print(f"OPENAPI CHECK FAILED: missing {out_path}", file=sys.stderr)
            return 1
        existing = out_path.read_text(encoding="utf-8")
        if existing != rendered:
            print(
                f"OPENAPI CHECK FAILED: {out_path} is out of date. "
                "Run `uv --directory server run python ../scripts/export_openapi.py`.",
                file=sys.stderr,
            )
            return 1
        print(f"OpenAPI schema check passed ({out_path.name}).")
        return 0

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(rendered, encoding="utf-8", newline="\n")
    print(f"Wrote OpenAPI schema to {out_path}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
