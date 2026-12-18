"""Pure structured TutorTurn composer for the deterministic offline FunctionModel (§5.2, §5.3, §7.5)."""

from __future__ import annotations

from typing import Any

from agent.adapters.excerpt_cleaning import clean_course_paragraph, clean_excerpt, clip
from agent.adapters.widget_reactions import (
    capstone_interrogation_paragraph,
    compose_widget_reaction,
    format_finance_note,
)
from agent.tools import RetrieveSourceResult, WidgetStateSummary
from agent.tutor import TutorDeps
from core.domain import Paragraph, SourceRef, TutorTurn, WidgetMount


def _plain_beat_paragraphs(paragraphs: list[Paragraph], cited: list[SourceRef]) -> tuple[list[Paragraph], list[str]]:
    """Tidy authored step paragraphs for reading; terms of empty paragraphs carry forward or return as orphans."""
    kept: list[Paragraph] = []
    orphan_terms: list[str] = []
    for paragraph in paragraphs:
        text = clean_course_paragraph(paragraph.text)
        if not text:
            orphan_terms.extend(paragraph.terms)
            continue
        terms = list(dict.fromkeys([*paragraph.terms, *orphan_terms]))
        orphan_terms = []
        kept.append(paragraph.model_copy(update={"text": text, "terms": terms}))
    if orphan_terms and kept:
        last = kept[-1]
        kept[-1] = last.model_copy(update={"terms": list(dict.fromkeys([*last.terms, *orphan_terms]))})
        orphan_terms = []
    if kept and cited and not kept[0].source_refs:
        kept[0] = kept[0].model_copy(update={"source_refs": cited[:1]})
    return kept, list(dict.fromkeys(orphan_terms))


def _callback_paragraphs(deps: TutorDeps) -> list[Paragraph]:
    if not deps.callbacks:
        return []
    by_id = {cb.concept_id: cb for cb in deps.callbacks}
    declared = [by_id[cid] for cid in deps.declared_callback_ids if cid in by_id]
    if not declared and not deps.resurfaced_callback_ids:
        declared = list(deps.callbacks)
    resurfaced = [by_id[cid] for cid in deps.resurfaced_callback_ids if cid in by_id]

    paragraphs: list[Paragraph] = []
    if declared:
        # Surface cross-track callbacks first so the cross-track weave is never clipped (§3).
        ordered = sorted(declared, key=lambda c: (0 if c.track_id != deps.session.track_id else 1, c.concept_id))
        featured = ordered[:4]
        cross_track = [cb for cb in featured if cb.track_id != deps.session.track_id]
        names = ", ".join(cb.name for cb in featured)
        ids = [cb.concept_id for cb in featured]
        if cross_track:
            cross_names = ", ".join(cb.name for cb in cross_track)
            lead = (
                f"Connecting back across classes to {cross_names} (and earlier foundations: {names}): "
                "finance is one connected toolkit, so this lesson builds directly on those ideas rather than starting over. "
            )
        else:
            lead = (
                f"Connecting back to what you already learned ({names}): this lesson reuses those exact building blocks "
                "rather than starting from scratch. "
            )
        paragraphs.append(
            Paragraph(
                text=f"{lead}Click any highlighted term for a quick reminder of what it means.",
                terms=ids,
                source_refs=[],
            )
        )

    if resurfaced:
        names = ", ".join(cb.name for cb in resurfaced)
        ids = [cb.concept_id for cb in resurfaced]
        paragraphs.append(
            Paragraph(
                text=(
                    f"A quick refresher from earlier ({names}): it has been a while since you practiced "
                    "those ideas, so here they are again — click any highlighted term for a fast recap."
                ),
                terms=ids,
                source_refs=[],
            )
        )
    return paragraphs


