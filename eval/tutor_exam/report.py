"""Turns a result into one page to open in a browser: passed or not, the ten worst replies, then everything else."""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from html import escape
from itertools import groupby
from pathlib import Path

from eval.tutor_exam.compare import Change, Moved
from eval.tutor_exam.journal import JOURNAL_FILE
from eval.tutor_exam.money import dollars
from eval.tutor_exam.questions import Conversation
from eval.tutor_exam.replies import QUESTIONS, Graded
from eval.tutor_exam.summary import HEADLINES, compared, day, moment, reasons, title_of
from eval.tutor_exam.verdict import RESULT_FILE, BarLine, Result, down

REPORT_FILE = "report.html"
WORST = 10
_STYLE = Path(__file__).resolve().parent / "page.css"
_MARKS = {"true": "True", "plain": "Plain", "answered": "Answered", "short": "Short", "again": "Ask again"}


def write_page(
    result: Result,
    change: Change | None,
    earlier: Sequence[Result],
    conversations: Sequence[Conversation],
    courses: Mapping[int, str],
) -> str:
    """The whole page. Everything a model or a learner wrote is shown as text, never as part of the page."""
    asked = {one.id: one for one in conversations}
    worst = [one for one in result.graded[:WORST] if not _is_flawless(one)]
    rest = result.graded[len(worst) :]
    body = [
        _top(result, change),
        _bar(result.bar),
        f"<h2>{_worst_title(len(worst))}</h2>",
        *(_article(one, asked[one.reply.conversation], result, place) for place, one in enumerate(worst, 1)),
        _rules_broken(result),
        _everything_else(rest, asked, result, courses),
        _what_moved(change),
        _earlier(earlier),
        _about(result),
    ]
    head = (
        '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
        f"<title>{escape(HEADLINES[result.verdict])}: tutor exam, {day(result.finished_at)}</title>"
        f"<style>{_STYLE.read_text(encoding='utf-8')}</style>"
    )
    return f'<!doctype html>\n<html lang="en">\n<head>{head}</head>\n<body><main>\n{_lines(body)}\n</main></body>\n</html>\n'


def _is_flawless(one: Graded) -> bool:
    return not one.faults and one.marks is not None and one.marks.average == 5


def _worst_title(count: int) -> str:
    if count == 0:
        return "No reply lost a mark"
    return "The worst reply" if count == 1 else f"The {count} worst replies"


def _lines(parts: Iterable[str]) -> str:
    return "\n".join(part for part in parts if part)


def _top(result: Result, change: Change | None) -> str:
    practice = (
        '<p class="practice">This is a rehearsal. The replies were written by hand, and nothing was spent. '
        "It says nothing about the real tutor.</p>"
    )
    lead = [f"<p>{escape(line)}</p>" for line in reasons(result)]
    if change:
        short, why = compared(change, result.finished_at)
        lead.append(f"<p><strong>{escape(short)}</strong> {escape(why)}</p>")
    return _lines(
        [
            practice if result.start.rehearsal else "",
            f'<p class="when">Tutor exam, {day(result.finished_at)}</p>',
            f"<h1>{escape(HEADLINES[result.verdict])}</h1>",
            f'<div class="lead">{"".join(lead)}</div>' if lead else "",
        ]
    )


def _bar(bar: Sequence[BarLine]) -> str:
    rows = [
        f'<tr><th scope="row">{escape(line.name)}{f"<small>{escape(line.note)}</small>" if line.note else ""}</th>'
        f'<td class="{"yes" if line.ok else "no"}">{"✓" if line.ok else "✗"} {escape(line.got)}</td>'
        f"<td>{escape(line.wanted)}</td></tr>"
        for line in bar
    ]
    head = (
        '<thead><tr><th scope="col">Replies</th><th scope="col">This exam</th><th scope="col">The bar</th></tr></thead>'
    )
    return f"<table>{head}<tbody>{''.join(rows)}</tbody></table>"


