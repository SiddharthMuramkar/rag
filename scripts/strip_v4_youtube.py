"""Deterministic v4 cutover: rehome pilot concepts, strip clip/more, clean 44 stale step.notes.

Usage:
  uv run python scripts/strip_v4_youtube.py --audit-orphans
  uv run python scripts/strip_v4_youtube.py
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
LESSONS_DIR = REPO_ROOT / "content" / "lessons"
MOST_NOTES_WORDS = 135

REMOVED_YOUTUBE_OR_EXTRA_RE = re.compile(
    r"(?:"
    r"youtube(?:-nocookie)?\.com"
    r"|youtu\.be/"
    r"|\b(?:watch|play|hear|open)\s+(?:the\s+|this\s+|a\s+)?(?:video|clip)\b"
    r"|\b(?:video\s+clip|this\s+clip|the\s+clip|short\s+clip)\b"
    r"|(?:\A|[\s.(])clip:\s"
    r"|\balso\s+in\s+this\s+lecture\b"
    r"|\b(?:see|check|in|also\s+in|from)\s+the\s+extras?\b"
    r"|\bthe\s+extras\s+(?:say|own|show|cover|explain|on)\b"
    r"|\bthe\s+extra\s+(?:says|owns|shows)\b"
    r"|\blesson\s+\d+'s\s+extras?\b"
    r"|\bthe\s+(?:first|second|third)\s+extra\s+(?:compares|shows|explains|covers|is|says)\b"
    r"|\(extras?\)"
    r"|~?\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}"
    r"|(?:\[|~)\d{1,2}:\d{2}\]?"
    r")",
    re.IGNORECASE,
)

# Step 0: Mandatory pilot concept rehoming (strictly <= 134 words each).
PILOT_REHOMED_NOTES: dict[tuple[str, int], str] = {
    ("4_13", 1): (
        "Clinic: $70,000 at 12% ($8,400) plus $30,000 at 4.5% ($1,350) is $9,750, or 9.75%. "
        "The bank gets 6% ($1,800), tax drops $450, so the loan costs $1,350. "
        "'Earned' means after tax and before debt. Formula: 12% x 0.70 + 4.5% x 0.30. "
        "Disney: 8.52% x 0.8842 + 2.40% x 0.1158 = 7.81%. "
        "More debt changes both rates (Lesson 18 seeks the best mix). "
        "Bookscape: a private owner with everything in one shop faces a total-beta cost of capital of "
        "10.3% versus 6.6% if diversified. Baidu: only ~5% debt, so debt-cost errors barely move WACC; "
        "spend effort on the big share. Proper names: cost of equity, after-tax cost of debt."
    ),
    ("4_13", 2): (
        "Invented firm: 10M shares, $100M debt, owners want 10%, after-tax debt 4%. "
        "Half debt: 7%; at $20/share (a third): 8%; at $25: 8.3%; at $60 (a seventh): 9.1%. "
        "(Owners' 10% is held still; in real life it falls slightly as debt shrinks.) "
        "Case against book value: accountants update it rarely, and it overweights cheap debt, "
        "making capital look too cheap. Cost of capital is today's cost of raising money, so debt "
        "uses market value too. Disney: $14.3B book debt paying a 2.4% coupon against a 3.75% new "
        "borrowing rate had ~$13B market value, plus $2.9B lease PV = ~$16B total debt "
        "(for retailers or restaurants, leases can be most of debt)."
    ),
    ("1_06", 2): (
        "Invented shops. Return = margin x turnover: 5% x 3 = 15%, versus 12% x 1. "
        "Carpets: 15% x 1 = 15%, then 15% x 2 = 30%. "
        "His name: return on invested capital (ROIC) = after-tax operating income divided by "
        "book equity plus debt minus cash. Matching rule: return on equity (ROE) pairs owners' "
        "net income with owners' equity only, while ROIC pairs firm operating income with all "
        "invested capital; never mix numerator and denominator across owners and the whole business. "
        "Sales per dollar invested is a turnover ratio (his efficiency family). "
        "He says we revisit ROIC 'over and over again'. Capitalize leases and R&D properly first."
    ),
    ("1_06", 3): (
        "2019 ($M, next lesson's slides). Coca-Cola: debt 42,763; EBIT 10,086; interest 946 "
        "(10.66x, breaks if profit drops ~91%). Netflix: debt 14,759; EBIT 2,604; interest 626 "
        "(4.16x, breaks at ~76% drop). Rule: 4x coverage survives a 75% fall. "
        "His example: $100 EBIT / $20 interest = 5x. In his table, >=2.5x is decent credit; "
        "below ~1.25x signals trouble. Average volatile profits over several years. "
        "Net debt = Debt - Cash (gross vs net is fine if used consistently across every company). "
        "Short-term liquidity: Current ratio = current assets / current liabilities; "
        "Quick ratio excludes inventory that a struggling shop may not easily sell."
    ),
    ("1_05", 3): (
        "Peloton FY2019 ($M): net loss 195.6; Adjusted EBITDA loss 71.3 "
        "(excluding stock-based pay 89.5, D&A 21.7, lawsuits 12.1, lease 7.2); "
        "counting share pay gives -160.8. Shares are payment in kind (options or restricted stock, "
        "expensed at grant value since 2004), never free cash, often used by cash-tight young firms. "
        "Three tax rates rarely match: statutory (21% US federal, ~25% with state), effective "
        "(book rate, often lower via foreign income or deferral), and cash taxes paid. "
        "Losses create NOL carryforwards that shelter future taxable profit. "
        "Factory-era rules miss long-lived intangibles (R&D, exploration, training, brand ads); "
        "redo the numbers when it clarifies value."
    ),
}

# Step 2 exact targets (44 total across all 489 steps; 4_13 S2 is handled in Step 0).
PARENTHETICAL_TARGETS: frozenset[tuple[str, int]] = frozenset(
    {
        ("2_06", 1),
        ("3_02", 3),
        ("3_05", 3),
        ("4_09", 2),
        ("4_10", 1),
        ("4_12", 1),
        ("4_13", 2),
        ("4_17", 1),
        ("4_26", 1),
        ("4_29", 1),
        ("5_01", 1),
        ("5_08", 2),
        ("6_04", 2),
        ("6_18", 1),
        ("6_20", 1),
        ("6_35", 1),
        ("6_37", 3),
        ("7_04", 1),
        ("7_17", 2),
        ("7_19", 1),
    }
)
TRAILING_CLIP_TARGETS: frozenset[tuple[str, int]] = frozenset(
    {
        ("1_00", 1),
        ("1_00", 2),
        ("1_01", 1),
        ("1_01", 2),
        ("1_01", 3),
        ("4_00", 2),
        ("4_08", 1),
        ("6_11", 1),
    }
)
EXACT_REPLACEMENTS: dict[tuple[str, int], tuple[str, str]] = {
    # 1 colon removal
    ("5_10", 3): (": see the extra.", "."),
    # 3 standalone dead-pointer deletions
    ("4_09", 1): (" More in the extras.", ""),
    ("7_17", 3): (" His second kind of vulture is in the extras.", ""),
    ("7_18", 3): (" The extras say who pushes them.", ""),
    # 10 exact prose rewrites
    ("2_06a", 1): (" The extra on funds is S&P's Persistence Scorecard, December 2019.", ""),
    ("3_04", 3): (
        "Behavioral finance studies these quirks; framing, checking too often and house money are in the extras.",
        "Behavioral finance studies these quirks, including framing, checking too often, and house money.",
    ),
    ("4_11", 1): (
        "the countries in the extra.",
        "the countries in the risk premium.",
    ),
    ("4_23", 3): ("On Bowie (extras): ", "On Bowie bonds: "),
    ("4_25", 3): ("His other good reasons are in the extras: ", "Other reasons: "),
    ("4_27", 3): ("; lesson 36's extras own up to the gap.)", "; later notes reconcile the gap.)"),
    ("5_03", 3): ("; the first extra compares the ways.", "."),
    ("6_14", 1): ("(lesson 9, the extras and the test)", "(lesson 9)"),
    ("6_23", 2): (
        "That's a slip: it took effect in October 2000, so the extra says 2000.",
        "That's a slip: it took effect in October 2000, not 2002.",
    ),
    ("6_37", 2): (
        "A third kind, the enhanced index fund, is in the extras.",
        "A third kind is the enhanced index fund.",
    ),
    # 2 stale-clip sentence deletions
    ("4_10", 3): (" The clip starts after that slip.", ""),
    ("4_34", 3): (" The captions skip about 30 seconds inside this clip, just before he compares the two values.", ""),
}

_PAREN_RE = re.compile(r"\s*\((?:also in|see) the extras?\)")
_TRAILING_CLIP_RE = re.compile(r"\s*Clip:.*$")
_WORD_RE = re.compile(r"[A-Za-z0-9$%'’.,-]*[A-Za-z0-9$%]")


def _slug_code(path: Path) -> str:
    parts = path.stem.split("_", 2)
    return f"{parts[0]}_{parts[1]}"


def _all_targeted_keys() -> frozenset[tuple[str, int]]:
    return (
        frozenset(PILOT_REHOMED_NOTES) | PARENTHETICAL_TARGETS | TRAILING_CLIP_TARGETS | frozenset(EXACT_REPLACEMENTS)
    )


def audit_orphans() -> int:
    """Audit the 33 stale-extra steps in Classes 2-7 before stripping `more`."""
    stale_extra_keys = PARENTHETICAL_TARGETS | frozenset(EXACT_REPLACEMENTS) - {("4_10", 3), ("4_34", 3)}
    class_2_to_7 = sorted(k for k in stale_extra_keys if not k[0].startswith("1_"))
    files = {_slug_code(p): p for p in sorted(LESSONS_DIR.glob("*.json"))}
    print(f"Auditing {len(class_2_to_7)} stale-extra steps in Classes 2-7:")
    for code, step_num in class_2_to_7:
        data = json.loads(files[code].read_text(encoding="utf-8"))
        more_titles = [m["title"] for m in data.get("more", [])]
        action = (
            "REHOME (pilot)"
            if (code, step_num) in PILOT_REHOMED_NOTES
            else "REWRITE"
            if (code, step_num) in EXACT_REPLACEMENTS
            else "STRIP PAREN"
        )
        print(f"  {code} S{step_num} [{action}]: more={more_titles}")
    return 0


def _clean_step_notes(code: str, step_num: int, notes: str) -> str:
    key = (code, step_num)
    if key in PILOT_REHOMED_NOTES:
        return PILOT_REHOMED_NOTES[key]
    if key in PARENTHETICAL_TARGETS:
        updated, count = _PAREN_RE.subn("", notes)
        if count == 0:
            raise RuntimeError(f"Expected parenthetical extra ref in {code} S{step_num}: {notes!r}")
        return updated
    if key in TRAILING_CLIP_TARGETS:
        updated, count = _TRAILING_CLIP_RE.subn("", notes)
        if count == 0:
            raise RuntimeError(f"Expected trailing Clip: in {code} S{step_num}: {notes!r}")
        return updated
    if key in EXACT_REPLACEMENTS:
        old, new = EXACT_REPLACEMENTS[key]
        if old not in notes:
            raise RuntimeError(f"Expected exact substring {old!r} in {code} S{step_num}: {notes!r}")
        return notes.replace(old, new, 1)
    return notes


def strip_all_lessons() -> int:
    paths = sorted(LESSONS_DIR.glob("*.json"))
    if len(paths) != 163:
        raise RuntimeError(f"Expected 163 lessons in {LESSONS_DIR}, found {len(paths)}")

    targeted = _all_targeted_keys()
    untouched_before: dict[tuple[str, int], str] = {}
    more_removed = 0
    clip_removed = 0
    notes_changed = 0

    for path in paths:
        code = _slug_code(path)
        data: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))

        new_lesson: dict[str, Any] = {}
        for k, v in data.items():
            if k == "more":
                more_removed += 1
                continue
            if k == "steps":
                cleaned_steps: list[dict[str, Any]] = []
                for step in v:
                    step_num = int(step["step"])
                    step_key = (code, step_num)
                    if step_key not in targeted:
                        untouched_before[step_key] = step["notes"]
                    new_step: dict[str, Any] = {}
                    for sk, sv in step.items():
                        if sk == "clip":
                            clip_removed += 1
                            continue
                        if sk == "notes":
                            cleaned_notes = _clean_step_notes(code, step_num, sv)
                            if cleaned_notes != sv:
                                notes_changed += 1
                            new_step[sk] = cleaned_notes
                        else:
                            new_step[sk] = sv
                    cleaned_steps.append(new_step)
                new_lesson[k] = cleaned_steps
            else:
                new_lesson[k] = v

        path.write_text(json.dumps(new_lesson, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    # Step 3: Post-strip assertions across all 163 files / 489 steps.
    total_steps = 0
    untouched_checked = 0
    for path in paths:
        code = _slug_code(path)
        data = json.loads(path.read_text(encoding="utf-8"))
        if "more" in data:
            raise AssertionError(f"Residual 'more' key in {path.name}")
        for step in data["steps"]:
            total_steps += 1
            step_num = int(step["step"])
            step_key = (code, step_num)
            if "clip" in step:
                raise AssertionError(f"Residual 'clip' key in {path.name} S{step_num}")
            notes = step["notes"]
            if step_key in untouched_before:
                if notes != untouched_before[step_key]:
                    raise AssertionError(f"Untouched step.notes mutated in {path.name} S{step_num}")
                untouched_checked += 1
            if REMOVED_YOUTUBE_OR_EXTRA_RE.search(notes):
                match = REMOVED_YOUTUBE_OR_EXTRA_RE.search(notes)
                raise AssertionError(f"Removed ref {match.group(0)!r} still in {path.name} S{step_num}: {notes!r}")
            word_count = len(_WORD_RE.findall(notes))
            if word_count > MOST_NOTES_WORDS:
                raise AssertionError(f"Notes too long ({word_count} > {MOST_NOTES_WORDS}) in {path.name} S{step_num}")

    print(
        f"Stripped {len(paths)} lessons ({total_steps} steps): "
        f"removed {more_removed} 'more' blocks, {clip_removed} 'clip' blocks, "
        f"cleaned {notes_changed} step.notes, verified {untouched_checked} untouched notes byte-identical, "
        f"0/{total_steps} regex hits."
    )
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Strip YouTube clips & extras across all 163 v4 lessons.")
    parser.add_argument("--audit-orphans", action="store_true", help="Report the 33 stale-extra steps in Classes 2-7.")
    args = parser.parse_args()
    if args.audit_orphans:
        return audit_orphans()
    return strip_all_lessons()


if __name__ == "__main__":
    sys.exit(main())
