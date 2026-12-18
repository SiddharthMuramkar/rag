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


def _callback_paragraph(deps: TutorDeps) -> Paragraph | None:
    """Build ONE compact callback paragraph naming declared cross-track and resurfaced concepts (§3, §9.3)."""
    if not deps.callbacks:
        return None
    by_id = {cb.concept_id: cb for cb in deps.callbacks}
    declared = [by_id[cid] for cid in deps.declared_callback_ids if cid in by_id]
    if not declared and not deps.resurfaced_callback_ids:
        declared = list(deps.callbacks)
    resurfaced = [by_id[cid] for cid in deps.resurfaced_callback_ids if cid in by_id]

    clauses: list[str] = []
    ids: list[str] = []
    if declared:
        ordered = sorted(declared, key=lambda c: (0 if c.track_id != deps.session.track_id else 1, c.concept_id))
        featured = ordered[:3]
        cross_track = [cb for cb in featured if cb.track_id != deps.session.track_id]
        names = ", ".join(cb.name for cb in featured)
        ids.extend(cb.concept_id for cb in featured)
        if cross_track:
            clauses.append(f"Connecting back across courses to {names}: this lesson builds directly on those ideas.")
        else:
            clauses.append(f"Connecting back to {names}: this lesson builds on those exact building blocks.")
    if resurfaced:
        r_names = ", ".join(cb.name for cb in resurfaced)
        ids.extend(cb.concept_id for cb in resurfaced)
        clauses.append(f"Quick refresher from earlier ({r_names}) — click any highlighted term for a fast recap.")
    if not clauses:
        return None
    return Paragraph(text=" ".join(clauses), terms=list(dict.fromkeys(ids)), source_refs=[])


def _trim_words(text: str, max_words: int) -> str:
    words = text.split()
    if len(words) <= max_words:
        return text
    joined = " ".join(words[: max(1, max_words)]).rstrip(",;:-")
    return joined if joined.endswith((".", "!", "?", "…")) else f"{joined}…"


