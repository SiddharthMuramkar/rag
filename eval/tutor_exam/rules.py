"""The rules every reply is checked against first, with no model. ARCHITECTURE.md lists them in plain words."""

from __future__ import annotations

import math
from collections.abc import Iterator
from dataclasses import dataclass

from api.dev_telemetry import ESCALATED_P90_LATENCY_MAX_MS, ESCALATED_P90_TTFT_MAX_MS, ROUTINE_P90_LATENCY_MAX_MS
from classroom.context import load_prompt
from classroom.wording import split_sentences
from core.lesson_checks.course import SAME_EXAMPLE
from core.lesson_checks.wording import key_words, overlap
from core.scene.state import describe_scene
from eval.tutor_exam.case import Case, Rule, fault
from eval.tutor_exam.numbers import Figure, Known, figures, sums_in
from eval.tutor_exam.patterns import (
    MOVED,
    NOW_AT,
    PICTURE_WORDS,
    POINTS_AT_THE_PICTURE,
    QUOTES_THE_PROFESSOR,
    TO_A_FIGURE,
)
from eval.tutor_exam.questions import ASKS_AGAIN
from eval.tutor_exam.replies import Fault
from eval.tutor_exam.rules_words import WORD_RULES

FIRST_WORDS_S = {"quick": 3.0, "deep": ESCALATED_P90_TTFT_MAX_MS / 1000}
FINISHED_S = {"quick": ROUTINE_P90_LATENCY_MAX_MS / 1000, "deep": ESCALATED_P90_LATENCY_MAX_MS / 1000}
MOST_USD = {"quick": 0.01, "deep": 0.30}  # well above what the spec says such a reply costs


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


def _known_to(case: Case) -> Known:
    call, step = case.reply.call, case.step
    picture = [describe_scene(step.scene, settings) for settings in (case.reply.before, case.reply.after)]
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
    if reply.next_questions and (lost or upset):
        who = "upset" if upset else "lost"
        yield from fault("pushes on", "manners", f"They're {who}, and it suggests more questions to ask.")
    if upset and (reply.moves or reply.brought):
        yield from fault("pushes on", "manners", "They're upset, and it goes on with the pictures.")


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
    numbers_that_match,
    moved_what_it_said,
    quotes_with_a_source,
    says_the_same_again,
    pushes_on,
    slow_or_costly,
)
