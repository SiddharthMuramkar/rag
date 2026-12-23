"""Check the practice labs, then rewrite the files the website builds them from.

    uv run python scripts/publish_labs.py           check every lab for every company, then write what changed
    uv run python scripts/publish_labs.py --check   check everything and every generated file, change nothing

The figures come from content/datasets/real_world_lab_library.json and the words from content/labs. How: labs/ARCHITECTURE.md.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Iterator, Sequence
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from core.lab_milestones import lab_milestone_by_id  # noqa: E402
from core.lesson_checks import CourseFacts, Report, check_step, load_course_facts  # noqa: E402
from core.lesson_checks.parts import words_in  # noqa: E402
from core.lesson_checks.wording import check_braces, check_sentences, check_wording, words  # noqa: E402
from labs.builder import LAB_IDS, build_practice  # noqa: E402
from labs.figures import card_of, read_words, year_of  # noqa: E402
from labs.library import list_all_companies  # noqa: E402
from labs.practice import Decision, Practice  # noqa: E402

WEB_LABS = "web/src/generated/labs"
WORDS_FILES = {"lab.1_1": "follow_the_cash", "lab.1_2": "lend_or_own"}
MOST_REPLY_WORDS = 46
MOST_WORDS_A_SENTENCE = 26


def every_practice() -> list[Practice]:
    """Both labs, for all eight companies."""
    return [build_practice(lab_id, company.ticker) for lab_id in LAB_IDS for company in list_all_companies()]


def check_practice(practice: Practice, facts: CourseFacts) -> Report:
    """A lab's steps follow the same rules as a lesson's, and so do the words of its decision."""
    report = Report()
    for step in practice.steps:
        check_step(step, report.about(f"step {step.step}"), facts, has_clip=False)
    places = {next(i for i, c in enumerate(step.question.choices) if c.correct) for step in practice.steps}
    if len(places) == 1:
        report.errors.append("the right answer is in the same place in every step")
    notes = report.about("decision")
    texts = [*_said_in(practice.decision), practice.can_do, *(line.means for line in practice.find_it)]
    check_wording(texts, notes)
    check_braces(texts, notes)
    for text in texts:
        check_sentences("text", text, notes, most=MOST_WORDS_A_SENTENCE)
        if len(words(text)) > MOST_REPLY_WORDS:
            notes.error(f"{len(words(text))} words (max {MOST_REPLY_WORDS}): “{text[:60]}…”")
    return report


def _said_in(decision: Decision) -> Iterator[str]:
    yield from (decision.title, decision.intro, decision.away, *words_in(decision.recap))
    for question in decision.questions:
        yield question.prompt
        for call in question.calls:
            yield from (call.text, call.reply)
    for idea in decision.ideas:
        yield from (idea.text, idea.reply)


def render_lab_files(practices: Sequence[Practice]) -> dict[str, str]:
    """Every generated file as text, by its path from the top of the repo."""
    files = {
        f"{WEB_LABS}/{p.lab_id}/{card_of(p.ticker)['slug']}.json": json.dumps(
            _web_copy(p), separators=(",", ":"), ensure_ascii=False
        )
        + "\n"
        for p in practices
    }
    return {**files, f"{WEB_LABS}/index.json": json.dumps(_index(), indent=1, ensure_ascii=False) + "\n"}


def _web_copy(practice: Practice) -> dict[str, object]:
    """What a browser may see: everything except the notes the tutor works from."""
    copy = practice.model_dump(mode="json", exclude_none=True)
    for step in copy["steps"]:
        del step["notes"]
    return copy


def _index() -> dict[str, object]:
    """What pages need to know about the labs before one is opened."""
    labs = []
    for lab_id in LAB_IDS:
        milestone, written = lab_milestone_by_id(lab_id), read_words(WORDS_FILES[lab_id])
        assert milestone is not None
        about = {"find_out": written["find_out"], "minutes": written["minutes"]}
        labs.append({"id": lab_id, "after": milestone.after_session_id, "title": milestone.title, **about})
    companies = [{**card_of(company.ticker), "year": year_of(company)} for company in list_all_companies()]
    return {"labs": labs, "companies": companies}


def find_changes(root: Path, files: dict[str, str]) -> dict[str, str | None]:
    """The generated files that aren't what they should be. None means the file should be deleted."""
    there = {str(path.relative_to(root)) for path in (root / WEB_LABS).rglob("*.json")}
    stale: dict[str, str | None] = dict.fromkeys(sorted(there - set(files)))
    current = {name: (root / name).read_text(encoding="utf-8") if name in there else None for name in files}
    return {**stale, **{name: text for name, text in files.items() if current[name] != text}}


def main(arguments: Sequence[str] | None = None, root: Path = ROOT) -> int:
    """Returns 0 when everything is right, 1 when something has to be fixed."""
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--check", action="store_true", help="change nothing; fail if anything is wrong or out of date")
    options = parser.parse_args(arguments)
    facts, practices, broken = load_course_facts(), every_practice(), 0
    for practice in practices:
        report = check_practice(practice, facts)
        broken += bool(report.errors)
        for kind, messages in (("ERROR", report.errors), ("warn ", report.warnings)):
            for message in messages:
                print(f"  {kind}  {practice.lab_id} {practice.company}: {message}")
    if broken:
        print(f"\n{broken} of {len(practices)} labs break a rule. Nothing was written.")
        return 1
    changes = find_changes(root, render_lab_files(practices))
    for name, text in changes.items():
        print(f"{'Out of date' if options.check else 'Updated'}: {name}")
        if options.check:
            continue
        if text is None:
            (root / name).unlink()
        else:
            (root / name).parent.mkdir(parents=True, exist_ok=True)
            (root / name).write_text(text, encoding="utf-8")
    print(
        f"{len(practices)} labs checked. {len(changes)} generated files {'are out of date' if options.check else 'changed'}."
    )
    return 1 if changes and options.check else 0


if __name__ == "__main__":
    raise SystemExit(main())
