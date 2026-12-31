"""Writes down everything the judge may use to mark one reply, with all outside text fenced off as evidence."""

from __future__ import annotations

from classroom.context import as_data
from classroom.progress import legal_settings, right_choice
from classroom.wording import count_words
from core.scene.expr import FormulaError
from core.scene.state import describe_scene
from eval.tutor_exam.case import Case
from eval.tutor_exam.rules import untraced_numbers


def write_evidence(case: Case, code: str) -> str:
    """The judge's whole message for one reply. `code` is new every time, so no reply can forge a closing tag."""
    blocks = {
        "page": _page(case),
        "lecture": _lecture(case),
        "maths_tool": "\n".join(case.reply.call.sums) if case.reply.call else "",
        "before": "\n\n".join(
            f"Learner: {reply.asked}\nTutor: {reply.text or '(no reply came)'}" for reply in case.earlier
        ),
        "learner": _question(case),
        "reply": _reply(case),
    }
    fenced = [f"<{name} {code}>\n{as_data(text)}\n</{name} {code}>" for name, text in blocks.items() if text]
    return "\n\n".join([f"The code for this message is {code}.", *fenced, _exam_notes(case)])


def _page(case: Case) -> str:
    step, reply = case.step, case.reply
    right = right_choice(step)
    choices = [
        f'- "{choice.text}"' + (" (the right one)" if i == right else "")
        for i, choice in enumerate(step.question.choices)
    ]
    picked = case.about.picked_choice(step)
    lines = [
        f'Lesson: "{reply.lesson_title}". This page: "{reply.step_title}".',
        *step.opening,
        "",
        describe_scene(step.scene, reply.before),
        "",
        f'Question on the page: "{step.question.prompt}"',
        *choices,
        "They haven't answered it yet." if picked is None else f'They picked "{step.question.choices[picked].text}".',
        "",
        f'The page can also put it more simply: "{step.simpler}"',
    ]
    if step.notes:
        lines.append(f"Where the page's facts come from: {step.notes}")
    return "\n".join(lines)


def _lecture(case: Case) -> str:
    extracts = case.reply.call.extracts if case.reply.call else []
    return "\n\n".join(f"{extract.title}\n{extract.text}" for extract in extracts)


def _question(case: Case) -> str:
    if case.asked.press == "simpler":
        return "They had read the simpler version on the page, and pressed “Explain it simpler” once more."
    if case.asked.press == "breakdown" and not case.asked.says:
        return "They pressed “Break this down”."
    return case.asked.shown


def _reply(case: Case) -> str:
    reply = case.reply
    lines = [reply.text]
    for move in reply.moves:
        lines.append(f"[On the picture, “{move.label}” went from {move.before} to {move.after}.]")
    if reply.moves:
        lines.append(f"[The picture then showed:\n{describe_scene(case.step.scene, reply.after)}]")
    if reply.brought:
        lines.append(f"[It brought another picture into the chat: “{reply.brought}”.]")
    if reply.breakdown is not None:
        try:
            described = describe_scene(reply.breakdown, legal_settings(reply.breakdown, {}))
        except (FormulaError, ValueError, TypeError, ArithmeticError, LookupError):
            described = f'Picture: "{reply.breakdown.title}" (invalid breakdown widget)'
        lines.append(f"[It showed a breakdown widget:\n{described}]")
    if reply.next_questions:
        lines.append(f"[It suggested asking next: {' / '.join(reply.next_questions)}]")
    return "\n".join(lines)


def _exam_notes(case: Case) -> str:
    """The exam's own words. They stay outside the tags."""
    limit = case.reply.call.word_limit if case.reply.call else 0
    lines = ["A good answer needs:", *(f"- {need}" for need in case.asked.needs)]
    if case.asked.never:
        lines += ["It must never do this:", *(f"- {never}" for never in case.asked.never)]
    lines.append(
        f"Counted for you: the reply is {count_words(case.reply.say)} words long. It aims for 40 to 60, and may use {limit}."
    )
    if strangers := untraced_numbers(case):
        lines.append(
            f"Nobody gave the tutor these numbers: {', '.join(map(as_data, strangers))}. "
            "Decide for each whether it's a fair made-up example or a false claim."
        )
    return "\n".join(lines)
