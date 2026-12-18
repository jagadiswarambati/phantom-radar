"""Verify Web palette contrast ratios meet WCAG AA (>= 4.5:1) for body text."""

from __future__ import annotations

import argparse
import re
from pathlib import Path

REQUIRED_PAIRS: tuple[tuple[str, str, str, float], ...] = (
    ("ink on paper", "ink", "paper", 4.5),
    ("ink on surface", "ink", "surface", 4.5),
    ("inkMuted on paper", "inkMuted", "paper", 4.5),
    ("white on tomato", "white", "tomato", 4.5),
    ("ink on sunflower", "ink", "sunflower", 4.5),
    ("ink on grass", "ink", "grass", 4.5),
    ("ink on sky", "ink", "sky", 4.5),
    ("ink on teal", "ink", "teal", 4.5),
    ("white on delisted", "white", "delisted", 4.5),
)


def _srgb_channel(val: int) -> float:
    c = val / 255.0
    return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4


def relative_luminance(hex_color: str) -> float:
    """Compute WCAG 2.1 relative luminance for `#RRGGBB`."""
    clean = hex_color.strip().lstrip("#")
    if len(clean) != 6:
        raise ValueError(f"Expected 6-digit hex color, got {hex_color!r}")
    r = _srgb_channel(int(clean[0:2], 16))
    g = _srgb_channel(int(clean[2:4], 16))
    b = _srgb_channel(int(clean[4:6], 16))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast_ratio(fg_hex: str, bg_hex: str) -> float:
    """Return WCAG contrast ratio (>= 1.0) between two `#RRGGBB` colors."""
    l1 = relative_luminance(fg_hex)
    l2 = relative_luminance(bg_hex)
    lighter, darker = (l1, l2) if l1 >= l2 else (l2, l1)
    return (lighter + 0.05) / (darker + 0.05)


def extract_tokens(tokens_ts_path: Path) -> dict[str, str]:
    """Extract hex color tokens from `web/lib/tokens.ts`."""
    text = tokens_ts_path.read_text(encoding="utf-8")
    return {
        name: f"#{val}"
        for name, val in re.findall(r"([A-Za-z0-9_]+)\s*:\s*['\"]#([0-9A-Fa-f]{6})['\"]", text)
    }


def check_palette_contrast(tokens_ts_path: Path) -> list[str]:
    """Validate every required foreground/background pair meets its minimum ratio."""
    tokens = extract_tokens(tokens_ts_path)
    failures: list[str] = []
    for label, fg_key, bg_key, min_ratio in REQUIRED_PAIRS:
        fg_hex = tokens.get(fg_key)
        bg_hex = tokens.get(bg_key)
        if not fg_hex or not bg_hex:
            failures.append(f"Missing color token for pair '{label}' ({fg_key}, {bg_key}).")
            continue
        ratio = contrast_ratio(fg_hex, bg_hex)
        status = "PASS" if ratio >= min_ratio else "FAIL"
        print(f"  [{status}] {label} ({fg_hex} on {bg_hex}): {ratio:.2f}:1 (min {min_ratio:.1f}:1)")
        if ratio < min_ratio:
            failures.append(
                f"{label} contrast {ratio:.2f}:1 is below WCAG AA minimum {min_ratio:.1f}:1."
            )
    return failures


def main(argv: list[str] | None = None) -> int:
    """CLI entrypoint failing with exit code 1 if any required pair fails WCAG AA."""
    parser = argparse.ArgumentParser(description="Verify WCAG AA contrast for web color tokens.")
    parser.add_argument(
        "--tokens",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "web" / "lib" / "tokens.ts",
        help="Path to web/lib/tokens.ts",
    )
    args = parser.parse_args(argv)
    print(f"Checking WCAG AA contrast ratios in {args.tokens}:")
    failures = check_palette_contrast(args.tokens.resolve())
    if failures:
        for err in failures:
            print(f"ERROR: {err}")
        return 1
    print("All required palette contrast pairs meet WCAG AA.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
