"""The structured finance course: the curriculum catalog, lesson blueprints, the post-class question bank, the
lesson state machine and the optional progress store.

- ``ragbot.course.models``: the pure Pydantic models (blueprints, learner state, grading DTOs).
- ``ragbot.course.catalog``: the 3 tracks, 13 courses and 52 lessons (SPEC 4.1), with lookups and navigation.
- ``ragbot.course.postclass_loader``: the real post-class questions, parsed from ``prepared/chunks.jsonl``.
- ``ragbot.course.state``: pure, deterministic lesson transitions and mastery grading (SPEC 4.3).
- ``ragbot.course.storage``: the optional SQLite progress store (SPEC 4.4).

Import from the submodules. Importing this package loads nothing else, so ``ragbot.course.models`` stays a leaf
that ``ragbot.ai`` can build on (ARCHITECTURE 2): ``state`` imports ``ragbot.ai.schemas``, and an eager import here
would run it, and the catalog, for every importer of the models.
"""

__all__: list[str] = []
