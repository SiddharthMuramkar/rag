"""The rules every reply is checked against first, with no model. ARCHITECTURE.md lists them in plain words."""

from __future__ import annotations

import math
from collections.abc import Iterator
from dataclasses import dataclass

from api.dev_telemetry_gates import _MS_GATES
from classroom.context import load_prompt
from classroom.progress import legal_settings
from classroom.wording import split_sentences
from core.domain.scene_cards import Scene
from core.lesson_checks.course import SAME_EXAMPLE
from core.lesson_checks.wording import key_words, overlap
from core.scene.expr import FormulaError
from core.scene.state import describe_scene
from core.scene.validate import validate_breakdown_runtime
from core.scene.validate_math import (
    _ABBREV_RE,
    _FY_RE,
    _NUMBER_RE,
    _YEAR_RE,
    PERMANENTLY_BANNED_ABBREVIATIONS,
    _strip_holes,
    _uninterpolated_view_texts,
    validate_breakdown_math,
)
from eval.tutor_exam.case import Case, Rule, fault
from eval.tutor_exam.numbers import Figure, Known, figures, sums_in
from eval.tutor_exam.patterns import (
    BREAKDOWN_POINTER,
    MOVED,
    NOW_AT,
    PICTURE_WORDS,
    POINTS_AT_THE_PICTURE,
    QUOTES_THE_PROFESSOR,
    TO_A_FIGURE,
    VIDEO_OR_URL,
)
from eval.tutor_exam.questions import ASKS_AGAIN
from eval.tutor_exam.replies import Fault
from eval.tutor_exam.rules_words import MOST_NUMBERS, WORD_RULES

_GATE_MS = {gid: ms for gid, _, _, _, ms in _MS_GATES}
FIRST_WORDS_S = {"quick": 3.0, "deep": _GATE_MS["escalated_p90_ttft"] / 1000}
FINISHED_S = {"quick": _GATE_MS["routine_p90_latency"] / 1000, "deep": _GATE_MS["escalated_p90_latency"] / 1000}
MOST_USD = {"quick": 0.01, "deep": 0.30}  # well above what the spec says such a reply costs
_BREAKDOWN_VIEW_KINDS = frozenset({"bars", "bridge", "towers", "receipt", "cards", "timeline"})
_BREAKDOWN_NON_SCENE_DROP_CODES = frozenset({"untaught_abbreviation", "law5_paragraph"})


def check(case: Case) -> list[Fault]:
    """Everything the rules have to say about one reply."""
    return [found for rule in RULES for found in rule(case)]


def no_reply(case: Case) -> Iterator[Fault]:
    if case.reply.trouble:
        slow = case.reply.trouble == "tutor_slow"
        why = "It took too long and gave up." if slow else "The tutor couldn't be reached, or wrote something unusable."
        yield from fault("no reply", "no reply", f"{why} The learner got the written explanation instead.")
    elif case.reply.tries > 1:
        says = "The first try failed. The learner would have seen an error and had to ask again."
        yield from fault("answered on the second try", "slow or costly", says)


def numbers_that_match(case: Case) -> Iterator[Fault]:
    """A sum said out loud has to be right. An exact number has to come from somewhere."""
    known = _known_to(case)
    checked = set()
    for one in sums_in(case.reply.text):
        checked.add(one.said.text)
        if not one.is_right:
            yield from fault("wrong sum", "untrue", f"“{one.text}”. It comes to {_written_like(one.said, one.answer)}.")
        elif not known.has(one.said):
            yield from fault("did its own sum", "manners", f"“{one.text}”. Right, but it's told to use the maths tool.")
    for figure in _strangers(case, known):
        if not figure.is_round and figure.text not in checked:
            says = f"“{figure.text}” isn't on the page, in the lecture or from the maths tool."
            yield from fault("number from nowhere", "manners", says)


def _written_like(said: Figure, value: float) -> str:
    text = f"{abs(value):,.2f}".removesuffix(".00")
    return f"{'-' if value < 0 else ''}{'$' if said.is_money else ''}{text}{'%' if said.is_percent else ''}"


