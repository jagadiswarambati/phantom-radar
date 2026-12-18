"""Fail build if forbidden execution, unsafe deserialization, or TLS-bypass constructs exist."""

from __future__ import annotations

import argparse
import ast
import json
import re
from pathlib import Path

FORBIDDEN_PY_NAMES = frozenset({"eval", "exec", "compile", "__import__"})
FORBIDDEN_PY_ATTRS = frozenset(
    {
        "os.system",
        "os.popen",
        "pickle.load",
        "pickle.loads",
        "marshal.load",
        "marshal.loads",
        "shelve.open",
        "ssl._create_unverified_context",
    }
)
FORBIDDEN_SUBPROCESS_ALLOWLIST: frozenset[str] = frozenset(
    {
        "server/engine/evaluation/runner.py",
        "server/engine/evaluation/backtest.py",
        "server/cli/submit.py",
        "server/cli/backtest.py",
        "scripts/package_submission.py",
        "scripts/verify_asof.py",
        "scripts/scan_secrets.py",
        "scripts/check_repo_hygiene.py",
        "scripts/check_forbidden_constructs.py",
    }
)
WEB_FORBIDDEN_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("eval_call", re.compile(r"\beval\s*\(")),
    ("new_function", re.compile(r"\bnew\s+Function\s*\(")),
    ("dangerously_set_inner_html", re.compile(r"\bdangerouslySetInnerHTML\b")),
    ("inner_html_assign", re.compile(r"\.innerHTML\s*=")),
    ("tls_reject_false", re.compile(r"rejectUnauthorized\s*:\s*false")),
    ("node_tls_zero", re.compile(r"NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['\"]?0")),
)
WEB_NO_3D_SOURCE_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "forbidden_3d_or_anim_import",
        re.compile(
            r"""(?:from\s+|import\s*\(\s*|require\s*\(\s*)['"](?:three|@react-three(?:/[^'"]*)?|gsap|lenis)['"]"""
        ),
    ),
    (
        "forbidden_webgl_context",
        re.compile(r"""getContext\s*\(\s*['"](?:experimental-)?webgl2?['"]"""),
    ),
)
WEB_BANNED_PACKAGES: tuple[str, ...] = ("three", "@react-three", "gsap", "lenis")


def _rel_posix(path: Path, repo_root: Path) -> str:
    return path.resolve().relative_to(repo_root.resolve()).as_posix()


def _attr_chain(node: ast.AST) -> str | None:
    parts: list[str] = []
    cur = node
    while isinstance(cur, ast.Attribute):
        parts.append(cur.attr)
        cur = cur.value
    if isinstance(cur, ast.Name):
        parts.append(cur.id)
        return ".".join(reversed(parts))
    return None


def scan_python_file(path: Path, repo_root: Path) -> list[str]:
    """Inspect a Python file's AST for unsafe execution, deserialization, or TLS bypasses."""
    rel = _rel_posix(path, repo_root)
    text = path.read_text(encoding="utf-8", errors="replace")
    tree = ast.parse(text, filename=rel)
    violations: list[str] = []

    for node in ast.walk(tree):
        if isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in FORBIDDEN_PY_NAMES:
                violations.append(f"{rel}:{node.lineno}: forbidden builtin `{node.func.id}()`")
            chain = _attr_chain(node.func)
            if chain in FORBIDDEN_PY_ATTRS:
                violations.append(f"{rel}:{node.lineno}: forbidden call `{chain}()`")
            if chain == "yaml.load":
                has_safe = any(
                    kw.arg == "Loader"
                    and isinstance(kw.value, ast.Attribute | ast.Name)
                    and "SafeLoader" in ast.unparse(kw.value)
                    for kw in node.keywords
                )
                if not has_safe:
                    violations.append(
                        f"{rel}:{node.lineno}: `yaml.load()` without SafeLoader; use safe_load()"
                    )
            if chain == "jinja2.Template" or (
                isinstance(node.func, ast.Name) and node.func.id == "Template"
            ):
                violations.append(f"{rel}:{node.lineno}: direct Template() construction forbidden")
            if chain and chain.startswith("subprocess."):
                shell_true = any(
                    kw.arg == "shell"
                    and isinstance(kw.value, ast.Constant)
                    and kw.value.value is True
                    for kw in node.keywords
                )
                if shell_true:
                    violations.append(f"{rel}:{node.lineno}: subprocess call with shell=True")
                elif rel not in FORBIDDEN_SUBPROCESS_ALLOWLIST:
                    violations.append(f"{rel}:{node.lineno}: subprocess call outside allowlist")
            for kw in node.keywords:
                if (
                    kw.arg == "verify"
                    and isinstance(kw.value, ast.Constant)
                    and kw.value.value is False
                ):
                    violations.append(f"{rel}:{node.lineno}: SSL verify=False is forbidden")
    return violations


