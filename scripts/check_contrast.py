"""Verify Web light and dark palette contrast ratios meet WCAG AA (>= 4.5:1)."""

from __future__ import annotations

import argparse
import re
from pathlib import Path

REQUIRED_PAIRS_BY_THEME: dict[str, tuple[tuple[str, str, str, float], ...]] = {
    "LIGHT_PALETTE": (
        ("light: ink on paper", "ink", "paper", 4.5),
        ("light: ink on surface", "ink", "surface", 4.5),
        ("light: ink on paperWarm", "ink", "paperWarm", 4.5),
        ("light: inkMuted on paper", "inkMuted", "paper", 4.5),
        ("light: inkMuted on surface", "inkMuted", "surface", 4.5),
        ("light: tomatoInk on tomato", "tomatoInk", "tomato", 4.5),
        ("light: accentInk on sunflower", "accentInk", "sunflower", 4.5),
        ("light: accentInk on grass", "accentInk", "grass", 4.5),
        ("light: accentInk on sky", "accentInk", "sky", 4.5),
        ("light: accentInk on teal", "accentInk", "teal", 4.5),
        ("light: delistedInk on delisted", "delistedInk", "delisted", 4.5),
        ("light: ink on tomatoSoft", "ink", "tomatoSoft", 4.5),
        ("light: ink on sunflowerSoft", "ink", "sunflowerSoft", 4.5),
        ("light: ink on skySoft", "ink", "skySoft", 4.5),
        ("light: ink on tealSoft", "ink", "tealSoft", 4.5),
    ),
    "DARK_PALETTE": (
        ("dark: ink on paper", "ink", "paper", 4.5),
        ("dark: ink on surface", "ink", "surface", 4.5),
        ("dark: ink on paperWarm", "ink", "paperWarm", 4.5),
        ("dark: inkMuted on paper", "inkMuted", "paper", 4.5),
        ("dark: inkMuted on surface", "inkMuted", "surface", 4.5),
        ("dark: tomatoInk on tomato", "tomatoInk", "tomato", 4.5),
        ("dark: accentInk on sunflower", "accentInk", "sunflower", 4.5),
        ("dark: accentInk on grass", "accentInk", "grass", 4.5),
        ("dark: accentInk on sky", "accentInk", "sky", 4.5),
        ("dark: accentInk on teal", "accentInk", "teal", 4.5),
        ("dark: delistedInk on delisted", "delistedInk", "delisted", 4.5),
        ("dark: ink on tomatoSoft", "ink", "tomatoSoft", 4.5),
        ("dark: ink on sunflowerSoft", "ink", "sunflowerSoft", 4.5),
        ("dark: ink on skySoft", "ink", "skySoft", 4.5),
        ("dark: ink on tealSoft", "ink", "tealSoft", 4.5),
        ("dark: tomato on surface (chart/stat)", "tomato", "surface", 4.5),
        ("dark: sky on surface (chart/stat)", "sky", "surface", 4.5),
        ("dark: teal on surface (chart/stat)", "teal", "surface", 4.5),
    ),
}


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


def extract_palette_blocks(tokens_ts_path: Path) -> dict[str, dict[str, str]]:
    """Extract hex color tokens per exported palette block from `web/lib/tokens.ts`."""
    text = tokens_ts_path.read_text(encoding="utf-8")
    blocks: dict[str, dict[str, str]] = {}
    for block_name in REQUIRED_PAIRS_BY_THEME:
        match = re.search(
            rf"export\s+const\s+{re.escape(block_name)}\s*=\s*\{{(.*?)\}}\s+as\s+const",
            text,
            flags=re.DOTALL,
        )
        if not match:
            blocks[block_name] = {}
            continue
        body = match.group(1)
        blocks[block_name] = {
            name: f"#{val}"
            for name, val in re.findall(r"([A-Za-z0-9_]+)\s*:\s*['\"]#([0-9A-Fa-f]{6})['\"]", body)
        }
    return blocks


def check_palette_contrast(tokens_ts_path: Path) -> list[str]:
    """Validate every required foreground/background pair across light and dark themes."""
    blocks = extract_palette_blocks(tokens_ts_path)
    failures: list[str] = []
    for block_name, pairs in REQUIRED_PAIRS_BY_THEME.items():
        tokens = blocks.get(block_name, {})
        if not tokens:
            failures.append(f"Missing {block_name} block in {tokens_ts_path}.")
            continue
        print(f"  Theme block {block_name}:")
        for label, fg_key, bg_key, min_ratio in pairs:
            fg_hex = tokens.get(fg_key)
            bg_hex = tokens.get(bg_key)
            if not fg_hex or not bg_hex:
                failures.append(f"Missing color token for pair '{label}' ({fg_key}, {bg_key}).")
                continue
            ratio = contrast_ratio(fg_hex, bg_hex)
            status = "PASS" if ratio >= min_ratio else "FAIL"
            print(
                f"    [{status}] {label} ({fg_hex} on {bg_hex}): "
                f"{ratio:.2f}:1 (min {min_ratio:.1f}:1)"
            )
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
    print("All required light and dark palette contrast pairs meet WCAG AA.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