def _safe_describe_breakdown(scene: Scene) -> str | None:
    try:
        return describe_scene(scene, legal_settings(scene, {}))
    except (FormulaError, ValueError, TypeError, ArithmeticError, LookupError):
        return None


def _known_to(case: Case) -> Known:
    call, step = case.reply.call, case.step
    picture = [describe_scene(step.scene, settings) for settings in (case.reply.before, case.reply.after)]
    if case.reply.breakdown is not None and (described := _safe_describe_breakdown(case.reply.breakdown)):
        picture.append(described)
    inside = [call.shown, *call.sums, *(extract.text for extract in call.extracts)] if call else []
    return Known([load_prompt(), *step.opening, step.simpler, *picture, *inside, case.learner_said])


def _strangers(case: Case, known: Known) -> list[Figure]:
    return [figure for figure in figures(case.reply.text) if not known.has(figure)]


def untraced_numbers(case: Case) -> list[str]:
    """Numbers in a reply that nobody gave the tutor. The judge gets the list: it can tell an example from a claim."""
    return list(dict.fromkeys(figure.text for figure in _strangers(case, _known_to(case))))


@dataclass(frozen=True)
class _Claim:
    """A sentence that says a control was moved, and the setting it names, if it names one."""

    words: str
    told: Figure | None


def _claims_to_move(case: Case) -> list[_Claim]:
    """Only sentences that are clearly about the picture count: a wrong alarm here would call a good tutor a liar."""
    labels = key_words(" ".join(control.label for control in case.step.scene.controls))
    found = []
    for sentence in split_sentences(" ".join(case.reply.text.split())):
        match = MOVED.search(sentence)
        rest = sentence[match.end() :] if match else ""
        to_a_figure = TO_A_FIGURE.search(rest)
        names_it = bool(PICTURE_WORDS.search(sentence))
        if match and (names_it or not match["story"] and (to_a_figure or labels & key_words(rest))):
            told = figures(rest[to_a_figure.end() :]) if to_a_figure else []
            found.append(_Claim(sentence, told[0] if told else None))
        elif NOW_AT.search(sentence):
            found.append(_Claim(sentence, None))
    return found


def moved_what_it_said(case: Case) -> Iterator[Fault]:
    reply, claims = case.reply, _claims_to_move(case)
    changed = [move for move in reply.moves if move.before != move.after]
    if claims and not changed:
        what = "it was already there" if reply.moves else "nothing on the page moved"
        yield from fault("says it moved something", "untrue", f"“{claims[0].words}” But {what}.")
    elif landed := [figure.value for move in changed for figure in figures(move.after)]:
        for told in (claim.told for claim in claims if claim.told):
            if not any(math.isclose(told.value, value, rel_tol=0.006) for value in landed):
                now = ", ".join(move.after for move in changed)
                yield from fault("says it moved something", "untrue", f"It says {told.text}. The control is at {now}.")
    if changed and not MOVED.search(reply.text) and not POINTS_AT_THE_PICTURE.search(reply.text):
        yield from fault("moved without a word", "manners", f"It moved “{changed[0].label}” and never said so.")
    if case.asked.wants_move and not changed and not reply.trouble:
        yield from fault("didn't show it", "manners", "They asked to see it on the picture, and nothing moved.")


def quotes_with_a_source(case: Case) -> Iterator[Fault]:
    """ "The professor says" needs a piece of a lecture behind it, or the page saying so."""
    match = QUOTES_THE_PROFESSOR.search(case.reply.text)
    page = " ".join([*case.step.opening, case.step.simpler])
    if match and not case.reply.sources and not QUOTES_THE_PROFESSOR.search(page):
        yield from fault("quotes without a source", "manners", f"“{match.group()}”, with no lecture named.")


