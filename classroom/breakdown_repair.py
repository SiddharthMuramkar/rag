"""Layer 5 deterministic pre-repair, Layers 2-4 validation, targeted retry, and prose degradation."""

from __future__ import annotations

import logging
import math
import re
from collections.abc import Mapping
from enum import Enum
from typing import TypeVar

from pydantic import BaseModel
from pydantic_ai import ModelRetry

from classroom.context import TurnFacts
from classroom.context_blocks import other_settings
from classroom.deps import ClassroomDeps
from classroom.passages import Passage
from classroom.progress import legal_settings
from classroom.repair import MAX_SOURCES, _repair_questions, repair_say
from classroom.wording import split_sentences
from core.domain import scene_breakdown as sb
from core.scene.state import describe_scene
from core.scene.validate import validate_breakdown
from core.scene.validate_math import _ABBREV_RE, validate_breakdown_math

_LOGGER = logging.getLogger(__name__)
_IDENT_RE = re.compile(r"\b[a-z][a-z0-9_]*\b")
_CLINIC_FACTS = "$70,000 $30,000 $10,000 $20,000 $12,000 $15,000 $18,000 $83,000 $600,000 $90,000"
_STR_LIMITS = {"title": 36, "label": 48, "end_label": 48, "heading": 48, "big": 48, "total_label": 48, "unit": 24}
_SKIP_STR = frozenset({"kind", "role"})
_ModelT = TypeVar("_ModelT", bound=BaseModel)

# Multilingual visual-pointer patterns scrubbed when Layer 5 drops a breakdown widget (EN / HI / ES).
_POINTER_CLAUSE_RE = re.compile(
    r"(?:,\s*)?(?:(?:as shown |shown )?in the (?:breakdown|widget|chart|graph|receipt|bars?|bridge|towers?|cards?|timeline)(?:\s+(?:on the (?:left|right)|below|above|beside|here))?|(?:en|como muestra)\s+el\s+(?:widget|desglose|gráfico|grafico|recibo)(?:\s+(?:de la|a la)\s+(?:izquierda|derecha))?|(?:बाईं|दाईं|नीचे|ऊपर)\s*(?:तरफ़|ओर|वाले)?\s*(?:के\s*)?(?:विजेट|चार्ट|ब्रेकडाउन)\s*(?:में|पर)|(?:left|right|neeche|niche|upar)\s+(?:wale|wali|side\s+)?(?:widget|chart|breakdown)\s+(?:mein|me|par))",
    re.I,
)
_POINTER_SENTENCE_RE = re.compile(
    r"(?:\b(?:move|drag|slide|adjust|toggle|flip|tap|switch|try|use|watch|look(?:ing)? at|check|see)\s+(?:the\s+)?(?:slider|switch|toggle|control|picker|breakdown|widget|chart|graph|receipt|bars?|bridge|towers?)\b|\b(?:on the (?:left|right)|below|above)\b[^.?!।]{0,40}\b(?:widget|breakdown|slider|chart|bars?|bridge|towers?|receipt)\b|(?:स्लाइडर|स्विच|विजेट|चार्ट|ब्रेकडाउन)\s*(?:को\s*)?(?:हिलाएं|हिलाएँ|हिलाइए|खिसकाएं|खिसकाएँ|खिसकाइए|बदलें|देखें|देखिए)|(?:बाईं|दाईं|बायीं|दायीं)\s*(?:तरफ़|ओर)\s*(?:के\s*)?(?:विजेट|चार्ट|स्लाइडर|ब्रेकडाउन)|\b(?:slider|switch|control)\s+(?:ko\s+)?(?:hilao|hilaen|hilaiye|khiskao|khiskaiye|move karo|drag karo|slide karo|badlo)\b|\b(?:widget|chart|breakdown)\s+(?:mein|me|par|ko)\s+(?:dekho|dekhiye|dekhein)\b|\b(?:mueve|desliza|arrastra|ajusta|cambia|mira|observa|usa|prueba)\s+(?:el|la|los|las)\s+(?:control deslizante|slider|interruptor|selector|widget|desglose|gráfico|grafico|recibo|barras|puente|torres)\b|\b(?:a la|de la)\s+(?:izquierda|derecha)\b[^.?!।]{0,40}\b(?:widget|desglose|gráfico|grafico|slider|control)\b)",
    re.I,
)


def _trim_control(c: sb.BreakdownControl) -> sb.BreakdownControl:
    lbl = c.label.strip()[:48]
    if isinstance(c, sb.BreakdownSlider):
        lo, hi = (c.max, c.min) if c.min > c.max else (c.min, c.max)
        step, st = (abs(c.step) if c.step != 0 else 1.0), max(lo, min(hi, c.start))
        if all(math.isfinite(x) for x in (lo, hi, step, st)) and step > 0 and lo < hi:
            st = round(max(lo, min(hi, lo + round((st - lo) / step) * step)), 9)
        return c.model_copy(update={"label": lbl, "min": lo, "max": hi, "step": step, "start": st})
    if isinstance(c, sb.BreakdownPick):
        opts = [o.model_copy(update={"label": o.label.strip()[:36]}) for o in c.options]
        st_v = c.start if c.start in {o.value for o in opts} else (opts[0].value if opts else c.start)
        return c.model_copy(update={"label": lbl, "options": opts, "start": st_v})
    return c.model_copy(update={"label": lbl})


