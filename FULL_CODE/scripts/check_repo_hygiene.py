"""Standard-library repository hygiene check (Windows & Linux, zero external deps)."""

from __future__ import annotations

import argparse
import re
import shutil
import subprocess
from pathlib import Path

REQUIRED_README_HEADINGS: tuple[str, ...] = (
    "What it does and the problem it solves",
    "How to run",
    "How to run the tests",
    "Architecture and main components",
    "AI usage",
    "Pre-built code, templates, snippets and licences",
    "Limitations and known issues",
    "Originality declaration",
)

FORBIDDEN_TRACKED_EXACT: frozenset[str] = frozenset({".env"})
FORBIDDEN_TRACKED_SUFFIXES: tuple[str, ...] = (".db", ".sqlite", ".sqlite3", ".dump", ".bak")
FORBIDDEN_TRACKED_PREFIXES: tuple[str, ...] = ("data/raw/", "data/parquet/", "models/")


def _git_ls_files(repo_root: Path) -> list[str]:
    git_bin = shutil.which("git") or "git"
    proc = subprocess.run(  # noqa: S603 - fixed git executable and arguments on repo root
        [git_bin, "-C", str(repo_root), "ls-files"],
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"git ls-files failed: {proc.stderr.strip()}")
    return [line.strip().replace("\\", "/") for line in proc.stdout.splitlines() if line.strip()]


def _extract_env_example_keys(env_example_path: Path) -> set[str]:
    keys: set[str] = set()
    for line in env_example_path.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        key = stripped.split("=", 1)[0].strip()
        if key:
            keys.add(key)
    return keys


def _extract_settings_aliases(settings_path: Path) -> set[str]:
    text = settings_path.read_text(encoding="utf-8")
    return set(re.findall(r'alias="([A-Z0-9_]+)"', text))


def _extract_markdown_headings(readme_path: Path) -> list[str]:
    headings: list[str] = []
    for line in readme_path.read_text(encoding="utf-8").splitlines():
        match = re.match(r"^#{1,6}\s+(.+?)\s*$", line)
        if match:
            headings.append(match.group(1).strip().lower())
    return headings


def check_hygiene(repo_root: Path) -> list[str]:
    """Validate tracked files, lockfiles, `.env.example` coverage, and README headings."""
    errors: list[str] = []

    gitignore = repo_root / ".gitignore"
    if not gitignore.is_file() or ".env" not in gitignore.read_text(encoding="utf-8").splitlines():
        errors.append(".gitignore must explicitly ignore `.env`.")

    tracked = _git_ls_files(repo_root)
    for rel in tracked:
        name = Path(rel).name
        if rel in FORBIDDEN_TRACKED_EXACT or (name.startswith(".env.") and name != ".env.example"):
            errors.append(f"Forbidden secret/env file tracked in git: {rel}")
        if rel.endswith(FORBIDDEN_TRACKED_SUFFIXES):
            errors.append(f"Forbidden database/dump/backup file tracked in git: {rel}")
        if any(rel.startswith(p) for p in FORBIDDEN_TRACKED_PREFIXES) and name != ".gitkeep":
            errors.append(f"Forbidden raw/parquet/model artifact tracked in git: {rel}")
        if rel.endswith(".sql"):
            content = (repo_root / rel).read_text(encoding="utf-8", errors="ignore")
            if re.search(r"\b(INSERT\s+INTO|COPY\s+)\b", content, re.IGNORECASE):
                errors.append(f"Forbidden SQL data dump tracked in git: {rel}")

    for lock_rel in ("server/uv.lock", "web/pnpm-lock.yaml"):
        if not (repo_root / lock_rel).is_file():
            errors.append(f"Missing required lockfile: {lock_rel}")

    env_example = repo_root / ".env.example"
    settings_py = repo_root / "server" / "app" / "settings.py"
    if not env_example.is_file():
        errors.append("Missing .env.example at repository root.")
    elif settings_py.is_file():
        example_keys = _extract_env_example_keys(env_example)
        required_aliases = _extract_settings_aliases(settings_py)
        missing_keys = sorted(required_aliases - example_keys)
        if missing_keys:
            errors.append(f".env.example missing settings variable(s): {', '.join(missing_keys)}")

    readme = repo_root / "README.md"
    if not readme.is_file():
        errors.append("Missing README.md at repository root.")
    else:
        headings = _extract_markdown_headings(readme)
        for req in REQUIRED_README_HEADINGS:
            if not any(req.lower() in h for h in headings):
                errors.append(f"README.md missing required heading containing: '{req}'")

    return errors


def main(argv: list[str] | None = None) -> int:
    """CLI entrypoint exiting 1 if any hygiene check fails."""
    parser = argparse.ArgumentParser(description="Verify repository hygiene and README contract.")
    parser.add_argument(
        "--repo-root",
        type=Path,
        default=Path(__file__).resolve().parents[1],
        help="Repository root directory.",
    )
    args = parser.parse_args(argv)
    errors = check_hygiene(args.repo_root.resolve())
    if errors:
        print("REPO HYGIENE CHECK FAILED:")
        for err in errors:
            print(f"  - {err}")
        return 1
    print("Repo hygiene check passed (secrets/dumps absent, lockfiles, .env.example, README OK).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
