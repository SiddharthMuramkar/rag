"""Keeps a reply honest about the picture: it may say "I've set it to 30" only when it is set, and set to 30."""

from __future__ import annotations

import re

from classroom.models import PictureMove
from classroom.settings import repair_moves, slider_value
from classroom.wording import is_finished, sentence_spans, settled_text
from core.domain.scene_cards import Scene
from core.domain.scene_controls import SliderControl
from core.scene.text import format_value

_CLAIM = re.compile(
    r"(?<!\b[Ii]f )(?<!\b[Ss]ay )(?<!\b[Ww]hen )(?<!\b[Ss]uppose )"
    r"\b(?:I(?:['’]ve| have|['’]ll| will)?|[Ll]et me)(?: just| now| already| also)? "
    r"(?:set|moved?|put|slid|slide|turn(?:ed)?|switch(?:ed)?|change(?:d)?|drag(?:ged)?|push(?:ed)?|raised?|lowered?"
    r"|flip(?:ped)?|dropp?(?:ed)?|picked|chosen|swapped|tilt(?:ed)?|stopped)\b"
)
_PICTURE_WORDS = re.compile(
    r"\b(?:pictures?|sliders?|switch|controls?|bars?|lines?|dots?|towers?|stacks?|charts?)\b", re.I
)
_TO_A_SETTING = re.compile(
    r"^[^.?!,;:]*?\b(?:to|at) (?:about |around |nearly |only |the )?\$?\d|^ (?:it|them|that|this) (?:on|off|up|down|back|all|to|at)\b"
    r"|^ (?:on|off) "
)
_AMOUNT = re.compile(
    r"[-−+]?\$?\d[\d,]*(?:\.\d+)?(?:%|\s?(?:percent|years?|months?|k|m|bn|b|thousand|million|billion|trillion)\b)?",
    re.I,
)
_MAYBE_CLAIM = re.compile(r"\bI(?:['’]\w*)?(?:\s|$)")
_AS_FAR = " That's as far as it goes here."


def fits_unit(amount: str, control: SliderControl) -> bool:
    """Whether an amount could be this slider's: "$20" is no number of years, and "20 years" is no price."""
    text, fmt = amount.lower(), control.fmt
    if "$" in text:
        return "$" in fmt
    if "%" in text or "percent" in text:
        return "%" in fmt
    return "yr" in fmt or "year" in control.label.lower() if re.search(r"years?|months?", text) else True


class _Honest:
    """What really moved, and the wrong numbers a reply may have attached to it."""

    def __init__(self, moves: list[PictureMove] | None, scene: Scene) -> None:
        self.known = moves is not None
        self._controls = {control.id: control for control in scene.controls}
        self.made = repair_moves(moves or [], scene)
        self._labels = [w for c in scene.controls for w in re.findall(r"[a-z]{4,}", c.label.lower())]
        self._wrong: list[tuple[SliderControl, float]] = []

    def is_claim(self, sentence: str) -> bool:
        """Only what is clearly about the picture counts. "I put it this way" and "I'd set $30 aside" are left alone."""
        if (claim := _CLAIM.search(sentence)) is None:
            return False
        rest = sentence[claim.end() :]
        names_it = _PICTURE_WORDS.search(sentence) or any(label in rest.lower() for label in self._labels)
        return bool(names_it or _TO_A_SETTING.search(rest))

    def might_be_taken_back(self, sentence: str) -> bool:
        """Whether an unfinished sentence could still turn into a false claim, or into a result of one."""
        return bool(self._wrong or _MAYBE_CLAIM.search(sentence))

    def corrected(self, sentence: str) -> str:
        """A claim with the numbers and names that are really set now."""
        head, tail = "", sentence
        if (claim := _CLAIM.search(sentence)) is not None:
            head, tail = sentence[: claim.end()], sentence[claim.end() :]
        stopped = False
        for move in self.made:
            control = self._controls[move.control]
            if control.type == "slider":
                tail, past_the_end = self._right_number(tail, control, float(move.value))
                stopped = stopped or past_the_end
            elif control.type == "switch":
                tail = re.sub(r"\b(?:on|off)\b", move.value, tail, count=1)
            else:
                labels = {option.value: option.label for option in control.options}
                others = [label for value, label in labels.items() if value != move.value and label in tail]
                if others and labels[move.value] not in tail:
                    tail = tail.replace(others[0], labels[move.value], 1)
        return head + tail + (_AS_FAR if stopped and is_finished(sentence) else "")

    def _right_number(self, text: str, control: SliderControl, now: float) -> tuple[str, bool]:
        for amount in _AMOUNT.finditer(text):
            said = slider_value(amount.group(), control) if fits_unit(amount.group(), control) else None
            if said is None:
                continue
            if format_value(said, control.fmt) == format_value(now, control.fmt):
                return text, False
            self._wrong.append((control, said))
            corrected = text[: amount.start()] + format_value(now, control.fmt) + text[amount.end() :]
            return corrected, not control.min <= said <= control.max
        return text, False

    def rests_on_a_wrong_number(self, sentence: str) -> bool:
        """Whether a sentence tells what happens at a setting the picture never reached."""
        return any(
            fits_unit(amount.group(), control) and slider_value(amount.group(), control) == said
            for control, said in self._wrong
            for amount in _AMOUNT.finditer(sentence)
        )


def keep_honest(say: list[str], moves: list[PictureMove] | None, scene: Scene, *, whole: bool = True) -> list[str]:
    """Correct or leave out what a reply says it did to the picture.

    `moves` is None while a reply is being written and its moves are not known yet. With `whole=False`, a sentence
    that might have to be taken back is held until it can be judged, so text never disappears in front of a learner.
    """
    facts = _Honest(moves, scene)
    out: list[str] = []
    for i, written in enumerate(say):
        half_written = not whole and i == len(say) - 1
        text = settled_text(written) if half_written else written  # "3" may still become "30"
        kept, end = "", 0
        for start, stop in sentence_spans(text):
            sentence = text[start:stop]
            is_open = half_written and not text[stop:].strip() and not is_finished(sentence)
            is_claim = facts.is_claim(sentence)
            if (is_open and facts.might_be_taken_back(sentence) and not (is_claim and facts.made)) or (
                is_claim and not facts.known
            ):
                return [*out, kept + " "] if kept else out
            gap, end = text[end:start], stop
            if is_claim and facts.made:
                kept += gap + facts.corrected(sentence)
            elif not is_claim and not facts.rests_on_a_wrong_number(sentence):
                kept += gap + sentence
        out.append(kept + text[end:])
    return out
