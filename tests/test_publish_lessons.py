"""The command that checks the lessons and writes the website's copies, run on a small project of its own."""

from __future__ import annotations

import json
from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest

from core.lesson_checks import CourseFacts, load_course_facts
from scripts.publish_lessons import main, publish
from tests._lesson_helpers import NAME, a_lesson, with_change


@pytest.fixture
def folder(tmp_path: Path) -> Path:
    """A project with one lesson and one word."""
    (tmp_path / "content" / "lessons").mkdir(parents=True)
    save(tmp_path, a_lesson())
    words = {"depreciation": {"also": [], "say": "The slice of a big purchase that counts as a cost each year."}}
    (tmp_path / "content" / "lesson_words.json").write_text(json.dumps(words), encoding="utf-8")
    return tmp_path


@pytest.fixture(scope="module")
def tiny_course() -> CourseFacts:
    """A course that has only that lesson."""
    return replace(load_course_facts(), lessons=(NAME,))


def save(folder: Path, lesson: dict[str, Any]) -> None:
    (folder / "content" / "lessons" / f"{NAME}.json").write_text(json.dumps(lesson), encoding="utf-8")


def generated(folder: Path) -> dict[str, str]:
    """Every file under web/, by its name."""
    return {path.name: path.read_text(encoding="utf-8") for path in (folder / "web").rglob("*") if path.is_file()}


def test_publishing_leaves_out_the_notes_and_the_test(folder: Path, tiny_course: CourseFacts) -> None:
    assert publish(folder, tiny_course, write=True) == 0
    files = generated(folder)
    copy = json.loads(files[f"{NAME}.json"])
    assert copy["test"] == []
    assert all("notes" not in step for step in copy["steps"])
    assert f'"{NAME}"' in files["index.ts"]
    assert json.loads(files["lesson-outline.json"])[NAME][1][0] == "When is a ladder used up?"
    assert json.loads(files["lesson-words.json"])[0]["step"] == 1
    assert len(json.loads(files["scene-values.json"])[NAME]) == 3


def test_checking_notices_an_edit_and_changes_nothing(folder: Path, tiny_course: CourseFacts) -> None:
    publish(folder, tiny_course, write=True)
    before = generated(folder)
    assert publish(folder, tiny_course, write=False) == 0
    save(folder, with_change("steps.0.goal", "You can share a cost."))
    assert publish(folder, tiny_course, write=False) == 1
    assert generated(folder) == before
    assert publish(folder, tiny_course, write=True) == 0
    assert publish(folder, tiny_course, write=False) == 0


def test_a_broken_lesson_stops_everything(folder: Path, tiny_course: CourseFacts) -> None:
    save(folder, with_change("steps.0.goal", "You can simply share a cost."))
    assert publish(folder, tiny_course, write=True) == 1
    assert not (folder / "web").exists()


def test_a_lesson_that_is_gone_leaves_the_website_too(folder: Path, tiny_course: CourseFacts) -> None:
    publish(folder, tiny_course, write=True)
    left_over = folder / "web" / "src" / "generated" / "lessons" / "1_00_preview.json"
    left_over.write_text("{}", encoding="utf-8")
    assert publish(folder, tiny_course, write=False) == 1
    assert publish(folder, tiny_course, write=True) == 0
    assert not left_over.exists()


def test_the_lines_under_a_picture_can_be_read_in_one_go(folder: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert main(["1_02", "--says"], root=folder) == 0
    printed = capsys.readouterr().out
    assert "   >  5  [3] It helps for 5 years, so each year carries **$3,000** of its cost." in printed
    assert "    ✓ 8  [2] Spread that thin, each year carries only **$1,875**." in printed
    assert not (folder / "web").exists()


def test_a_line_that_needs_both_controls_is_printed_too(folder: Path, capsys: pytest.CaptureFixture[str]) -> None:
    lesson = a_lesson()
    picture = lesson["steps"][0]["scene"]
    picture["controls"].append({"type": "switch", "id": "sold", "label": "Sell it at the end"})
    picture["say"].insert(0, {"when": "sold and years==9", "text": "Nine years, then sold."})
    save(folder, lesson)
    assert main([NAME, "--says"], root=folder) == 0
    assert "  only with both moved, at years=9, sold=on: [1] Nine years, then sold." in capsys.readouterr().out


def test_an_unknown_lesson_is_refused(folder: Path) -> None:
    with pytest.raises(SystemExit, match="2"):
        main(["9_99"], root=folder)