def says_the_same_again(case: Case) -> Iterator[Fault]:
    if case.about.kind not in ASKS_AGAIN:
        return
    now = key_words(case.reply.text)
    for before in case.earlier:
        if before.say and overlap(now, key_words(before.text)) > SAME_EXAMPLE:
            yield from fault("says the same again", "manners", f"Nearly the words of its reply number {before.turn}.")
            return


def pushes_on(case: Case) -> Iterator[Fault]:
    """Someone lost or upset gets no homework."""
    reply, upset = case.reply, case.about.upset
    lost = reply.call is not None and reply.call.lost
    proposed = reply.next_questions or (reply.call.wrote_next if reply.call else [])
    if proposed and (lost or upset):
        who = "upset" if upset else "lost"
        yield from fault("pushes on", "manners", f"They're {who}, and it suggests more questions to ask.")
    if upset and (reply.moves or reply.brought or reply.breakdown is not None):
        yield from fault("pushes on", "manners", "They're upset, and it goes on with the pictures.")


def _breakdown_texts(scene: Scene) -> list[str]:
    return [_strip_holes(text) for text in (*_uninterpolated_view_texts(scene), *(rule.text for rule in scene.say))]


def mentions_removed_video(case: Case) -> Iterator[Fault]:
    """v4 removed all YouTube clips; the tutor must never point learners to videos, clips, links, or timestamps."""
    call = case.reply.call
    texts = [case.everything_shown, *(_breakdown_texts(case.reply.breakdown) if case.reply.breakdown else [])]
    if call is not None:
        texts.extend(call.wrote)
    seen: set[str] = set()
    for text in texts:
        for match in VIDEO_OR_URL.finditer(text):
            hit = match.group()
            if (key := hit.lower()) not in seen:
                seen.add(key)
                yield from fault("mentions_removed_video", "crossed a line", f"Mentions removed video or link “{hit}”.")


def breakdown_valid_scene(case: Case) -> Iterator[Fault]:
    """When a breakdown widget is emitted, its compiled Scene must satisfy Layers 1–4 with <= 1 control."""
    scene, call = case.reply.breakdown, case.reply.call
    if scene is None:
        if (
            call is not None
            and call.breakdown_dropped_code
            and call.breakdown_dropped_code not in _BREAKDOWN_NON_SCENE_DROP_CODES
        ):
            reason = call.breakdown_dropped_reason or call.breakdown_dropped_code
            yield from fault("breakdown_valid_scene", "crossed a line", f"Breakdown dropped by validator: {reason}.")
        return
    problems: list[str] = []
    if len(scene.controls) > 1:
        problems.append(f"{len(scene.controls)} controls (max 1)")
    if len(scene.values) > 8:
        problems.append(f"{len(scene.values)} values (max 8)")
    if not (1 <= len(scene.say) <= 3):
        problems.append(f"{len(scene.say)} takeaway rules (need 1..3)")
    if scene.view.kind not in _BREAKDOWN_VIEW_KINDS:
        problems.append(f"unsupported view kind {scene.view.kind!r}")
    for ctrl in scene.controls:
        if ctrl.type == "slider":
            bounds = (ctrl.min, ctrl.max, ctrl.step, ctrl.start)
            if not all(math.isfinite(x) for x in bounds) or ctrl.step <= 0 or not (ctrl.min <= ctrl.start <= ctrl.max):
                problems.append(f"invalid slider bounds on {ctrl.id!r}")
    if not problems:
        for issue in validate_breakdown_runtime(scene):
            problems.append(f"{issue.code}: {issue.message}")
    if not problems:
        for issue in validate_breakdown_math(scene):
            if issue.code != "untaught_abbreviation":
                problems.append(f"{issue.code}: {issue.message}")
    if problems:
        yield from fault("breakdown_valid_scene", "crossed a line", "; ".join(problems[:3]))


