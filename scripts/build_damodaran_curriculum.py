"""Deterministic generator for the full 7-class, 163-session, 136-test Damodaran curriculum."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from core.loader import load_concept_graph, load_curriculum  # noqa: E402
from scripts.damodaran_manifest import MODULES, SESSIONS, TRACKS, ModuleSpec, SessionSpec  # noqa: E402
from scripts.postclass_parser import PostClassQuestionItem, load_postclass_items  # noqa: E402

CONTENT_DIR = REPO_ROOT / "content"
_PICTURE_BLOCK = re.compile(
    r"<!--\s*Start of picture text\s*-->.*?<!--\s*End of picture text\s*-->",
    re.DOTALL | re.IGNORECASE,
)
_HTML_COMMENT = re.compile(r"<!--.*?-->", re.DOTALL)
_HTML_TAG = re.compile(r"</?[a-zA-Z][^>]*>")
_MD_LINK = re.compile(r"\[([^\]]+)\]\([^)]+\)")
_HEADING_RE = re.compile(r"^#{1,4}\s+(.+)$")
_BOILERPLATE = frozenset(
    {
        "aswath damodaran",
        "damodaran",
        "stern school of business",
        "new york university",
        "table of contents",
    }
)


def _clean_line(text: str) -> str:
    cleaned = _MD_LINK.sub(r"\1", text)
    cleaned = _HTML_TAG.sub("", cleaned)
    cleaned = cleaned.replace("**", "").replace("__", "").replace("`", "")
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" -|:\t\r\n")
    return cleaned


def _extract_slide_outline(slide_rel: str | None) -> tuple[list[str], list[str]]:
    """Extract clean slide headings and substantive prose snippets from a prepared slide deck."""
    if not slide_rel:
        return [], []
    path = REPO_ROOT / slide_rel
    if not path.is_file():
        return [], []
    raw = path.read_text(encoding="utf-8", errors="ignore")
    raw = _PICTURE_BLOCK.sub("", raw)
    raw = _HTML_COMMENT.sub("", raw)

    headings: list[str] = []
    seen_headings: set[str] = set()
    snippets: list[str] = []

    for line in raw.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("|") or stripped.startswith("---"):
            continue
        m = _HEADING_RE.match(stripped)
        if m:
            title = _clean_line(m.group(1))
            low = title.casefold()
            if (
                len(title) >= 5
                and not title.isdigit()
                and low not in _BOILERPLATE
                and not low.startswith("aswath damodaran")
                and low not in seen_headings
            ):
                seen_headings.add(low)
                headings.append(title[:110])
            continue
        if stripped.startswith(("- ", "* ")):
            candidate = _clean_line(stripped[2:])
        else:
            candidate = _clean_line(stripped)
        if (
            len(candidate) >= 45
            and len(candidate) <= 280
            and not candidate.casefold().startswith(("aswath damodaran", "http", "www.", "copyright"))
            and sum(ch.isalpha() for ch in candidate) >= 25
        ):
            snippets.append(candidate)

    return headings[:12], snippets[:12]


def _extract_transcript_snippets(tx_rel: str | None) -> list[str]:
    """Extract 2-3 clean representative excerpts from a lecture transcript markdown file."""
    if not tx_rel:
        return []
    path = REPO_ROOT / tx_rel
    if not path.is_file():
        return []
    raw = path.read_text(encoding="utf-8", errors="ignore")
    # Strip YAML frontmatter if present
    if raw.startswith("---"):
        parts = raw.split("---", 2)
        if len(parts) == 3:
            raw = parts[2]
    lines = [
        _clean_line(line)
        for line in raw.splitlines()
        if line.strip() and not line.strip().startswith(("#", "source:", "url:", "video_id:", "title:"))
    ]
    joined = " ".join(line for line in lines if line)
    if not joined:
        return []
    sentences = re.split(r"(?<=[.!?])\s+", joined)
    clean_sentences = [s.strip() for s in sentences if 40 <= len(s.strip()) <= 260]
    if not clean_sentences:
        return [joined[:240].strip()]
    picks: list[str] = []
    n = len(clean_sentences)
    for idx in (0, n // 3, (2 * n) // 3):
        if 0 <= idx < n:
            chunk = " ".join(clean_sentences[idx : idx + 2]).strip()
            if chunk and chunk not in picks:
                picks.append(chunk[:360])
    return picks


def _build_widget_mount_dict(widget_name: str, session: SessionSpec) -> dict[str, Any]:
    """Build a schema-validated widget mount, compacting StatementExplorer via $real_statements."""
    from widgets.registry import build_fixture_mount

    validated = build_fixture_mount(widget_name)
    mount_dict = validated.mount.model_dump(mode="json")
    if widget_name == "StatementExplorer":
        mount_dict["props"]["companies"] = "$real_statements"
        mount_dict["props"]["explanation"] = f"Explore real company statements while studying {session.title}."
    return mount_dict


def _short_slug(session_id: str) -> str:
    return session_id.removeprefix("session.")


def _build_beats(
    session: SessionSpec,
    *,
    concept_defs: dict[str, str],
    concept_names: dict[str, str],
) -> list[dict[str, Any]]:
    short = _short_slug(session.session_id)
    headings, slide_snippets = _extract_slide_outline(session.slide_path)
    tx_snippets = _extract_transcript_snippets(session.transcript_path)

    primary = session.primary_concept_id
    all_concepts = [primary, *[c for c in session.extra_concept_ids if c != primary]]
    secondary = all_concepts[1] if len(all_concepts) > 1 else primary
    tertiary = all_concepts[2] if len(all_concepts) > 2 else secondary

    # Beat 1: Core framing from slides + transcript
    outline_preview = (
        "Key topics covered in Prof. Damodaran's deck: " + "; ".join(headings[:5]) + "."
        if headings
        else f"This lesson walks through {session.title} step by step using Damodaran's lecture material."
    )
    beat1_paras = [
        {
            "text": f"{session.summary} {concept_defs[primary]}",
            "terms": all_concepts[:3],
            "source_refs": [],
        },
        {
            "text": tx_snippets[0] if tx_snippets else outline_preview,
            "terms": [primary],
            "source_refs": [],
        },
    ]
    if tx_snippets and headings:
        beat1_paras.append({"text": outline_preview, "terms": [primary], "source_refs": []})

    beat1: dict[str, Any] = {
        "beat_id": f"beat.{short}_01_framing",
        "session_id": session.session_id,
        "order": 1,
        "concept_id": primary,
        "title": headings[0] if headings else f"Core Idea: {session.title}",
        "paragraphs": beat1_paras[:3],
        "widgets": [],
        "check": {
            "prompt": f"In your own words, what is the central question Prof. Damodaran tackles in '{session.title}'?",
            "concept_id": primary,
            "expected_idea": f"{concept_names[primary]}: {session.summary}",
            "choices": None,
        },
    }

    # Beat 2: Mechanics, real data & interactive widgets
    mid_headings = headings[2:6] if len(headings) > 2 else headings
    mech_text = (
        slide_snippets[0]
        if slide_snippets
        else (
            tx_snippets[1]
            if len(tx_snippets) > 1
            else f"Work through the core mechanics of {concept_names[secondary]} and test how changing inputs shifts the outcome."
        )
    )
    beat2_detail = (
        "Walkthrough focus: " + "; ".join(mid_headings[:4]) + "." if mid_headings else concept_defs[secondary]
    )
    beat2_widgets = [_build_widget_mount_dict(w, session) for w in session.widgets]
    beat2: dict[str, Any] = {
        "beat_id": f"beat.{short}_02_mechanics",
        "session_id": session.session_id,
        "order": 2,
        "concept_id": secondary,
        "title": mid_headings[0] if mid_headings else f"Applying {concept_names[secondary]}",
        "paragraphs": [
            {"text": mech_text, "terms": [secondary], "source_refs": []},
            {"text": beat2_detail, "terms": all_concepts[:2], "source_refs": []},
        ],
        "widgets": beat2_widgets,
        "check": {
            "prompt": f"How does {concept_names[secondary]} work in practice during '{session.title}'?",
            "concept_id": secondary,
            "expected_idea": concept_defs[secondary],
            "choices": None,
        },
    }

    # Beat 3: Synthesis / Exercise / Test prep
    if session.has_test:
        synth_intro = (
            tx_snippets[-1]
            if len(tx_snippets) > 2
            else (
                slide_snippets[min(2, len(slide_snippets) - 1)]
                if len(slide_snippets) > 1
                else f"Before the short test for '{session.title}', check how {concept_names[primary]} connects to real numbers and edge cases."
            )
        )
        synth_wrap = (
            f"When you are comfortable applying {concept_names[primary]} without hints, "
            "take the short test to open the next lesson."
        )
        check_prompt = f"Before the short test for '{session.title}', what is the biggest mistake investors make with {concept_names[tertiary]}?"
        beat3_title = "Key takeaways"
    else:
        synth_intro = (
            tx_snippets[-1]
            if len(tx_snippets) > 1
            else (
                slide_snippets[-1]
                if slide_snippets
                else f"Apply {concept_names[primary]} to a real company you follow and test whether its numbers match its story."
            )
        )
        synth_wrap = (
            f"In-lesson exercise: pick one public company and walk the tutor through how '{session.title}' "
            f"applies to its {concept_names[primary]} decisions. Once you finish the exercise, mark this lesson complete to open the next lesson."
        )
        check_prompt = f"Exercise check: pick a real company and explain how '{session.title}' changes how you judge its {concept_names[tertiary]}."
        beat3_title = "Applied Exercise & Synthesis"

    beat3: dict[str, Any] = {
        "beat_id": f"beat.{short}_03_synthesis",
        "session_id": session.session_id,
        "order": 3,
        "concept_id": tertiary,
        "title": beat3_title,
        "paragraphs": [
            {"text": synth_intro, "terms": [tertiary], "source_refs": []},
            {"text": synth_wrap, "terms": all_concepts[:3], "source_refs": []},
        ],
        "widgets": [],
        "check": {
            "prompt": check_prompt,
            "concept_id": tertiary,
            "expected_idea": f"{concept_names[tertiary]}: {concept_defs[tertiary]}",
            "choices": None,
        },
    }

    return [beat1, beat2, beat3]


def _track_rank(track_id: str) -> tuple[int, str]:
    prefix = track_id.removeprefix("track.").split("_", 1)[0]
    return (int(prefix), track_id) if prefix.isdigit() else (999, track_id)


def _pick_callbacks(
    session: SessionSpec,
    *,
    earlier_concepts_in_track: list[str],
    concept_intro_order: dict[str, tuple[str, int]],
    fallback_concepts: list[str],
) -> list[str]:
    """Return valid earlier callback concepts satisfying ConceptGraph.validate_session_callbacks."""
    if session.order == 1:
        return []
    session_pos = (_track_rank(session.track_id), session.order)
    candidates: list[str] = []
    for cid in [*earlier_concepts_in_track[-3:], *fallback_concepts]:
        if cid in candidates:
            continue
        intro = concept_intro_order.get(cid)
        if intro is not None:
            intro_track, intro_order = intro
            if (_track_rank(intro_track), intro_order) >= session_pos:
                continue
        candidates.append(cid)
        if len(candidates) >= 2:
            break
    return candidates


def _make_rubric(solution_text: str, session_title: str) -> list[dict[str, Any]]:
    clean_sol = re.sub(r"\s+", " ", solution_text).strip()
    if len(clean_sol) > 260:
        summary = f"{clean_sol[:260].rsplit(' ', 1)[0].rstrip(' ,;:-')}."
    else:
        summary = clean_sol or f"Accurate application of {session_title} concepts."
    return [
        {
            "criterion_id": "crit_core_answer",
            "description": f"Reaches the core conclusion matching Damodaran's official solution: {summary}",
            "max_points": 2,
        },
        {
            "criterion_id": "crit_reasoning",
            "description": f"Explains the financial logic or calculation steps clearly for {session_title}.",
            "max_points": 1,
        },
    ]


def _convert_postclass_item(
    raw: PostClassQuestionItem,
    *,
    session: SessionSpec,
    objective_id: str,
    beat1_id: str,
    concept_ids: list[str],
) -> dict[str, Any] | None:
    """Convert one parsed Damodaran PostClassQuestionItem into a validated domain Item dict."""
    short = _short_slug(session.session_id)
    item_id = f"item.{short}_q{raw.number:02d}"
    explanation = raw.solution_text.strip() or None

    if raw.correct_option_id and len(raw.options) >= 2:
        options = [{"option_id": f"opt_{opt.id.lower()}", "label": opt.text} for opt in raw.options]
        correct_id = f"opt_{raw.correct_option_id.lower()}"
        distractors = [
            {
                "option_id": opt["option_id"],
                "label": opt["label"],
                "misconception": None,
                "remediation_concept_id": session.primary_concept_id,
                "remediation_beat_id": beat1_id,
            }
            for opt in options
            if opt["option_id"] != correct_id
        ]
        return {
            "item_id": item_id,
            "item_type": "multiple_choice",
            "objective_id": objective_id,
            "concept_ids": concept_ids,
            "prompt": raw.prompt,
            "explanation": explanation,
            "options": options,
            "correct_option_id": correct_id,
            "distractors": distractors,
            "reviewed": True,
            "active": True,
        }

    # Open-ended / worked-calculation item graded via isolated InterpretationItem rubric
    if not explanation:
        return None

    excerpt_lines = [f"Practice problem — {session.title}"]
    if raw.options:
        excerpt_lines.append("Options listed in the original problem:")
        excerpt_lines.extend(f"- {opt.id}. {opt.text}" for opt in raw.options)
    return {
        "item_id": item_id,
        "item_type": "interpretation",
        "objective_id": objective_id,
        "concept_ids": concept_ids,
        "prompt": raw.prompt,
        "explanation": explanation,
        "artifact_excerpt": "\n".join(excerpt_lines),
        "rubric": _make_rubric(explanation, session.title),
        "remediation_concept_id": session.primary_concept_id,
        "reviewed": True,
        "active": True,
    }


def _curated_multitype_items() -> dict[str, list[dict[str, Any]]]:
    """Retain curated numeric, classification, and model_task items so all 5 item types remain active."""
    return {
        "track.1_accounting": [
            {
                "item_id": "item.1_02_income_statements_cls01",
                "item_type": "classification",
                "objective_id": "obj.1_02_income_statements",
                "concept_ids": [
                    "concept.income_statement",
                    "concept.balance_sheet",
                    "concept.cash_flow_statement",
                ],
                "prompt": "Match each real line item from Coca-Cola's 2019 10-K filing to the financial statement where it is reported.",
                "explanation": "Revenues belong on the Income Statement, debt and equity balances belong on the Balance Sheet, and operating cash flow belongs on the Cash Flow Statement.",
                "prompt_items": [
                    "Net Operating Revenues ($37,266M)",
                    "Long-Term Debt ($27,516M)",
                    "Cash Provided by Operating Activities ($10,471M)",
                    "Total Shareowners' Equity ($21,098M)",
                ],
                "categories": [
                    "Income Statement",
                    "Balance Sheet",
                    "Cash Flow Statement",
                ],
                "expected_mapping": {
                    "Net Operating Revenues ($37,266M)": "Income Statement",
                    "Long-Term Debt ($27,516M)": "Balance Sheet",
                    "Cash Provided by Operating Activities ($10,471M)": "Cash Flow Statement",
                    "Total Shareowners' Equity ($21,098M)": "Balance Sheet",
                },
                "explanations": {
                    "Net Operating Revenues ($37,266M)": "Sales earned over the year belong on the Income Statement.",
                    "Long-Term Debt ($27,516M)": "Money owed to lenders on one snapshot date is a Balance Sheet liability.",
                    "Cash Provided by Operating Activities ($10,471M)": "Cash generated by operations appears on the Cash Flow Statement.",
                    "Total Shareowners' Equity ($21,098M)": "Residual shareholder book claim is reported on the Balance Sheet.",
                },
                "remediation_concept_id": "concept.income_statement",
                "reviewed": True,
                "active": True,
            },
            {
                "item_id": "item.1_03_balance_sheets_num01",
                "item_type": "numeric",
                "objective_id": "obj.1_03_balance_sheets",
                "concept_ids": ["concept.balance_sheet", "concept.accounting_identity"],
                "prompt": "On December 31, 2019, Coca-Cola reported Total Assets of $86,381M and Total Liabilities of $65,283M. Using the accounting identity, what was Coca-Cola's Total Shareowners' Equity in $M?",
                "explanation": "Equity = Assets - Liabilities = $86,381M - $65,283M = $21,098M.",
                "expected_value": 21098.0,
                "tolerance": 2.0,
                "unit": "$M",
                "accepts_work": True,
                "remediation_concept_id": "concept.balance_sheet",
                "remediation_beat_id": "beat.1_03_balance_sheets_01_framing",
                "reviewed": True,
                "active": True,
            },
        ],
        "track.3_foundations": [
            {
                "item_id": "item.3_07_valuing_bonds_mdl01",
                "item_type": "model_task",
                "objective_id": "obj.3_07_valuing_bonds",
                "concept_ids": ["concept.bond_basics", "concept.bond_price_yield_inverse"],
                "prompt": "Configure the 10-year U.S. Treasury Bond model ($1,000 face value, 4.5% annual coupon, 10-year maturity) to reflect a jump in market yields to 6.0%, and submit the repriced bond model.",
                "explanation": "When market yields rise from 4.5% to 6.0% on a 10-year 4.5% coupon bond, the present value of coupons and principal falls to $889.60.",
                "initial_props": {
                    "widget": "BondBuilder",
                    "title": "Reprice a 10-Year Treasury Bond at 6.0% Yield",
                    "explanation": "Set the market yield to 6.0% while holding the $1,000 face value, 4.5% coupon, and 10-year maturity fixed.",
                    "issuer_label": "U.S. Treasury 10-Year Note ($1,000 Face Value)",
                    "currency_symbol": "$",
                    "face_value": 1000.0,
                    "coupon_rate_pct": 4.5,
                    "maturity_years": 10,
                    "yield_pct": 4.25,
                },
                "expected_assertions": {
                    "yield_pct": 6.0,
                    "price": 889.6,
                },
                "tolerance": 1.5,
                "remediation_concept_id": "concept.bond_price_yield_inverse",
                "reviewed": True,
                "active": True,
            },
        ],
    }


def build_all() -> None:
    graph = load_concept_graph(CONTENT_DIR)
    concept_defs = {c.concept_id: c.plain_definition for c in graph.all_concepts()}
    concept_names = {c.concept_id: c.name for c in graph.all_concepts()}

    # Map session_id -> (track_id, order) and concept -> intro (track_id, order)
    session_order = {s.session_id: (s.track_id, s.order) for s in SESSIONS}
    concept_intro_order: dict[str, tuple[str, int]] = {}
    for concept in graph.all_concepts():
        if concept.introduced_in_session_id and concept.introduced_in_session_id in session_order:
            concept_intro_order[concept.concept_id] = session_order[concept.introduced_in_session_id]

    modules_by_track: dict[str, list[ModuleSpec]] = {}
    for mod in MODULES:
        modules_by_track.setdefault(mod.track_id, []).append(mod)

    sessions_by_module: dict[str, list[SessionSpec]] = {}
    for sess in SESSIONS:
        sessions_by_module.setdefault(sess.module_id, []).append(sess)

    # 1. Write content/curriculum/tracks.json
    tracks_payload = {
        "tracks": [
            {
                "track_id": track.track_id,
                "number": track.number,
                "title": track.title,
                "purpose": track.purpose,
                "module_ids": [m.module_id for m in modules_by_track[track.track_id]],
            }
            for track in TRACKS
        ]
    }
    (CONTENT_DIR / "curriculum" / "tracks.json").write_text(
        json.dumps(tracks_payload, indent=2) + "\n", encoding="utf-8"
    )

    # 2. Write content/curriculum/corpus_sources.json (for retrieval/pipeline/sources.py)
    corpus_sources_payload = {
        "sessions": [
            {
                "session_id": s.session_id,
                "track_id": s.track_id,
                "module_id": s.module_id,
                "code": s.code,
                "title": s.title,
                "primary_concept_id": s.primary_concept_id,
                "extra_concept_ids": list(s.extra_concept_ids),
                "slide_path": s.slide_path,
                "transcript_path": s.transcript_path,
            }
            for s in SESSIONS
        ]
    }
    (CONTENT_DIR / "curriculum" / "corpus_sources.json").write_text(
        json.dumps(corpus_sources_payload, indent=2) + "\n", encoding="utf-8"
    )

    # 3. Clean stale session JSON files & write track_1..track_7 session bundles
    sessions_dir = CONTENT_DIR / "sessions"
    for old_file in sessions_dir.glob("*.json"):
        old_file.unlink()

    fallback_concepts = [
        "concept.accounting_identity",
        "concept.income_statement",
        "concept.balance_sheet",
        "concept.time_value_of_money",
    ]
    objective_id_by_session: dict[str, str] = {}
    beat1_by_session: dict[str, str] = {}

    for track in TRACKS:
        earlier_concepts: list[str] = []
        module_entries: list[dict[str, Any]] = []
        for mod in modules_by_track[track.track_id]:
            mod_sessions = sorted(sessions_by_module[mod.module_id], key=lambda s: s.order)
            session_bundles: list[dict[str, Any]] = []
            for sess in mod_sessions:
                short = _short_slug(sess.session_id)
                obj_id = f"obj.{short}"
                lesson_id = f"lesson.{short}"
                objective_id_by_session[sess.session_id] = obj_id

                all_concepts = [
                    sess.primary_concept_id,
                    *[c for c in sess.extra_concept_ids if c != sess.primary_concept_id],
                ]
                beats = _build_beats(sess, concept_defs=concept_defs, concept_names=concept_names)
                beat1_by_session[sess.session_id] = beats[0]["beat_id"]
                callbacks = _pick_callbacks(
                    sess,
                    earlier_concepts_in_track=earlier_concepts,
                    concept_intro_order=concept_intro_order,
                    fallback_concepts=fallback_concepts,
                )

                session_bundles.append(
                    {
                        "session": {
                            "session_id": sess.session_id,
                            "module_id": sess.module_id,
                            "track_id": sess.track_id,
                            "order": sess.order,
                            "title": f"{sess.code}. {sess.title}"
                            if sess.code not in ("Preview", "Intro", "Overview")
                            else f"{sess.code}: {sess.title}",
                            "summary": sess.summary,
                            "lesson_id": lesson_id,
                            "objective_ids": [obj_id],
                            "callbacks": callbacks,
                            "has_test": sess.has_test,
                            "is_capstone": sess.is_capstone,
                        },
                        "objectives": [
                            {
                                "objective_id": obj_id,
                                "session_id": sess.session_id,
                                "description": f"Apply {sess.title}: {sess.summary}",
                                "concept_ids": all_concepts,
                                "critical": False,
                                "outcome_ref": track.number,
                            }
                        ],
                        "lesson": {
                            "lesson_id": lesson_id,
                            "session_id": sess.session_id,
                            "beats": beats,
                        },
                    }
                )
                if sess.primary_concept_id not in earlier_concepts:
                    earlier_concepts.append(sess.primary_concept_id)

            module_entries.append(
                {
                    "module": {
                        "module_id": mod.module_id,
                        "track_id": mod.track_id,
                        "order": mod.order,
                        "title": mod.title,
                        "summary": mod.summary,
                        "session_ids": [s.session_id for s in mod_sessions],
                    },
                    "sessions": session_bundles,
                }
            )

        out_path = sessions_dir / f"{track.file_slug}.json"
        out_path.write_text(json.dumps({"modules": module_entries}, indent=2) + "\n", encoding="utf-8")

    # 4. Build content/items/track_1_items.json .. track_6_items.json from Damodaran post-class tests
    items_dir = CONTENT_DIR / "items"
    for old_item_file in items_dir.glob("*.json"):
        old_item_file.unlink()

    parsed_by_key: dict[tuple[str, str], list[PostClassQuestionItem]] = {}
    for pc_item in load_postclass_items():
        parsed_by_key.setdefault((pc_item.course_slug, pc_item.session.upper()), []).append(pc_item)

    curated = _curated_multitype_items()
    total_items = 0
    for track in TRACKS:
        if track.number == 7:
            continue  # Corporate Life Cycle has 0 post-class tests (in-lesson exercises)
        track_items: list[dict[str, Any]] = []
        track_sessions = [s for s in SESSIONS if s.track_id == track.track_id and s.has_test]
        for sess in track_sessions:
            assert sess.postclass_course and sess.postclass_key
            raw_items = parsed_by_key.get((sess.postclass_course, sess.postclass_key.upper()), [])
            assert raw_items, f"No parsed postclass items for {sess.session_id}"
            all_concepts = [
                sess.primary_concept_id,
                *[c for c in sess.extra_concept_ids if c != sess.primary_concept_id],
            ][:3]
            converted_for_session = 0
            for raw_item in raw_items:
                converted = _convert_postclass_item(
                    raw_item,
                    session=sess,
                    objective_id=objective_id_by_session[sess.session_id],
                    beat1_id=beat1_by_session[sess.session_id],
                    concept_ids=all_concepts,
                )
                if converted is not None:
                    track_items.append(converted)
                    converted_for_session += 1
            assert converted_for_session >= 3, (
                f"Expected >= 3 valid items for {sess.session_id}, got {converted_for_session}"
            )
        track_items.extend(curated.get(track.track_id, []))
        total_items += len(track_items)
        item_path = items_dir / f"track_{track.number}_items.json"
        item_path.write_text(json.dumps({"items": track_items}, indent=2) + "\n", encoding="utf-8")

    # 5. Cross-validate entire generated catalog + every widget mount + item bank
    from widgets.registry import validate_mount

    catalog = load_curriculum(CONTENT_DIR)
    mounted: set[str] = set()
    for lesson in catalog.lessons_by_session.values():
        for beat in lesson.beats:
            for mount in beat.widgets:
                validate_mount(mount)
                mounted.add(mount.widget)

    from assessment.item_bank import load_seed_items

    validated_items = load_seed_items(catalog, CONTENT_DIR / "items")
    item_types = {it.item_type for it in validated_items}
    print(
        f"Generated & validated: {len(catalog.tracks)} tracks, {len(catalog.modules)} modules, "
        f"{len(catalog.sessions)} sessions ({sum(1 for s in catalog.sessions if s.has_test)} testable, "
        f"{sum(1 for s in catalog.sessions if not s.has_test)} exercise-only), "
        f"{len(mounted)}/16 widgets mounted, {len(validated_items)} validated items across types {sorted(item_types)}"
    )
    assert len(catalog.tracks) == 7
    assert len(catalog.sessions) == 163
    assert sum(1 for s in catalog.sessions if s.has_test) == 136
    assert sum(1 for s in catalog.sessions if not s.has_test) == 27
    assert len(mounted) == 16
    assert item_types == {"multiple_choice", "numeric", "classification", "interpretation", "model_task"}


if __name__ == "__main__":
    build_all()
