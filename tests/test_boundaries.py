"""AST-enforced architectural boundaries, file-size ceiling, and legibility gates (§13.4, §13.5, §15)."""

import ast
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
APP_PACKAGES = (
    "core",
    "persistence",
    "retrieval",
    "visuals",
    "widgets",
    "agent",
    "labs",
    "assessment",
    "mastery",
    "api",
)
MAX_CORE_LINES = 300
STDLIB_MODULES = frozenset(sys.stdlib_module_names)


def _iter_py_files(*relative_dirs: str) -> list[Path]:
    files: list[Path] = []
    for rel in relative_dirs:
        root = REPO_ROOT / rel
        if root.is_file():
            files.append(root)
        elif root.is_dir():
            files.extend(sorted(root.rglob("*.py")))
    return files


def _imported_modules(path: Path) -> list[str]:
    tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
    imports: list[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            imports.extend(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module:
            imports.append(node.module)
    return imports


def test_core_domain_imports_only_stdlib_and_pydantic() -> None:
    """core/domain/ must remain pure Pydantic with zero framework, provider, DB, or web imports (§2)."""
    domain_files = _iter_py_files("core/domain")
    assert domain_files, "Expected pure Pydantic models in core/domain/"

    violations: list[str] = []
    for path in domain_files:
        for module in _imported_modules(path):
            top = module.split(".")[0]
            if top in STDLIB_MODULES or top == "pydantic":
                continue
            if module == "core.domain" or module.startswith("core.domain."):
                continue
            violations.append(f"{path.relative_to(REPO_ROOT)} imports forbidden module {module!r}")
    assert not violations, "\n".join(violations)


def test_core_finance_imports_only_stdlib() -> None:
    """core/finance/ deterministic math must depend strictly on Python stdlib."""
    finance_files = _iter_py_files("core/finance")
    assert finance_files

    violations: list[str] = []
    for path in finance_files:
        for module in _imported_modules(path):
            top = module.split(".")[0]
            if top in STDLIB_MODULES:
                continue
            if module == "core.finance" or module.startswith("core.finance."):
                continue
            violations.append(f"{path.relative_to(REPO_ROOT)} imports forbidden module {module!r}")
    assert not violations, "\n".join(violations)


def test_pinecone_only_in_pinecone_adapter() -> None:
    """Pinecone SDK may only appear in retrieval/adapters/pinecone_store.py (§7.4)."""
    allowed = REPO_ROOT / "retrieval" / "adapters" / "pinecone_store.py"
    violations: list[str] = []
    for path in _iter_py_files(*APP_PACKAGES, "app.py"):
        if path == allowed:
            continue
        for module in _imported_modules(path):
            if module == "pinecone" or module.startswith("pinecone."):
                violations.append(f"{path.relative_to(REPO_ROOT)} imports {module!r}")
    assert not violations, "\n".join(violations)


def test_provider_sdks_only_in_adapters() -> None:
    """Provider SDKs (OpenAI, Anthropic, Pydantic AI providers/models) stay inside adapters (§0.4, §5.4)."""
    adapter_dirs = (
        REPO_ROOT / "agent" / "adapters",
        REPO_ROOT / "retrieval" / "adapters",
    )
    banned_prefixes = (
        "openai",
        "anthropic",
        "pydantic_ai.providers",
        "pydantic_ai.models",
    )
    violations: list[str] = []
    for path in _iter_py_files(*APP_PACKAGES, "app.py"):
        if any(adapter_dir in path.parents for adapter_dir in adapter_dirs):
            continue
        for module in _imported_modules(path):
            if any(module == p or module.startswith(f"{p}.") for p in banned_prefixes):
                violations.append(f"{path.relative_to(REPO_ROOT)} imports provider SDK {module!r}")
    assert not violations, "\n".join(violations)


def test_assessment_runtime_never_imports_agent_or_retrieval() -> None:
    """Isolated assessment runtime must never reach the tutor agent, RAG retrieval, labs, or item generator (§4.2)."""
    isolated_files = (
        "assessment/__init__.py",
        "assessment/ports.py",
        "assessment/item_bank.py",
        "assessment/runtime.py",
        "assessment/submission.py",
        "assessment/sampler.py",
        "assessment/grader.py",
        "assessment/legacy_model_metrics.py",
        "assessment/model_task_grader.py",
        "assessment/open_graders.py",
        "assessment/remediation.py",
        "assessment/review_handoff.py",
        "assessment/views.py",
        "api/assessment.py",
    )
    violations: list[str] = []
    for rel in isolated_files:
        path = REPO_ROOT / rel
        assert path.is_file(), f"Missing isolated assessment module: {rel}"
        for module in _imported_modules(path):
            top = module.split(".")[0]
            if top in {"agent", "retrieval", "labs"} or module.startswith(
                ("assessment.generator", "assessment.adapters")
            ):
                violations.append(f"{rel} violates §4.2 isolation by importing {module!r}")
    assert not violations, "\n".join(violations)


def test_visuals_package_is_strictly_pure() -> None:
    """visuals/ must import only Python stdlib, pydantic, visuals.*, core.domain.*, and core.finance.*."""
    visual_files = _iter_py_files("visuals")
    assert visual_files, "Expected A2UI visual catalog and validator modules in visuals/"

    violations: list[str] = []
    for path in visual_files:
        for module in _imported_modules(path):
            top = module.split(".")[0]
            if top in STDLIB_MODULES or top == "pydantic":
                continue
            if module == "visuals" or module.startswith(("visuals.", "core.domain", "core.finance")):
                continue
            violations.append(f"{path.relative_to(REPO_ROOT)} imports forbidden module {module!r}")
    assert not violations, "\n".join(violations)


def test_labs_package_respects_isolation_boundaries() -> None:
    """labs/ interacts with LLM/retrieval strictly via protocol ports and never imports assessment or provider SDKs."""
    lab_files = _iter_py_files("labs")
    assert lab_files, "Expected Real-World Lab modules in labs/"

    banned_tops = {"assessment", "pinecone", "openai", "anthropic", "fastapi", "starlette"}
    violations: list[str] = []
    for path in lab_files:
        for module in _imported_modules(path):
            top = module.split(".")[0]
            if top in banned_tops:
                violations.append(f"{path.relative_to(REPO_ROOT)} imports forbidden module {module!r}")
                continue
            if module.startswith(("pydantic_ai.providers", "pydantic_ai.models")):
                violations.append(f"{path.relative_to(REPO_ROOT)} imports provider SDK {module!r}")
                continue
            if top == "agent" and module != "agent.ports":
                violations.append(f"{path.relative_to(REPO_ROOT)} must use agent.ports only, got {module!r}")
                continue
            if top == "retrieval" and module != "retrieval.ports":
                violations.append(f"{path.relative_to(REPO_ROOT)} must use retrieval.ports only, got {module!r}")
    assert not violations, "\n".join(violations)


def test_assessment_ui_surface_is_strictly_isolated() -> None:
    """/test/:assessmentId UI surface never imports the two-pane lesson, tutor chat, retrieval, or timer logic (§4.2)."""
    ui_dirs = (
        REPO_ROOT / "web" / "src" / "app" / "test",
        REPO_ROOT / "web" / "src" / "components" / "assessment",
    )
    # Every export of web/src/components/lesson/ that carries tutor or lesson state.
    banned_tokens = (
        "components/lesson/",
        "components/labs/",
        "LessonShell",
        "useLessonSession",
        "ChatPane",
        "TutorMessage",
        "Composer",
        "VisualPane",
        "ResizableSplitPane",
        "StepPopover",
        "ConceptSheet",
        "/api/lesson",
        "/api/labs",
        "/api/dev/retrieval",
        "countdown",
        "timer_seconds",
        "setInterval",
    )
    checked = 0
    violations: list[str] = []
    for root in ui_dirs:
        assert root.is_dir(), f"Missing isolated assessment UI directory: {root}"
        for path in sorted(root.rglob("*.ts*")):
            if path.name.endswith((".test.ts", ".test.tsx")):
                continue
            checked += 1
            text = path.read_text(encoding="utf-8")
            for token in banned_tokens:
                if token in text:
                    violations.append(f"{path.relative_to(REPO_ROOT)} violates §4.2 UI isolation: contains {token!r}")
    assert checked >= 4, f"Expected >= 4 assessment UI files, checked {checked}"
    assert not violations, "\n".join(violations)


def test_assessment_prompts_live_in_versioned_files() -> None:
    """Assessment rubric-grader and item-generator prompts live in versioned reviewable files (§5.1, §8)."""
    from assessment.adapters.rubric_grader import GRADER_PROMPT_VERSION, load_grader_prompt
    from assessment.generator import ITEM_GEN_PROMPT_VERSION, load_item_gen_prompt

    grader_path = REPO_ROOT / "assessment" / "prompts" / f"{GRADER_PROMPT_VERSION}.md"
    gen_path = REPO_ROOT / "assessment" / "prompts" / f"{ITEM_GEN_PROMPT_VERSION}.md"
    assert grader_path.is_file(), f"Missing grader prompt: {grader_path}"
    assert gen_path.is_file(), f"Missing item generator prompt: {gen_path}"
    assert len(load_grader_prompt()) > 80
    assert len(load_item_gen_prompt()) > 80


def test_seed_item_pool_validates_and_covers_all_objectives() -> None:
    """Seed item pool validates against CurriculumCatalog, covers every testable Session, and spans all 5 types."""
    from assessment.item_bank import load_seed_items
    from core.loader import load_curriculum
    from retrieval.pipeline.sources import CORE_SOURCES

    catalog = load_curriculum()
    items = load_seed_items(catalog)
    assert len(items) >= 681

    by_obj: dict[str, int] = {}
    types_seen: set[str] = set()
    for item in items:
        by_obj[item.objective_id] = by_obj.get(item.objective_id, 0) + 1
        types_seen.add(item.item_type)

    testable_sessions = [s for s in catalog.sessions if s.has_test]
    non_test_sessions = [s for s in catalog.sessions if not s.has_test]
    assert len(testable_sessions) == 136
    assert len(non_test_sessions) == 27

    for session in testable_sessions:
        for obj in catalog.objectives_by_session[session.session_id]:
            assert by_obj.get(obj.objective_id, 0) >= 3, (
                f"Testable objective {obj.objective_id} needs >= 3 real Damodaran post-class items"
            )
    for session in non_test_sessions:
        for obj in catalog.objectives_by_session[session.session_id]:
            assert by_obj.get(obj.objective_id, 0) == 0, (
                f"Exercise-only objective {obj.objective_id} should have 0 items"
            )
    assert types_seen == {"multiple_choice", "numeric", "classification", "interpretation", "model_task"}

    # Strict §4.2 post-class test leak guard: tutor RAG corpus sources must never include postclass/ files.
    postclass_leaks = [
        f"{s.rel_dir}/{s.pattern}" for s in CORE_SOURCES if "postclass" in f"{s.rel_dir}/{s.pattern}".lower()
    ]
    assert not postclass_leaks, f"Tutor corpus sources must exclude postclass/ tests: {postclass_leaks}"


def test_core_path_files_within_line_budget() -> None:
    """No core-path Python file exceeds the ~300-line comprehensibility ceiling (§13.4)."""
    violations: list[str] = []
    for path in _iter_py_files(*APP_PACKAGES, "app.py"):
        line_count = len(path.read_text(encoding="utf-8").splitlines())
        if line_count > MAX_CORE_LINES:
            violations.append(f"{path.relative_to(REPO_ROOT)} has {line_count} lines (limit {MAX_CORE_LINES})")
    assert not violations, "\n".join(violations)


def test_widgets_package_has_no_framework_or_db_imports() -> None:
    """widgets/ contracts and registry must stay pure Pydantic + core.domain + core.finance (§6.2)."""
    widget_files = _iter_py_files("widgets")
    assert widget_files, "Expected widget schemas and registry in widgets/"

    violations: list[str] = []
    for path in widget_files:
        for module in _imported_modules(path):
            top = module.split(".")[0]
            if top in STDLIB_MODULES or top == "pydantic":
                continue
            if module.startswith(("widgets", "core.domain", "core.finance")):
                continue
            violations.append(f"{path.relative_to(REPO_ROOT)} imports forbidden module {module!r}")
    assert not violations, "\n".join(violations)


def test_registered_widgets_satisfy_three_file_rule() -> None:
    """Every registered widget has a schema module, React renderer, and valid concept IDs (§6.2)."""
    from core.loader import load_concept_graph
    from widgets.registry import list_widget_specs

    known_concepts = {c.concept_id for c in load_concept_graph().all_concepts()}
    specs = list_widget_specs()
    required_widgets = {
        "ClinicInvoice",
        "StatementExplorer",
        "StatementSorter",
        "AccrualVsCash",
        "TimeValueLine",
        "BondBuilder",
        "RiskFreePicker",
        "CountryRiskMap",
        "CostOfEquityBuilder",
        "WaccAssembler",
        "CashFlowWaterfall",
        "ValuationModel",
        "SensitivityTornado",
        "MultiplesComparator",
        "RatioDrilldown",
        "ConceptMap",
    }
    assert {spec.name for spec in specs} == required_widgets, (
        "All 16 registered widgets must satisfy the three-file rule"
    )
    for spec in specs:
        schema_path = REPO_ROOT / spec.module_path.replace(".", "/")
        assert schema_path.with_suffix(".py").is_file(), f"Missing schema file for {spec.name}: {schema_path}.py"
        tsx_path = REPO_ROOT / "web" / "widgets" / f"{spec.component_name}.tsx"
        assert tsx_path.is_file(), f"Missing React renderer for {spec.name}: {tsx_path}"
        unknown = [cid for cid in spec.concept_ids if cid not in known_concepts]
        assert not unknown, f"Widget {spec.name} references unknown concept IDs: {unknown}"


def test_every_module_has_architecture_doc() -> None:
    """Root docs and every active application package ship with non-empty legibility docs (§0.3, §13, §15)."""
    required_files = [
        REPO_ROOT / "ARCHITECTURE.md",
        REPO_ROOT / "CHANGE-RECIPES.md",
        REPO_ROOT / "web" / "ARCHITECTURE.md",
        *(REPO_ROOT / pkg / "ARCHITECTURE.md" for pkg in APP_PACKAGES),
        REPO_ROOT / "core" / "domain" / "ARCHITECTURE.md",
        REPO_ROOT / "core" / "finance" / "ARCHITECTURE.md",
        REPO_ROOT / "web" / "widgets" / "ARCHITECTURE.md",
    ]
    missing: list[str] = []
    for doc in required_files:
        if not doc.is_file() or not doc.read_text(encoding="utf-8").strip():
            missing.append(str(doc.relative_to(REPO_ROOT)))
    assert not missing, f"Missing or empty legibility docs: {missing}"


def test_no_gamification_tokens_in_domain_or_api() -> None:
    """Enforce §1.4 and §15 anti-requirements: no streaks, leaderboards, badges, or countdown timers."""
    banned_tokens = ("streak", "leaderboard", "badge", "xp_points", "countdown", "timer_seconds")
    violations: list[str] = []
    for path in _iter_py_files("core/domain", "visuals", "labs", "mastery", "api"):
        lowered = path.read_text(encoding="utf-8").lower()
        for token in banned_tokens:
            if token in lowered:
                violations.append(f"{path.relative_to(REPO_ROOT)} contains banned token {token!r}")
    assert not violations, "\n".join(violations)


def test_mastery_package_has_no_agent_retrieval_or_web_imports() -> None:
    """mastery/ owns decay, evidence, and ConceptMap projection without agent, retrieval, labs, or HTTP coupling."""
    banned_tops = {"agent", "retrieval", "labs", "fastapi", "starlette", "httpx", "openai", "anthropic", "pinecone"}
    violations: list[str] = []
    for path in _iter_py_files("mastery"):
        for module in _imported_modules(path):
            top = module.split(".")[0]
            if top in banned_tops:
                violations.append(f"{path.relative_to(REPO_ROOT)} imports forbidden module {module!r}")
    assert not violations, "\n".join(violations)


def test_tutor_agent_and_tools_have_no_db_http_or_web_imports() -> None:
    """agent/tutor.py, tools, decomposition, weave, and checks talk strictly to Protocols (§5.1)."""
    banned_tops = {"persistence", "sqlite3", "psycopg", "fastapi", "starlette", "httpx", "urllib"}
    violations: list[str] = []
    for rel in (
        "agent/ports.py",
        "agent/finance_tool.py",
        "agent/tutor.py",
        "agent/tutor_v3.py",
        "agent/tutor_validation.py",
        "agent/tools.py",
        "agent/visual_tools.py",
        "agent/ladder_planner.py",
        "agent/ladder_evidence.py",
        "agent/ladder_state.py",
        "agent/decomposition.py",
        "agent/checks.py",
        "agent/weave.py",
        "agent/memory_envelope.py",
    ):
        path = REPO_ROOT / rel
        assert path.is_file(), f"Missing core tutor module: {rel}"
        for module in _imported_modules(path):
            top = module.split(".")[0]
            if top in banned_tops:
                violations.append(f"{rel} violates §5.1 by importing {module!r}")
    assert not violations, "\n".join(violations)


def test_tutor_prompt_lives_in_versioned_file() -> None:
    """Tutor system prompts (v2 + v3) must reside in versioned reviewable prompt files (§5.1)."""
    from agent.tutor import PROMPT_VERSION, load_tutor_prompt
    from agent.tutor_v3 import PROMPT_V3_VERSION, load_tutor_v3_prompt

    for version, loader in ((PROMPT_VERSION, load_tutor_prompt), (PROMPT_V3_VERSION, load_tutor_v3_prompt)):
        prompt_path = REPO_ROOT / "agent" / "prompts" / f"{version}.md"
        assert prompt_path.is_file(), f"Missing versioned prompt file: {prompt_path}"
        text = loader()
        assert len(text) > 100
        assert "plain" in text.lower()


def test_curriculum_beat_widget_mounts_validate_against_registry() -> None:
    """Every v1 WidgetMount and v2 starter @macro authored in content/sessions/ must validate against its registry (§6.4)."""
    from core.loader import load_curriculum
    from visuals.macros import get_macro
    from widgets.registry import validate_mount

    catalog = load_curriculum()
    assert len(catalog.sessions) >= 12
    mount_count = 0
    mounted_names: set[str] = set()
    macro_count = 0
    mounted_macros: set[str] = set()
    for lesson in catalog.lessons_by_session.values():
        if lesson.pedagogy_version == "v2_ladder":
            for rung in lesson.rungs:
                if rung.starter_macro is not None:
                    spec = get_macro(rung.starter_macro)
                    assert spec.mode == "lesson", f"Non-lesson macro {rung.starter_macro!r} on {lesson.lesson_id}"
                    mounted_macros.add(rung.starter_macro)
                    macro_count += 1
        else:
            for beat in lesson.beats:
                for mount in beat.widgets:
                    validate_mount(mount)
                    mounted_names.add(mount.widget)
                    mount_count += 1
    assert mount_count >= 15
    assert len(mounted_names) == 15
    assert macro_count >= 18
    assert "statement_sorter" in mounted_macros


def test_generated_typescript_types_match_pydantic_models() -> None:
    """Pydantic -> TypeScript contract file stays synchronized with core/domain/ (§6.2, §14)."""
    result = subprocess.run(
        [sys.executable, str(REPO_ROOT / "scripts" / "generate_ts_types.py"), "--check"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, f"TS type check failed:\n{result.stdout}\n{result.stderr}"
