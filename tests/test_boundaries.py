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
    "agent",
    "classroom",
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


def test_only_build_tools_import_the_lesson_checks() -> None:
    """core/lesson_checks/ reads files a server doesn't have, so nothing a server runs may import it."""
    checks = REPO_ROOT / "core" / "lesson_checks"
    violations = [
        f"{path.relative_to(REPO_ROOT)} imports {module!r}"
        for path in _iter_py_files(*APP_PACKAGES, "app.py")
        if checks not in path.parents
        for module in _imported_modules(path)
        if module.startswith("core.lesson_checks")
    ]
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
    """The short-test engine never reaches the tutor, search or labs, so no test can ever wait for a model."""
    engine = _iter_py_files("assessment")
    assert REPO_ROOT / "assessment" / "runtime.py" in engine
    violations = [
        f"{path.relative_to(REPO_ROOT)} imports {module!r}"
        for path in [*engine, REPO_ROOT / "api" / "assessment.py"]
        for module in _imported_modules(path)
        if module.split(".")[0] in {"agent", "retrieval", "labs"}
    ]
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
    """The short-test page never reaches the lesson, the tutor, the labs or search, and never shows a clock (§4.2)."""
    ui_dirs = (
        REPO_ROOT / "web" / "src" / "app" / "test",
        REPO_ROOT / "web" / "src" / "components" / "shorttest",
    )
    banned_tokens = (
        "components/player/",
        "components/labs/",
        "useClassroom",
        "AskBar",
        "Thread",
        "/api/classroom",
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


def test_every_lesson_has_its_file_with_a_test() -> None:
    from core.lessons import load_lesson_library
    from core.loader import load_curriculum

    library = load_lesson_library()
    assert [s.session_id for s in load_curriculum().sessions if s.session_id not in library or not s.has_test] == []


def test_the_tutor_can_never_quote_the_professors_test_answers() -> None:
    """Search must not hold the files his tests came from, or the tutor could give a short test's answers away."""
    from retrieval.pipeline.sources import CORE_SOURCES

    paths = [f"{s.rel_dir}/{s.pattern}" for s in CORE_SOURCES]
    assert [path for path in paths if "postclass" in path.lower()] == []


def test_core_path_files_within_line_budget() -> None:
    """No core-path Python file exceeds the ~300-line comprehensibility ceiling (§13.4)."""
    violations: list[str] = []
    for path in _iter_py_files(*APP_PACKAGES, "app.py"):
        line_count = len(path.read_text(encoding="utf-8").splitlines())
        if line_count > MAX_CORE_LINES:
            violations.append(f"{path.relative_to(REPO_ROOT)} has {line_count} lines (limit {MAX_CORE_LINES})")
    assert not violations, "\n".join(violations)


def test_every_module_has_architecture_doc() -> None:
    """Root docs and every active application package ship with non-empty legibility docs (§0.3, §13, §15)."""
    required_files = [
        REPO_ROOT / "ARCHITECTURE.md",
        REPO_ROOT / "CHANGE-RECIPES.md",
        REPO_ROOT / "web" / "ARCHITECTURE.md",
        *(REPO_ROOT / pkg / "ARCHITECTURE.md" for pkg in APP_PACKAGES),
        REPO_ROOT / "core" / "domain" / "ARCHITECTURE.md",
        REPO_ROOT / "core" / "finance" / "ARCHITECTURE.md",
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
    for path in _iter_py_files("core/domain", "labs", "mastery", "api"):
        lowered = path.read_text(encoding="utf-8").lower()
        for token in banned_tokens:
            if token in lowered:
                violations.append(f"{path.relative_to(REPO_ROOT)} contains banned token {token!r}")
    assert not violations, "\n".join(violations)


def test_mastery_package_has_no_agent_retrieval_or_web_imports() -> None:
    """mastery/ works out what fades and when. It never needs the tutor, search, the labs or the web."""
    banned_tops = {"agent", "retrieval", "labs", "fastapi", "starlette", "httpx", "openai", "anthropic", "pinecone"}
    violations: list[str] = []
    for path in _iter_py_files("mastery"):
        for module in _imported_modules(path):
            top = module.split(".")[0]
            if top in banned_tops:
                violations.append(f"{path.relative_to(REPO_ROOT)} imports forbidden module {module!r}")
    assert not violations, "\n".join(violations)


def test_what_the_tutor_works_from_never_touches_the_database_or_the_web() -> None:
    """The tutor, its prompt, its sums and the check on its replies take plain values, so they can be tried alone."""
    banned_tops = {"persistence", "sqlite3", "psycopg", "fastapi", "starlette", "httpx", "urllib"}
    tutor = (
        "tutor",
        "breakdown_tutor",
        "breakdown_repair",
        "context",
        "context_blocks",
        "stream_runner",
        "deps",
        "maths",
        "repair",
        "wording",
        "citations",
        "library",
        "models",
    )
    paths = [REPO_ROOT / "agent" / "ports.py", *(REPO_ROOT / "classroom" / f"{name}.py" for name in tutor)]
    violations = [
        f"{path.relative_to(REPO_ROOT)} imports {module!r}"
        for path in paths
        for module in _imported_modules(path)
        if module.split(".")[0] in banned_tops
    ]
    runner_path = REPO_ROOT / "classroom" / "stream_runner.py"
    for module in _imported_modules(runner_path):
        if module == "classroom.stream" or module.startswith("classroom.stream."):
            violations.append(f"classroom/stream_runner.py must never import {module!r}")
    assert not violations, "\n".join(violations)


def test_core_company_data_and_formulas_stay_pure_and_out_of_pinecone() -> None:
    """Core company/formula/scene validators stay pure and Core-8 filings stay strictly out of retrieval/Pinecone."""
    pure_paths = (
        REPO_ROOT / "core" / "company_data.py",
        REPO_ROOT / "core" / "formulas.py",
        REPO_ROOT / "core" / "scene" / "snapshot.py",
        REPO_ROOT / "core" / "scene" / "validate.py",
        REPO_ROOT / "core" / "scene" / "validate_math.py",
    )
    banned_tops = {"labs", "agent", "retrieval", "persistence", "fastapi", "pinecone"}
    violations: list[str] = []
    for path in pure_paths:
        assert path.is_file(), f"Missing pure core module: {path}"
        for module in _imported_modules(path):
            top = module.split(".")[0]
            if top in banned_tops or module == "core.lesson_checks" or module.startswith("core.lesson_checks."):
                violations.append(f"{path.relative_to(REPO_ROOT)} imports forbidden module {module!r}")

    for path in _iter_py_files("retrieval"):
        for module in _imported_modules(path):
            if module == "core.company_data" or module.startswith("core.company_data."):
                violations.append(f"{path.relative_to(REPO_ROOT)} imports {module!r}")
        text = path.read_text(encoding="utf-8")
        for forbidden in ("real_world_lab_library.json", "content/labs/companies.json", "load_core8_snapshots"):
            if forbidden in text:
                violations.append(f"{path.relative_to(REPO_ROOT)} references {forbidden!r}")

    from retrieval.pipeline.sources import CORE_SOURCES

    for source in CORE_SOURCES:
        rel = f"{source.rel_dir}/{source.pattern}".lower()
        if "real_world_lab_library" in rel or "companies.json" in rel or "content/labs" in rel:
            violations.append(f"retrieval CORE_SOURCES includes lab filing source {rel!r}")
    assert not violations, "\n".join(violations)


def test_saved_widgets_and_formula_vault_apis_never_import_ai_or_retrieval() -> None:
    """Saved Widgets, Formula Vault APIs, and mastery/ never touch AI agents, retrieval, or labs (Law 7)."""
    banned_tops = {"agent", "retrieval", "labs"}
    targets = [
        REPO_ROOT / "api" / "saved_widgets.py",
        REPO_ROOT / "api" / "formula_vault.py",
        *_iter_py_files("mastery"),
    ]
    violations = [
        f"{path.relative_to(REPO_ROOT)} imports forbidden module {module!r}"
        for path in targets
        for module in _imported_modules(path)
        if module.split(".")[0] in banned_tops
    ]
    assert not violations, "\n".join(violations)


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
