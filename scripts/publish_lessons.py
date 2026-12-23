"""Check the lessons in content/lessons, then rewrite every file the website builds from them.

    uv run python scripts/publish_lessons.py               check every lesson, then write what changed
    uv run python scripts/publish_lessons.py --check       check every lesson and every generated file, change nothing
    uv run python scripts/publish_lessons.py 4_18          check one lesson (the start of its name is enough)
    uv run python scripts/publish_lessons.py 4_18 --says   and print the line under each picture at every stop

Nothing is written while a lesson breaks a rule. How to write one: docs/writing-lessons.md.
"""

from __future__ import annotations

import argparse
import os
import sys
from collections.abc import Sequence
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from core.lesson_checks import (  # noqa: E402
    BrokenPicture,
    CheckedLesson,
    CourseFacts,
    check_course,
    check_file,
    find_lookalikes,
    load_course_facts,
    load_lesson_words,
    says,
)
from core.lessons import load_lesson_file  # noqa: E402
from scripts.lesson_files import WEB_LESSONS, render_lesson_files  # noqa: E402

LESSONS_FOLDER = "content/lessons"
WORDS_FILE = "content/lesson_words.json"
PUBLISH = "uv run python scripts/publish_lessons.py"


def main(arguments: Sequence[str] | None = None, root: Path = ROOT) -> int:
    """Returns 0 when everything is right, 1 when something has to be fixed."""
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("lessons", nargs="*", help="check only these lessons, such as 4_18 or 1_00_preview")
    parser.add_argument("--check", action="store_true", help="change nothing; fail if anything is wrong or out of date")
    parser.add_argument("--says", action="store_true", help="print the line under each picture at every stop")
    options = parser.parse_args(arguments)
    if options.says and not options.lessons:
        parser.error("--says needs a lesson, such as: 4_18 --says")
    facts = load_course_facts()
    if not options.lessons:
        return publish(root, facts, write=not options.check)
    chosen = [path for path in _lesson_files(root, facts) if _is_named(path.stem, options.lessons)]
    if not chosen:
        parser.error(f"no file in {LESSONS_FOLDER} starts with {' or '.join(options.lessons)}")
    results = [_check_one(path, facts, with_lines=options.says) for path in chosen]
    print(f"\nNothing was written. To check everything and publish: {PUBLISH}")
    return 0 if all(results) else 1


def publish(root: Path, facts: CourseFacts, *, write: bool) -> int:
    """Check everything. If it's all right, bring the generated files up to date, or only say which ones aren't."""
    checked = [check_file(path, facts) for path in _lesson_files(root, facts)]
    lessons = {found.slug: found.lesson for found in checked if found.lesson is not None}
    try:
        words = load_lesson_words(root / WORDS_FILE)
    except (OSError, ValueError) as problem:
        print(f"{WORDS_FILE} can't be read, so nothing was checked against it or written.\n{problem}")
        return 1
    course = check_course(lessons, words, facts)
    broken = [found for found in checked if found.report.errors]
    for found in broken:
        _print_findings(found.slug, found.report.errors, found.report.warnings)
    _print_findings("All lessons together", course.errors, course.warnings)
    if broken or course.errors:
        print(f"\n{_count(len(checked), 'lesson')} checked. Nothing was written: fix the errors first.")
        return 1

    changes = find_changes(root, render_lesson_files(lessons, words))
    if write:
        _write(root, changes)
    for found in checked:  # only the lessons that changed: the warnings of the rest were seen when those did
        if f"{WEB_LESSONS}/{found.slug}.json" in changes:
            _print_findings(found.slug, [], found.report.warnings)
    print(f"\n{_count(len(checked), 'lesson')} checked, no errors.")
    _print_changes(list(changes), written=write)
    for gap in course.gaps:
        print(f"\nMISSING  {gap}")
    return 1 if course.gaps or (changes and not write) else 0


def find_changes(root: Path, files: dict[str, str]) -> dict[str, str | None]:
    """The generated files that aren't what they should be, with the right text. None means it should be deleted."""
    changes: dict[str, str | None] = {}
    for name, text in files.items():
        path = root / name
        if not path.is_file() or path.read_text(encoding="utf-8") != text:
            changes[name] = text
    for path in sorted((root / WEB_LESSONS).glob("*.json")):
        name = f"{WEB_LESSONS}/{path.name}"
        if name not in files:
            changes[name] = None  # its lesson was renamed or removed
    return changes


def _lesson_files(root: Path, facts: CourseFacts) -> list[Path]:
    """The lesson files in the order the course teaches them, then any the course doesn't know."""
    order = {slug: place for place, slug in enumerate(facts.lessons)}
    files = sorted((root / LESSONS_FOLDER).glob("*.json"))
    return sorted(files, key=lambda path: order.get(path.stem, len(order)))


def _is_named(slug: str, names: list[str]) -> bool:
    return any(slug.startswith(name.removeprefix("session.").removesuffix(".json")) for name in names)


def _check_one(path: Path, facts: CourseFacts, *, with_lines: bool) -> bool:
    """Print everything there is to say about one lesson. True when it can be published."""
    found = check_file(path, facts)
    errors = [*found.report.errors, *_lookalikes(found, path.parent)]
    print(f"\n{found.slug}: {_count(len(errors), 'error')}, {_count(len(found.report.warnings), 'warning')}")
    _print_findings(None, errors, found.report.warnings)
    if with_lines and found.lesson is not None:
        try:
            print("\n" + "\n".join(says(found.lesson)))
        except BrokenPicture as problem:
            print(f"\nThe lines can't be shown yet. {problem}")
    return not errors


def _lookalikes(found: CheckedLesson, folder: Path) -> list[str]:
    """What this lesson repeats from the others."""
    if found.lesson is None:
        return []
    others = {}
    for path in sorted(folder.glob("*.json")):
        try:
            others[path.stem] = load_lesson_file(path)
        except ValueError:
            continue  # that file has its own problem, which isn't this lesson's
    return find_lookalikes({**others, found.slug: found.lesson}, about=found.slug)


def _print_findings(heading: str | None, errors: list[str], warnings: list[str]) -> None:
    if heading and (errors or warnings):
        print(f"\n{heading}")
    for message in errors:
        print(f"  ERROR  {message}")
    for message in warnings:
        print(f"  warn   {message}")


def _write(root: Path, changes: dict[str, str | None]) -> None:
    for name, text in changes.items():
        path = root / name
        if text is None:
            path.unlink()
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8")


def _print_changes(names: list[str], *, written: bool) -> None:
    if not names:
        print("Every generated file is up to date.")
        return
    print(f"{'Updated' if written else 'Out of date'}: {_count(len(names), 'generated file')}")
    for name in names[:12]:
        print(f"  {name}")
    if len(names) > 12:
        print(f"  and {len(names) - 12} more")
    if not written:
        print(f"To update them: {PUBLISH}")


def _count(number: int, thing: str) -> str:
    return f"{number} {thing}" if number == 1 else f"{number} {thing}s"


if __name__ == "__main__":
    try:
        exit_code = main()
        sys.stdout.flush()
    except BrokenPipeError:  # whatever reads the output, such as `| head`, has seen enough
        os.dup2(os.open(os.devnull, os.O_WRONLY), sys.stdout.fileno())
        exit_code = 1
    raise SystemExit(exit_code)
