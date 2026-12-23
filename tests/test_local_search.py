"""The bundled local index: file format, filters, ranking, everyday language, and the beginner benchmark."""

from __future__ import annotations

import fnmatch
import json
import logging
import random
from pathlib import Path

import pytest

from core.domain import Chunk, Query, SourceKind
from core.loader import load_curriculum
from retrieval.adapters.factory import DEFAULT_INDEX_PATH
from retrieval.adapters.memory_store import InMemoryVectorStore
from retrieval.cli import main as retrieval_main
from retrieval.eval_beginner import DEFAULT_BEGINNER_PATH, load_beginner_questions, score_beginner_questions
from retrieval.fallback import build_local_retrieval
from retrieval.local import LocalIndex, LocalSearchService, compact_index_path, open_local_index, write_compact_index
from retrieval.local.container import IndexFormatError, SectionFile, pack_sections
from retrieval.local.everyday import load_everyday_language
from retrieval.local.index import bit_positions
from retrieval.local.text import stem, terms
from retrieval.ports import VectorRecord

CONTENT = Path("content")
ALL_TRACKS = [
    "track.1_accounting",
    "track.2_statistics",
    "track.3_foundations",
    "track.4_corporate_finance",
    "track.5_valuation",
    "track.6_investment_philosophies",
    "track.7_corporate_life_cycle",
]


@pytest.fixture(scope="module")
def index() -> LocalIndex:
    """The index for the current corpus: the built file, or one built in memory when it is missing or stale."""
    opened = open_local_index(DEFAULT_INDEX_PATH)
    assert opened is not None, "run `python -m retrieval.cli build-index` first"
    return opened


@pytest.fixture(scope="module")
def service(index: LocalIndex) -> LocalSearchService:
    return LocalSearchService(index)


def _sample_chunks(index: LocalIndex, count: int) -> list[Chunk]:
    return [index.chunk(n) for n in random.Random(7).sample(range(index.size), count)]


# --- file format -------------------------------------------------------------------------------------------------