def _fit_paragraphs(
    deps: TutorDeps,
    paragraphs: list[Paragraph],
    *,
    max_paras: int,
    max_words: int,
    protected_count: int = 0,
) -> list[Paragraph]:
    """Keep offline replies within server pacing and one-new-term caps without losing required refs."""
    if not paragraphs:
        return paragraphs
    rem_ids = (step.concept_id for step in deps.active_remediation.steps) if deps.active_remediation else ()
    allowed = {
        deps.active_concept_id,
        deps.beat.concept_id,
        *deps.declared_callback_ids,
        *deps.resurfaced_callback_ids,
        *(cb.concept_id for cb in deps.callbacks),
        *(cid for cid, m in deps.mastery.items() if m.level != "unseen"),
        *rem_ids,
    }
    seen_extra: list[str] = []
    kept: list[Paragraph] = []
    for p in paragraphs[:max_paras]:
        terms: list[str] = []
        for cid in p.terms:
            if cid in allowed or cid in seen_extra:
                terms.append(cid)
            elif len(seen_extra) < 1:
                seen_extra.append(cid)
                terms.append(cid)
        kept.append(p.model_copy(update={"terms": terms}))

    while (total := sum(len(p.text.split()) for p in kept)) > max_words:
        excess = total - max_words
        idx = next((i for i in range(len(kept) - 1, protected_count - 1, -1) if len(kept[i].text.split()) > 12), None)
        if idx is not None:
            wc = len(kept[idx].text.split())
            kept[idx] = kept[idx].model_copy(update={"text": _trim_words(kept[idx].text, max(10, wc - excess))})
        elif len(kept) > max(1, protected_count):
            kept.pop()
        else:
            wc = len(kept[-1].text.split())
            kept[-1] = kept[-1].model_copy(update={"text": _trim_words(kept[-1].text, max(10, wc - excess))})
            break
    return kept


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
    pic_where = "the picture beside the chat" if deps.viewport == "split" else "the Visual tab"

    # 1. Grounding floor miss on a free-text learner question (§7.5)
    if deps.user_action == "message" and not retrieve.found and deps.active_remediation is None:
        closest = deps.concept_graph.get(retrieve.closest_covered_concept or deps.active_concept_id)
        offer = f"Want to explore that, or try {pic_where}?" if deps.beat.widgets else "Want to explore that?"
        say = [
            Paragraph(text="This course doesn't cover that question, so I won't guess at an answer."),
            Paragraph(
                text=f"The closest idea this lesson does cover is {closest.name}: {closest.plain_definition} {offer}",
                terms=[closest.concept_id],
            ),
        ]
        return TutorTurn(
            say=_fit_paragraphs(deps, say, max_paras=3, max_words=115),
            mount=list(deps.beat.widgets),
            check=deps.active_check,
            advance=False,
            cited=[],
        )

    # 2. Adaptive decomposition reassembly completed (§5.2)
    if deps.reassembly_completed and deps.active_remediation is not None:
        step_ids = [step.concept_id for step in deps.active_remediation.steps]
        say = [
            Paragraph(
                text=f"That's right — you worked through every missing piece and brought it back to {concept.name}.",
                terms=[concept.concept_id],
                source_refs=cited[:1],
            ),
            Paragraph(
                text=deps.reassembly_statement
                or f"Putting it back together — {concept.name}: {concept.plain_definition}",
                terms=step_ids,
                source_refs=cited[:1],
            ),
        ] + ([widget_note] if widget_note else [])
        return TutorTurn(
            say=_fit_paragraphs(deps, say, max_paras=3, max_words=115, protected_count=2),
            mount=[mounted] if mounted else list(deps.beat.widgets),
            check=None,
            advance=True,
            cited=cited,
        )

    # 3. Active adaptive decomposition step (frontier -> upward -> reassembly, §5.2, T1)
    if deps.active_remediation is not None:
        step_ids = [step.concept_id for step in deps.active_remediation.steps]
        is_confused = deps.user_action == "confused"
        if deps.check_passed is False:
            lead = f"Not quite — in plain English, {concept.plain_definition} Finance calls this {concept.name}."
        elif deps.active_concept_id == deps.active_remediation.frontier_concept_id and not deps.needs_reassembly:
            lead = f"Let's back up to one building block first: {concept.plain_definition} That idea is called {concept.name}."
        else:
            lead = f"Good — one step higher now: {concept.plain_definition} Finance calls this {concept.name}."
        say = [Paragraph(text=lead, terms=[concept.concept_id], source_refs=cited[:1])]
        if deps.needs_reassembly and deps.reassembly_statement:
            say.append(Paragraph(text=deps.reassembly_statement, terms=step_ids, source_refs=cited[:1]))
        elif widget_note:
            say.append(widget_note)
        elif top_excerpt:
            text = f"From the course notes: {clip(top_excerpt, 150 if is_confused else 200)}"
            say.append(Paragraph(text=text, terms=[concept.concept_id], source_refs=cited[:1]))
        if not is_confused and finance_note and len(say) < 3:
            say.append(Paragraph(text=finance_note, terms=[concept.concept_id]))
        fitted = _fit_paragraphs(
            deps,
            say,
            max_paras=2 if is_confused else 3,
            max_words=80 if is_confused else 115,
            protected_count=2 if deps.needs_reassembly else 1,
        )
        return TutorTurn(
            say=fitted,
            mount=[mounted] if mounted else list(deps.beat.widgets),
            check=deps.active_check,
            advance=False,
            cited=cited,
        )

    # 4. Standard Beat check passed
    if deps.check_passed is True:
        expected = (
            clean_course_paragraph(deps.beat.check.expected_idea if deps.beat.check else "") or concept.plain_definition
        )
        say = [Paragraph(text=f"Spot on. {expected}", terms=[concept.concept_id], source_refs=cited[:1])]
        if widget_note:
            say.append(widget_note)
        say.append(Paragraph(text="You've got this step — move on whenever you're ready.", terms=[concept.concept_id]))
        return TutorTurn(
            say=_fit_paragraphs(deps, say, max_paras=3, max_words=115),
            mount=list(deps.beat.widgets),
            check=None,
            advance=True,
            cited=cited,
        )

    # 5. Grounded learner question inside a normal beat
    if deps.user_action == "message":
        say = [widget_note] if widget_note else []
        snippet = clip(top_excerpt, 200)
        say.append(
            Paragraph(
                text=f"In plain English for {concept.name}: {concept.plain_definition} {snippet}".strip(),
                terms=[concept.concept_id],
                source_refs=cited[:2],
            )
        )
        if finance_note and len(say) < 3:
            say.append(Paragraph(text=finance_note, terms=[concept.concept_id]))
        if capstone_note and len(say) < 3:
            say.append(capstone_note)
        return TutorTurn(
            say=_fit_paragraphs(deps, say, max_paras=3, max_words=115),
            mount=list(deps.beat.widgets),
            check=deps.active_check,
            advance=False,
            cited=cited,
        )

    # 6. Beat introduction / continue / jump_beat
    beat_paras, orphan_terms = _plain_beat_paragraphs(list(deps.beat.paragraphs), cited)
    fallback_terms = list(dict.fromkeys([concept.concept_id, *orphan_terms]))
    cb_para = _callback_paragraph(deps) if deps.beat.order == 1 else None
    head = [p for p in (cb_para, widget_note) if p is not None]
    body = list(beat_paras) or [
        Paragraph(text=f"{concept.name}: {concept.plain_definition}", terms=fallback_terms, source_refs=cited[:1])
    ]
    if capstone_note and deps.beat.order == 1:
        body = body[: max(1, 2 - len(head))] + [capstone_note]
    elif finance_note:
        body = body[: max(1, 2 - len(head))] + [Paragraph(text=finance_note, terms=[concept.concept_id])]
    elif top_excerpt and cited and len(head) + len(body) < 3:
        text = f"From Prof. Damodaran's notes: {clip(top_excerpt, 180)}"
        body.append(Paragraph(text=text, terms=[concept.concept_id], source_refs=cited[:1]))
    return TutorTurn(
        say=_fit_paragraphs(deps, head + body, max_paras=3, max_words=155, protected_count=len(head)),
        mount=list(deps.beat.widgets),
        check=deps.beat.check,
        advance=deps.beat.check is None,
        cited=cited,
    )