def scan_web_files(repo_root: Path) -> list[str]:
    """Scan web TypeScript/JS files and package.json for unsafe sinks and banned 3D/anim libs."""
    violations: list[str] = []
    web_root = repo_root / "web"
    if not web_root.is_dir():
        return violations
    pkg_path = web_root / "package.json"
    if pkg_path.is_file():
        pkg_data = json.loads(pkg_path.read_text(encoding="utf-8"))
        for section in ("dependencies", "devDependencies", "optionalDependencies"):
            deps = pkg_data.get(section, {})
            if isinstance(deps, dict):
                for dep_name in deps:
                    if any(
                        dep_name == banned or dep_name.startswith(f"{banned}/")
                        for banned in WEB_BANNED_PACKAGES
                    ):
                        violations.append(
                            f"web/package.json: forbidden dependency `{dep_name}` in `{section}`"
                        )
    for path in web_root.rglob("*"):
        if not path.is_file():
            continue
        if any(p in path.parts for p in ("node_modules", ".next", ".next-api", "dist", "coverage")):
            continue
        if path.suffix not in {".ts", ".tsx", ".js", ".mjs", ".cjs"}:
            continue
        rel = _rel_posix(path, repo_root)
        is_test = "tests" in path.relative_to(web_root).parts
        for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
            for kind, pat in WEB_FORBIDDEN_PATTERNS:
                if pat.search(line):
                    violations.append(f"{rel}:{lineno}: forbidden web pattern `{kind}`")
            if not is_test:
                for kind, pat in WEB_NO_3D_SOURCE_PATTERNS:
                    if pat.search(line):
                        violations.append(f"{rel}:{lineno}: forbidden 3D/animation `{kind}`")
    return violations


def check_repository(repo_root: Path) -> list[str]:
    """Run all AST and web pattern checks across `server/` (non-tests), `scripts/`, and `web/`."""
    violations: list[str] = []
    scan_dirs = (
        repo_root / "server" / "app",
        repo_root / "server" / "cli",
        repo_root / "server" / "engine",
        repo_root / "scripts",
    )
    for scan_dir in scan_dirs:
        if not scan_dir.is_dir():
            continue
        for py_file in sorted(scan_dir.rglob("*.py")):
            if "__pycache__" in py_file.parts:
                continue
            violations.extend(scan_python_file(py_file, repo_root))
    violations.extend(scan_web_files(repo_root))
    return violations


def main(argv: list[str] | None = None) -> int:
    """CLI entrypoint failing with exit code 1 if any forbidden construct is found."""
    parser = argparse.ArgumentParser(description="Check repo for unsafe execution constructs.")
    parser.add_argument(
        "--repo-root",
        type=Path,
        default=Path(__file__).resolve().parents[1],
        help="Repository root directory.",
    )
    args = parser.parse_args(argv)
    violations = check_repository(args.repo_root.resolve())
    if violations:
        print("FORBIDDEN CONSTRUCTS CHECK FAILED:")
        for v in violations:
            print(f"  - {v}")
        return 1
    print("Forbidden constructs check passed (0 violations).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