def _article(one: Graded, about: Conversation, result: Result, place: int = 0) -> str:
    reply = one.reply
    number = f"{place}. " if place else ""
    return _lines(
        [
            "<article>",
            f"<h3>{number}{escape(title_of(one))}</h3>" if place else "",
            f'<p class="small where">{escape(reply.lesson_title)}: “{escape(reply.step_title)}”</p>',
            _said_before(one, result),
            f'<p class="mine">{escape(reply.asked)}</p>',
            f'<div class="tutor">{_said(one)}</div>',
            _on_the_page(one),
            _why(one),
            _marks(one),
            f'<p class="small">A good answer needs: {escape(" ".join(about.turns[reply.turn - 1].needs))}</p>',
            f'<p class="small">{escape(_facts(one))}</p>',
            "</article>",
        ]
    )


def _said(one: Graded) -> str:
    if one.reply.trouble:
        return "<p>No reply came.</p>"
    return "".join(f"<p>{_bold(escape(text))}</p>" for text in one.reply.say)


def _bold(text: str) -> str:
    return re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", text)


def _said_before(one: Graded, result: Result) -> str:
    keys = [f"{one.reply.conversation}.{number}" for number in range(1, one.reply.turn)]
    parts = [
        f'<p class="mine">{escape(old.reply.asked)}</p><div class="tutor">{_said(old)}</div>'
        for key in keys
        if (old := result.by_key.get(key))
    ]
    return f'<div class="earlier">{"".join(parts)}</div>' if parts else ""


def _on_the_page(one: Graded) -> str:
    """What the learner saw besides the words."""
    reply = one.reply
    lines = [f"On the picture, “{move.label}” went from {move.before} to {move.after}." for move in reply.moves]
    if reply.brought:
        lines.append(f"It brought in the picture “{reply.brought}”.")
    if reply.sources:
        lines.append(f"From the lecture: {', '.join(dict.fromkeys(reply.sources))}.")
    if reply.next_questions:
        lines.append(f"It suggested asking: {' '.join(reply.next_questions)}")
    return f'<p class="small">{escape(" ".join(lines))}</p>' if lines else ""


def _why(one: Graded) -> str:
    """The reasons: what the rules found, then every mark the judge took points off."""
    lines = [(_sentence(fault.rule), fault.says) for fault in one.faults]
    if one.marks:
        for name, mark in one.marks.scores.items():
            if name == "true" and one.marks.says_false:
                lines.append((QUESTIONS[name], f"No: “{one.marks.false_words.rstrip('.')}”. {mark.why}"))
            elif mark.score < 5:
                lines.append((QUESTIONS[name], mark.why))
        lines += [("What's missing.", one.marks.missing)] if one.marks.missing else []
        lines += [("Looked at twice.", one.marks.second_look)] if one.marks.second_look else []
    elif not one.reply.trouble:
        lines.append(("Not scored.", one.unscored))
    items = "".join(f"<li><b>{escape(name)}</b> {escape(says)}</li>" for name, says in lines)
    calm = " calm" if _is_flawless(one) else ""
    return f'<ul class="why{calm}">{items}</ul>' if items else ""


def _sentence(rule: str) -> str:
    return f"{rule[:1].upper()}{rule[1:]}."


def _marks(one: Graded) -> str:
    if one.marks is None:
        return ""
    items = "".join(
        f"<span{' class=no' if mark.score < 4 else ''}>{_MARKS[name]} <b>{mark.score}</b></span>"
        for name, mark in one.marks.scores.items()
    )
    return f'<p class="marks">{items}</p>'


def _facts(one: Graded) -> str:
    reply = one.reply
    who = "The slower tutor" if reply.speed == "deep" else "The quick tutor"
    parts = [f"{who}{', a backup model' if reply.call and reply.call.backup_used else ''}"]
    if reply.first_words_s is not None and reply.finished_s is not None:
        parts.append(f"first words after {reply.first_words_s:.1f} s, finished after {reply.finished_s:.1f} s")
    return f"{', '.join(parts)}. Cost: {dollars(one.usd)}."