def _trim_node(node: _ModelT, refs: list[str]) -> _ModelT:
    upd: dict[str, object] = {}
    for k in type(node).model_fields:
        v = getattr(node, k)
        if k in _SKIP_STR or isinstance(v, (Enum, bool, int, float)) or v is None:
            continue
        if isinstance(v, str):
            upd[k] = s = v.strip()[: _STR_LIMITS[k]] if k in _STR_LIMITS else v.strip()
            refs.append(s)
        elif isinstance(v, BaseModel):
            upd[k] = _trim_node(v, refs)
        elif isinstance(v, list) and v and isinstance(v[0], str):
            upd[k] = ts = [s.strip()[:48] for s in v if s.strip()]
            refs.extend(ts)
        elif isinstance(v, list):
            upd[k] = [_trim_node(x, refs) if isinstance(x, BaseModel) else x for x in v]
    return node.model_copy(update=upd)


def prerepair_breakdown(b: sb.BreakdownScene) -> sb.BreakdownScene:
    """Deterministic pre-repair: trim strings, coerce final say.when=None, prune unused values, fix bounds."""
    refs: list[str] = []
    view = _trim_node(b.view, refs)
    say = [sb.BreakdownSayRule(when=(r.when or "").strip() or None, text=r.text.strip()[:180]) for r in b.say]
    if say:
        say[-1] = say[-1].model_copy(update={"when": None})
    used = {tok for s in (*refs, *(t for r in say for t in (r.when or "", r.text))) for tok in _IDENT_RE.findall(s)}
    kept: list[sb.BreakdownValue] = []
    for val in reversed(b.values):
        cleaned = val.model_copy(update={"formula": val.formula.strip()})
        if cleaned.id in used:
            kept.append(cleaned)
            used.update(_IDENT_RE.findall(cleaned.formula))
    kept.reverse()
    ct = [_trim_control(c) for c in b.controls]
    return b.model_copy(
        update={"title": b.title.strip()[:60], "controls": ct, "values": kept, "view": view, "say": say}
    )


def scrub_breakdown_claims(say: list[str]) -> list[str]:
    """Remove EN/HI/ES visual widget pointers when a breakdown degrades to prose."""
    cleaned: list[str] = []
    for para in say:
        kept: list[str] = []
        for sent in split_sentences(para):
            if not _POINTER_SENTENCE_RE.search(sent):
                t = re.sub(r"\s{2,}", " ", _POINTER_CLAUSE_RE.sub("", sent)).strip(" ,;")
                if t and any(ch.isalnum() for ch in t):
                    kept.append(t if t[-1] in ".?…।。" else f"{t}.")
        if kept:
            cleaned.append(" ".join(kept))
    return cleaned


def _grounding_context(facts: TurnFacts, passages: Mapping[str, Passage]) -> tuple[frozenset[str], list[str]]:
    st = facts.step
    ab_srcs = [facts.message, *st.opening, st.question.prompt]
    if st.step >= 2:
        ab_srcs.extend(facts.ideas.met)
        if (f := st.formula) is not None:
            ab_srcs.extend([*f.introduced_abbreviations, *(v.symbol for v in f.variables)])
    abbrevs = frozenset(m.group() for text in ab_srcs for m in _ABBREV_RE.finditer(text))
    texts = [st.title, *st.opening, st.simpler, st.notes, st.question.prompt, facts.message, _CLINIC_FACTS]
    texts.extend(s for c in st.question.choices for s in (c.text, c.reply))
    texts.extend([describe_scene(st.scene, facts.settings), *other_settings(st.scene, facts.settings)])
    texts.extend(p.text for p in passages.values())
    if (act := facts.active_breakdown) is not None:
        texts.append(describe_scene(act, legal_settings(act, facts.breakdown_positions or {})))
    return abbrevs, texts


def validate_and_repair_breakdown(
    output: sb.BreakdownTutorOutput, *, deps: ClassroomDeps, retry: int
) -> sb.BreakdownTutorOutput:
    """Run Layer 5 pre-repair, Layers 2-4 validation, single targeted retry, and clean prose fallback."""
    facts = deps.facts
    say = repair_say(output.say, [], scene=facts.step.scene, limit=facts.route.word_limit)
    nq = [] if (facts.route.lost or facts.route.upset) else _repair_questions(output.next_questions, facts.message)
    raw = [cid for r in output.cited_chunk_ids if (cid := r.strip().strip("[]")) in deps.passages]
    cited = list(dict.fromkeys(raw))[:MAX_SOURCES]
    if not say:
        if retry == 0:
            raise ModelRetry("`say` had no words in it. Answer in 1 to 3 short plain sentences.")
        say = [facts.step.simpler]
    if output.breakdown is not None:
        repaired = prerepair_breakdown(output.breakdown)
        scene, issues = validate_breakdown(repaired)
        if scene is not None and not issues:
            ab, tx = _grounding_context(facts, deps.passages)
            wn = sorted(deps.worked_numbers)
            issues = validate_breakdown_math(
                scene, say_paragraphs=say, allowed_abbreviations=ab, grounding_texts=tx, worked_numbers=wn
            )
        if not issues and scene is not None:
            deps.validated_breakdown, deps.breakdown_dropped_code, deps.breakdown_dropped_reason = scene, None, None
            return sb.BreakdownTutorOutput(say=say, breakdown=repaired, next_questions=nq, cited_chunk_ids=cited)
        diag = "; ".join(f"{i.code}: {i.message}" for i in issues[:4])
        if retry == 0:
            raise ModelRetry(f"Breakdown validation failed; fix these issues or set breakdown=null: {diag}")
        deps.breakdown_dropped_code, deps.breakdown_dropped_reason = issues[0].code, diag
        _LOGGER.warning("BREAKDOWN_DROPPED: code=%s reason=%s", issues[0].code, diag)
    deps.validated_breakdown = None
    scrubbed = scrub_breakdown_claims(say) or [facts.step.simpler]
    return sb.BreakdownTutorOutput(say=scrubbed, breakdown=None, next_questions=nq, cited_chunk_ids=cited)