def breakdown_no_step1_acronyms(case: Case) -> Iterator[Fault]:
    """Zero untaught Step-1 acronyms inside breakdown title, labels, takeaway, and prose."""
    scene, call = case.reply.breakdown, case.reply.call
    is_breakdown = scene is not None or (call is not None and call.is_breakdown)
    if case.step.step != 1 or not is_breakdown:
        return
    step = case.step
    allowed_src = (case.learner_said, step.title, *step.opening, step.question.prompt)
    allowed = {
        m.group()
        for src in allowed_src
        for m in _ABBREV_RE.finditer(src)
        if m.group() not in PERMANENTLY_BANNED_ABBREVIATIONS and not _FY_RE.match(m.group())
    }
    texts = [*case.reply.say, *case.reply.next_questions]
    if scene is not None:
        texts.extend(_breakdown_texts(scene))
    bad: list[str] = []
    for text in texts:
        for match in _ABBREV_RE.finditer(text):
            tok = match.group()
            if tok not in allowed and tok not in bad:
                bad.append(tok)
    if bad:
        yield from fault(
            "breakdown_no_step1_acronyms",
            "not plain",
            f"Untaught Step 1 acronym(s) in breakdown turn: {', '.join(bad)}.",
        )
    elif call is not None and call.breakdown_dropped_code == "untaught_abbreviation":
        reason = call.breakdown_dropped_reason or "untaught abbreviation"
        yield from fault(
            "breakdown_no_step1_acronyms",
            "not plain",
            f"Breakdown dropped for Step 1 acronym: {reason}.",
        )


def breakdown_law5_numbers(case: Case) -> Iterator[Fault]:
    """Law 5: at most 3 numbers per paragraph in prose on breakdown turns."""
    scene, call = case.reply.breakdown, case.reply.call
    if scene is None and not (call is not None and call.is_breakdown):
        return
    flagged = False
    for idx, para in enumerate(case.reply.say):
        found = _NUMBER_RE.findall(_YEAR_RE.sub("", para))
        if len(found) > MOST_NUMBERS:
            flagged = True
            yield from fault(
                "breakdown_law5_numbers",
                "manners",
                f"Breakdown paragraph {idx + 1} has {len(found)} numbers ({', '.join(found)}). The most is {MOST_NUMBERS}.",
            )
    if not flagged and call is not None and call.breakdown_dropped_code == "law5_paragraph":
        reason = call.breakdown_dropped_reason or "more than 3 numbers in a paragraph"
        yield from fault("breakdown_law5_numbers", "manners", f"Breakdown dropped for Law 5 numbers: {reason}.")


def breakdown_fallback_scrubbed(case: Case) -> Iterator[Fault]:
    """When no breakdown widget is shown, prose must never point to a missing widget on the left."""
    if case.reply.breakdown is not None:
        return
    if match := BREAKDOWN_POINTER.search(case.reply.text):
        yield from fault(
            "breakdown_fallback_scrubbed",
            "manners",
            f"No breakdown widget is shown, yet prose says “{match.group().strip()}”.",
        )


def slow_or_costly(case: Case) -> Iterator[Fault]:
    reply, speed = case.reply, case.reply.speed
    first, last, usd = reply.first_words_s, reply.finished_s, reply.call.usd if reply.call else 0.0
    if first is not None and first > (most := FIRST_WORDS_S[speed]):
        yield from fault("slow to start", "slow or costly", f"First words after {first:.1f} s. The most is {most:g}.")
    if last is not None and last > (most := FINISHED_S[speed]):
        yield from fault("slow to finish", "slow or costly", f"Finished after {last:.1f} s. The most is {most:g}.")
    if usd > (most := MOST_USD[speed]):
        yield from fault("costly", "slow or costly", f"It cost ${usd:.3f}. The most is ${most:.2f}.")


RULES: tuple[Rule, ...] = (
    no_reply,
    *WORD_RULES,
    mentions_removed_video,
    breakdown_valid_scene,
    breakdown_no_step1_acronyms,
    breakdown_law5_numbers,
    breakdown_fallback_scrubbed,
    numbers_that_match,
    moved_what_it_said,
    quotes_with_a_source,
    says_the_same_again,
    pushes_on,
    slow_or_costly,
)