def _rules_broken(result: Result) -> str:
    """Which rules it breaks most, because that's what to fix first."""
    count = Counter(rule for one in result.graded for rule in {fault.rule for fault in one.faults})
    if not count:
        return ""
    rows = "".join(
        f'<tr><th scope="row">{escape(_sentence(rule).rstrip("."))}</th><td>{number}</td></tr>'
        for rule, number in count.most_common()
    )
    head = '<thead><tr><th scope="col">Rule</th><th scope="col">Replies</th></tr></thead>'
    return f"<h2>Rules it broke</h2><table>{head}<tbody>{rows}</tbody></table>"


def _everything_else(
    rest: Sequence[Graded], asked: Mapping[str, Conversation], result: Result, courses: Mapping[int, str]
) -> str:
    if not rest:
        return ""
    order = {name: place for place, name in enumerate(asked)}
    by_course = sorted(rest, key=lambda one: (order[one.reply.conversation], one.reply.turn))
    invite = "Each with its average mark. Open a few, and see if you agree with the judge."
    parts = ["<h2>Everything else</h2>", f'<p class="small">{invite}</p>']
    for number, group in groupby(by_course, key=lambda one: asked[one.reply.conversation].course):
        parts.append(f'<h3 class="course">{escape(courses[number])}</h3>')
        for one in group:
            mark = f"{one.marks.average:.1f}" if one.marks else "no marks"
            broke = " ".join(dict.fromkeys(_sentence(fault.rule) for fault in one.faults))
            asks = f"<span>{escape(one.reply.asked)}{f'<small>{escape(broke)}</small>' if broke else ''}</span>"
            row = f"<summary>{asks}<span>{mark}</span></summary>"
            parts.append(f"<details>{row}{_article(one, asked[one.reply.conversation], result)}</details>")
    return _lines(parts)


def _what_moved(change: Change | None) -> str:
    if change is None:
        return ""
    changed = ", ".join(change.changed) if change.changed else "nothing"

    def rows(title: str, moved: Sequence[Moved]) -> str:
        items = "".join(
            f"<li>“{escape(one.asked)}” <strong>{one.before:.1f} then, {one.now:.1f} now</strong></li>" for one in moved
        )
        return f'<h3 class="course">{title}</h3><ul class="plain">{items}</ul>' if moved else ""

    says = (
        f"That was on {moment(change.since)}. What changed in between: {changed}. "
        f"Compared on the {change.replies} replies that both exams have marks for."
    )
    return _lines(
        [
            "<h2>Since the last exam</h2>",
            f'<p class="small">{escape(says)}</p>',
            rows("Got worse", change.worse),
            rows("Got better", change.better),
        ]
    )


def _earlier(earlier: Sequence[Result]) -> str:
    if not earlier:
        return ""
    rows = "".join(
        f'<tr><th scope="row">{moment(one.finished_at)}<small>{escape(HEADLINES[one.verdict])}</small></th>'
        f"<td>{down(one.average) if one.average is not None else 'none'}</td><td>{one.untrue}</td></tr>"
        for one in reversed(earlier)
    )
    head = '<thead><tr><th scope="col">When</th><th scope="col">Average</th><th scope="col">False</th></tr></thead>'
    return f"<h2>Earlier exams</h2><table>{head}<tbody>{rows}</tbody></table>"


def _about(result: Result) -> str:
    start = result.start
    names = {job: model.rsplit("/", 1)[-1] for job, model in start.models.items()}
    minutes = round((result.finished_at - start.at).total_seconds() / 60)
    took = "less than a minute" if minutes < 1 else "1 minute" if minutes == 1 else f"{minutes} minutes"
    spent = "It cost nothing." if start.rehearsal else f"It cost {dollars(result.spent)}."
    lines = [
        f"{len(start.conversations)} conversations with {result.expected} replies, in {took}. {spent}",
        f"The tutor was {names.get('quick', '')}, and {names.get('deep', '')} for the hard questions. "
        f"The judge was {names.get('judge', '')}, from another family.",
        f"The raw data is next to this page. {RESULT_FILE} has every reply with its marks. {JOURNAL_FILE} also has "
        "everything the tutor was shown.",
    ]
    return f'<h2>How this was done</h2><div class="about small">{"".join(f"<p>{escape(line)}</p>" for line in lines)}</div>'