def compose_offline_turn(deps: TutorDeps, returns: dict[str, Any]) -> TutorTurn:
    """Assemble a schema-valid, grounded TutorTurn from real tool outputs returned in Round 1."""
    raw_ret = returns.get("retrieve_source")
    retrieve = (
        RetrieveSourceResult.model_validate(raw_ret)
        if isinstance(raw_ret, dict)
        else RetrieveSourceResult(found=False, guidance="No retrieval run.")
    )
    raw_ws = returns.get("read_widget_state")
    widget_summary = WidgetStateSummary.model_validate(raw_ws) if isinstance(raw_ws, dict) else WidgetStateSummary()
    raw_mount = returns.get("mount_widget")
    mounted = WidgetMount.model_validate(raw_mount) if isinstance(raw_mount, dict) else None
    calc = returns.get("compute_finance") if isinstance(returns.get("compute_finance"), dict) else None

    cited: list[SourceRef] = list(retrieve.source_refs)
    concept = deps.concept_graph.get(deps.active_concept_id)
    top_excerpt = clean_excerpt(retrieve.hits[0].text) if retrieve.hits else ""
    finance_note = format_finance_note(calc) if calc else None
    widget_note = compose_widget_reaction(widget_summary, deps)
    capstone_note = capstone_interrogation_paragraph(deps)

    # 1. Grounding floor miss on a free-text learner question (§7.5)
    if deps.user_action == "message" and not retrieve.found and deps.active_remediation is None:
        closest = deps.concept_graph.get(retrieve.closest_covered_concept or deps.active_concept_id)
        offer = (
            "Want to explore that, or try a number in the picture on the right?"
            if deps.beat.widgets
            else "Want to explore that?"
        )
        return TutorTurn(
            say=[
                Paragraph(
                    text="This course doesn't cover that question, so I won't guess at an answer.",
                    terms=[],
                    source_refs=[],
                ),
                Paragraph(
                    text=f"The closest idea this lesson does cover is {closest.name}: {closest.plain_definition} {offer}",
                    terms=[closest.concept_id],
                    source_refs=[],
                ),
            ],
            mount=list(deps.beat.widgets),
            check=deps.active_check,
            advance=False,
            cited=[],
        )

    # 2. Adaptive decomposition reassembly completed (§5.2)
    if deps.reassembly_completed and deps.active_remediation is not None:
        step_ids = [step.concept_id for step in deps.active_remediation.steps]
        paragraphs = [
            Paragraph(
                text=f"That's right — you worked through every missing building block and brought it back to {concept.name}.",
                terms=[concept.concept_id],
                source_refs=cited[:1],
            ),
            Paragraph(
                text=deps.reassembly_statement
                or f"Putting it back together — {concept.name}: {concept.plain_definition}",
                terms=step_ids,
                source_refs=cited[:1],
            ),
        ]
        if widget_note:
            paragraphs.append(widget_note)
        return TutorTurn(
            say=paragraphs,
            mount=[mounted] if mounted else list(deps.beat.widgets),
            check=None,
            advance=True,
            cited=cited,
        )

    # 3. Active adaptive decomposition step (frontier -> upward -> reassembly, §5.2)
    if deps.active_remediation is not None:
        step_ids = [step.concept_id for step in deps.active_remediation.steps]
        paragraphs = []
        if deps.check_passed is False:
            paragraphs.append(
                Paragraph(
                    text=(
                        "Not quite — let's slow down and say it in plain words. "
                        f"First, in plain English: {concept.plain_definition} Finance calls this {concept.name}."
                    ),
                    terms=[concept.concept_id],
                    source_refs=cited[:1],
                )
            )
        else:
            lead = (
                "Let's back up to the missing foundation first so you only hold one new idea at a time. "
                if deps.active_concept_id == deps.active_remediation.frontier_concept_id and not deps.needs_reassembly
                else "Good — one step higher now. "
            )
            paragraphs.append(
                Paragraph(
                    text=f"{lead}{concept.plain_definition} That idea is called {concept.name}.",
                    terms=[concept.concept_id],
                    source_refs=cited[:1],
                )
            )
        if top_excerpt:
            paragraphs.append(
                Paragraph(
                    text=f"From the course material: {clip(top_excerpt, 240)}",
                    terms=[concept.concept_id],
                    source_refs=cited[:1],
                )
            )
        if finance_note:
            paragraphs.append(Paragraph(text=finance_note, terms=[concept.concept_id], source_refs=[]))
        if deps.needs_reassembly and deps.reassembly_statement:
            paragraphs.append(Paragraph(text=deps.reassembly_statement, terms=step_ids, source_refs=cited[:1]))
        if widget_note:
            paragraphs.append(widget_note)
        return TutorTurn(
            say=paragraphs,
            mount=[mounted] if mounted else list(deps.beat.widgets),
            check=deps.active_check,
            advance=False,
            cited=cited,
        )

    # 4. Standard Beat check passed
    if deps.check_passed is True:
        expected_raw = deps.beat.check.expected_idea if deps.beat.check else ""
        expected = clean_course_paragraph(expected_raw) or concept.plain_definition
        paragraphs = [Paragraph(text=f"Spot on. {expected}", terms=[concept.concept_id], source_refs=cited[:1])]
        if widget_note:
            paragraphs.append(widget_note)
        paragraphs.append(
            Paragraph(
                text="You've got this step — move on whenever you're ready.",
                terms=[concept.concept_id],
                source_refs=[],
            )
        )
        return TutorTurn(say=paragraphs, mount=list(deps.beat.widgets), check=None, advance=True, cited=cited)

    # 5. Grounded learner question inside a normal beat
    if deps.user_action == "message":
        paragraphs = [widget_note] if widget_note else []
        snippet = clip(top_excerpt, 280)
        paragraphs.append(
            Paragraph(
                text=f"In plain English for {concept.name}: {concept.plain_definition} {snippet}".strip(),
                terms=[concept.concept_id],
                source_refs=cited[:2],
            )
        )
        if finance_note:
            paragraphs.append(Paragraph(text=finance_note, terms=[concept.concept_id], source_refs=[]))
        if capstone_note:
            paragraphs.append(capstone_note)
        return TutorTurn(
            say=paragraphs, mount=list(deps.beat.widgets), check=deps.active_check, advance=False, cited=cited
        )

    # 6. Beat introduction / continue / jump_beat
    paragraphs, orphan_terms = _plain_beat_paragraphs(list(deps.beat.paragraphs), cited)
    fallback_terms = list(dict.fromkeys([concept.concept_id, *orphan_terms]))
    if top_excerpt and cited:
        paragraphs.append(
            Paragraph(
                text=f"From Professor Damodaran's notes: {clip(top_excerpt, 260)}",
                terms=fallback_terms if not paragraphs else [concept.concept_id],
                source_refs=cited[:1],
            )
        )
    if not paragraphs:
        paragraphs.append(
            Paragraph(
                text=f"{concept.name}: {concept.plain_definition}",
                terms=fallback_terms,
                source_refs=cited[:1],
            )
        )
    if deps.beat.order == 1:
        cb_paras = _callback_paragraphs(deps)
        if cb_paras:
            paragraphs = cb_paras + paragraphs
    if finance_note:
        paragraphs.append(Paragraph(text=finance_note, terms=[concept.concept_id], source_refs=[]))
    if widget_note:
        paragraphs.append(widget_note)
    elif capstone_note and deps.beat.order == 1:
        paragraphs.append(capstone_note)
    return TutorTurn(
        say=paragraphs,
        mount=list(deps.beat.widgets),
        check=deps.beat.check,
        advance=deps.beat.check is None,
        cited=cited,
    )
