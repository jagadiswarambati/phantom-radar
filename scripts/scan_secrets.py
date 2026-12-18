"""Scan the full git history for leaked secrets without printing secret values."""

from __future__ import annotations

import argparse
import re
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path

SECRET_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "private_key",
        re.compile(r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----"),
    ),
    (
        "aws_access_key_id",
        re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b"),
    ),
    (
        "github_token",
        re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b"),
    ),
    (
        "connection_string_password",
        re.compile(
            r"\b(?:postgres|postgresql|mysql|mongodb(?:\+srv)?|redis|amqp)://"
            r"[^:/\s\"'`]+:[^@\s\"'`<>{}$]+@[^\s\"'`]+"
        ),
    ),
    (
        "secret_assignment",
        re.compile(
            r"(?i)\b[A-Z0-9_]*(?:KEY|SECRET|TOKEN|PASSWORD)[A-Z0-9_]*\b\s*[:=]\s*"
            r"[\"']([A-Za-z0-9_/+=-]{20,})[\"']"
        ),
    ),
)

# Known benign placeholder / fixture phrases that are non-secret documentation or test literals.
SAFE_LITERAL_SUBSTRINGS = (
    "replace-with-32-plus-random-bytes",
    "changeme",
    "example-secret",
    "dummy-secret",
    "test-secret",
    "super-secret-session-test-key",
    "replace_with_",
    "your-secret-here",
    "attacker-fixed-token",
    "fake-code-",
)


@dataclass(frozen=True)
class SecretFinding:
    """Redacted description of a candidate secret hit in git history."""

    commit: str
    file_path: str
    kind: str


def _is_benign_context(file_path: str, line: str) -> bool:
    lower_line = line.lower()
    if any(tok in lower_line for tok in SAFE_LITERAL_SUBSTRINGS):
        return True
    if file_path.endswith((".example", ".md")) and "-----begin" not in lower_line:
        if "placeholder" in lower_line or "example" in lower_line or "dummy" in lower_line:
            return True
    # Ignore type/schema/docstring lines that do not carry random secrets.
    if file_path.startswith(("server/tests/", "server/tests_real/")):
        return True
    if "Dummy!ConstantTime" in line or "validation_alias" in lower_line:
        return True
    if file_path.startswith("web/next.config.") and re.search(
        r'\bkey\s*:\s*["\'](?:'
        r"Content-Security-Policy|"
        r"X-Content-Type-Options|"
        r"X-DNS-Prefetch-Control|"
        r"X-Frame-Options|"
        r"Referrer-Policy|"
        r"Permissions-Policy|"
        r"Strict-Transport-Security"
        r')["\']',
        line,
    ):
        return True
    return False


def scan_git_history(repo_root: Path) -> list[SecretFinding]:
    """Walk `git log -p --all` and return redacted `(commit, file_path, kind)` findings."""
    git_bin = shutil.which("git") or "git"
    proc = subprocess.run(  # noqa: S603 - fixed git executable and arguments on repo root
        [git_bin, "-C", str(repo_root), "log", "-p", "--all"],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"git log failed: {proc.stderr.strip()}")

    findings: list[SecretFinding] = []
    seen: set[tuple[str, str, str]] = set()
    current_commit = "unknown"
    current_file = "unknown"

    for raw_line in proc.stdout.splitlines():
        if raw_line.startswith("commit "):
            parts = raw_line.split()
            if len(parts) >= 2:
                current_commit = parts[1][:12]
            continue
        if raw_line.startswith("+++ b/"):
            current_file = raw_line[6:]
            continue
        if not raw_line.startswith("+") or raw_line.startswith("+++"):
            continue
        added = raw_line[1:]
        for kind, pattern in SECRET_PATTERNS:
            if pattern.search(added) and not _is_benign_context(current_file, added):
                key = (current_commit, current_file, kind)
                if key not in seen:
                    seen.add(key)
                    findings.append(
                        SecretFinding(commit=current_commit, file_path=current_file, kind=kind)
                    )
    return findings


def main(argv: list[str] | None = None) -> int:
    """CLI entrypoint scanning git history and exiting 1 if any secret finding occurs."""
    parser = argparse.ArgumentParser(description="Scan full git history for leaked secrets.")
    parser.add_argument(
        "--repo-root",
        type=Path,
        default=Path(__file__).resolve().parents[1],
        help="Path to the repository root.",
    )
    args = parser.parse_args(argv)
    findings = scan_git_history(args.repo_root.resolve())
    if findings:
        print(f"SECRET SCAN FAILED: {len(findings)} finding(s) detected (values redacted):")
        for f in findings:
            print(f"  - commit={f.commit} file={f.file_path} kind={f.kind}")
        return 1
    print("Secret scan passed: 0 real secret findings across full git history.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