def test_sections_survive_packing_and_damage_is_noticed(tmp_path: Path) -> None:
    path = tmp_path / "file.idx"
    data = pack_sections({"numbers": bytes(range(200)), "words": b'{"a": 1}', "empty": b""})
    path.write_bytes(data)
    sections = SectionFile.open(path)
    assert bytes(sections.view("numbers")) == bytes(range(200))
    assert sections.json("words") == {"a": 1}
    assert len(sections.view("empty")) == 0
    with pytest.raises(IndexFormatError, match="missing"):
        sections.view("nothing")

    damaged = bytearray(data)
    damaged[data.index(bytes(range(200))) + 5] ^= 0xFF
    with pytest.raises(IndexFormatError, match="corrupt"):
        SectionFile(bytes(damaged), "damaged").view("numbers")
    for broken in (b"", b"DIVX", data[: len(data) // 2], b"JUNK" + data[4:]):
        path.write_bytes(broken)
        with pytest.raises(IndexFormatError):
            SectionFile.open(path)
    with pytest.raises(IndexFormatError):
        SectionFile.open(tmp_path / "absent.idx")


def test_compact_index_round_trips_and_is_rebuilt_when_stale_or_broken(
    index: LocalIndex, tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    chunks = sorted(_sample_chunks(index, 40), key=lambda c: c.chunk_id)
    snapshot = tmp_path / "05_index.jsonl"
    store = InMemoryVectorStore([VectorRecord(chunk=c, vector=[1.0]) for c in chunks])
    store.save_to_file(snapshot)
    compact, size = write_compact_index(chunks, snapshot, CONTENT)
    assert compact == compact_index_path(snapshot) == tmp_path / "05_local.idx"
    assert compact.stat().st_size == size

    opened = open_local_index(snapshot)
    assert opened is not None
    assert [opened.chunk(n) for n in range(opened.size)] == chunks
    assert open_local_index(snapshot) is opened  # shared, not opened twice

    with caplog.at_level(logging.WARNING):
        InMemoryVectorStore([VectorRecord(chunk=c, vector=[1.0]) for c in chunks[:30]]).save_to_file(snapshot)
        stale = open_local_index(snapshot)
        assert stale is not None and stale.size == 30
        assert "LOCAL_INDEX_STALE" in caplog.text
        compact.write_bytes(compact.read_bytes()[:-500])
        repaired = open_local_index(snapshot)
        assert repaired is not None and repaired.size == 30

    snapshot.unlink()
    compact.unlink()
    assert open_local_index(snapshot) is None
    assert build_local_retrieval(snapshot) is None


def test_the_deployed_bundle_holds_the_compact_index_and_not_the_large_snapshot() -> None:
    config = json.loads(Path("vercel.json").read_text(encoding="utf-8"))["services"]["backend"]["functions"]["app.py"]
    excluded = config["excludeFiles"].strip("{}").split(",")
    compact = compact_index_path(DEFAULT_INDEX_PATH).as_posix()
    assert config["includeFiles"] == compact
    assert not any(fnmatch.fnmatch(compact, pattern) for pattern in excluded)
    assert any(fnmatch.fnmatch(DEFAULT_INDEX_PATH.as_posix(), pattern) for pattern in excluded)
    assert Path(compact).stat().st_size < 20_000_000
    # A prebuilt deploy drops function files that .vercelignore names, so the index needs its exception there.
    ignored = [line for line in Path(".vercelignore").read_text(encoding="utf-8").splitlines() if "/data/" in line]
    assert ignored == ["/data/*", "!/data/pipeline/", "/data/pipeline/*", f"!/{compact}"]


def test_a_deployment_without_the_snapshot_opens_the_compact_index_alone(index: LocalIndex, tmp_path: Path) -> None:
    chunks = _sample_chunks(index, 20)
    snapshot = tmp_path / "05_index.jsonl"
    write_compact_index(chunks, snapshot, CONTENT)
    assert not snapshot.exists()
    service = build_local_retrieval(snapshot)
    assert service is not None
    assert service.count_chunks() == 20


# --- filters -----------------------------------------------------------------------------------------------------


def test_filters_match_a_plain_scan(index: LocalIndex) -> None:
    chunks = [index.chunk(n) for n in range(0, index.size, 9)]
    numbers = list(range(0, index.size, 9))
    dice = random.Random(3)
    kind_choices: list[list[SourceKind] | None] = [None, ["lecture"], ["slide", "sheet"]]
    without_choices: list[list[SourceKind] | None] = [None, ["lab_guide"]]
    for _ in range(40):
        like = dice.choice(chunks)
        concepts = dice.sample(like.concept_ids, 1) if dice.random() < 0.5 else []
        sessions = like.session_ids[:1] if dice.random() < 0.5 else None
        tracks = [like.track_id] if dice.random() < 0.5 else None
        hardest = dice.choice([None, 1, 2, 3])
        kinds = dice.choice(kind_choices)
        without = dice.choice(without_choices)
        allowed = set(
            bit_positions(
                index.allowed(
                    concepts=concepts,
                    session_ids=sessions,
                    tracks=tracks,
                    max_difficulty=hardest,
                    source_kinds=kinds,
                    exclude_source_kinds=without,
                )
            )
        )
        for number, chunk in zip(numbers, chunks, strict=True):
            expected = (
                (not concepts or bool(set(concepts) & set(chunk.concept_ids)))
                and (sessions is None or bool(set(sessions) & set(chunk.session_ids)))
                and (tracks is None or chunk.track_id in tracks)
                and (hardest is None or chunk.difficulty <= hardest)
                and (kinds is None or chunk.source_kind in kinds)
                and (without is None or chunk.source_kind not in without)
            )
            assert (number in allowed) is expected


def test_an_unknown_filter_value_finds_nothing(service: LocalSearchService) -> None:
    assert service.search(Query(text="what is inflation", session_ids=["session.9_99_nothing"])) == []


# --- language ----------------------------------------------------------------------------------------------------


def test_everyday_verb_phrases_keep_their_meaning() -> None:
    assert terms("companies that are still around") == terms("companies survive")
    assert terms("prices went up and then came down") == terms("prices rise then drop")
    assert terms("the shop went bust") == terms("shop bankrupt")
    assert stem("companies") == stem("company")
    assert terms("The, of and 2024 a") == []


def test_typos_are_fixed_but_real_words_are_left_alone(index: LocalIndex) -> None:
    assert index.typos.fix("intrest") == "interest"
    assert index.typos.fix("goverment") == "government"
    assert index.typos.fix("depreciatoin") == "depreciation"
    for word in ("dumping", "dads", "zzzz", "company"):
        assert index.typos.fix(word) == word


@pytest.mark.parametrize(
    ("question", "lesson"),
    [
        ("why does my van lose value every year in the books", "session.1_02_income_statements"),
        ("can prices keep going up so my cash buys less", "session.3_10_inflation"),
        ("whats an etf", "session.6_37_passive_choices"),
        ("does the taxman reward firms with loans", "session.4_17_financing_mix_tradeoff"),
    ],
)
def test_plain_words_reach_the_right_lesson(service: LocalSearchService, question: str, lesson: str) -> None:
    hits = service.search(Query(text=question, tracks=ALL_TRACKS, k=5))
    if not any(s.startswith(lesson[:12]) for h in hits for s in h.chunk.session_ids):
        pytest.fail(f"{question!r} found {[h.chunk.chunk_id for h in hits]}")


def test_questions_about_other_subjects_mostly_find_nothing(service: LocalSearchService) -> None:
    others = [
        "what is photosynthesis",
        "how far away is the moon",
        "can i take ibuprofen with coffee",
        "what is the best way to cook rice",
        "who painted the mona lisa",
        "how do i fix a flat tyre",
        "how do i install python on my laptop",
        "tell me a joke about cats",
    ]
    found = [q for q in others if service.search(Query(text=q, tracks=ALL_TRACKS, k=5))]
    assert len(found) <= 1, found


def test_a_named_company_brings_its_own_figures(service: LocalSearchService) -> None:
    hits = service.search(Query(text="how much profit did netflix make in 2019", tracks=ALL_TRACKS, k=5))
    assert any("nflx" in h.chunk.chunk_id for h in hits[:3])
    assert not any("ko_" in h.chunk.chunk_id or "tm_" in h.chunk.chunk_id for h in hits[:3])


def test_scores_fall_down_the_list_and_stay_between_zero_and_one(service: LocalSearchService) -> None:
    for text in ("what is beta", "why did my bond lose value", "sunk cost"):
        scores = [h.score for h in service.search(Query(text=text, tracks=ALL_TRACKS, k=10))]
        assert scores == sorted(scores, reverse=True)
        assert all(0 <= s <= 1 for s in scores)


# --- everyday lexicon and beginner benchmark ---------------------------------------------------------------------


def test_everyday_lexicon_points_at_real_lessons_and_covers_every_one() -> None:
    language = load_everyday_language(CONTENT)
    assert language is not None
    lessons = {s.session_id for s in load_curriculum(CONTENT).sessions}
    named = {s for t in language.topics for s in t.lessons} | {s for q in language.questions for s in q.lessons}
    assert named <= lessons
    assert lessons <= named


def test_benchmark_questions_were_not_copied_into_the_lexicon() -> None:
    """The scores below mean something only while the engine has not been given the questions."""
    language = load_everyday_language(CONTENT)
    assert language is not None
    phrases = [set(terms(p)) for t in language.topics for p in t.ways_to_say_it]
    phrases += [set(terms(p)) for q in language.questions for p in q.asked_as]
    copied = 0
    for question in load_beginner_questions(DEFAULT_BEGINNER_PATH):
        words = set(terms(question.question))
        copied += sum(
            len(words & p) >= min(3, len(words)) and len(words & p) / len(words | p) >= 0.5 for p in phrases if p
        )
    assert copied == 0, "reword or remove lexicon phrases that nearly repeat a benchmark question"


def test_beginner_question_file_is_complete(index: LocalIndex) -> None:
    questions = load_beginner_questions(DEFAULT_BEGINNER_PATH)
    assert len(questions) == len({q.question for q in questions}) == 120
    assert sum(q.split == "held_out" for q in questions) == 30
    assert {q.track_id for q in questions} == set(ALL_TRACKS)
    known = {index.chunk(n).chunk_id for n in range(index.size)}
    assert {c for q in questions for c in q.chunk_ids} <= known
    assert {s for q in questions for s in q.session_ids} <= set(index.sessions)


def test_beginner_questions_find_their_answer_locally(service: LocalSearchService) -> None:
    questions = load_beginner_questions(DEFAULT_BEGINNER_PATH)
    tuned = score_beginner_questions(service, questions, split="tuned", scope="whole course")
    assert tuned.hit_rate >= 0.90, tuned.missed_ids
    assert tuned.empty == 0
    held_out = score_beginner_questions(service, questions, split="held_out", scope="whole course")
    assert held_out.hit_rate >= 0.80  # never list which ones: that would turn them into tuning data
    assert held_out.empty == 0
    assert tuned.answered + held_out.answered >= 0.90 * 120  # the bar in SPEC section 9


def test_eval_beginner_command_reports_both_splits_without_naming_held_out_misses(
    capsys: pytest.CaptureFixture[str],
) -> None:
    assert retrieval_main(["eval-beginner"]) == 0
    lines = capsys.readouterr().out.splitlines()
    assert len([line for line in lines if line.startswith("tuned")]) == 2
    assert len([line for line in lines if line.startswith("held_out")]) == 2
    after_held_out = lines[next(i for i, line in enumerate(lines) if line.startswith("held_out")) :]
    assert not any("missed" in line for line in after_held_out)
